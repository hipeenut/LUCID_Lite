-- ============================================================================
-- LUCID_Lite | DEMO 08: Kiểm toán Toàn vẹn 37 Tiêu chí (Acceptance Audit) & Đối chiếu
-- ----------------------------------------------------------------------------
-- (a) Mục đích kinh doanh / kỹ thuật:
--     Chạy bộ kiểm toán nghiệm thu 37 tiêu chí (khớp hoàn toàn Bước 10B) trong một
--     snapshot giao dịch cô lập `REPEATABLE READ READ ONLY`, kèm bảng tổng hợp
--     số lượng PASS/FAIL và đối chiếu thực tế 4 trụ cột dữ liệu:
--     (1) Tồn kho: tổng nhập POSTED - tổng bán không hủy = tổng inventory
--     (2) Đơn hàng: phân bố trạng thái & lịch sử chuyển trạng thái
--     (3) Đánh giá: 100% review gắn đơn COMPLETED và `reviews.created_at >= orders.completed_at`
--     (4) Doanh thu: đối chiếu `sales.orders + order_items` với `reporting.vw_daily_revenue`
-- (b) Chế độ chạy: READ-ONLY (`BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;`).
-- (c) Điều kiện tiên quyết: Database lucid-lite đã hoàn tất Bước 2–10A.
--     Chạy được với role lucid_lite_backend hoặc postgres trên pgAdmin 4 / psql.
-- (d) Kết quả mong đợi:
--     37/37 tiêu chí PASS (failed_checks = 0) và độ lệch trên 4 trụ cột đối chiếu = 0.
-- ============================================================================

BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;

