-- ============================================================================
-- LUCID_Lite | DEMO 02: Truy vấn Kinh doanh Đa Schema (JOIN, GROUP BY, CTE, Window, NOT EXISTS)
-- ----------------------------------------------------------------------------
-- (a) Mục đích kinh doanh / kỹ thuật:
--     Minh họa năng lực truy vấn SQL chuẩn trên mô hình 3NF trải rộng nhiều schema
--     (catalog + warehouse + sales + marketing + accounts):
--     - JOIN 5–7 bảng liên schema (sản phẩm, danh mục, thương hiệu, biến thể, màu, size, tồn kho)
--     - Tổng hợp GROUP BY + HAVING theo danh mục và thương hiệu
--     - CTE + Window Functions (DENSE_RANK, tỷ trọng doanh thu, phễu trạng thái đơn)
--     - Truy vấn con & anti-join NOT EXISTS (sản phẩm chưa có ảnh, khách chưa mua, voucher chưa dùng)
-- (b) Chế độ chạy: READ-ONLY (chỉ SELECT, KHÔNG xuất password_hash/email/phone/PII).
-- (c) Điều kiện tiên quyết: Database lucid-lite đã có dữ liệu seed (Bước 7).
-- (d) Kết quả mong đợi:
--     Trả về 7 bảng phân tích nghiệp vụ rõ ràng, không lộ dữ liệu cá nhân (PII).
-- ============================================================================

-- Q1. JOIN 7 bảng liên schema (catalog + warehouse):
--     Danh mục SKU đang mở bán kèm phân loại trạng thái tồn kho (top 20 SKU tồn thấp nhất trước).
SELECT v.sku,
       p.name AS product_name,
       c.name AS category_name,
       b.name AS brand_name,
       col.name AS color_name,
       sz.size_code,
       v.selling_price AS selling_price_vnd,
       i.stock_quantity,
       CASE
           WHEN i.stock_quantity = 0 THEN 'HET_HANG'
           WHEN i.stock_quantity <= 5 THEN 'SAP_HET'
           ELSE 'CON_HANG'
       END AS stock_status
FROM catalog.product_variants AS v
JOIN catalog.products AS p    ON p.product_id = v.product_id
JOIN catalog.categories AS c  ON c.category_id = p.category_id
JOIN catalog.brands AS b      ON b.brand_id = p.brand_id
JOIN catalog.colors AS col    ON col.color_id = v.color_id
JOIN catalog.sizes AS sz      ON sz.size_id = v.size_id
JOIN warehouse.inventory AS i ON i.variant_id = v.variant_id
WHERE p.is_active AND v.is_active
ORDER BY i.stock_quantity ASC, v.variant_id ASC
LIMIT 20;

-- Q2. GROUP BY + HAVING theo danh mục:
--     Thống kê số sản phẩm, số SKU hoạt động, tổng tồn kho, giá trung bình và giá trị tồn kho ước tính.
SELECT c.category_id,
       c.name AS category_name,
       COUNT(DISTINCT p.product_id) AS active_products,
       COUNT(v.variant_id) AS active_skus,
       COALESCE(SUM(i.stock_quantity), 0) AS total_stock_units,
       ROUND(AVG(v.selling_price), 0) AS avg_selling_price_vnd,
       COALESCE(SUM(v.selling_price * i.stock_quantity), 0) AS inventory_retail_value_vnd
FROM catalog.categories AS c
JOIN catalog.products AS p          ON p.category_id = c.category_id AND p.is_active
JOIN catalog.product_variants AS v  ON v.product_id = p.product_id AND v.is_active
JOIN warehouse.inventory AS i       ON i.variant_id = v.variant_id
GROUP BY c.category_id, c.name
HAVING COUNT(v.variant_id) >= 1 AND COALESCE(SUM(i.stock_quantity), 0) >= 0
ORDER BY total_stock_units DESC, c.category_id;

