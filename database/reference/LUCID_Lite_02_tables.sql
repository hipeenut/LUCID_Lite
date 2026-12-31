-- LUCID_Lite | 02_tables.sql
-- PostgreSQL 17 | 20 bang nghiep vu | 6 schema (reporting chua co bang)
-- Chay MOT LAN trong SQL Editor cua project lucid-lite.
-- Dieu kien: accounts, catalog, warehouse, sales, marketing, reporting da ton tai.
-- Khong chay tren project LUCID cu. Khong co DROP/DELETE hay du lieu mau.
-- Tat ca tien te la VND, so nguyen. FK mac dinh NO ACTION.

BEGIN;

-- ============================================================
-- 1. ACCOUNTS (2)
-- ============================================================
CREATE TABLE accounts.users (
    user_id       BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    email         TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL CHECK (btrim(password_hash) <> ''),
    full_name     TEXT NOT NULL CHECK (btrim(full_name) <> ''),
    phone         VARCHAR(20),
    role          VARCHAR(10) NOT NULL DEFAULT 'CUSTOMER'
                  CHECK (role IN ('ADMIN', 'STAFF', 'CUSTOMER')),
    is_active     BOOLEAN NOT NULL DEFAULT TRUE,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT ck_users_email_normalized
        CHECK (email = lower(btrim(email)) AND btrim(email) <> '')
);

CREATE TABLE accounts.addresses (
    address_id      BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id         BIGINT NOT NULL REFERENCES accounts.users(user_id),
    recipient_name  TEXT NOT NULL CHECK (btrim(recipient_name) <> ''),
    recipient_phone VARCHAR(20) NOT NULL CHECK (btrim(recipient_phone) <> ''),
    address_text    TEXT NOT NULL CHECK (btrim(address_text) <> '')
);

-- ============================================================
-- 2. CATALOG (7)
-- ============================================================
CREATE TABLE catalog.categories (
    category_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name        TEXT NOT NULL UNIQUE CHECK (btrim(name) <> '')
);

CREATE TABLE catalog.brands (
    brand_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name     TEXT NOT NULL UNIQUE CHECK (btrim(name) <> '')
);

CREATE TABLE catalog.colors (
    color_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name     TEXT NOT NULL UNIQUE CHECK (btrim(name) <> ''),
    hex_code VARCHAR(7) CHECK (hex_code ~ '^#[0-9A-Fa-f]{6}$')
);

CREATE TABLE catalog.sizes (
    size_id   BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    size_code TEXT NOT NULL UNIQUE CHECK (btrim(size_code) <> '')
);