-- ----------------------------------------------------------------------------
-- PHẦN 1: BỘ KIỂM TOÁN 37 TIÊU CHÍ (CHUẨN BƯỚC 10B)
-- ----------------------------------------------------------------------------
WITH
ns AS (
    SELECT oid FROM pg_namespace
    WHERE nspname IN ('accounts','catalog','warehouse','sales','marketing','reporting')
),
tbl AS (
    SELECT c.* FROM pg_class c JOIN ns ON ns.oid = c.relnamespace
    WHERE c.relkind IN ('r','p')
),
vw AS (
    SELECT c.* FROM pg_class c JOIN ns ON ns.oid = c.relnamespace
    WHERE c.relkind = 'v'
),
rt AS (
    SELECT p.* FROM pg_proc p JOIN ns ON ns.oid = p.pronamespace
),
ct AS (
    SELECT c.* FROM pg_constraint c JOIN tbl t ON t.oid = c.conrelid
),
ix AS (
    SELECT i.* FROM pg_index i JOIN tbl t ON t.oid = i.indrelid
),
receipts AS (
    SELECT i.variant_id, sum(i.quantity) AS qty
    FROM warehouse.stock_receipt_items i
    JOIN warehouse.stock_receipts r USING (receipt_id)
    WHERE r.status = 'POSTED'
    GROUP BY i.variant_id
),
ordered AS (
    SELECT i.variant_id, sum(i.quantity) AS qty
    FROM sales.order_items i
    JOIN sales.orders o USING (order_id)
    WHERE o.status <> 'CANCELLED'
    GROUP BY i.variant_id
),
order_calc AS (
    SELECT o.order_id, o.status, o.created_at, o.completed_at, o.shipping_fee, o.discount_amount,
           count(i.order_item_id) AS lines,
           coalesce(sum(i.quantity * i.unit_price), 0) AS subtotal
    FROM sales.orders o
    LEFT JOIN sales.order_items i USING (order_id)
    GROUP BY o.order_id
),
hist AS (
    SELECT h.*,
           row_number() OVER w AS rn,
           lag(new_status) OVER w AS prev_status,
           lag(created_at) OVER w AS prev_created
    FROM sales.order_status_history h
    WINDOW w AS (PARTITION BY order_id ORDER BY history_id)
),
latest AS (
    SELECT DISTINCT ON (order_id) order_id, new_status
    FROM hist
    ORDER BY order_id, history_id DESC
),
rev AS (
    SELECT count(*) AS completed,
           coalesce(sum(subtotal - discount_amount + shipping_fee), 0) AS cod,
           coalesce(sum(subtotal - discount_amount), 0) AS net
    FROM order_calc
    WHERE status = 'COMPLETED'
),
view_rev AS (
    SELECT coalesce(sum(completed_orders), 0) AS completed,
           coalesce(sum(cod_collected), 0) AS cod,
           coalesce(sum(net_merchandise_revenue), 0) AS net
    FROM reporting.vw_daily_revenue
),
checks(section, item, actual, expected) AS (
    SELECT '01 Structure','schemas',count(*),6 FROM ns
    UNION ALL SELECT '01 Structure','tables',count(*),20 FROM tbl
    UNION ALL SELECT '01 Structure','columns',count(*),100
      FROM pg_attribute a JOIN tbl t ON t.oid = a.attrelid WHERE a.attnum > 0 AND NOT a.attisdropped
    UNION ALL SELECT '01 Structure','views',count(*),5 FROM vw
    UNION ALL SELECT '01 Structure','business functions',count(*),4 FROM rt WHERE prokind = 'f' AND prorettype <> 'trigger'::regtype
    UNION ALL SELECT '01 Structure','trigger functions',count(*),4 FROM rt WHERE prokind = 'f' AND prorettype = 'trigger'::regtype
    UNION ALL SELECT '01 Structure','procedures',count(*),4 FROM rt WHERE prokind = 'p'
    UNION ALL SELECT '01 Structure','enabled user triggers',count(*),4
      FROM pg_trigger g JOIN tbl t ON t.oid = g.tgrelid WHERE NOT g.tgisinternal AND g.tgenabled IN ('O','A')
    UNION ALL SELECT '01 Structure','PK',count(*),20 FROM ct WHERE contype = 'p'
    UNION ALL SELECT '01 Structure','FK',count(*),21 FROM ct WHERE contype = 'f'
    UNION ALL SELECT '01 Structure','UNIQUE',count(*),12 FROM ct WHERE contype = 'u'
    UNION ALL SELECT '01 Structure','CHECK',count(*),44 FROM ct WHERE contype = 'c'
    UNION ALL SELECT '01 Structure','invalid constraints',count(*),0 FROM ct WHERE NOT convalidated
    UNION ALL SELECT '01 Structure','total indexes',count(*),39 FROM ix
    UNION ALL SELECT '01 Structure','non-constraint indexes',count(*),7 FROM ix
      WHERE NOT EXISTS (SELECT 1 FROM ct WHERE ct.conindid = ix.indexrelid AND ct.contype IN ('p','u','x'))
    UNION ALL SELECT '01 Structure','invalid indexes',count(*),0 FROM ix WHERE NOT indisvalid OR NOT indisready
    UNION ALL SELECT '02 Security','RLS enabled tables',count(*),20 FROM tbl WHERE relrowsecurity
    UNION ALL SELECT '02 Security','policies',count(*),29 FROM pg_policy p JOIN tbl t ON t.oid = p.polrelid
    UNION ALL SELECT '02 Security','security definer routines',count(*),0 FROM rt WHERE prosecdef
    UNION ALL SELECT '02 Security','security invoker views',count(*),5 FROM vw WHERE 'security_invoker=true' = ANY(reloptions)
    UNION ALL SELECT '02 Security','frontend schema access',count(*),0
      FROM ns CROSS JOIN (VALUES ('anon'),('authenticated')) AS roles(role_name)
      WHERE has_schema_privilege(roles.role_name, ns.oid, 'USAGE')
         OR has_schema_privilege(roles.role_name, ns.oid, 'CREATE')
    UNION ALL SELECT '02 Security','backend role without elevated privileges',count(*),1
      FROM pg_roles WHERE rolname = 'lucid_lite_backend'
        AND NOT (rolsuper OR rolbypassrls OR rolcreatedb OR rolcreaterole OR rolreplication)
    UNION ALL SELECT '03 Integrity','missing inventory',count(*),0
      FROM catalog.product_variants v LEFT JOIN warehouse.inventory i USING (variant_id) WHERE i.variant_id IS NULL
    UNION ALL SELECT '03 Integrity','negative or unreconciled inventory',count(*),0
      FROM warehouse.inventory i LEFT JOIN receipts r USING (variant_id) LEFT JOIN ordered o USING (variant_id)
      WHERE i.stock_quantity < 0 OR i.stock_quantity <> coalesce(r.qty, 0) - coalesce(o.qty, 0)
    UNION ALL SELECT '03 Integrity','empty posted receipts',count(*),0 FROM warehouse.stock_receipts r
      WHERE r.status = 'POSTED' AND NOT EXISTS (SELECT 1 FROM warehouse.stock_receipt_items i WHERE i.receipt_id = r.receipt_id)
    UNION ALL SELECT '03 Integrity','empty orders',count(*),0 FROM order_calc WHERE lines = 0
    UNION ALL SELECT '03 Integrity','invalid order totals',count(*),0
      FROM order_calc c LEFT JOIN reporting.vw_order_totals v USING (order_id)
      WHERE v.order_id IS NULL OR c.subtotal IS DISTINCT FROM v.subtotal
        OR c.subtotal - c.discount_amount + c.shipping_fee IS DISTINCT FROM v.total_amount
        OR c.discount_amount > c.subtotal OR c.subtotal - c.discount_amount + c.shipping_fee < 0
    UNION ALL SELECT '03 Integrity','order completion timestamps',count(*),0 FROM order_calc
      WHERE (status = 'COMPLETED') IS DISTINCT FROM (completed_at IS NOT NULL) OR completed_at < created_at
    UNION ALL SELECT '03 Integrity','invalid history transitions',count(*),0 FROM hist
      WHERE (rn = 1 AND (old_status IS NOT NULL OR new_status IS DISTINCT FROM 'PENDING'))
         OR (rn > 1 AND (old_status IS DISTINCT FROM prev_status OR NOT coalesce(
               (old_status = 'PENDING'   AND new_status IN ('CONFIRMED','CANCELLED'))
            OR (old_status = 'CONFIRMED' AND new_status IN ('SHIPPING','CANCELLED'))
            OR (old_status = 'SHIPPING'  AND new_status = 'COMPLETED'), false)))
    UNION ALL SELECT '03 Integrity','history/current status mismatch',count(*),0
      FROM sales.orders o LEFT JOIN latest l USING (order_id) WHERE o.status IS DISTINCT FROM l.new_status
    UNION ALL SELECT '03 Integrity','history timestamps out of order',count(*),0 FROM hist WHERE created_at < prev_created
    UNION ALL SELECT '03 Integrity','review without completed order',count(*),0
      FROM sales.reviews r JOIN sales.order_items i USING (order_item_id) JOIN sales.orders o USING (order_id)
      WHERE o.status <> 'COMPLETED' OR o.completed_at IS NULL
    UNION ALL SELECT '03 Integrity','review before order completion',count(*),0
      FROM sales.reviews r JOIN sales.order_items i USING (order_item_id) JOIN sales.orders o USING (order_id)
      WHERE r.created_at < o.completed_at
    -- Giỏ hàng không giữ tồn kho; đây là kiểm tra ảnh chụp snapshot dữ liệu mẫu.
    UNION ALL SELECT '04 Seed snapshot','cart item over current stock',count(*),0
      FROM sales.cart_items c JOIN warehouse.inventory i USING (variant_id) WHERE c.quantity > i.stock_quantity
    UNION ALL SELECT '05 Reporting','completed order count mismatch',CASE WHEN r.completed = v.completed THEN 0 ELSE 1 END,0 FROM rev r CROSS JOIN view_rev v
    UNION ALL SELECT '05 Reporting','COD total mismatch',CASE WHEN r.cod = v.cod THEN 0 ELSE 1 END,0 FROM rev r CROSS JOIN view_rev v
    UNION ALL SELECT '05 Reporting','net merchandise revenue mismatch',CASE WHEN r.net = v.net THEN 0 ELSE 1 END,0 FROM rev r CROSS JOIN view_rev v
)
SELECT section,
       item,
       actual,
       expected,
       CASE WHEN actual = expected THEN 'PASS' ELSE 'FAIL' END AS result