-- Q3. GROUP BY + HAVING theo thương hiệu (tách CTE catalog và CTE sales để tránh fan-out):
--     Giá niêm yết trung bình trên SKU, tổng số lượng bán COMPLETED và doanh thu hàng gộp trước voucher.
WITH brand_catalog AS (
    SELECT b.brand_id,
           b.name AS brand_name,
           COUNT(DISTINCT p.product_id) AS total_products,
           COUNT(v.variant_id) AS total_skus,
           ROUND(AVG(v.selling_price), 0) AS avg_sku_price_vnd
    FROM catalog.brands AS b
    JOIN catalog.products AS p         ON p.brand_id = b.brand_id
    JOIN catalog.product_variants AS v ON v.product_id = p.product_id
    GROUP BY b.brand_id, b.name
    HAVING COUNT(DISTINCT p.product_id) > 0
),
brand_sales AS (
    SELECT p.brand_id,
           SUM(oi.quantity) AS completed_units_sold,
           SUM(oi.quantity * oi.unit_price) AS gross_completed_sales_vnd
    FROM sales.order_items AS oi
    JOIN sales.orders AS o             ON o.order_id = oi.order_id AND o.status = 'COMPLETED'
    JOIN catalog.product_variants AS v ON v.variant_id = oi.variant_id
    JOIN catalog.products AS p         ON p.product_id = v.product_id
    GROUP BY p.brand_id
)
SELECT bc.brand_id,
       bc.brand_name,
       bc.total_products,
       bc.total_skus,
       bc.avg_sku_price_vnd,
       COALESCE(bs.completed_units_sold, 0) AS completed_units_sold,
       COALESCE(bs.gross_completed_sales_vnd, 0) AS gross_completed_sales_vnd
FROM brand_catalog AS bc
LEFT JOIN brand_sales AS bs ON bs.brand_id = bc.brand_id
ORDER BY gross_completed_sales_vnd DESC, bc.brand_id;

-- Q4. CTE + Window Functions:
--     Top 10 đơn hàng COMPLETED có giá trị thanh toán COD cao nhất kèm hạng (DENSE_RANK)
--     và tỷ trọng đóng góp vào tổng COD hoàn thành (KHÔNG xuất PII khách hàng).
WITH order_calc AS (
    SELECT o.order_id,
           o.status,
           o.created_at,
           o.completed_at,
           COUNT(oi.order_item_id) AS line_count,
           SUM(oi.quantity) AS total_qty,
           SUM(oi.quantity * oi.unit_price) AS subtotal_vnd,
           o.discount_amount AS discount_vnd,
           o.shipping_fee AS shipping_fee_vnd,
           SUM(oi.quantity * oi.unit_price) - o.discount_amount + o.shipping_fee AS total_cod_vnd
    FROM sales.orders AS o
    JOIN sales.order_items AS oi ON oi.order_id = o.order_id
    WHERE o.status = 'COMPLETED'
    GROUP BY o.order_id
),
ranked AS (
    SELECT order_id,
           line_count,
           total_qty,
           subtotal_vnd,
           discount_vnd,
           shipping_fee_vnd,
           total_cod_vnd,
           DENSE_RANK() OVER (ORDER BY total_cod_vnd DESC, order_id ASC) AS cod_rank,
           ROUND(
               100.0 * total_cod_vnd / NULLIF(SUM(total_cod_vnd) OVER (), 0),
               2
           ) AS pct_of_total_cod
    FROM order_calc
)
SELECT cod_rank,
       order_id,
       line_count,
       total_qty,
       subtotal_vnd,
       discount_vnd,
       shipping_fee_vnd,
       total_cod_vnd,
       pct_of_total_cod
FROM ranked
ORDER BY cod_rank, order_id
LIMIT 10;

-- Q5. CTE + Window Function:
--     Phễu trạng thái đơn hàng (Order Status Funnel) & tỷ trọng đơn theo trạng thái.
WITH per_order AS (
    SELECT o.order_id,
           o.status,
           SUM(oi.quantity * oi.unit_price) - o.discount_amount AS net_merchandise_vnd,
           o.shipping_fee AS shipping_fee_vnd,
           SUM(oi.quantity * oi.unit_price) - o.discount_amount + o.shipping_fee AS cod_value_vnd
    FROM sales.orders AS o
    JOIN sales.order_items AS oi ON oi.order_id = o.order_id
    GROUP BY o.order_id
),
by_status AS (
    SELECT status,
           COUNT(*) AS order_count,
           SUM(net_merchandise_vnd) AS sum_net_merchandise_vnd,
           SUM(shipping_fee_vnd) AS sum_shipping_vnd,
           SUM(cod_value_vnd) AS sum_cod_value_vnd,
           ROUND(AVG(cod_value_vnd), 0) AS avg_cod_value_vnd
    FROM per_order
    GROUP BY status
)
SELECT status,
       order_count,
       ROUND(100.0 * order_count / NULLIF(SUM(order_count) OVER (), 0), 2) AS pct_of_orders,
       sum_net_merchandise_vnd,
       sum_shipping_vnd,
       sum_cod_value_vnd,
       avg_cod_value_vnd
