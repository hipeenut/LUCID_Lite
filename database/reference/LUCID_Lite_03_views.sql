-- LUCID_Lite | 03_views.sql | PostgreSQL 17
-- Chay mot lan trong SQL Editor cua project lucid-lite SAU 02_tables.sql.
-- Tao dung 5 VIEW trong reporting; khong tao bang/index, khong chinh sua du lieu.
-- security_invoker: quyen va RLS cua nguoi goi van duoc ap dung.

BEGIN;

-- 1. Danh sach san pham: mot dong cho moi san pham.
-- Tong/gia cua cac bien the dang hoat dong; min/max NULL neu khong co.
-- Dung aggregate rieng va lay mot anh dai dien de tranh nhan ban dong.
CREATE VIEW reporting.vw_product_summary
WITH (security_invoker = true) AS
WITH variants AS (
    SELECT v.product_id,
           COUNT(*) AS active_variant_count,
           MIN(v.selling_price) AS min_price,
           MAX(v.selling_price) AS max_price,
           SUM(COALESCE(i.stock_quantity, 0)) AS active_stock_quantity
    FROM catalog.product_variants AS v
    LEFT JOIN warehouse.inventory AS i ON i.variant_id = v.variant_id
    WHERE v.is_active
    GROUP BY v.product_id
)
SELECT p.product_id,
       p.name AS product_name,
       p.slug,
       p.gender,
       p.is_active,
       p.category_id,
       c.name AS category_name,
       p.brand_id,
       b.name AS brand_name,
       COALESCE(v.active_variant_count, 0) AS active_variant_count,
       v.min_price,
       v.max_price,
       COALESCE(v.active_stock_quantity, 0) AS active_stock_quantity,
       img.object_key AS primary_image_key
FROM catalog.products AS p
JOIN catalog.categories AS c ON c.category_id = p.category_id
JOIN catalog.brands AS b ON b.brand_id = p.brand_id
LEFT JOIN variants AS v ON v.product_id = p.product_id
LEFT JOIN LATERAL (
    SELECT pi.object_key
    FROM catalog.product_images AS pi
    WHERE pi.product_id = p.product_id
    ORDER BY pi.sort_order, pi.image_id
    LIMIT 1
) AS img ON TRUE;

-- 2. Tong tien theo don hang, mot dong/don.
-- Chua gia tinh lai tu catalog: dung unit_price da luu tai thoi diem mua.
-- Khong che giam gia sai bang GREATEST; checkout se chan sai nghiep vu.
CREATE VIEW reporting.vw_order_totals
WITH (security_invoker = true) AS
WITH lines AS (
    SELECT oi.order_id,
           COUNT(*) AS line_count,
           SUM(oi.quantity) AS total_quantity,
           SUM(oi.quantity * oi.unit_price) AS subtotal
    FROM sales.order_items AS oi
    GROUP BY oi.order_id
)
SELECT o.order_id,
       o.user_id,
       o.voucher_id,
       o.status,
       o.created_at,
       o.completed_at,
       COALESCE(l.line_count, 0) AS line_count,
       COALESCE(l.total_quantity, 0) AS total_quantity,
       COALESCE(l.subtotal, 0) AS subtotal,
       o.discount_amount,
       o.shipping_fee,
       COALESCE(l.subtotal, 0) - o.discount_amount + o.shipping_fee AS total_amount
FROM sales.orders AS o
LEFT JOIN lines AS l ON l.order_id = o.order_id;

