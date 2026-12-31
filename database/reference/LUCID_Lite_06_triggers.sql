-- LUCID_Lite | 06_triggers.sql | PostgreSQL 17
-- Chay mot lan sau 05_procedures.sql, trong SQL Editor cua lucid-lite.
-- 4 trigger + 4 trigger function; khong tao them bang, index, procedure.
-- Procedure xu ly ton kho/trang thai. Trigger ho tro khoi tao, audit, rang buoc lien bang.

BEGIN;

-- 1. Khoi tao ton = 0 cho SKU moi.
-- Do FK/PK 1:1, chi khoi tao, KHONG cap nhat tồn khi dat/nhap/huy.
CREATE FUNCTION warehouse.fn_trg_init_inventory()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog
AS $$
BEGIN
    INSERT INTO warehouse.inventory (variant_id, stock_quantity)
    VALUES (NEW.variant_id, 0);
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_init_inventory
AFTER INSERT ON catalog.product_variants
FOR EACH ROW
EXECUTE FUNCTION warehouse.fn_trg_init_inventory();

-- 2. Ghi lich su don hang mot lan khi tao hoac thay doi status.
-- Procedure sp_change_order_status validate luong chuyen trang thai/hoan ton.
-- Trigger chi ghi audit (khong tru/cong ton). Backend phai CALL procedure
-- thay vi tu UPDATE status. Khong tao history khi status khong doi.
CREATE FUNCTION sales.fn_trg_order_status_history()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog
AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.status <> 'PENDING' THEN
            RAISE EXCEPTION USING ERRCODE = '55000',
                MESSAGE = 'New orders must start in PENDING status';
        END IF;

        INSERT INTO sales.order_status_history (order_id, old_status, new_status, created_at)
        VALUES (NEW.order_id, NULL, NEW.status, NEW.created_at);

    ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
        INSERT INTO sales.order_status_history (order_id, old_status, new_status, created_at)
        VALUES (NEW.order_id, OLD.status, NEW.status, clock_timestamp());
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_order_status_history
AFTER INSERT OR UPDATE OF status ON sales.orders
FOR EACH ROW
EXECUTE FUNCTION sales.fn_trg_order_status_history();

-- 3. Chi cho phep danh gia dong hang thuoc don COMPLETED.
-- Review gan bat bien voi order_item goc; duoc sua rating/content.
-- fn_can_review(user_id,order_item_id) + Backend kiem tra chu so huu/user da xac thuc.
-- Trigger khong tu suy ra Actor tu user_id cua client;
-- PK reviews.order_item_id ngan danh gia trung.
CREATE FUNCTION sales.fn_trg_validate_review()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog
AS $$
BEGIN
    IF TG_OP = 'UPDATE' THEN
        IF NEW.order_item_id IS DISTINCT FROM OLD.order_item_id THEN
            RAISE EXCEPTION USING ERRCODE = '55000',
                MESSAGE = 'Review order item cannot be changed';
        END IF;
    END IF;

    -- Khoa SHARE don hang/dong hang de kiem tra snapshot trang thai an toan.
    PERFORM 1
    FROM sales.order_items AS oi
    JOIN sales.orders AS o ON o.order_id = oi.order_id
    WHERE oi.order_item_id = NEW.order_item_id
      AND o.status = 'COMPLETED' AND o.completed_at IS NOT NULL
    FOR SHARE OF oi, o;

    IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = '55000',
            MESSAGE = 'Review requires a completed order';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_validate_review
BEFORE INSERT OR UPDATE ON sales.reviews
FOR EACH ROW
EXECUTE FUNCTION sales.fn_trg_validate_review();

-- 4. Ngan them/sua/xoa CHI TIET phieu nhap sau POSTED.
-- Khoa header receipt (FOR UPDATE) de serialize voi sp_post_receipt.
-- Quy uoc backend: khi sua dong DRAFT, khoa header truoc trong cung transaction.
-- Ngan doi receipt_id cua dong phieu: muon di chuyen, xoa/tao lai khi DRAFT.
-- Trigger nay khong bao ve header khi ai do tua cap nhat status truc tiep:
-- backend phai qua sp_post_receipt; phan quyen se duoc thiet ke rieng.
CREATE FUNCTION warehouse.fn_trg_protect_receipt_items()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog
AS $$
DECLARE
    v_receipt_id BIGINT;
    v_status TEXT;
