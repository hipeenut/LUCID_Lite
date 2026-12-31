-- ============================================================================
-- LUCID_Lite | DEMO 07: Phân quyền Tối thiểu (Least Privilege) & Biên Tin Cậy RLS
-- ----------------------------------------------------------------------------
-- (a) Mục đích kinh doanh / kỹ thuật:
--     1. (Phần A — READ-ONLY) Kiểm tra thuộc tính role `lucid_lite_backend`
--        (không SUPERUSER, không BYPASSRLS, không CREATEDB/CREATEROLE/REPLICATION),
--        chứng minh `anon` và `authenticated` có ĐÚNG 0 quyền trên toàn bộ 6 schema,
--        20 bảng, 5 view và 12 routine (chặn hoàn toàn truy cập từ trình duyệt/Data API),
--        và liệt kê đầy đủ 29 RLS policy + các column-level GRANT trọng yếu.
--     2. (Phần B — ROLLBACK dưới quyền `lucid_lite_backend`) Chạy 14 ca kiểm thử thực tế
--        trong `BEGIN; SET LOCAL ROLE lucid_lite_backend; ... RESET ROLE; ROLLBACK;`
--        bao gồm các ca bị từ chối với `SQLSTATE '42501'` (kể cả cú pháp `= DEFAULT`
--        cho cột `GENERATED ALWAYS AS IDENTITY` theo chuẩn v2).
--
--     LƯU Ý KIẾN TRÚC QUAN TRỌNG KHI VẤN ĐÁP:
--     - 29 RLS policy trong LUCID_Lite đóng vai trò **biên tin cậy phía server cho role
--       `lucid_lite_backend`** (ngăn đột biến dữ liệu trái luồng như mở lại phiếu POSTED,
--       sửa header giỏ hàng/dòng đơn hàng đã khóa, chèn dòng vào đơn COMPLETED), KHÔNG phải
--       mô hình cô lập trực tiếp từng trình duyệt khách hàng qua Supabase Auth JWT.
--     - Phân quyền ứng dụng (ADMIN / STAFF / CUSTOMER) và kiểm tra chủ sở hữu (ownership
--       `WHERE user_id = req.user.user_id`) được lớp Express server cưỡng chế bằng JWT
--       HttpOnly cookie + kiểm tra lại `accounts.users` (role, is_active) trên mỗi request.
-- (b) Chế độ chạy: SQL EDITOR ADMIN + ROLLBACK (chạy an toàn cả khi kết nối bằng
--     `postgres` trên Supabase SQL Editor lẫn khi kết nối trực tiếp bằng `lucid_lite_backend`
--     qua `psql`, vì trong PostgreSQL một role luôn được phép `SET LOCAL ROLE` thành chính mình).
-- (c) Điều kiện tiên quyết: Đã hoàn tất Bước 9 (`09_permissions.sql`) và Bước 10A.
-- (d) Kết quả mong đợi:
--     - Phần A: `anon`/`authenticated` = 0 quyền; 29 RLS policy trên 20 bảng.
--     - Phần B: 14/14 ca kiểm thử ACL/RLS đạt PASS, cuối cùng `RESET ROLE; ROLLBACK;`.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- PHẦN A: KIỂM TRA METADATA ROLE, QUYỀN TRUY CẬP & 29 RLS POLICIES (READ-ONLY)
-- ----------------------------------------------------------------------------

-- A1. Thuộc tính role lucid_lite_backend (tuyệt đối không có đặc quyền leo thang)
SELECT rolname,
       rolcanlogin,
       rolinherit,
       rolsuper,
       rolcreaterole,
       rolcreatedb,
       rolreplication,
       rolbypassrls,
       CASE
           WHEN NOT (rolsuper OR rolcreaterole OR rolcreatedb OR rolreplication OR rolbypassrls OR rolinherit)
           THEN 'PASS (Least-Privilege Backend Role)'
           ELSE 'FAIL (Unexpected Elevated Privilege)'
       END AS security_check
FROM pg_roles
WHERE rolname = 'lucid_lite_backend';

-- A2. Xác nhận anon & authenticated có ĐÚNG 0 quyền trên 6 schema, 25 bảng/view, 12 routine
WITH target_ns AS (
    SELECT oid, nspname FROM pg_namespace
    WHERE nspname IN ('accounts','catalog','warehouse','marketing','sales','reporting')
),
exposed_roles(role_name) AS (
    VALUES ('anon'), ('authenticated')
)
SELECT check_scope,
       leaked_privilege_count,
       CASE WHEN leaked_privilege_count = 0 THEN 'PASS' ELSE 'FAIL' END AS status
