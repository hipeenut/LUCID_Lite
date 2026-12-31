-- LUCID_Lite | 08_indexes.sql | PostgreSQL 17
-- Chay trong SQL Editor cua lucid-lite SAU 07_seed_data.sql.
-- 7 B-tree phuc vu truy van dinh san; khong lap index cua PK/UNIQUE.
-- Chay 08_explain_analyze.sql TRUOC, sau do chay file nay, roi do lai.
-- Khong thaotac xoa du lieu, khong ep planner dung index.

BEGIN;

-- Preflight: database du kien chua co index bo sung.
DO $$
DECLARE v_total INTEGER;
BEGIN
    SELECT count(*) INTO v_total FROM pg_indexes
    WHERE schemaname IN ('accounts','catalog','warehouse','sales','marketing','reporting');
    IF v_total <> 32 THEN
        RAISE EXCEPTION 'Expected 32 existing PK/UNIQUE indexes, found %. Review existing indexes before proceeding.',v_total;
    END IF;
END;
$$;

-- Q1: Quan ly danh sach dia chi cua mot khach hang.
CREATE INDEX idx_addresses_user
    ON accounts.addresses (user_id);

-- Q2/Q3: Loc danh muc/thuong hieu, sap xep product_id DESC (phu hop phan trang).
-- Khong tao them index don category_id/brand_id do trung tien to.
CREATE INDEX idx_products_category_product
    ON catalog.products (category_id, product_id DESC);

CREATE INDEX idx_products_brand_product
    ON catalog.products (brand_id, product_id DESC);

-- Q4: Lich su don cua mot khach, sap xep moi nhat va tie-break order_id.
CREATE INDEX idx_orders_user_created
    ON sales.orders (user_id, created_at DESC, order_id DESC);

-- Q5: Danh sach don theo trang thai cua nhan vien/admin.
CREATE INDEX idx_orders_status_created
    ON sales.orders (status, created_at DESC, order_id DESC);

-- Q6: Xem lich su trang thai cua mot don theo thoi gian, sap xep on dinh.
CREATE INDEX idx_order_status_history_order_created
    ON sales.order_status_history (order_id, created_at DESC, history_id DESC);

-- Q7: Danh sach phieu nhap theo nha cung cap, moi nhat truoc.
CREATE INDEX idx_stock_receipts_supplier_created
    ON warehouse.stock_receipts (supplier_id, created_at DESC, receipt_id DESC);

-- Khong tao index cho product_images(product_id) vi uq_product_image_object
-- da co tien to product_id. Tuong tu:
-- product_variants(product_id): uq_variant_product_color_size
-- cart_items(cart_id): cart_items_pkey
-- order_items(order_id): uq_order_variant
-- stock_receipt_items(receipt_id): stock_receipt_items_pkey.
-- Tam hoan index reverse variant_id cho receipt/order items, index bao cao
-- va cac tinh nang tim kiem nang cao cho den khi co workload su dung.

-- Cap nhat thong ke sau khi lap index; khong sua du lieu nghiep vu.
ANALYZE accounts.addresses;
ANALYZE catalog.products;
ANALYZE sales.orders;
ANALYZE sales.order_status_history;
ANALYZE warehouse.stock_receipts;

-- 7 custom index hop le, 39 tong (32 PK/UNIQUE + 7 custom).
DO $$
DECLARE v_extra INTEGER; v_valid INTEGER; v_total INTEGER;
BEGIN
    SELECT COUNT(*) INTO v_extra
    FROM pg_index i JOIN pg_class c ON c.oid=i.indrelid
    JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname IN ('accounts','catalog','warehouse','sales','marketing','reporting')
      AND NOT EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conindid=i.indexrelid AND k.contype IN ('p','u','x'));

    SELECT COUNT(*) INTO v_valid
    FROM pg_index i JOIN pg_class x ON x.oid=i.indexrelid
    JOIN pg_class c ON c.oid=i.indrelid
    JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname IN ('accounts','catalog','warehouse','sales','marketing','reporting')
      AND x.relname IN (
          'idx_addresses_user','idx_products_category_product','idx_products_brand_product',
          'idx_orders_user_created','idx_orders_status_created',
          'idx_order_status_history_order_created','idx_stock_receipts_supplier_created'
      ) AND i.indisready AND i.indisvalid;

    SELECT COUNT(*) INTO v_total FROM pg_indexes
    WHERE schemaname IN ('accounts','catalog','warehouse','sales','marketing','reporting');

    IF v_extra<>7 OR v_valid<>7 OR v_total<>39 THEN
        RAISE EXCEPTION 'Expected 7 custom/valid and 39 total indexes; got %/%/%',
            v_extra,v_valid,v_total;
    END IF;
END;
$$;

COMMIT;

SELECT schemaname,tablename,indexname,indexdef
FROM pg_indexes
WHERE schemaname IN ('accounts','catalog','warehouse','sales','marketing','reporting')
  AND indexname IN (
    'idx_addresses_user','idx_products_category_product','idx_products_brand_product',
    'idx_orders_user_created','idx_orders_status_created',
    'idx_order_status_history_order_created','idx_stock_receipts_supplier_created'
  )
ORDER BY schemaname,tablename,indexname;
