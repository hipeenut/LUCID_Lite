# Báo Cáo Kiểm Thử Toàn Hệ Thống (Test Report) — LUCID_Lite

> **Ngày kiểm thử:** `2026-12-31` (`09:02–09:12 +07:00`)  
> **Môi trường:** Windows 11, Node.js `v26.13.0`, npm `11.20.0`, PostgreSQL `17.12` (Supabase `lucid-lite`, ref `hgcpnppywvycxjzfxnqr`, `eu-west-1`), Cloudflare R2 (`lucid-lite-images`), Playwright Chromium MCP.

---

## 1. Tổng hợp kết quả thực thi thực tế

| Nhóm kiểm thử | Lệnh / Công cụ thực tế | Đích kiểm thử | PASS | FAIL | SKIP | Bằng chứng |
|---|---|---|---:|---:|---:|---|
| **Dependency Audit** | `npm audit` | 400 packages (workspace) | **1** (0 vuln) | 0 | 0 | Exit `0` |
| **Static Lint** | `npm run lint` (ESLint 10) | `server/` + `client/` | **2** | 0 | 0 | Exit `0` (0 errors, 0 warnings) |
| **Secret Scan** | `npm run security:scan` | 107+ workspace files | **1** | 0 | 0 | Exit `0` (0 findings) |
| **Production Build** | `npm run build` (Vite 8.4.6) | `client/dist/` (code-split) | **1** | 0 | 0 | Exit `0` (983ms; main 400 kB / gzip 114 kB) |
| **Server Unit Tests** | `npm --workspace=server run test:unit` (Vitest 5.1.2) | Mock/Pure (validators, JWT/bcrypt, RBAC, CSRF, logger redaction, SQLSTATE mapper, R2 key/prefix guards, route unit tests) | **42** | 0 | 0 | Exit `0` (4 files) |
| **Client Unit Tests** | `npm --workspace=client run test` (Vitest 5.1.2) | Pure formatters (`formatVnd`, status meta, gender/role labels, query builder) | **8** | 0 | 0 | Exit `0` (1 file) |
| **Runtime DB Check** | `npm run db:check` | Live Supabase `:6543` (`verify-full`, `lucid_lite_backend`) | **1** | 0 | 0 | [`db_check_output.txt`](../database/evidence/db_check_output.txt) |
| **Runtime R2 Check** | `npm run r2:check -- --write-smoke` + HTTPS HEAD | Live R2 `lucid-lite-images` (`HeadBucket`/`List`/`Put`/`Head`/`Get`/`Delete` + 24 product images `HTTP 200`) | **1** | 0 | 0 | [`r2_check_output.txt`](../database/evidence/r2_check_output.txt) |
| **SQL Demo & Audit (`psql 17.12`)** | `node server/scripts/run-sql-evidence.js` | Live Supabase `:5432` (`verify-full`, `01..08` + 4 CSV) | **12** (8 SQL + 4 CSV; 37/37 audit, 18/18 triggers, 14/14 RLS/ACL, 8/8 proc negative) | 0 | 0 | [`EVIDENCE_INDEX.md`](../database/evidence/EVIDENCE_INDEX.md) |
| **Live Integration & Security** | `npm run test:integration` (Vitest + Supertest + `pg`) | Live Supabase (`BEGIN` + `SAVEPOINT` + `ROLLBACK` cô lập, 0 dòng bẩn lưu lại) | **7** | 0 | **1** | `api-live.test.js` (1 skipped: 2-connection concurrency cần `TEST_DATABASE_URL` riêng) |
| **Live Role Smoke (3 roles)** | Node fetch qua Vite proxy `http://localhost:5173/api/*` | Live API (`demo.admin`, `demo.staff`, `demo.customer`) | **13** | 0 | 0 | Dashboard Net `89,005,000` / COD `90,505,000` khớp DB; `STAFF -> /admin/users` `403`; `CUSTOMER -> /admin/dashboard` `403` |
| **Playwright Browser E2E** | Playwright MCP Chromium (`1440×900` & `375×812`) | Live `http://localhost:5173` (`/`, `/products?gender=WOMEN`, `/products/ao-thun-cotton-essential`, `/duong-dan-khong-ton-tai`) | **6** | 0 | 0 | `0` console errors, `0` warnings, `0` broken images (R2 `naturalWidth > 0`), `0` horizontal overflow; [`docs/screenshots/`](screenshots/) |

---

## 2. Chi tiết các ca kiểm thử bảo mật & nghiệp vụ (Negative & Edge Cases đã chạy thực tế)