FROM checks
ORDER BY section, item;

-- ----------------------------------------------------------------------------
-- PHẦN 2: ĐỐI CHIẾU TỔNG HỢP 4 TRỤ CỘT DỮ LIỆU (TỒN KHO, ĐƠN HÀNG, ĐÁNH GIÁ, DOANH THU)
-- ----------------------------------------------------------------------------

-- 2A. Đối chiếu tổng tồn kho toàn hệ thống: SUM(nhập POSTED) - SUM(đặt không hủy) = SUM(inventory)
WITH posted_in AS (
    SELECT COALESCE(SUM(ri.quantity), 0) AS total_received_units
    FROM warehouse.stock_receipt_items ri
    JOIN warehouse.stock_receipts sr ON sr.receipt_id = ri.receipt_id
    WHERE sr.status = 'POSTED'
),
sold_out AS (
    SELECT COALESCE(SUM(oi.quantity), 0) AS total_non_cancelled_ordered_units
    FROM sales.order_items oi
    JOIN sales.orders o ON o.order_id = oi.order_id
    WHERE o.status <> 'CANCELLED'
),
inv_now AS (
    SELECT COUNT(*) AS sku_count,
           COALESCE(SUM(stock_quantity), 0) AS total_inventory_units,
           COUNT(*) FILTER (WHERE stock_quantity = 0) AS out_of_stock_skus,
           COUNT(*) FILTER (WHERE stock_quantity BETWEEN 1 AND 5) AS low_stock_skus
    FROM warehouse.inventory
)
SELECT i.sku_count,
       p.total_received_units,
       s.total_non_cancelled_ordered_units,
       p.total_received_units - s.total_non_cancelled_ordered_units AS expected_inventory_units,
       i.total_inventory_units AS actual_inventory_units,
       (p.total_received_units - s.total_non_cancelled_ordered_units) - i.total_inventory_units AS inventory_delta,
       i.out_of_stock_skus,
       i.low_stock_skus