CREATE TABLE catalog.products (
    product_id  BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    category_id BIGINT NOT NULL REFERENCES catalog.categories(category_id),
    brand_id    BIGINT NOT NULL REFERENCES catalog.brands(brand_id),
    name        TEXT NOT NULL CHECK (btrim(name) <> ''),
    slug        TEXT NOT NULL UNIQUE
                CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
    description TEXT,
    gender      VARCHAR(10) NOT NULL
                CHECK (gender IN ('MEN', 'WOMEN', 'UNISEX')),
    is_active   BOOLEAN NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE catalog.product_variants (
    variant_id    BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    product_id    BIGINT NOT NULL REFERENCES catalog.products(product_id),
    color_id      BIGINT NOT NULL REFERENCES catalog.colors(color_id),
    size_id       BIGINT NOT NULL REFERENCES catalog.sizes(size_id),
    sku           TEXT NOT NULL UNIQUE CHECK (btrim(sku) <> ''),
    selling_price NUMERIC(14,0) NOT NULL CHECK (selling_price > 0),
    is_active     BOOLEAN NOT NULL DEFAULT TRUE,
    CONSTRAINT uq_variant_product_color_size UNIQUE (product_id, color_id, size_id)
);

CREATE TABLE catalog.product_images (
    image_id   BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    product_id BIGINT NOT NULL REFERENCES catalog.products(product_id),
    object_key TEXT NOT NULL CHECK (btrim(object_key) <> ''),
    alt_text   TEXT,
    sort_order INTEGER NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
    CONSTRAINT uq_product_image_object UNIQUE (product_id, object_key)
);

-- ============================================================
-- 3. WAREHOUSE (4)
-- ============================================================
CREATE TABLE warehouse.suppliers (
    supplier_id  BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name         TEXT NOT NULL CHECK (btrim(name) <> ''),
    phone        VARCHAR(20),
    email        TEXT,
    address_text TEXT,
    is_active    BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE warehouse.inventory (
    variant_id     BIGINT PRIMARY KEY REFERENCES catalog.product_variants(variant_id),
    stock_quantity INTEGER NOT NULL DEFAULT 0 CHECK (stock_quantity >= 0)
);

CREATE TABLE warehouse.stock_receipts (
    receipt_id  BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    supplier_id BIGINT NOT NULL REFERENCES warehouse.suppliers(supplier_id),
    created_by  BIGINT NOT NULL REFERENCES accounts.users(user_id),
    status      VARCHAR(10) NOT NULL DEFAULT 'DRAFT'
                CHECK (status IN ('DRAFT', 'POSTED')),
    note        TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    posted_at   TIMESTAMPTZ,
    CONSTRAINT ck_receipt_posted_at CHECK (
        (status = 'DRAFT' AND posted_at IS NULL)
        OR (status = 'POSTED' AND posted_at IS NOT NULL
                              AND posted_at >= created_at)
    )
);

CREATE TABLE warehouse.stock_receipt_items (
    receipt_id BIGINT NOT NULL REFERENCES warehouse.stock_receipts(receipt_id),
    variant_id BIGINT NOT NULL REFERENCES catalog.product_variants(variant_id),
    quantity   INTEGER NOT NULL CHECK (quantity > 0),
    unit_cost  NUMERIC(14,0) NOT NULL CHECK (unit_cost >= 0),
    PRIMARY KEY (receipt_id, variant_id)
);

-- ============================================================
-- 4. MARKETING (1) - tao truoc orders vi co khoa ngoai
-- ============================================================
CREATE TABLE marketing.vouchers (
    voucher_id       BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    code             TEXT NOT NULL UNIQUE
                     CHECK (code ~ '^[A-Z0-9][A-Z0-9_-]*$'),
    discount_amount  NUMERIC(14,0) NOT NULL CHECK (discount_amount > 0),
    min_order_amount NUMERIC(14,0) NOT NULL DEFAULT 0 CHECK (min_order_amount >= 0),
    starts_at        TIMESTAMPTZ NOT NULL,
    ends_at          TIMESTAMPTZ NOT NULL,
    is_active        BOOLEAN NOT NULL DEFAULT TRUE,
    CONSTRAINT ck_voucher_validity CHECK (ends_at > starts_at)
);

-- ============================================================
-- 5. SALES (6)
-- ============================================================
CREATE TABLE sales.carts (
    cart_id    BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id    BIGINT NOT NULL UNIQUE REFERENCES accounts.users(user_id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE sales.cart_items (
    cart_id    BIGINT NOT NULL REFERENCES sales.carts(cart_id) ON DELETE CASCADE,
    variant_id BIGINT NOT NULL REFERENCES catalog.product_variants(variant_id),
    quantity   INTEGER NOT NULL CHECK (quantity > 0),
    PRIMARY KEY (cart_id, variant_id)
);

CREATE TABLE sales.orders (
    order_id        BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id         BIGINT NOT NULL REFERENCES accounts.users(user_id),
    voucher_id      BIGINT REFERENCES marketing.vouchers(voucher_id),
    -- Ban chup dia chi giao hang tai thoi diem dat don.
    recipient_name  TEXT NOT NULL CHECK (btrim(recipient_name) <> ''),
    recipient_phone VARCHAR(20) NOT NULL CHECK (btrim(recipient_phone) <> ''),
    shipping_address TEXT NOT NULL CHECK (btrim(shipping_address) <> ''),
    shipping_fee    NUMERIC(14,0) NOT NULL DEFAULT 30000 CHECK (shipping_fee >= 0),
    -- So tien giam thuc te, khong thay doi khi voucher doi.
    discount_amount NUMERIC(14,0) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
    status          VARCHAR(10) NOT NULL DEFAULT 'PENDING'
                    CHECK (status IN ('PENDING', 'CONFIRMED', 'SHIPPING',
                                      'COMPLETED', 'CANCELLED')),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    -- COMPLETED chi khi da giao va xac nhan thu COD.
    completed_at    TIMESTAMPTZ,
    CONSTRAINT ck_order_voucher_discount CHECK (
        (voucher_id IS NULL AND discount_amount = 0)
        OR (voucher_id IS NOT NULL AND discount_amount > 0)
    ),
    CONSTRAINT ck_order_completed_at CHECK (
        (status = 'COMPLETED' AND completed_at IS NOT NULL
                              AND completed_at >= created_at)
        OR (status <> 'COMPLETED' AND completed_at IS NULL)
    )
);

CREATE TABLE sales.order_items (
    order_item_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    order_id      BIGINT NOT NULL REFERENCES sales.orders(order_id),
    variant_id    BIGINT NOT NULL REFERENCES catalog.product_variants(variant_id),
    quantity      INTEGER NOT NULL CHECK (quantity > 0),
    -- Don gia tai thoi diem mua, khong lay lai gia hien tai.
    unit_price    NUMERIC(14,0) NOT NULL CHECK (unit_price > 0),
    CONSTRAINT uq_order_variant UNIQUE (order_id, variant_id)
);

CREATE TABLE sales.order_status_history (
    history_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    order_id   BIGINT NOT NULL REFERENCES sales.orders(order_id),
    old_status VARCHAR(10)
               CHECK (old_status IN ('PENDING', 'CONFIRMED', 'SHIPPING',
                                     'COMPLETED', 'CANCELLED')),
    new_status VARCHAR(10) NOT NULL
               CHECK (new_status IN ('PENDING', 'CONFIRMED', 'SHIPPING',
                                     'COMPLETED', 'CANCELLED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT ck_history_status_change CHECK (
        (old_status IS NULL AND new_status = 'PENDING')
        OR (old_status IS NOT NULL AND old_status <> new_status)
    )
);

CREATE TABLE sales.reviews (
    -- Moi dong hang da mua toi da mot danh gia.
    order_item_id BIGINT PRIMARY KEY REFERENCES sales.order_items(order_item_id),
    rating        SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
    content       TEXT,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- REPORTING: chi chua View/Function o buoc sau; khong co bang vat ly.

-- ============================================================
-- 6. Bao ve mac dinh, chua cap quyen cho backend.
-- RLS chua co policy: SQL Editor (owner) van quan tri duoc;
-- role ung dung se duoc cap quyen/policy o buoc rieng.
-- Khong expose cac schema nay qua Data API.
-- ============================================================
REVOKE ALL ON SCHEMA accounts, catalog, warehouse, sales, marketing, reporting
    FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL TABLES IN SCHEMA accounts, catalog, warehouse, sales, marketing, reporting
    FROM PUBLIC, anon, authenticated;

ALTER TABLE accounts.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE accounts.addresses ENABLE ROW LEVEL SECURITY;
ALTER TABLE catalog.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE catalog.brands ENABLE ROW LEVEL SECURITY;
ALTER TABLE catalog.colors ENABLE ROW LEVEL SECURITY;
ALTER TABLE catalog.sizes ENABLE ROW LEVEL SECURITY;
ALTER TABLE catalog.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE catalog.product_variants ENABLE ROW LEVEL SECURITY;
ALTER TABLE catalog.product_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE warehouse.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE warehouse.inventory ENABLE ROW LEVEL SECURITY;
ALTER TABLE warehouse.stock_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE warehouse.stock_receipt_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketing.vouchers ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales.carts ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales.cart_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales.order_status_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales.reviews ENABLE ROW LEVEL SECURITY;

-- Kiem tra truoc COMMIT: dung 20 bang do script nay tao.
DO $$
DECLARE
    actual_count INTEGER;
BEGIN
    SELECT COUNT(*) INTO actual_count
    FROM information_schema.tables
    WHERE table_schema IN ('accounts','catalog','warehouse','sales','marketing','reporting')
      AND table_type = 'BASE TABLE';

    IF actual_count <> 20 THEN
        RAISE EXCEPTION 'Expected 20 business tables, found %', actual_count;
    END IF;
END;
$$;

COMMIT;

-- Kiem tra ket qua sau khi chay: 6 dong, tong 20 bang.
SELECT s.schema_name AS schema_name, COUNT(t.table_name) AS table_count
FROM (VALUES ('accounts'), ('catalog'), ('warehouse'), ('sales'),
             ('marketing'), ('reporting')) AS s(schema_name)
LEFT JOIN information_schema.tables t
    ON t.table_schema = s.schema_name AND t.table_type = 'BASE TABLE'
GROUP BY s.schema_name
ORDER BY s.schema_name;
