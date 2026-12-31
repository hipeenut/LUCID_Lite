# Chỉ Mục Bằng Chứng Thực Thi SQL & Dịch Vụ — LUCID_Lite

> **Thời điểm thực thi thực tế:** `2026-12-31T11:56:31Z` – `2026-12-31T11:57:15Z` (`18:56–18:57 +07:00`, sau khi mở rộng danh mục lên **2.000 sản phẩm · 4.048 SKU** với ảnh Google Drive trên R2)  
> **Đích đã xác minh:** Supabase project `lucid-lite` (ref `hgcpnppywvycxjzfxnqr`, region `eu-west-1`, PostgreSQL `17.12`), kết nối qua Session Pooler `aws-0-eu-west-1.pooler.supabase.com:5432/postgres` với `sslmode=verify-full` + `prod-ca-2021.crt`.  
> **Công cụ thực thi:** `psql (PostgreSQL) 17.12` (`%LOCALAPPDATA%\LUCID\pg17-tools\pgsql\bin\psql.exe`), cờ `-X -v ON_ERROR_STOP=1`, role hạn chế `lucid_lite_backend`.  
> **Làm sạch bảo mật:** Toàn bộ file trong thư mục này đã được rà soát bằng `npm run security:scan` — không chứa mật khẩu, URI secret, token, `password_hash`, hay PII.

---

## 1. Bằng chứng 8 kịch bản SQL Demo (`psql 17.12`)

| ID | Kịch bản SQL (`database/demo/`) | SHA-256 (16 ký tự) | Chế độ chạy | Thời gian (UTC) | Thời lượng | Exit | Kết quả | File bằng chứng |
|---|---|---|---|---|---:|---:|---|---|
| **01** | [`01_schema_constraints.sql`](../demo/01_schema_constraints.sql) | `dceb84cf98bf42a0` | `READ-ONLY` | `2026-12-31T11:56:31Z` | 4,234 ms | `0` | **PASS** (6 schema, 20 bảng, 100 cột, 20 PK, 21 FK, 12 UQ, 44 CHECK, 29 policy, 39 index) | [`01_schema_constraints_output.txt`](01_schema_constraints_output.txt) |
| **02** | [`02_select_join_aggregation.sql`](../demo/02_select_join_aggregation.sql) | `f63b66a030385e30` | `READ-ONLY` | `2026-12-31T11:56:35Z` | 3,673 ms | `0` | **PASS** (JOIN đa schema, GROUP BY/HAVING, CTE Window, NOT EXISTS, 0 PII) | [`02_select_join_aggregation_output.txt`](02_select_join_aggregation_output.txt) |
| **03** | [`03_views_functions.sql`](../demo/03_views_functions.sql) | `f4a2fc16cb702218` | `READ-ONLY` | `2026-12-31T11:56:39Z` | 5,323 ms | `0` | **PASS** (5 views + 4 FN + đối chiếu `vw_daily_revenue` lệch `0` VND) | [`03_views_functions_output.txt`](03_views_functions_output.txt) |
| **04** | [`04_transactions_procedures.sql`](../demo/04_transactions_procedures.sql) | `30e6872e132a99ae` | `TRANSACTION ROLLBACK` | `2026-12-31T11:56:44Z` | 7,780 ms | `0` | **PASS** (Đủ 4 SP + `INOUT p_order_id` + 8/8 ca lỗi SQLSTATE + `ROLLBACK`) | [`04_transactions_procedures_output.txt`](04_transactions_procedures_output.txt) |
| **05** | [`05_triggers_constraints.sql`](../demo/05_triggers_constraints.sql) | `6441abfed96878a1` | `TRANSACTION ROLLBACK` | `2026-12-31T11:56:52Z` | 2,951 ms | `0` | **PASS** (18/18 ca trigger, CHECK, UNIQUE, FK, `428C9` identity v2 + `ROLLBACK`) | [`05_triggers_constraints_output.txt`](05_triggers_constraints_output.txt) |
| **06** | [`06_indexes_explain.sql`](../demo/06_indexes_explain.sql) | `b43a85017786d266` | `READ-ONLY (EXPLAIN ANALYZE)` | `2026-12-31T11:56:55Z` | 4,157 ms | `0` | **PASS** (5/7 custom indexes chạy **`Index Scan` tự nhiên** ở Q2/Q3/Q4/Q5/Q6 trong `< 0.25ms`, `Seq Scan` bảng 1 trang ở Q1/Q7) | [`06_indexes_explain_output.txt`](06_indexes_explain_output.txt) |
| **07** | [`07_permissions_rls.sql`](../demo/07_permissions_rls.sql) | `01eab6b2df0d9b30` | `READ-ONLY + ROLLBACK` | `2026-12-31T11:56:59Z` | 4,342 ms | `0` | **PASS** (0 quyền `anon`/`authenticated`, 29 RLS policy, 14/14 ca ACL/RLS v2 `42501` + `ROLLBACK`) | [`07_permissions_rls_output.txt`](07_permissions_rls_output.txt) |
| **08** | [`08_integrity_audit.sql`](../demo/08_integrity_audit.sql) | `99e151649344df25` | `READ-ONLY (REPEATABLE READ)` | `2026-12-31T11:57:03Z` | 3,482 ms | `0` | **PASS (37/37)** — 2.000 SP, 4.048 SKU, tồn kho khớp `86443 - 290 = 86153` (`delta = 0`), 50 đơn COMPLETED, Net `89,005,000` VND, COD `90,505,000` VND | [`08_integrity_audit_output.txt`](08_integrity_audit_output.txt) |

---

## 2. Xuất CSV báo cáo (sanitized, không PII) & Metadata chạy

| File CSV / JSON | Nội dung | Số dòng dữ liệu | Trạng thái |
|---|---|---:|---|
| [`vw_product_summary.csv`](vw_product_summary.csv) | Tổng hợp **2.000 sản phẩm**, khoảng giá, tổng tồn, đã có ảnh Google Drive trên R2 (`2.000/2.000`) | 2000 | **PASS** |
| [`vw_daily_revenue.csv`](vw_daily_revenue.csv) | Doanh thu theo ngày (`Asia/Ho_Chi_Minh`): Net Merchandise vs Shipping vs COD | 30 | **PASS** |
| [`vw_best_selling_products.csv`](vw_best_selling_products.csv) | Top sản phẩm bán chạy (chỉ đơn `COMPLETED`) | 22 | **PASS** |
| [`vw_low_stock.csv`](vw_low_stock.csv) | Danh sách SKU cảnh báo tồn thấp (`<= 5`, bao gồm 3 SKU tồn `0`) | 8 | **PASS** |
| [`run_summary.json`](run_summary.json) | Metadata JSON (UTC timestamp, SHA-256, durationMs, exitCode) | 8 runs | **PASS** |

---

## 3. Bằng chứng kết nối Runtime DB & Cloudflare R2

| Hạng mục | Lệnh đã chạy | Kết quả | File bằng chứng |
|---|---|---|---|
| **Node.js `pg` → Supabase Pooler (`:6543`)** | `npm run db:check` | **PASS** (`verify-full`, role `lucid_lite_backend`, 20 tables, 5 views, `fn_search_products(1)` OK) | [`db_check_output.txt`](db_check_output.txt) |
| **AWS SDK v3 → Cloudflare R2 (`lucid-lite-images`)** | `npm run r2:check -- --write-smoke` | **PASS** (`HeadBucket`, `ListObjectsV2`, `PutObject`, `HeadObject`, `GetObject`, `DeleteObject` + xác minh xóa sạch) | [`r2_check_output.txt`](r2_check_output.txt) |
