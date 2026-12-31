import { Router } from 'express';
import multer from 'multer';
import { authenticate, requireRole, serializeUser } from '../middleware/auth.js';
import { AppError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';
import {
  adminUserUpdateSchema,
  brandSchema,
  categorySchema,
  colorCreateSchema,
  colorUpdateSchema,
  genderEnum,
  imageConfirmSchema,
  imagePresignSchema,
  imageUpdateSchema,
  isoDateSchema,
  orderStatusEnum,
  orderStatusUpdateSchema,
  parseBigIntId,
  parseOptionalBigIntId,
  productCreateSchema,
  productUpdateSchema,
  receiptCreateSchema,
  receiptItemUpsertSchema,
  sanitizePagination,
  sizeSchema,
  supplierCreateSchema,
  supplierUpdateSchema,
  toId,
  toInt,
  userRoleEnum,
  variantCreateSchema,
  variantUpdateSchema,
  voucherCreateSchema,
  voucherUpdateSchema,
} from '../utils/validators.js';

const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 4 * 1024 * 1024,
    files: 1,
  },
}).any();

function formatVnDate(date) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

function getDefaultDateRange() {
  const now = new Date();
  const to = formatVnDate(now);
  const fromDate = new Date(now.getTime() - 29 * 24 * 60 * 60 * 1000);
  const from = formatVnDate(fromDate);
  return { from, to };
}

function parseOptionalBoolean(val) {
  if (val === undefined || val === null || val === '') return null;
  const s = String(val).trim().toLowerCase();
  if (s === 'true' || s === '1') return true;
  if (s === 'false' || s === '0') return false;
  throw new AppError(400, 'INVALID_BOOLEAN', 'Giá trị boolean không hợp lệ (true/false).');
}

function formatAdminProductSummary(row) {
  return {
    product_id: toId(row.product_id),
    product_name: row.product_name,
    slug: row.slug,
    gender: row.gender,
    is_active: Boolean(row.is_active),
    category_id: toId(row.category_id),
    category_name: row.category_name,
    brand_id: toId(row.brand_id),
    brand_name: row.brand_name,
    active_variant_count: toInt(row.active_variant_count) ?? 0,
    min_price: toInt(row.min_price),
    max_price: toInt(row.max_price),
    active_stock_quantity: toInt(row.active_stock_quantity) ?? 0,
    primary_image_key: row.primary_image_key ?? null,
    primary_image_url: row.primary_image_url ?? null,
  };
}

function formatVoucher(row) {
  return {
    voucher_id: toId(row.voucher_id),
    code: row.code,
    discount_amount: toInt(row.discount_amount),
    min_order_amount: toInt(row.min_order_amount) ?? 0,
    starts_at: row.starts_at,
    ends_at: row.ends_at,
    is_active: Boolean(row.is_active),
  };
}

function formatSupplier(row) {
  return {
    supplier_id: toId(row.supplier_id),
    name: row.name,
    phone: row.phone ?? null,
    email: row.email ?? null,
    address_text: row.address_text ?? null,
    is_active: Boolean(row.is_active),
  };
}

function formatAdminOrderHeader(row) {
  return {
    order_id: toId(row.order_id),
    user_id: toId(row.user_id),
    customer_name: row.customer_name ?? null,
    customer_email: row.customer_email ?? null,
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
    shipping_fee: toInt(row.shipping_fee) ?? 30000,
    total_amount: toInt(row.total_amount) ?? 0,
  };
}

function formatReceiptHeader(row) {
  return {
    receipt_id: toId(row.receipt_id),
    supplier_id: toId(row.supplier_id),
    supplier_name: row.supplier_name ?? null,
    created_by: toId(row.created_by),
    created_by_name: row.created_by_name ?? null,
    status: row.status,
    note: row.note ?? null,
    created_at: row.created_at,
    posted_at: row.posted_at ?? null,
    line_count: row.line_count !== undefined ? toInt(row.line_count) : undefined,
    total_quantity: row.total_quantity !== undefined ? toInt(row.total_quantity) : undefined,
    total_cost: row.total_cost !== undefined ? toInt(row.total_cost) : undefined,
  };
}

async function fetchReceiptDetail(executor, receiptId) {
  const headerRes = await executor.query(
    `SELECT sr.receipt_id, sr.supplier_id, s.name AS supplier_name,
            sr.created_by, u.full_name AS created_by_name,
            sr.status, sr.note, sr.created_at, sr.posted_at
     FROM warehouse.stock_receipts AS sr
     JOIN warehouse.suppliers AS s ON s.supplier_id = sr.supplier_id
     JOIN accounts.users AS u ON u.user_id = sr.created_by
     WHERE sr.receipt_id = $1`,
    [receiptId],
  );
  const headerRow = headerRes.rows?.[0];
  if (!headerRow) return null;

  const itemsRes = await executor.query(
    `SELECT ri.receipt_id, ri.variant_id, ri.quantity, ri.unit_cost,
            v.sku, v.product_id, v.selling_price,
            p.name AS product_name,
            c.name AS color_name,
            sz.size_code,
            COALESCE(i.stock_quantity, 0) AS current_stock
     FROM warehouse.stock_receipt_items AS ri
     JOIN catalog.product_variants AS v ON v.variant_id = ri.variant_id
     JOIN catalog.products AS p ON p.product_id = v.product_id
     JOIN catalog.colors AS c ON c.color_id = v.color_id
     JOIN catalog.sizes AS sz ON sz.size_id = v.size_id
     LEFT JOIN warehouse.inventory AS i ON i.variant_id = ri.variant_id
     WHERE ri.receipt_id = $1
     ORDER BY ri.variant_id ASC`,
    [receiptId],
  );

  let totalQty = 0;
  let totalCost = 0;
  const items = itemsRes.rows.map((r) => {
    const qty = toInt(r.quantity) ?? 0;
    const cost = toInt(r.unit_cost) ?? 0;
    const lineCost = qty * cost;
    totalQty += qty;
    totalCost += lineCost;
    return {
      receipt_id: toId(r.receipt_id),
      variant_id: toId(r.variant_id),
      product_id: toId(r.product_id),
      product_name: r.product_name,
      sku: r.sku,
      color_name: r.color_name,
      size_code: r.size_code,
      selling_price: toInt(r.selling_price),
      current_stock: toInt(r.current_stock) ?? 0,
      quantity: qty,
      unit_cost: cost,
      line_total: lineCost,
    };
  });

  return {
    receipt: formatReceiptHeader({
      ...headerRow,
      line_count: items.length,
      total_quantity: totalQty,
      total_cost: totalCost,
    }),
    items,
  };
}

async function fetchAdminOrderHeaderAndHistory(db, orderId) {
  const [headerRes, historyRes] = await Promise.all([
    db.query(
      `SELECT o.order_id, o.user_id, u.full_name AS customer_name, u.email AS customer_email,
              o.voucher_id, v.code AS voucher_code,
              o.recipient_name, o.recipient_phone, o.shipping_address,
              o.status, o.created_at, o.completed_at,
              t.line_count, t.total_quantity, t.subtotal,
              t.discount_amount, t.shipping_fee, t.total_amount
       FROM sales.orders AS o
       JOIN reporting.vw_order_totals AS t ON t.order_id = o.order_id
       JOIN accounts.users AS u ON u.user_id = o.user_id
       LEFT JOIN marketing.vouchers AS v ON v.voucher_id = o.voucher_id
       WHERE o.order_id = $1`,
      [orderId],
    ),
    db.query(
      `SELECT history_id, order_id, old_status, new_status, created_at
       FROM sales.order_status_history
       WHERE order_id = $1
       ORDER BY created_at DESC, history_id DESC`,
      [orderId],
    ),
  ]);

  const order = headerRes.rows?.[0] ? formatAdminOrderHeader(headerRes.rows[0]) : null;
  const history = historyRes.rows.map((h) => ({
    history_id: toId(h.history_id),
    order_id: toId(h.order_id),
    old_status: h.old_status ?? null,
    new_status: h.new_status,
    created_at: h.created_at,
  }));

  return { order, history };
}

