-- LUCID_Lite | 04_functions.sql | PostgreSQL 17
-- Chay mot lan trong SQL Editor cua project lucid-lite SAU 03_views.sql.
-- 4 function nghiep vu, chi doc/tinh toan; khong tao bang hay index.
-- SECURITY INVOKER: quyen nguoi goi van duoc ap dung.

BEGIN;

-- 1. Tim kiem san pham dang mo ban, co SKU dang hoat dong.
-- Tim theo chuoi con trong ten san pham/thuong hieu (khong dung wildcard).
-- SKU het hang van hien thi; gioi han 1-100 ket qua/trang.
CREATE FUNCTION catalog.fn_search_products(
    p_keyword     TEXT DEFAULT NULL,
    p_category_id BIGINT DEFAULT NULL,
    p_brand_id    BIGINT DEFAULT NULL,
    p_gender      TEXT DEFAULT NULL,
    p_limit       INTEGER DEFAULT 24,
    p_offset      INTEGER DEFAULT 0
)
RETURNS SETOF reporting.vw_product_summary
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog
AS $$
BEGIN
    IF p_limit IS NULL OR p_limit < 1 OR p_limit > 100
       OR p_offset IS NULL OR p_offset < 0 THEN
        RAISE EXCEPTION USING ERRCODE = '22023',
            MESSAGE = 'Invalid page limit or offset';
    END IF;

    IF p_gender IS NOT NULL AND p_gender NOT IN ('MEN', 'WOMEN', 'UNISEX') THEN
        RAISE EXCEPTION USING ERRCODE = '22023',
            MESSAGE = 'Invalid gender filter';
    END IF;

    RETURN QUERY
    SELECT p.*
    FROM reporting.vw_product_summary AS p
    WHERE p.is_active AND p.active_variant_count > 0
      AND (p_category_id IS NULL OR p.category_id = p_category_id)
      AND (p_brand_id IS NULL OR p.brand_id = p_brand_id)
      AND (p_gender IS NULL OR p.gender = p_gender)
      AND (
          p_keyword IS NULL OR btrim(p_keyword) = ''
          OR strpos(lower(p.product_name), lower(btrim(p_keyword))) > 0
          OR strpos(lower(p.brand_name), lower(btrim(p_keyword))) > 0
      )
    ORDER BY p.product_id DESC
    LIMIT p_limit OFFSET p_offset;
END;
$$;

-- 2. Kiem tra voucher va tinh so tien giam thuc te.
-- NULL voucher_id = khong ap dung voucher -> 0.
-- Voucher sai/het han/chua du dieu kien -> SQLSTATE 22023.
-- Hieu luc [starts_at, ends_at), giam toi da subtotal, khong giam phi ship.
-- Checkout phai lay voucher_id tu code do khach nhap, tinh lai subtotal
-- tren server, va co the khoa dong voucher (FOR SHARE) trong transaction.
CREATE FUNCTION marketing.fn_voucher_discount(
    p_voucher_id BIGINT,
    p_subtotal   NUMERIC,
    p_at         TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
)
RETURNS NUMERIC
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog
AS $$
DECLARE
    v_voucher marketing.vouchers%ROWTYPE;
BEGIN
    IF p_subtotal IS NULL OR p_subtotal::text IN ('NaN', 'Infinity', '-Infinity')
       OR p_subtotal < 0 OR p_subtotal <> trunc(p_subtotal) THEN
        RAISE EXCEPTION USING ERRCODE = '22023',
            MESSAGE = 'Subtotal must be a non-negative VND integer';
    END IF;

    IF p_at IS NULL OR NOT isfinite(p_at) THEN
        RAISE EXCEPTION USING ERRCODE = '22023',
            MESSAGE = 'Invalid voucher evaluation time';
    END IF;

    IF p_voucher_id IS NULL THEN
        RETURN 0::NUMERIC;
    END IF;

    SELECT v.* INTO v_voucher
    FROM marketing.vouchers AS v
    WHERE v.voucher_id = p_voucher_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = '22023',
            MESSAGE = 'Voucher not found';
    END IF;

    IF NOT v_voucher.is_active
       OR p_at < v_voucher.starts_at
       OR p_at >= v_voucher.ends_at THEN
        RAISE EXCEPTION USING ERRCODE = '22023',
            MESSAGE = 'Voucher is not active at the given time';
    END IF;

    IF v_voucher.discount_amount::text = 'NaN'
       OR v_voucher.min_order_amount::text = 'NaN' THEN
        RAISE EXCEPTION USING ERRCODE = '22023',
            MESSAGE = 'Invalid persisted voucher amount';
    END IF;

    IF p_subtotal <= 0 OR p_subtotal < v_voucher.min_order_amount THEN
        RAISE EXCEPTION USING ERRCODE = '22023',
            MESSAGE = 'Order does not meet the voucher minimum';
    END IF;

    RETURN LEAST(p_subtotal, v_voucher.discount_amount);
END;
$$;

-- 3. Kiem tra khach co duoc TAO MOI danh gia hay khong.
-- Backend phai truyen user_id tu phien xac thuc, khong tin user_id cua client.
-- PK reviews.order_item_id chan danh gia trung ngay ca khi request dong thoi.
-- Trigger kiem tra trang thai hoan thanh se duoc tao o buoc sau.
CREATE FUNCTION sales.fn_can_review(
    p_user_id       BIGINT,
    p_order_item_id BIGINT
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM sales.order_items AS oi
        JOIN sales.orders AS o ON o.order_id = oi.order_id
        WHERE oi.order_item_id = p_order_item_id
          AND o.user_id = p_user_id
          AND o.status = 'COMPLETED'
          AND o.completed_at IS NOT NULL
          AND NOT EXISTS (
              SELECT 1 FROM sales.reviews AS r
              WHERE r.order_item_id = oi.order_item_id
          )
    );
