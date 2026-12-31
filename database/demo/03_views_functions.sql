-- ============================================================================
-- LUCID_Lite | DEMO 03: Trình diễn 5 Reporting Views & 4 Business Functions
-- ----------------------------------------------------------------------------
-- (a) Mục đích kinh doanh / kỹ thuật:
--     1. Truy vấn toàn bộ 5 view bảo mật `security_invoker = true` trong schema `reporting`:
--        vw_product_summary, vw_order_totals, vw_daily_revenue,
--        vw_best_selling_products, vw_low_stock.
--     2. Gọi thực tế cả 4 business function `SECURITY INVOKER`:
--        catalog.fn_search_products, marketing.fn_voucher_discount,
--        sales.fn_can_review, reporting.fn_revenue_summary.
--     3. Đối chiếu chéo chứng minh số liệu `vw_daily_revenue` khớp tuyệt đối với
--        bảng gốc `sales.orders` + `sales.order_items`, đồng thời tách bạch
--        `net_merchandise_revenue` (doanh thu hàng thuần), `shipping_collected`
--        (phí ship thu hộ) và `cod_collected` (tổng tiền thu COD).
-- (b) Chế độ chạy: READ-ONLY (không thay đổi dữ liệu, không xuất PII).
-- (c) Điều kiện tiên quyết: Database lucid-lite đã có dữ liệu seed (Bước 7).
-- (d) Kết quả mong đợi:
--     Cả 5 view & 4 function trả dữ liệu chuẩn; bảng đối chiếu doanh thu trả
--     tất cả độ lệch (diff) = 0 và status = 'RECONCILED'.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- PHẦN A: 5 REPORTING VIEWS (security_invoker = true)
-- ----------------------------------------------------------------------------

-- A1. reporting.vw_product_summary (1 dòng/sản phẩm, không bị nhân bản dòng khi có nhiều SKU/ảnh)
SELECT product_id, product_name, slug, gender, category_name, brand_name,
       active_variant_count, min_price, max_price, active_stock_quantity, primary_image_key
FROM reporting.vw_product_summary
WHERE is_active AND active_variant_count > 0
ORDER BY product_id
LIMIT 10;

-- A2. reporting.vw_order_totals (dùng unit_price snapshot lịch sử, không tính lại từ giá catalog hiện tại)
SELECT order_id, status, line_count, total_quantity,
       subtotal, discount_amount, shipping_fee, total_amount, completed_at
FROM reporting.vw_order_totals
ORDER BY order_id DESC
LIMIT 10;

-- A3. reporting.vw_daily_revenue (chỉ tính đơn COMPLETED theo múi giờ Asia/Ho_Chi_Minh)
SELECT revenue_date,
       completed_orders,
       sold_quantity,
       gross_merchandise_amount,
       discount_amount,
       net_merchandise_revenue,
       shipping_collected,
       cod_collected
FROM reporting.vw_daily_revenue
ORDER BY revenue_date DESC
LIMIT 15;

-- A4. reporting.vw_best_selling_products (Top 10 sản phẩm bán chạy toàn thời gian — đơn COMPLETED)
SELECT product_id, product_name, slug, sold_quantity, completed_orders, gross_merchandise_sales
FROM reporting.vw_best_selling_products
ORDER BY sold_quantity DESC, gross_merchandise_sales DESC, product_id ASC
LIMIT 10;

-- A5. reporting.vw_low_stock (SKU đang mở bán có tồn <= 5, gồm cả tồn = 0)
SELECT variant_id, sku, product_name, color_name, size_code, stock_quantity, low_stock_threshold
FROM reporting.vw_low_stock
ORDER BY stock_quantity ASC, variant_id ASC
LIMIT 20;

-- ----------------------------------------------------------------------------
-- PHẦN B: 4 BUSINESS FUNCTIONS (SECURITY INVOKER, STABLE)
-- ----------------------------------------------------------------------------

-- B1. catalog.fn_search_products: tìm kiếm theo danh mục (category_id = 3) và phân trang
SELECT product_id, product_name, category_name, brand_name, gender,
       min_price, max_price, active_stock_quantity
FROM catalog.fn_search_products(
    p_keyword     => NULL,
    p_category_id => 3,
    p_brand_id    => NULL,
    p_gender      => NULL,
    p_limit       => 10,
    p_offset      => 0
);

