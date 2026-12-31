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

## 5. Trạng thái Verification Live Deployment

*(Mục này được cập nhật trực tiếp ngay sau khi deploy & kiểm thử URL thật trên Vercel.)*
