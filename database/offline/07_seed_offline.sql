-- LUCID_Lite | Sanitized Synthetic Offline Seed (PostgreSQL 17.12 Local Only)
-- CHI CHAY TREN DATABASE CUC BO RIENG (lucid_lite_offline, cong 5433).
-- Khong chua PII that, khong chua bcrypt hash goc tu database/reference/private/.
-- Du du lieu nghiep vu de kiem thu CRUD & dat 37/37 PASS tren 08_integrity_audit.sql:
-- 33 users (1 ADMIN, 2 STAFF, 30 CUSTOMER), 30 addresses, 6 categories, 4 brands,
-- 5 colors, 4 sizes, 24 core products, 96 SKUs, 3 suppliers, 3 POSTED receipts,
-- 6 vouchers, 90 orders (50 COMPLETED, 10 PENDING, 10 CONFIRMED, 10 SHIPPING, 10 CANCELLED),
-- 25 reviews (created_at >= completed_at), 30 carts / 20 cart items.

BEGIN;

-- Guard: chi chay tren database rong chua co san pham
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM catalog.products LIMIT 1) THEN
        RAISE EXCEPTION 'Offline seed aborted: catalog.products already contains rows.';
    END IF;
END;
$$;

-- 1. 33 Synthetic Users (khong dung hash that, khoa dang nhap; dung 3 tai khoan demo rieng de login)
INSERT INTO accounts.users (email, password_hash, full_name, phone, role, is_active, created_at)
VALUES
    ('admin.offline@lucid.example.invalid', 'SYNTHETIC_OFFLINE_SEED_LOCKED_01', 'Quản trị hệ thống mẫu', '0900100001', 'ADMIN', TRUE, clock_timestamp() - INTERVAL '45 days'),
    ('staff1.offline@lucid.example.invalid', 'SYNTHETIC_OFFLINE_SEED_LOCKED_02', 'Nhân viên kho mẫu 1', '0900100002', 'STAFF', TRUE, clock_timestamp() - INTERVAL '44 days'),
    ('staff2.offline@lucid.example.invalid', 'SYNTHETIC_OFFLINE_SEED_LOCKED_03', 'Nhân viên vận hành mẫu 2', '0900100003', 'STAFF', TRUE, clock_timestamp() - INTERVAL '43 days');

INSERT INTO accounts.users (email, password_hash, full_name, phone, role, is_active, created_at)
SELECT
    format('customer%s.offline@lucid.example.invalid', lpad(i::text, 2, '0')),
    format('SYNTHETIC_OFFLINE_SEED_LOCKED_%s', lpad((i + 3)::text, 2, '0')),
    format('Khách hàng mẫu %s', lpad(i::text, 2, '0')),
    format('0900200%s', lpad(i::text, 3, '0')),
    'CUSTOMER',
    TRUE,
    clock_timestamp() - ((42 - i) || ' days')::interval
FROM generate_series(1, 30) AS i;

INSERT INTO accounts.addresses (user_id, recipient_name, recipient_phone, address_text)
SELECT
    u.user_id,
    u.full_name,
    u.phone,
    format('Số %s Đường Tối Giản, Quận %s, TP. Hồ Chí Minh', 10 + rn, ((rn - 1) % 10) + 1)
FROM (
    SELECT user_id, full_name, phone, row_number() OVER (ORDER BY user_id) AS rn
    FROM accounts.users
    WHERE role = 'CUSTOMER'
) AS u;

-- 2. Catalog Taxonomies
INSERT INTO catalog.categories (name) VALUES
    ('Áo thun'),
    ('Áo sơ mi'),
    ('Áo khoác'),
    ('Quần dài'),
    ('Quần short'),
    ('Váy và đầm');

INSERT INTO catalog.brands (name) VALUES
    ('LUCID Essentials'),
    ('LUCID Studio'),
    ('LUCID Form'),
    ('LUCID Weekend');

INSERT INTO catalog.colors (name, hex_code) VALUES
    ('Đen', '#181818'),
    ('Trắng', '#F5F4F0'),
    ('Be', '#D6C4A7'),
    ('Xanh navy', '#26354C'),
    ('Nâu', '#80634D');

INSERT INTO catalog.sizes (size_code) VALUES ('S'), ('M'), ('L'), ('XL');