-- B1b. catalog.fn_search_products: tìm chuỗi con không dùng wildcard dễ bị lạm dụng LIKE
SELECT product_id, product_name, brand_name, min_price, active_stock_quantity
FROM catalog.fn_search_products(p_keyword => 'ao', p_limit => 10, p_offset => 0);

-- B2. marketing.fn_voucher_discount:
--     (1) NULL voucher -> 0 VND
--     (2) Đánh giá động các voucher active tại thời điểm giữa khoảng hiệu lực [starts_at, ends_at)
--         với subtotal đạt điều kiện tối thiểu để chứng minh tính độc lập với ngày chạy hiện tại.
SELECT 'NO_VOUCHER' AS scenario,
       NULL::TEXT AS voucher_code,
       500000::NUMERIC AS test_subtotal_vnd,
       marketing.fn_voucher_discount(NULL::BIGINT, 500000::NUMERIC) AS calculated_discount_vnd
UNION ALL
SELECT 'ACTIVE_VOUCHER_AT_VALID_WINDOW' AS scenario,
       v.code AS voucher_code,
       GREATEST(v.min_order_amount, 500000::NUMERIC) AS test_subtotal_vnd,
       marketing.fn_voucher_discount(
           v.voucher_id,
           GREATEST(v.min_order_amount, 500000::NUMERIC),
           v.starts_at + ((v.ends_at - v.starts_at) / 2)
       ) AS calculated_discount_vnd
FROM marketing.vouchers AS v
WHERE v.is_active
ORDER BY scenario, voucher_code NULLS FIRST;

-- B3. sales.fn_can_review(user_id, order_item_id):
--     Chọn động 3 tình huống từ dữ liệu thực:
--     (1) Dòng hàng thuộc đơn COMPLETED chưa đánh giá -> chủ đơn = TRUE, người khác = FALSE
--     (2) Dòng hàng thuộc đơn COMPLETED đã đánh giá   -> chủ đơn = FALSE
--     (3) Dòng hàng thuộc đơn chưa COMPLETED          -> chủ đơn = FALSE
WITH sample_cases AS (
    (SELECT '1_COMPLETED_UNREVIEWED' AS case_name, o.order_id, oi.order_item_id, o.user_id, o.status
     FROM sales.order_items oi
     JOIN sales.orders o ON o.order_id = oi.order_id
     WHERE o.status = 'COMPLETED'
       AND NOT EXISTS (SELECT 1 FROM sales.reviews r WHERE r.order_item_id = oi.order_item_id)
     ORDER BY oi.order_item_id LIMIT 1)
    UNION ALL
    (SELECT '2_COMPLETED_ALREADY_REVIEWED', o.order_id, oi.order_item_id, o.user_id, o.status
     FROM sales.order_items oi
     JOIN sales.orders o ON o.order_id = oi.order_id
     WHERE o.status = 'COMPLETED'
       AND EXISTS (SELECT 1 FROM sales.reviews r WHERE r.order_item_id = oi.order_item_id)
     ORDER BY oi.order_item_id LIMIT 1)
    UNION ALL
    (SELECT '3_NON_COMPLETED_ORDER', o.order_id, oi.order_item_id, o.user_id, o.status
     FROM sales.order_items oi
     JOIN sales.orders o ON o.order_id = oi.order_id
     WHERE o.status <> 'COMPLETED'
     ORDER BY oi.order_item_id LIMIT 1)
),
other_customer AS (
    SELECT MAX(user_id) AS other_uid FROM accounts.users WHERE role = 'CUSTOMER'
)
SELECT sc.case_name,
       sc.order_id,
       sc.order_item_id,
       sc.status AS order_status,
       sales.fn_can_review(sc.user_id, sc.order_item_id) AS owner_can_review,
       sales.fn_can_review(
           CASE WHEN oc.other_uid <> sc.user_id THEN oc.other_uid ELSE sc.user_id + 999999 END,
           sc.order_item_id
       ) AS non_owner_can_review
FROM sample_cases sc
CROSS JOIN other_customer oc
ORDER BY sc.case_name;

-- B4. reporting.fn_revenue_summary(p_from, p_to):
--     (1) Toàn bộ khoảng ngày có doanh thu thực tế trong hệ thống
--     (2) Khoảng ngày rỗng (2020-01-01..2020-01-31) -> luôn trả đúng 1 dòng toàn 0
WITH bounds AS (
    SELECT COALESCE(MIN(revenue_date), CURRENT_DATE - 30) AS min_dt,
           COALESCE(MAX(revenue_date), CURRENT_DATE) AS max_dt
    FROM reporting.vw_daily_revenue
)
SELECT 'ACTUAL_DATA_RANGE' AS period_label, r.*
FROM bounds b
CROSS JOIN LATERAL reporting.fn_revenue_summary(b.min_dt, b.max_dt) r
UNION ALL
SELECT 'EMPTY_PERIOD_ZERO_ROW', r.*
FROM reporting.fn_revenue_summary(DATE '2020-01-01', DATE '2020-01-31') r;

