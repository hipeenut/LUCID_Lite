# Thư mục Cơ sở dữ liệu — LUCID_Lite (PostgreSQL 17 / Supabase)

Thư mục `database/` tổ chức toàn bộ tài nguyên SQL phục vụ xây dựng, kiểm chứng, trình diễn vấn đáp và lưu bằng chứng thực thi cho hệ thống **LUCID_Lite** (6 schema, 20 bảng nghiệp vụ, 100 cột, 5 view `security_invoker`, 4 function, 4 procedure, 4 trigger, 7 custom index, 29 RLS policy).

---

## 1. Cấu trúc thư mục

```text
database/
├── README.md                  # Tài liệu này: quy ước, thứ tự lịch sử và phân loại script
├── reference/                 # Script gốc đã triển khai các Bước 2–10 (CHỈ ĐỌC / LƯU TRỮ LỊCH SỬ)
│   ├── LUCID_Lite_02_tables.sql
│   ├── LUCID_Lite_03_views.sql
│   ├── LUCID_Lite_04_functions.sql
│   ├── LUCID_Lite_05_procedures.sql
│   ├── LUCID_Lite_05_test_procedures.sql
│   ├── LUCID_Lite_06_triggers.sql
│   ├── LUCID_Lite_06_test_triggers.sql
│   ├── LUCID_Lite_08_indexes.sql
│   ├── LUCID_Lite_08_explain_analyze.sql
│   ├── LUCID_Lite_09_permissions.sql
│   ├── LUCID_Lite_09_test_permissions_v2.sql
│   ├── LUCID_Lite_10_audit.sql
│   ├── LUCID_Lite_10_fix_review_timestamp.sql
│   └── private/               # ĐÃ BỊ GITIGNORE — chứa seed nội bộ (chứa bcrypt hash tài khoản mẫu)
├── demo/                      # 8 script SQL tiếng Việt chạy được ngay trên pgAdmin 4 & psql
│   ├── README.md              # Bảng điều hướng 01..08, hướng dẫn pgAdmin 4 & psql
│   ├── 01_schema_constraints.sql
│   ├── 02_select_join_aggregation.sql
│   ├── 03_views_functions.sql
│   ├── 04_transactions_procedures.sql
│   ├── 05_triggers_constraints.sql
│   ├── 06_indexes_explain.sql
│   ├── 07_permissions_rls.sql
│   └── 08_integrity_audit.sql
└── evidence/                  # Chỉ mục & kết quả thực thi thực tế đã làm sạch (không PII / không mật khẩu)
    └── EVIDENCE_INDEX.md
```

### Tại sao `database/reference/private/` bị `.gitignore`?
Thư mục `database/reference/private/` lưu script sinh dữ liệu mẫu nội bộ (Bước 7) có chứa chuỗi băm mật khẩu (`password_hash`) của các tài khoản seed mẫu. Dù chỉ dùng cho môi trường học tập, việc commit bất kỳ hash mật khẩu, email/dữ liệu nhạy cảm hay thông tin xác thực nào lên Git đều vi phạm nguyên tắc bảo mật tối thiểu. Do đó `database/reference/private/` bị loại trừ khỏi Git ngay từ đầu và **tuyệt đối không được trích dẫn nội dung vào báo cáo, log hoặc mã nguồn**.

---

## 2. Thứ tự triển khai lịch sử (Bước 2 → Bước 10)

> **CẢNH BÁO QUAN TRỌNG — KHÔNG CHẠY LẠI `database/reference/` TRÊN DATABASE `lucid-lite` ĐÃ TRIỂN KHAI!**
> Toàn bộ các bước DDL/seed/phân quyền từ Bước 2 đến Bước 10A đã được chạy một lần duy nhất và nghiệm thu đạt **37/37 PASS** trên dự án Supabase `lucid-lite` (`hgcpnppywvycxjzfxnqr`). Việc chạy lại sẽ thất bại do đối tượng đã tồn tại hoặc gây sai lệch dữ liệu. Các file trong `reference/` chỉ dùng để đối chiếu thiết kế và học tập.

