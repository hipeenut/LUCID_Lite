# Hướng dẫn Cài đặt & Sử dụng Công cụ Database (PostgreSQL 17 & pgAdmin 4) — LUCID_Lite

> Đã xác minh thực tế trên Windows ngày **2026-12-31**. Không chỉnh sửa hay ghi đè service local `lucid_uat` hay PostgreSQL 16 sẵn có.

## 1. Kết quả kiểm tra thực tế trên máy tính

| Công cụ | Trạng thái | Phiên bản thực tế | Đường dẫn chính xác | Ghi chú |
|---|---|---|---|---|
| **Node.js / npm** | Đã có sẵn | `Node v26.13.0` / `npm 11.20.0` | `C:\Program Files\nodejs\node.exe` | Tương thích Vercel Node 26 LTS |
| **Git / GitHub CLI** | Đã có sẵn | `git 2.56.0` / `gh` (auth `hipeenut`) | `C:\Program Files\Git\cmd\git.exe`, `C:\Program Files\GitHub CLI\gh.exe` | Sẵn sàng cho repo riêng `hipeenut/LUCID_Lite` |
| **PostgreSQL 17 Client Tools (`psql`, `pg_dump`, `pg_restore`)** | **Đã xác minh trên máy** | **PostgreSQL 17.12** | `C:\Users\OS\AppData\Local\LUCID\pg17-tools\pgsql\bin\` | Khớp hoàn toàn với Supabase PostgreSQL **17.12**. Luôn gọi đường dẫn tuyệt đối này (không dùng `psql` 16.16 trong PATH mặc định để tránh lệch major version khi `pg_dump`). |
| **pgAdmin 4** | **Đã cài mới (chính thức)** | **9.20** | `C:\Users\OS\AppData\Local\Programs\pgAdmin 4\runtime\pgAdmin4.exe` | Cài qua `winget install --id PostgreSQL.pgAdmin --exact --scope user` (Publisher: *The pgAdmin Development Team*, SHA256 đã xác minh). Không chạm vào port 5432 / `lucid_uat`. |

> **Lưu ý về PATH:** Không ghi đè `PATH` hệ thống để tránh ảnh hưởng công cụ khác. Khi chạy `psql` hoặc `pg_dump` cho `LUCID_Lite`, gán biến phiên tạm trong PowerShell:
> ```powershell
> $PG17 = "$env:LOCALAPPDATA\LUCID\pg17-tools\pgsql\bin"
> & "$PG17\psql.exe" --version
> ```

---

## 2. Cấu hình kết nối `pgAdmin 4` tới Supabase (`LUCID_Lite`)

### Bước A: Mở pgAdmin 4 & tải chứng chỉ TLS Supabase
1. Mở **pgAdmin 4** từ Start Menu hoặc chạy:
   ```powershell
   Start-Process "$env:LOCALAPPDATA\Programs\pgAdmin 4\runtime\pgAdmin4.exe"
   ```
2. Vào **Supabase Dashboard** → đúng project **`lucid-lite`** (`hgcpnppywvycxjzfxnqr`, region `eu-west-1`) → **Project Settings → Database → SSL Configuration** → tải file **SSL Certificate** (`prod-ca-2021.crt`) về thư mục an toàn ngoài git (ví dụ `C:\Users\OS\.postgresql\supabase-prod-ca-2021.crt`).

### Bước B: Đăng ký Server `LUCID_Lite - Supabase` trong pgAdmin 4
1. Trong cây bên trái **Object Explorer**, nhấp chuột phải **Servers → Register → Server...**
2. Tab **General**:
   - **Name**: `LUCID_Lite - Supabase`
3. Tab **Connection** (khuyến nghị dùng **Session Pooler — port 5432** để hỗ trợ IPv4 + giữ phiên Query Tool ổn định; kiểm tra lại chính xác trong nút **Connect** của Supabase Dashboard):
   - **Host name/address**: `aws-0-eu-west-1.pooler.supabase.com` *(đối chiếu chính xác với bảng Connect trên Supabase Dashboard của project `hgcpnppywvycxjzfxnqr`)*
   - **Port**: `5432` *(Session Pooler)*
   - **Maintenance database**: `postgres`
   - **Username**: `lucid_lite_backend.hgcpnppywvycxjzfxnqr` *(dùng role ứng dụng hạn chế cho buổi vấn đáp; **không** lưu mật khẩu `postgres` quản trị bừa bãi)*
   - **Password**: nhập trực tiếp bằng giao diện bảo mật của pgAdmin (không chụp ảnh mật khẩu, không lưu vào file text/git).
4. Tab **Parameters** (TLS bảo mật):
   - **SSL mode**: `verify-full` *(hoặc `verify-ca` với file Root CA tải ở Bước A)*
   - **Root certificate**: chọn đường dẫn tới `supabase-prod-ca-2021.crt`.
5. Bấm **Test Connection** → nếu báo thành công bấm **Save**.

### Bước C: Xác minh đã nối đúng Supabase `lucid-lite` (KHÔNG phải `lucid_uat`)
Mở **Query Tool** (`Alt + Shift + Q`) trên server `LUCID_Lite - Supabase` và chạy:
```sql
SELECT current_database(), current_user, version();

