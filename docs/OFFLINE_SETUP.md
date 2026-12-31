# Hướng Dẫn Vận Hành 2 Môi Trường Song Song (Offline Local 100% & Online Internet) — LUCID_Lite

> Thiết kế dành riêng cho buổi bảo vệ đồ án: **tắt Wi-Fi hoàn toàn vẫn chạy mượt 100%** trên PostgreSQL 17.12 cục bộ (`127.0.0.1:5433`, **2.000 sản phẩm**), đồng thời giữ nguyên môi trường Online (Supabase + Cloudflare R2 + Vercel `https://lucid-lite.vercel.app`) và **tuyệt đối không chạm `lucid_uat` (cổng `5432`)**.

---

## 1. So sánh nhanh 2 môi trường

| Hạng mục | Môi trường 1: **Offline Local (Không cần mạng)** | Môi trường 2: **Online (Có Internet)** |
|---|---|---|
| **Web URL** | `http://localhost:5173` (chạy `npm run dev:offline`) | https://lucid-lite.vercel.app (hoặc `npm run dev`) |
| **PostgreSQL 17.12** | Máy cục bộ `127.0.0.1:5433` · DB `lucid_lite_offline` · data `%LOCALAPPDATA%\LUCID_Lite\pgdata` | Supabase Cloud `hgcpnppywvycxjzfxnqr` (`eu-west-1`, TLS `verify-full`) |
| **Cấu trúc CSDL** | **Giống 100%:** 6 schema, 20 bảng, 100 cột, 4 FN, 4 SP, 4 TG, 5 Views, 39 Index, 29 RLS Policies (`37/37 PASS`) | **Giống 100%:** 6 schema, 20 bảng, 100 cột, 4 FN, 4 SP, 4 TG, 5 Views, 39 Index, 29 RLS Policies (`37/37 PASS`) |
| **Số lượng dữ liệu** | **2.000 sản phẩm · 4.048 SKU · 2.000 ảnh Drive** · 90 đơn hàng · 36 tài khoản | **2.000 sản phẩm · 4.048 SKU · 2.000 ảnh Drive (R2)** · 90 đơn hàng · 36 tài khoản |
| **Kho ảnh sản phẩm** | `STORAGE_DRIVER=local` → ổ cứng `server/local-uploads/media/` (`/api/local-media/...`), **xem & upload/xóa ảnh mới không cần mạng** | `STORAGE_DRIVER=r2` → Cloudflare R2 bucket `lucid-lite-images` |
| **File cấu hình (ngoài git)** | `.env.offline` | `.env` (local) / Vercel Env Vars (production) |
| **Server trong pgAdmin 4** | `LUCID_Lite - Local Offline` | `LUCID_Lite - Supabase` |

---

## 2. Các lệnh điều khiển Môi trường Offline Local

```powershell
# Khởi tạo (lần đầu) hoặc khôi phục sạch toàn bộ DB offline (2.000 sản phẩm + 3 tài khoản demo + 24 ảnh Drive)
npm run pg:offline:init
npm run pg:offline:reset

# Bật / Tắt / Kiểm tra trạng thái PostgreSQL 17.12 cổng 5433
npm run pg:offline:start
npm run pg:offline:stop
npm run pg:offline:status

# Chạy toàn bộ Web + API ở chế độ 100% OFFLINE (tự bật PG 5433 + nạp .env.offline)
npm run dev:offline
```

> **Ghi chú:** Khi chạy `npm run dev:offline`, bạn có thể **tắt hoàn toàn Wi-Fi / ngắt mạng** và mở `http://localhost:5173`. Mọi thao tác Thêm / Sửa / Xóa trên web (kể cả upload/xóa ảnh sản phẩm) đều ghi trực tiếp vào PostgreSQL `127.0.0.1:5433` và ổ cứng local, đồng bộ tức thì với **pgAdmin 4**!

---

## 3. Đăng ký Server thứ 2 (`LUCID_Lite - Local Offline`) trong pgAdmin 4

1. Mở **pgAdmin 4** → nhấp chuột phải **Servers → Register → Server...**
2. Tab **General**:
   - **Name:** `LUCID_Lite - Local Offline`
3. Tab **Connection**:
   - **Host name/address:** `127.0.0.1`
   - **Port:** `5433` *(cổng riêng của LUCID_Lite, không đụng `5432`)*
   - **Maintenance database:** `lucid_lite_offline`
   - **Username:** `lucid_lite_backend`
   - **Password:** mở file `.env.offline` cục bộ trên máy bạn và copy giá trị ở dòng `OFFLINE_BACKEND_PASSWORD` (không chia sẻ ra ngoài).
4. Tab **Parameters**:
   - **SSL mode:** `disable` *(chỉ dùng cho loopback cục bộ `127.0.0.1`)*
5. Bấm **Test Connection** → **Save**.

Bây giờ trong pgAdmin 4 bạn có đúng **2 Server song song**:
- **Không có mạng / muốn thử nghiệm thoải mái:** mở `LUCID_Lite - Local Offline`
- **Có mạng / muốn đối chiếu production:** mở `LUCID_Lite - Supabase`

---

## 4. Đồng bộ 2.000 sản phẩm trên cả 2 môi trường (Đã hoàn tất)

Cả **Offline Local (`127.0.0.1:5433`)** và **Online (Supabase `lucid-lite` + Vercel `https://lucid-lite.vercel.app`)** đều đã có đủ **2.000 sản phẩm** (`4.048` SKU, `2.000` bản ghi ảnh gắn lặp tuần hoàn 24 ảnh Google Drive `images 01` đúng theo 6 danh mục, audit **37/37 PASS**, `EXPLAIN ANALYZE` trên Q2–Q6 dùng **`Index Scan`**).

Script idempotent [`database/offline/seed_expand_to_2000_products.sql`](../database/offline/seed_expand_to_2000_products.sql) vẫn được giữ lại để lệnh `npm run pg:offline:reset` tự tái tạo đủ 2.000 sản phẩm bất cứ khi nào bạn cần reset DB cục bộ.
