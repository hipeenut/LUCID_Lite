-- ============================================================================
-- LUCID_Lite | DEMO 04: Giao dịch ACID & Toàn bộ 4 Stored Procedures
-- ----------------------------------------------------------------------------
-- (a) Mục đích kinh doanh / kỹ thuật:
--     Minh họa luồng giao dịch hoàn chỉnh và tính nguyên tử (ACID) qua cả 4 procedure:
--     1. warehouse.sp_post_receipt        : Chốt phiếu nhập DRAFT -> POSTED, tăng tồn đúng 1 lần.
--     2. sales.sp_upsert_cart_item        : Thêm/cập nhật số lượng (qty > 0) và xóa dòng giỏ (qty = 0).
--     3. sales.sp_checkout                : Kiểm tra/khóa tồn theo thứ tự variant_id (chống deadlock),
--                                           áp dụng voucher, snapshot giá/địa chỉ, trừ tồn, xóa giỏ,
--                                           trả về INOUT p_order_id thực tế.
--     4. sales.sp_change_order_status     : Chuyển trạng thái hợp lệ PENDING -> CONFIRMED -> SHIPPING
--                                           -> COMPLETED, và luồng hủy + hoàn tồn đúng 1 lần.
--     Đồng thời chứng minh 8 ca lỗi nghiệp vụ bị chặn đúng mã SQLSTATE (42501 / 22023 / 55000).
-- (b) Chế độ chạy: TRANSACTION ROLLBACK (an toàn tuyệt đối trên live/test DB; kết thúc bằng ROLLBACK;
--     không lưu bất kỳ dữ liệu fixture nào; chỉ identity sequence có thể tăng theo chuẩn PostgreSQL).
-- (c) Điều kiện tiên quyết: Chạy trọn vẹn từ BEGIN đến ROLLBACK trên pgAdmin (F5) hoặc psql.
--     Chạy được với role lucid_lite_backend hoặc postgres.
-- (d) Kết quả mong đợi:
--     In lần lượt các bảng snapshot TRƯỚC/SAU từng bước nghiệp vụ, bảng 8/8 ca âm tính PASS,
--     và tự động hoàn tác (ROLLBACK) toàn bộ dữ liệu thử nghiệm ở cuối script.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- BƯỚC 1: Tạo dữ liệu fixture cô lập hoàn toàn (KHÔNG hard-code ID, KHÔNG ảnh hưởng dữ liệu thật)
-- ----------------------------------------------------------------------------
DO $$
DECLARE
    v_suffix    TEXT := substr(md5(clock_timestamp()::text || pg_backend_pid()::text), 1, 10);
    v_customer  BIGINT;
    v_other     BIGINT;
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
    v_vcode     TEXT := 'DEMOTX-' || upper(v_suffix);