SELECT schema_name
FROM information_schema.schemata
WHERE schema_name IN ('accounts','catalog','warehouse','sales','marketing','reporting')
ORDER BY schema_name;
```
**Kết quả bắt buộc khớp:**
- `current_database`: `postgres`
- `current_user`: `lucid_lite_backend`
- `version`: `PostgreSQL 17.12 ...`
- Đủ đúng 6 schema: `accounts`, `catalog`, `marketing`, `reporting`, `sales`, `warehouse` (KHÔNG có `lucid_uat`).

---

## 3. Chạy file SQL bằng `psql` 17.12 & lưu bằng chứng (PowerShell)

**Quy tắc an toàn:** Không truyền mật khẩu trên dòng lệnh (`-c` / URI có password trong terminal history). Dùng biến môi trường phiên `$env:PGPASSWORD` (đọc ẩn bằng `Read-Host -AsSecureString`) hoặc để `psql` hỏi trực tiếp.

```powershell
$PG17 = "$env:LOCALAPPDATA\LUCID\pg17-tools\pgsql\bin"
$env:PGHOST     = "aws-0-eu-west-1.pooler.supabase.com"
$env:PGPORT     = "5432"
$env:PGDATABASE = "postgres"
$env:PGUSER     = "lucid_lite_backend.hgcpnppywvycxjzfxnqr"
$env:PGSSLMODE  = "verify-full"
$env:PGSSLROOTCERT = "$env:USERPROFILE\.postgresql\supabase-prod-ca-2021.crt"

# Chạy file demo và ghi UTF-8 log (psql sẽ nhắc nhập mật khẩu bảo mật)
& "$PG17\psql.exe" -X -v ON_ERROR_STOP=1 -f "database/demo/01_schema_constraints.sql" | Out-File -Encoding utf8 "database/evidence/01_schema_constraints_output.txt"
$LASTEXITCODE
```

---

## 4. Tùy chọn đề xuất: Role chỉ đọc riêng cho Giảng viên (chưa tự chạy)

Nếu giảng viên muốn kiểm tra dữ liệu chỉ đọc mà không có quyền gọi procedure ghi, bạn có thể cân nhắc chạy đoạn SQL tối giản sau trong **Supabase SQL Editor** (tùy chọn — **không** tự chạy nếu không cần):

```sql
-- TÙY CHỌN: chỉ chạy thủ công trong SQL Editor nếu cần role read-only riêng cho vấn đáp
-- BEGIN;
-- CREATE ROLE lucid_lite_readonly NOLOGIN NOINHERIT;
-- GRANT USAGE ON SCHEMA accounts, catalog, warehouse, sales, marketing, reporting TO lucid_lite_readonly;
-- GRANT SELECT (user_id, full_name, role, is_active, created_at) ON accounts.users TO lucid_lite_readonly;
-- GRANT SELECT ON catalog.categories, catalog.brands, catalog.colors, catalog.sizes,
--                 catalog.products, catalog.product_variants, catalog.product_images,
--                 warehouse.suppliers, warehouse.inventory, warehouse.stock_receipts, warehouse.stock_receipt_items,
--                 marketing.vouchers, sales.orders, sales.order_items, sales.order_status_history, sales.reviews,
--                 reporting.vw_product_summary, reporting.vw_order_totals, reporting.vw_daily_revenue,
--                 reporting.vw_best_selling_products, reporting.vw_low_stock
-- TO lucid_lite_readonly;
-- COMMIT;
```
*(Chú ý: cần thêm RLS SELECT policy cho `lucid_lite_readonly` trên các bảng cần đọc vì toàn bộ 20 bảng đều bật RLS, và cố ý không cấp SELECT `password_hash`, `email`, `phone`, `accounts.addresses`.)*