FROM by_status
ORDER BY CASE status
    WHEN 'PENDING'   THEN 1
    WHEN 'CONFIRMED' THEN 2
    WHEN 'SHIPPING'  THEN 3
    WHEN 'COMPLETED' THEN 4
    WHEN 'CANCELLED' THEN 5
END;

-- Q6. Window Function PARTITION BY:
--     Xếp hạng Top 2 sản phẩm bán chạy nhất trong từng danh mục (chỉ tính đơn COMPLETED).
WITH product_sales AS (
    SELECT c.name AS category_name,
           p.product_id,
           p.name AS product_name,
           SUM(oi.quantity) AS sold_qty,
           SUM(oi.quantity * oi.unit_price) AS gross_sales_vnd
    FROM sales.order_items AS oi
    JOIN sales.orders AS o            ON o.order_id = oi.order_id AND o.status = 'COMPLETED'
    JOIN catalog.product_variants AS v ON v.variant_id = oi.variant_id
    JOIN catalog.products AS p        ON p.product_id = v.product_id
    JOIN catalog.categories AS c      ON c.category_id = p.category_id
    GROUP BY c.name, p.product_id, p.name
),
ranked_in_cat AS (
    SELECT category_name,
           product_id,
           product_name,
           sold_qty,
           gross_sales_vnd,
           DENSE_RANK() OVER (
               PARTITION BY category_name
               ORDER BY sold_qty DESC, gross_sales_vnd DESC, product_id ASC
           ) AS rank_in_category
    FROM product_sales
)
SELECT category_name, rank_in_category, product_id, product_name, sold_qty, gross_sales_vnd
FROM ranked_in_cat
WHERE rank_in_category <= 2
ORDER BY category_name, rank_in_category, product_id;

-- Q7. Subquery & Anti-join NOT EXISTS (3 kiểm tra vận hành, KHÔNG lộ PII):
--     (7a) Sản phẩm đang bán nhưng chưa có ảnh trên R2 (catalog.product_images)
--     (7b) Tài khoản CUSTOMER đang hoạt động nhưng chưa từng đặt đơn (chỉ đếm & mã user_id)
--     (7c) Voucher chưa từng được áp dụng trên bất kỳ đơn hàng nào
SELECT '7a. Sản phẩm chưa có ảnh' AS diagnostic_check,
       COUNT(*) AS record_count
FROM catalog.products AS p
WHERE p.is_active
  AND NOT EXISTS (
      SELECT 1 FROM catalog.product_images AS pi
      WHERE pi.product_id = p.product_id
  )
UNION ALL
SELECT '7b. Khách hàng active chưa có đơn',
       COUNT(*)
FROM accounts.users AS u
WHERE u.role = 'CUSTOMER' AND u.is_active
  AND NOT EXISTS (
      SELECT 1 FROM sales.orders AS o
      WHERE o.user_id = u.user_id
  )
UNION ALL
SELECT '7c. Voucher chưa từng được dùng',
       COUNT(*)
FROM marketing.vouchers AS v
WHERE NOT EXISTS (
      SELECT 1 FROM sales.orders AS o
      WHERE o.voucher_id = v.voucher_id
  )
ORDER BY diagnostic_check;

-- Chi tiết 7c: danh sách mã voucher chưa phát sinh đơn hàng
SELECT v.voucher_id,
       v.code,
       v.discount_amount AS discount_vnd,
       v.min_order_amount AS min_order_vnd,
       v.is_active,
       v.starts_at,
       v.ends_at
FROM marketing.vouchers AS v
WHERE NOT EXISTS (
    SELECT 1 FROM sales.orders AS o
    WHERE o.voucher_id = v.voucher_id
)
ORDER BY v.voucher_id;
