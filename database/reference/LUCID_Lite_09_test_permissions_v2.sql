-- LUCID_Lite | 09_test_permissions_v2.sql
-- Fix TC07/TC08: GENERATED ALWAYS identity chi chap nhan UPDATE cot IDENTITY = DEFAULT.
-- RLS WITH CHECK(false) phai tu choi UPDATE bang SQLSTATE 42501.
-- Chay SAU 09_permissions.sql va co du lieu seed 07.
-- SET LOCAL ROLE backend (NOLOGIN van co the SET ROLE boi postgres duoc cap membership).
-- Kiem tra quyen/RLS va luong thuc cua procedure/trigger voi quyen runtime.
-- Du lieu test trong transaction ROLLBACK, identity sequences co the tang.

BEGIN;
SET LOCAL ROLE lucid_lite_backend;

DO $$
DECLARE
    v_customer BIGINT;
    v_staff BIGINT;
    v_address BIGINT;
    v_product BIGINT;
    v_color BIGINT;
    v_size BIGINT;
    v_sku BIGINT;
    v_other_sku BIGINT;
    v_supplier BIGINT;
    v_receipt BIGINT;
    v_order BIGINT;
    v_order2 BIGINT;
    v_item BIGINT;
    v_suffix TEXT := substr(md5(clock_timestamp()::text||pg_backend_pid()::text),1,16);