-- 3. 24 Core Fashion Products (khop dung ten/slug/category/brand/gender voi Supabase)
WITH p_spec(cat_name, brand_name, name, slug, gender, description) AS (
    VALUES
    ('Áo thun', 'LUCID Essentials', 'Áo thun Cotton Essential', 'ao-thun-cotton-essential', 'UNISEX', 'Áo thun cotton dáng cơ bản, thoáng mát tối giản.'),
    ('Áo thun', 'LUCID Weekend',    'Áo thun Relaxed Fit',      'ao-thun-relaxed-fit',      'MEN',    'Phom rộng hiện đại, chất cotton định lượng cao.'),
    ('Áo thun', 'LUCID Form',       'Áo thun Ribbed',           'ao-thun-ribbed',           'WOMEN',  'Chất gân mềm mịn tôn dáng thanh lịch.'),
    ('Áo thun', 'LUCID Studio',     'Áo thun Minimal Crew',     'ao-thun-minimal-crew',     'UNISEX', 'Cổ tròn tối giản, dễ phối nhiều lớp trang phục.'),
    ('Áo sơ mi', 'LUCID Essentials','Áo sơ mi Linen Classic',   'ao-so-mi-linen-classic',   'UNISEX', 'Chất vải linen tự nhiên nhẹ nhàng cho mọi mùa.'),
    ('Áo sơ mi', 'LUCID Form',      'Áo sơ mi Oxford',          'ao-so-mi-oxford',          'MEN',    'Dệt oxford đứng phom, phù hợp công sở và dạo phố.'),
    ('Áo sơ mi', 'LUCID Studio',    'Áo sơ mi Soft Drape',      'ao-so-mi-soft-drape',      'WOMEN',  'Độ rủ mềm mại, đường cắt tinh gọn thanh thoát.'),
    ('Áo sơ mi', 'LUCID Weekend',   'Áo sơ mi Weekend Stripe',  'ao-so-mi-weekend-stripe',  'UNISEX', 'Họa tiết kẻ sọc nhẹ cho cuối tuần năng động.'),
    ('Áo khoác', 'LUCID Weekend',   'Áo khoác Urban Light',     'ao-khoac-urban-light',     'UNISEX', 'Áo khoác nhẹ chắn gió, thiết kế tối giản đô thị.'),
    ('Áo khoác', 'LUCID Form',      'Áo khoác Structured',      'ao-khoac-structured',      'MEN',    'Phom dáng kiến trúc chuẩn mực, đường may sắc nét.'),
    ('Áo khoác', 'LUCID Studio',    'Áo khoác Cropped',         'ao-khoac-cropped',         'WOMEN',  'Dáng lửng cân đối tỷ lệ cơ thể hiện đại.'),
    ('Áo khoác', 'LUCID Essentials','Áo khoác Cotton Work',     'ao-khoac-cotton-work',     'UNISEX', 'Chất cotton dày dặn bền bỉ, túi hộp tiện dụng.'),
    ('Quần dài', 'LUCID Form',      'Quần dài Straight Chino',  'quan-dai-straight-chino',  'MEN',    'Quần chino ống đứng chuẩn chỉnh, dễ phối sơ mi.'),
    ('Quần dài', 'LUCID Studio',    'Quần dài Wide Leg',        'quan-dai-wide-leg',        'WOMEN',  'Quần ống rộng thanh lịch, chất liệu thoáng nhẹ.'),
    ('Quần dài', 'LUCID Weekend',   'Quần dài Daily Denim',     'quan-dai-daily-denim',     'UNISEX', 'Denim mềm mặc hằng ngày, gam màu bền đẹp.'),
    ('Quần dài', 'LUCID Essentials','Quần dài Tapered',         'quan-dai-tapered',         'MEN',    'Ống thuôn gọn gàng mang lại diện mạo chỉn chu.'),
    ('Quần short', 'LUCID Essentials','Quần short Cotton',      'quan-short-cotton',        'UNISEX', 'Quần short cotton êm ái, cạp co giãn tinh tế.'),
    ('Quần short', 'LUCID Weekend', 'Quần short Utility',       'quan-short-utility',       'MEN',    'Túi hộp tối giản, phù hợp dã ngoại cuối tuần.'),
    ('Quần short', 'LUCID Studio',  'Quần short Linen',         'quan-short-linen',         'WOMEN',  'Vải linen thoáng mát, phom gọn thanh lịch.'),
    ('Quần short', 'LUCID Form',    'Quần short Pleated',       'quan-short-pleated',       'UNISEX', 'Xếp ly trước tinh xảo, nâng tầm phong cách.'),
    ('Váy và đầm', 'LUCID Studio',  'Đầm Minimal Midi',         'dam-minimal-midi',         'WOMEN',  'Đầm midi dáng suông tinh giản, tôn nét hiện đại.'),
    ('Váy và đầm', 'LUCID Essentials','Váy Daily A-line',       'vay-daily-a-line',         'WOMEN',  'Chân váy chữ A cân đối, dễ mặc mỗi ngày.'),
    ('Váy và đầm', 'LUCID Weekend', 'Đầm Linen Summer',         'dam-linen-summer',         'WOMEN',  'Đầm linen mùa hè nhẹ nhàng, thoáng khí tự nhiên.'),
    ('Váy và đầm', 'LUCID Form',    'Váy Structured Pleat',     'vay-structured-pleat',     'WOMEN',  'Xếp ly giữ nếp tốt, đường may tỉ mỉ sắc nét.')
)
INSERT INTO catalog.products (category_id, brand_id, name, slug, description, gender, is_active)
SELECT c.category_id, b.brand_id, s.name, s.slug, s.description, s.gender, TRUE
FROM p_spec s
JOIN catalog.categories c ON c.name = s.cat_name
JOIN catalog.brands b ON b.name = s.brand_name;

