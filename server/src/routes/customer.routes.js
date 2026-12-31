import { Router } from 'express';
import { authenticate, requireRole } from '../middleware/auth.js';
import { AppError } from '../utils/errors.js';
import {
  addressCreateSchema,
  addressUpdateSchema,
  cartUpsertSchema,
  checkoutSchema,
  parseBigIntId,
  reviewCreateSchema,
  reviewUpdateSchema,
  sanitizePagination,
  toId,
  toInt,
  voucherPreviewSchema,
} from '../utils/validators.js';

const COD_SHIPPING_FEE = 30000;

function formatAddress(row) {
  return {
    address_id: toId(row.address_id),
    user_id: toId(row.user_id),
    recipient_name: row.recipient_name,
    recipient_phone: row.recipient_phone,
    address_text: row.address_text,
  };
}

function formatOrderHeader(row) {
  return {
    order_id: toId(row.order_id),
    user_id: toId(row.user_id),
    voucher_id: toId(row.voucher_id),
    voucher_code: row.voucher_code ?? null,
    recipient_name: row.recipient_name,
    recipient_phone: row.recipient_phone,
    shipping_address: row.shipping_address,
    status: row.status,
    created_at: row.created_at,
    completed_at: row.completed_at ?? null,
    line_count: toInt(row.line_count) ?? 0,
    total_quantity: toInt(row.total_quantity) ?? 0,
    subtotal: toInt(row.subtotal) ?? 0,
    discount_amount: toInt(row.discount_amount) ?? 0,
    shipping_fee: toInt(row.shipping_fee) ?? COD_SHIPPING_FEE,
    total_amount: toInt(row.total_amount) ?? 0,
  };
}

function formatOrderHistory(row) {
  return {
    history_id: toId(row.history_id),
    order_id: toId(row.order_id),
    old_status: row.old_status ?? null,
    new_status: row.new_status,
    created_at: row.created_at,
  };
}

function formatReview(row) {
  return {
    order_item_id: toId(row.order_item_id),
    rating: toInt(row.rating),
    content: row.content ?? null,
    created_at: row.created_at,
  };
}

async function loadCustomerCart(db, r2, userId) {
  const cartRes = await db.query(
    'SELECT cart_id FROM sales.carts WHERE user_id = $1',
    [userId],
  );
  const cartRow = cartRes.rows?.[0];
  if (!cartRow) {
    return { cart_id: null, items: [], subtotal: 0, item_count: 0 };
  }

  const cartId = toId(cartRow.cart_id);
  const itemsRes = await db.query(
    `SELECT ci.variant_id, ci.quantity,
            v.product_id, v.sku, v.selling_price, v.is_active AS variant_is_active,
            p.name AS product_name, p.slug, p.is_active AS product_is_active,
            c.color_id, c.name AS color_name, c.hex_code,
            s.size_id, s.size_code,
            COALESCE(i.stock_quantity, 0) AS stock_quantity,
            img.object_key AS primary_image_key
     FROM sales.cart_items AS ci
     JOIN catalog.product_variants AS v ON v.variant_id = ci.variant_id
     JOIN catalog.products AS p ON p.product_id = v.product_id
     JOIN catalog.colors AS c ON c.color_id = v.color_id
     JOIN catalog.sizes AS s ON s.size_id = v.size_id
     LEFT JOIN warehouse.inventory AS i ON i.variant_id = v.variant_id
     LEFT JOIN LATERAL (
       SELECT pi.object_key
       FROM catalog.product_images AS pi
       WHERE pi.product_id = p.product_id
       ORDER BY pi.sort_order ASC, pi.image_id ASC
       LIMIT 1
     ) AS img ON TRUE
     WHERE ci.cart_id = $1
     ORDER BY ci.variant_id ASC`,
    [cartId],
  );

  const itemsWithUrls = await r2.attachImageUrls(
    itemsRes.rows,
    'primary_image_key',
    'primary_image_url',
  );

  let subtotal = 0;
  let itemCount = 0;
  const items = itemsWithUrls.map((row) => {
    const qty = toInt(row.quantity) ?? 0;
    const price = toInt(row.selling_price) ?? 0;
    const lineTotal = qty * price;
    subtotal += lineTotal;
    itemCount += qty;

    return {
      variant_id: toId(row.variant_id),
      product_id: toId(row.product_id),
      product_name: row.product_name,
      slug: row.slug,
      sku: row.sku,
      color_id: toId(row.color_id),
      color_name: row.color_name,
      hex_code: row.hex_code ?? null,
      size_id: toId(row.size_id),
      size_code: row.size_code,
      selling_price: price,
      quantity: qty,
      line_total: lineTotal,
      stock_quantity: toInt(row.stock_quantity) ?? 0,
      is_available: Boolean(row.variant_is_active && row.product_is_active),
      primary_image_key: row.primary_image_key ?? null,
      primary_image_url: row.primary_image_url ?? null,
    };
  });

  return {
    cart_id: cartId,
    items,
    subtotal,
    item_count: itemCount,
  };
}