FROM (
    SELECT '1. Schema USAGE/CREATE cho anon & authenticated' AS check_scope,
           COUNT(*) AS leaked_privilege_count
    FROM target_ns n CROSS JOIN exposed_roles r
    WHERE has_schema_privilege(r.role_name, n.oid, 'USAGE')
       OR has_schema_privilege(r.role_name, n.oid, 'CREATE')
    UNION ALL
    SELECT '2. Table/View SELECT/INSERT/UPDATE/DELETE cho anon & authenticated',
           COUNT(*)
    FROM pg_class c JOIN target_ns n ON n.oid = c.relnamespace CROSS JOIN exposed_roles r
    WHERE c.relkind IN ('r','p','v')
      AND (has_table_privilege(r.role_name, c.oid, 'SELECT')
        OR has_table_privilege(r.role_name, c.oid, 'INSERT')
        OR has_table_privilege(r.role_name, c.oid, 'UPDATE')
        OR has_table_privilege(r.role_name, c.oid, 'DELETE'))
    UNION ALL
    SELECT '3. Routine EXECUTE cho anon & authenticated',
           COUNT(*)
    FROM pg_proc p JOIN target_ns n ON n.oid = p.pronamespace CROSS JOIN exposed_roles r
    WHERE has_function_privilege(r.role_name, p.oid, 'EXECUTE')
    UNION ALL
    SELECT '4. Schema CREATE (DDL) cho lucid_lite_backend',
           COUNT(*)
    FROM target_ns n
    WHERE has_schema_privilege('lucid_lite_backend', n.oid, 'CREATE')
) audit
ORDER BY check_scope;

-- A3. Liệt kê toàn bộ 29 RLS policy trên 20 bảng
SELECT schemaname,
       tablename,
       policyname,
       cmd,
       roles,
       qual AS using_expr,
       with_check AS with_check_expr
FROM pg_policies
WHERE schemaname IN ('accounts','catalog','warehouse','marketing','sales','reporting')
ORDER BY schemaname, tablename, policyname;

-- A4. Kiểm tra Column-Level UPDATE GRANT trên các bảng giao dịch/nhạy cảm của lucid_lite_backend
SELECT n.nspname || '.' || c.relname AS table_name,
       string_agg(a.attname, ', ' ORDER BY a.attnum)
           FILTER (WHERE has_column_privilege('lucid_lite_backend', c.oid, a.attnum, 'INSERT')) AS insertable_cols,
       string_agg(a.attname, ', ' ORDER BY a.attnum)
           FILTER (WHERE has_column_privilege('lucid_lite_backend', c.oid, a.attnum, 'UPDATE')) AS updatable_cols,
       has_table_privilege('lucid_lite_backend', c.oid, 'DELETE') AS can_delete
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
WHERE (n.nspname, c.relname) IN (
    ('accounts','users'),
    ('catalog','product_variants'),
    ('warehouse','inventory'),
    ('warehouse','stock_receipts'),
    ('sales','carts'),
    ('sales','orders'),
    ('sales','order_items'),
    ('sales','order_status_history'),
    ('sales','reviews')
)
GROUP BY n.nspname, c.relname, c.oid
ORDER BY n.nspname, c.relname;

-- ----------------------------------------------------------------------------
-- PHẦN B: KIỂM THỬ RUNTIME DƯỚI ROLE lucid_lite_backend (14 CA, TỰ ĐỘNG ROLLBACK)
-- ----------------------------------------------------------------------------
BEGIN;
SET LOCAL ROLE lucid_lite_backend;

DO $$
DECLARE
    v_suffix    TEXT := substr(md5(clock_timestamp()::text || pg_backend_pid()::text), 1, 10);
    v_customer  BIGINT;
    v_staff     BIGINT;
    v_address   BIGINT;
    v_cat       BIGINT;
    v_brand     BIGINT;
    v_color     BIGINT;
    v_size1     BIGINT;
    v_size2     BIGINT;
    v_product   BIGINT;
    v_sku1      BIGINT;
    v_sku2      BIGINT;
    v_supplier  BIGINT;
    v_receipt   BIGINT;
    v_order1    BIGINT := NULL;
    v_order2    BIGINT := NULL;
    v_item      BIGINT;
    v_deleted   INTEGER;