BEGIN
    -- TC01: role dung, khong DDL tai schema, khong DELETE don hang.
    IF current_user <> 'lucid_lite_backend'
       OR has_schema_privilege('sales','CREATE')
       OR has_table_privilege('sales.orders','DELETE')
       OR has_table_privilege('sales.orders','TRUNCATE') THEN
        RAISE EXCEPTION 'TC01 failed: unexpected runtime privileges';
    END IF;

    -- TC02: SELECT qua view va function SECURITY INVOKER.
    IF NOT EXISTS (SELECT 1 FROM catalog.fn_search_products(p_limit=>1))
       OR (SELECT COUNT(*) FROM reporting.fn_revenue_summary(CURRENT_DATE-31,CURRENT_DATE+1))<>1 THEN
        RAISE EXCEPTION 'TC02 failed: read views/function';
    END IF;

    -- Dung account seed da co, gio rong; khong ket noi bang password seed.
    SELECT u.user_id,a.address_id INTO STRICT v_customer,v_address
    FROM accounts.users u JOIN accounts.addresses a ON a.user_id=u.user_id
    WHERE u.role='CUSTOMER' AND u.is_active
      AND NOT EXISTS (SELECT 1 FROM sales.carts c JOIN sales.cart_items ci USING(cart_id) WHERE c.user_id=u.user_id)
    ORDER BY u.user_id LIMIT 1;
    SELECT user_id INTO STRICT v_staff FROM accounts.users WHERE role='STAFF' AND is_active ORDER BY user_id LIMIT 1;
    SELECT supplier_id INTO STRICT v_supplier FROM warehouse.suppliers WHERE is_active ORDER BY supplier_id LIMIT 1;

    SELECT p.product_id,c.color_id,s.size_id INTO STRICT v_product,v_color,v_size
    FROM catalog.products p CROSS JOIN catalog.colors c CROSS JOIN catalog.sizes s
    WHERE p.is_active AND NOT EXISTS (
        SELECT 1 FROM catalog.product_variants v
        WHERE v.product_id=p.product_id AND v.color_id=c.color_id AND v.size_id=s.size_id
    )
    ORDER BY p.product_id,c.color_id,s.size_id LIMIT 1;

    -- TC03: runtime tao SKU, trigger tu tao ton 0 qua RLS.
    INSERT INTO catalog.product_variants(product_id,color_id,size_id,sku,selling_price)
    VALUES(v_product,v_color,v_size,'ACL-TEST-'||v_suffix,200000)
    RETURNING variant_id INTO v_sku;
    IF (SELECT stock_quantity FROM warehouse.inventory WHERE variant_id=v_sku) IS DISTINCT FROM 0 THEN
        RAISE EXCEPTION 'TC03 failed: trigger inventory';
    END IF;

    -- TC04: runtime tao phieu, them dong, post dung ton.
    INSERT INTO warehouse.stock_receipts(supplier_id,created_by,note)
    VALUES(v_supplier,v_staff,'ACL rollback fixture') RETURNING receipt_id INTO v_receipt;
    INSERT INTO warehouse.stock_receipt_items(receipt_id,variant_id,quantity,unit_cost)
    VALUES(v_receipt,v_sku,3,100000);
    CALL warehouse.sp_post_receipt(v_staff,v_receipt);
    IF (SELECT stock_quantity FROM warehouse.inventory WHERE variant_id=v_sku) IS DISTINCT FROM 3 THEN
        RAISE EXCEPTION 'TC04 failed: post receipt';
    END IF;

    -- TC05: RLS khong cho header POSTED mo lai DRAFT.
    BEGIN
        UPDATE warehouse.stock_receipts SET status='DRAFT',posted_at=NULL WHERE receipt_id=v_receipt;
        RAISE EXCEPTION 'TC05 failed: reopened posted receipt';
    EXCEPTION WHEN SQLSTATE '42501' THEN NULL;
    END;

    -- TC06: checkout runtime, lock carts, create order items, history trigger, inventory.
    CALL sales.sp_upsert_cart_item(v_customer,v_sku,1);
    CALL sales.sp_checkout(v_customer,v_address,NULL,v_order);
    SELECT order_item_id INTO STRICT v_item FROM sales.order_items WHERE order_id=v_order;
    IF (SELECT stock_quantity FROM warehouse.inventory WHERE variant_id=v_sku) IS DISTINCT FROM 2
       OR (SELECT COUNT(*) FROM sales.order_status_history WHERE order_id=v_order)<>1 THEN
        RAISE EXCEPTION 'TC06 failed: checkout under actual role';
    END IF;

    -- TC07: co UPDATE column privilege de khoa, nhung RLS chan UPDATE thuc.
    BEGIN
        UPDATE sales.carts SET cart_id=DEFAULT WHERE user_id=v_customer;
        RAISE EXCEPTION 'TC07 failed: cart header writable';
    EXCEPTION WHEN SQLSTATE '42501' THEN NULL;
    END;

    -- TC08: chi tiet don khong duoc sua.
    BEGIN
        UPDATE sales.order_items SET order_item_id=DEFAULT WHERE order_item_id=v_item;
        RAISE EXCEPTION 'TC08 failed: order item writable';
    EXCEPTION WHEN SQLSTATE '42501' THEN NULL;
    END;

    -- TC09: runtime chuyen trang thai, review trigger khoa doc duoc don completed.
    CALL sales.sp_change_order_status(v_staff,v_order,'CONFIRMED');
    CALL sales.sp_change_order_status(v_staff,v_order,'SHIPPING');
    CALL sales.sp_change_order_status(v_staff,v_order,'COMPLETED');
    IF NOT sales.fn_can_review(v_customer,v_item) THEN RAISE EXCEPTION 'TC09 eligibility failed'; END IF;
    INSERT INTO sales.reviews(order_item_id,rating,content) VALUES(v_item,5,'ACL rollback fixture');
    UPDATE sales.reviews SET rating=4 WHERE order_item_id=v_item;
    IF (SELECT rating FROM sales.reviews WHERE order_item_id=v_item) IS DISTINCT FROM 4
       OR (SELECT COUNT(*) FROM sales.order_status_history WHERE order_id=v_order)<>4 THEN
        RAISE EXCEPTION 'TC09 failed: review or timeline';
    END IF;

    -- TC10: khong INSERT them chi tiet vao don COMPLETED.
    SELECT variant_id INTO STRICT v_other_sku FROM catalog.product_variants WHERE variant_id<>v_sku ORDER BY variant_id LIMIT 1;
    BEGIN
        INSERT INTO sales.order_items(order_id,variant_id,quantity,unit_price)
        VALUES(v_order,v_other_sku,1,100000);
        RAISE EXCEPTION 'TC10 failed: added item to completed order';
    EXCEPTION WHEN SQLSTATE '42501' THEN NULL;
    END;

    -- TC11: cancellation khoa SHARE dong don, hoan inventory va ghi history.
    CALL sales.sp_upsert_cart_item(v_customer,v_sku,1);
    CALL sales.sp_checkout(v_customer,v_address,NULL,v_order2);
    CALL sales.sp_change_order_status(v_customer,v_order2,'CANCELLED');
    IF (SELECT stock_quantity FROM warehouse.inventory WHERE variant_id=v_sku) IS DISTINCT FROM 2
       OR (SELECT COUNT(*) FROM sales.order_status_history WHERE order_id=v_order2)<>2 THEN
        RAISE EXCEPTION 'TC11 failed: cancellation under actual role';
    END IF;

    -- TC12: runtime khong the xoa don truc tiep.
    BEGIN
        DELETE FROM sales.orders WHERE order_id=v_order;
        RAISE EXCEPTION 'TC12 failed: direct DELETE accepted';
    EXCEPTION WHEN SQLSTATE '42501' THEN NULL;
    END;

    RAISE NOTICE 'PASS: 12/12 permissions tests (fixture will be rolled back)';
END;
$$;

SELECT 'PASS: 12/12 permissions tests' AS result;
RESET ROLE;
ROLLBACK;
