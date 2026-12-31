-- ============================================================================
-- LUCID_Lite | DEMO 01: Kiểm kê kiến trúc Schema, Bảng, Ràng buộc & Đối tượng DB
-- ----------------------------------------------------------------------------
-- (a) Mục đích kinh doanh / kỹ thuật:
--     Xác minh toàn diện kiến trúc CSDL LUCID_Lite trực tiếp từ system catalog
--     PostgreSQL 17: 6 schema nghiệp vụ, 20 bảng (100 cột), 20 PK, 21 FK,
--     12 UNIQUE, 44 CHECK, 29 RLS policy, 39 index (32 constraint + 7 custom),
--     4 business function, 4 trigger function, 4 procedure, 4 trigger, 5 view
--     security_invoker.
-- (b) Chế độ chạy: READ-ONLY (chỉ đọc catalog hệ thống, không thay đổi dữ liệu).
-- (c) Điều kiện tiên quyết: Database lucid-lite đã hoàn tất Bước 2–10.
--     Chạy được với role lucid_lite_backend hoặc postgres trên pgAdmin 4 / psql.
-- (d) Kết quả mong đợi:
--     Bảng tổng hợp tất cả các hạng mục đều khớp 100% (status = 'MATCH'), kèm
--     danh sách chi tiết schema, bảng, ràng buộc, index, routine, trigger, view, RLS.
-- ============================================================================

-- 1. Bảng tổng hợp đối chiếu số lượng đối tượng (Expected vs Actual)
WITH ns AS (
    SELECT oid, nspname
    FROM pg_namespace
    WHERE nspname IN ('accounts','catalog','warehouse','marketing','sales','reporting')
),
tbl AS (
    SELECT c.oid, n.nspname, c.relname, c.relrowsecurity
    FROM pg_class c
    JOIN ns n ON n.oid = c.relnamespace
    WHERE c.relkind IN ('r','p')
),
vw AS (
    SELECT c.oid, n.nspname, c.relname, c.reloptions
    FROM pg_class c
    JOIN ns n ON n.oid = c.relnamespace
    WHERE c.relkind = 'v'
),
rt AS (
    SELECT p.oid, n.nspname, p.proname, p.prokind, p.prorettype, p.prosecdef
    FROM pg_proc p
    JOIN ns n ON n.oid = p.pronamespace
),
ct AS (
    SELECT c.oid, c.contype, c.conindid, c.convalidated
    FROM pg_constraint c
    JOIN tbl t ON t.oid = c.conrelid
),
ix AS (
    SELECT i.indexrelid, i.indisvalid, i.indisready
    FROM pg_index i
    JOIN tbl t ON t.oid = i.indrelid
),
summary(category, object_type, actual_count, expected_count) AS (
    SELECT '1. Kiến trúc',  'Schema nghiệp vụ',                  COUNT(*),  6 FROM ns
    UNION ALL
    SELECT '1. Kiến trúc',  'Bảng vật lý (BASE TABLE)',          COUNT(*), 20 FROM tbl
    UNION ALL
    SELECT '1. Kiến trúc',  'Tổng số cột',                       COUNT(*), 100
      FROM pg_attribute a JOIN tbl t ON t.oid = a.attrelid
      WHERE a.attnum > 0 AND NOT a.attisdropped
    UNION ALL
    SELECT '2. Ràng buộc',  'Khóa chính (PRIMARY KEY)',          COUNT(*), 20 FROM ct WHERE contype = 'p'
    UNION ALL
    SELECT '2. Ràng buộc',  'Khóa ngoại (FOREIGN KEY)',          COUNT(*), 21 FROM ct WHERE contype = 'f'
    UNION ALL
    SELECT '2. Ràng buộc',  'Duy nhất (UNIQUE)',                 COUNT(*), 12 FROM ct WHERE contype = 'u'
    UNION ALL
    SELECT '2. Ràng buộc',  'Kiểm tra miền giá trị (CHECK)',     COUNT(*), 44 FROM ct WHERE contype = 'c'
    UNION ALL
    SELECT '3. Bảo mật',    'Bảng bật Row-Level Security (RLS)', COUNT(*), 20 FROM tbl WHERE relrowsecurity
    UNION ALL
    SELECT '3. Bảo mật',    'RLS Policy cho backend',            COUNT(*), 29
      FROM pg_policy p JOIN tbl t ON t.oid = p.polrelid
    UNION ALL
    SELECT '4. Chỉ mục',    'Tổng chỉ mục (32 constraint + 7 custom)', COUNT(*), 39 FROM ix
    UNION ALL
    SELECT '4. Chỉ mục',    'Chỉ mục từ PK/UNIQUE',              COUNT(*), 32 FROM ix
      WHERE EXISTS (SELECT 1 FROM ct WHERE ct.conindid = ix.indexrelid AND ct.contype IN ('p','u','x'))
    UNION ALL
    SELECT '4. Chỉ mục',    'Chỉ mục B-tree tùy biến (custom)',  COUNT(*),  7 FROM ix
      WHERE NOT EXISTS (SELECT 1 FROM ct WHERE ct.conindid = ix.indexrelid AND ct.contype IN ('p','u','x'))
    UNION ALL
    SELECT '5. Lập trình',  'Business Function (SECURITY INVOKER)', COUNT(*), 4
      FROM rt WHERE prokind = 'f' AND prorettype <> 'trigger'::regtype AND NOT prosecdef
    UNION ALL
    SELECT '5. Lập trình',  'Trigger Function',                  COUNT(*),  4
      FROM rt WHERE prokind = 'f' AND prorettype = 'trigger'::regtype
    UNION ALL
    SELECT '5. Lập trình',  'Stored Procedure (SECURITY INVOKER)', COUNT(*), 4
      FROM rt WHERE prokind = 'p' AND NOT prosecdef
    UNION ALL
    SELECT '5. Lập trình',  'Trigger đang kích hoạt (enabled)',  COUNT(*),  4
      FROM pg_trigger g JOIN tbl t ON t.oid = g.tgrelid
      WHERE NOT g.tgisinternal AND g.tgenabled IN ('O','A')
    UNION ALL
    SELECT '5. Lập trình',  'Reporting View (security_invoker)', COUNT(*),  5
      FROM vw WHERE 'security_invoker=true' = ANY(reloptions)
)
SELECT category,
       object_type,
       actual_count,
       expected_count,
       CASE WHEN actual_count = expected_count THEN 'MATCH' ELSE 'MISMATCH' END AS status