async function fetchOwnedOrderHeader(db, orderId, userId) {
  const res = await db.query(
    `SELECT o.order_id, o.user_id, o.voucher_id, v.code AS voucher_code,
            o.recipient_name, o.recipient_phone, o.shipping_address,
            o.status, o.created_at, o.completed_at,
            t.line_count, t.total_quantity, t.subtotal,
            t.discount_amount, t.shipping_fee, t.total_amount
     FROM sales.orders AS o
     JOIN reporting.vw_order_totals AS t ON t.order_id = o.order_id
     LEFT JOIN marketing.vouchers AS v ON v.voucher_id = o.voucher_id
     WHERE o.order_id = $1 AND o.user_id = $2`,
    [orderId, userId],
  );
  return res.rows?.[0] ? formatOrderHeader(res.rows[0]) : null;
}

export function createCustomerRouter({ db, r2 }) {
  const router = Router();
  const guard = [authenticate(db), requireRole('CUSTOMER')];

  // --- Addresses ---
  router.get('/addresses', ...guard, async (req, res) => {
    const result = await db.query(
      `SELECT address_id, user_id, recipient_name, recipient_phone, address_text
       FROM accounts.addresses
       WHERE user_id = $1
       ORDER BY address_id DESC`,
      [req.user.user_id],
    );
    res.status(200).json({ items: result.rows.map(formatAddress) });
  });

  router.post('/addresses', ...guard, async (req, res) => {
    const input = addressCreateSchema.parse(req.body || {});
    const result = await db.query(
      `INSERT INTO accounts.addresses (user_id, recipient_name, recipient_phone, address_text)
       VALUES ($1, $2, $3, $4)
       RETURNING address_id, user_id, recipient_name, recipient_phone, address_text`,
      [req.user.user_id, input.recipient_name, input.recipient_phone, input.address_text],
    );
    res.status(201).json({ address: formatAddress(result.rows[0]) });
  });

  router.patch('/addresses/:addressId', ...guard, async (req, res) => {
    const addressId = parseBigIntId(req.params.addressId, 'address_id');
    const input = addressUpdateSchema.parse(req.body || {});

    const result = await db.query(
      `UPDATE accounts.addresses
       SET recipient_name = COALESCE($3, recipient_name),
           recipient_phone = COALESCE($4, recipient_phone),
           address_text = COALESCE($5, address_text)
       WHERE address_id = $1 AND user_id = $2
       RETURNING address_id, user_id, recipient_name, recipient_phone, address_text`,
      [
        addressId,
        req.user.user_id,
        input.recipient_name ?? null,
        input.recipient_phone ?? null,
        input.address_text ?? null,
      ],
    );

    if (!result.rows?.[0]) {
      throw new AppError(404, 'ADDRESS_NOT_FOUND', 'Không tìm thấy địa chỉ giao hàng.');
    }

    res.status(200).json({ address: formatAddress(result.rows[0]) });
  });

  router.delete('/addresses/:addressId', ...guard, async (req, res) => {
    const addressId = parseBigIntId(req.params.addressId, 'address_id');
    const result = await db.query(
      `DELETE FROM accounts.addresses
       WHERE address_id = $1 AND user_id = $2
       RETURNING address_id`,
      [addressId, req.user.user_id],
    );
    if (!result.rows?.[0]) {
      throw new AppError(404, 'ADDRESS_NOT_FOUND', 'Không tìm thấy địa chỉ giao hàng.');
    }
    res.status(200).json({ ok: true });
  });

  // --- Cart ---
  router.get('/cart', ...guard, async (req, res) => {
    const cart = await loadCustomerCart(db, r2, req.user.user_id);
    res.status(200).json(cart);
  });

  router.put('/cart/items', ...guard, async (req, res) => {
    const input = cartUpsertSchema.parse(req.body || {});
    await db.query(
      'CALL sales.sp_upsert_cart_item($1::bigint, $2::bigint, $3::integer)',
      [req.user.user_id, input.variant_id, input.quantity],
    );
    const cart = await loadCustomerCart(db, r2, req.user.user_id);
    res.status(200).json(cart);
  });

  router.delete('/cart/items/:variantId', ...guard, async (req, res) => {
    const variantId = parseBigIntId(req.params.variantId, 'variant_id');
    await db.query(
      'CALL sales.sp_upsert_cart_item($1::bigint, $2::bigint, 0)',
      [req.user.user_id, variantId],
    );
    const cart = await loadCustomerCart(db, r2, req.user.user_id);
    res.status(200).json(cart);
  });

  router.post('/cart/voucher-preview', ...guard, async (req, res) => {
    const input = voucherPreviewSchema.parse(req.body || {});
    const cart = await loadCustomerCart(db, r2, req.user.user_id);

    if (cart.items.length === 0 || cart.subtotal <= 0) {
      throw new AppError(409, 'CART_EMPTY', 'Giỏ hàng đang trống.');
    }

    const voucherRes = await db.query(
      `SELECT voucher_id, code
       FROM marketing.vouchers
       WHERE code = $1`,
      [input.voucher_code],
    );
    const voucher = voucherRes.rows?.[0];
    if (!voucher) {
      throw new AppError(400, 'VOUCHER_NOT_FOUND', 'Mã giảm giá không tồn tại.');
    }

    const discountRes = await db.query(
      `SELECT marketing.fn_voucher_discount($1::bigint, $2::numeric, CURRENT_TIMESTAMP) AS discount_amount`,
      [voucher.voucher_id, cart.subtotal],
    );
    const discountAmount = toInt(discountRes.rows?.[0]?.discount_amount) ?? 0;
    const totalAmount = cart.subtotal - discountAmount + COD_SHIPPING_FEE;

    res.status(200).json({
      valid: true,
      voucher_id: toId(voucher.voucher_id),
      code: voucher.code,
      subtotal: cart.subtotal,
      discount_amount: discountAmount,
      shipping_fee: COD_SHIPPING_FEE,
      total_amount: totalAmount,
    });
  });

  // --- Orders ---
  router.post('/orders/checkout', ...guard, async (req, res) => {
    const input = checkoutSchema.parse(req.body || {});
    const voucherCode =
      input.voucher_code && input.voucher_code.trim() !== ''
        ? input.voucher_code.trim().toUpperCase()
        : null;

    const checkoutRes = await db.query(
      'CALL sales.sp_checkout($1::bigint, $2::bigint, $3::text, NULL::bigint)',
      [req.user.user_id, input.address_id, voucherCode],
    );

    const createdOrderId = checkoutRes.rows?.[0]?.p_order_id;
    if (!createdOrderId) {
      throw new AppError(500, 'CHECKOUT_FAILED', 'Không thể xác nhận mã đơn hàng sau khi đặt.');
    }

    const order = await fetchOwnedOrderHeader(db, createdOrderId, req.user.user_id);
    res.status(201).json({ order });
  });

  router.get('/orders', ...guard, async (req, res) => {
    const { page, limit, offset } = sanitizePagination(req.query, {
      defaultLimit: 20,
      maxLimit: 100,
    });

    const [listRes, countRes] = await Promise.all([
      db.query(
        `SELECT o.order_id, o.user_id, o.voucher_id, v.code AS voucher_code,
                o.recipient_name, o.recipient_phone, o.shipping_address,
                o.status, o.created_at, o.completed_at,
                t.line_count, t.total_quantity, t.subtotal,
                t.discount_amount, t.shipping_fee, t.total_amount
         FROM sales.orders AS o
         JOIN reporting.vw_order_totals AS t ON t.order_id = o.order_id
         LEFT JOIN marketing.vouchers AS v ON v.voucher_id = o.voucher_id
         WHERE o.user_id = $1
         ORDER BY o.created_at DESC, o.order_id DESC
         LIMIT $2 OFFSET $3`,
        [req.user.user_id, limit, offset],
      ),
      db.query('SELECT COUNT(*)::int AS total FROM sales.orders WHERE user_id = $1', [
        req.user.user_id,
      ]),
    ]);

    res.status(200).json({
      items: listRes.rows.map(formatOrderHeader),
      total: Number(countRes.rows?.[0]?.total ?? 0),
      page,
      limit,
    });
  });

  router.get('/orders/:orderId', ...guard, async (req, res) => {
    const orderId = parseBigIntId(req.params.orderId, 'order_id');
    const order = await fetchOwnedOrderHeader(db, orderId, req.user.user_id);
    if (!order) {
      throw new AppError(404, 'ORDER_NOT_FOUND', 'Không tìm thấy đơn hàng.');
    }

    const [itemsRes, historyRes] = await Promise.all([
      db.query(
        `SELECT oi.order_item_id, oi.order_id, oi.variant_id, oi.quantity, oi.unit_price,
                v.product_id, v.sku,
                p.name AS product_name, p.slug,
                c.name AS color_name, c.hex_code,
                s.size_code,
                sales.fn_can_review($2::bigint, oi.order_item_id) AS can_review,
                r.rating AS review_rating, r.content AS review_content, r.created_at AS review_created_at,
                img.object_key AS primary_image_key
         FROM sales.order_items AS oi
         JOIN catalog.product_variants AS v ON v.variant_id = oi.variant_id
         JOIN catalog.products AS p ON p.product_id = v.product_id
         JOIN catalog.colors AS c ON c.color_id = v.color_id
         JOIN catalog.sizes AS s ON s.size_id = v.size_id
         LEFT JOIN sales.reviews AS r ON r.order_item_id = oi.order_item_id
         LEFT JOIN LATERAL (
           SELECT pi.object_key
           FROM catalog.product_images AS pi
           WHERE pi.product_id = p.product_id
           ORDER BY pi.sort_order ASC, pi.image_id ASC
           LIMIT 1
         ) AS img ON TRUE
         WHERE oi.order_id = $1
         ORDER BY oi.order_item_id ASC`,
        [orderId, req.user.user_id],
      ),
      db.query(
        `SELECT history_id, order_id, old_status, new_status, created_at
         FROM sales.order_status_history
         WHERE order_id = $1
         ORDER BY created_at DESC, history_id DESC`,
        [orderId],
      ),
    ]);

    const itemsWithUrls = await r2.attachImageUrls(
      itemsRes.rows,
      'primary_image_key',
      'primary_image_url',
    );

    res.status(200).json({
      order,
      items: itemsWithUrls.map((row) => {
        const qty = toInt(row.quantity) ?? 0;
        const unitPrice = toInt(row.unit_price) ?? 0;
        return {
          order_item_id: toId(row.order_item_id),
          order_id: toId(row.order_id),
          variant_id: toId(row.variant_id),
          product_id: toId(row.product_id),
          product_name: row.product_name,
          slug: row.slug,
          sku: row.sku,
          color_name: row.color_name,
          hex_code: row.hex_code ?? null,
          size_code: row.size_code,
          quantity: qty,
          unit_price: unitPrice,
          line_total: qty * unitPrice,
          primary_image_key: row.primary_image_key ?? null,
          primary_image_url: row.primary_image_url ?? null,
          can_review: Boolean(row.can_review),
          review:
            row.review_rating !== null && row.review_rating !== undefined
              ? {
                  order_item_id: toId(row.order_item_id),
                  rating: toInt(row.review_rating),
                  content: row.review_content ?? null,
                  created_at: row.review_created_at,
                }
              : null,
        };
      }),
      history: historyRes.rows.map(formatOrderHistory),
    });
  });

  router.post('/orders/:orderId/cancel', ...guard, async (req, res) => {
    const orderId = parseBigIntId(req.params.orderId, 'order_id');
    await db.query(
      "CALL sales.sp_change_order_status($1::bigint, $2::bigint, 'CANCELLED')",
      [req.user.user_id, orderId],
    );

    const [order, historyRes] = await Promise.all([
      fetchOwnedOrderHeader(db, orderId, req.user.user_id),
      db.query(
        `SELECT history_id, order_id, old_status, new_status, created_at
         FROM sales.order_status_history
         WHERE order_id = $1
         ORDER BY created_at DESC, history_id DESC`,
        [orderId],
      ),
    ]);

    res.status(200).json({
      order,
      history: historyRes.rows.map(formatOrderHistory),
    });
  });

  // --- Reviews ---
  router.post('/reviews', ...guard, async (req, res) => {
    const input = reviewCreateSchema.parse(req.body || {});

    const canRes = await db.query(
      'SELECT sales.fn_can_review($1::bigint, $2::bigint) AS can_review',
      [req.user.user_id, input.order_item_id],
    );

    if (!canRes.rows?.[0]?.can_review) {
      const checkRes = await db.query(
        `SELECT oi.order_item_id, o.user_id, o.status,
                r.order_item_id AS existing_review_id
         FROM sales.order_items AS oi
         JOIN sales.orders AS o ON o.order_id = oi.order_id
         LEFT JOIN sales.reviews AS r ON r.order_item_id = oi.order_item_id
         WHERE oi.order_item_id = $1`,
        [input.order_item_id],
      );
      const info = checkRes.rows?.[0];
      if (!info) {
        throw new AppError(404, 'ORDER_ITEM_NOT_FOUND', 'Không tìm thấy dòng đơn hàng.');
      }
      if (toId(info.user_id) !== req.user.user_id) {
        throw new AppError(403, 'FORBIDDEN', 'Bạn chỉ có thể đánh giá sản phẩm trong đơn hàng của chính mình.');
      }
      if (info.existing_review_id) {
        throw new AppError(409, 'REVIEW_ALREADY_EXISTS', 'Bạn đã đánh giá sản phẩm này rồi.');
      }
      throw new AppError(
        409,
        'ORDER_NOT_COMPLETED',
        'Chỉ có thể đánh giá sản phẩm thuộc đơn hàng đã hoàn thành.',
      );
    }

    const insertRes = await db.query(
      `INSERT INTO sales.reviews (order_item_id, rating, content)
       VALUES ($1, $2, $3)
       RETURNING order_item_id, rating, content, created_at`,
      [input.order_item_id, input.rating, input.content ?? null],
    );

    res.status(201).json({ review: formatReview(insertRes.rows[0]) });
  });

  router.patch('/reviews/:orderItemId', ...guard, async (req, res) => {
    const orderItemId = parseBigIntId(req.params.orderItemId, 'order_item_id');
    const input = reviewUpdateSchema.parse(req.body || {});

    const ownerRes = await db.query(
      `SELECT r.order_item_id, o.user_id
       FROM sales.reviews AS r
       JOIN sales.order_items AS oi ON oi.order_item_id = r.order_item_id
       JOIN sales.orders AS o ON o.order_id = oi.order_id
       WHERE r.order_item_id = $1`,
      [orderItemId],
    );

    const existing = ownerRes.rows?.[0];
    if (!existing) {
      throw new AppError(404, 'REVIEW_NOT_FOUND', 'Không tìm thấy đánh giá.');
    }
    if (toId(existing.user_id) !== req.user.user_id) {
      throw new AppError(403, 'FORBIDDEN', 'Bạn không có quyền chỉnh sửa đánh giá này.');
    }

    const updateContent = input.content !== undefined;
    const updateRes = await db.query(
      `UPDATE sales.reviews
       SET rating = COALESCE($2, rating),
           content = CASE WHEN $3::boolean THEN $4 ELSE content END
       WHERE order_item_id = $1
       RETURNING order_item_id, rating, content, created_at`,
      [orderItemId, input.rating ?? null, updateContent, updateContent ? input.content : null],
    );

    res.status(200).json({ review: formatReview(updateRes.rows[0]) });
  });

  return router;
}