BEGIN
    INSERT INTO accounts.users (email, password_hash, full_name, role)
    VALUES ('demo-tx-c-' || v_suffix || '@example.invalid', 'ROLLBACK_DEMO_ONLY', 'Demo Tx Customer', 'CUSTOMER')
    RETURNING user_id INTO v_customer;

    INSERT INTO accounts.users (email, password_hash, full_name, role)
    VALUES ('demo-tx-o-' || v_suffix || '@example.invalid', 'ROLLBACK_DEMO_ONLY', 'Demo Tx Other', 'CUSTOMER')
    RETURNING user_id INTO v_other;

    INSERT INTO accounts.users (email, password_hash, full_name, role)
    VALUES ('demo-tx-s-' || v_suffix || '@example.invalid', 'ROLLBACK_DEMO_ONLY', 'Demo Tx Staff', 'STAFF')
    RETURNING user_id INTO v_staff;

    INSERT INTO accounts.addresses (user_id, recipient_name, recipient_phone, address_text)
    VALUES (v_customer, 'Demo Recipient', '0900000000', 'So 1 Demo Street, Ha Noi')
    RETURNING address_id INTO v_address;

    INSERT INTO catalog.categories (name) VALUES ('Demo Cat ' || v_suffix) RETURNING category_id INTO v_cat;
    INSERT INTO catalog.brands (name)     VALUES ('Demo Brand ' || v_suffix) RETURNING brand_id INTO v_brand;
    INSERT INTO catalog.colors (name, hex_code) VALUES ('Demo Obsidian ' || v_suffix, '#111111') RETURNING color_id INTO v_color;
    INSERT INTO catalog.sizes (size_code) VALUES ('DM-S-' || v_suffix) RETURNING size_id INTO v_size1;
    INSERT INTO catalog.sizes (size_code) VALUES ('DM-M-' || v_suffix) RETURNING size_id INTO v_size2;

    INSERT INTO catalog.products (category_id, brand_id, name, slug, gender)
    VALUES (v_cat, v_brand, 'Demo Linen Jacket ' || v_suffix, 'demo-tx-' || v_suffix, 'UNISEX')
    RETURNING product_id INTO v_product;

    -- Trigger trg_init_inventory tự động tạo dòng inventory = 0 cho mỗi SKU mới
    INSERT INTO catalog.product_variants (product_id, color_id, size_id, sku, selling_price)
    VALUES (v_product, v_color, v_size1, 'DEMO-TX-1-' || upper(v_suffix), 200000)
    RETURNING variant_id INTO v_sku1;

    INSERT INTO catalog.product_variants (product_id, color_id, size_id, sku, selling_price)
    VALUES (v_product, v_color, v_size2, 'DEMO-TX-2-' || upper(v_suffix), 150000)
    RETURNING variant_id INTO v_sku2;

    INSERT INTO warehouse.suppliers (name)
    VALUES ('Demo Textile Supplier ' || v_suffix)
    RETURNING supplier_id INTO v_supplier;

    -- Lưu ý: chỉ chèn (supplier_id, created_by, note) đúng theo column GRANT của lucid_lite_backend
    INSERT INTO warehouse.stock_receipts (supplier_id, created_by, note)
    VALUES (v_supplier, v_staff, 'Demo draft receipt before posting')
    RETURNING receipt_id INTO v_receipt;

    INSERT INTO warehouse.stock_receipt_items (receipt_id, variant_id, quantity, unit_cost)
    VALUES (v_receipt, v_sku1, 10, 120000),
           (v_receipt, v_sku2,  5,  90000);

    INSERT INTO marketing.vouchers (code, discount_amount, min_order_amount, starts_at, ends_at)
    VALUES (v_vcode, 30000, 300000, clock_timestamp() - INTERVAL '1 hour', clock_timestamp() + INTERVAL '1 hour');

    -- Lưu ID cục bộ trong transaction hiện tại để các câu SELECT bên dưới đối chiếu trực quan
    PERFORM set_config('lucid_demo.customer_id', v_customer::text, true);
    PERFORM set_config('lucid_demo.other_id',    v_other::text, true);
    PERFORM set_config('lucid_demo.staff_id',    v_staff::text, true);
    PERFORM set_config('lucid_demo.address_id',  v_address::text, true);
    PERFORM set_config('lucid_demo.sku1_id',     v_sku1::text, true);
    PERFORM set_config('lucid_demo.sku2_id',     v_sku2::text, true);
    PERFORM set_config('lucid_demo.receipt_id',  v_receipt::text, true);
    PERFORM set_config('lucid_demo.voucher_code', v_vcode, true);
END;
$$;

-- SNAPSHOT 1 (TRƯỚC sp_post_receipt): Phiếu đang DRAFT, tồn kho 2 SKU mới đều = 0 (do trg_init_inventory)
SELECT '1_BEFORE_POST_RECEIPT' AS snapshot_stage,
       sr.receipt_id,
       sr.status AS receipt_status,
       sr.posted_at,
       v.variant_id,
       v.sku,
       ri.quantity AS receipt_qty,
       i.stock_quantity AS current_stock
FROM warehouse.stock_receipts sr
JOIN warehouse.stock_receipt_items ri ON ri.receipt_id = sr.receipt_id
JOIN catalog.product_variants v       ON v.variant_id = ri.variant_id
JOIN warehouse.inventory i            ON i.variant_id = ri.variant_id
WHERE sr.receipt_id = current_setting('lucid_demo.receipt_id')::bigint
ORDER BY v.variant_id;

