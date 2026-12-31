-- LUCID_Lite | 06_test_triggers.sql
-- CHI CHAY SAU 06_triggers.sql. 13 ca kiem thu, du lieu tam thoi.
-- Toan bo du lieu duoc ROLLBACK cuoi giao dich; IDENTITY co the tang so.
-- Neu co loi: khong COMMIT; chay ROLLBACK neu session con transaction aborted.

BEGIN;

DO $$
DECLARE
    v_suffix TEXT := substr(md5(clock_timestamp()::text || pg_backend_pid()::text),1,16);
    v_customer BIGINT;
    v_staff BIGINT;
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
    v_order BIGINT;
    v_order2 BIGINT;
    v_item BIGINT;
    v_count INTEGER;
BEGIN
    INSERT INTO accounts.users(email,password_hash,full_name,role)
    VALUES ('tg-c-'||v_suffix||'@example.invalid','ROLLBACK_TEST_ONLY','Test Customer','CUSTOMER')
    RETURNING user_id INTO v_customer;
    INSERT INTO accounts.users(email,password_hash,full_name,role)
    VALUES ('tg-s-'||v_suffix||'@example.invalid','ROLLBACK_TEST_ONLY','Test Staff','STAFF')
    RETURNING user_id INTO v_staff;
    INSERT INTO accounts.addresses(user_id,recipient_name,recipient_phone,address_text)
    VALUES (v_customer,'Test Receiver','0000000000','Test Address')
    RETURNING address_id INTO v_address;
    INSERT INTO catalog.categories(name) VALUES ('TG Category '||v_suffix) RETURNING category_id INTO v_cat;
    INSERT INTO catalog.brands(name) VALUES ('TG Brand '||v_suffix) RETURNING brand_id INTO v_brand;
    INSERT INTO catalog.colors(name) VALUES ('TG Color '||v_suffix) RETURNING color_id INTO v_color;
    INSERT INTO catalog.sizes(size_code) VALUES ('TG S '||v_suffix) RETURNING size_id INTO v_size1;
    INSERT INTO catalog.sizes(size_code) VALUES ('TG M '||v_suffix) RETURNING size_id INTO v_size2;
    INSERT INTO catalog.products(category_id,brand_id,name,slug,gender)
    VALUES (v_cat,v_brand,'TG Shirt','tg-'||v_suffix,'UNISEX') RETURNING product_id INTO v_product;

    -- TC01: Them SKU -> inventory tu dong tao, ton = 0.
    INSERT INTO catalog.product_variants(product_id,color_id,size_id,sku,selling_price)
    VALUES (v_product,v_color,v_size1,'TG-S-'||v_suffix,100000) RETURNING variant_id INTO v_sku1;
    INSERT INTO catalog.product_variants(product_id,color_id,size_id,sku,selling_price)
    VALUES (v_product,v_color,v_size2,'TG-M-'||v_suffix,120000) RETURNING variant_id INTO v_sku2;

    IF (SELECT COUNT(*) FROM warehouse.inventory WHERE variant_id IN (v_sku1,v_sku2) AND stock_quantity=0) <> 2
    THEN RAISE EXCEPTION 'TC01 failed: missing zero inventory'; END IF;

    -- TC02: Phieu DRAFT cho phep them/sua/xoa chi tiet.
    INSERT INTO warehouse.suppliers(name)
    VALUES ('TG Supplier '||v_suffix) RETURNING supplier_id INTO v_supplier;
    INSERT INTO warehouse.stock_receipts(supplier_id,created_by)
    VALUES (v_supplier,v_staff) RETURNING receipt_id INTO v_receipt;
    INSERT INTO warehouse.stock_receipt_items(receipt_id,variant_id,quantity,unit_cost)
    VALUES (v_receipt,v_sku1,8,60000),(v_receipt,v_sku2,1,70000);
    UPDATE warehouse.stock_receipt_items SET quantity=10 WHERE receipt_id=v_receipt AND variant_id=v_sku1;
    DELETE FROM warehouse.stock_receipt_items WHERE receipt_id=v_receipt AND variant_id=v_sku2;
    IF (SELECT quantity FROM warehouse.stock_receipt_items WHERE receipt_id=v_receipt AND variant_id=v_sku1) IS DISTINCT FROM 10
       OR EXISTS(SELECT 1 FROM warehouse.stock_receipt_items WHERE receipt_id=v_receipt AND variant_id=v_sku2)
    THEN RAISE EXCEPTION 'TC02 failed: draft line changes'; END IF;

    -- TC03: Post receipt -> ton = 10, khong tang ton hai lan.
    CALL warehouse.sp_post_receipt(v_staff,v_receipt);
    IF (SELECT stock_quantity FROM warehouse.inventory WHERE variant_id=v_sku1) IS DISTINCT FROM 10
       OR (SELECT stock_quantity FROM warehouse.inventory WHERE variant_id=v_sku2) IS DISTINCT FROM 0
       OR NOT EXISTS(SELECT 1 FROM warehouse.stock_receipts WHERE receipt_id=v_receipt AND status='POSTED')
    THEN RAISE EXCEPTION 'TC03 failed: posted receipt and stock'; END IF;

    -- TC04: Chan INSERT them dong vao phieu POSTED.
    BEGIN
        INSERT INTO warehouse.stock_receipt_items(receipt_id,variant_id,quantity,unit_cost)
        VALUES (v_receipt,v_sku2,1,70000);
        RAISE EXCEPTION 'TC04 failed: insert into posted receipt accepted';
    EXCEPTION WHEN SQLSTATE '55000' THEN NULL;
    END;

    -- TC05: Chan UPDATE dong phieu POSTED.
    BEGIN
        UPDATE warehouse.stock_receipt_items SET quantity=11
        WHERE receipt_id=v_receipt AND variant_id=v_sku1;
        RAISE EXCEPTION 'TC05 failed: update posted receipt accepted';
    EXCEPTION WHEN SQLSTATE '55000' THEN NULL;
    END;

    -- TC06: Chan DELETE dong phieu POSTED, bao toan ton va chi tiet.
    BEGIN
        DELETE FROM warehouse.stock_receipt_items WHERE receipt_id=v_receipt AND variant_id=v_sku1;
        RAISE EXCEPTION 'TC06 failed: delete posted receipt accepted';
    EXCEPTION WHEN SQLSTATE '55000' THEN NULL;
    END;
    IF (SELECT quantity FROM warehouse.stock_receipt_items WHERE receipt_id=v_receipt AND variant_id=v_sku1) IS DISTINCT FROM 10
       OR (SELECT stock_quantity FROM warehouse.inventory WHERE variant_id=v_sku1) IS DISTINCT FROM 10
       OR EXISTS(SELECT 1 FROM warehouse.stock_receipt_items WHERE receipt_id=v_receipt AND variant_id=v_sku2)
    THEN RAISE EXCEPTION 'TC06 failed: posted receipt modified'; END IF;

    -- TC07: Checkout -> ton 8; tu dong history PENDING dung mot dong.
    CALL sales.sp_upsert_cart_item(v_customer,v_sku1,2);
    CALL sales.sp_checkout(v_customer,v_address,NULL,v_order);
    SELECT order_item_id INTO STRICT v_item FROM sales.order_items WHERE order_id=v_order;

    IF (SELECT stock_quantity FROM warehouse.inventory WHERE variant_id=v_sku1) IS DISTINCT FROM 8
       OR (SELECT COUNT(*) FROM sales.order_status_history WHERE order_id=v_order) <> 1
       OR NOT EXISTS(SELECT 1 FROM sales.order_status_history WHERE order_id=v_order AND old_status IS NULL AND new_status='PENDING')
    THEN RAISE EXCEPTION 'TC07 failed: initial history or stock'; END IF;

    -- TC08: Chan danh gia khi don PENDING.
    BEGIN
        INSERT INTO sales.reviews(order_item_id,rating,content) VALUES (v_item,5,'Too early');
        RAISE EXCEPTION 'TC08 failed: review before completion accepted';
    EXCEPTION WHEN SQLSTATE '55000' THEN NULL;
    END;
    IF sales.fn_can_review(v_customer,v_item)
       OR EXISTS(SELECT 1 FROM sales.reviews WHERE order_item_id=v_item)
    THEN RAISE EXCEPTION 'TC08 failed: pending review eligibility'; END IF;

    -- TC09: Hoan thanh -> 4 dong lich su dung thu tu; UPDATE status=status khong log.
    CALL sales.sp_change_order_status(v_staff,v_order,'CONFIRMED');
    CALL sales.sp_change_order_status(v_staff,v_order,'SHIPPING');
    CALL sales.sp_change_order_status(v_staff,v_order,'COMPLETED');
    UPDATE sales.orders SET status=status WHERE order_id=v_order;

    IF (SELECT array_agg(new_status::text ORDER BY history_id) FROM sales.order_status_history WHERE order_id=v_order)
         IS DISTINCT FROM ARRAY['PENDING','CONFIRMED','SHIPPING','COMPLETED']::text[]
       OR (SELECT array_agg(old_status::text ORDER BY history_id) FROM sales.order_status_history WHERE order_id=v_order)
         IS DISTINCT FROM ARRAY[NULL::text,'PENDING','CONFIRMED','SHIPPING']
       OR (SELECT stock_quantity FROM warehouse.inventory WHERE variant_id=v_sku1) IS DISTINCT FROM 8
    THEN RAISE EXCEPTION 'TC09 failed: history sequence or duplicate stock mutation'; END IF;

    -- TC10: Danh gia sau hoan thanh duoc phep, sua rating/content,
    -- chan danh gia lan hai bang PK.
    IF NOT sales.fn_can_review(v_customer,v_item) THEN
        RAISE EXCEPTION 'TC10 failed: completed order incorrectly ineligible';
    END IF;
    INSERT INTO sales.reviews(order_item_id,rating,content) VALUES (v_item,5,'Test review');
    UPDATE sales.reviews SET rating=4, content='Test edited review' WHERE order_item_id=v_item;
    BEGIN
        INSERT INTO sales.reviews(order_item_id,rating) VALUES (v_item,3);
        RAISE EXCEPTION 'TC10 failed: duplicate review accepted';
    EXCEPTION WHEN unique_violation THEN NULL;
    END;
    IF (SELECT rating FROM sales.reviews WHERE order_item_id=v_item) IS DISTINCT FROM 4
       OR sales.fn_can_review(v_customer,v_item)
    THEN RAISE EXCEPTION 'TC10 failed: review updated/eligibility'; END IF;

    -- TC11: Khong doi order_item_id cua danh gia da tao.
    BEGIN
        UPDATE sales.reviews SET order_item_id=-1 WHERE order_item_id=v_item;
        RAISE EXCEPTION 'TC11 failed: review moved';
    EXCEPTION WHEN SQLSTATE '55000' THEN NULL;
    END;

    -- TC12: Huy don PENDING -> chi 2 dong history, ton duoc hoan dung mot lan.
    CALL sales.sp_upsert_cart_item(v_customer,v_sku1,1);
    CALL sales.sp_checkout(v_customer,v_address,NULL,v_order2);
    IF (SELECT stock_quantity FROM warehouse.inventory WHERE variant_id=v_sku1) IS DISTINCT FROM 7
    THEN RAISE EXCEPTION 'TC12 failed: checkout before cancellation'; END IF;
    CALL sales.sp_change_order_status(v_customer,v_order2,'CANCELLED');
    BEGIN
        CALL sales.sp_change_order_status(v_customer,v_order2,'CANCELLED');
        RAISE EXCEPTION 'TC12 failed: repeated cancellation';
    EXCEPTION WHEN SQLSTATE '55000' THEN NULL;
    END;

    IF (SELECT stock_quantity FROM warehouse.inventory WHERE variant_id=v_sku1) IS DISTINCT FROM 8
       OR (SELECT array_agg(new_status::text ORDER BY history_id) FROM sales.order_status_history WHERE order_id=v_order2)
          IS DISTINCT FROM ARRAY['PENDING','CANCELLED']::text[]
       OR (SELECT array_agg(old_status::text ORDER BY history_id) FROM sales.order_status_history WHERE order_id=v_order2)
          IS DISTINCT FROM ARRAY[NULL::text,'PENDING']
    THEN RAISE EXCEPTION 'TC12 failed: cancellation history/stock'; END IF;

    -- TC13: Ngan tao don moi bat dau trang thai khac PENDING.
    BEGIN
        INSERT INTO sales.orders(user_id,recipient_name,recipient_phone,shipping_address,status)
        VALUES (v_customer,'Test Receiver','0000000000','Test Address','CONFIRMED');
        RAISE EXCEPTION 'TC13 failed: order skipped initial pending status';
    EXCEPTION WHEN SQLSTATE '55000' THEN NULL;
    END;
    SELECT COUNT(*) INTO v_count FROM sales.orders WHERE user_id=v_customer;
    IF v_count <> 2 THEN RAISE EXCEPTION 'TC13 failed: partial order insert'; END IF;

    RAISE NOTICE 'PASS: 13/13 trigger test cases (fixture will be rolled back)';
END;
$$;

SELECT 'PASS: 13/13 trigger test cases' AS result;

ROLLBACK;
