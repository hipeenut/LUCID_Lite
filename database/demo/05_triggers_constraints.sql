-- ============================================================================
-- LUCID_Lite | DEMO 05: Kiểm chứng 4 Triggers & Ràng buộc Toàn vẹn (CHECK/FK/UNIQUE/IDENTITY)
-- ----------------------------------------------------------------------------
-- (a) Mục đích kinh doanh / kỹ thuật:
--     Kiểm chứng đầy đủ bằng thực thi trực tiếp (bắt lỗi qua SQLSTATE):
--     - Trigger 1: trg_init_inventory         (tự khởi tạo inventory = 0 khi tạo SKU mới)
--     - Trigger 2: trg_order_status_history   (bắt đầu PENDING, tự ghi audit, không ghi trùng no-op)
--     - Trigger 3: trg_validate_review        (chỉ review đơn COMPLETED, khóa bất biến order_item_id)
--     - Trigger 4: trg_protect_receipt_items  (sửa được khi DRAFT, bất biến tuyệt đối sau POSTED)
--     - Ràng buộc CHECK (email chuẩn hóa, hex màu, giá > 0, hạn voucher, khớp voucher-discount)
--     - Ràng buộc UNIQUE (tên danh mục, tổ hợp product+color+size, 1 review/order_item)
--     - Ràng buộc FOREIGN KEY (NO ACTION ngăn xóa danh mục đang có sản phẩm)
--     - Cột GENERATED ALWAYS AS IDENTITY (chỉ chấp nhận DEFAULT khi UPDATE — bài học v2 -> 428C9)
-- (b) Chế độ chạy: TRANSACTION ROLLBACK (an toàn tuyệt đối, không để lại dữ liệu rác).
-- (c) Điều kiện tiên quyết: Chạy trọn vẹn từ BEGIN đến ROLLBACK trên pgAdmin (F5) hoặc psql.
--     Chạy được với role lucid_lite_backend hoặc postgres.
-- (d) Kết quả mong đợi:
--     Bảng tổng kết 18/18 ca kiểm thử hiển thị PASS kèm mã SQLSTATE tương ứng, rồi ROLLBACK.
-- ============================================================================

BEGIN;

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
    v_size3     BIGINT;
    v_product   BIGINT;
    v_sku1      BIGINT;
    v_sku2      BIGINT;
    v_supplier  BIGINT;
    v_receipt   BIGINT;
    v_order     BIGINT := NULL;
    v_item      BIGINT;