-- ----------------------------------------------------------------------------
-- BƯỚC 2: Gọi warehouse.sp_post_receipt (DRAFT -> POSTED, tăng tồn đúng 1 lần)
-- ----------------------------------------------------------------------------
DO $$
BEGIN
    CALL warehouse.sp_post_receipt(
        current_setting('lucid_demo.staff_id')::bigint,
        current_setting('lucid_demo.receipt_id')::bigint
    );
END;
$$;

-- SNAPSHOT 2 (SAU sp_post_receipt): Phiếu đã POSTED, tồn tăng thành 10 và 5
SELECT '2_AFTER_POST_RECEIPT' AS snapshot_stage,
       sr.receipt_id,
       sr.status AS receipt_status,
       sr.posted_at IS NOT NULL AS has_posted_at,
       v.variant_id,
       v.sku,
       i.stock_quantity AS stock_after_post
FROM warehouse.stock_receipts sr
JOIN warehouse.stock_receipt_items ri ON ri.receipt_id = sr.receipt_id
JOIN catalog.product_variants v       ON v.variant_id = ri.variant_id
JOIN warehouse.inventory i            ON i.variant_id = ri.variant_id
WHERE sr.receipt_id = current_setting('lucid_demo.receipt_id')::bigint
ORDER BY v.variant_id;

-- ----------------------------------------------------------------------------
-- BƯỚC 3: Gọi sales.sp_upsert_cart_item (qty > 0 thêm/đặt lại, qty = 0 xóa dòng)
-- ----------------------------------------------------------------------------
DO $$
DECLARE
    v_customer BIGINT := current_setting('lucid_demo.customer_id')::bigint;
    v_sku1     BIGINT := current_setting('lucid_demo.sku1_id')::bigint;
    v_sku2     BIGINT := current_setting('lucid_demo.sku2_id')::bigint;
BEGIN
    -- Thêm SKU1 = 3, sau đó đặt lại SKU1 = 2 (set tuyệt đối, không cộng dồn)
    CALL sales.sp_upsert_cart_item(v_customer, v_sku1, 3);
    CALL sales.sp_upsert_cart_item(v_customer, v_sku1, 2);

    -- Thêm SKU2 = 2, sau đó gọi qty = 0 để xóa sạch khỏi giỏ, rồi kiểm tra và thêm lại = 1
    CALL sales.sp_upsert_cart_item(v_customer, v_sku2, 2);
    CALL sales.sp_upsert_cart_item(v_customer, v_sku2, 0);
    IF EXISTS (
        SELECT 1 FROM sales.cart_items ci
        JOIN sales.carts c ON c.cart_id = ci.cart_id
        WHERE c.user_id = v_customer AND ci.variant_id = v_sku2
    ) THEN
        RAISE EXCEPTION 'sp_upsert_cart_item(qty=0) failed to remove line';
    END IF;
    CALL sales.sp_upsert_cart_item(v_customer, v_sku2, 1);
END;
$$;

-- SNAPSHOT 3 (SAU sp_upsert_cart_item): Giỏ có SKU1=2, SKU2=1; tồn kho CHƯA bị trừ (10 & 5)
SELECT '3_AFTER_UPSERT_CART' AS snapshot_stage,
       v.variant_id,
       v.sku,
       ci.quantity AS cart_qty,
       v.selling_price AS unit_price_vnd,
       i.stock_quantity AS stock_unchanged
FROM sales.carts c
JOIN sales.cart_items ci        ON ci.cart_id = c.cart_id
JOIN catalog.product_variants v ON v.variant_id = ci.variant_id
JOIN warehouse.inventory i      ON i.variant_id = ci.variant_id
WHERE c.user_id = current_setting('lucid_demo.customer_id')::bigint
ORDER BY v.variant_id;

-- ----------------------------------------------------------------------------
-- BƯỚC 4: Gọi sales.sp_checkout (INOUT p_order_id trả về mã đơn thực tế)
-- ----------------------------------------------------------------------------
DO $$
DECLARE
    v_order1 BIGINT := NULL;
BEGIN
    CALL sales.sp_checkout(
        current_setting('lucid_demo.customer_id')::bigint,
        current_setting('lucid_demo.address_id')::bigint,
        current_setting('lucid_demo.voucher_code'),
        v_order1
    );
    IF v_order1 IS NULL THEN
        RAISE EXCEPTION 'sp_checkout did not return order_id';
    END IF;
    PERFORM set_config('lucid_demo.order1_id', v_order1::text, true);
