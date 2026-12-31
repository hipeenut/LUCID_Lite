-- LUCID_Lite | 09_permissions.sql | PostgreSQL 17
-- Chay MOT LAN tren project lucid-lite sau 08_indexes.sql.
-- Role ket noi server Express; KHONG phai vai tro ADMIN/STAFF/CUSTOMER cua website.
-- NOLOGIN cho den khi nguoi dung dat password rieng.
-- Khong SECURITY DEFINER, khong BYPASSRLS, khong quyen DDL trong 6 schema.
-- Backend phai xac thuc user, role va ownership; role DB la trust boundary server.

BEGIN;

CREATE ROLE lucid_lite_backend NOLOGIN NOINHERIT;

-- postgres la role quan tri/kiem thu. Chi postgres co the SET ROLE backend;
-- khong bao gio GRANT postgres TO lucid_lite_backend.
GRANT lucid_lite_backend TO postgres WITH INHERIT FALSE, SET TRUE;

-- Khong mo quyen cho browser/Data API.
REVOKE ALL ON SCHEMA accounts,catalog,warehouse,sales,marketing,reporting
FROM PUBLIC,anon,authenticated;
REVOKE ALL ON ALL TABLES IN SCHEMA accounts,catalog,warehouse,sales,marketing,reporting
FROM PUBLIC,anon,authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA accounts,catalog,warehouse,sales,marketing,reporting
FROM PUBLIC,anon,authenticated;
REVOKE ALL ON ALL ROUTINES IN SCHEMA accounts,catalog,warehouse,sales,marketing,reporting
FROM PUBLIC,anon,authenticated;

-- Quyen truy cap schema, doc bang/view, su dung identity sequences.
-- Khong cap CREATE, TRUNCATE, REFERENCES, TRIGGER hoac WITH GRANT OPTION.
GRANT USAGE ON SCHEMA accounts,catalog,warehouse,sales,marketing,reporting TO lucid_lite_backend;
GRANT SELECT ON ALL TABLES IN SCHEMA accounts,catalog,warehouse,sales,marketing,reporting TO lucid_lite_backend;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA accounts,catalog,warehouse,sales,marketing TO lucid_lite_backend;

-- ACCOUNTS: password_hash chi doc boi server xac thuc, khong tra ve frontend.
GRANT INSERT(email,password_hash,full_name,phone,role,is_active),
      UPDATE(email,password_hash,full_name,phone,role,is_active)
ON accounts.users TO lucid_lite_backend;

GRANT INSERT(user_id,recipient_name,recipient_phone,address_text),
      UPDATE(recipient_name,recipient_phone,address_text), DELETE
ON accounts.addresses TO lucid_lite_backend;

-- CATALOG: CRUD danh muc; khoa ngoai van bao ve du lieu da duoc tham chieu.
GRANT INSERT(name),UPDATE(name),DELETE ON catalog.categories,catalog.brands TO lucid_lite_backend;
GRANT INSERT(name,hex_code),UPDATE(name,hex_code),DELETE ON catalog.colors TO lucid_lite_backend;
GRANT INSERT(size_code),UPDATE(size_code),DELETE ON catalog.sizes TO lucid_lite_backend;
GRANT INSERT(category_id,brand_id,name,slug,description,gender,is_active),
      UPDATE(category_id,brand_id,name,slug,description,gender,is_active)
ON catalog.products TO lucid_lite_backend;
-- Khong doi danh tinh SKU/quan he product/mau/size sau khi tao.
GRANT INSERT(product_id,color_id,size_id,sku,selling_price,is_active),
      UPDATE(selling_price,is_active)
ON catalog.product_variants TO lucid_lite_backend;
GRANT INSERT(product_id,object_key,alt_text,sort_order),
      UPDATE(object_key,alt_text,sort_order),DELETE
ON catalog.product_images TO lucid_lite_backend;

-- WAREHOUSE: khoi tao ton qua trigger, thay doi ton qua 3 procedure.
GRANT INSERT(name,phone,email,address_text,is_active),
      UPDATE(name,phone,email,address_text,is_active)
ON warehouse.suppliers TO lucid_lite_backend;
GRANT INSERT(variant_id,stock_quantity),UPDATE(stock_quantity)
ON warehouse.inventory TO lucid_lite_backend;
-- Header phieu DRAFT co the tao/xoa; status,posted_at chi dung qua sp_post_receipt.
-- Khong cap UPDATE supplier_id/created_by/note/created_at: header da tao giu co dinh.
GRANT INSERT(supplier_id,created_by,note),UPDATE(status,posted_at),DELETE
ON warehouse.stock_receipts TO lucid_lite_backend;
GRANT INSERT(receipt_id,variant_id,quantity,unit_cost),
      UPDATE(quantity,unit_cost),DELETE
