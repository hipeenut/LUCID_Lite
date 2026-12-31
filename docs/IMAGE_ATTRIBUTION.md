# Nguồn Ảnh Sản Phẩm (Owner Google Drive Assets) — LUCID_Lite

> **Ảnh hưởng đến Cơ sở dữ liệu:** **KHÔNG.** Không thêm cột, không thêm bảng, không thay đổi DDL/3NF. Bảng `catalog.product_images` giữ nguyên 5 cột gốc (`image_id`, `product_id`, `object_key`, `alt_text`, `sort_order`).

## Nguồn ảnh chính thức (Áp dụng đồng bộ cho cả 2 môi trường Online & Offline)
- **Nguồn:** Thư mục Google Drive **`images 01`** thuộc quyền sở hữu của chủ dự án (`https://drive.google.com/drive/folders/18KLV8gTgPC5Lyfy4htX6DLvUIQTi_OAj`).
- **Quy trình kiểm duyệt kỹ thuật:** Toàn bộ 24 ảnh gốc đại diện cho 6 danh mục (`Áo thun`, `Áo sơ mi`, `Áo khoác`, `Quần dài`, `Quần short`, `Váy và đầm`) đều được tải xuống, kiểm tra **magic bytes** thực tế (`JPEG`/`PNG`/`WebP`) trước khi đồng bộ:
  - **Môi trường Online (Supabase + Vercel):** Upload lên bucket Cloudflare R2 mới **`lucid-lite-images`** dưới prefix `lucid-lite/products/{product_id}/...` (xác minh `HeadObject` + `HTTP 200`, đã dọn sạch các file Unsplash cũ dưới cùng prefix).
  - **Môi trường Offline Local (`127.0.0.1:5433`):** Lưu bản sao cục bộ trong thư mục gitignored `server/local-uploads/media/lucid-lite/products/{product_id}/...` và phục vụ qua `STORAGE_DRIVER=local` (`/api/local-media/...`).
  - **Mở rộng 2.000 sản phẩm:** Các sản phẩm mở rộng (`lucid-lite-sp-0025` → `lucid-lite-sp-2000`) tái sử dụng tuần hoàn 4 `object_key` ảnh Drive của đúng danh mục tương ứng → 100% trong 2.000 sản phẩm đều hiển thị ảnh thật mà không nhân bản dung lượng lưu trữ R2/ổ cứng.

## Bảng ánh xạ 24 ảnh đại diện theo 6 danh mục

| Danh mục | Slug sản phẩm gốc | Google Drive File ID | Tên file gốc trên Drive |
|---|---|---|---|
| Áo thun | `ao-thun-cotton-essential` | `1-mFMPpQSxbEJqTCBKnThIDCXImzMzEHQ` | `Áo thun ESSENTIALS màu be tối giản.png` |
| Áo thun | `ao-thun-relaxed-fit` | `1tCn9tWdp3m4N2LBumh9iyASBXJoLylao` | `Áo thun Essentials đen tối giản.png` |
| Áo thun | `ao-thun-ribbed` | `1jBu6V7Pck5EA70mhCZv1nIlrUUtNjdyt` | `Áo thun trắng Essentials tối giản.png` |
| Áo thun | `ao-thun-minimal-crew` | `1RDBjd-EMsx1h5FGK0aznFFnUrea8BOw5` | `Áo thun ESSENTIALS xám than.png` |
| Áo sơ mi | `ao-so-mi-linen-classic` | `15JxrviHf-SlNwvssc1cL1JX4ZIroy4NL` | `imgi_31_ao-so-mi-nam-burberry-shefford-check.png` |
| Áo sơ mi | `ao-so-mi-oxford` | `1NGz-o7F538SZtsIvVP2ZVOQPFlz4E2xL` | `imgi_19_ao-so-mi-nam-carrera-jeans.png` |
| Áo sơ mi | `ao-so-mi-soft-drape` | `1jZKU9tbsgfB0dhm_m4B2sMnWJfQsc9Tp` | `imgi_136_ao-so-mi-dai-tay-tommy-hilfiger.jpg` |
| Áo sơ mi | `ao-so-mi-weekend-stripe` | `1n-VCcgPmDssK5r5Kzn8PcjNbcmm6BVPy` | `imgi_150_ao-so-mi-nam-burberry-nelson-charcoal.jpg` |
| Áo khoác | `ao-khoac-urban-light` | `1fPEVw-x-KhQA3WJEbCfSfYkvtRhCrpOT` | `imgi_138_ao-khoac-nam-adidas-adilenium.jpg` |
| Áo khoác | `ao-khoac-structured` | `1Vg9YrvEGtcAm9wX4TElhbKw6UTMoU-c_` | `imgi_156_ao-khoac-nam-burberry-military-padded-jacket.jpg` |
| Áo khoác | `ao-khoac-cropped` | `1Zonqsevz8DiwOLanL96gybu4Tp0-0ySG` | `imgi_26_ao-khoac-nu-lacoste-pleated-back-jacket.png` |
| Áo khoác | `ao-khoac-cotton-work` | `1d9gfHzkL5Rg1bX-GdZ9kajq99egrznin` | `imgi_161_ao-khoac-da-nam-calvin-klein.jpg` |
| Quần dài | `quan-dai-straight-chino` | `1aPbI9BNPWKdnXlEWVC3YSDZgPRZbZ5-m` | `imgi_18_quan-jean-nam-calvin-klein-skinny.png` |
| Quần dài | `quan-dai-wide-leg` | `1sOxPMsoEPXpzsF2eEY_eLLjrSuAmrHlx` | `imgi_218_quan-jean-carrera-jeans.jpg` |
| Quần dài | `quan-dai-daily-denim` | `14p2oZHEldJLvlKwy_pwLmjaLd29TSky7` | `quan-bo-amiri-suede-jeans-classic-blue.webp` |
| Quần dài | `quan-dai-tapered` | `1tEz4vEQqlmE1OAO-eez6vncMxlKrqlBT` | `quan-jean-nam-levi-s-511-slim-fit.webp` |
| Quần short | `quan-short-cotton` | `1-4rboB38DOczJKR4dyfDbPjbofxL7Tjj` | `imgi_154_quan-short-nam-dolce-gabbana.jpg` |
| Quần short | `quan-short-utility` | `16iA6xM6X-likGUZANxFu7jpX4uo89SmZ` | `imgi_159_quan-short-nam-lacoste-commuter-shorts.jpg` |
| Quần short | `quan-short-linen` | `1AJNvxxPXGQd8kOh6XoYamxBeC4OCOaby` | `quan-short-nam-stussy-bigstock-brown.webp` |
| Quần short | `quan-short-pleated` | `1xoOBXxs97KozWeMUmlHA8yLI35ovc2Rk` | `imgi_162_quan_short_train_essentials.jpg` |
| Váy và đầm | `dam-minimal-midi` | `1O4vZHonNFdoji-7ai5BnbXluJ6Bcydh6` | `imgi_16_vay-polo-mlb-monogram-one-piece.jpg` |
| Váy và đầm | `vay-daily-a-line` | `1oImJhXnOzWPn5kcK9gjw9sSyIfFamrbX` | `imgi_156_chan-vay-nu-le-coq-sportif.jpg` |
| Váy và đầm | `dam-linen-summer` | `1bsH4caD-uf3SYAPaifUPoW8B-0rneJkd` | `imgi_32_vay-the-thao-lacoste-tennis-dress.png` |
| Váy và đầm | `vay-structured-pleat` | `1sZ3x7W6B2N4d9qmYoP6lYHu_GCMWQdFB` | `chan-vay-versace-jean-couture-black.webp` |