END;
$$;

-- SNAPSHOT 4a (SAU sp_checkout): Tổng tiền đơn hàng #1 (550,000 - 30,000 + 30,000 ship = 550,000)
SELECT '4A_ORDER1_AFTER_CHECKOUT' AS snapshot_stage,
       t.order_id,
       t.status,
       t.line_count,
       t.total_quantity,
       t.subtotal AS subtotal_vnd,
       t.discount_amount AS discount_vnd,
       t.shipping_fee AS shipping_fee_vnd,
       t.total_amount AS total_cod_vnd,
       (SELECT COUNT(*) FROM sales.cart_items ci JOIN sales.carts c USING (cart_id)
        WHERE c.user_id = current_setting('lucid_demo.customer_id')::bigint) AS remaining_cart_lines
FROM reporting.vw_order_totals t
WHERE t.order_id = current_setting('lucid_demo.order1_id')::bigint;

-- SNAPSHOT 4b (SAU sp_checkout): Tồn kho đã trừ ngay (SKU1: 10->8, SKU2: 5->4)
SELECT '4B_INVENTORY_AFTER_CHECKOUT' AS snapshot_stage,
       v.variant_id,
       v.sku,
       i.stock_quantity AS stock_after_checkout
FROM catalog.product_variants v
JOIN warehouse.inventory i ON i.variant_id = v.variant_id
WHERE v.variant_id IN (
    current_setting('lucid_demo.sku1_id')::bigint,
    current_setting('lucid_demo.sku2_id')::bigint
)
ORDER BY v.variant_id;

-- ----------------------------------------------------------------------------
-- BƯỚC 5: Gọi sales.sp_change_order_status (luồng hoàn thành + luồng hủy hoàn tồn 1 lần)
-- ----------------------------------------------------------------------------
DO $$
DECLARE
    v_customer BIGINT := current_setting('lucid_demo.customer_id')::bigint;
    v_staff    BIGINT := current_setting('lucid_demo.staff_id')::bigint;
    v_address  BIGINT := current_setting('lucid_demo.address_id')::bigint;
    v_sku1     BIGINT := current_setting('lucid_demo.sku1_id')::bigint;
    v_order1   BIGINT := current_setting('lucid_demo.order1_id')::bigint;
    v_order2   BIGINT := NULL;
BEGIN
    -- Luồng 1: Hoàn thành đơn #1 (PENDING -> CONFIRMED -> SHIPPING -> COMPLETED)
    CALL sales.sp_change_order_status(v_staff, v_order1, 'CONFIRMED');
    CALL sales.sp_change_order_status(v_staff, v_order1, 'SHIPPING');
    CALL sales.sp_change_order_status(v_staff, v_order1, 'COMPLETED');

    -- Luồng 2: Tạo đơn #2 (mua 2 SKU1 -> tồn 8->6), xác nhận, sau đó khách tự hủy -> hoàn tồn về 8
    CALL sales.sp_upsert_cart_item(v_customer, v_sku1, 2);
    CALL sales.sp_checkout(v_customer, v_address, NULL, v_order2);
    IF (SELECT stock_quantity FROM warehouse.inventory WHERE variant_id = v_sku1) IS DISTINCT FROM 6 THEN
        RAISE EXCEPTION 'Expected SKU1 stock = 6 after order2 checkout';
    END IF;
    CALL sales.sp_change_order_status(v_staff, v_order2, 'CONFIRMED');
    CALL sales.sp_change_order_status(v_customer, v_order2, 'CANCELLED');
    IF (SELECT stock_quantity FROM warehouse.inventory WHERE variant_id = v_sku1) IS DISTINCT FROM 8 THEN
        RAISE EXCEPTION 'Expected SKU1 stock = 8 after order2 cancellation';
    END IF;

    PERFORM set_config('lucid_demo.order2_id', v_order2::text, true);
END;
$$;