BEGIN
    IF TG_OP = 'INSERT' THEN
        v_receipt_id := NEW.receipt_id;
    ELSE
        v_receipt_id := OLD.receipt_id;
        IF TG_OP = 'UPDATE' THEN
            IF NEW.receipt_id IS DISTINCT FROM OLD.receipt_id THEN
                RAISE EXCEPTION USING ERRCODE = '55000',
                    MESSAGE = 'Receipt item cannot be moved to another receipt';
            END IF;
        END IF;
    END IF;

    SELECT sr.status INTO v_status
    FROM warehouse.stock_receipts AS sr
    WHERE sr.receipt_id = v_receipt_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = '23503', MESSAGE = 'Receipt does not exist';
    END IF;

    IF v_status <> 'DRAFT' THEN
        RAISE EXCEPTION USING ERRCODE = '55000',
            MESSAGE = 'Posted receipt items are immutable';
    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_protect_receipt_items
BEFORE INSERT OR UPDATE OR DELETE ON warehouse.stock_receipt_items
FOR EACH ROW
EXECUTE FUNCTION warehouse.fn_trg_protect_receipt_items();

-- Gioi han quyen goi truc tiep. Quyền backend se duoc cap theo buoc phan quyen.
REVOKE ALL ON FUNCTION
    warehouse.fn_trg_init_inventory(),
    sales.fn_trg_order_status_history(),
    sales.fn_trg_validate_review(),
    warehouse.fn_trg_protect_receipt_items()
FROM PUBLIC, anon, authenticated;

-- Preflight: khong tu phat sinh history hoac ton kho cho du lieu cu.
-- Hien tai project sach, test buoc 05 da rollback.
-- Neu co SKU/order cu chua du inventory/history, rollback de xu ly rieng.
DO $$
DECLARE
    v_triggers INTEGER;
    v_trigger_functions INTEGER;
BEGIN
    SELECT COUNT(*) INTO v_triggers
    FROM pg_trigger AS t
    JOIN pg_class AS c ON c.oid = t.tgrelid
    JOIN pg_namespace AS n ON n.oid = c.relnamespace
    WHERE NOT t.tgisinternal
      AND n.nspname IN ('accounts','catalog','warehouse','sales','marketing','reporting');

    SELECT COUNT(*) INTO v_trigger_functions
    FROM pg_proc AS p JOIN pg_namespace AS n ON n.oid = p.pronamespace
    WHERE p.prokind = 'f' AND p.prorettype = 'pg_catalog.trigger'::regtype
      AND n.nspname IN ('accounts','catalog','warehouse','sales','marketing','reporting');
    IF v_triggers <> 4 OR v_trigger_functions <> 4 THEN
        RAISE EXCEPTION 'Expected 4 triggers and 4 trigger functions, found % / %',
            v_triggers, v_trigger_functions;
    END IF;

    IF EXISTS (
        SELECT 1 FROM catalog.product_variants AS v
        LEFT JOIN warehouse.inventory AS i ON i.variant_id = v.variant_id
        WHERE i.variant_id IS NULL
    ) THEN
        RAISE EXCEPTION 'Existing SKU without inventory: review data before installing triggers';
    END IF;

    IF EXISTS (
        SELECT 1 FROM sales.orders AS o
        WHERE NOT EXISTS (SELECT 1 FROM sales.order_status_history AS h WHERE h.order_id = o.order_id)
    ) THEN
        RAISE EXCEPTION 'Existing order without status history: review data before installing triggers';
    END IF;
END;
$$;

COMMIT;

-- Kiem tra: 4 trigger, tgenabled = O (enabled).
SELECT n.nspname AS schema_name,
       c.relname AS table_name,
       t.tgname AS trigger_name,
       t.tgenabled AS enabled,
       fn_ns.nspname||'.'||p.proname AS trigger_function
FROM pg_trigger AS t
JOIN pg_class AS c ON c.oid = t.tgrelid
JOIN pg_namespace AS n ON n.oid = c.relnamespace
JOIN pg_proc AS p ON p.oid = t.tgfoid
JOIN pg_namespace AS fn_ns ON fn_ns.oid = p.pronamespace
WHERE NOT t.tgisinternal
  AND n.nspname IN ('accounts','catalog','warehouse','sales','marketing','reporting')
ORDER BY n.nspname, c.relname, t.tgname;