-- 4. 96 SKU Variants (4 SKU / san pham: 2 mau x 2 size; trigger tu tao 96 dong inventory = 0)
DO $$
DECLARE
    v_p RECORD;
    v_colors BIGINT[];
    v_sizes BIGINT[];
    v_idx INTEGER := 0;
    v_c1 BIGINT;
    v_c2 BIGINT;
    v_s1 BIGINT;
    v_s2 BIGINT;
    v_base_price NUMERIC(14,0);
BEGIN
    SELECT array_agg(color_id ORDER BY color_id) INTO v_colors FROM catalog.colors;
    SELECT array_agg(size_id ORDER BY size_id) INTO v_sizes FROM catalog.sizes;

    FOR v_p IN SELECT product_id, category_id FROM catalog.products ORDER BY product_id LOOP
        v_idx := v_idx + 1;
        v_c1 := v_colors[((v_idx - 1) % array_length(v_colors, 1)) + 1];
        v_c2 := v_colors[(v_idx % array_length(v_colors, 1)) + 1];
        v_s1 := v_sizes[1 + ((v_idx - 1) % 2)];
        v_s2 := v_sizes[3 + ((v_idx - 1) % 2)];
        v_base_price := 249000 + ((v_idx % 6) * 120000);

        INSERT INTO catalog.product_variants (product_id, color_id, size_id, sku, selling_price, is_active)
        VALUES
            (v_p.product_id, v_c1, v_s1, format('LITE-%s-C1-S1', lpad(v_idx::text, 3, '0')), v_base_price, TRUE),
            (v_p.product_id, v_c1, v_s2, format('LITE-%s-C1-S2', lpad(v_idx::text, 3, '0')), v_base_price, TRUE),
            (v_p.product_id, v_c2, v_s1, format('LITE-%s-C2-S1', lpad(v_idx::text, 3, '0')), v_base_price + 20000, TRUE),
            (v_p.product_id, v_c2, v_s2, format('LITE-%s-C2-S2', lpad(v_idx::text, 3, '0')), v_base_price + 20000, TRUE);
    END LOOP;
END;
$$;

-- 5. 3 Suppliers & 3 POSTED Stock Receipts (chay qua sp_post_receipt that, de lai 3 SKU ton=0 va 5 SKU ton<=5)
INSERT INTO warehouse.suppliers (name, phone, email, address_text, is_active) VALUES
    ('Nhà cung cấp mẫu 1', '0283000001', 'supplier1@lucid.example.invalid', 'KCN Tân Bình, TP.HCM', TRUE),
    ('Nhà cung cấp mẫu 2', '0283000002', 'supplier2@lucid.example.invalid', 'Quận 7, TP.HCM', TRUE),
    ('Nhà cung cấp mẫu 3', '0243000003', 'supplier3@lucid.example.invalid', 'Quận Long Biên, Hà Nội', TRUE);

