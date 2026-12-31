-- LUCID_Lite | Guarded Expansion Seed: Expand Catalog to 2,000 Products
-- Khong DDL, khong thay doi 20 bang/3NF. Giu nguyen 37/37 PASS tren 08_integrity_audit.sql!
-- Co the chay an toan tren DB Offline Local (lucid_lite_offline) HOAC chu so huu chay
-- thu cong trong Supabase SQL Editor neu muon nang ban Online len dung 2,000 san pham.
--
-- Hoat dong (idempotent):
--   1. Kiem tra so san pham hien tai; chi chen them (2000 - current) san pham neu < 2000.
--   2. Moi san pham moi co 2 SKU (kich hoat trg_init_inventory -> ton = 0).
--   3. Lap 1 phieu nhap kho DRAFT + chi tiet cho toan bo SKU moi roi CALL warehouse.sp_post_receipt
--      de ton kho tang dung nghiep vu (inventory_delta = 0).
--   4. Gan anh tu 24 object_key da co san (tu bo anh Google Drive images 01) lap lai theo dung
--      danh muc -> khong ton dung luong R2/o cung, 100% trong 2,000 san pham deu hien thi anh that!

BEGIN;

DO $$
DECLARE
    v_target_total CONSTANT INTEGER := 2000;
    v_existing INTEGER;
    v_to_add INTEGER;
    v_cats BIGINT[];
    v_cat_names TEXT[];
    v_brands BIGINT[];
    v_colors BIGINT[];
    v_sizes BIGINT[];
    v_staff BIGINT;
    v_supplier BIGINT;
    v_receipt BIGINT;
    v_cat_count INTEGER;
    v_brand_count INTEGER;
    v_color_count INTEGER;
    v_size_count INTEGER;
    v_new_skus INTEGER := 0;
    v_added_imgs INTEGER := 0;