-- SNAPSHOT 5 (SAU sp_change_order_status): Lịch sử chuyển trạng thái đầy đủ của cả 2 đơn
SELECT '5_ORDER_TIMELINES' AS snapshot_stage,
       CASE
           WHEN h.order_id = current_setting('lucid_demo.order1_id')::bigint THEN 'ORDER_1_COMPLETED'
           ELSE 'ORDER_2_CANCELLED'
       END AS demo_order_label,
       h.order_id,
       h.old_status,
       h.new_status,
       o.status AS final_order_status,
       o.completed_at IS NOT NULL AS has_completed_at
FROM sales.order_status_history h
JOIN sales.orders o ON o.order_id = h.order_id
WHERE h.order_id IN (
    current_setting('lucid_demo.order1_id')::bigint,
    current_setting('lucid_demo.order2_id')::bigint
)
ORDER BY h.order_id, h.history_id;

-- ----------------------------------------------------------------------------
-- BƯỚC 6: Kiểm thử 8 ca lỗi nghiệp vụ bắt buộc (EXCEPTION WHEN SQLSTATE ...)
-- ----------------------------------------------------------------------------
DO $$
DECLARE
    v_customer BIGINT := current_setting('lucid_demo.customer_id')::bigint;
    v_other    BIGINT := current_setting('lucid_demo.other_id')::bigint;
    v_staff    BIGINT := current_setting('lucid_demo.staff_id')::bigint;
    v_address  BIGINT := current_setting('lucid_demo.address_id')::bigint;
    v_sku1     BIGINT := current_setting('lucid_demo.sku1_id')::bigint;
    v_receipt  BIGINT := current_setting('lucid_demo.receipt_id')::bigint;
    v_order2   BIGINT := current_setting('lucid_demo.order2_id')::bigint;
    v_order3   BIGINT := NULL;
BEGIN
    -- N1: Customer không được chốt phiếu nhập (42501)
    BEGIN
        CALL warehouse.sp_post_receipt(v_customer, v_receipt);
        RAISE EXCEPTION 'N1 FAILED: customer posted receipt';
    EXCEPTION WHEN SQLSTATE '42501' THEN
        PERFORM set_config('lucid_demo.n1', 'PASS (42501: Active staff or admin required)', true);
    END;

    -- N2: Không cho post phiếu nhập lần 2 (55000), tồn kho giữ nguyên = 8
    BEGIN
        CALL warehouse.sp_post_receipt(v_staff, v_receipt);
        RAISE EXCEPTION 'N2 FAILED: duplicate post accepted';
    EXCEPTION WHEN SQLSTATE '55000' THEN
        IF (SELECT stock_quantity FROM warehouse.inventory WHERE variant_id = v_sku1) <> 8 THEN
            RAISE EXCEPTION 'N2 FAILED: stock changed after rejected repost';
        END IF;
        PERFORM set_config('lucid_demo.n2', 'PASS (55000: Receipt already posted; stock=8 unchanged)', true);
    END;

    -- N3: Không cho thêm vào giỏ vượt tồn kho hiện tại (55000)
    BEGIN
        CALL sales.sp_upsert_cart_item(v_customer, v_sku1, 99);
        RAISE EXCEPTION 'N3 FAILED: oversell cart quantity accepted';
    EXCEPTION WHEN SQLSTATE '55000' THEN
        PERFORM set_config('lucid_demo.n3', 'PASS (55000: Insufficient stock for cart quantity)', true);
    END;

    -- N4: Không cho checkout bằng địa chỉ của khách hàng khác (42501)
    BEGIN
        CALL sales.sp_checkout(v_other, v_address, NULL, v_order3);
        RAISE EXCEPTION 'N4 FAILED: foreign address accepted';
    EXCEPTION WHEN SQLSTATE '42501' THEN
        PERFORM set_config('lucid_demo.n4', 'PASS (42501: Address not owned by customer)', true);
    END;

    -- N5: Voucher không tồn tại -> hủy nguyên tử, không trừ tồn, không xóa giỏ (22023)
    CALL sales.sp_upsert_cart_item(v_customer, v_sku1, 1);
    BEGIN
        CALL sales.sp_checkout(v_customer, v_address, 'NO_SUCH_VOUCHER_XYZ', v_order3);
        RAISE EXCEPTION 'N5 FAILED: invalid voucher accepted';
    EXCEPTION WHEN SQLSTATE '22023' THEN
        IF (SELECT stock_quantity FROM warehouse.inventory WHERE variant_id = v_sku1) <> 8
           OR NOT EXISTS (SELECT 1 FROM sales.cart_items ci JOIN sales.carts c USING (cart_id)
                          WHERE c.user_id = v_customer AND ci.variant_id = v_sku1) THEN
            RAISE EXCEPTION 'N5 FAILED: checkout broke atomicity on bad voucher';
        END IF;
        PERFORM set_config('lucid_demo.n5', 'PASS (22023: Voucher not found; cart & stock intact)', true);
    END;

    -- N6 & N7: Checkout đơn #3 -> khách không được tự CONFIRMED (42501), không được hủy khi SHIPPING (55000)
    CALL sales.sp_checkout(v_customer, v_address, NULL, v_order3);
    BEGIN
        CALL sales.sp_change_order_status(v_customer, v_order3, 'CONFIRMED');
        RAISE EXCEPTION 'N6 FAILED: customer confirmed own order';
    EXCEPTION WHEN SQLSTATE '42501' THEN
        PERFORM set_config('lucid_demo.n6', 'PASS (42501: Customer can only cancel own order)', true);
    END;

    CALL sales.sp_change_order_status(v_staff, v_order3, 'CONFIRMED');
    CALL sales.sp_change_order_status(v_staff, v_order3, 'SHIPPING');
    BEGIN
        CALL sales.sp_change_order_status(v_customer, v_order3, 'CANCELLED');
        RAISE EXCEPTION 'N7 FAILED: cancelled shipping order';
    EXCEPTION WHEN SQLSTATE '55000' THEN
        PERFORM set_config('lucid_demo.n7', 'PASS (55000: Illegal transition SHIPPING -> CANCELLED)', true);
    END;

    -- N8: Hủy đơn #2 lần 2 bị chặn (55000), tuyệt đối không hoàn tồn 2 lần
    BEGIN
        CALL sales.sp_change_order_status(v_customer, v_order2, 'CANCELLED');
        RAISE EXCEPTION 'N8 FAILED: duplicate cancellation accepted';
    EXCEPTION WHEN SQLSTATE '55000' THEN
        IF (SELECT stock_quantity FROM warehouse.inventory WHERE variant_id = v_sku1) <> 7 THEN
            RAISE EXCEPTION 'N8 FAILED: stock mutated on duplicate cancellation';
        END IF;
        PERFORM set_config('lucid_demo.n8', 'PASS (55000: Duplicate cancel blocked; no double restock)', true);
    END;
