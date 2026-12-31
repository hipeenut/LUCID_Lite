-- ============================================================================
-- LUCID_Lite | DEMO 06: 7 Custom B-tree Indexes & Phân tích EXPLAIN (ANALYZE, BUFFERS)
-- ----------------------------------------------------------------------------
-- (a) Mục đích kinh doanh / kỹ thuật:
--     1. Kiểm tra định nghĩa và trạng thái hợp lệ (indisvalid/indisready) của đúng
--        7 custom B-tree index được thiết kế ở Bước 8 (khớp 7 workload Q1–Q7).
--     2. Chạy EXPLAIN (ANALYZE, BUFFERS) thuần chỉ đọc trên 7 truy vấn đại diện Q1–Q7.
--     3. Giải thích trung thực cơ chế Cost-Based Optimizer của PostgreSQL:
--        - TUYỆT ĐỐI KHÔNG dùng `SET enable_seqscan = off` để ép giả kế hoạch.
--        - Trên dữ liệu seed nhỏ (24 products, 30 addresses, 90 orders, 285 history,
--          3 stock_receipts — toàn bộ bảng chỉ nằm gọn trong 1–3 trang 8KB),
--          PostgreSQL planner có thể chọn `Seq Scan` vì đọc tuần tự 1–2 page trong
--          shared buffers RẺ HƠN chi phí random I/O đi qua B-tree + heap fetch.
--        - Khi dữ liệu mở rộng lên hàng chục nghìn/triệu dòng, các composite index
--          có thứ tự cột khớp `WHERE ... ORDER BY ... DESC` giúp loại bỏ bước Sort
--          tốn O(N log N) và cho phép Index Scan dừng sớm ngay sau `LIMIT 20/24`!
--        - Không tạo dư index trùng tiền tố với PK/UNIQUE sẵn có (vd: product_images
--          đã có uq_product_image_object(product_id, object_key); order_items đã có
--          uq_order_variant(order_id, variant_id)).
-- (b) Chế độ chạy: READ-ONLY (0 lệnh sửa dữ liệu; KHÔNG chạy ANALYZE/DDL để tương thích
--     trơn tru cả với role lucid_lite_backend không sở hữu bảng).
--     Ghi chú: Bước 8 (`08_indexes.sql`) đã chạy ANALYZE trên 5 bảng đích sau khi tạo index.
-- (c) Điều kiện tiên quyết: Dữ liệu seed Bước 7 & 7 custom index Bước 8 đã tồn tại.
--     Các ID kiểm thử đã xác minh trên tập seed: user_id=9, category_id=3, brand_id=3,
--     order_id=6, supplier_id=3. (EXPLAIN chỉ trả kế hoạch, không xuất dữ liệu PII).
-- (d) Kết quả mong đợi:
--     Hiển thị 7 custom index hợp lệ, 7 execution plan Q1–Q7 kèm buffers/timing thực tế,
--     và thống kê sử dụng index từ `pg_stat_user_indexes`.
-- ============================================================================

-- 0. Danh sách 7 custom B-tree index & quy mô bảng (số dòng ước lượng, số trang 8KB)
SELECT n.nspname AS schema_name,
       t.relname AS table_name,
       idx.relname AS index_name,
       t.reltuples::BIGINT AS approx_rows,
       t.relpages AS table_8kb_pages,
       pg_size_pretty(pg_relation_size(i.indexrelid)) AS index_size,
       i.indisvalid AS is_valid,
       pg_get_indexdef(i.indexrelid) AS index_definition
FROM pg_index i
JOIN pg_class t   ON t.oid = i.indrelid
JOIN pg_class idx ON idx.oid = i.indexrelid
JOIN pg_namespace n ON n.oid = t.relnamespace
WHERE n.nspname IN ('accounts','catalog','warehouse','sales','marketing','reporting')
  AND idx.relname IN (
      'idx_addresses_user',
      'idx_products_category_product',
      'idx_products_brand_product',
      'idx_orders_user_created',
      'idx_orders_status_created',
      'idx_order_status_history_order_created',
      'idx_stock_receipts_supplier_created'
  )
