-- LUCID_Lite | 05_procedures.sql | PostgreSQL 17
-- Chay mot lan sau 04_functions.sql trong SQL Editor cua lucid-lite.
-- 4 procedure. Khong COMMIT/ROLLBACK ben trong procedure:
-- CALL la mot giao dich neu tu chay; ung dung co the boc BEGIN/COMMIT.
-- Loi bat ky -> huy giao dich; khong nuot exception nghiep vu.
-- SECURITY INVOKER; role backend va cac trigger se duoc cap/tao o buoc sau.

BEGIN;

-- 1. Dat so luong cua mot SKU trong gio hang (0 = xoa dong).
-- Gio khong giu hang. Checkout kiem tra lai ton va gia.
CREATE PROCEDURE sales.sp_upsert_cart_item(
    IN p_user_id BIGINT,
    IN p_variant_id BIGINT,
    IN p_quantity INTEGER
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog
AS $$
DECLARE
    v_cart_id BIGINT;
    v_stock INTEGER;
BEGIN
    IF p_quantity IS NULL OR p_quantity < 0 OR p_variant_id IS NULL THEN
        RAISE EXCEPTION USING ERRCODE = '22023',
            MESSAGE = 'Invalid variant or cart quantity';
    END IF;

    PERFORM 1 FROM accounts.users AS u
    WHERE u.user_id = p_user_id AND u.is_active AND u.role = 'CUSTOMER'
    FOR SHARE;
    IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Active customer required';
    END IF;

    IF p_quantity = 0 THEN
        SELECT c.cart_id INTO v_cart_id
        FROM sales.carts AS c WHERE c.user_id = p_user_id FOR UPDATE;
        IF FOUND THEN
            DELETE FROM sales.cart_items AS ci
            WHERE ci.cart_id = v_cart_id AND ci.variant_id = p_variant_id;
        END IF;
        RETURN;
    END IF;

    INSERT INTO sales.carts (user_id) VALUES (p_user_id)
    ON CONFLICT (user_id) DO NOTHING;

    -- Moi thao tac thay doi gio/checkout khoa header truoc.
    SELECT c.cart_id INTO STRICT v_cart_id
    FROM sales.carts AS c WHERE c.user_id = p_user_id FOR UPDATE;

    SELECT i.stock_quantity INTO v_stock
    FROM catalog.product_variants AS v
    JOIN catalog.products AS p ON p.product_id = v.product_id
    JOIN warehouse.inventory AS i ON i.variant_id = v.variant_id
    WHERE v.variant_id = p_variant_id AND v.is_active AND p.is_active
    FOR SHARE OF v, p;
    IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'SKU not available';
    END IF;
    IF p_quantity > v_stock THEN
        RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'Insufficient stock for cart quantity';
    END IF;

    INSERT INTO sales.cart_items (cart_id, variant_id, quantity)
    VALUES (v_cart_id, p_variant_id, p_quantity)
    ON CONFLICT (cart_id, variant_id)
    DO UPDATE SET quantity = EXCLUDED.quantity;
END;
$$;

-- 2. Checkout toan bo gio hang -> don PENDING + tru ton ngay.
-- p_voucher_code NULL/chuoi rong = khong voucher; p_order_id INOUT de tra ma don.
-- Backend truyen user_id tu danh tinh da xac thuc, khong tin client.
-- Khoa dong inventory theo variant_id tang dan; khoa SHARE gia va trang thai SKU.
CREATE PROCEDURE sales.sp_checkout(
    IN p_user_id BIGINT,
    IN p_address_id BIGINT,
    IN p_voucher_code TEXT,
    INOUT p_order_id BIGINT
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog
AS $$
DECLARE
    v_cart_id BIGINT;
    v_address accounts.addresses%ROWTYPE;
    v_item RECORD;
    v_expected INTEGER;
    v_seen INTEGER := 0;
    v_affected INTEGER;
    v_subtotal NUMERIC := 0;
    v_discount NUMERIC;
    v_voucher_id BIGINT := NULL;
    v_code TEXT;
BEGIN
    p_order_id := NULL;

    PERFORM 1 FROM accounts.users AS u
    WHERE u.user_id = p_user_id AND u.is_active AND u.role = 'CUSTOMER'
    FOR SHARE;
    IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Active customer required';
    END IF;

    SELECT a.* INTO v_address
    FROM accounts.addresses AS a
    WHERE a.address_id = p_address_id AND a.user_id = p_user_id
    FOR SHARE;
    IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Address not owned by customer';
    END IF;

    SELECT c.cart_id INTO v_cart_id
    FROM sales.carts AS c WHERE c.user_id = p_user_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'Cart is empty';
    END IF;
    SELECT COUNT(*) INTO v_expected FROM sales.cart_items ci WHERE ci.cart_id = v_cart_id;
    IF v_expected = 0 THEN
        RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'Cart is empty';
    END IF;

    FOR v_item IN
        SELECT ci.variant_id, ci.quantity, v.selling_price,
               v.is_active AS variant_active, p.is_active AS product_active,
               i.stock_quantity
        FROM sales.cart_items AS ci
        JOIN catalog.product_variants AS v ON v.variant_id = ci.variant_id
        JOIN catalog.products AS p ON p.product_id = v.product_id
        JOIN warehouse.inventory AS i ON i.variant_id = v.variant_id
        WHERE ci.cart_id = v_cart_id
        ORDER BY ci.variant_id
        FOR UPDATE OF i, ci
        FOR SHARE OF v, p
    LOOP
        v_seen := v_seen + 1;
        IF NOT v_item.variant_active OR NOT v_item.product_active THEN
            RAISE EXCEPTION USING ERRCODE = '55000',
                MESSAGE = 'A cart SKU is no longer available';
        END IF;
        IF v_item.selling_price::text = 'NaN' OR v_item.selling_price <= 0 THEN
            RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'Invalid SKU price';
        END IF;
        IF v_item.quantity > v_item.stock_quantity THEN
            RAISE EXCEPTION USING ERRCODE = '55000',
                MESSAGE = format('Insufficient stock for SKU variant %s', v_item.variant_id);
        END IF;
        v_subtotal := v_subtotal + v_item.quantity * v_item.selling_price;
    END LOOP;

    IF v_seen <> v_expected THEN
        RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'A cart SKU has no inventory row';
    END IF;

    v_code := NULLIF(upper(btrim(p_voucher_code)), '');
    IF v_code IS NOT NULL THEN
        SELECT v.voucher_id INTO v_voucher_id
        FROM marketing.vouchers AS v
        WHERE v.code = v_code
        FOR SHARE;
        IF NOT FOUND THEN
            RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Voucher not found';
        END IF;
    END IF;
    v_discount := marketing.fn_voucher_discount(v_voucher_id, v_subtotal, clock_timestamp());

    INSERT INTO sales.orders (
        user_id, voucher_id, recipient_name, recipient_phone, shipping_address,
        shipping_fee, discount_amount, status, created_at
    ) VALUES (
        p_user_id, v_voucher_id, v_address.recipient_name, v_address.recipient_phone,
        v_address.address_text, 30000, v_discount, 'PENDING', clock_timestamp()
    ) RETURNING order_id INTO p_order_id;

    -- Cac dong gio va SKU da duoc khoa; luu lai gia ban tai thoi diem mua.
    INSERT INTO sales.order_items (order_id, variant_id, quantity, unit_price)
    SELECT p_order_id, ci.variant_id, ci.quantity, v.selling_price
    FROM sales.cart_items AS ci
    JOIN catalog.product_variants AS v ON v.variant_id = ci.variant_id
    WHERE ci.cart_id = v_cart_id;
    GET DIAGNOSTICS v_affected = ROW_COUNT;
    IF v_affected <> v_expected THEN
        RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'Cart changed during checkout';
    END IF;

    UPDATE warehouse.inventory AS i
    SET stock_quantity = i.stock_quantity - ci.quantity
    FROM sales.cart_items AS ci
    WHERE ci.cart_id = v_cart_id AND ci.variant_id = i.variant_id
      AND i.stock_quantity >= ci.quantity;
    GET DIAGNOSTICS v_affected = ROW_COUNT;
    IF v_affected <> v_expected THEN
        RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'Inventory changed during checkout';
    END IF;

    DELETE FROM sales.cart_items AS ci WHERE ci.cart_id = v_cart_id;
    -- Lich su trang thai se duoc ghi tu dong boi trigger o buoc 06.
END;
$$;

-- 3. Chuyen trang thai:
-- PENDING -> CONFIRMED/CANCELLED
-- CONFIRMED -> SHIPPING/CANCELLED
-- SHIPPING -> COMPLETED (xac nhan giao va thu COD)
-- Customer chi duoc huy don cua minh truoc SHIPPING.
-- Khong tru ton lan nua khi giao hang; chi hoan ton khi huy hop le.
CREATE PROCEDURE sales.sp_change_order_status(
    IN p_actor_id BIGINT,
    IN p_order_id BIGINT,
    IN p_new_status TEXT
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog
AS $$
DECLARE
    v_role TEXT;
    v_order sales.orders%ROWTYPE;
    v_next TEXT := upper(btrim(p_new_status));
    v_expected INTEGER;
    v_seen INTEGER := 0;
    v_affected INTEGER;
    v_item RECORD;
BEGIN
    IF v_next IS NULL OR v_next NOT IN ('PENDING','CONFIRMED','SHIPPING','COMPLETED','CANCELLED') THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid order status';
    END IF;

    SELECT u.role INTO v_role
    FROM accounts.users AS u
    WHERE u.user_id = p_actor_id AND u.is_active
    FOR SHARE;
    IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Active account required';
    END IF;

    SELECT o.* INTO v_order
    FROM sales.orders AS o WHERE o.order_id = p_order_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Order not found';
    END IF;
    IF v_role = 'CUSTOMER' AND (v_order.user_id <> p_actor_id OR v_next <> 'CANCELLED') THEN
        RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Customer can only cancel own order';
    END IF;

    IF NOT (
        (v_order.status = 'PENDING' AND v_next IN ('CONFIRMED','CANCELLED'))
        OR (v_order.status = 'CONFIRMED' AND v_next IN ('SHIPPING','CANCELLED'))
        OR (v_order.status = 'SHIPPING' AND v_next = 'COMPLETED')
    ) THEN
        RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'Illegal or repeated order transition';
    END IF;

    SELECT COUNT(*) INTO v_expected
    FROM sales.order_items AS oi WHERE oi.order_id = p_order_id;
    IF v_expected = 0 THEN
        RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'Order has no items';
    END IF;

    IF v_next = 'CANCELLED' THEN
        -- Khoa tat ca dong ton theo variant_id truoc khi hoan.
        FOR v_item IN
            SELECT oi.variant_id
            FROM sales.order_items AS oi
            JOIN warehouse.inventory AS i ON i.variant_id = oi.variant_id
            WHERE oi.order_id = p_order_id
            ORDER BY oi.variant_id
            FOR UPDATE OF i
            FOR SHARE OF oi
        LOOP
            v_seen := v_seen + 1;
        END LOOP;

        IF v_seen <> v_expected THEN
            RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'Missing inventory for cancellation';
        END IF;

        UPDATE warehouse.inventory AS i
        SET stock_quantity = i.stock_quantity + oi.quantity
        FROM sales.order_items AS oi
        WHERE oi.order_id = p_order_id AND oi.variant_id = i.variant_id;
        GET DIAGNOSTICS v_affected = ROW_COUNT;
        IF v_affected <> v_expected THEN
            RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'Cancellation inventory update failed';
        END IF;
    END IF;

    UPDATE sales.orders AS o
    SET status = v_next,
        completed_at = CASE WHEN v_next = 'COMPLETED' THEN clock_timestamp() ELSE NULL END
    WHERE o.order_id = p_order_id;
    -- Trigger lich su o buoc 06; khong ghi trung o day.
END;
$$;

-- 4. Hoan tat phieu nhap DRAFT -> POSTED, tang ton dung mot lan.
-- Backend khoa header receipt truoc khi them/sua/xoa dong phieu DRAFT.
-- Trigger bao ve dong phieu POSTED se duoc tao o buoc 06.
CREATE PROCEDURE warehouse.sp_post_receipt(
    IN p_actor_id BIGINT,
    IN p_receipt_id BIGINT
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog
AS $$
DECLARE
    v_receipt warehouse.stock_receipts%ROWTYPE;
    v_expected INTEGER;
    v_seen INTEGER := 0;
    v_affected INTEGER;
    v_item RECORD;
BEGIN
    PERFORM 1 FROM accounts.users AS u
    WHERE u.user_id = p_actor_id AND u.is_active AND u.role IN ('ADMIN','STAFF')
    FOR SHARE;
    IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Active staff or admin required';
    END IF;

    SELECT sr.* INTO v_receipt
    FROM warehouse.stock_receipts AS sr WHERE sr.receipt_id = p_receipt_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Receipt not found';
    END IF;
    IF v_receipt.status <> 'DRAFT' THEN
        RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'Receipt is already posted';
    END IF;
    PERFORM 1 FROM warehouse.suppliers AS s
    WHERE s.supplier_id = v_receipt.supplier_id AND s.is_active FOR SHARE;
    IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'Supplier is inactive';
    END IF;

    SELECT COUNT(*) INTO v_expected
    FROM warehouse.stock_receipt_items AS ri WHERE ri.receipt_id = p_receipt_id;
    IF v_expected = 0 THEN
        RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'Receipt has no items';
    END IF;

    FOR v_item IN
        SELECT ri.variant_id, ri.unit_cost
        FROM warehouse.stock_receipt_items AS ri
        JOIN warehouse.inventory AS i ON i.variant_id = ri.variant_id
        WHERE ri.receipt_id = p_receipt_id
        ORDER BY ri.variant_id
        FOR UPDATE OF i
        FOR SHARE OF ri
    LOOP
        v_seen := v_seen + 1;
        IF v_item.unit_cost::text = 'NaN' THEN
            RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'Invalid receipt unit cost';
        END IF;
    END LOOP;
    IF v_seen <> v_expected THEN
        RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'A receipt SKU has no inventory row';
    END IF;

    UPDATE warehouse.inventory AS i
    SET stock_quantity = i.stock_quantity + ri.quantity
    FROM warehouse.stock_receipt_items AS ri
    WHERE ri.receipt_id = p_receipt_id AND ri.variant_id = i.variant_id;
    GET DIAGNOSTICS v_affected = ROW_COUNT;
    IF v_affected <> v_expected THEN
        RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'Receipt inventory update failed';
    END IF;

    UPDATE warehouse.stock_receipts AS sr
    SET status = 'POSTED', posted_at = clock_timestamp()
    WHERE sr.receipt_id = p_receipt_id;
END;
$$;

-- Khong cong khai quyen CALL procedure; cap cho role backend o buoc phan quyen.
REVOKE ALL ON PROCEDURE
    sales.sp_upsert_cart_item(BIGINT, BIGINT, INTEGER),
    sales.sp_checkout(BIGINT, BIGINT, TEXT, BIGINT),
    sales.sp_change_order_status(BIGINT, BIGINT, TEXT),
    warehouse.sp_post_receipt(BIGINT, BIGINT)
FROM PUBLIC, anon, authenticated;

-- Smoke test chi dung dau vao sai, khong chen du lieu.
DO $$
DECLARE
    v_count INTEGER;
    v_order_id BIGINT := NULL;
BEGIN
    SELECT COUNT(*) INTO v_count
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname IN ('accounts','catalog','warehouse','sales','marketing','reporting')
      AND p.prokind = 'p';
    IF v_count <> 4 THEN
        RAISE EXCEPTION 'Expected 4 procedures; found %', v_count;
    END IF;

    BEGIN
        CALL sales.sp_upsert_cart_item(NULL::BIGINT, NULL::BIGINT, -1);
        RAISE EXCEPTION 'Invalid cart quantity accepted';
    EXCEPTION WHEN SQLSTATE '22023' THEN NULL;
    END;
    BEGIN
        CALL sales.sp_checkout(NULL::BIGINT, NULL::BIGINT, NULL::TEXT, v_order_id);
        RAISE EXCEPTION 'Unauthenticated checkout accepted';
    EXCEPTION WHEN SQLSTATE '42501' THEN NULL;
    END;
    BEGIN
        CALL sales.sp_change_order_status(NULL::BIGINT, NULL::BIGINT, 'BAD');
        RAISE EXCEPTION 'Invalid order status accepted';
    EXCEPTION WHEN SQLSTATE '22023' THEN NULL;
    END;
    BEGIN
        CALL warehouse.sp_post_receipt(NULL::BIGINT, NULL::BIGINT);
        RAISE EXCEPTION 'Unauthenticated stock posting accepted';
    EXCEPTION WHEN SQLSTATE '42501' THEN NULL;
    END;
END;
$$;

COMMIT;

SELECT n.nspname AS schema_name, p.proname AS procedure_name,
       pg_get_function_identity_arguments(p.oid) AS arguments,
       p.prosecdef AS security_definer
FROM pg_proc AS p JOIN pg_namespace AS n ON n.oid = p.pronamespace
WHERE n.nspname IN ('sales','warehouse') AND p.prokind = 'p'
ORDER BY n.nspname, p.proname;

-- Vi du (chi chay sau khi co du lieu va trigger):
-- CALL sales.sp_upsert_cart_item(1,1,2);
-- CALL sales.sp_checkout(1,1,NULL,NULL); -- tra p_order_id
-- CALL sales.sp_change_order_status(2,1,'CONFIRMED');
-- CALL warehouse.sp_post_receipt(2,1);
