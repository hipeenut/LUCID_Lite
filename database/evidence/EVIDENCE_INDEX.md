# Chỉ mục Bằng chứng Thực thi Cơ sở dữ liệu — LUCID_Lite

> **Nguyên tắc trung thực bằng chứng:**
> Mọi tệp kết quả liệt kê dưới đây chỉ được chuyển sang trạng thái `CAPTURED / PASS` sau khi **thực sự chạy** trên database live `lucid-lite` (`hgcpnppywvycxjzfxnqr`) bằng `psql` / Node CLI / pgAdmin 4 và kiểm tra không chứa bí mật hay PII. **Không bịa đặt, không điền sẵn output giả.**

---

## 1. Bằng chứng chạy 8 Script SQL Trình diễn (`database/demo/01..08`)

Lệnh thực thi tiêu chuẩn (qua role runtime `lucid_lite_backend` hoặc `postgres` cho script 07):
```powershell
& ".\pg17-tools\pgsql\bin\psql.exe" "$env:DATABASE_URL" -X -v ON_ERROR_STOP=1 -P pager=off -f "database/demo/<script>.sql"
```

| STT | Script nguồn | Tệp bằng chứng dự kiến | Chế độ chạy | Trạng thái | Ghi chú |
|---:|---|---|---|---|---|
| 01 | [01_schema_constraints.sql](file:///c:/ProjectGit/LUCID%20Lite/database/demo/01_schema_constraints.sql) | `database/evidence/01_schema_constraints_output.txt` | `READ-ONLY` | `PENDING LIVE RUN` | Chờ Lead Agent chạy `psql` sau khi kích hoạt `lucid_lite_backend` |
| 02 | [02_select_join_aggregation.sql](file:///c:/ProjectGit/LUCID%20Lite/database/demo/02_select_join_aggregation.sql) | `database/evidence/02_select_join_aggregation_output.txt` | `READ-ONLY` | `PENDING LIVE RUN` | Xác nhận 0 PII / 0 `password_hash` trong kết quả |
| 03 | [03_views_functions.sql](file:///c:/ProjectGit/LUCID%20Lite/database/demo/03_views_functions.sql) | `database/evidence/03_views_functions_output.txt` | `READ-ONLY` | `PENDING LIVE RUN` | Đối chiếu `vw_daily_revenue` khớp 100% bảng gốc (`diff = 0`) |
| 04 | [04_transactions_procedures.sql](file:///c:/ProjectGit/LUCID%20Lite/database/demo/04_transactions_procedures.sql) | `database/evidence/04_transactions_procedures_output.txt` | `TRANSACTION ROLLBACK` | `PENDING LIVE RUN` | Snapshot TRƯỚC/SAU 4 procedure + 8/8 ca lỗi nghiệp vụ PASS |
| 05 | [05_triggers_constraints.sql](file:///c:/ProjectGit/LUCID%20Lite/database/demo/05_triggers_constraints.sql) | `database/evidence/05_triggers_constraints_output.txt` | `TRANSACTION ROLLBACK` | `PENDING LIVE RUN` | 18/18 ca kiểm thử 4 trigger + CHECK/FK/UNIQUE/IDENTITY PASS |
| 06 | [06_indexes_explain.sql](file:///c:/ProjectGit/LUCID%20Lite/database/demo/06_indexes_explain.sql) | `database/evidence/06_indexes_explain_output.txt` | `READ-ONLY` | `PENDING LIVE RUN` | Kế hoạch `EXPLAIN (ANALYZE, BUFFERS)` Q1–Q7 không tắt `enable_seqscan` |
| 07 | [07_permissions_rls.sql](file:///c:/ProjectGit/LUCID%20Lite/database/demo/07_permissions_rls.sql) | `database/evidence/07_permissions_rls_output.txt` | `SQL EDITOR ADMIN + ROLLBACK` | `PENDING LIVE RUN` | 0 quyền `anon`/`authenticated`, 29 RLS policy, 14/14 ca runtime PASS |
| 08 | [08_integrity_audit.sql](file:///c:/ProjectGit/LUCID%20Lite/database/demo/08_integrity_audit.sql) | `database/evidence/08_integrity_audit_output.txt` | `READ-ONLY` | `PENDING LIVE RUN` | 37/37 kiểm toán nghiệm thu + 4 bảng đối chiếu tồn/đơn/review/doanh thu |

---

## 2. Bằng chứng Kiểm tra Kết nối Runtime & Công cụ Quản trị

| Hạng mục | Lệnh / Quy trình | Tệp bằng chứng dự kiến | Trạng thái | Ghi chú |
|---|---|---|---|---|
| **Kiểm tra runtime DB (`pg` pool)** | `npm run db:check` | `database/evidence/runtime_db_check_output.txt` | `PENDING LIVE RUN` | Chờ user đặt mật khẩu & `ALTER ROLE lucid_lite_backend LOGIN` + `.env` |
| **Kiểm tra runtime R2 (`@aws-sdk/client-s3`)** | `npm run r2:check` | `database/evidence/runtime_r2_check_output.txt` | `PENDING LIVE RUN` | Chờ user tạo bucket `lucid-lite-images` + S3 API token trong `.env` |
| **pgAdmin 4 Query Tool & Export CSV** | Mở `08_integrity_audit.sql` → `F5` → Export CSV (`F8`) | `database/evidence/pgadmin_08_audit_export.csv` | `PENDING LIVE RUN` | Xuất trực tiếp từ pgAdmin 4; kèm ảnh chụp màn hình Explain Q1–Q7 nếu cần |
| **pgAdmin 4 Visual Explain (`Shift + F7`)** | Chạy Visual Explain trên Q4 (`idx_orders_user_created`) | `database/evidence/pgadmin_explain_q4.png` | `PENDING LIVE RUN` | Xác nhận sử dụng công cụ đồ họa pgAdmin 4 ngoài CLI `psql` |

---

## 3. Bằng chứng đã xác nhận ở Pre-Flight (Chỉ đọc qua Supabase MCP)

- Kết quả kiểm tra Pre-Flight bằng Supabase MCP (`hgcpnppywvycxjzfxnqr`, PostgreSQL `17.12`, 37/37 PASS) đã được ghi nhận riêng tại [docs/MCP_CONNECTION_REPORT.md](file:///c:/ProjectGit/LUCID%20Lite/docs/MCP_CONNECTION_REPORT.md).
- Lưu ý: Kết quả MCP **không thay thế** cho bằng chứng thực thi thực tế qua `psql` và `npm run db:check` dưới role runtime `lucid_lite_backend`.