-- 3. Bao cao doanh thu theo ngay hoan thanh/thu COD (mui gio Viet Nam).
-- Chi COMPLETED; tach tien hang sau giam, phi giao thu duoc va tong COD.
CREATE VIEW reporting.vw_daily_revenue
WITH (security_invoker = true) AS
SELECT (o.completed_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS revenue_date,
       COUNT(*) AS completed_orders,
       SUM(o.total_quantity) AS sold_quantity,
       SUM(o.subtotal) AS gross_merchandise_amount,
       SUM(o.discount_amount) AS discount_amount,
       SUM(o.subtotal - o.discount_amount) AS net_merchandise_revenue,
       SUM(o.shipping_fee) AS shipping_collected,
       SUM(o.total_amount) AS cod_collected
FROM reporting.vw_order_totals AS o
WHERE o.status = 'COMPLETED' AND o.completed_at IS NOT NULL
GROUP BY (o.completed_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date;

-- 4. San pham ban chay toan thoi gian: chi tinh don COMPLETED.
-- Khoan giam gia cap don KHONG duoc phan bo vao san pham.
-- gross_merchandise_sales la tong tien hang truoc voucher, khong phai loi nhuan.
CREATE VIEW reporting.vw_best_selling_products
WITH (security_invoker = true) AS
SELECT p.product_id,
       p.name AS product_name,
       p.slug,
       SUM(oi.quantity) AS sold_quantity,
       COUNT(DISTINCT oi.order_id) AS completed_orders,
       SUM(oi.quantity * oi.unit_price) AS gross_merchandise_sales
FROM sales.order_items AS oi
JOIN sales.orders AS o ON o.order_id = oi.order_id
JOIN catalog.product_variants AS v ON v.variant_id = oi.variant_id
JOIN catalog.products AS p ON p.product_id = v.product_id
WHERE o.status = 'COMPLETED' AND o.completed_at IS NOT NULL
GROUP BY p.product_id, p.name, p.slug;

-- 5. Ton kho thap: cac SKU dang mo ban, nguong 5, bao gom ton = 0.
-- Trigger kho o buoc sau se dam bao moi SKU co 1 dong inventory.
CREATE VIEW reporting.vw_low_stock
WITH (security_invoker = true) AS
SELECT v.variant_id,
       v.sku,
       p.product_id,
       p.name AS product_name,
       c.name AS color_name,
       sz.size_code,
       i.stock_quantity,
       5 AS low_stock_threshold
FROM warehouse.inventory AS i
JOIN catalog.product_variants AS v ON v.variant_id = i.variant_id
JOIN catalog.products AS p ON p.product_id = v.product_id
JOIN catalog.colors AS c ON c.color_id = v.color_id
JOIN catalog.sizes AS sz ON sz.size_id = v.size_id
WHERE p.is_active AND v.is_active AND i.stock_quantity <= 5;

-- Khong cong khai View qua Data API. Quyen backend cap rieng sau.
REVOKE ALL ON reporting.vw_product_summary,
              reporting.vw_order_totals,
              reporting.vw_daily_revenue,
              reporting.vw_best_selling_products,
              reporting.vw_low_stock
FROM PUBLIC, anon, authenticated;

-- Kiem tra cau truc truoc COMMIT. Chi co 5 view trong reporting.
DO $$
BEGIN
    IF (SELECT COUNT(*) FROM pg_views WHERE schemaname = 'reporting') <> 5 THEN
        RAISE EXCEPTION 'Expected exactly 5 reporting views';
    END IF;
END;
$$;

COMMIT;

-- Kiem tra: 5 dong, security_invoker=true.
SELECT c.relname AS view_name, c.reloptions
FROM pg_class AS c
JOIN pg_namespace AS n ON n.oid = c.relnamespace
WHERE n.nspname = 'reporting' AND c.relkind = 'v'
ORDER BY c.relname;

-- Vi du (chay rieng khi co du lieu):
-- SELECT * FROM reporting.vw_product_summary
-- WHERE is_active AND active_variant_count > 0 ORDER BY product_id;
-- SELECT * FROM reporting.vw_order_totals WHERE order_id = 1;
-- SELECT * FROM reporting.vw_daily_revenue ORDER BY revenue_date DESC;
-- SELECT * FROM reporting.vw_best_selling_products
-- ORDER BY sold_quantity DESC, product_id LIMIT 10;
-- SELECT * FROM reporting.vw_low_stock ORDER BY stock_quantity, variant_id;