BEGIN
    -- P01: Đúng runtime role, không có quyền DDL/DELETE/TRUNCATE trên đơn hàng
    IF current_user <> 'lucid_lite_backend'
       OR has_schema_privilege('sales', 'CREATE')
       OR has_table_privilege('sales.orders', 'DELETE')
       OR has_table_privilege('sales.orders', 'TRUNCATE') THEN
        RAISE EXCEPTION 'P01 FAILED: unexpected runtime privileges';
    END IF;
    PERFORM set_config('lucid_demo.p01', 'PASS (current_user=lucid_lite_backend; không DDL/DELETE/TRUNCATE orders)', true);

    -- P02: Gọi thành công function & view SECURITY INVOKER
    IF NOT EXISTS (SELECT 1 FROM catalog.fn_search_products(p_limit => 1))
       OR (SELECT COUNT(*) FROM reporting.fn_revenue_summary(CURRENT_DATE - 31, CURRENT_DATE + 1)) <> 1 THEN
        RAISE EXCEPTION 'P02 FAILED: security_invoker read failed';
    END IF;
    PERFORM set_config('lucid_demo.p02', 'PASS (Đọc view/function SECURITY INVOKER hợp lệ)', true);

    -- Dựng fixture cô lập ngay dưới quyền lucid_lite_backend
    INSERT INTO accounts.users (email, password_hash, full_name, role)
    VALUES ('acl-c-' || v_suffix || '@example.invalid', 'ROLLBACK_ACL_ONLY', 'ACL Customer', 'CUSTOMER')
    RETURNING user_id INTO v_customer;
    INSERT INTO accounts.users (email, password_hash, full_name, role)
    VALUES ('acl-s-' || v_suffix || '@example.invalid', 'ROLLBACK_ACL_ONLY', 'ACL Staff', 'STAFF')
    RETURNING user_id INTO v_staff;
    INSERT INTO accounts.addresses (user_id, recipient_name, recipient_phone, address_text)
    VALUES (v_customer, 'ACL Receiver', '0900000000', 'So 9 ACL Street')
    RETURNING address_id INTO v_address;

    INSERT INTO catalog.categories (name) VALUES ('ACL Cat ' || v_suffix) RETURNING category_id INTO v_cat;
    INSERT INTO catalog.brands (name)     VALUES ('ACL Brand ' || v_suffix) RETURNING brand_id INTO v_brand;
    INSERT INTO catalog.colors (name, hex_code) VALUES ('ACL Color ' || v_suffix, '#B49B72') RETURNING color_id INTO v_color;
    INSERT INTO catalog.sizes (size_code) VALUES ('ACLS-' || v_suffix) RETURNING size_id INTO v_size1;
    INSERT INTO catalog.sizes (size_code) VALUES ('ACLM-' || v_suffix) RETURNING size_id INTO v_size2;
    INSERT INTO catalog.products (category_id, brand_id, name, slug, gender)
    VALUES (v_cat, v_brand, 'ACL Coat ' || v_suffix, 'acl-demo-' || v_suffix, 'UNISEX')
    RETURNING product_id INTO v_product;

    -- P03: Tạo SKU dưới quyền backend -> trg_init_inventory chèn tồn = 0 vượt qua RLS stock_quantity = 0
    INSERT INTO catalog.product_variants (product_id, color_id, size_id, sku, selling_price)
    VALUES (v_product, v_color, v_size1, 'ACL-1-' || upper(v_suffix), 220000) RETURNING variant_id INTO v_sku1;
    INSERT INTO catalog.product_variants (product_id, color_id, size_id, sku, selling_price)
    VALUES (v_product, v_color, v_size2, 'ACL-2-' || upper(v_suffix), 240000) RETURNING variant_id INTO v_sku2;

    IF (SELECT stock_quantity FROM warehouse.inventory WHERE variant_id = v_sku1) IS DISTINCT FROM 0 THEN
        RAISE EXCEPTION 'P03 FAILED: trigger inventory under RLS';
    END IF;
    PERFORM set_config('lucid_demo.p03', 'PASS (Tạo SKU kích hoạt trg_init_inventory qua RLS stock_quantity=0)', true);

    -- P04: Tạo phiếu DRAFT, thêm dòng, gọi sp_post_receipt tăng tồn thành 4
    INSERT INTO warehouse.suppliers (name) VALUES ('ACL Supplier ' || v_suffix) RETURNING supplier_id INTO v_supplier;
    INSERT INTO warehouse.stock_receipts (supplier_id, created_by, note)
    VALUES (v_supplier, v_staff, 'ACL rollback fixture') RETURNING receipt_id INTO v_receipt;
    INSERT INTO warehouse.stock_receipt_items (receipt_id, variant_id, quantity, unit_cost)
    VALUES (v_receipt, v_sku1, 4, 100000);
    CALL warehouse.sp_post_receipt(v_staff, v_receipt);

    IF (SELECT stock_quantity FROM warehouse.inventory WHERE variant_id = v_sku1) IS DISTINCT FROM 4 THEN
        RAISE EXCEPTION 'P04 FAILED: sp_post_receipt under runtime role';
    END IF;
    PERFORM set_config('lucid_demo.p04', 'PASS (sp_post_receipt thành công dưới quyền runtime; tồn=4)', true);

    -- P05: RLS backend_receipts_update chặn mở lại phiếu POSTED về DRAFT (42501)
    BEGIN
        UPDATE warehouse.stock_receipts SET status = 'DRAFT', posted_at = NULL WHERE receipt_id = v_receipt;
        RAISE EXCEPTION 'P05 FAILED: reopened POSTED receipt';
    EXCEPTION WHEN SQLSTATE '42501' THEN
        PERFORM set_config('lucid_demo.p05', 'PASS (42501: RLS chặn mở lại phiếu POSTED -> DRAFT)', true);
    END;

    -- P06: Checkout dưới quyền backend (lock carts, insert order_items, history trigger, deduct inventory)
    CALL sales.sp_upsert_cart_item(v_customer, v_sku1, 1);
    CALL sales.sp_checkout(v_customer, v_address, NULL, v_order1);
    SELECT order_item_id INTO STRICT v_item FROM sales.order_items WHERE order_id = v_order1;
    IF (SELECT stock_quantity FROM warehouse.inventory WHERE variant_id = v_sku1) IS DISTINCT FROM 3
       OR (SELECT COUNT(*) FROM sales.order_status_history WHERE order_id = v_order1) <> 1 THEN
        RAISE EXCEPTION 'P06 FAILED: checkout under runtime role';
    END IF;
    PERFORM set_config('lucid_demo.p06', 'PASS (sp_checkout chạy trọn vẹn qua RLS; tồn 4->3, history=1)', true);

    -- P07: Có GRANT UPDATE(cart_id) để SELECT FOR UPDATE, nhưng RLS WITH CHECK(false) chặn UPDATE thật (dùng = DEFAULT theo v2)
    BEGIN
        UPDATE sales.carts SET cart_id = DEFAULT WHERE user_id = v_customer;
        RAISE EXCEPTION 'P07 FAILED: cart header was writable';
    EXCEPTION WHEN SQLSTATE '42501' THEN
        PERFORM set_config('lucid_demo.p07', 'PASS (42501: RLS chặn UPDATE sales.carts SET cart_id = DEFAULT)', true);
    END;

    -- P08: Có GRANT UPDATE(order_item_id) để SELECT FOR SHARE, nhưng RLS WITH CHECK(false) chặn UPDATE thật (dùng = DEFAULT theo v2)
    BEGIN
        UPDATE sales.order_items SET order_item_id = DEFAULT WHERE order_item_id = v_item;
        RAISE EXCEPTION 'P08 FAILED: order item was writable';
    EXCEPTION WHEN SQLSTATE '42501' THEN
        PERFORM set_config('lucid_demo.p08', 'PASS (42501: RLS chặn UPDATE sales.order_items SET order_item_id = DEFAULT)', true);
    END;

    -- P09: Chuyển trạng thái COMPLETED & tạo/sửa review dưới quyền backend
    CALL sales.sp_change_order_status(v_staff, v_order1, 'CONFIRMED');
    CALL sales.sp_change_order_status(v_staff, v_order1, 'SHIPPING');
    CALL sales.sp_change_order_status(v_staff, v_order1, 'COMPLETED');
    IF NOT sales.fn_can_review(v_customer, v_item) THEN
        RAISE EXCEPTION 'P09 FAILED: fn_can_review returned false';
    END IF;
    INSERT INTO sales.reviews (order_item_id, rating, content) VALUES (v_item, 5, 'ACL review');
    UPDATE sales.reviews SET rating = 4 WHERE order_item_id = v_item;
    IF (SELECT rating FROM sales.reviews WHERE order_item_id = v_item) IS DISTINCT FROM 4 THEN
        RAISE EXCEPTION 'P09 FAILED: review update failed';
    END IF;
    PERFORM set_config('lucid_demo.p09', 'PASS (COMPLETED + INSERT/UPDATE review hợp lệ dưới quyền backend)', true);

    -- P10: RLS backend_order_items_insert chặn chèn thêm dòng vào đơn đã COMPLETED (42501)
    BEGIN
        INSERT INTO sales.order_items (order_id, variant_id, quantity, unit_price)
        VALUES (v_order1, v_sku2, 1, 240000);
        RAISE EXCEPTION 'P10 FAILED: inserted item into COMPLETED order';
    EXCEPTION WHEN SQLSTATE '42501' THEN
        PERFORM set_config('lucid_demo.p10', 'PASS (42501: RLS chặn INSERT dòng mới vào đơn đã COMPLETED)', true);
    END;

    -- P11: Luồng hủy đơn hoàn tồn & ghi lịch sử dưới quyền backend
    CALL sales.sp_upsert_cart_item(v_customer, v_sku1, 1);
    CALL sales.sp_checkout(v_customer, v_address, NULL, v_order2);
    CALL sales.sp_change_order_status(v_customer, v_order2, 'CANCELLED');
    IF (SELECT stock_quantity FROM warehouse.inventory WHERE variant_id = v_sku1) IS DISTINCT FROM 3
       OR (SELECT COUNT(*) FROM sales.order_status_history WHERE order_id = v_order2) <> 2 THEN
        RAISE EXCEPTION 'P11 FAILED: cancellation under runtime role';
    END IF;
    PERFORM set_config('lucid_demo.p11', 'PASS (Hủy đơn dưới quyền backend hoàn tồn về 3 & ghi đủ 2 history)', true);

    -- P12: Không có quyền DELETE trực tiếp trên sales.orders (42501)
    BEGIN
        EXECUTE format('DELETE FROM sales.orders WHERE order_id = %s', v_order1);
        RAISE EXCEPTION 'P12 FAILED: direct DELETE on sales.orders accepted';
    EXCEPTION WHEN SQLSTATE '42501' THEN
        PERFORM set_config('lucid_demo.p12', 'PASS (42501: ACL chặn DELETE trực tiếp trên sales.orders)', true);
    END;

    -- P13: RLS backend_receipts_delete USING(status='DRAFT') ngăn xóa phiếu POSTED (0 rows affected)
    DELETE FROM warehouse.stock_receipts WHERE receipt_id = v_receipt;
    GET DIAGNOSTICS v_deleted = ROW_COUNT;
    IF v_deleted <> 0 OR NOT EXISTS (SELECT 1 FROM warehouse.stock_receipts WHERE receipt_id = v_receipt) THEN
        RAISE EXCEPTION 'P13 FAILED: POSTED receipt was deleted';
    END IF;
    PERFORM set_config('lucid_demo.p13', 'PASS (RLS DELETE USING status=DRAFT bảo vệ phiếu POSTED: 0 dòng bị xóa)', true);

    -- P14: Column GRANT chặn đổi danh tính SKU sau khi tạo (42501)
    BEGIN
        EXECUTE format('UPDATE catalog.product_variants SET sku = %L WHERE variant_id = %s', 'HACKED-' || v_suffix, v_sku1);
        RAISE EXCEPTION 'P14 FAILED: SKU identity was mutable';
    EXCEPTION WHEN SQLSTATE '42501' THEN
        PERFORM set_config('lucid_demo.p14', 'PASS (42501: Column GRANT khóa bất biến cột sku trên product_variants)', true);
    END;
