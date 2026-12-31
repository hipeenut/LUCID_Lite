-- LUCID_Lite | 05_test_procedures.sql
-- CHI CHAY SAU KHI 05_procedures.sql thanh cong, tren lucid-lite.
-- Du lieu tam thoi nam trong transaction, ROLLBACK o cuoi.
-- PostgreSQL IDENTITY sequences co the tang du giao dich rollback (binh thuong).
-- Neu co loi, khong COMMIT; chay ROLLBACK neu session con transaction aborted.
-- Truoc 06_triggers.sql, inventory duoc tao thu cong trong fixture.

BEGIN;

DO $$
DECLARE
    v_suffix TEXT := substr(md5(clock_timestamp()::text || pg_backend_pid()::text), 1, 16);
    v_customer BIGINT;
    v_staff BIGINT;
    v_other BIGINT;
    v_address BIGINT;
    v_cat BIGINT;
    v_brand BIGINT;
    v_color BIGINT;
    v_size1 BIGINT;
    v_size2 BIGINT;
    v_product BIGINT;
    v_sku1 BIGINT;
    v_sku2 BIGINT;
    v_supplier BIGINT;
    v_receipt BIGINT;
    v_voucher BIGINT;
    v_code TEXT := 'TEST-' || upper(v_suffix);
    v_order BIGINT := NULL;
    v_order2 BIGINT := NULL;
    v_order_item BIGINT;
    v_result RECORD;
