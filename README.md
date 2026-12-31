# LUCID_Lite — Website Bán Thời Trang (PostgreSQL 17 • Express • React • Cloudflare R2)

**LUCID_Lite** là phiên bản đồ án Cơ sở dữ liệu tinh gọn từ LUCID, theo phong cách **Luxury & Minimalism**, thanh toán **COD toàn quốc**, toàn bộ nghiệp vụ cốt lõi (tìm kiếm, voucher, giỏ hàng, checkout khóa tồn kho, chuyển trạng thái đơn, hoàn tồn, chốt phiếu nhập kho, báo cáo doanh thu) được thực thi trực tiếp qua các đối tượng PostgreSQL 17 (**6 schema · 20 bảng · 3NF · 4 Functions · 4 Procedures · 4 Triggers · 5 Views · 7 Custom Indexes · 29 RLS Policies**).

- **Live Demo (Vercel):** https://lucid-lite.vercel.app
- **Source Repository (GitHub):** https://github.com/hipeenut/LUCID_Lite

---

## 1. Kiến trúc hệ thống

```text
LUCID Lite/
├── api/index.mjs                 # Vercel Serverless entrypoint (export Express app)
├── server/                       # Backend Express 5 + pg (SQL tham số hóa, không ORM)
│   ├── src/
│   │   ├── config/               # Validation biến môi trường (không in secret)
│   │   ├── db/                   # pg.Pool TLS verify-full, không named prepared statement
│   │   ├── middleware/           # JWT HttpOnly cookie + live DB RBAC + CSRF + error mapper
│   │   ├── routes/               # Public catalog, Customer, Admin/Staff, Health/Ready
│   │   ├── services/             # Cloudflare R2 S3-compatible + kiểm tra magic bytes
│   │   └── utils/                # Logger ẩn bí mật, Zod v4 validators, SQLSTATE mapper
│   ├── scripts/                  # db-check, r2-check, bootstrap-demo-users, seed-r2-images, secret-scan
│   └── tests/                    # Unit tests & Integration/Concurrency tests
├── client/                       # Frontend React 19 + Vite + Tailwind CSS v4 (tiếng Việt / VND)
│   ├── src/                      # Storefront (khách hàng) + Admin/Staff Console
│   └── tests/                    # Frontend formatter & helper tests
├── database/
│   ├── reference/                # SQL lịch sử bước 2–10 (CHỈ ĐỌC, không replay)
│   ├── offline/                  # Script khởi tạo PostgreSQL 17.12 Local Offline & mở rộng 2.000 SP
│   ├── demo/                     # 8 kịch bản SQL tiếng Việt mở trực tiếp trong pgAdmin 4
│   └── evidence/                 # Bằng chứng thực thi SQL đã làm sạch (output/EXPLAIN/CSV)
├── docs/                         # Báo cáo MCP, API Contract, Tools Setup, SQL Defense Guide, Test & Deploy
├── vercel.json                   # Triển khai cùng origin: /api/* -> Serverless, SPA fallback
└── .env.example                  # Mẫu biến môi trường (chỉ placeholder)
```

---

## 2. Công nghệ sử dụng

- **Cơ sở dữ liệu:** PostgreSQL 17.12 trên Supabase (`lucid-lite`, ref `hgcpnppywvycxjzfxnqr`), truy vấn trực tiếp qua `pg` (parameterized `$1, $2...`).
- **Backend:** Node.js 22+ LTS (ESM), Express 5, `bcryptjs`, `jsonwebtoken`, `zod` v4, `helmet`, `express-rate-limit`, `multer` (memoryStorage), `@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner`.
- **Frontend:** React 19, Vite, Tailwind CSS v4 (`@tailwindcss/vite`), React Router v7, `lucide-react`, `recharts`.
- **Lưu trữ ảnh:** Cloudflare R2 (S3-compatible), lưu `object_key` trong `catalog.product_images` (không lưu BLOB trong DB).
- **Triển khai & CI:** Vercel (single project same-origin) + GitHub Actions CI (`lint`, `security:scan`, `test:unit`, `build`).

---

## 3. Biến môi trường (Chỉ liệt kê tên biến — KHÔNG commit `.env`)

Sao chép `.env.example` thành `.env` để chạy local (file `.env` đã nằm trong `.gitignore`):