$$;

-- 4. Tong hop doanh thu trong khoang ngay (bao gom ca ngay bat dau/ket thuc).
-- Ngay da quy doi Asia/Ho_Chi_Minh tai vw_daily_revenue.
-- Luon tra 1 dong, gia tri 0 neu chua co don hoan thanh.
CREATE FUNCTION reporting.fn_revenue_summary(
    p_from DATE,
    p_to   DATE
)
RETURNS TABLE (
    from_date                DATE,
    to_date                  DATE,
    completed_orders         BIGINT,
    sold_quantity            NUMERIC,
    gross_merchandise_amount NUMERIC,
    discount_amount          NUMERIC,
    net_merchandise_revenue  NUMERIC,
    shipping_collected       NUMERIC,
    cod_collected            NUMERIC
)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog
AS $$
BEGIN
    IF p_from IS NULL OR p_to IS NULL
       OR NOT isfinite(p_from) OR NOT isfinite(p_to) OR p_from > p_to THEN
        RAISE EXCEPTION USING ERRCODE = '22023',
            MESSAGE = 'Invalid revenue date range';
    END IF;

    RETURN QUERY
    SELECT p_from,
           p_to,
           COALESCE(SUM(r.completed_orders), 0)::BIGINT,
           COALESCE(SUM(r.sold_quantity), 0)::NUMERIC,
           COALESCE(SUM(r.gross_merchandise_amount), 0)::NUMERIC,
           COALESCE(SUM(r.discount_amount), 0)::NUMERIC,
           COALESCE(SUM(r.net_merchandise_revenue), 0)::NUMERIC,
           COALESCE(SUM(r.shipping_collected), 0)::NUMERIC,
           COALESCE(SUM(r.cod_collected), 0)::NUMERIC
    FROM reporting.vw_daily_revenue AS r
    WHERE r.revenue_date BETWEEN p_from AND p_to;
END;
$$;

-- PostgreSQL mac dinh co EXECUTE cho PUBLIC; thu hoi, chi cap cho backend sau.
REVOKE ALL ON FUNCTION
    catalog.fn_search_products(TEXT, BIGINT, BIGINT, TEXT, INTEGER, INTEGER),
    marketing.fn_voucher_discount(BIGINT, NUMERIC, TIMESTAMPTZ),
    sales.fn_can_review(BIGINT, BIGINT),
    reporting.fn_revenue_summary(DATE, DATE)
FROM PUBLIC, anon, authenticated;

-- Kiem tra tu dong trong transaction. Moi truy van deu chi doc.
DO $$
DECLARE
    v_count INTEGER;
BEGIN
    SELECT COUNT(*) INTO v_count
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname IN ('accounts','catalog','warehouse','sales','marketing','reporting')
      AND p.prokind = 'f';
    IF v_count <> 4 THEN
        RAISE EXCEPTION 'Expected 4 business functions, found %', v_count;
    END IF;

    PERFORM 1 FROM catalog.fn_search_products(p_limit => 1);
    IF marketing.fn_voucher_discount(NULL::BIGINT, 100000::NUMERIC) IS DISTINCT FROM 0 THEN
        RAISE EXCEPTION 'No-voucher calculation failed';
    END IF;
    IF sales.fn_can_review(NULL::BIGINT, NULL::BIGINT) IS DISTINCT FROM FALSE THEN
        RAISE EXCEPTION 'Invalid review eligibility result';
    END IF;
    SELECT COUNT(*) INTO v_count
    FROM reporting.fn_revenue_summary(DATE '2026-12-01', DATE '2026-12-31');
    IF v_count <> 1 THEN
        RAISE EXCEPTION 'Revenue summary must return exactly one row';
    END IF;

    -- Cac dau vao sai phai bi tu choi, khong chi tra ket qua rong.
    BEGIN
        PERFORM 1 FROM catalog.fn_search_products(p_limit => 101);
        RAISE EXCEPTION 'Invalid page limit was accepted';
    EXCEPTION WHEN SQLSTATE '22023' THEN NULL;
    END;
    BEGIN
        PERFORM marketing.fn_voucher_discount(NULL::BIGINT, -1::NUMERIC);
        RAISE EXCEPTION 'Negative subtotal was accepted';
    EXCEPTION WHEN SQLSTATE '22023' THEN NULL;
    END;
    BEGIN
        PERFORM 1 FROM reporting.fn_revenue_summary(DATE '2026-12-31', DATE '2026-12-01');
        RAISE EXCEPTION 'Invalid date range was accepted';
    EXCEPTION WHEN SQLSTATE '22023' THEN NULL;
    END;
END;
$$;

COMMIT;

-- Kiem tra ket qua: 4 dong, security_definer = false, volatility = stable.
SELECT n.nspname AS schema_name,
       p.proname AS function_name,
       pg_get_function_identity_arguments(p.oid) AS arguments,
       p.prosecdef AS security_definer,
       p.provolatile AS volatility
FROM pg_proc AS p
JOIN pg_namespace AS n ON n.oid = p.pronamespace
WHERE n.nspname IN ('catalog', 'marketing', 'sales', 'reporting')
  AND p.prokind = 'f'
ORDER BY n.nspname, p.proname;

-- Cach goi sau khi cai dat:
-- SELECT * FROM catalog.fn_search_products(p_keyword => 'ao', p_limit => 20);
-- SELECT marketing.fn_voucher_discount(NULL, 250000);
-- SELECT sales.fn_can_review(1, 1);
-- SELECT * FROM reporting.fn_revenue_summary(DATE '2026-12-01', DATE '2026-12-31');