| Bước | Script trong `database/reference/` | Mục đích lịch sử |
|---|---|---|
| Bước 1 | *(Tạo 6 schema trên Supabase SQL Editor)* | Khởi tạo `accounts`, `catalog`, `warehouse`, `marketing`, `sales`, `reporting` |
| Bước 2 | `LUCID_Lite_02_tables.sql` | Tạo 20 bảng, 100 cột, 20 PK, 21 FK, 12 UNIQUE, 44 CHECK, bật RLS cả 20 bảng, thu hồi quyền `PUBLIC`/`anon`/`authenticated` |
| Bước 3 | `LUCID_Lite_03_views.sql` | Tạo 5 view báo cáo trong `reporting` với `security_invoker = true` |
| Bước 4 | `LUCID_Lite_04_functions.sql` | Tạo 4 function nghiệp vụ `SECURITY INVOKER` (`STABLE`) |
| Bước 5 | `LUCID_Lite_05_procedures.sql` & `05_test_procedures.sql` | Tạo 4 procedure giao dịch (`FOR UPDATE`/`FOR SHARE`, khóa tăng dần theo `variant_id`) và chạy 13 ca kiểm thử `ROLLBACK` |
| Bước 6 | `LUCID_Lite_06_triggers.sql` & `06_test_triggers.sql` | Tạo 4 trigger + 4 trigger function và chạy 13 ca kiểm thử `ROLLBACK` |
| Bước 7 | *(Seed nội bộ trong `reference/private/` — gitignored)* | Nạp dữ liệu mẫu qua đúng luồng nghiệp vụ (33 user, 24 sản phẩm, 96 SKU, 3 phiếu nhập, 90 đơn hàng, 285 lịch sử trạng thái, 25 đánh giá) |
| Bước 8 | `LUCID_Lite_08_explain_analyze.sql` → `08_indexes.sql` → đo lại | Đo baseline `EXPLAIN (ANALYZE, BUFFERS)`, tạo 7 B-tree custom index (tổng 39 index), chạy `ANALYZE` và đo lại |
| Bước 9 | `LUCID_Lite_09_permissions.sql` & `09_test_permissions_v2.sql` | Tạo role tối thiểu `lucid_lite_backend` (`NOLOGIN NOINHERIT`), cấp quyền mức cột + 29 RLS policy, kiểm thử 12/12 ca `ROLLBACK` |
| Bước 10A | `LUCID_Lite_10_fix_review_timestamp.sql` | Đổi default `sales.reviews.created_at` thành `clock_timestamp()` và chuẩn hóa timestamp review mẫu |
| Bước 10B | `LUCID_Lite_10_audit.sql` | Kiểm toán nghiệm thu 37 tiêu chí ở chế độ `REPEATABLE READ READ ONLY` (kết quả thực tế: **37/37 PASS**) |

---

## 3. Phân loại chế độ an toàn của các script SQL

Mọi script trong `database/demo/` đều khai báo rõ chế độ chạy ngay phần đầu file:

| Chế độ | Ký hiệu | Đặc điểm & mức độ an toàn | Script áp dụng |
|---|---|---|---|
| **Chỉ đọc** | `READ-ONLY` | Chỉ dùng `SELECT` / `EXPLAIN (ANALYZE, BUFFERS)` / catalog hệ thống; không ghi dữ liệu; chạy an toàn nhiều lần trên live DB | `01`, `02`, `03`, `06`, `08` |
| **Giao dịch hoàn tác** | `TRANSACTION ROLLBACK` | Toàn bộ thao tác tạo fixture, `CALL` procedure, kích hoạt trigger, kiểm thử lỗi nằm trong `BEGIN; ... ROLLBACK;`. Không lưu dữ liệu rác (chỉ identity sequence có thể tăng theo đặc tính chuẩn của PostgreSQL) | `04`, `05` |
| **Quản trị SQL Editor / Kiểm thử Role** | `SQL EDITOR ADMIN + ROLLBACK` | Phần 1 chỉ đọc metadata role/ACL/RLS; Phần 2 dùng `BEGIN; SET LOCAL ROLE lucid_lite_backend; ... RESET ROLE; ROLLBACK;` để chứng minh biên tin cậy và các lỗi `42501`. Chạy được cả từ tài khoản `postgres` (Supabase SQL Editor) lẫn từ chính role `lucid_lite_backend` | `07` |

---

## 4. Quy trình thao tác thủ công trên Supabase SQL Editor & pgAdmin 4

1. **Nguyên tắc phân tách kết nối**:
   - **Ứng dụng Express / `psql` runtime / pgAdmin demo**: kết nối bằng role `lucid_lite_backend` (không `SUPERUSER`, không `BYPASSRLS`, không quyền DDL).
   - **Quản trị DDL / đặt mật khẩu role (`ALTER ROLE lucid_lite_backend LOGIN PASSWORD ...`)**: chỉ thực hiện thủ công bởi chủ sở hữu dự án trực tiếp trong **Supabase Dashboard → SQL Editor** (`postgres`), **không** lưu mật khẩu vào mã nguồn hay script Git.
2. **Khi chạy script `TRANSACTION ROLLBACK` (`04`, `05`, `07`)**:
   - Luôn chạy toàn bộ file từ `BEGIN;` đến `ROLLBACK;` (trong pgAdmin nhấn `F5`; trong `psql` chạy kèm `-X -v ON_ERROR_STOP=1`).
   - Nếu chạy từng đoạn và gặp lỗi có chủ ý làm session rơi vào trạng thái `aborted transaction`, gõ `ROLLBACK;` để giải phóng transaction trước khi chạy tiếp.
3. **Xem hướng dẫn chi tiết cho 8 script trình diễn**: xem [database/demo/README.md](file:///c:/ProjectGit/LUCID%20Lite/database/demo/README.md) và cẩm nang vấn đáp [docs/SQL_DEFENSE_GUIDE.md](file:///c:/ProjectGit/LUCID%20Lite/docs/SQL_DEFENSE_GUIDE.md).
