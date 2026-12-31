# Bộ 8 Script SQL Trình Diễn & Vấn Đáp — LUCID_Lite

Thư mục `database/demo/` gồm **8 script SQL độc lập**, viết đầy đủ chú thích tiếng Việt, tương thích hoàn toàn với cả **pgAdmin 4 Query Tool (F5)** và **`psql -X -v ON_ERROR_STOP=1`**.

> **Cam kết an toàn dữ liệu:**
> - Không có script nào làm bẩn dữ liệu thật (5 script thuần `READ-ONLY`, 3 script bọc hoàn toàn trong `BEGIN; ... ROLLBACK;`).
> - Không truy vấn hay hiển thị `password_hash`, `email`, số điện thoại hay thông tin định danh cá nhân (PII).
> - Không ép planner bằng `SET enable_seqscan = off`.

---

## 1. Bảng điều hướng 8 script demo

| STT | File | Nội dung chính | Chế độ an toàn | Role chạy được |
|---:|---|---|---|---|
| 01 | [01_schema_constraints.sql](file:///c:/ProjectGit/LUCID%20Lite/database/demo/01_schema_constraints.sql) | Kiểm kê 6 schema, 20 bảng (100 cột), 20 PK, 21 FK, 12 UNIQUE, 44 CHECK, 29 RLS policy, 39 index, 4+4 function, 4 procedure, 4 trigger, 5 view | `READ-ONLY` | `lucid_lite_backend` hoặc `postgres` |
| 02 | [02_select_join_aggregation.sql](file:///c:/ProjectGit/LUCID%20Lite/database/demo/02_select_join_aggregation.sql) | Truy vấn kinh doanh đa schema: JOIN 4–7 bảng, `GROUP BY` + `HAVING`, CTE + Window Function (`DENSE_RANK`, tỷ trọng), `NOT EXISTS` anti-join | `READ-ONLY` | `lucid_lite_backend` hoặc `postgres` |
| 03 | [03_views_functions.sql](file:///c:/ProjectGit/LUCID%20Lite/database/demo/03_views_functions.sql) | Truy vấn cả 5 view `reporting.vw_*`, gọi cả 4 business function và đối chiếu số liệu `vw_daily_revenue` khớp 100% bảng gốc | `READ-ONLY` | `lucid_lite_backend` hoặc `postgres` |
| 04 | [04_transactions_procedures.sql](file:///c:/ProjectGit/LUCID%20Lite/database/demo/04_transactions_procedures.sql) | Fixture cô lập, in snapshot TRƯỚC/SAU khi gọi cả 4 procedure (`sp_post_receipt`, `sp_upsert_cart_item`, `sp_checkout`, `sp_change_order_status`) + kiểm thử lỗi nghiệp vụ | `TRANSACTION ROLLBACK` | `lucid_lite_backend` hoặc `postgres` |
| 05 | [05_triggers_constraints.sql](file:///c:/ProjectGit/LUCID%20Lite/database/demo/05_triggers_constraints.sql) | Kiểm chứng cả 4 trigger + ràng buộc `CHECK`/`FK`/`UNIQUE`/`GENERATED ALWAYS AS IDENTITY` kèm bảng tóm tắt PASS | `TRANSACTION ROLLBACK` | `lucid_lite_backend` hoặc `postgres` |
| 06 | [06_indexes_explain.sql](file:///c:/ProjectGit/LUCID%20Lite/database/demo/06_indexes_explain.sql) | Chạy `EXPLAIN (ANALYZE, BUFFERS)` cho 7 truy vấn Q1–Q7 tương ứng 7 custom index + phân tích `pg_stat_user_indexes` & lý do `Seq Scan` trên bảng nhỏ | `READ-ONLY` | `lucid_lite_backend` hoặc `postgres` |
| 07 | [07_permissions_rls.sql](file:///c:/ProjectGit/LUCID%20Lite/database/demo/07_permissions_rls.sql) | Kiểm tra role `lucid_lite_backend`, xác nhận `anon`/`authenticated` = 0 quyền, liệt kê 29 RLS policy & chạy 14 ca kiểm thử `SET LOCAL ROLE` chặn `42501` | `SQL EDITOR ADMIN + ROLLBACK` | `postgres` (SQL Editor) **hoặc** `lucid_lite_backend` |
| 08 | [08_integrity_audit.sql](file:///c:/ProjectGit/LUCID%20Lite/database/demo/08_integrity_audit.sql) | Bộ kiểm toán nghiệm thu **37 tiêu chí** trong `REPEATABLE READ READ ONLY` + bảng đối chiếu tồn kho, đơn hàng, đánh giá, doanh thu | `READ-ONLY` | `lucid_lite_backend` hoặc `postgres` |

---

## 2. Hướng dẫn chạy trực quan trên pgAdmin 4 Query Tool

Thao tác tiêu chuẩn khi trình diễn trước giảng viên:

1. **Kết nối Server**: Mở pgAdmin 4 → chọn server `LUCID_Lite (Supabase)` đã cấu hình SSL (`verify-full` hoặc `require` theo hướng dẫn trong `docs/TOOLS_SETUP.md`) và database `postgres`.
2. **Mở Query Tool**: Nhấn chuột phải vào database `postgres` → chọn **Query Tool** (hoặc `Alt + Shift + Q`).
3. **Mở file script**: Nhấn biểu tượng **Open File** (biểu tượng thư mục / `Ctrl + O`) → duyệt tới `database/demo/01_schema_constraints.sql` (hoặc bất kỳ file `01..08`).
4. **Thực thi toàn bộ script**: Nhấn **Execute (`F5`)**.
   - Với script có nhiều lệnh `SELECT` (`01`, `02`, `03`, `06`), bạn có thể bôi đen từng khối truy vấn và nhấn `F5` để xem riêng từng bảng kết quả trong tab **Data Output**.
   - Với script `TRANSACTION ROLLBACK` (`04`, `05`, `07`), **không bôi đen lẻ** — hãy nhấn `F5` chạy trọn vẹn cả file để đảm bảo `BEGIN; ... ROLLBACK;` thực thi đầy đủ.
5. **Xem đồ thị Execution Plan (`Explain`) cho Script 06**:
   - Bôi đen phần `SELECT ...` (bỏ dòng `EXPLAIN (ANALYZE, BUFFERS)` phía trước) của Q1–Q7 → nhấn **Explain Analyze (`Shift + F7`)** để hiển thị sơ đồ node trực quan cùng chi phí/buffer.
6. **Xuất CSV bằng chứng (`Export CSV`)**:
   - Tại khung **Data Output**, nhấn biểu tượng **Download results as CSV (`F8`)** → lưu vào `database/evidence/` theo đúng tên tệp trong [EVIDENCE_INDEX.md](file:///c:/ProjectGit/LUCID%20Lite/database/evidence/EVIDENCE_INDEX.md).
7. **Lưu truy vấn chỉnh sửa (`Save SQL`)**:
   - Nếu giảng viên yêu cầu viết nhanh truy vấn bổ sung tại buổi vấn đáp, lưu sang tab mới bằng `Ctrl + S` — tránh ghi đè bộ 8 script chuẩn.

---

## 3. Mẫu lệnh chạy bằng `psql` (Windows PowerShell)

> **Lưu ý bảo mật:** Luôn truyền chuỗi kết nối qua biến môi trường `$env:DATABASE_URL` (đọc từ `.env` cục bộ, không ghi mật khẩu vào lịch sử lệnh hay Git).

```powershell
# Chạy một script cụ thể và dừng ngay nếu có lỗi (exit code != 0)
& ".\pg17-tools\pgsql\bin\psql.exe" "$env:DATABASE_URL" `
  -X -v ON_ERROR_STOP=1 -P pager=off `
  -f "database/demo/08_integrity_audit.sql"

# Chạy toàn bộ 01..08 và lưu log thực thi thực tế vào database/evidence/
$scripts = Get-ChildItem "database/demo/[0-9][0-9]_*.sql" | Sort-Object Name
foreach ($s in $scripts) {
    $out = "database/evidence/$($s.BaseName)_output.txt"
    Write-Host "Running $($s.Name) -> $out"
    & ".\pg17-tools\pgsql\bin\psql.exe" "$env:DATABASE_URL" `
      -X -v ON_ERROR_STOP=1 -P pager=off `
      -f $s.FullName | Tee-Object -FilePath $out
    if ($LASTEXITCODE -ne 0) { throw "Script failed: $($s.Name)" }
}
```