BEGIN
    -- Chuẩn bị fixture nền cô lập hoàn toàn
    INSERT INTO accounts.users (email, password_hash, full_name, role)
    VALUES ('demo-tg-c-' || v_suffix || '@example.invalid', 'ROLLBACK_DEMO_ONLY', 'TG Customer', 'CUSTOMER')
    RETURNING user_id INTO v_customer;

    INSERT INTO accounts.users (email, password_hash, full_name, role)
    VALUES ('demo-tg-s-' || v_suffix || '@example.invalid', 'ROLLBACK_DEMO_ONLY', 'TG Staff', 'STAFF')
    RETURNING user_id INTO v_staff;

    INSERT INTO accounts.addresses (user_id, recipient_name, recipient_phone, address_text)
    VALUES (v_customer, 'TG Receiver', '0900000000', 'So 2 Demo Street, Ha Noi')
    RETURNING address_id INTO v_address;

    INSERT INTO catalog.categories (name) VALUES ('TG Cat ' || v_suffix) RETURNING category_id INTO v_cat;
    INSERT INTO catalog.brands (name)     VALUES ('TG Brand ' || v_suffix) RETURNING brand_id INTO v_brand;
    INSERT INTO catalog.colors (name, hex_code) VALUES ('TG Cream ' || v_suffix, '#F6F4EF') RETURNING color_id INTO v_color;
    INSERT INTO catalog.sizes (size_code) VALUES ('TGS-' || v_suffix) RETURNING size_id INTO v_size1;
    INSERT INTO catalog.sizes (size_code) VALUES ('TGM-' || v_suffix) RETURNING size_id INTO v_size2;
    INSERT INTO catalog.sizes (size_code) VALUES ('TGL-' || v_suffix) RETURNING size_id INTO v_size3;

    INSERT INTO catalog.products (category_id, brand_id, name, slug, gender)
    VALUES (v_cat, v_brand, 'TG Silk Shirt ' || v_suffix, 'tg-demo-' || v_suffix, 'WOMEN')
    RETURNING product_id INTO v_product;

    -- ------------------------------------------------------------------------
    -- T01: trg_init_inventory — tạo SKU tự động khởi tạo inventory = 0
    -- ------------------------------------------------------------------------
    INSERT INTO catalog.product_variants (product_id, color_id, size_id, sku, selling_price)
    VALUES (v_product, v_color, v_size1, 'TG-1-' || upper(v_suffix), 250000) RETURNING variant_id INTO v_sku1;
    INSERT INTO catalog.product_variants (product_id, color_id, size_id, sku, selling_price)
    VALUES (v_product, v_color, v_size2, 'TG-2-' || upper(v_suffix), 270000) RETURNING variant_id INTO v_sku2;

    IF (SELECT COUNT(*) FROM warehouse.inventory WHERE variant_id IN (v_sku1, v_sku2) AND stock_quantity = 0) <> 2 THEN
        RAISE EXCEPTION 'T01 FAILED: trg_init_inventory did not create 0-stock rows';
    END IF;
    PERFORM set_config('lucid_demo.t01', 'PASS (2/2 SKU mới tự có inventory = 0)', true);

    -- ------------------------------------------------------------------------
    -- T02..T05: trg_protect_receipt_items — cho sửa khi DRAFT, bất biến sau POSTED
    -- ------------------------------------------------------------------------
    INSERT INTO warehouse.suppliers (name) VALUES ('TG Supplier ' || v_suffix) RETURNING supplier_id INTO v_supplier;
    INSERT INTO warehouse.stock_receipts (supplier_id, created_by, note)
    VALUES (v_supplier, v_staff, 'TG Draft Receipt') RETURNING receipt_id INTO v_receipt;

    INSERT INTO warehouse.stock_receipt_items (receipt_id, variant_id, quantity, unit_cost)
    VALUES (v_receipt, v_sku1, 5, 130000), (v_receipt, v_sku2, 2, 140000);
    UPDATE warehouse.stock_receipt_items SET quantity = 8 WHERE receipt_id = v_receipt AND variant_id = v_sku1;
    DELETE FROM warehouse.stock_receipt_items WHERE receipt_id = v_receipt AND variant_id = v_sku2;

    IF (SELECT quantity FROM warehouse.stock_receipt_items WHERE receipt_id = v_receipt AND variant_id = v_sku1) <> 8 THEN
        RAISE EXCEPTION 'T02 FAILED: DRAFT receipt item mutation failed';
    END IF;
    PERFORM set_config('lucid_demo.t02', 'PASS (Phiếu DRAFT cho INSERT/UPDATE/DELETE dòng)', true);

    CALL warehouse.sp_post_receipt(v_staff, v_receipt);

    BEGIN
        INSERT INTO warehouse.stock_receipt_items (receipt_id, variant_id, quantity, unit_cost)
        VALUES (v_receipt, v_sku2, 1, 140000);
        RAISE EXCEPTION 'T03 FAILED: inserted line into POSTED receipt';
    EXCEPTION WHEN SQLSTATE '55000' THEN
        PERFORM set_config('lucid_demo.t03', 'PASS (55000: chặn INSERT vào phiếu POSTED)', true);
    END;

    BEGIN
        UPDATE warehouse.stock_receipt_items SET quantity = 99 WHERE receipt_id = v_receipt AND variant_id = v_sku1;
        RAISE EXCEPTION 'T04 FAILED: updated line in POSTED receipt';
    EXCEPTION WHEN SQLSTATE '55000' THEN
        PERFORM set_config('lucid_demo.t04', 'PASS (55000: chặn UPDATE dòng phiếu POSTED)', true);
    END;

    BEGIN
        DELETE FROM warehouse.stock_receipt_items WHERE receipt_id = v_receipt AND variant_id = v_sku1;
        RAISE EXCEPTION 'T05 FAILED: deleted line in POSTED receipt';
    EXCEPTION WHEN SQLSTATE '55000' THEN
        PERFORM set_config('lucid_demo.t05', 'PASS (55000: chặn DELETE dòng phiếu POSTED)', true);
    END;

    -- ------------------------------------------------------------------------
    -- T06, T07, T09: trg_order_status_history
    -- ------------------------------------------------------------------------
    BEGIN
        INSERT INTO sales.orders (user_id, recipient_name, recipient_phone, shipping_address, status)
        VALUES (v_customer, 'TG Receiver', '0900000000', 'So 2 Demo Street', 'CONFIRMED');
        RAISE EXCEPTION 'T06 FAILED: order started in non-PENDING status';
    EXCEPTION WHEN SQLSTATE '55000' THEN
        PERFORM set_config('lucid_demo.t06', 'PASS (55000: đơn mới bắt buộc khởi tạo ở PENDING)', true);
    END;

    CALL sales.sp_upsert_cart_item(v_customer, v_sku1, 1);
    CALL sales.sp_checkout(v_customer, v_address, NULL, v_order);
    SELECT order_item_id INTO STRICT v_item FROM sales.order_items WHERE order_id = v_order;

    IF (SELECT COUNT(*) FROM sales.order_status_history
        WHERE order_id = v_order AND old_status IS NULL AND new_status = 'PENDING') <> 1 THEN
        RAISE EXCEPTION 'T07 FAILED: initial PENDING history missing';
    END IF;
    PERFORM set_config('lucid_demo.t07', 'PASS (Checkout tự sinh đúng 1 dòng NULL -> PENDING)', true);

    -- ------------------------------------------------------------------------
    -- T08, T10, T11: trg_validate_review
    -- ------------------------------------------------------------------------
    BEGIN
        INSERT INTO sales.reviews (order_item_id, rating, content) VALUES (v_item, 5, 'Early review');
        RAISE EXCEPTION 'T08 FAILED: review inserted before COMPLETED';
    EXCEPTION WHEN SQLSTATE '55000' THEN
        PERFORM set_config('lucid_demo.t08', 'PASS (55000: chặn review khi đơn chưa COMPLETED)', true);
    END;

    CALL sales.sp_change_order_status(v_staff, v_order, 'CONFIRMED');
    CALL sales.sp_change_order_status(v_staff, v_order, 'SHIPPING');
    CALL sales.sp_change_order_status(v_staff, v_order, 'COMPLETED');
    -- Thử UPDATE status giữ nguyên giá trị cũ -> trigger KHÔNG được ghi dòng lịch sử thừa
    UPDATE sales.orders SET status = status WHERE order_id = v_order;

    IF (SELECT array_agg(new_status::text ORDER BY history_id)
        FROM sales.order_status_history WHERE order_id = v_order)
       IS DISTINCT FROM ARRAY['PENDING','CONFIRMED','SHIPPING','COMPLETED']::text[] THEN
        RAISE EXCEPTION 'T09 FAILED: unexpected history sequence or duplicate no-op log';
    END IF;
    PERFORM set_config('lucid_demo.t09', 'PASS (Đủ 4 mốc PENDING->CONFIRMED->SHIPPING->COMPLETED; bỏ qua no-op)', true);

    INSERT INTO sales.reviews (order_item_id, rating, content) VALUES (v_item, 5, 'Chất vải tốt');
    UPDATE sales.reviews SET rating = 4, content = 'Cập nhật nội dung đánh giá' WHERE order_item_id = v_item;
    BEGIN
        INSERT INTO sales.reviews (order_item_id, rating) VALUES (v_item, 3);
        RAISE EXCEPTION 'T10 FAILED: duplicate review accepted';
    EXCEPTION WHEN unique_violation THEN
        PERFORM set_config('lucid_demo.t10', 'PASS (Tạo/sửa review OK; chặn review trùng bằng PK 23505)', true);
    END;

    BEGIN
        EXECUTE format('UPDATE sales.reviews SET order_item_id = -1 WHERE order_item_id = %s', v_item);
        RAISE EXCEPTION 'T11 FAILED: review order_item_id was changed';
    EXCEPTION
        WHEN SQLSTATE '55000' THEN
            PERFORM set_config('lucid_demo.t11', 'PASS (55000: trigger chặn đổi order_item_id)', true);
        WHEN SQLSTATE '42501' THEN
            PERFORM set_config('lucid_demo.t11', 'PASS (42501: column GRANT chặn đổi order_item_id ở lớp ACL trước trigger)', true);
    END;

    -- ------------------------------------------------------------------------
    -- T12..T18: Ràng buộc CHECK, UNIQUE, FOREIGN KEY, GENERATED ALWAYS AS IDENTITY
    -- ------------------------------------------------------------------------
    BEGIN
        INSERT INTO accounts.users (email, password_hash, full_name)
        VALUES ('  BAD-UPPER-' || v_suffix || '@Example.Invalid  ', 'ROLLBACK_DEMO_ONLY', 'Bad Email');
        RAISE EXCEPTION 'T12 FAILED: unnormalized email accepted';
    EXCEPTION WHEN check_violation THEN
        PERFORM set_config('lucid_demo.t12', 'PASS (23514: ck_users_email_normalized chặn email chưa lower/trim)', true);
    END;

    BEGIN
        INSERT INTO catalog.colors (name, hex_code) VALUES ('Bad Hex ' || v_suffix, 'ZZZZZZ');
        RAISE EXCEPTION 'T13 FAILED: invalid hex accepted';
    EXCEPTION WHEN check_violation THEN
        PERFORM set_config('lucid_demo.t13', 'PASS (23514: CHECK regex #RRGGBB chặn mã màu sai)', true);
    END;

    BEGIN
        INSERT INTO catalog.product_variants (product_id, color_id, size_id, sku, selling_price)
        VALUES (v_product, v_color, v_size3, 'BAD-PRICE-' || upper(v_suffix), 0);
        RAISE EXCEPTION 'T14 FAILED: non-positive price accepted';
    EXCEPTION WHEN check_violation THEN
        PERFORM set_config('lucid_demo.t14', 'PASS (23514: CHECK selling_price > 0 chặn giá <= 0)', true);
    END;

    BEGIN
        INSERT INTO marketing.vouchers (code, discount_amount, min_order_amount, starts_at, ends_at)
        VALUES ('BADV-' || upper(v_suffix), 10000, 0, clock_timestamp(), clock_timestamp() - INTERVAL '1 minute');
        RAISE EXCEPTION 'T15a FAILED: invalid voucher date window accepted';
    EXCEPTION WHEN check_violation THEN NULL;
    END;
    BEGIN
        INSERT INTO sales.orders (user_id, voucher_id, recipient_name, recipient_phone, shipping_address, discount_amount)
        VALUES (v_customer, NULL, 'TG Receiver', '0900000000', 'So 2 Demo Street', 10000);
        RAISE EXCEPTION 'T15b FAILED: discount without voucher accepted';
    EXCEPTION WHEN check_violation THEN
        PERFORM set_config('lucid_demo.t15', 'PASS (23514: chặn ends_at<=starts_at & discount>0 khi voucher NULL)', true);
    END;

    BEGIN
        INSERT INTO catalog.categories (name) VALUES ('TG Cat ' || v_suffix);
        RAISE EXCEPTION 'T16a FAILED: duplicate category accepted';
    EXCEPTION WHEN unique_violation THEN NULL;
    END;
    BEGIN
        INSERT INTO catalog.product_variants (product_id, color_id, size_id, sku, selling_price)
        VALUES (v_product, v_color, v_size1, 'DUP-COMBO-' || upper(v_suffix), 250000);
        RAISE EXCEPTION 'T16b FAILED: duplicate product+color+size accepted';
    EXCEPTION WHEN unique_violation THEN
        PERFORM set_config('lucid_demo.t16', 'PASS (23505: chặn trùng tên danh mục & trùng tổ hợp product/color/size)', true);
    END;

    BEGIN
        DELETE FROM catalog.categories WHERE category_id = v_cat;
        RAISE EXCEPTION 'T17 FAILED: deleted category still referenced by product';
    EXCEPTION WHEN foreign_key_violation THEN
        PERFORM set_config('lucid_demo.t17', 'PASS (23503: FK NO ACTION ngăn xóa danh mục đang có sản phẩm)', true);
    END;

    -- T18: Chứng minh đặc tính GENERATED ALWAYS AS IDENTITY (v2 lesson):
    --      Gán giá trị tường minh khác DEFAULT khi UPDATE bị PostgreSQL chặn bằng 428C9
    BEGIN
        EXECUTE format('UPDATE sales.carts SET cart_id = 999999999 WHERE user_id = %s', v_customer);
        RAISE EXCEPTION 'T18 FAILED: explicit value accepted on GENERATED ALWAYS identity column';
    EXCEPTION WHEN SQLSTATE '428C9' THEN
        PERFORM set_config('lucid_demo.t18', 'PASS (428C9: GENERATED ALWAYS chỉ chấp nhận UPDATE ... = DEFAULT)', true);
    END;
