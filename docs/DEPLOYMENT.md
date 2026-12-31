# Báo Cáo Triển Khai GitHub & Vercel (Deployment Guide) — LUCID_Lite

> **Ngày cập nhật:** `2026-12-31`  
> **Kiến trúc triển khai:** **Single Vercel Project (Same-Origin)** — Vite Static SPA (`client/dist`) + Express 5 Serverless Function (`api/index.mjs`, Fluid Compute Node.js LTS, `maxDuration: 30s`).

---

## 1. Thông tin Repository GitHub

- **Repository URL:** `https://github.com/hipeenut/LUCID_Lite`
- **Visibility:** `PUBLIC` (theo xác nhận trực tiếp của chủ sở hữu)
- **Branch chính:** `main`
- **GitHub Actions CI:** [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) — tự động chạy `npm ci`, `npm run security:scan`, `npm run lint`, `npm run test:unit`, `npm run build` (không dùng secret DB production).
- **Bảo vệ bảo mật:** `.gitignore` chặn vĩnh viễn `.env*` (trừ `.env.example`), `database/reference/private/` (seed bcrypt gốc), chứng chỉ `.crt/.pem/.key`, raw dumps và logs; toàn bộ commit đều qua `npm run security:scan` với `0` phát hiện.

---

## 2. Thông tin Project Vercel

- **Team / Scope:** `Hailam1206` (`team_C2CaGLlIFRYY3L2x2Ey5fqxd`, gói Hobby)
- **Project Name:** `lucid-lite`
- **Project ID:** `prj_Sh2d3CuirJq3WjF0SLgnr1VfuQmr`
- **Linked GitHub Repo:** `hipeenut/LUCID_Lite` (`main`)
- **Project cũ không đụng tới:** `lucid-fashion-boutique`, `ngocson` (giữ nguyên 100%)
- **Cấu hình Build & Routing ([`vercel.json`](../vercel.json)):**
  - `installCommand`: `npm ci --include=dev` (đảm bảo cài đủ `vite` & `@tailwindcss/vite` khi `NODE_ENV=production`)
  - `buildCommand`: `npm run build`
  - `outputDirectory`: `client/dist`
  - `rewrites`:
    - `/api/(.*)` → `/api/index.mjs` (API không bị SPA nuốt)
    - `/((?!api/).*)` → `/index.html` (SPA deep link refresh)
  - Security headers: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `CSP` cho phép `img-src https:` và `connect-src 'self' https://*.r2.cloudflarestorage.com`, `Cache-Control: public, max-age=31536000, immutable` cho `/assets/(.*)`.

---

## 3. Biến môi trường trên Vercel (Chỉ liệt kê tên biến — KHÔNG ghi giá trị bí mật)

### Đã cấu hình sẵn trên Vercel (`Preview` & `Production` — biến không nhạy cảm)
| Tên biến | Kiểu | Mục đích |
|---|---|---|
| `NODE_ENV` | Plain | `production` |
| `DB_SSL_MODE` | Plain | `verify-full` (TLS bắt buộc, không dùng `rejectUnauthorized: false`) |
| `DB_SSL_CA_CERT` | Plain | Chứng chỉ public **Supabase Root 2021 CA** (PEM) cho serverless runtime |
| `DB_POOL_MAX` | Plain | `5` (pool nhỏ phù hợp serverless Fluid Compute) |
| `JWT_EXPIRES_IN` | Plain | `24h` |
| `COOKIE_SECURE` | Plain | `true` (cookie `HttpOnly; SameSite=Lax; Secure` trên HTTPS) |
| `R2_ACCOUNT_ID` | Plain | Account ID Cloudflare R2 |
| `R2_BUCKET` | Plain | `lucid-lite-images` (bucket mới độc lập) |
| `R2_PUBLIC_BASE_URL` | Plain | URL public CDN đọc ảnh của bucket `lucid-lite-images` |
| `R2_KEY_PREFIX` | Plain | `lucid-lite` |

### 4 Biến bí mật (Sensitive) chủ sở hữu nhập trực tiếp trên Vercel Dashboard
> Mở **Vercel Dashboard → Team `Hailam1206` → Project `lucid-lite` → Settings → Environment Variables**, chọn kiểu **Sensitive** cho cả **Preview** và **Production** (KHÔNG tạo biến `VITE_*` chứa secret):