ORDER BY n.nspname, t.relname, idx.relname;

-- Q1 [idx_addresses_user ON accounts.addresses (user_id)]:
-- Sổ địa chỉ của 1 khách hàng (dùng length(address_text) để mô phỏng heap fetch mà không lộ PII)
EXPLAIN (ANALYZE, BUFFERS)
SELECT address_id, user_id, length(address_text) AS address_len
FROM accounts.addresses
WHERE user_id = 9
ORDER BY address_id;

-- Q2 [idx_products_category_product ON catalog.products (category_id, product_id DESC)]:
-- Lọc sản phẩm theo danh mục & phân trang mới nhất trước (trùng khớp với ORDER BY product_id DESC)
EXPLAIN (ANALYZE, BUFFERS)
SELECT product_id, name, slug
FROM catalog.products
WHERE category_id = 3 AND is_active
ORDER BY product_id DESC
LIMIT 24;

-- Q3 [idx_products_brand_product ON catalog.products (brand_id, product_id DESC)]:
-- Lọc sản phẩm theo thương hiệu & phân trang mới nhất trước
EXPLAIN (ANALYZE, BUFFERS)
SELECT product_id, name, slug
FROM catalog.products
WHERE brand_id = 3 AND is_active
ORDER BY product_id DESC
LIMIT 24;

-- Q4 [idx_orders_user_created ON sales.orders (user_id, created_at DESC, order_id DESC)]:
-- Lịch sử đơn hàng của một khách hàng, sắp xếp mới nhất + tie-break ổn định theo order_id DESC
EXPLAIN (ANALYZE, BUFFERS)
SELECT order_id, status, created_at
FROM sales.orders
WHERE user_id = 9
ORDER BY created_at DESC, order_id DESC
LIMIT 20;

-- Q5 [idx_orders_status_created ON sales.orders (status, created_at DESC, order_id DESC)]:
-- Màn hình quản trị lọc đơn theo trạng thái PENDING cho nhân viên xử lý
EXPLAIN (ANALYZE, BUFFERS)
SELECT order_id, user_id, status, created_at
FROM sales.orders
WHERE status = 'PENDING'
ORDER BY created_at DESC, order_id DESC
LIMIT 20;

-- Q6 [idx_order_status_history_order_created ON sales.order_status_history (order_id, created_at DESC, history_id DESC)]:
-- Dòng thời gian trạng thái của một đơn hàng cụ thể
EXPLAIN (ANALYZE, BUFFERS)
SELECT history_id, old_status, new_status, created_at
FROM sales.order_status_history
WHERE order_id = 6
ORDER BY created_at DESC, history_id DESC;

-- Q7 [idx_stock_receipts_supplier_created ON warehouse.stock_receipts (supplier_id, created_at DESC, receipt_id DESC)]:
-- Lịch sử phiếu nhập kho theo nhà cung cấp
EXPLAIN (ANALYZE, BUFFERS)
SELECT receipt_id, status, created_at
FROM warehouse.stock_receipts
WHERE supplier_id = 3
ORDER BY created_at DESC, receipt_id DESC
LIMIT 20;

-- 8. Giám sát sử dụng 7 custom index từ pg_stat_user_indexes
--    Lưu ý: idx_scan = 0 khi dữ liệu nhỏ (Seq Scan rẻ hơn) hoặc mới khởi động
--    KHÔNG phải lý do để xóa index thiết kế sẵn cho tăng trưởng workload thực tế.
SELECT schemaname,
       relname AS table_name,
       indexrelname AS index_name,
       idx_scan,
       idx_tup_read,
       idx_tup_fetch,
       pg_size_pretty(pg_relation_size(indexrelid)) AS index_size
FROM pg_stat_user_indexes
WHERE schemaname IN ('accounts','catalog','warehouse','sales','marketing','reporting')
  AND indexrelname IN (
      'idx_addresses_user',
      'idx_products_category_product',
      'idx_products_brand_product',
      'idx_orders_user_created',
      'idx_orders_status_created',
      'idx_order_status_history_order_created',
      'idx_stock_receipts_supplier_created'
  )
ORDER BY schemaname, relname, indexrelname;