FROM summary
ORDER BY category, object_type;

-- 2. Phân bố 6 schema & số lượng bảng, view, routine trên mỗi schema
WITH schemas(schema_name) AS (
    VALUES ('accounts'), ('catalog'), ('warehouse'), ('marketing'), ('sales'), ('reporting')
)
SELECT s.schema_name,
       (SELECT COUNT(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = s.schema_name AND c.relkind = 'r') AS table_count,
       (SELECT COUNT(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = s.schema_name AND c.relkind = 'v') AS view_count,
       (SELECT COUNT(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = s.schema_name AND p.prokind = 'f'
          AND p.prorettype <> 'trigger'::regtype) AS business_fn_count,
       (SELECT COUNT(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = s.schema_name AND p.prokind = 'p') AS procedure_count
FROM schemas s
ORDER BY s.schema_name;

-- 3. Danh sách 20 bảng vật lý: số cột, PK/FK/UNIQUE/CHECK, RLS & số policy
SELECT n.nspname AS schema_name,
       c.relname AS table_name,
       (SELECT COUNT(*) FROM pg_attribute a
        WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped) AS col_count,
       (SELECT COUNT(*) FROM pg_constraint k WHERE k.conrelid = c.oid AND k.contype = 'p') AS pk_cnt,
       (SELECT COUNT(*) FROM pg_constraint k WHERE k.conrelid = c.oid AND k.contype = 'f') AS fk_cnt,
       (SELECT COUNT(*) FROM pg_constraint k WHERE k.conrelid = c.oid AND k.contype = 'u') AS uq_cnt,
       (SELECT COUNT(*) FROM pg_constraint k WHERE k.conrelid = c.oid AND k.contype = 'c') AS ck_cnt,
       c.relrowsecurity AS rls_enabled,
       (SELECT COUNT(*) FROM pg_policy pol WHERE pol.polrelid = c.oid) AS policy_cnt
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname IN ('accounts','catalog','warehouse','marketing','sales','reporting')
  AND c.relkind = 'r'
ORDER BY n.nspname, c.relname;

-- 4. Chi tiết 21 khóa ngoại (Foreign Keys) và hành vi ON DELETE
SELECT n.nspname || '.' || c.relname AS child_table,
       con.conname AS fk_name,
       pg_get_constraintdef(con.oid) AS fk_definition
FROM pg_constraint con
JOIN pg_class c ON c.oid = con.conrelid
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE con.contype = 'f'
  AND n.nspname IN ('accounts','catalog','warehouse','marketing','sales','reporting')
ORDER BY n.nspname, c.relname, con.conname;

-- 5. Chi tiết 39 chỉ mục (phân loại CONSTRAINT vs CUSTOM B-TREE)
SELECT n.nspname AS schema_name,
       t.relname AS table_name,
       idx.relname AS index_name,
       CASE
           WHEN EXISTS (
               SELECT 1 FROM pg_constraint k
               WHERE k.conindid = i.indexrelid AND k.contype = 'p'
           ) THEN 'PK'
           WHEN EXISTS (
               SELECT 1 FROM pg_constraint k
               WHERE k.conindid = i.indexrelid AND k.contype = 'u'
           ) THEN 'UNIQUE'
           ELSE 'CUSTOM_BTREE'
       END AS index_origin,
       i.indisvalid AS is_valid,
       pg_get_indexdef(i.indexrelid) AS index_definition
FROM pg_index i
JOIN pg_class t ON t.oid = i.indrelid
JOIN pg_class idx ON idx.oid = i.indexrelid
JOIN pg_namespace n ON n.oid = t.relnamespace
WHERE n.nspname IN ('accounts','catalog','warehouse','marketing','sales','reporting')
ORDER BY index_origin, n.nspname, t.relname, idx.relname;

-- 6. Toàn bộ 12 Routine (4 Business Function + 4 Trigger Function + 4 Procedure)
SELECT n.nspname AS schema_name,
       p.proname AS routine_name,
       CASE
           WHEN p.prokind = 'p' THEN 'PROCEDURE'
           WHEN p.prorettype = 'trigger'::regtype THEN 'TRIGGER_FUNCTION'
           ELSE 'BUSINESS_FUNCTION'
       END AS routine_type,
       pg_get_function_identity_arguments(p.oid) AS identity_args,
       p.prosecdef AS is_security_definer,
       p.provolatile AS volatility
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname IN ('accounts','catalog','warehouse','marketing','sales','reporting')
ORDER BY routine_type, n.nspname, p.proname;

-- 7. Toàn bộ 4 Trigger đang hoạt động và 5 Reporting View (security_invoker=true)
SELECT n.nspname || '.' || c.relname AS target_table,
       t.tgname AS trigger_name,
       t.tgenabled AS enabled_mode,
       fn_ns.nspname || '.' || p.proname AS trigger_function
FROM pg_trigger t
JOIN pg_class c ON c.oid = t.tgrelid
JOIN pg_namespace n ON n.oid = c.relnamespace
JOIN pg_proc p ON p.oid = t.tgfoid
JOIN pg_namespace fn_ns ON fn_ns.oid = p.pronamespace
WHERE NOT t.tgisinternal
  AND n.nspname IN ('accounts','catalog','warehouse','marketing','sales','reporting')
ORDER BY n.nspname, c.relname, t.tgname;

SELECT n.nspname AS schema_name,
       c.relname AS view_name,
       c.reloptions AS view_options
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'reporting'
  AND c.relkind = 'v'
ORDER BY c.relname;