1. `DATABASE_URL` — chuỗi kết nối **Transaction Pooler (cổng `6543`)** dùng role hạn chế `lucid_lite_backend.hgcpnppywvycxjzfxnqr`
2. `JWT_SECRET` — chuỗi ngẫu nhiên ≥ 32 ký tự hex
3. `R2_ACCESS_KEY_ID` — Access Key ID phạm vi bucket `lucid-lite-images`
4. `R2_SECRET_ACCESS_KEY` — Secret Access Key phạm vi bucket `lucid-lite-images`

---

## 4. Quy trình Cập nhật & Rollback

- **Cập nhật bình thường:** Commit trên branch mới → mở Pull Request để Vercel tạo Preview URL kiểm thử → merge vào `main` sau khi CI (`lint`, `security:scan`, `test:unit`, `build`) xanh.
- **Rollback nhanh:** Trong **Vercel Dashboard → `lucid-lite` → Deployments**, chọn bản deploy ổn định trước đó → **Instant Rollback** (không thay đổi dữ liệu trong Supabase hoặc ảnh trong R2).
- **Quản trị CSDL:** Không chạy auto-migration khi build; mọi thay đổi DDL/quyền phải được duyệt và chạy thủ công trong **Supabase SQL Editor**.

---

## 5. Trạng thái Verification Live Deployment (Đã kiểm chứng thực tế `2026-12-31`)

- **Production URL chính thức:** `https://lucid-lite.vercel.app`
- **Deployment ID đã kiểm chứng:** `dpl_HWhKEeThHZ8BY7Qf9SbVhGSCv5Bf` (`state: READY`, region `iad1`, commit `20e639cc004e38d915964c55dda7b99e696e66f6`)
- **Kết quả Production Smoke (không ghi bẩn dữ liệu):**
  - `GET /` → `HTTP 200` (Vite SPA bundle + 4 security headers: `Content-Security-Policy`, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`)
  - `GET /products/ao-thun-cotton-essential` (SPA deep link refresh) → `HTTP 200`
  - `GET /api/health` → `HTTP 200` (`{"status":"ok","service":"lucid-lite"}`)
  - `GET /api/ready` → `HTTP 200` (`{"status":"ready","service":"lucid-lite"}`, TLS `verify-full` dùng public Supabase Root 2021 CA PEM thành công trên Vercel Fluid Compute)
  - `GET /api/catalog/filters` → `HTTP 200` (`6` danh mục, `4` thương hiệu)
  - `GET /api/products?limit=24` → `HTTP 200` (`24/24` sản phẩm có URL ảnh R2 `https://pub-...r2.dev/lucid-lite/...`)
  - `GET /api/products/ao-thun-cotton-essential` → `HTTP 200` (`4` SKU, `1` ảnh R2, `2` đánh giá)
  - Đăng nhập HTTPS 3 tài khoản demo (`ADMIN`, `STAFF`, `CUSTOMER`) → `HTTP 200`, cookie xác thực có đủ cờ `HttpOnly; Secure; SameSite=Lax`
  - `GET /api/admin/dashboard` (ADMIN) → `HTTP 200` (`completed_orders=50`, `net_merchandise_revenue=89,005,000`, `shipping_collected=1,500,000`, `cod_collected=90,505,000`)
  - `GET /api/admin/users` (STAFF) → `HTTP 403` | `GET /api/admin/dashboard` (CUSTOMER) → `HTTP 403`
  - Playwright Chromium trên `https://lucid-lite.vercel.app/` (`1440×900`): **`0` console errors, `0` warnings, `8/8` ảnh R2 render thật (`naturalWidth > 0`), `overflow: false`**.

### Lưu ý & Hạn chế vận hành
- Dự án dùng dữ liệu tổng hợp (synthetic) cho đồ án học thuật; mật khẩu 3 tài khoản demo không công khai trong repo hay tài liệu.
- Khuyến nghị xóa 3 biến tạm `DEMO_*_PASSWORD` khỏi `.env` cục bộ trên máy sau khi đã hoàn tất kiểm thử (hệ thống chỉ lưu bcrypt hash trong `accounts.users`).
- Trên gói Hobby, Vercel Function chạy tại `iad1` trong khi Supabase ở `eu-west-1` nên độ trễ mỗi truy vấn đầu khoảng `200–400ms` (hoàn toàn trong giới hạn `maxDuration: 30s`).