| Nhóm | Tên biến | Vai trò |
|---|---|---|
| **Runtime** | `NODE_ENV`, `PORT`, `APP_ORIGIN` | Cấu hình máy chủ & CORS cùng origin |
| **PostgreSQL** | `DATABASE_URL`, `DATABASE_SESSION_URL`, `DB_SSL_MODE`, `DB_SSL_CA_PATH`, `DB_SSL_CA_CERT`, `DB_POOL_MAX`, `TEST_DATABASE_URL` | Kết nối Supavisor pooler (`lucid_lite_backend`) xác minh TLS |
| **Xác thực** | `JWT_SECRET`, `JWT_EXPIRES_IN`, `COOKIE_SECURE` | Ký JWT HS256 (tối thiểu 32 ký tự) & cookie `HttpOnly` |
| **Cloudflare R2** | `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `R2_PUBLIC_BASE_URL`, `R2_KEY_PREFIX` | Tải ảnh & đọc URL ảnh sản phẩm (`lucid-lite-images`) |

---

## 4. Quy trình cài đặt & lệnh chạy local

```bash
# 1. Cài đặt toàn bộ workspace từ lockfile
npm ci

# 2. Kiểm tra kết nối DB runtime (role lucid_lite_backend, TLS verify-full)
npm run db:check

# 3. Kiểm tra kết nối Cloudflare R2 (HeadBucket + ListObjects)
npm run r2:check

# 4. (Tùy chọn) Tạo 3 tài khoản demo có kiểm soát với mật khẩu tự đặt (không sửa user seed cũ)
npm run demo:bootstrap -- --confirm-target=lucid-lite

# 5. Chạy đồng thời API (port 4000) và Web (port 5173) kết nối Supabase Online
npm run dev

# 6. (Chế độ bảo vệ OFFLINE 100% — không cần Internet, PostgreSQL 17.12 cổng 5433, 2.000 sản phẩm)
npm run pg:offline:init
npm run dev:offline
```

### Các lệnh kiểm thử & chất lượng mã nguồn

```bash
npm run lint              # ESLint server + client
npm run test:unit         # Unit tests (không cần DB thật)
npm run test:integration  # Integration Express + pg (transaction rollback cô lập)
npm run security:scan     # Quét secret/credential/hash trong workspace
npm run build             # Build production bundle (client/dist)
```

---

## 5. Quy trình quản trị SQL thủ công & Hồ sơ vấn đáp

- **Không chạy auto-migration:** Toàn bộ DDL/patch/cấp quyền trên Supabase phải được review trước và thực thi thủ công bởi chủ sở hữu trong **Supabase SQL Editor**.
- Thư mục [`database/reference/`](database/README.md) chỉ lưu trữ lịch sử bước 2–10; thư mục `database/reference/private/` (chứa seed gốc có bcrypt hash ngẫu nhiên) đã bị chặn vĩnh viễn trong `.gitignore`.
- **8 kịch bản SQL vấn đáp mở trực tiếp trong pgAdmin 4:** xem [`database/demo/README.md`](database/demo/README.md) (`01_schema_constraints.sql` → `08_integrity_audit.sql`).
- **Tài liệu hướng dẫn chi tiết:**
  - [Vận hành 2 môi trường Offline Local (2.000 SP) & Online Song song](docs/OFFLINE_SETUP.md)
  - [Cài đặt PostgreSQL 17 & pgAdmin 4](docs/TOOLS_SETUP.md)
  - [Cẩm nang vấn đáp SQL (ERD, Data Dictionary 20 bảng, chứng minh 3NF, 18 Q&A)](docs/SQL_DEFENSE_GUIDE.md)
  - [Chỉ mục bằng chứng thực thi SQL (`psql 17.12`, 8/8 PASS + 4 CSV)](database/evidence/EVIDENCE_INDEX.md)
  - [Hợp đồng API & Ma trận phân quyền](docs/API_CONTRACT.md)
  - [Nguồn ảnh sản phẩm (Google Drive `images 01` & R2/Local)](docs/IMAGE_ATTRIBUTION.md)
  - [Báo cáo kiểm nối MCP & dịch vụ](docs/MCP_CONNECTION_REPORT.md)
  - [Báo cáo kiểm thử toàn hệ thống](docs/TEST_REPORT.md)
  - [Báo cáo triển khai Vercel & GitHub](docs/DEPLOYMENT.md)

---

## 6. Ảnh chụp giao diện thực tế (đã kiểm duyệt bảo mật)

| Trang chủ (Desktop 1440px) | Danh sách sản phẩm & Bộ lọc (Ảnh R2 thật) |
|---|---|
| ![Home Desktop](docs/screenshots/01-home-desktop.png) | ![Products Desktop](docs/screenshots/02-products-desktop.png) |

| Chi tiết sản phẩm (Màu/Size/SKU/Tồn kho) | Giao diện di động (Mobile 375px) |
|---|---|
| ![Product Detail](docs/screenshots/03-product-detail.png) | ![Home Mobile](docs/screenshots/04-home-mobile.png) |