DO $$
DECLARE
    v_staff BIGINT;
    v_sup BIGINT[];
    v_rec BIGINT;
    v_v RECORD;
    v_qty INTEGER;
    v_n INTEGER := 0;
BEGIN
    SELECT user_id INTO STRICT v_staff FROM accounts.users WHERE role = 'STAFF' ORDER BY user_id LIMIT 1;
    SELECT array_agg(supplier_id ORDER BY supplier_id) INTO v_sup FROM warehouse.suppliers;

    FOR v_i IN 1..3 LOOP
        INSERT INTO warehouse.stock_receipts (supplier_id, created_by, note, created_at)
        VALUES (v_sup[v_i], v_staff, format('Phiếu nhập đầu kỳ mẫu #%s', v_i), clock_timestamp() - ((35 - v_i) || ' days')::interval)
        RETURNING receipt_id INTO v_rec;

        v_n := 0;
        FOR v_v IN SELECT variant_id, selling_price FROM catalog.product_variants ORDER BY variant_id LOOP
            v_n := v_n + 1;
            -- 3 SKU cuoi (94, 95, 96) giu ton = 0 de demo out_of_stock trong vw_low_stock
            IF v_n <= 93 AND ((v_n - 1) % 3) + 1 = v_i THEN
                v_qty := CASE WHEN v_n BETWEEN 89 AND 93 THEN 4 ELSE 36 END;
                INSERT INTO warehouse.stock_receipt_items (receipt_id, variant_id, quantity, unit_cost)
                VALUES (v_rec, v_v.variant_id, v_qty, trunc(v_v.selling_price * 0.55));
            END IF;
        END LOOP;

        CALL warehouse.sp_post_receipt(v_staff, v_rec);
    END LOOP;
END;
$$;

-- 6. 6 Vouchers
INSERT INTO marketing.vouchers (code, discount_amount, min_order_amount, starts_at, ends_at, is_active) VALUES
    ('LITE10',     10000, 100000, clock_timestamp() - INTERVAL '60 days', clock_timestamp() + INTERVAL '60 days', TRUE),
    ('LITE20',     20000, 200000, clock_timestamp() - INTERVAL '60 days', clock_timestamp() + INTERVAL '60 days', TRUE),
    ('LITE50',     50000, 500000, clock_timestamp() - INTERVAL '60 days', clock_timestamp() + INTERVAL '60 days', TRUE),
    ('EXPIRED10',  10000, 100000, clock_timestamp() - INTERVAL '20 days', clock_timestamp() - INTERVAL '2 days',  TRUE),
    ('FUTURE30',   30000, 300000, clock_timestamp() + INTERVAL '5 days',  clock_timestamp() + INTERVAL '45 days', TRUE),
    ('DISABLED20', 20000, 200000, clock_timestamp() - INTERVAL '10 days', clock_timestamp() + INTERVAL '30 days', FALSE);

-- 7. 90 Orders qua sp_upsert_cart_item + sp_checkout + sp_change_order_status
--    (50 COMPLETED, 10 PENDING, 10 CONFIRMED, 10 SHIPPING, 10 CANCELLED) + 25 Reviews + 20 Cart Items
DO $$
DECLARE
    v_customers BIGINT[];
    v_addrs BIGINT[];
    v_skus BIGINT[];
    v_staff BIGINT;
    v_uid BIGINT;
    v_aid BIGINT;
    v_oid BIGINT;
    v_item BIGINT;
    v_sku1 BIGINT;
    v_sku2 BIGINT;
    v_vcode TEXT;
    v_i INTEGER;
    v_rev_count INTEGER := 0;