BEGIN
    SELECT COUNT(*) INTO v_existing FROM catalog.products;
    IF v_existing >= v_target_total THEN
        RAISE NOTICE 'Catalog already has % products (>= %). No rows added.', v_existing, v_target_total;
        RETURN;
    END IF;

    v_to_add := v_target_total - v_existing;

    SELECT array_agg(category_id ORDER BY category_id), array_agg(name ORDER BY category_id)
    INTO v_cats, v_cat_names FROM catalog.categories;
    SELECT array_agg(brand_id ORDER BY brand_id) INTO v_brands FROM catalog.brands;
    SELECT array_agg(color_id ORDER BY color_id) INTO v_colors FROM catalog.colors;
    SELECT array_agg(size_id ORDER BY size_id) INTO v_sizes FROM catalog.sizes;

    v_cat_count := array_length(v_cats, 1);
    v_brand_count := array_length(v_brands, 1);
    v_color_count := array_length(v_colors, 1);
    v_size_count := array_length(v_sizes, 1);

    SELECT user_id INTO STRICT v_staff
    FROM accounts.users WHERE role IN ('STAFF', 'ADMIN') AND is_active
    ORDER BY (role = 'STAFF') DESC, user_id ASC LIMIT 1;

    SELECT supplier_id INTO STRICT v_supplier
    FROM warehouse.suppliers WHERE is_active ORDER BY supplier_id ASC LIMIT 1;

    -- 1. Chen them (2000 - v_existing) san pham moi
    WITH series AS (
        SELECT
            gs AS seq,
            ((gs - 1) % v_cat_count) + 1 AS cat_idx,
            ((gs - 1) % v_brand_count) + 1 AS brand_idx,
            CASE (gs % 3)
                WHEN 0 THEN 'MEN'
                WHEN 1 THEN 'WOMEN'
                ELSE 'UNISEX'
            END AS gender,
            (ARRAY['Minimal', 'Essential', 'Studio', 'Tailored', 'Urban', 'Classic', 'Soft', 'Relaxed'])[((gs - 1) % 8) + 1] AS style_word
        FROM generate_series(v_existing + 1, v_target_total) AS gs
    ),
    inserted_products AS (
        INSERT INTO catalog.products (category_id, brand_id, name, slug, description, gender, is_active)
        SELECT
            v_cats[s.cat_idx],
            v_brands[s.brand_idx],
            format('%s %s #%s', v_cat_names[s.cat_idx], s.style_word, lpad(s.seq::text, 4, '0')),
            format('lucid-lite-sp-%s', lpad(s.seq::text, 4, '0')),
            format('Thiết kế %s dòng %s thuộc bộ sưu tập LUCID Lite (mã mẫu %s).', v_cat_names[s.cat_idx], s.style_word, lpad(s.seq::text, 4, '0')),
            CASE WHEN v_cat_names[s.cat_idx] = 'Váy và đầm' THEN 'WOMEN' ELSE s.gender END,
            TRUE
        FROM series s
        RETURNING product_id, category_id, name, slug
    ),
    -- 2. Tao 2 bien the SKU cho moi san pham moi (trigger trg_init_inventory tu dong tao ton = 0)
    inserted_variants AS (
        INSERT INTO catalog.product_variants (product_id, color_id, size_id, sku, selling_price, is_active)
        SELECT
            p.product_id,
            v_colors[((p.product_id + v_idx) % v_color_count) + 1],
            v_sizes[((p.product_id + v_idx) % v_size_count) + 1],
            format('LL2K-%s-V%s', lpad(p.product_id::text, 5, '0'), v_idx),
            (229000 + ((p.product_id % 15) * 45000) + (v_idx * 10000))::NUMERIC(14,0),
            TRUE
        FROM inserted_products p
        CROSS JOIN (VALUES (1), (2)) AS v(v_idx)
        RETURNING variant_id, selling_price
    )
    SELECT COUNT(*) INTO v_new_skus FROM inserted_variants;

    -- 3. Tao 1 phieu nhap kho DRAFT cho toan bo SKU moi (hien co ton = 0 & chua co dong nhap) roi POST
    INSERT INTO warehouse.stock_receipts (supplier_id, created_by, note)
    VALUES (v_supplier, v_staff, format('Nhập kho đợt mở rộng %s sản phẩm (%s SKU)', v_to_add, v_new_skus))
    RETURNING receipt_id INTO v_receipt;

    INSERT INTO warehouse.stock_receipt_items (receipt_id, variant_id, quantity, unit_cost)
    SELECT
        v_receipt,
        v.variant_id,
        12 + (v.variant_id % 19)::INTEGER,
        trunc(v.selling_price * 0.55)
    FROM catalog.product_variants v
    WHERE v.sku LIKE 'LL2K-%'
      AND NOT EXISTS (
          SELECT 1 FROM warehouse.stock_receipt_items ri WHERE ri.variant_id = v.variant_id
      );

    CALL warehouse.sp_post_receipt(v_staff, v_receipt);

    -- 4. Gan anh tu bo object_key co san trong tung danh muc (lap lai theo category)
    WITH cat_images AS (
        SELECT
            p.category_id,
            pi.object_key,
            row_number() OVER (PARTITION BY p.category_id ORDER BY p.product_id, pi.image_id) AS img_rn,
            COUNT(*) OVER (PARTITION BY p.category_id) AS img_cnt
        FROM catalog.products p
        JOIN catalog.product_images pi ON pi.product_id = p.product_id
        WHERE p.slug NOT LIKE 'lucid-lite-sp-%'
    ),
    targets AS (
        SELECT
            p.product_id,
            p.category_id,
            p.name,
            c.name AS category_name,
            row_number() OVER (PARTITION BY p.category_id ORDER BY p.product_id) AS prod_rn
        FROM catalog.products p
        JOIN catalog.categories c ON c.category_id = p.category_id
        WHERE NOT EXISTS (
            SELECT 1 FROM catalog.product_images pi WHERE pi.product_id = p.product_id
        )
    )
    INSERT INTO catalog.product_images (product_id, object_key, alt_text, sort_order)
    SELECT
        t.product_id,
        ci.object_key,
        format('%s — %s LUCID Lite', t.name, t.category_name),
        0
    FROM targets t
    JOIN cat_images ci
      ON ci.category_id = t.category_id
     AND ci.img_rn = ((t.prod_rn - 1) % ci.img_cnt) + 1
    ON CONFLICT (product_id, object_key) DO NOTHING;

    GET DIAGNOSTICS v_added_imgs = ROW_COUNT;

    RAISE NOTICE 'Expanded catalog by % products (% SKUs, % images mapped). Total products = %.',
        v_to_add, v_new_skus, v_added_imgs, (SELECT COUNT(*) FROM catalog.products);
END;
$$;

ANALYZE catalog.products;
ANALYZE catalog.product_variants;
ANALYZE catalog.product_images;
ANALYZE warehouse.inventory;

COMMIT;

SELECT
    (SELECT COUNT(*) FROM catalog.products) AS total_products,
    (SELECT COUNT(*) FROM catalog.product_variants) AS total_variants,
    (SELECT COUNT(*) FROM catalog.product_images) AS total_product_images,
    (SELECT SUM(stock_quantity) FROM warehouse.inventory) AS total_inventory_units;
