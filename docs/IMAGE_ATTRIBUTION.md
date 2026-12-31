# Nguồn Ảnh Sản Phẩm & Bản Quyền (Image Attribution) — LUCID_Lite

> **Ảnh hưởng đến Cơ sở dữ liệu:** **KHÔNG.** Việc ghi nguồn được lưu hoàn toàn tại tài liệu này (`docs/IMAGE_ATTRIBUTION.md`) và mã nguồn script (`server/scripts/seed-r2-images.js`), **không thêm cột, không thêm bảng, không thay đổi DDL/3NF**. Bảng `catalog.product_images` giữ nguyên 5 cột (`image_id`, `product_id`, `object_key`, `alt_text`, `sort_order`), chỉ lưu khóa object thực tế trên Cloudflare R2 bucket riêng `lucid-lite-images` (`lucid-lite/products/<product_id>/<uuid>.jpg`).

## Giấy phép sử dụng
Toàn bộ 24 ảnh sản phẩm mẫu sử dụng ảnh thời trang từ **Unsplash** theo [Unsplash License](https://unsplash.com/license) (miễn phí sử dụng cho mục đích học thuật, phi thương mại và thương mại, không chứa logo/nhãn hiệu bảo hộ của thương hiệu thời trang bên thứ ba). Mỗi ảnh được tải về, kiểm tra **magic bytes** JPEG hợp lệ, upload lên bucket Cloudflare R2 riêng của đồ án (`lucid-lite-images`) và xác minh qua `HeadObject` trước khi ghi `object_key` vào `catalog.product_images`.

## Danh sách nguồn ảnh theo nhóm sản phẩm

| # | Nhóm danh mục LUCID_Lite | Mã ảnh Unsplash | Tác giả / Nguồn |
|---|---|---|---|
| 1 | Áo thun | `photo-1521572163474-6864f9cf17ab` | Parker Burchfield / Unsplash |
| 2 | Áo thun | `photo-1583743814966-8936f5b7be1a` | Faith Yarn / Unsplash |
| 3 | Áo thun | `photo-1618354691373-d851c5c3a990` | Ryan Hoffman / Unsplash |
| 4 | Áo thun | `photo-1576566588028-4147f3842f27` | Anomaly / Unsplash |
| 5 | Áo sơ mi | `photo-1596755094514-f87e34085b2c` | Nimble Made / Unsplash |
| 6 | Áo sơ mi | `photo-1602810318383-e386cc2a3ccf` | Nimble Made / Unsplash |
| 7 | Áo sơ mi | `photo-1598033129183-c4f50c736f10` | Nimble Made / Unsplash |
| 8 | Áo sơ mi | `photo-1562157873-818bc0726f68` | Keagan Henman / Unsplash |
| 9 | Áo khoác | `photo-1591047139829-d91aecb6caea` | Tobias Tullius / Unsplash |
| 10 | Áo khoác | `photo-1539533018447-63fcce2678e3` | Alexander Kovacs / Unsplash |
| 11 | Áo khoác | `photo-1551028719-00167b16eac5` | Lea Ochel / Unsplash |
| 12 | Áo khoác | `photo-1507679799987-c73779587ccf` | Hunters Race / Unsplash |
| 13 | Quần dài | `photo-1624378439575-d8705ad7ae80` | Matthew Moloney / Unsplash |
| 14 | Quần dài | `photo-1594633312681-425c7b97ccd1` | Laura Chouette / Unsplash |
| 15 | Quần dài | `photo-1542272604-787c3835535d` | Matthew Moloney / Unsplash |
| 16 | Quần dài | `photo-1473966968600-fa801b869a1a` | Waldemar / Unsplash |
| 17 | Quần short | `photo-1591195853828-11db59a44f6b` | Unsplash Community |
| 18 | Quần short | `photo-1552374196-1ab2a1c593e8` | Austin Wade / Unsplash |
| 19 | Quần short | `photo-1515886657613-9f3515b0c78f` | Dom Hill / Unsplash |
| 20 | Quần short | `photo-1578932750294-f5075e85f44a` | Charles Deluvio / Unsplash |
| 21 | Váy và đầm | `photo-1595777457583-95e059d581b8` | Tamara Bellis / Unsplash |
| 22 | Váy và đầm | `photo-1583496661160-fb5886a0aaaa` | Unsplash Community |
| 23 | Váy và đầm | `photo-1539008835657-9e8e9680c956` | Tamara Bellis / Unsplash |
| 24 | Váy và đầm | `photo-1485968579580-b6d095142e6e` | Averie Woodard / Unsplash |
