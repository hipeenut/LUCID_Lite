-- LUCID_Lite | 08_explain_analyze.sql
-- Chay cap nhat thong ke, roi 7 EXPLAIN ANALYZE (co the chon tung khoi SQL).
-- Chay cung truy van TRUOC va SAU 08_indexes.sql de so sanh cong bang.
-- ANALYZE cap nhat thong ke optimizer; cac truy van chi doc, khong sua du lieu.
-- Khong tat enable_seqscan. Khong ep su dung index.
-- ID kiem thu da xac minh tren project luc seed: user=9, category=3,
-- brand=3, order=6, supplier=3. Neu seed lai, thay ID bang ID tuong ung.
-- Baseline tham khao do truoc khi refresh ANALYZE:
-- Q1 0.139ms, Q2 0.122ms, Q3 0.127ms, Q4 0.140ms,
-- Q5 0.162ms, Q6 0.160ms, Q7 0.108ms.
-- Ca 7 dung Seq Scan; kich thuoc bang nho -> dieu nay binh thuong.
-- Do sau ANALYZE, va lap lai cung dieu kien. Khong so sanh % tang toc
-- tu mot lan do (cache, network, planner, thong ke gay bien thien).

ANALYZE accounts.addresses;
ANALYZE catalog.products;
ANALYZE sales.orders;
ANALYZE sales.order_status_history;
ANALYZE warehouse.stock_receipts;

-- Q1: so dia chi mot khach.
EXPLAIN (ANALYZE, BUFFERS)
SELECT address_id,recipient_name,recipient_phone,address_text
FROM accounts.addresses
WHERE user_id=9
ORDER BY address_id;

-- Q2: danh sach san pham theo danh muc.
EXPLAIN (ANALYZE, BUFFERS)
SELECT product_id,name,slug
FROM catalog.products
WHERE category_id=3 AND is_active
ORDER BY product_id DESC LIMIT 24;

-- Q3: danh sach san pham theo thuong hieu.
EXPLAIN (ANALYZE, BUFFERS)
SELECT product_id,name,slug
FROM catalog.products
WHERE brand_id=3 AND is_active
ORDER BY product_id DESC LIMIT 24;

-- Q4: lich su mua hang cua khach.
EXPLAIN (ANALYZE, BUFFERS)
SELECT order_id,status,created_at
FROM sales.orders
WHERE user_id=9
ORDER BY created_at DESC,order_id DESC LIMIT 20;

-- Q5: danh sach don theo trang thai cua nhan vien.
EXPLAIN (ANALYZE, BUFFERS)
SELECT order_id,user_id,status,created_at
FROM sales.orders
WHERE status='PENDING'
ORDER BY created_at DESC,order_id DESC LIMIT 20;

-- Q6: timeline cua mot don.
EXPLAIN (ANALYZE, BUFFERS)
SELECT history_id,old_status,new_status,created_at
FROM sales.order_status_history
WHERE order_id=6
ORDER BY created_at DESC,history_id DESC;

-- Q7: phieu nhap cua mot nha cung cap.
EXPLAIN (ANALYZE, BUFFERS)
SELECT receipt_id,status,created_at
FROM warehouse.stock_receipts
WHERE supplier_id=3
ORDER BY created_at DESC,receipt_id DESC LIMIT 20;

-- Theo doi index khoang thoi gian SAU khi co workload.
-- idx_scan=0 ngay sau khi tao/voi qua it truy van KHONG phai ly do tu dong DROP.
SELECT schemaname,relname,indexrelname,idx_scan,
       pg_size_pretty(pg_relation_size(indexrelid)) AS index_size
FROM pg_stat_user_indexes
WHERE schemaname IN ('accounts','catalog','warehouse','sales','marketing','reporting')
  AND indexrelname IN (
    'idx_addresses_user','idx_products_category_product','idx_products_brand_product',
    'idx_orders_user_created','idx_orders_status_created',
    'idx_order_status_history_order_created','idx_stock_receipts_supplier_created'
  )
ORDER BY schemaname,relname,indexrelname;