END;
$$;

-- In bảng tóm tắt 14/14 ca kiểm thử quyền & RLS dưới role lucid_lite_backend
SELECT tc_id, check_area, result_summary
FROM (VALUES
    ('P01', 'Role & No DDL/DELETE',      current_setting('lucid_demo.p01')),
    ('P02', 'SECURITY INVOKER Read',     current_setting('lucid_demo.p02')),
    ('P03', 'Inventory Trigger + RLS',   current_setting('lucid_demo.p03')),
    ('P04', 'Receipt Posting Runtime',   current_setting('lucid_demo.p04')),
    ('P05', 'RLS Block Reopen Receipt',  current_setting('lucid_demo.p05')),
    ('P06', 'Checkout Runtime Flow',     current_setting('lucid_demo.p06')),
    ('P07', 'RLS Block Carts UPDATE',    current_setting('lucid_demo.p07')),
    ('P08', 'RLS Block Items UPDATE',    current_setting('lucid_demo.p08')),
    ('P09', 'Complete & Review Runtime', current_setting('lucid_demo.p09')),
    ('P10', 'RLS Block Item on DONE',    current_setting('lucid_demo.p10')),
    ('P11', 'Cancel & Restock Runtime',  current_setting('lucid_demo.p11')),
    ('P12', 'ACL Block Orders DELETE',   current_setting('lucid_demo.p12')),
    ('P13', 'RLS Block POSTED DELETE',   current_setting('lucid_demo.p13')),
    ('P14', 'Column GRANT SKU Immut.',   current_setting('lucid_demo.p14'))
) AS r(tc_id, check_area, result_summary)
ORDER BY tc_id;

RESET ROLE;
ROLLBACK;