| Kịch bản kiểm thử | Nơi xác minh thực tế | Kết quả mong đợi | Kết quả thực tế |
|---|---|---|---|
| Forged / expired JWT | Unit (`auth-security.test.js`) + Live (`api-live.test.js`) | `401 Unauthorized` | **PASS (`401`)** |
| Tài khoản bị vô hiệu hóa (`is_active = false`) | Unit + Live (`api-live.test.js`) | `401` ngay lập tức (kiểm tra live DB) | **PASS (`401`)** |
| Tự truyền `role: 'ADMIN'` khi đăng ký | Live (`api-live.test.js`) | Bắt buộc ép `role = 'CUSTOMER'` | **PASS (`CUSTOMER`)** |
| `CUSTOMER` truy cập `/api/admin/dashboard` | Live (`api-live.test.js` + Demo Smoke) | `403 Forbidden` | **PASS (`403`)** |
| `STAFF` truy cập `/api/admin/users` | Live (`api-live.test.js` + Demo Smoke) | `403 Forbidden` | **PASS (`403`)** |
| `ADMIN` tự khóa mình / hạ quyền Admin cuối | Unit (`app-routes-unit.test.js`) + `FOR UPDATE` | `400` / `409` | **PASS** |
| IDOR: Khách B xem/hủy đơn hoặc xóa địa chỉ Khách A | Live (`api-live.test.js`) | `403` / `404` | **PASS (`404`/`403`)** |
| Cookie mutation thiếu `X-Requested-With` (CSRF) | Unit + Live (`api-live.test.js`) | `403 CSRF_BLOCKED` | **PASS (`403`)** |
| SQL Injection trong ô tìm kiếm (`' OR 1=1; DROP...`) | Live (`api-live.test.js`) | Parameterized `$1`, không lỗi/rò rỉ | **PASS (`200`, `[]`)** |
| Mua vượt tồn / Voucher hết hạn `EXPIRED10` | Live (`api-live.test.js`) + `psql 04` | `409` (`55000`) / `400` (`22023`) | **PASS** |
| Chuyển trạng thái sai (`PENDING -> COMPLETED`) | Live (`api-live.test.js`) + `psql 04` | `409` (`55000`) | **PASS** |
| Hủy đơn 2 lần (chống hoàn tồn kép) | Live (`api-live.test.js`) + `psql 04` | Lần 1 hoàn tồn, lần 2 `409`, tồn giữ nguyên | **PASS** |
| Đánh giá trước `COMPLETED` & đánh giá trùng | Live (`api-live.test.js`) + `psql 05` | Chặn bởi `fn_can_review` + `trg_validate_review` + PK | **PASS** |
| Chốt phiếu nhập 2 lần & sửa phiếu `POSTED` | Live (`api-live.test.js`) + `psql 04/05` | `409` (`55000` `trg_protect_receipt_items`) | **PASS** |
| Upload file giả mạo MIME (SVG/EXE đổi đuôi `.jpg`) | Unit (`validators.test.js`) + R2 service | Từ chối bằng kiểm tra magic bytes | **PASS** |
| R2 path traversal / xóa key ngoài prefix `lucid-lite/` | Unit (`errors-and-r2.test.js`) | Từ chối an toàn | **PASS** |

---

## 3. Kiểm chứng toàn vẹn dữ liệu Trước / Sau kiểm thử (Zero Dirty Data)

Sau toàn bộ quá trình chạy `psql 01..08`, `test:integration`, demo smoke và Playwright browser verification:
- `08_integrity_audit.sql`: **37 / 37 PASS**
- `catalog.product_images`: **24** (đúng 24 ảnh thật đã upload lên R2 `lucid-lite-images`)
- `accounts.users`: **36** (33 user seed gốc nguyên vẹn + 3 tài khoản demo có kiểm soát)
- `sales.orders`: **90** (0 đơn test bẩn lưu lại)
- `sales.reviews`: **25** (0 review test bẩn lưu lại)
- `SUM(warehouse.inventory.stock_quantity)`: **3,161** (`3,451 nhập - 290 đơn không hủy = 3,161`, sai lệch `0`)

---

## 4. Hạn chế minh bạch & Lưu ý (Limitations)

1. **Test tranh chấp đồng thời 2 kết nối (`True 2-Connection Concurrency Checkout Test`):** Được thiết kế đầy đủ trong [`server/tests/integration/api-live.test.js`](../server/tests/integration/api-live.test.js) nhưng đang **`SKIP`** vì chưa cấu hình một cơ sở dữ liệu kiểm thử tách biệt (`TEST_DATABASE_URL`). Để tránh làm bẩn dữ liệu Supabase chính và tránh giả lập concurrency sai bản chất trên cùng 1 connection rollback, ca này chỉ chạy khi truyền `TEST_DATABASE_URL`. Tuy nhiên cơ chế khóa `FOR UPDATE OF i ORDER BY ci.variant_id` trong `sales.sp_checkout` đã được rà soát mã nguồn đầy đủ.
2. **Ảnh chụp trình duyệt tự động:** Chụp công khai trang chủ desktop/mobile, danh sách sản phẩm lọc giới tính, chi tiết sản phẩm (ảnh thật R2, màu/size/tồn/review) với `0` lỗi console; không điền mật khẩu demo trực tiếp vào lịch sử công cụ MCP để bảo mật tuyệt đối (các trang Admin/Customer đã được kiểm tra live response qua Node memory-only script + bộ integration suite).