ON warehouse.stock_receipt_items TO lucid_lite_backend;

-- MARKETING: dung is_active thay vi xoa voucher lich su.
GRANT INSERT(code,discount_amount,min_order_amount,starts_at,ends_at,is_active),
      UPDATE(discount_amount,min_order_amount,starts_at,ends_at,is_active)
ON marketing.vouchers TO lucid_lite_backend;

-- SALES: cart UPDATE(cart_id) chi de co quyen khoa row; RLS chan update thuc te.
GRANT INSERT(user_id),UPDATE(cart_id) ON sales.carts TO lucid_lite_backend;
GRANT INSERT(cart_id,variant_id,quantity),UPDATE(quantity),DELETE
ON sales.cart_items TO lucid_lite_backend;

GRANT INSERT(user_id,voucher_id,recipient_name,recipient_phone,shipping_address,
             shipping_fee,discount_amount,status,created_at),
      UPDATE(status,completed_at)
ON sales.orders TO lucid_lite_backend;

-- Don gia/san pham/so luong khong duoc thay doi sau khi tao.
-- UPDATE(order_item_id) chi de SELECT FOR SHARE; policy WITH CHECK(false) chan UPDATE.
GRANT INSERT(order_id,variant_id,quantity,unit_price),UPDATE(order_item_id)
ON sales.order_items TO lucid_lite_backend;
GRANT INSERT(order_id,old_status,new_status,created_at)
ON sales.order_status_history TO lucid_lite_backend;
GRANT INSERT(order_item_id,rating,content),UPDATE(rating,content)
ON sales.reviews TO lucid_lite_backend;

-- 16 bang su dung backend policy, quyen cot/bang o tren van phai thoa.
-- Khong cap policy cho customer browser, anon hay authenticated.
DO $$
DECLARE v_table RECORD;
BEGIN
    FOR v_table IN
        SELECT n.nspname AS schema_name,c.relname AS table_name
        FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
        WHERE c.relkind='r'
          AND n.nspname IN ('accounts','catalog','warehouse','sales','marketing')
          AND (n.nspname,c.relname) NOT IN (
              ('sales','carts'),('sales','order_items'),
              ('warehouse','inventory'),('warehouse','stock_receipts')
          )
    LOOP
        EXECUTE format(
          'CREATE POLICY backend_access ON %I.%I FOR ALL TO lucid_lite_backend USING (true) WITH CHECK (true)',
          v_table.schema_name,v_table.table_name
        );
    END LOOP;
END;
$$;

-- CARTS: cho phep doc/tao/khoa, chan thay doi header.
CREATE POLICY backend_carts_select ON sales.carts
FOR SELECT TO lucid_lite_backend USING (true);
CREATE POLICY backend_carts_insert ON sales.carts
FOR INSERT TO lucid_lite_backend WITH CHECK (true);
CREATE POLICY backend_carts_lock ON sales.carts
FOR UPDATE TO lucid_lite_backend USING (true) WITH CHECK (false);

-- ORDER_ITEMS: cho phep INSERT chi vao don PENDING; khoa doc de huy/review;
-- WITH CHECK(false) bao ve dong giao dich khoi UPDATE thuc.
CREATE POLICY backend_order_items_select ON sales.order_items
FOR SELECT TO lucid_lite_backend USING (true);
CREATE POLICY backend_order_items_insert ON sales.order_items
FOR INSERT TO lucid_lite_backend WITH CHECK (
    EXISTS (SELECT 1 FROM sales.orders o
            WHERE o.order_id=order_items.order_id AND o.status='PENDING')
);
CREATE POLICY backend_order_items_lock ON sales.order_items
FOR UPDATE TO lucid_lite_backend USING (true) WITH CHECK (false);

-- INVENTORY: INSERT chi stock=0 (trigger), UPDATE do procedure cua server.
CREATE POLICY backend_inventory_select ON warehouse.inventory
FOR SELECT TO lucid_lite_backend USING (true);
CREATE POLICY backend_inventory_insert ON warehouse.inventory
FOR INSERT TO lucid_lite_backend WITH CHECK (stock_quantity=0);
CREATE POLICY backend_inventory_update ON warehouse.inventory
FOR UPDATE TO lucid_lite_backend USING (true) WITH CHECK (stock_quantity>=0);