END;
$$;

-- SNAPSHOT 6: Bảng tổng hợp kết quả kiểm thử lỗi nghiệp vụ (8/8 PASS)
SELECT tc_id, procedure_name, scenario, result
FROM (VALUES
    ('N1', 'warehouse.sp_post_receipt',      'Customer không được chốt phiếu nhập',            current_setting('lucid_demo.n1')),
    ('N2', 'warehouse.sp_post_receipt',      'Chặn chốt phiếu POSTED lần 2',                   current_setting('lucid_demo.n2')),
    ('N3', 'sales.sp_upsert_cart_item',      'Chặn thêm vào giỏ vượt tồn kho',                 current_setting('lucid_demo.n3')),
    ('N4', 'sales.sp_checkout',              'Chặn checkout dùng địa chỉ của khách khác',      current_setting('lucid_demo.n4')),
    ('N5', 'sales.sp_checkout',              'Chặn voucher sai, bảo toàn tính nguyên tử',      current_setting('lucid_demo.n5')),
    ('N6', 'sales.sp_change_order_status',   'Chặn khách tự xác nhận đơn CONFIRMED',           current_setting('lucid_demo.n6')),
    ('N7', 'sales.sp_change_order_status',   'Chặn hủy đơn đang SHIPPING',                     current_setting('lucid_demo.n7')),
    ('N8', 'sales.sp_change_order_status',   'Chặn hủy đơn lần 2 (chống hoàn tồn kép)',        current_setting('lucid_demo.n8'))
) AS t(tc_id, procedure_name, scenario, result)
ORDER BY tc_id;

-- BẮT BUỘC HOÀN TÁC: Đảm bảo 0 dòng fixture tồn tại trên database sau khi trình diễn
ROLLBACK;