END;
$$;

-- In bảng tóm tắt 18/18 ca kiểm thử PASS trước khi ROLLBACK
SELECT tc_id, target_object, result_summary
FROM (VALUES
    ('T01', 'trg_init_inventory',         current_setting('lucid_demo.t01')),
    ('T02', 'trg_protect_receipt_items',  current_setting('lucid_demo.t02')),
    ('T03', 'trg_protect_receipt_items',  current_setting('lucid_demo.t03')),
    ('T04', 'trg_protect_receipt_items',  current_setting('lucid_demo.t04')),
    ('T05', 'trg_protect_receipt_items',  current_setting('lucid_demo.t05')),
    ('T06', 'trg_order_status_history',   current_setting('lucid_demo.t06')),
    ('T07', 'trg_order_status_history',   current_setting('lucid_demo.t07')),
    ('T08', 'trg_validate_review',        current_setting('lucid_demo.t08')),
    ('T09', 'trg_order_status_history',   current_setting('lucid_demo.t09')),
    ('T10', 'trg_validate_review + PK',   current_setting('lucid_demo.t10')),
    ('T11', 'trg_validate_review / ACL',  current_setting('lucid_demo.t11')),
    ('T12', 'CHECK users.email',          current_setting('lucid_demo.t12')),
    ('T13', 'CHECK colors.hex_code',      current_setting('lucid_demo.t13')),
    ('T14', 'CHECK selling_price > 0',    current_setting('lucid_demo.t14')),
    ('T15', 'CHECK voucher & order',      current_setting('lucid_demo.t15')),
    ('T16', 'UNIQUE category & variant',  current_setting('lucid_demo.t16')),
    ('T17', 'FK NO ACTION',               current_setting('lucid_demo.t17')),
    ('T18', 'GENERATED ALWAYS IDENTITY',  current_setting('lucid_demo.t18'))
) AS summary(tc_id, target_object, result_summary)
ORDER BY tc_id;

-- BẮT BUỘC HOÀN TÁC: Không lưu dữ liệu kiểm thử
ROLLBACK;