BEGIN
    -- Fixture test rieng, khong hard-code ID, khong dung tai khoan that.
    INSERT INTO accounts.users (email,password_hash,full_name,role)
    VALUES ('test-c-'||v_suffix||'@example.invalid','ROLLBACK_TEST_ONLY','Test Customer','CUSTOMER')
    RETURNING user_id INTO v_customer;
    INSERT INTO accounts.users (email,password_hash,full_name,role)
    VALUES ('test-s-'||v_suffix||'@example.invalid','ROLLBACK_TEST_ONLY','Test Staff','STAFF')
    RETURNING user_id INTO v_staff;
    INSERT INTO accounts.users (email,password_hash,full_name,role)
    VALUES ('test-o-'||v_suffix||'@example.invalid','ROLLBACK_TEST_ONLY','Test Other','CUSTOMER')
    RETURNING user_id INTO v_other;
    INSERT INTO accounts.addresses (user_id,recipient_name,recipient_phone,address_text)
    VALUES (v_customer,'Test Recipient','0000000000','Test Address')
    RETURNING address_id INTO v_address;
    INSERT INTO catalog.categories(name) VALUES ('Test Category '||v_suffix) RETURNING category_id INTO v_cat;
    INSERT INTO catalog.brands(name) VALUES ('Test Brand '||v_suffix) RETURNING brand_id INTO v_brand;
    INSERT INTO catalog.colors(name) VALUES ('Test Color '||v_suffix) RETURNING color_id INTO v_color;
    INSERT INTO catalog.sizes(size_code) VALUES ('Test S '||v_suffix) RETURNING size_id INTO v_size1;
    INSERT INTO catalog.sizes(size_code) VALUES ('Test M '||v_suffix) RETURNING size_id INTO v_size2;
    INSERT INTO catalog.products(category_id,brand_id,name,slug,gender)
    VALUES (v_cat,v_brand,'Test Shirt','test-'||v_suffix,'UNISEX') RETURNING product_id INTO v_product;
    INSERT INTO catalog.product_variants(product_id,color_id,size_id,sku,selling_price)
    VALUES (v_product,v_color,v_size1,'TEST-S-'||v_suffix,100000) RETURNING variant_id INTO v_sku1;
    INSERT INTO catalog.product_variants(product_id,color_id,size_id,sku,selling_price)
    VALUES (v_product,v_color,v_size2,'TEST-M-'||v_suffix,120000) RETURNING variant_id INTO v_sku2;
    INSERT INTO warehouse.inventory(variant_id,stock_quantity)
    VALUES (v_sku1,0),(v_sku2,0) ON CONFLICT (variant_id) DO NOTHING;
    INSERT INTO warehouse.suppliers(name)
    VALUES ('Test Supplier '||v_suffix) RETURNING supplier_id INTO v_supplier;
    INSERT INTO warehouse.stock_receipts(supplier_id,created_by)
    VALUES (v_supplier,v_staff) RETURNING receipt_id INTO v_receipt;
    INSERT INTO warehouse.stock_receipt_items(receipt_id,variant_id,quantity,unit_cost)
    VALUES (v_receipt,v_sku1,10,60000),(v_receipt,v_sku2,4,70000);
    INSERT INTO marketing.vouchers(code,discount_amount,min_order_amount,starts_at,ends_at)
    VALUES (v_code,20000,200000,clock_timestamp()-INTERVAL '1 day',clock_timestamp()+INTERVAL '1 day')
    RETURNING voucher_id INTO v_voucher;

    -- TC01: Khach khong duoc post phieu nhap.
    BEGIN
        CALL warehouse.sp_post_receipt(v_customer,v_receipt);
        RAISE EXCEPTION 'TC01 failed: customer posted receipt';
    EXCEPTION WHEN SQLSTATE '42501' THEN NULL;
    END;

    -- TC02: Nhap hang dung so luong, cap nhat trang thai.
    CALL warehouse.sp_post_receipt(v_staff,v_receipt);
    IF (SELECT stock_quantity FROM warehouse.inventory WHERE variant_id=v_sku1) IS DISTINCT FROM 10
       OR (SELECT stock_quantity FROM warehouse.inventory WHERE variant_id=v_sku2) IS DISTINCT FROM 4
       OR NOT EXISTS (SELECT 1 FROM warehouse.stock_receipts WHERE receipt_id=v_receipt AND status='POSTED' AND posted_at IS NOT NULL)
    THEN RAISE EXCEPTION 'TC02 failed: posted receipt or inventory'; END IF;

    -- TC03: Chan post lan hai, khong tang ton lan hai.
    BEGIN
        CALL warehouse.sp_post_receipt(v_staff,v_receipt);
        RAISE EXCEPTION 'TC03 failed: repeated receipt posting';
    EXCEPTION WHEN SQLSTATE '55000' THEN NULL;
    END;
    IF (SELECT stock_quantity FROM warehouse.inventory WHERE variant_id=v_sku1) IS DISTINCT FROM 10
    THEN RAISE EXCEPTION 'TC03 failed: stock changed'; END IF;

    -- TC04: Them, cap nhat, xoa, sau do them lai gio; set quantity, khong cong don.
    CALL sales.sp_upsert_cart_item(v_customer,v_sku1,3);
    CALL sales.sp_upsert_cart_item(v_customer,v_sku1,2);
    CALL sales.sp_upsert_cart_item(v_customer,v_sku2,1);
    CALL sales.sp_upsert_cart_item(v_customer,v_sku2,0);
    IF EXISTS (SELECT 1 FROM sales.cart_items ci JOIN sales.carts c USING (cart_id)
               WHERE c.user_id=v_customer AND ci.variant_id=v_sku2)
    THEN RAISE EXCEPTION 'TC04 failed: removal'; END IF;
    CALL sales.sp_upsert_cart_item(v_customer,v_sku2,1);
    IF (SELECT ci.quantity FROM sales.cart_items ci JOIN sales.carts c USING (cart_id)
        WHERE c.user_id=v_customer AND ci.variant_id=v_sku1) IS DISTINCT FROM 2
    THEN RAISE EXCEPTION 'TC04 failed: cart quantity'; END IF;

    -- TC05: Chan mua vuot ton ngay tu them gio; gio khong giu/tru ton.
    BEGIN
        CALL sales.sp_upsert_cart_item(v_customer,v_sku1,11);
        RAISE EXCEPTION 'TC05 failed: insufficient cart stock accepted';
    EXCEPTION WHEN SQLSTATE '55000' THEN NULL;
    END;
    IF (SELECT stock_quantity FROM warehouse.inventory WHERE variant_id=v_sku1) IS DISTINCT FROM 10
       OR (SELECT ci.quantity FROM sales.cart_items ci JOIN sales.carts c USING (cart_id)
           WHERE c.user_id=v_customer AND ci.variant_id=v_sku1) IS DISTINCT FROM 2
    THEN RAISE EXCEPTION 'TC05 failed: cart or stock changed'; END IF;

    -- TC06: Dia chi nguoi khac bi tu choi.
    BEGIN
        CALL sales.sp_checkout(v_other,v_address,NULL,v_order);
        RAISE EXCEPTION 'TC06 failed: foreign address accepted';
    EXCEPTION WHEN SQLSTATE '42501' THEN NULL;
    END;

    -- TC07: Voucher sai bi tu choi; khong tao don/khong tru ton/khong xoa gio.
    BEGIN
        CALL sales.sp_checkout(v_customer,v_address,'UNKNOWN-'||v_suffix,v_order);
        RAISE EXCEPTION 'TC07 failed: invalid voucher accepted';
    EXCEPTION WHEN SQLSTATE '22023' THEN NULL;
    END;
    IF EXISTS (SELECT 1 FROM sales.orders WHERE user_id=v_customer)
       OR (SELECT stock_quantity FROM warehouse.inventory WHERE variant_id=v_sku1) IS DISTINCT FROM 10
       OR (SELECT COUNT(*) FROM sales.cart_items ci JOIN sales.carts c USING (cart_id)
           WHERE c.user_id=v_customer) <> 2
    THEN RAISE EXCEPTION 'TC07 failed: partial checkout'; END IF;

    -- TC08: Gia lap ton thay doi sau khi them gio, checkout tu choi.
    UPDATE warehouse.inventory SET stock_quantity=1 WHERE variant_id=v_sku1;
    BEGIN
        CALL sales.sp_checkout(v_customer,v_address,v_code,v_order);
        RAISE EXCEPTION 'TC08 failed: checkout oversold';
    EXCEPTION WHEN SQLSTATE '55000' THEN NULL;
    END;
    IF EXISTS (SELECT 1 FROM sales.orders WHERE user_id=v_customer)
       OR (SELECT stock_quantity FROM warehouse.inventory WHERE variant_id=v_sku1) IS DISTINCT FROM 1
       OR (SELECT COUNT(*) FROM sales.cart_items ci JOIN sales.carts c USING (cart_id)
           WHERE c.user_id=v_customer) <> 2
    THEN RAISE EXCEPTION 'TC08 failed: partial checkout'; END IF;
    -- Hoi phuc gia tri fixture de kiem thu tiep.
    UPDATE warehouse.inventory SET stock_quantity=10 WHERE variant_id=v_sku1;

    -- TC09: Checkout thanh cong, tinh voucher, snapshot, tru ton, xoa gio.
    CALL sales.sp_checkout(v_customer,v_address,v_code,v_order);
    SELECT * INTO STRICT v_result FROM reporting.vw_order_totals WHERE order_id=v_order;
    IF v_order IS NULL OR v_result.status <> 'PENDING'
       OR v_result.subtotal <> 320000 OR v_result.discount_amount <> 20000
       OR v_result.shipping_fee <> 30000 OR v_result.total_amount <> 330000
       OR v_result.line_count <> 2
       OR (SELECT stock_quantity FROM warehouse.inventory WHERE variant_id=v_sku1) IS DISTINCT FROM 8
       OR (SELECT stock_quantity FROM warehouse.inventory WHERE variant_id=v_sku2) IS DISTINCT FROM 3
       OR EXISTS (SELECT 1 FROM sales.cart_items ci JOIN sales.carts c USING (cart_id) WHERE c.user_id=v_customer)
       OR NOT EXISTS(SELECT 1 FROM sales.orders
              WHERE order_id=v_order AND voucher_id=v_voucher AND shipping_address='Test Address')
    THEN RAISE EXCEPTION 'TC09 failed: checkout totals or inventory'; END IF;

    -- TC10: Customer khong duoc xac nhan don; staff duoc.
    BEGIN
        CALL sales.sp_change_order_status(v_customer,v_order,'CONFIRMED');
        RAISE EXCEPTION 'TC10 failed: customer confirmed order';
    EXCEPTION WHEN SQLSTATE '42501' THEN NULL;
    END;
    CALL sales.sp_change_order_status(v_staff,v_order,'CONFIRMED');

    -- TC11: Chan huy don cua khach khac.
    BEGIN
        CALL sales.sp_change_order_status(v_other,v_order,'CANCELLED');
        RAISE EXCEPTION 'TC11 failed: other customer cancelled order';
    EXCEPTION WHEN SQLSTATE '42501' THEN NULL;
    END;

    -- TC12: Huy dung, hoan ton; chan huy lan hai.
    CALL sales.sp_change_order_status(v_customer,v_order,'CANCELLED');
    IF (SELECT status FROM sales.orders WHERE order_id=v_order) <> 'CANCELLED'
       OR (SELECT stock_quantity FROM warehouse.inventory WHERE variant_id=v_sku1) IS DISTINCT FROM 10
       OR (SELECT stock_quantity FROM warehouse.inventory WHERE variant_id=v_sku2) IS DISTINCT FROM 4
    THEN RAISE EXCEPTION 'TC12 failed: cancellation stock'; END IF;
    BEGIN
        CALL sales.sp_change_order_status(v_customer,v_order,'CANCELLED');
        RAISE EXCEPTION 'TC12 failed: duplicate cancellation';
    EXCEPTION WHEN SQLSTATE '55000' THEN NULL;
    END;
    IF (SELECT stock_quantity FROM warehouse.inventory WHERE variant_id=v_sku1) IS DISTINCT FROM 10
    THEN RAISE EXCEPTION 'TC12 failed: restocked twice'; END IF;

    -- TC13: Checkout khong voucher, sau do xac nhan -> giao -> hoan thanh.
    CALL sales.sp_upsert_cart_item(v_customer,v_sku1,1);
    CALL sales.sp_checkout(v_customer,v_address,NULL,v_order2);
    CALL sales.sp_change_order_status(v_staff,v_order2,'CONFIRMED');
    CALL sales.sp_change_order_status(v_staff,v_order2,'SHIPPING');
    BEGIN
        CALL sales.sp_change_order_status(v_customer,v_order2,'CANCELLED');
        RAISE EXCEPTION 'TC13 failed: cancelled shipping order';
    EXCEPTION WHEN SQLSTATE '55000' THEN NULL;
    END;
    CALL sales.sp_change_order_status(v_staff,v_order2,'COMPLETED');
    SELECT order_item_id INTO STRICT v_order_item FROM sales.order_items WHERE order_id=v_order2;

    IF NOT EXISTS (SELECT 1 FROM sales.orders
        WHERE order_id=v_order2 AND status='COMPLETED' AND completed_at IS NOT NULL AND voucher_id IS NULL AND discount_amount=0)
       OR (SELECT stock_quantity FROM warehouse.inventory WHERE variant_id=v_sku1) IS DISTINCT FROM 9
       OR NOT sales.fn_can_review(v_customer,v_order_item)
       OR sales.fn_can_review(v_other,v_order_item)
    THEN RAISE EXCEPTION 'TC13 failed: completion/stock/review eligibility'; END IF;

    RAISE NOTICE 'PASS: 13/13 procedure test cases (fixture will be rolled back)';
END;
$$;

SELECT 'PASS: 13/13 procedure test cases' AS result;

-- Bat buoc rollback; du lieu thu khong duoc giu lai.
ROLLBACK;