-- RECEIPTS: khoa duoc ca POSTED de trigger/procedure bao loi dung.
-- Chi cap nhat header thanh POSTED, khong mo lai DRAFT; chi xoa draft.
CREATE POLICY backend_receipts_select ON warehouse.stock_receipts
FOR SELECT TO lucid_lite_backend USING (true);
CREATE POLICY backend_receipts_insert ON warehouse.stock_receipts
FOR INSERT TO lucid_lite_backend WITH CHECK (status='DRAFT' AND posted_at IS NULL);
CREATE POLICY backend_receipts_update ON warehouse.stock_receipts
FOR UPDATE TO lucid_lite_backend USING (true) WITH CHECK (status='POSTED' AND posted_at IS NOT NULL);
CREATE POLICY backend_receipts_delete ON warehouse.stock_receipts
FOR DELETE TO lucid_lite_backend USING (status='DRAFT');

-- Quyen EXECUTE dung 4 routine nghiep vu + 4 procedure. Trigger tu duoc kich hoat;
-- khong cap EXECUTE truc tiep cho trigger function.
GRANT EXECUTE ON FUNCTION
    catalog.fn_search_products(TEXT,BIGINT,BIGINT,TEXT,INTEGER,INTEGER),
    marketing.fn_voucher_discount(BIGINT,NUMERIC,TIMESTAMPTZ),
    sales.fn_can_review(BIGINT,BIGINT),
    reporting.fn_revenue_summary(DATE,DATE)
TO lucid_lite_backend;

GRANT EXECUTE ON PROCEDURE
    sales.sp_upsert_cart_item(BIGINT,BIGINT,INTEGER),
    sales.sp_checkout(BIGINT,BIGINT,TEXT,BIGINT),
    sales.sp_change_order_status(BIGINT,BIGINT,TEXT),
    warehouse.sp_post_receipt(BIGINT,BIGINT)
TO lucid_lite_backend;

-- Smoke check truoc COMMIT.
DO $$
DECLARE v_tables INTEGER; v_policies INTEGER;
BEGIN
    SELECT COUNT(*) INTO v_tables FROM (
        SELECT DISTINCT schemaname,tablename FROM pg_policies
        WHERE schemaname IN ('accounts','catalog','warehouse','sales','marketing')
          AND 'lucid_lite_backend'=ANY(roles)
    ) t;
    SELECT COUNT(*) INTO v_policies FROM pg_policies
    WHERE schemaname IN ('accounts','catalog','warehouse','sales','marketing','reporting')
      AND 'lucid_lite_backend'=ANY(roles);

    IF v_tables<>20 OR v_policies<>29 THEN
        RAISE EXCEPTION 'Expected backend policies for 20 tables, 29 policies; found %/%',v_tables,v_policies;
    END IF;

    IF EXISTS (
      SELECT 1 FROM pg_roles WHERE rolname='lucid_lite_backend'
        AND (rolsuper OR rolcreaterole OR rolcreatedb OR rolreplication OR rolbypassrls OR rolcanlogin)
    ) THEN RAISE EXCEPTION 'Backend role has unexpected elevated privileges'; END IF;

    IF EXISTS (
        SELECT 1 FROM pg_namespace n
        WHERE n.nspname IN ('accounts','catalog','warehouse','sales','marketing','reporting')
        AND (
           has_schema_privilege('anon',n.oid,'USAGE')
           OR has_schema_privilege('authenticated',n.oid,'USAGE')
           OR has_schema_privilege('lucid_lite_backend',n.oid,'CREATE')
        )
    ) THEN RAISE EXCEPTION 'Unexpected schema exposure or CREATE privilege'; END IF;

    IF NOT has_database_privilege('lucid_lite_backend',current_database(),'CONNECT') THEN
        RAISE EXCEPTION 'Backend has no CONNECT privilege; check database connection privileges';
    END IF;
END;
$$;

COMMIT;

-- Doi chieu sau khi cai dat.
SELECT rolname,rolcanlogin,rolsuper,rolcreaterole,rolcreatedb,rolreplication,rolbypassrls
FROM pg_roles WHERE rolname='lucid_lite_backend';
-- Sau khi kiem thu, nguoi dung dat mat khau manh rieng/khong gui vao chat.
-- KHONG chay gia tri placeholder:
-- ALTER ROLE lucid_lite_backend LOGIN PASSWORD '<MAT_KHAU_NGAU_NHIEN_RIENG>';