-- ----------------------------------------------------------------------------
-- PHẦN C: ĐỐI CHIẾU CHÉO DOANH THU (vw_daily_revenue vs sales.orders + order_items)
-- Chứng minh không thất thoát/sai lệch khi tách net_merchandise_revenue,
-- shipping_collected và cod_collected.
-- ----------------------------------------------------------------------------
WITH raw_orders AS (
    SELECT o.order_id,
           SUM(oi.quantity) AS qty,
           SUM(oi.quantity * oi.unit_price) AS gross_merch,
           o.discount_amount AS discount_amt,
           SUM(oi.quantity * oi.unit_price) - o.discount_amount AS net_merch,
           o.shipping_fee AS ship_fee,
           SUM(oi.quantity * oi.unit_price) - o.discount_amount + o.shipping_fee AS cod_total
    FROM sales.orders AS o
    JOIN sales.order_items AS oi ON oi.order_id = o.order_id
    WHERE o.status = 'COMPLETED' AND o.completed_at IS NOT NULL
    GROUP BY o.order_id
),
raw_agg AS (
    SELECT COUNT(*)::BIGINT AS completed_orders,
           COALESCE(SUM(qty), 0)::NUMERIC AS sold_quantity,
           COALESCE(SUM(gross_merch), 0)::NUMERIC AS gross_merchandise_amount,
           COALESCE(SUM(discount_amt), 0)::NUMERIC AS discount_amount,
           COALESCE(SUM(net_merch), 0)::NUMERIC AS net_merchandise_revenue,
           COALESCE(SUM(ship_fee), 0)::NUMERIC AS shipping_collected,
           COALESCE(SUM(cod_total), 0)::NUMERIC AS cod_collected
    FROM raw_orders
),
view_agg AS (
    SELECT COALESCE(SUM(completed_orders), 0)::BIGINT AS completed_orders,
           COALESCE(SUM(sold_quantity), 0)::NUMERIC AS sold_quantity,
           COALESCE(SUM(gross_merchandise_amount), 0)::NUMERIC AS gross_merchandise_amount,
           COALESCE(SUM(discount_amount), 0)::NUMERIC AS discount_amount,
           COALESCE(SUM(net_merchandise_revenue), 0)::NUMERIC AS net_merchandise_revenue,
           COALESCE(SUM(shipping_collected), 0)::NUMERIC AS shipping_collected,
           COALESCE(SUM(cod_collected), 0)::NUMERIC AS cod_collected
    FROM reporting.vw_daily_revenue
)
SELECT metric,
       raw_value,
       view_value,
       raw_value - view_value AS diff,
       CASE WHEN raw_value = view_value THEN 'RECONCILED' ELSE 'MISMATCH' END AS status
FROM (
    SELECT '1. completed_orders'         AS metric, r.completed_orders::NUMERIC AS raw_value, v.completed_orders::NUMERIC AS view_value FROM raw_agg r CROSS JOIN view_agg v
    UNION ALL SELECT '2. sold_quantity',            r.sold_quantity,            v.sold_quantity            FROM raw_agg r CROSS JOIN view_agg v
    UNION ALL SELECT '3. gross_merchandise_amount', r.gross_merchandise_amount, v.gross_merchandise_amount FROM raw_agg r CROSS JOIN view_agg v
    UNION ALL SELECT '4. discount_amount',          r.discount_amount,          v.discount_amount          FROM raw_agg r CROSS JOIN view_agg v
    UNION ALL SELECT '5. net_merchandise_revenue',  r.net_merchandise_revenue,  v.net_merchandise_revenue  FROM raw_agg r CROSS JOIN view_agg v
    UNION ALL SELECT '6. shipping_collected',       r.shipping_collected,       v.shipping_collected       FROM raw_agg r CROSS JOIN view_agg v
    UNION ALL SELECT '7. cod_collected',            r.cod_collected,            v.cod_collected            FROM raw_agg r CROSS JOIN view_agg v
) t
ORDER BY metric;