BEGIN
    SELECT user_id INTO STRICT v_staff FROM accounts.users WHERE role = 'STAFF' ORDER BY user_id LIMIT 1;
    SELECT array_agg(u.user_id ORDER BY u.user_id), array_agg(a.address_id ORDER BY u.user_id)
    INTO v_customers, v_addrs
    FROM accounts.users u
    JOIN accounts.addresses a ON a.user_id = u.user_id
    WHERE u.role = 'CUSTOMER';

    SELECT array_agg(variant_id ORDER BY variant_id)
    INTO v_skus
    FROM catalog.product_variants
    WHERE variant_id IN (SELECT variant_id FROM warehouse.inventory WHERE stock_quantity >= 20);

    FOR v_i IN 1..90 LOOP
        v_uid := v_customers[((v_i - 1) % array_length(v_customers, 1)) + 1];
        v_aid := v_addrs[((v_i - 1) % array_length(v_addrs, 1)) + 1];
        v_sku1 := v_skus[((v_i - 1) % array_length(v_skus, 1)) + 1];
        v_sku2 := v_skus[((v_i + 11) % array_length(v_skus, 1)) + 1];
        v_vcode := CASE WHEN v_i % 4 = 0 THEN 'LITE20' WHEN v_i % 7 = 0 THEN 'LITE10' ELSE NULL END;

        CALL sales.sp_upsert_cart_item(v_uid, v_sku1, 1 + (v_i % 2));
        CALL sales.sp_upsert_cart_item(v_uid, v_sku2, 1);
        CALL sales.sp_checkout(v_uid, v_aid, v_vcode, v_oid);

        IF v_i <= 50 THEN
            CALL sales.sp_change_order_status(v_staff, v_oid, 'CONFIRMED');
            CALL sales.sp_change_order_status(v_staff, v_oid, 'SHIPPING');
            CALL sales.sp_change_order_status(v_staff, v_oid, 'COMPLETED');
            IF v_rev_count < 25 THEN
                SELECT order_item_id INTO STRICT v_item FROM sales.order_items WHERE order_id = v_oid ORDER BY order_item_id LIMIT 1;
                INSERT INTO sales.reviews (order_item_id, rating, content, created_at)
                VALUES (v_item, 4 + (v_rev_count % 2), 'Chất liệu đẹp, đường may gọn gàng, đúng phom LUCID.', clock_timestamp() + INTERVAL '1 second');
                v_rev_count := v_rev_count + 1;
            END IF;
        ELSIF v_i <= 60 THEN
            CALL sales.sp_change_order_status(v_staff, v_oid, 'CONFIRMED');
        ELSIF v_i <= 70 THEN
            CALL sales.sp_change_order_status(v_staff, v_oid, 'CONFIRMED');
            CALL sales.sp_change_order_status(v_staff, v_oid, 'SHIPPING');
        ELSIF v_i <= 80 THEN
            CALL sales.sp_change_order_status(v_uid, v_oid, 'CANCELLED');
        END IF;
        -- v_i 81..90 giu nguyen PENDING
    END LOOP;

    -- Them 20 dong gio hang mau cho 20 khach hang dau tien
    FOR v_i IN 1..20 LOOP
        CALL sales.sp_upsert_cart_item(v_customers[v_i], v_skus[v_i], 1);
    END LOOP;
END;
$$;

-- Rai ngay hoan thanh cua 50 don COMPLETED trong 25 ngay gan nhat de bieu do doanh thu dep
-- van dam bao moi timestamp created_at <= history <= completed_at <= review.created_at!
WITH completed_ranked AS (
    SELECT order_id,
           ((row_number() OVER (ORDER BY order_id) - 1) % 25) AS days_ago
    FROM sales.orders
    WHERE status = 'COMPLETED'
),
shifted AS (
    UPDATE sales.orders o
    SET created_at   = o.created_at   - (c.days_ago || ' days')::interval,
        completed_at = o.completed_at - (c.days_ago || ' days')::interval
    FROM completed_ranked c
    WHERE o.order_id = c.order_id
    RETURNING o.order_id, c.days_ago
),
shift_hist AS (
    UPDATE sales.order_status_history h
    SET created_at = h.created_at - (s.days_ago || ' days')::interval
    FROM shifted s
    WHERE h.order_id = s.order_id
    RETURNING h.order_id
)
UPDATE sales.reviews r
SET created_at = o.completed_at + INTERVAL '5 minutes'
FROM sales.order_items oi
JOIN sales.orders o ON o.order_id = oi.order_id
WHERE r.order_item_id = oi.order_item_id;

COMMIT;
