import { Router } from 'express';
import { AppError } from '../utils/errors.js';
import {
  genderEnum,
  parseOptionalBigIntId,
  parseProductSort,
  sanitizePagination,
  toId,
  toInt,
} from '../utils/validators.js';

function formatProductSummary(row) {
  return {
    product_id: toId(row.product_id),
    product_name: row.product_name,
    slug: row.slug,
    gender: row.gender,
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

export function createCatalogRouter({ db, r2 }) {
  const router = Router();

  router.get('/catalog/filters', async (_req, res) => {
    const [categoriesRes, brandsRes, colorsRes, sizesRes] = await Promise.all([
      db.query('SELECT category_id, name FROM catalog.categories ORDER BY name ASC, category_id ASC'),
      db.query('SELECT brand_id, name FROM catalog.brands ORDER BY name ASC, brand_id ASC'),
      db.query(
        'SELECT color_id, name, hex_code FROM catalog.colors ORDER BY name ASC, color_id ASC',
      ),
      db.query('SELECT size_id, size_code FROM catalog.sizes ORDER BY size_id ASC'),
    ]);

    res.status(200).json({
      categories: categoriesRes.rows.map((r) => ({
        category_id: toId(r.category_id),
        name: r.name,
      })),
      brands: brandsRes.rows.map((r) => ({
        brand_id: toId(r.brand_id),
        name: r.name,
      })),
      colors: colorsRes.rows.map((r) => ({
        color_id: toId(r.color_id),
        name: r.name,
        hex_code: r.hex_code ?? null,
      })),
      sizes: sizesRes.rows.map((r) => ({
        size_id: toId(r.size_id),
        size_code: r.size_code,
      })),
    });
  });

  router.get('/products', async (req, res) => {
    const keyword =
      typeof req.query.q === 'string' && req.query.q.trim() !== '' ? req.query.q.trim() : null;
    const categoryId = parseOptionalBigIntId(req.query.category_id, 'category_id');
    const brandId = parseOptionalBigIntId(req.query.brand_id, 'brand_id');

    let gender = null;
    if (req.query.gender !== undefined && String(req.query.gender).trim() !== '') {
      gender = genderEnum.parse(String(req.query.gender).trim().toUpperCase());
    }

    const { key: sortKey, orderBySql } = parseProductSort(req.query.sort);
    const { page, limit, offset } = sanitizePagination(req.query, {
      defaultLimit: 24,
      maxLimit: 100,
    });

    const listPromise =
      sortKey === 'newest'
        ? db.query(
            `SELECT * FROM catalog.fn_search_products($1::text, $2::bigint, $3::bigint, $4::text, $5::integer, $6::integer)`,
            [keyword, categoryId, brandId, gender, limit, offset],
          )
        : db.query(
            `SELECT p.*
             FROM reporting.vw_product_summary AS p
             WHERE p.is_active AND p.active_variant_count > 0
               AND ($2::bigint IS NULL OR p.category_id = $2)
               AND ($3::bigint IS NULL OR p.brand_id = $3)
               AND ($4::text IS NULL OR p.gender = $4)
               AND (
                 $1::text IS NULL OR btrim($1) = ''
                 OR strpos(lower(p.product_name), lower(btrim($1))) > 0
                 OR strpos(lower(p.brand_name), lower(btrim($1))) > 0
               )
             ORDER BY ${orderBySql}
             LIMIT $5 OFFSET $6`,
            [keyword, categoryId, brandId, gender, limit, offset],
          );

    const countPromise = db.query(
      `SELECT COUNT(*)::int AS total
       FROM reporting.vw_product_summary AS p
       WHERE p.is_active AND p.active_variant_count > 0
         AND ($2::bigint IS NULL OR p.category_id = $2)
         AND ($3::bigint IS NULL OR p.brand_id = $3)
         AND ($4::text IS NULL OR p.gender = $4)
         AND (
           $1::text IS NULL OR btrim($1) = ''
           OR strpos(lower(p.product_name), lower(btrim($1))) > 0
           OR strpos(lower(p.brand_name), lower(btrim($1))) > 0
         )`,
      [keyword, categoryId, brandId, gender],
    );

    const [listRes, countRes] = await Promise.all([listPromise, countPromise]);
    const withUrls = await r2.attachImageUrls(
      listRes.rows,
      'primary_image_key',
      'primary_image_url',
    );

    res.status(200).json({
      items: withUrls.map(formatProductSummary),
      total: Number(countRes.rows?.[0]?.total ?? 0),
      page,
      limit,
    });
  });

  router.get('/products/:slugOrId', async (req, res) => {
    const raw = String(req.params.slugOrId || '').trim();
    if (!raw) {
      throw new AppError(400, 'INVALID_PRODUCT_KEY', 'Mã hoặc slug sản phẩm không hợp lệ.');
    }

    const isNumericId = /^[1-9]\d{0,18}$/.test(raw);
    const productRes = await db.query(
      `SELECT p.product_id, p.category_id, c.name AS category_name,
              p.brand_id, b.name AS brand_name,
              p.name, p.slug, p.description, p.gender, p.is_active, p.created_at
       FROM catalog.products AS p
       JOIN catalog.categories AS c ON c.category_id = p.category_id
       JOIN catalog.brands AS b ON b.brand_id = p.brand_id
       WHERE ${isNumericId ? 'p.product_id = $1::bigint' : 'p.slug = $1::text'}
         AND p.is_active = TRUE`,
      [raw],
    );

    const prod = productRes.rows?.[0];
    if (!prod) {
      throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Không tìm thấy sản phẩm.');
    }

    const productId = toId(prod.product_id);

    const [variantsRes, imagesRes, reviewsRes] = await Promise.all([
      db.query(
        `SELECT v.variant_id, v.sku, v.selling_price, v.is_active,
                COALESCE(i.stock_quantity, 0) AS stock_quantity,
                c.color_id, c.name AS color_name, c.hex_code,
                s.size_id, s.size_code
         FROM catalog.product_variants AS v
         JOIN catalog.colors AS c ON c.color_id = v.color_id
         JOIN catalog.sizes AS s ON s.size_id = v.size_id
         LEFT JOIN warehouse.inventory AS i ON i.variant_id = v.variant_id
         WHERE v.product_id = $1 AND v.is_active = TRUE
         ORDER BY c.name ASC, s.size_id ASC, v.variant_id ASC`,
        [productId],
      ),
      db.query(
        `SELECT image_id, product_id, object_key, alt_text, sort_order
         FROM catalog.product_images
         WHERE product_id = $1
         ORDER BY sort_order ASC, image_id ASC`,
        [productId],
      ),
      db.query(
        `SELECT r.order_item_id, r.rating, r.content, r.created_at,
                u.full_name AS reviewer_name
         FROM sales.reviews AS r
         JOIN sales.order_items AS oi ON oi.order_item_id = r.order_item_id
         JOIN catalog.product_variants AS v ON v.variant_id = oi.variant_id
         JOIN sales.orders AS o ON o.order_id = oi.order_id
         JOIN accounts.users AS u ON u.user_id = o.user_id
         WHERE v.product_id = $1
         ORDER BY r.created_at DESC, r.order_item_id DESC`,
        [productId],
      ),
    ]);

    const imagesWithUrls = await r2.attachImageUrls(imagesRes.rows, 'object_key', 'image_url');

    res.status(200).json({
      product: {
        product_id: productId,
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
      reviews: reviewsRes.rows.map((rev) => ({
        order_item_id: toId(rev.order_item_id),
        rating: toInt(rev.rating),
        content: rev.content ?? null,
        created_at: rev.created_at,
        reviewer_name: rev.reviewer_name,
      })),
    });
  });

  return router;
}