FROM posted_in p CROSS JOIN sold_out s CROSS JOIN inv_now i;

-- 2B. Đối chiếu đơn hàng, lịch sử trạng thái và đánh giá
SELECT (SELECT COUNT(*) FROM sales.orders) AS total_orders,
       (SELECT COUNT(*) FROM sales.orders WHERE status = 'PENDING') AS pending_orders,
       (SELECT COUNT(*) FROM sales.orders WHERE status = 'CONFIRMED') AS confirmed_orders,
       (SELECT COUNT(*) FROM sales.orders WHERE status = 'SHIPPING') AS shipping_orders,
       (SELECT COUNT(*) FROM sales.orders WHERE status = 'COMPLETED') AS completed_orders,
       (SELECT COUNT(*) FROM sales.orders WHERE status = 'CANCELLED') AS cancelled_orders,
       (SELECT COUNT(*) FROM sales.order_status_history) AS history_rows,
       (SELECT COUNT(*) FROM sales.reviews) AS total_reviews,
       (SELECT ROUND(AVG(rating), 2) FROM sales.reviews) AS avg_rating;

-- 2C. Đối chiếu doanh thu thực thu (tách bạch hàng thuần vs phí giao hàng vs tổng COD)
SELECT COALESCE(SUM(completed_orders), 0) AS completed_orders,
       COALESCE(SUM(sold_quantity), 0) AS sold_units,
       COALESCE(SUM(gross_merchandise_amount), 0) AS gross_merchandise_vnd,
       COALESCE(SUM(discount_amount), 0) AS discount_vnd,
       COALESCE(SUM(net_merchandise_revenue), 0) AS net_merchandise_revenue_vnd,
       COALESCE(SUM(shipping_collected), 0) AS shipping_collected_vnd,
       COALESCE(SUM(cod_collected), 0) AS total_cod_collected_vnd
FROM reporting.vw_daily_revenue;

COMMIT;