export function createAdminRouter({ db, r2 }) {
  const router = Router();
  const staffGuard = [authenticate(db), requireRole('ADMIN', 'STAFF')];
  const adminOnlyGuard = [requireRole('ADMIN')];

  router.use(...staffGuard);

  // =========================================================================
  // 1. Dashboard & Reporting
  // =========================================================================
  router.get('/dashboard', async (req, res) => {
    const defaults = getDefaultDateRange();
    const from = req.query.from ? isoDateSchema.parse(String(req.query.from)) : defaults.from;
    const to = req.query.to ? isoDateSchema.parse(String(req.query.to)) : defaults.to;

    if (from > to) {
      throw new AppError(
        400,
        'INVALID_DATE_RANGE',
        'Ngày bắt đầu phải nhỏ hơn hoặc bằng ngày kết thúc.',
      );
    }

    const [summaryRes, dailyRes, bestRes, lowStockRes, statusRes] = await Promise.all([
      db.query(
        `SELECT from_date::text AS from_date,
                to_date::text AS to_date,
                completed_orders,
                sold_quantity,
                gross_merchandise_amount,
                discount_amount,
                net_merchandise_revenue,
                shipping_collected,
                cod_collected
         FROM reporting.fn_revenue_summary($1::date, $2::date)`,
        [from, to],
      ),
      db.query(
        `SELECT revenue_date::text AS revenue_date,
                completed_orders,
                sold_quantity,
                gross_merchandise_amount,
                discount_amount,
                net_merchandise_revenue,
                shipping_collected,
                cod_collected
         FROM reporting.vw_daily_revenue
         WHERE revenue_date BETWEEN $1::date AND $2::date
         ORDER BY revenue_date ASC`,
        [from, to],
      ),
      db.query(
        `SELECT product_id, product_name, slug, sold_quantity, completed_orders, gross_merchandise_sales
         FROM reporting.vw_best_selling_products
         ORDER BY sold_quantity DESC, product_id ASC
         LIMIT 10`,
      ),
      db.query(
        `SELECT variant_id, sku, product_id, product_name, color_name, size_code,
                stock_quantity, low_stock_threshold
         FROM reporting.vw_low_stock
         ORDER BY stock_quantity ASC, variant_id ASC
         LIMIT 20`,
      ),
      db.query(`SELECT status, COUNT(*)::int AS count FROM sales.orders GROUP BY status`),
    ]);

    const s = summaryRes.rows?.[0] || {};
    const ordersByStatus = {
      PENDING: 0,
      CONFIRMED: 0,
      SHIPPING: 0,
      COMPLETED: 0,
      CANCELLED: 0,
    };
    for (const row of statusRes.rows || []) {
      if (Object.prototype.hasOwnProperty.call(ordersByStatus, row.status)) {
        ordersByStatus[row.status] = Number(row.count || 0);
      }
    }

    res.status(200).json({
      range: { from, to },
      summary: {
        from_date: s.from_date || from,
        to_date: s.to_date || to,
        completed_orders: toInt(s.completed_orders) ?? 0,
        sold_quantity: toInt(s.sold_quantity) ?? 0,
        gross_merchandise_amount: toInt(s.gross_merchandise_amount) ?? 0,
        discount_amount: toInt(s.discount_amount) ?? 0,
        net_merchandise_revenue: toInt(s.net_merchandise_revenue) ?? 0,
        shipping_collected: toInt(s.shipping_collected) ?? 0,
        cod_collected: toInt(s.cod_collected) ?? 0,
      },
      daily_revenue: dailyRes.rows.map((r) => ({
        revenue_date: r.revenue_date,
        completed_orders: toInt(r.completed_orders) ?? 0,
        sold_quantity: toInt(r.sold_quantity) ?? 0,
        gross_merchandise_amount: toInt(r.gross_merchandise_amount) ?? 0,
        discount_amount: toInt(r.discount_amount) ?? 0,
        net_merchandise_revenue: toInt(r.net_merchandise_revenue) ?? 0,
        shipping_collected: toInt(r.shipping_collected) ?? 0,
        cod_collected: toInt(r.cod_collected) ?? 0,
      })),
      best_selling_products: bestRes.rows.map((r) => ({
        product_id: toId(r.product_id),
        product_name: r.product_name,
        slug: r.slug,
        sold_quantity: toInt(r.sold_quantity) ?? 0,
        completed_orders: toInt(r.completed_orders) ?? 0,
        gross_merchandise_sales: toInt(r.gross_merchandise_sales) ?? 0,
      })),
      low_stock: lowStockRes.rows.map((r) => ({
        variant_id: toId(r.variant_id),
        sku: r.sku,
        product_id: toId(r.product_id),
        product_name: r.product_name,
        color_name: r.color_name,
        size_code: r.size_code,
        stock_quantity: toInt(r.stock_quantity) ?? 0,
        low_stock_threshold: toInt(r.low_stock_threshold) ?? 5,
      })),
      orders_by_status: ordersByStatus,
    });
  });

  router.get('/inventory/low-stock', async (_req, res) => {
    const result = await db.query(
      `SELECT variant_id, sku, product_id, product_name, color_name, size_code,
              stock_quantity, low_stock_threshold
       FROM reporting.vw_low_stock
       ORDER BY stock_quantity ASC, variant_id ASC`,
    );
    const items = result.rows.map((r) => ({
      variant_id: toId(r.variant_id),
      sku: r.sku,
      product_id: toId(r.product_id),
      product_name: r.product_name,
      color_name: r.color_name,
      size_code: r.size_code,
      stock_quantity: toInt(r.stock_quantity) ?? 0,
      low_stock_threshold: toInt(r.low_stock_threshold) ?? 5,
    }));
    res.status(200).json({ items, total: items.length });
  });

  // =========================================================================
  // 2. Reference Tables: Categories, Brands, Colors, Sizes
  // =========================================================================
  router.get('/categories', async (_req, res) => {
    const result = await db.query(
      'SELECT category_id, name FROM catalog.categories ORDER BY name ASC, category_id ASC',
    );
    const items = result.rows.map((r) => ({ category_id: toId(r.category_id), name: r.name }));
    res.status(200).json({ items, total: items.length });
  });

  router.post('/categories', async (req, res) => {
    const input = categorySchema.parse(req.body || {});
    const result = await db.query(
      'INSERT INTO catalog.categories (name) VALUES ($1) RETURNING category_id, name',
      [input.name],
    );
    const r = result.rows[0];
    res.status(201).json({ category: { category_id: toId(r.category_id), name: r.name } });
  });

  router.patch('/categories/:categoryId', async (req, res) => {
    const id = parseBigIntId(req.params.categoryId, 'category_id');
    const input = categorySchema.parse(req.body || {});
    const result = await db.query(
      'UPDATE catalog.categories SET name = $2 WHERE category_id = $1 RETURNING category_id, name',
      [id, input.name],
    );
    const r = result.rows?.[0];
    if (!r) throw new AppError(404, 'CATEGORY_NOT_FOUND', 'Không tìm thấy danh mục.');
    res.status(200).json({ category: { category_id: toId(r.category_id), name: r.name } });
  });

  router.delete('/categories/:categoryId', async (req, res) => {
    const id = parseBigIntId(req.params.categoryId, 'category_id');
    const result = await db.query(
      'DELETE FROM catalog.categories WHERE category_id = $1 RETURNING category_id',
      [id],
    );
    if (!result.rows?.[0]) throw new AppError(404, 'CATEGORY_NOT_FOUND', 'Không tìm thấy danh mục.');
    res.status(200).json({ ok: true });
  });

  router.get('/brands', async (_req, res) => {
    const result = await db.query(
      'SELECT brand_id, name FROM catalog.brands ORDER BY name ASC, brand_id ASC',
    );
    const items = result.rows.map((r) => ({ brand_id: toId(r.brand_id), name: r.name }));
    res.status(200).json({ items, total: items.length });
  });

  router.post('/brands', async (req, res) => {
    const input = brandSchema.parse(req.body || {});
    const result = await db.query(
      'INSERT INTO catalog.brands (name) VALUES ($1) RETURNING brand_id, name',
      [input.name],
    );
    const r = result.rows[0];
    res.status(201).json({ brand: { brand_id: toId(r.brand_id), name: r.name } });
  });

  router.patch('/brands/:brandId', async (req, res) => {
    const id = parseBigIntId(req.params.brandId, 'brand_id');
    const input = brandSchema.parse(req.body || {});
    const result = await db.query(
      'UPDATE catalog.brands SET name = $2 WHERE brand_id = $1 RETURNING brand_id, name',
      [id, input.name],
    );
    const r = result.rows?.[0];
    if (!r) throw new AppError(404, 'BRAND_NOT_FOUND', 'Không tìm thấy thương hiệu.');
    res.status(200).json({ brand: { brand_id: toId(r.brand_id), name: r.name } });
  });

  router.delete('/brands/:brandId', async (req, res) => {
    const id = parseBigIntId(req.params.brandId, 'brand_id');
    const result = await db.query(
      'DELETE FROM catalog.brands WHERE brand_id = $1 RETURNING brand_id',
      [id],
    );
    if (!result.rows?.[0]) throw new AppError(404, 'BRAND_NOT_FOUND', 'Không tìm thấy thương hiệu.');
    res.status(200).json({ ok: true });
  });

  router.get('/colors', async (_req, res) => {
    const result = await db.query(
      'SELECT color_id, name, hex_code FROM catalog.colors ORDER BY name ASC, color_id ASC',
    );
    const items = result.rows.map((r) => ({
      color_id: toId(r.color_id),
      name: r.name,
      hex_code: r.hex_code ?? null,
    }));
    res.status(200).json({ items, total: items.length });
  });

  router.post('/colors', async (req, res) => {
    const input = colorCreateSchema.parse(req.body || {});
    const result = await db.query(
      'INSERT INTO catalog.colors (name, hex_code) VALUES ($1, $2) RETURNING color_id, name, hex_code',
      [input.name, input.hex_code ?? null],
    );
    const r = result.rows[0];
    res.status(201).json({
      color: { color_id: toId(r.color_id), name: r.name, hex_code: r.hex_code ?? null },
    });
  });

  router.patch('/colors/:colorId', async (req, res) => {
    const id = parseBigIntId(req.params.colorId, 'color_id');
    const input = colorUpdateSchema.parse(req.body || {});
    const updateHex = input.hex_code !== undefined;
    const result = await db.query(
      `UPDATE catalog.colors
       SET name = COALESCE($2, name),
           hex_code = CASE WHEN $3::boolean THEN $4 ELSE hex_code END
       WHERE color_id = $1
       RETURNING color_id, name, hex_code`,
      [id, input.name ?? null, updateHex, updateHex ? input.hex_code : null],
    );
    const r = result.rows?.[0];
    if (!r) throw new AppError(404, 'COLOR_NOT_FOUND', 'Không tìm thấy màu sắc.');
    res.status(200).json({
      color: { color_id: toId(r.color_id), name: r.name, hex_code: r.hex_code ?? null },
    });
  });

  router.delete('/colors/:colorId', async (req, res) => {
    const id = parseBigIntId(req.params.colorId, 'color_id');
    const result = await db.query(
      'DELETE FROM catalog.colors WHERE color_id = $1 RETURNING color_id',
      [id],
    );
    if (!result.rows?.[0]) throw new AppError(404, 'COLOR_NOT_FOUND', 'Không tìm thấy màu sắc.');
    res.status(200).json({ ok: true });
  });

  router.get('/sizes', async (_req, res) => {
    const result = await db.query(
      'SELECT size_id, size_code FROM catalog.sizes ORDER BY size_id ASC',
    );
    const items = result.rows.map((r) => ({ size_id: toId(r.size_id), size_code: r.size_code }));
    res.status(200).json({ items, total: items.length });
  });

  router.post('/sizes', async (req, res) => {
    const input = sizeSchema.parse(req.body || {});
    const result = await db.query(
      'INSERT INTO catalog.sizes (size_code) VALUES ($1) RETURNING size_id, size_code',
      [input.size_code],
    );
    const r = result.rows[0];
    res.status(201).json({ size: { size_id: toId(r.size_id), size_code: r.size_code } });
  });

  router.patch('/sizes/:sizeId', async (req, res) => {
    const id = parseBigIntId(req.params.sizeId, 'size_id');
    const input = sizeSchema.parse(req.body || {});
    const result = await db.query(
      'UPDATE catalog.sizes SET size_code = $2 WHERE size_id = $1 RETURNING size_id, size_code',
      [id, input.size_code],
    );
    const r = result.rows?.[0];
    if (!r) throw new AppError(404, 'SIZE_NOT_FOUND', 'Không tìm thấy kích cỡ.');
    res.status(200).json({ size: { size_id: toId(r.size_id), size_code: r.size_code } });
  });

  router.delete('/sizes/:sizeId', async (req, res) => {
    const id = parseBigIntId(req.params.sizeId, 'size_id');
    const result = await db.query(
      'DELETE FROM catalog.sizes WHERE size_id = $1 RETURNING size_id',
      [id],
    );
    if (!result.rows?.[0]) throw new AppError(404, 'SIZE_NOT_FOUND', 'Không tìm thấy kích cỡ.');
    res.status(200).json({ ok: true });
  });

  // =========================================================================
  // 3. Products & Variants
  // =========================================================================
  router.get('/products', async (req, res) => {
    const keyword =
      typeof req.query.q === 'string' && req.query.q.trim() !== '' ? req.query.q.trim() : null;
    const categoryId = parseOptionalBigIntId(req.query.category_id, 'category_id');
    const brandId = parseOptionalBigIntId(req.query.brand_id, 'brand_id');
    const isActive = parseOptionalBoolean(req.query.is_active);
    let gender = null;
    if (req.query.gender !== undefined && String(req.query.gender).trim() !== '') {
      gender = genderEnum.parse(String(req.query.gender).trim().toUpperCase());
    }
    const { page, limit, offset } = sanitizePagination(req.query, {
      defaultLimit: 50,
      maxLimit: 100,
    });

    const whereClause = `
      WHERE ($2::bigint IS NULL OR p.category_id = $2)
        AND ($3::bigint IS NULL OR p.brand_id = $3)
        AND ($4::text IS NULL OR p.gender = $4)
        AND ($5::boolean IS NULL OR p.is_active = $5)
        AND (
          $1::text IS NULL OR btrim($1) = ''
          OR strpos(lower(p.product_name), lower(btrim($1))) > 0
          OR strpos(lower(p.brand_name), lower(btrim($1))) > 0
          OR strpos(lower(p.slug), lower(btrim($1))) > 0
        )
    `;

    const [listRes, countRes] = await Promise.all([
      db.query(
        `SELECT p.*
         FROM reporting.vw_product_summary AS p
         ${whereClause}
         ORDER BY p.product_id DESC
         LIMIT $6 OFFSET $7`,
        [keyword, categoryId, brandId, gender, isActive, limit, offset],
      ),
      db.query(
        `SELECT COUNT(*)::int AS total FROM reporting.vw_product_summary AS p ${whereClause}`,
        [keyword, categoryId, brandId, gender, isActive],
      ),
    ]);

    const withUrls = await r2.attachImageUrls(
      listRes.rows,
      'primary_image_key',
      'primary_image_url',
    );

    res.status(200).json({
      items: withUrls.map(formatAdminProductSummary),
      total: Number(countRes.rows?.[0]?.total ?? 0),
      page,
      limit,
    });
  });

  router.get('/products/:productId', async (req, res) => {
    const productId = parseBigIntId(req.params.productId, 'product_id');

    const prodRes = await db.query(
      `SELECT p.product_id, p.category_id, c.name AS category_name,
              p.brand_id, b.name AS brand_name,
              p.name, p.slug, p.description, p.gender, p.is_active, p.created_at
       FROM catalog.products AS p
       JOIN catalog.categories AS c ON c.category_id = p.category_id
       JOIN catalog.brands AS b ON b.brand_id = p.brand_id
       WHERE p.product_id = $1`,
      [productId],
    );
    const prod = prodRes.rows?.[0];
    if (!prod) {
      throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Không tìm thấy sản phẩm.');
    }

    const [variantsRes, imagesRes] = await Promise.all([
      db.query(
        `SELECT v.variant_id, v.product_id, v.sku, v.selling_price, v.is_active,
                COALESCE(i.stock_quantity, 0) AS stock_quantity,
                c.color_id, c.name AS color_name, c.hex_code,
                s.size_id, s.size_code
         FROM catalog.product_variants AS v
         JOIN catalog.colors AS c ON c.color_id = v.color_id
         JOIN catalog.sizes AS s ON s.size_id = v.size_id
         LEFT JOIN warehouse.inventory AS i ON i.variant_id = v.variant_id
         WHERE v.product_id = $1
         ORDER BY v.variant_id ASC`,
        [productId],
      ),
      db.query(
        `SELECT image_id, product_id, object_key, alt_text, sort_order
         FROM catalog.product_images
         WHERE product_id = $1
         ORDER BY sort_order ASC, image_id ASC`,
        [productId],
      ),
    ]);

    const imagesWithUrls = await r2.attachImageUrls(imagesRes.rows, 'object_key', 'image_url');

    res.status(200).json({
      product: {
        product_id: toId(prod.product_id),
        category_id: toId(prod.category_id),
        category_name: prod.category_name,
        brand_id: toId(prod.brand_id),
        brand_name: prod.brand_name,
        name: prod.name,
        slug: prod.slug,
        description: prod.description ?? null,
        gender: prod.gender,
        is_active: Boolean(prod.is_active),
        created_at: prod.created_at,
      },
      variants: variantsRes.rows.map((v) => ({
        variant_id: toId(v.variant_id),
        product_id: toId(v.product_id),
        sku: v.sku,
        selling_price: toInt(v.selling_price),
        stock_quantity: toInt(v.stock_quantity) ?? 0,
        color_id: toId(v.color_id),
        color_name: v.color_name,
        hex_code: v.hex_code ?? null,
        size_id: toId(v.size_id),
        size_code: v.size_code,
        is_active: Boolean(v.is_active),
      })),
      images: imagesWithUrls.map((img) => ({
        image_id: toId(img.image_id),
        product_id: toId(img.product_id),
        object_key: img.object_key,
        alt_text: img.alt_text ?? null,
        sort_order: toInt(img.sort_order) ?? 0,
        image_url: img.image_url ?? null,
      })),
    });
  });

  router.post('/products', async (req, res) => {
    const input = productCreateSchema.parse(req.body || {});
    const result = await db.query(
      `INSERT INTO catalog.products
         (category_id, brand_id, name, slug, description, gender, is_active)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING product_id, category_id, brand_id, name, slug, description, gender, is_active, created_at`,
      [
        input.category_id,
        input.brand_id,
        input.name,
        input.slug,
        input.description ?? null,
        input.gender,
        input.is_active,
      ],
    );
    const p = result.rows[0];
    res.status(201).json({
      product: {
        product_id: toId(p.product_id),
        category_id: toId(p.category_id),
        brand_id: toId(p.brand_id),
        name: p.name,
        slug: p.slug,
        description: p.description ?? null,
        gender: p.gender,
        is_active: Boolean(p.is_active),
        created_at: p.created_at,
      },
    });
  });

  router.patch('/products/:productId', async (req, res) => {
    const productId = parseBigIntId(req.params.productId, 'product_id');
    const input = productUpdateSchema.parse(req.body || {});
    const updateDesc = input.description !== undefined;

    const result = await db.query(
      `UPDATE catalog.products
       SET category_id = COALESCE($2, category_id),
           brand_id = COALESCE($3, brand_id),
           name = COALESCE($4, name),
           slug = COALESCE($5, slug),
           description = CASE WHEN $6::boolean THEN $7 ELSE description END,
           gender = COALESCE($8, gender),
           is_active = COALESCE($9, is_active)
       WHERE product_id = $1
       RETURNING product_id, category_id, brand_id, name, slug, description, gender, is_active, created_at`,
      [
        productId,
        input.category_id ?? null,
        input.brand_id ?? null,
        input.name ?? null,
        input.slug ?? null,
        updateDesc,
        updateDesc ? input.description : null,
        input.gender ?? null,
        input.is_active ?? null,
      ],
    );
    const p = result.rows?.[0];
    if (!p) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Không tìm thấy sản phẩm.');

    res.status(200).json({
      product: {
        product_id: toId(p.product_id),
        category_id: toId(p.category_id),
        brand_id: toId(p.brand_id),
        name: p.name,
        slug: p.slug,
        description: p.description ?? null,
        gender: p.gender,
        is_active: Boolean(p.is_active),
        created_at: p.created_at,
      },
    });
  });

  router.get('/variants', async (req, res) => {
    const keyword =
      typeof req.query.q === 'string' && req.query.q.trim() !== '' ? req.query.q.trim() : null;
    const productId = parseOptionalBigIntId(req.query.product_id, 'product_id');
    const isActive = parseOptionalBoolean(req.query.is_active);

    const result = await db.query(
      `SELECT v.variant_id, v.product_id, p.name AS product_name,
              v.sku, v.selling_price, v.is_active,
              c.color_id, c.name AS color_name, c.hex_code,
              s.size_id, s.size_code,
              COALESCE(i.stock_quantity, 0) AS stock_quantity
       FROM catalog.product_variants AS v
       JOIN catalog.products AS p ON p.product_id = v.product_id
       JOIN catalog.colors AS c ON c.color_id = v.color_id
       JOIN catalog.sizes AS s ON s.size_id = v.size_id
       LEFT JOIN warehouse.inventory AS i ON i.variant_id = v.variant_id
       WHERE ($2::bigint IS NULL OR v.product_id = $2)
         AND ($3::boolean IS NULL OR v.is_active = $3)
         AND (
           $1::text IS NULL OR btrim($1) = ''
           OR strpos(lower(v.sku), lower(btrim($1))) > 0
           OR strpos(lower(p.name), lower(btrim($1))) > 0
         )
       ORDER BY p.product_id DESC, v.variant_id ASC
       LIMIT 200`,
      [keyword, productId, isActive],
    );

    const items = result.rows.map((v) => ({
      variant_id: toId(v.variant_id),
      product_id: toId(v.product_id),
      product_name: v.product_name,
      sku: v.sku,
      selling_price: toInt(v.selling_price),
      stock_quantity: toInt(v.stock_quantity) ?? 0,
      color_id: toId(v.color_id),
      color_name: v.color_name,
      hex_code: v.hex_code ?? null,
      size_id: toId(v.size_id),
      size_code: v.size_code,
      is_active: Boolean(v.is_active),
    }));
    res.status(200).json({ items, total: items.length });
  });

  router.post('/products/:productId/variants', async (req, res) => {
    const productId = parseBigIntId(req.params.productId, 'product_id');
    const input = variantCreateSchema.parse(req.body || {});

    const result = await db.query(
      `INSERT INTO catalog.product_variants
         (product_id, color_id, size_id, sku, selling_price, is_active)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING variant_id, product_id, color_id, size_id, sku, selling_price, is_active`,
      [productId, input.color_id, input.size_id, input.sku, input.selling_price, input.is_active],
    );

    const v = result.rows[0];
    res.status(201).json({
      variant: {
        variant_id: toId(v.variant_id),
        product_id: toId(v.product_id),
        color_id: toId(v.color_id),
        size_id: toId(v.size_id),
        sku: v.sku,
        selling_price: toInt(v.selling_price),
        stock_quantity: 0,
        is_active: Boolean(v.is_active),
      },
    });
  });

  router.patch('/variants/:variantId', async (req, res) => {
    const variantId = parseBigIntId(req.params.variantId, 'variant_id');
    const body = req.body || {};
    if (
      body.product_id !== undefined ||
      body.color_id !== undefined ||
      body.size_id !== undefined ||
      body.sku !== undefined
    ) {
      throw new AppError(
        400,
        'VARIANT_IDENTITY_IMMUTABLE',
        'Không thể thay đổi sản phẩm, màu sắc, kích cỡ hoặc mã SKU sau khi đã tạo.',
      );
    }

    const input = variantUpdateSchema.parse(body);

    // Strictly update ONLY selling_price and is_active per 09_permissions.sql
    const result = await db.query(
      `UPDATE catalog.product_variants
       SET selling_price = COALESCE($2, selling_price),
           is_active = COALESCE($3, is_active)
       WHERE variant_id = $1
       RETURNING variant_id, product_id, color_id, size_id, sku, selling_price, is_active`,
      [variantId, input.selling_price ?? null, input.is_active ?? null],
    );
    const v = result.rows?.[0];
    if (!v) throw new AppError(404, 'VARIANT_NOT_FOUND', 'Không tìm thấy biến thể sản phẩm.');

    res.status(200).json({
      variant: {
        variant_id: toId(v.variant_id),
        product_id: toId(v.product_id),
        color_id: toId(v.color_id),
        size_id: toId(v.size_id),
        sku: v.sku,
        selling_price: toInt(v.selling_price),
        is_active: Boolean(v.is_active),
      },
    });
  });

  // =========================================================================
  // 4. Product Images (Cloudflare R2)
  // =========================================================================
  router.post('/products/:productId/images/upload', (req, res, next) => {
    uploadMiddleware(req, res, (err) => {
      if (err) return next(err);
      return next();
    });
  }, async (req, res) => {
    const productId = parseBigIntId(req.params.productId, 'product_id');
    const file = req.file || (Array.isArray(req.files) ? req.files[0] : null);
    if (!file || !file.buffer) {
      throw new AppError(400, 'FILE_REQUIRED', 'Vui lòng chọn tệp ảnh (JPEG, PNG hoặc WebP).');
    }

    const existsRes = await db.query(
      'SELECT product_id FROM catalog.products WHERE product_id = $1',
      [productId],
    );
    if (!existsRes.rows?.[0]) {
      throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Không tìm thấy sản phẩm.');
    }

    const altTextRaw = req.body?.alt_text;
    const altText =
      typeof altTextRaw === 'string' && altTextRaw.trim() !== '' ? altTextRaw.trim().slice(0, 255) : null;
    const sortOrderRaw = req.body?.sort_order ?? 0;
    const sortOrder = Number.parseInt(String(sortOrderRaw), 10);
    if (!Number.isInteger(sortOrder) || sortOrder < 0 || sortOrder > 10000) {
      throw new AppError(400, 'INVALID_SORT_ORDER', 'Thứ tự hiển thị (sort_order) phải là số nguyên >= 0.');
    }

    const uploaded = await r2.uploadProductImage({ productId, buffer: file.buffer });

    try {
      const insertRes = await db.query(
        `INSERT INTO catalog.product_images (product_id, object_key, alt_text, sort_order)
         VALUES ($1, $2, $3, $4)
         RETURNING image_id, product_id, object_key, alt_text, sort_order`,
        [productId, uploaded.objectKey, altText, sortOrder],
      );
      const row = insertRes.rows[0];
      res.status(201).json({
        image: {
          image_id: toId(row.image_id),
          product_id: toId(row.product_id),
          object_key: row.object_key,
          alt_text: row.alt_text ?? null,
          sort_order: toInt(row.sort_order) ?? 0,
          image_url: uploaded.imageUrl ?? (await r2.resolveImageUrl(row.object_key)),
        },
      });
    } catch (dbErr) {
      try {
        await r2.deleteOwnedObject(uploaded.objectKey);
      } catch (cleanupErr) {
        logger.error('Failed to compensate R2 object after DB insert failure', {
          objectKey: uploaded.objectKey,
          error: cleanupErr,
        });
      }
      throw dbErr;
    }
  });

  router.post('/products/:productId/images/presign', async (req, res) => {
    const productId = parseBigIntId(req.params.productId, 'product_id');
    const existsRes = await db.query(
      'SELECT product_id FROM catalog.products WHERE product_id = $1',
      [productId],
    );
    if (!existsRes.rows?.[0]) {
      throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Không tìm thấy sản phẩm.');
    }

    const input = imagePresignSchema.parse(req.body || {});
    const presigned = await r2.createPresignedUpload({
      productId,
      contentType: input.contentType,
      contentLength: input.contentLength,
    });

    res.status(200).json({
      object_key: presigned.objectKey,
      upload_url: presigned.uploadUrl,
      expires_in: presigned.expiresIn,
      headers: presigned.headers,
    });
  });

  router.post('/products/:productId/images/confirm', async (req, res) => {
    const productId = parseBigIntId(req.params.productId, 'product_id');
    const existsRes = await db.query(
      'SELECT product_id FROM catalog.products WHERE product_id = $1',
      [productId],
    );
    if (!existsRes.rows?.[0]) {
      throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Không tìm thấy sản phẩm.');
    }

    const input = imageConfirmSchema.parse(req.body || {});
    await r2.verifyUploadedObject(input.object_key, productId);

    const insertRes = await db.query(
      `INSERT INTO catalog.product_images (product_id, object_key, alt_text, sort_order)
       VALUES ($1, $2, $3, $4)
       RETURNING image_id, product_id, object_key, alt_text, sort_order`,
      [productId, input.object_key, input.alt_text ?? null, input.sort_order],
    );
    const row = insertRes.rows[0];

    res.status(201).json({
      image: {
        image_id: toId(row.image_id),
        product_id: toId(row.product_id),
        object_key: row.object_key,
        alt_text: row.alt_text ?? null,
        sort_order: toInt(row.sort_order) ?? 0,
        image_url: await r2.resolveImageUrl(row.object_key),
      },
    });
  });

  router.patch('/images/:imageId', async (req, res) => {
    const imageId = parseBigIntId(req.params.imageId, 'image_id');
    const input = imageUpdateSchema.parse(req.body || {});
    const updateAlt = input.alt_text !== undefined;

    const result = await db.query(
      `UPDATE catalog.product_images
       SET alt_text = CASE WHEN $2::boolean THEN $3 ELSE alt_text END,
           sort_order = COALESCE($4, sort_order)
       WHERE image_id = $1
       RETURNING image_id, product_id, object_key, alt_text, sort_order`,
      [imageId, updateAlt, updateAlt ? input.alt_text : null, input.sort_order ?? null],
    );
    const row = result.rows?.[0];
    if (!row) throw new AppError(404, 'IMAGE_NOT_FOUND', 'Không tìm thấy hình ảnh.');

    res.status(200).json({
      image: {
        image_id: toId(row.image_id),
        product_id: toId(row.product_id),
        object_key: row.object_key,
        alt_text: row.alt_text ?? null,
        sort_order: toInt(row.sort_order) ?? 0,
        image_url: await r2.resolveImageUrl(row.object_key),
      },
    });
  });

  router.delete('/images/:imageId', async (req, res) => {
    const imageId = parseBigIntId(req.params.imageId, 'image_id');
    const result = await db.query(
      'DELETE FROM catalog.product_images WHERE image_id = $1 RETURNING image_id, object_key',
      [imageId],
    );
    const deleted = result.rows?.[0];
    if (!deleted) {
      throw new AppError(404, 'IMAGE_NOT_FOUND', 'Không tìm thấy hình ảnh.');
    }

    // Only delete the underlying R2/local file if no other catalog.product_images row still references it
    const remainingRef = await db.query(
      'SELECT 1 FROM catalog.product_images WHERE object_key = $1 LIMIT 1',
      [deleted.object_key],
    );

    if ((remainingRef.rows?.length ?? 0) === 0 && r2.isOwnedProductKey(deleted.object_key)) {
      try {
        await r2.deleteOwnedObject(deleted.object_key);
      } catch (err) {
        logger.warn('Deleted image row from DB, but R2 cleanup returned an error', {
          imageId: deleted.image_id,
          objectKey: deleted.object_key,
          error: err,
        });
      }
    }

    res.status(200).json({ ok: true });
  });

  // =========================================================================
  // 5. Orders Management
  // =========================================================================
  router.get('/orders', async (req, res) => {
    let status = null;
    if (req.query.status !== undefined && String(req.query.status).trim() !== '') {
      status = orderStatusEnum.parse(String(req.query.status).trim().toUpperCase());
    }
    const { page, limit, offset } = sanitizePagination(req.query, {
      defaultLimit: 25,
      maxLimit: 100,
    });

    const [listRes, countRes] = await Promise.all([
      db.query(
        `SELECT o.order_id, o.user_id, u.full_name AS customer_name, u.email AS customer_email,
                o.voucher_id, v.code AS voucher_code,
                o.recipient_name, o.recipient_phone, o.shipping_address,
                o.status, o.created_at, o.completed_at,
                t.line_count, t.total_quantity, t.subtotal,
                t.discount_amount, t.shipping_fee, t.total_amount
         FROM sales.orders AS o
         JOIN reporting.vw_order_totals AS t ON t.order_id = o.order_id
         JOIN accounts.users AS u ON u.user_id = o.user_id
         LEFT JOIN marketing.vouchers AS v ON v.voucher_id = o.voucher_id
         WHERE ($1::text IS NULL OR o.status = $1)
         ORDER BY o.created_at DESC, o.order_id DESC
         LIMIT $2 OFFSET $3`,
        [status, limit, offset],
      ),
      db.query(
        'SELECT COUNT(*)::int AS total FROM sales.orders WHERE ($1::text IS NULL OR status = $1)',
        [status],
      ),
    ]);

    res.status(200).json({
      items: listRes.rows.map(formatAdminOrderHeader),
      total: Number(countRes.rows?.[0]?.total ?? 0),
      page,
      limit,
    });
  });

  router.get('/orders/:orderId', async (req, res) => {
    const orderId = parseBigIntId(req.params.orderId, 'order_id');
    const { order, history } = await fetchAdminOrderHeaderAndHistory(db, orderId);
    if (!order) {
      throw new AppError(404, 'ORDER_NOT_FOUND', 'Không tìm thấy đơn hàng.');
    }

    const itemsRes = await db.query(
      `SELECT oi.order_item_id, oi.order_id, oi.variant_id, oi.quantity, oi.unit_price,
              v.product_id, v.sku,
              p.name AS product_name, p.slug,
              c.name AS color_name, c.hex_code,
              s.size_code
       FROM sales.order_items AS oi
       JOIN catalog.product_variants AS v ON v.variant_id = oi.variant_id
       JOIN catalog.products AS p ON p.product_id = v.product_id
       JOIN catalog.colors AS c ON c.color_id = v.color_id
       JOIN catalog.sizes AS s ON s.size_id = v.size_id
       WHERE oi.order_id = $1
       ORDER BY oi.order_item_id ASC`,
      [orderId],
    );

    res.status(200).json({
      order,
      items: itemsRes.rows.map((r) => {
        const qty = toInt(r.quantity) ?? 0;
        const unitPrice = toInt(r.unit_price) ?? 0;
        return {
          order_item_id: toId(r.order_item_id),
          order_id: toId(r.order_id),
          variant_id: toId(r.variant_id),
          product_id: toId(r.product_id),
          product_name: r.product_name,
          slug: r.slug,
          sku: r.sku,
          color_name: r.color_name,
          hex_code: r.hex_code ?? null,
          size_code: r.size_code,
          quantity: qty,
          unit_price: unitPrice,
          line_total: qty * unitPrice,
        };
      }),
      history,
    });
  });

  router.patch('/orders/:orderId/status', async (req, res) => {
    const orderId = parseBigIntId(req.params.orderId, 'order_id');
    const input = orderStatusUpdateSchema.parse(req.body || {});

    await db.query(
      'CALL sales.sp_change_order_status($1::bigint, $2::bigint, $3::text)',
      [req.user.user_id, orderId, input.status],
    );

    const { order, history } = await fetchAdminOrderHeaderAndHistory(db, orderId);
    res.status(200).json({ order, history });
  });

  // =========================================================================
  // 6. Vouchers
  // =========================================================================
  router.get('/vouchers', async (req, res) => {
    const isActive = parseOptionalBoolean(req.query.is_active);
    const result = await db.query(
      `SELECT voucher_id, code, discount_amount, min_order_amount, starts_at, ends_at, is_active
       FROM marketing.vouchers
       WHERE ($1::boolean IS NULL OR is_active = $1)
       ORDER BY voucher_id DESC`,
      [isActive],
    );
    const items = result.rows.map(formatVoucher);
    res.status(200).json({ items, total: items.length });
  });

  router.post('/vouchers', async (req, res) => {
    const input = voucherCreateSchema.parse(req.body || {});
    const result = await db.query(
      `INSERT INTO marketing.vouchers
         (code, discount_amount, min_order_amount, starts_at, ends_at, is_active)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING voucher_id, code, discount_amount, min_order_amount, starts_at, ends_at, is_active`,
      [
        input.code,
        input.discount_amount,
        input.min_order_amount,
        input.starts_at,
        input.ends_at,
        input.is_active,
      ],
    );
    res.status(201).json({ voucher: formatVoucher(result.rows[0]) });
  });

  router.patch('/vouchers/:voucherId', async (req, res) => {
    const voucherId = parseBigIntId(req.params.voucherId, 'voucher_id');
    const body = req.body || {};
    if (body.code !== undefined) {
      throw new AppError(
        400,
        'VOUCHER_CODE_IMMUTABLE',
        'Không thể thay đổi mã voucher (code) sau khi đã tạo.',
      );
    }

    const input = voucherUpdateSchema.parse(body);
    if (
      input.starts_at &&
      input.ends_at &&
      new Date(input.ends_at).getTime() <= new Date(input.starts_at).getTime()
    ) {
      throw new AppError(400, 'INVALID_VOUCHER_DATES', 'Thời gian kết thúc phải sau thời gian bắt đầu.');
    }

    const result = await db.query(
      `UPDATE marketing.vouchers
       SET discount_amount = COALESCE($2, discount_amount),
           min_order_amount = COALESCE($3, min_order_amount),
           starts_at = COALESCE($4::timestamptz, starts_at),
           ends_at = COALESCE($5::timestamptz, ends_at),
           is_active = COALESCE($6, is_active)
       WHERE voucher_id = $1
       RETURNING voucher_id, code, discount_amount, min_order_amount, starts_at, ends_at, is_active`,
      [
        voucherId,
        input.discount_amount ?? null,
        input.min_order_amount ?? null,
        input.starts_at ?? null,
        input.ends_at ?? null,
        input.is_active ?? null,
      ],
    );
    const row = result.rows?.[0];
    if (!row) throw new AppError(404, 'VOUCHER_NOT_FOUND', 'Không tìm thấy mã giảm giá.');
    res.status(200).json({ voucher: formatVoucher(row) });
  });

  // =========================================================================
  // 7. Suppliers
  // =========================================================================
  router.get('/suppliers', async (req, res) => {
    const isActive = parseOptionalBoolean(req.query.is_active);
    const result = await db.query(
      `SELECT supplier_id, name, phone, email, address_text, is_active
       FROM warehouse.suppliers
       WHERE ($1::boolean IS NULL OR is_active = $1)
       ORDER BY supplier_id DESC`,
      [isActive],
    );
    const items = result.rows.map(formatSupplier);
    res.status(200).json({ items, total: items.length });
  });

  router.post('/suppliers', async (req, res) => {
    const input = supplierCreateSchema.parse(req.body || {});
    const result = await db.query(
      `INSERT INTO warehouse.suppliers (name, phone, email, address_text, is_active)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING supplier_id, name, phone, email, address_text, is_active`,
      [
        input.name,
        input.phone ?? null,
        input.email ?? null,
        input.address_text ?? null,
        input.is_active,
      ],
    );
    res.status(201).json({ supplier: formatSupplier(result.rows[0]) });
  });

  router.patch('/suppliers/:supplierId', async (req, res) => {
    const supplierId = parseBigIntId(req.params.supplierId, 'supplier_id');
    const input = supplierUpdateSchema.parse(req.body || {});
    const updatePhone = input.phone !== undefined;
    const updateEmail = input.email !== undefined;
    const updateAddress = input.address_text !== undefined;

    const result = await db.query(
      `UPDATE warehouse.suppliers
       SET name = COALESCE($2, name),
           phone = CASE WHEN $3::boolean THEN $4 ELSE phone END,
           email = CASE WHEN $5::boolean THEN $6 ELSE email END,
           address_text = CASE WHEN $7::boolean THEN $8 ELSE address_text END,
           is_active = COALESCE($9, is_active)
       WHERE supplier_id = $1
       RETURNING supplier_id, name, phone, email, address_text, is_active`,
      [
        supplierId,
        input.name ?? null,
        updatePhone,
        updatePhone ? input.phone : null,
        updateEmail,
        updateEmail ? input.email : null,
        updateAddress,
        updateAddress ? input.address_text : null,
        input.is_active ?? null,
      ],
    );
    const row = result.rows?.[0];
    if (!row) throw new AppError(404, 'SUPPLIER_NOT_FOUND', 'Không tìm thấy nhà cung cấp.');
    res.status(200).json({ supplier: formatSupplier(row) });
  });

  // =========================================================================
  // 8. Stock Receipts (DRAFT edits locked via FOR UPDATE; posting via sp_post_receipt)
  // =========================================================================
  router.get('/receipts', async (req, res) => {
    const supplierId = parseOptionalBigIntId(req.query.supplier_id, 'supplier_id');
    let status = null;
    if (req.query.status !== undefined && String(req.query.status).trim() !== '') {
      const normalized = String(req.query.status).trim().toUpperCase();
      if (!['DRAFT', 'POSTED'].includes(normalized)) {
        throw new AppError(400, 'INVALID_RECEIPT_STATUS', 'Trạng thái phiếu nhập chỉ gồm DRAFT hoặc POSTED.');
      }
      status = normalized;
    }
    const { page, limit, offset } = sanitizePagination(req.query, {
      defaultLimit: 25,
      maxLimit: 100,
    });

    const [listRes, countRes] = await Promise.all([
      db.query(
        `SELECT sr.receipt_id, sr.supplier_id, s.name AS supplier_name,
                sr.created_by, u.full_name AS created_by_name,
                sr.status, sr.note, sr.created_at, sr.posted_at,
                COALESCE(agg.line_count, 0) AS line_count,
                COALESCE(agg.total_quantity, 0) AS total_quantity,
                COALESCE(agg.total_cost, 0) AS total_cost
         FROM warehouse.stock_receipts AS sr
         JOIN warehouse.suppliers AS s ON s.supplier_id = sr.supplier_id
         JOIN accounts.users AS u ON u.user_id = sr.created_by
         LEFT JOIN (
           SELECT receipt_id,
                  COUNT(*) AS line_count,
                  SUM(quantity) AS total_quantity,
                  SUM(quantity * unit_cost) AS total_cost
           FROM warehouse.stock_receipt_items
           GROUP BY receipt_id
         ) AS agg ON agg.receipt_id = sr.receipt_id
         WHERE ($1::bigint IS NULL OR sr.supplier_id = $1)
           AND ($2::text IS NULL OR sr.status = $2)
         ORDER BY sr.created_at DESC, sr.receipt_id DESC
         LIMIT $3 OFFSET $4`,
        [supplierId, status, limit, offset],
      ),
      db.query(
        `SELECT COUNT(*)::int AS total
         FROM warehouse.stock_receipts
         WHERE ($1::bigint IS NULL OR supplier_id = $1)
           AND ($2::text IS NULL OR status = $2)`,
        [supplierId, status],
      ),
    ]);

    res.status(200).json({
      items: listRes.rows.map(formatReceiptHeader),
      total: Number(countRes.rows?.[0]?.total ?? 0),
      page,
      limit,
    });
  });

  router.post('/receipts', async (req, res) => {
    const input = receiptCreateSchema.parse(req.body || {});
    const result = await db.query(
      `INSERT INTO warehouse.stock_receipts (supplier_id, created_by, note)
       VALUES ($1, $2, $3)
       RETURNING receipt_id, supplier_id, created_by, status, note, created_at, posted_at`,
      [input.supplier_id, req.user.user_id, input.note ?? null],
    );
    res.status(201).json({ receipt: formatReceiptHeader(result.rows[0]) });
  });

  router.get('/receipts/:receiptId', async (req, res) => {
    const receiptId = parseBigIntId(req.params.receiptId, 'receipt_id');
    const detail = await fetchReceiptDetail(db, receiptId);
    if (!detail) {
      throw new AppError(404, 'RECEIPT_NOT_FOUND', 'Không tìm thấy phiếu nhập kho.');
    }
    res.status(200).json(detail);
  });

  router.delete('/receipts/:receiptId', async (req, res) => {
    const receiptId = parseBigIntId(req.params.receiptId, 'receipt_id');

    await db.withTransaction(async (client) => {
      const lockRes = await client.query(
        'SELECT status FROM warehouse.stock_receipts WHERE receipt_id = $1 FOR UPDATE',
        [receiptId],
      );
      const header = lockRes.rows?.[0];
      if (!header) {
        throw new AppError(404, 'RECEIPT_NOT_FOUND', 'Không tìm thấy phiếu nhập kho.');
      }
      if (header.status !== 'DRAFT') {
        throw new AppError(
          409,
          'RECEIPT_IMMUTABLE',
          'Không thể xóa phiếu nhập kho đã xác nhận (POSTED).',
        );
      }

      await client.query('DELETE FROM warehouse.stock_receipt_items WHERE receipt_id = $1', [
        receiptId,
      ]);
      await client.query('DELETE FROM warehouse.stock_receipts WHERE receipt_id = $1', [receiptId]);
    });

    res.status(200).json({ ok: true });
  });

  router.put('/receipts/:receiptId/items', async (req, res) => {
    const receiptId = parseBigIntId(req.params.receiptId, 'receipt_id');
    const input = receiptItemUpsertSchema.parse(req.body || {});

    const detail = await db.withTransaction(async (client) => {
      const lockRes = await client.query(
        'SELECT status FROM warehouse.stock_receipts WHERE receipt_id = $1 FOR UPDATE',
        [receiptId],
      );
      const header = lockRes.rows?.[0];
      if (!header) {
        throw new AppError(404, 'RECEIPT_NOT_FOUND', 'Không tìm thấy phiếu nhập kho.');
      }
      if (header.status !== 'DRAFT') {
        throw new AppError(
          409,
          'RECEIPT_IMMUTABLE',
          'Không thể chỉnh sửa chi tiết của phiếu nhập kho đã xác nhận (POSTED).',
        );
      }

      await client.query(
        `INSERT INTO warehouse.stock_receipt_items (receipt_id, variant_id, quantity, unit_cost)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (receipt_id, variant_id)
         DO UPDATE SET quantity = EXCLUDED.quantity, unit_cost = EXCLUDED.unit_cost`,
        [receiptId, input.variant_id, input.quantity, input.unit_cost],
      );

      return fetchReceiptDetail(client, receiptId);
    });

    res.status(200).json(detail);
  });

  router.delete('/receipts/:receiptId/items/:variantId', async (req, res) => {
    const receiptId = parseBigIntId(req.params.receiptId, 'receipt_id');
    const variantId = parseBigIntId(req.params.variantId, 'variant_id');

    const detail = await db.withTransaction(async (client) => {
      const lockRes = await client.query(
        'SELECT status FROM warehouse.stock_receipts WHERE receipt_id = $1 FOR UPDATE',
        [receiptId],
      );
      const header = lockRes.rows?.[0];
      if (!header) {
        throw new AppError(404, 'RECEIPT_NOT_FOUND', 'Không tìm thấy phiếu nhập kho.');
      }
      if (header.status !== 'DRAFT') {
        throw new AppError(
          409,
          'RECEIPT_IMMUTABLE',
          'Không thể xóa chi tiết của phiếu nhập kho đã xác nhận (POSTED).',
        );
      }

      const delRes = await client.query(
        `DELETE FROM warehouse.stock_receipt_items
         WHERE receipt_id = $1 AND variant_id = $2
         RETURNING variant_id`,
        [receiptId, variantId],
      );
      if (!delRes.rows?.[0]) {
        throw new AppError(404, 'RECEIPT_ITEM_NOT_FOUND', 'Không tìm thấy dòng sản phẩm trong phiếu nhập.');
      }

      return fetchReceiptDetail(client, receiptId);
    });

    res.status(200).json(detail);
  });

  router.post('/receipts/:receiptId/post', async (req, res) => {
    const receiptId = parseBigIntId(req.params.receiptId, 'receipt_id');
    await db.query('CALL warehouse.sp_post_receipt($1::bigint, $2::bigint)', [
      req.user.user_id,
      receiptId,
    ]);
    const detail = await fetchReceiptDetail(db, receiptId);
    res.status(200).json(detail);
  });

  // =========================================================================
  // 9. User Management (ADMIN ONLY)
  // =========================================================================
  router.get('/users', ...adminOnlyGuard, async (req, res) => {
    let role = null;
    if (req.query.role !== undefined && String(req.query.role).trim() !== '') {
      role = userRoleEnum.parse(String(req.query.role).trim().toUpperCase());
    }
    const isActive = parseOptionalBoolean(req.query.is_active);
    const keyword =
      typeof req.query.q === 'string' && req.query.q.trim() !== '' ? req.query.q.trim() : null;

    // Explicitly exclude password_hash from column list
    const result = await db.query(
      `SELECT user_id, email, full_name, phone, role, is_active, created_at
       FROM accounts.users
       WHERE ($1::text IS NULL OR role = $1)
         AND ($2::boolean IS NULL OR is_active = $2)
         AND (
           $3::text IS NULL OR btrim($3) = ''
           OR strpos(lower(email), lower(btrim($3))) > 0
           OR strpos(lower(full_name), lower(btrim($3))) > 0
         )
       ORDER BY user_id ASC`,
      [role, isActive, keyword],
    );

    const items = result.rows.map(serializeUser);
    res.status(200).json({ items, total: items.length });
  });

  router.patch('/users/:userId', ...adminOnlyGuard, async (req, res) => {
    const targetUserId = parseBigIntId(req.params.userId, 'user_id');
    const input = adminUserUpdateSchema.parse(req.body || {});

    if (targetUserId === req.user.user_id) {
      throw new AppError(
        400,
        'SELF_MODIFICATION_BLOCKED',
        'Không thể tự thay đổi vai trò hoặc trạng thái hoạt động của chính bạn.',
      );
    }

    const updated = await db.withTransaction(async (client) => {
      // Lock target row + all active ADMIN rows in ascending user_id order to prevent race conditions/deadlocks
      const lockedRes = await client.query(
        `SELECT user_id, role, is_active
         FROM accounts.users
         WHERE user_id = $1 OR (role = 'ADMIN' AND is_active = TRUE)
         ORDER BY user_id ASC
         FOR UPDATE`,
        [targetUserId],
      );

      const rows = lockedRes.rows || [];
      const target = rows.find((r) => toId(r.user_id) === targetUserId);
      if (!target) {
        throw new AppError(404, 'USER_NOT_FOUND', 'Không tìm thấy tài khoản người dùng.');
      }

      const nextRole = input.role ?? target.role;
      const nextActive = input.is_active ?? Boolean(target.is_active);
      const isCurrentlyActiveAdmin = target.role === 'ADMIN' && Boolean(target.is_active);
      const losesAdminStatus = nextRole !== 'ADMIN' || !nextActive;

      if (isCurrentlyActiveAdmin && losesAdminStatus) {
        const activeAdmins = rows.filter((r) => r.role === 'ADMIN' && Boolean(r.is_active));
        if (activeAdmins.length <= 1) {
          throw new AppError(
            409,
            'LAST_ADMIN_PROTECTED',
            'Không thể hạ quyền hoặc vô hiệu hóa quản trị viên hoạt động cuối cùng.',
          );
        }
      }

      const updateRes = await client.query(
        `UPDATE accounts.users
         SET role = $2,
             is_active = $3
         WHERE user_id = $1
         RETURNING user_id, email, full_name, phone, role, is_active, created_at`,
        [targetUserId, nextRole, nextActive],
      );
      return serializeUser(updateRes.rows[0]);
    });

    res.status(200).json({ user: updated });
  });

  return router;
}
