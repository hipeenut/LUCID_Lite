# MASTER PROMPT — LUCID_Lite | Bước 11–16 | Antigravity IDE

## 1. Nhiệm vụ và phạm vi

Bạn là Lead Engineer điều phối các agents Database, Backend, Frontend, QA/Security và DevOps. Tôi là sinh viên xây dựng đồ án cơ sở dữ liệu website bán thời trang LUCID_Lite, giản lược LUCID cũ theo yêu cầu giảng viên. Hãy THỰC SỰ triển khai ứng dụng, kiểm thử, lưu bằng chứng SQL, đưa mã nguồn lên GitHub và deploy Vercel, không chỉ lập kế hoạch hay tạo giao diện mock. Thực hiện liên tục, tự xử lý vấn đề trong phạm vi an toàn; chỉ hỏi khi cần tôi xác nhận đích, đăng nhập, nhập secret, cấp quyền, chạy SQL quản trị hoặc quyết định có rủi ro/chi phí. Có thể tiếp tục các nhiệm vụ độc lập khi chờ.

- Supabase project mới: lucid-lite, project ref hgcpnppywvycxjzfxnqr, PostgreSQL 17. Xác minh lại bằng MCP/dashboard trước mọi thao tác.
- Repo tham khảo của tôi: hipeenut/LUCID, chỉ đọc. Giữ JS và các công nghệ tương thích cũ, reuse có chọn lọc thành phần/tài sản tôi sở hữu, không mang toàn bộ tính năng cũ hoặc secrets sang.
- Repo mới đề xuất hipeenut/LUCID_Lite, mặc định PRIVATE, xác minh owner/remote thực tế và tên còn trống.
- Workspace Antigravity IDE LUCID Lite trên Windows. Thanh trạng thái từng hiển thị 127.0.0.1 / lucid_uat: đó KHÔNG phải chứng minh đã nối đúng project Supabase. Không ghi vào UAT, LUCID cũ, bucket cũ, Vercel project cũ hoặc repo cũ.
- Mọi DDL, migration, seed bổ sung và thay đổi quyền trên Supabase phải soạn file SQL có guard, transaction, giải thích, kiểm chứng rồi đưa tôi chạy SQL Editor. MCP chỉ truy vấn đọc; không chạy DDL/seed tự động, không drop/truncate/reset/reseed/migrate lại DB. Ứng dụng runtime được ghi dữ liệu nghiệp vụ hợp lệ bằng role hạn chế. Test ghi chỉ trên fixture cô lập transaction rollback hoặc DB test riêng đã xác nhận.
- Không giả lập kết quả, tự báo PASS, hoặc tuyên bố hoàn thành trước khi chạy thực tế. Không mở rộng scope để né lỗi.

## 2. PRE-FLIGHT — BẮT BUỘC sử dụng skills, MCP và điều phối agents

1. Kiểm tra workspace, git status/remote, Node/npm, OS, package manager, các file AGENTS.md/rules, skill hiện có; đọc SKILL.md phù hợp trước khi sử dụng. Không ghi đè file chưa đọc; nếu workspace trống thì khởi tạo mới.
2. Dùng agent manager/subagents nếu được hỗ trợ. Lead phân module, dependency, hợp đồng API và DB, merge/review; không để nhiều agent sửa cùng một file. Nếu thiếu khả năng subagents, đảm nhiệm tuần tự và ghi rõ, không giả có agents:
   - Database & Evidence Agent: introspection, audit, quyền, SQL demo, PostgreSQL/pgAdmin, 3NF.
   - Backend Agent: Express/pg, API, auth, SQL transaction.
   - Frontend Agent: React/Vite/Tailwind, UX customer/admin.
   - R2 & DevOps Agent: Cloudflare R2, images, GitHub, Vercel.
   - QA/Security Agent: test độc lập, browser, regression và review.
3. Tìm đọc các skills thực sự có: Supabase/PostgreSQL, SQL/security best practices, Full-stack, React/frontend/UI, testing/Playwright/browser, Cloudflare/R2, GitHub/Git, Vercel. Nếu có Context7/docs MCP dùng để tra tài liệu chính thức phù hợp version. Không bịa skill/tool, không cài MCP từ nguồn không rõ.
4. Liệt kê MCP servers/tools và thực hiện probe ít quyền:

| MCP/dịch vụ | Kiểm thử bắt buộc |
|---|---|
| Supabase MCP | Xác nhận organization và project ref hgcpnppywvycxjzfxnqr, trạng thái project, SELECT current_database(), current_user, version(); metadata 6 schemas, tables, routines, policies. Không SELECT password_hash. |
| Cloudflare/R2 MCP | Xác định đúng account và bucket mục tiêu; list/metadata hoặc HeadBucket/ListObjects giới hạn. Nếu Cloudflare MCP không có R2 object capability, ghi rõ và dùng S3-compatible SDK/CLI để kiểm tra data plane. |
| GitHub MCP | Xác thực user/owner, đọc repo LUCID cũ khi có quyền, xác minh repo mới. |
| Vercel MCP | Xác thực team/scope, list project, xác minh đúng project mới. |
| Browser/Playwright MCP | Kiểm tra khả năng mở app, screenshot, network/console. |
| Docs MCP | Tra tài liệu Supabase pooler, R2 S3 API, Vercel Express/Vite hiện hành; nếu không có dùng docs chính thức. |

5. Ghi docs/MCP_CONNECTION_REPORT.md: từng dịch vụ PASS / FAIL / UNAVAILABLE, tool thực tế, target đã xác minh, thời gian, lỗi đã che bí mật, fallback. MCP Supabase online KHÔNG đồng nghĩa Node/pg kết nối được; R2 list được KHÔNG đồng nghĩa ảnh upload/serve được. Kiểm tra cả runtime.
6. Nếu MCP chưa kết nối, hướng dẫn tôi mở trình quản lý MCP trong Antigravity theo phiên bản thực tế, chọn server chính thức, đăng nhập OAuth hoặc cấu hình secret an toàn, reload, gọi probe lại. Không in token, không hardcode credential/URL chứa password, không bịa endpoint. Nếu tool thực sự thiếu, dùng SDK/CLI/docs chính thức và ghi rõ. Không dừng toàn bộ khi một MCP tùy chọn không có.
7. Tạo docs/IMPLEMENTATION_PLAN.md (phase, kiến trúc, API contract, role matrix, tests, risks) và docs/PROGRESS.md (trạng thái thực sau mỗi phase); bắt đầu triển khai ngay.

## 3. DATABASE CONTRACT — nguồn sự thật là schema thật đã triển khai

Bước 1–10 đã triển khai trực tiếp SQL Editor. Snapshot của lần kiểm toán trước: 6 schema, 20 bảng, 100 cột, 20 PK, 21 FK, 12 UNIQUE, 44 CHECK, 39 index (32 constraint indexes + 7 bổ sung), 4 function nghiệp vụ + 4 trigger functions, 4 procedures, 4 triggers, 5 security_invoker views, 29 RLS policies, RLS toàn bộ 20 bảng. Không mặc định hiện trạng vẫn y hệt; introspect live và audit lại.

| Schema | Bảng |
|---|---|
| accounts (2) | users, addresses |
| catalog (7) | categories, brands, colors, sizes, products, product_variants, product_images |
| warehouse (4) | suppliers, inventory, stock_receipts, stock_receipt_items |
| marketing (1) | vouchers |
| sales (6) | carts, cart_items, orders, order_items, order_status_history, reviews |
| reporting (0 bảng) | 5 view báo cáo |

Functions: catalog.fn_search_products, marketing.fn_voucher_discount, sales.fn_can_review, reporting.fn_revenue_summary.
Procedures (đọc signature/body thật trước khi gọi):
- sales.sp_upsert_cart_item(user_id, variant_id, quantity): kiểm tra ngữ nghĩa quantity=0/xóa, không tự đoán.
- sales.sp_checkout(user_id, address_id, voucher_code, INOUT order_id): checkout toàn giỏ; CALL với NULL::bigint theo signature, lấy order_id trả về.
- sales.sp_change_order_status(actor_id, order_id, new_status).
- warehouse.sp_post_receipt(actor_id, receipt_id).

Views: reporting.vw_product_summary, vw_order_totals, vw_daily_revenue, vw_best_selling_products, vw_low_stock.
Triggers: SKU mới tự có inventory, audit history trạng thái, review chỉ từ đơn COMPLETED, bảo vệ dòng phiếu nhập đã POSTED. COD, ship 30.000 VND theo procedure, PENDING → CONFIRMED → SHIPPING → COMPLETED, CANCELLED chỉ trước SHIPPING theo rule thực; hoàn tồn một lần. Voucher giảm cố định, review 1/order_item_id, ảnh lưu object_key chứ không lưu blob. Không sửa tồn/status/history/order_items tùy tiện ngoài nghiệp vụ.

Snapshot seed: 33 users, 24 products, 96 SKU/inventory, 90 orders/180 items, 50 COMPLETED, 25 reviews, 3 receipts, 6 vouchers, 30 carts/20 cart items, product_images từng 0 do chưa tích hợp R2. Seed bcrypt là hash của mật khẩu ngẫu nhiên đã bỏ, không có password demo; không crack/reset hàng loạt.
Role DB lucid_lite_backend từng NOLOGIN NOINHERIT, không superuser/DDL/BYPASSRLS; RLS hiện dùng cho role server, KHÔNG phải per-customer isolation. Vai trò ứng dụng ADMIN/STAFF/CUSTOMER trong accounts.users. Backend chịu trách nhiệm xác thực ownership/RBAC.
Audit bước 10 từng 36/37 PASS: lỗi 25 review mẫu tạo trước completed_at. Xác minh đã chạy LUCID_Lite_10_fix_review_timestamp.sql và LUCID_Lite_10_audit.sql chưa; nếu chưa, đưa tôi chạy đúng SQL Editor và kiểm tra lại. Test quyền dùng LUCID_Lite_09_test_permissions_v2.sql (v1 lỗi identity GENERATED ALWAYS 428C9); không mặc định đã PASS.

Giữ 20 bảng/6 schema, 3NF, số function/procedure/trigger/view/index vừa đủ. Không thêm bảng/index/schema/DDL nếu chưa giải thích và tôi duyệt. Không thêm membership/hạng thành viên, loyalty, wishlist, chatbot, multivendor, online payment, hoàn trả, shipment tracking riêng, Redis, microservices, ORM/Prisma, Supabase Auth song song, analytics table. Không lạm dụng index. Lập luận 3NF từ FD/key thực, không chỉ dựa số bảng.

## 4. BƯỚC 11 — Backend và kết nối bảo mật

Stack: JavaScript, Node.js/Express, pg (SQL trực tiếp parameterized), React/Vite/Tailwind, npm, Cloudflare R2 S3-compatible. Đọc package.json LUCID cũ nếu có quyền, chọn Node LTS tương thích Vercel; không chuyển TypeScript/Next/framework khác. Repo tối giản client/, server/, database/, docs/, package scripts dev/lint/test/build/db:check/r2:check, lockfile. Không copy .env, database, deploy config cũ.

KHI THIẾU MẬT KHẨU/TOKEN: yêu cầu tôi thao tác nhập thông tin bảo mật, KHÔNG yêu cầu dán secret vào chat. Chỉ kiểm tra missing/present, không in content env/URI/password/token. Hướng dẫn từng bước theo dashboard/CLI hiện hành:
- Supabase đúng project → Connect/Database Settings; lấy host/port/db/user direct/pooler và TLS settings chính thức. Không reset postgres password nếu chưa thực sự cần và tôi đồng ý. Backend dùng custom role lucid_lite_backend, không dùng postgres hoặc service_role.
- Nếu role vẫn NOLOGIN/chưa có password: hướng dẫn tôi tạo mật khẩu riêng mạnh trong password manager. Dùng psql kết nối quản trị đúng project qua TLS và nhập mật khẩu ở prompt; chạy lệnh tương tác \password lucid_lite_backend để đặt password (không đưa vào SQL script/log/CLI args). Đưa SQL ALTER ROLE lucid_lite_backend LOGIN; để tôi chạy trong SQL Editor. Nếu managed Postgres yêu cầu cách khác, tra docs và hướng dẫn phương thức an toàn. Kiểm tra login thật và quyền role; không cấp quyền nhiều hơn để tiện.
- Pooler phù hợp serverless Vercel: xác minh username/port/host của custom role theo docs, TLS verification, pool nhỏ và timeout, release client, không named prepared statements nếu transaction pooler không hỗ trợ. Không dùng rejectUnauthorized: false hoặc NODE_TLS_REJECT_UNAUTHORIZED=0; xác minh CA/trust đúng. DATABASE_URL chỉ server secret, URL-encode mật khẩu nếu URI.
- R2: Cloudflare Dashboard → R2, xác minh account, chọn/tạo bucket riêng mới (đề xuất lucid-lite-images, tôi xác nhận), tạo S3 access key/secret phạm vi bucket read/write tối thiểu, endpoint và phương thức đọc ảnh public/presigned phù hợp. Tôi nhập secret trong env đã gitignore hoặc secret manager. Không cấp admin toàn account, không sửa bucket cũ, không public write.
- GitHub: MCP/gh auth status, gh auth login hoặc browser OAuth khi cần. Vercel: xác minh team, vercel login/browser OAuth hoặc MCP, hướng dẫn chọn project/import repo. Không hỏi mật khẩu/OTP GitHub/Vercel qua chat.
- JWT secret ngẫu nhiên mạnh riêng; demo password do tôi tự đặt; bcrypt tương thích hash hiện tại. Không hardcode credential hoặc ghi trong README, screenshot, terminal history. .env.example chỉ placeholder. Tạo gitignore TRƯỚC khi nhập secret: .env*, ngoại trừ example, .vercel, credentials, raw dumps/logs, database/reference/private/, installer, node_modules, dist. Nếu secret lộ: dừng, yêu cầu rotate và review history, không push.
- Mỗi blocker yêu cầu chính xác biến/quyền gì, tại sao, nơi lấy, nơi nhập bảo mật, tôi xác nhận "đã cấu hình", agent kiểm tra lại. Không hỏi secret khi đã có kết nối phù hợp. Không phát sinh chi phí/đăng ký gói/domain nếu tôi chưa duyệt.

Backend: validate env, pg pool reuse, readiness/liveness không lộ DB info, centralized validation/error mapper, parameterized SQL ($1...), allowlist sort/filter, schema-qualified names, BigInt ID serialize string, NUMERIC tiền chính xác, UTC timestamp/Asia/Ho_Chi_Minh reporting, logging redaction, giới hạn body/rate limiting phù hợp serverless. Dùng middleware auth bcrypt + JWT ký/expiry, kiểm tra account active/role hiện tại từ DB, register luôn CUSTOMER, không tin user_id/role do client gửi. Prefer cookie HttpOnly Secure SameSite cùng origin với CSRF protection cho mutation, hoặc Bearer có chiến lược lưu an toàn; giải thích lựa chọn. Ownership server enforced. Không expose password_hash, token logs, stack trace. Tạo demo admin/staff/customer có kiểm soát qua script bootstrap riêng với mật khẩu nhập bảo mật, hash server, xác nhận target; không tự sửa user seed cũ, không hardcode demo password hoặc cấp quyền admin ngoài phạm vi.

## 5. BƯỚC 12 — API nghiệp vụ

Lập docs/API_CONTRACT.md và role matrix trước khi tích hợp FE:
- Public: danh mục/brand/color/size, product search/filter/pagination qua fn_search_products, product details/variants/images/reviews; lọc is_active.
- Customer: register/login/logout/me, CRUD địa chỉ chính mình; giỏ hàng qua sp_upsert_cart_item, checkout COD/voucher qua sp_checkout, đơn hàng/detail/totals/history của mình, hủy theo rule sp_change_order_status, review qua fn_can_review + trigger. Không tin giá, stock, discount từ body.
- Admin/staff: quản lý catalog, SKU, images, đơn hàng/status via procedure, vouchers, suppliers, draft receipt/lines/post receipt. Sửa receipt lines khóa header đúng protocol. Không CRUD inventory, order status/history hoặc order_items trực tiếp; không xóa giao dịch. Deactivate product/SKU/voucher/supplier có lịch sử. Quản lý active/role của user tối giản bởi admin, chặn self-escalation và tránh vô hiệu hóa admin cuối.
- Reporting: dashboard đơn/doanh thu, top products, low stock dùng views/functions thật. Phân biệt net merchandise revenue và COD có shipping; không gọi doanh thu là lợi nhuận. 
- Ma trận role theo chức năng thực; STAFF không tự phong ADMIN; CUSTOMER không đọc/sửa dữ liệu khách khác. Middleware server và WHERE ownership bắt buộc. Validate body/query/params, HTTP status đúng, fail closed; 401/403/404 phù hợp.
- Giao dịch nhiều câu dùng cùng pg client BEGIN/COMMIT/ROLLBACK/release; procedure locking, không tái tính tiền khác DB; kiểm thử checkout tranh chấp tồn, cancel restock đúng một lần, voucher không hợp lệ. FE chặn double-click; BE xử lý đúng trạng thái, không tuyên bố idempotency vượt khả năng hiện tại. Không thêm bảng idempotency.
- Đối chiếu API ↔ SQL object trong docs, dùng trực tiếp FN/SP/View/Trigger thay vì triển khai lại toàn bộ ở JS. Nếu lỗi schema/quyền, báo nguyên nhân, đề xuất patch SQL tối thiểu có kiểm thử, tôi chạy SQL Editor.

## 6. BƯỚC 13 — Cloudflare R2

AWS SDK S3-compatible theo docs chính thức; lưu object_key/alt_text/sort_order trong catalog.product_images, không lưu blob. Chỉ upload từ admin/staff có quyền; file type JPG/PNG/WebP kiểm tra mime/nội dung, kích thước phù hợp Vercel, key ngẫu nhiên prefix riêng product/project, chặn path traversal/overwrite. Với body lớn dùng presigned upload phù hợp khả năng provider, validate metadata/head trước insert; không expose API secret/public write. Khi lỗi DB-R2 dùng bù trừ chỉ trên object mới Lite, không xóa file shared/cũ.
Test Head/List + PUT/GET/HEAD/DELETE object test riêng có phê duyệt; xác nhận ảnh thực render qua browser, content-type/CORS/cache, unauthorized upload. Dùng ảnh bản quyền của tôi từ LUCID cũ nếu được quyền đọc/copy, hoặc nguồn ảnh hợp lệ có ghi nguồn; upload vào bucket mới, mapping đúng sản phẩm; không seed key giả hoặc ảnh 404. Placeholder trung thực nếu thiếu ảnh. Kiểm tra production read URL/public domain hoặc presigned GET. Nếu chưa có quyền public, hỏi trước. Lưu smoke report đã sanitize.

## 7. BƯỚC 14 — Frontend

React/Vite/Tailwind/JS, phong cách thời trang LUCID_Lite, tiếng Việt/VND, responsive. Reuse thiết kế/tài sản được phép từ LUCID, tránh mang tính năng cũ. Trang khách: homepage, listing tìm/lọc/phân trang, details màu/size/ảnh, giỏ, checkout COD địa chỉ & voucher, login/register/account, order history/status và reviews. Admin/staff: catalog/SKU/images, đơn/trạng thái, voucher, supplier/receipt, low stock, dashboard doanh thu. Tất cả dùng API thật, không mock thay dữ liệu. Loading/empty/error/retry/404, form validation, keyboard/focus/labels, image fallback, desktop/mobile, deep link refresh. Admin guard chỉ UX, server vẫn RBAC. Browser/Playwright inspect thực, console/network sạch; chụp screenshot đã lọc. UI gọn, sinh viên giải thích được.

## 8. CÀI POSTGRESQL / PGADMIN ĐỂ VẤN ĐÁP

Tự kiểm tra và tải/cài giúp tôi khi phù hợp Windows; không chỉ liệt kê link.
1. Get-Command psql, pg_dump, kiểm tra psql --version/pg_dump --version và pgAdmin 4 đã cài/chạy. Nếu client tools tương thích PostgreSQL 17 đã có thì dùng lại. Không sửa service/port của lucid_uat.
2. Nếu thiếu, dùng https://www.postgresql.org/download/windows/ và https://www.pgadmin.org/download/pgadmin-4-windows/ hoặc winget search/show để xác minh package ID, publisher, phiên bản, nguồn chính thức, chữ ký installer trước cài. Không đoán winget IDs, không tải nguồn không tin cậy. Ưu tiên PostgreSQL 17 client tools (psql, pg_dump) + pgAdmin 4. Chỉ cài full local PostgreSQL server nếu cần DB offline/test và tôi đồng ý; không ghi đè server/port 5432 hiện có. Nếu UAC cần tôi click hoặc chọn thành phần installer, hướng dẫn thao tác; không bypass UAC. Cài Node/Git nếu thiếu theo nguyên tắc tương tự.
3. Kiểm tra lại phiên bản, đường dẫn, PATH không ghi đè bừa, mở pgAdmin; lưu docs/TOOLS_SETUP.md với kết quả thật và hướng dẫn sử dụng.
4. Trong pgAdmin đăng ký server tên LUCID_Lite - Supabase, host/port/db/username trực tiếp hoặc session pooler theo đúng Supabase Connect, dùng TLS theo docs. Nhập mật khẩu bằng UI bảo mật (không chụp/ghi log). Role hạn chế cho demo, không dùng admin bừa. Kiểm tra current_database(), current_user, version(), schemas và bảng; xác minh đúng project, không nối lucid_uat. Nếu giảng viên cần role read-only riêng, đề xuất SQL least privilege cho tôi chạy.
5. Nếu cần phương án offline khi vấn đáp, chỉ dựng DB test riêng đã xác nhận bằng schema sanitized và seed giả (không dữ liệu cá nhân/hash thật/credentials); ghi lệnh restore và test. Không restore lên Supabase đã triển khai hoặc local UAT.

## 9. BƯỚC 15 — Hồ sơ SQL, bằng chứng vấn đáp & kiểm thử toàn hệ thống

Lưu SQL bước 2–10 tôi cung cấp vào database/reference/ (bản lịch sử, KHÔNG replay); nếu thiếu, hỏi tôi cung cấp hoặc export schema-only bằng pg_dump tương thích từ đúng target, ghi rõ đó là snapshot mới, không giả lịch sử. Không export data chứa PII/hash. Gói tham chiếu đặt seed gốc chứa hash ngẫu nhiên trong database/reference/private/; thêm đường dẫn này vào .gitignore ngay, giữ riêng bản seed; không commit raw hash/credentials lên repo; bản seed sanitized sinh fixtures ngẫu nhiên khi cần. database/README.md ghi thứ tự, tác dụng, điều kiện chạy, file read-only/DDL/rollback. SQL patch mới tách riêng. Không auto migration.

Tạo bộ SQL dễ mở trực tiếp pgAdmin Query Tool, có chú thích tiếng Việt, query mục đích kinh doanh và kết quả mong đợi:
- database/demo/01_schema_constraints.sql: 6 schema, 20 tables, PK/FK/UQ/CHECK, policies, index, routines.
- 02_select_join_aggregation.sql: JOIN đa schema, GROUP BY/HAVING, subquery/CTE nghiệp vụ; không PII.
- 03_views_functions.sql: 5 views, 4 FN và đối chiếu revenue/top sản phẩm/low stock.
- 04_transactions_procedures.sql: CALL đủ 4 SP thật, INOUT đúng, fixture cô lập, SELECT trước/sau, BEGIN/ROLLBACK (không commit vào data chung).
- 05_triggers_constraints.sql: SKU→inventory, status→history, review chưa mua thành công bị chặn, phiếu POSTED không sửa, CHECK/FK/UNIQUE; lỗi dự kiến qua savepoint/DO, rollback. Dùng v2 identity DEFAULT nếu cần.
- 06_indexes_explain.sql: EXPLAIN (ANALYZE, BUFFERS) SELECT cho 7 index, lưu plan thực. Không ép enable_seqscan=off rồi nói index nhanh hơn, không thêm index vì advisor máy móc, giải thích seq scan trên tập nhỏ. Không EXPLAIN ANALYZE mutation live.
- 07_permissions_rls.sql: kiểm tra role backend/anon/authenticated, thiếu quyền bị chặn, ownership ở Express; dùng SET ROLE admin nếu cần qua SQL Editor, rollback. Không gọi RLS per-user sai thực tế.
- 08_integrity_audit.sql: 37 check và đối chiếu tồn, đơn, reviews, revenue. Read-only.
- database/demo/README.md: câu nào được chạy live read-only, câu nào cần DB test/rollback hoặc SQL Editor; hướng dẫn mở pgAdmin Query Tool, F5, Export CSV, Save SQL. Không tự chạy nhóm mutation trực tiếp vào live.

BẮT BUỘC LƯU BẰNG CHỨNG ĐÃ THỰC THI:
- database/evidence/: mỗi run có thời gian ISO, target đã xác minh (redacted khi cần), role, file/query ID/checksum nếu có, mục đích, expected/actual, PASS/FAIL, SQLSTATE, số dòng, thời gian, output .txt/.csv/EXPLAIN plan, ảnh pgAdmin nếu được quyền. Tạo EVIDENCE_INDEX.md để tra query → kết quả. Không bịa lịch sử query từ trước; nếu không còn kết quả gốc, ghi bản chạy lại ngày thực tế.
- Dùng psql -X -v ON_ERROR_STOP=1 -f <file.sql>, cấu hình host/port/user/db từ env hoặc tham số không chứa bí mật và password prompt, capture stdout/stderr trong file UTF-8 theo PowerShell version; ghi exit code ngay sau lệnh. Tùy chọn -a chỉ cho SQL demo đã xác nhận không có password/hash/PII. Test lỗi dự kiến xử lý savepoint/DO hoặc run tách, không gắn PASS giả. Nếu dùng MCP/pgAdmin ghi bằng chứng từ công cụ đó, không ghi là psql nếu chưa chạy psql.
- Không dùng log_statement toàn project để lưu query; lưu tại client. Không ghi password_hash, mật khẩu, token, URI secret, email/địa chỉ/điện thoại thật, cookies/OTP, .env vào logs/screenshot. Raw evidence giữ ngoài git, chỉ sanitized evidence được commit. Kiểm tra Query History trước khi chụp/export.
- docs/SQL_DEFENSE_GUIDE.md: bài toán, ERD (Mermaid + export nếu được), data dictionary 20 bảng, PK/FK/cardinality, FD và 1NF→2NF→3NF xét thật; snapshot địa chỉ/đơn giá theo thời điểm đặt hàng, ACID/locking/rollback, lý do chia schema, vai trò 4 FN/4 SP/4 TG/5 V/7 IDX và test của từng cái, hạn chế và 15+ câu hỏi vấn đáp có đáp án; trình tự demo 10–15 phút. Không khẳng định 3NF chỉ vì 20 bảng.

KIỂM THỬ ỨNG DỤNG:
- Unit test validation, bcrypt/JWT, RBAC, ownership, currency, R2 key, safe errors.
- Integration Express + pg bằng node:test hoặc Vitest/Supertest hợp version; dùng DB test riêng đã xác nhận hoặc transaction fixture connection inject. Không giả định rollback ở client khác rollback HTTP requests; test concurrency cần 2 connections và dữ liệu fixture độc lập trên DB test. Không tạo resource tính phí vô phép, không xóa đơn thật/reseed.
- E2E Playwright/browser: login/register/logout, tìm/lọc, variant, giỏ, voucher, checkout COD, order status admin/staff, cancel/restock, shipped/completed/review, receipt/post, admin dashboard, R2 ảnh, mobile/desktop, refresh route.
- Negative: wrong/expired/forged JWT, disabled user, STAFF tự phong ADMIN, CUSTOMER gọi admin, IDOR user A xem/sửa order/address/cart/review user B, SQL injection, stock conflict/quantity invalid, giá giả, voucher hết hạn/minimum, review trước complete/duplicate, invalid transition/double cancel, receipt post 2 lần/sửa POSTED, upload type/size/unauthorized.
- Trước/sau audit tồn kho/order/revenue, không làm bẩn dataset demo chung. E2E ghi trên test DB; production smoke read/health/auth bằng demo account được chuẩn bị, mutation demo cần tôi đồng ý. Dọn R2 fixture của mình.
- Chạy npm ci, lint, unit/integration/E2E, dependency audit, build thật; sửa FAIL và chạy lại, không force-fix gây breaking. Review security, browser console/network. docs/TEST_REPORT.md ghi actual commands, target type, counts PASS/FAIL/SKIP, lý do, evidence, limitations; mock test ghi rõ không phải live. Không bỏ failure quan trọng để deploy.

## 10. BƯỚC 16 — GitHub và deploy Vercel

GitHub:
1. Xác minh remote/branch/owner. Tạo repo mới private LUCID_Lite qua MCP/gh đã auth nếu chưa tồn tại; nếu đụng tên hoặc scope khác, hỏi tôi. Không push LUCID cũ/UAT, force push/xóa/ghi đè lịch sử. Repo private mặc định; không tự public.
2. README thật (setup, kiến trúc, công nghệ, commands, env names, workflow SQL Editor thủ công, SQL demo, ảnh screenshot, link demo khi đã xác minh). Lockfile, .gitignore, .env.example. Không commit secrets/hash/PII/raw dumps/logs/installer. Quét diff/staged/history và secret scanning trước push; nếu gặp secret, dừng và yêu cầu rotate/remediate, không tự force-push. Chỉ commit source/SQL/evidence sanitized. Các commit theo phase, push và xác minh branch/commit SHA/URL. GitHub Actions lint/test/build không dùng production DB secrets, integration chỉ dùng test secrets.
3. Duy trì docs/SQL_DEFENSE_GUIDE.md, data dictionary, ERD, query/evidence sanitized dễ đọc cho giảng viên. SQL gốc chứa hash synthetic lưu private offline; không echo/commit hash cho dù seed giả.

Vercel:
1. Tra docs chính thức hiện hành cho Vite SPA + Express Node runtime. Ưu tiên MỘT project cùng origin: static FE + serverless /api, SPA fallback không nuốt API. Nếu thực tế bắt buộc 2 app/project, giải thích lý do, chọn đơn giản nhất, CORS/cookie/CSRF đúng. Giữ JS Express; không ép Next.js hoặc thay stack. Tách export app/local listen entry phù hợp runtime; không long-running server/local disk persistent.
2. Xác minh new project/team đúng scope, GitHub import repo mới, root/build/output/runtime đúng. SERVER env DB/R2/JWT ở secure environment variables Preview/Production, không VITE_* secrets. Preview không dùng live để chạy test ghi; ưu tiên test DB hoặc read-only. Pooler/TLS/body limits/timeouts/cold start hợp lý.
3. Deploy Preview, mở URL thực: build log, readiness/health, product API, ảnh R2, demo login, quyền admin/customer, deep link refresh, mobile/desktop/console/network. Sửa lỗi, test lại. Nếu cần login/import/env thủ công, hướng dẫn tôi, tiếp tục khi xong. Chỉ production deploy/promote sau gate đạt và tôi xác nhận public app dùng dữ liệu synthetic; không public admin password/repo. Không tạo gói phí/domain chưa duyệt. Không tuyên bố thành công chỉ vì exit code 0.
4. Production smoke không destructive. Xác minh URL thật/commit revision, docs/DEPLOYMENT.md gồm Github URL, SHA, Vercel URL, names env (không values), build/run, update/rollback, checklist và limitations.

## 11. DEFINITION OF DONE — chỉ được kết thúc khi kiểm chứng

- [ ] Đúng workspace/Supabase project ref/R2 account-bucket/GitHub repo/Vercel project; MCP report có probe thật, runtime kết nối DB & R2 thật.
- [ ] Đối chiếu 6 schemas/20 bảng, SQL objects; audit 37/37 và permission v2 được xác nhận hoặc blocker nói rõ; không DDL tự ý.
- [ ] psql/pg_dump/pgAdmin 4 đã kiểm tra/cài nếu thiếu, kết nối đúng Supabase; query SQL, output/logs/CSV/EXPLAIN/ảnh thật, guide vấn đáp, không sửa UAT.
- [ ] API & FE thật, customer/admin/staff RBAC/ownership, procedure/trigger/transaction và R2 images.
- [ ] Unit/integration/E2E/lint/build, negative/concurrency checks có actual, fix lỗi quan trọng, skip minh bạch. Không dữ liệu demo bị bẩn.
- [ ] Secret scan an toàn, no credentials/PII/client secrets/mở quyền thừa.
- [ ] Repo mới push verified và Vercel deployment URL mở được (preview/production theo phê duyệt). Không sửa project cũ.
- [ ] README, ERD, 3NF/data dictionary, SQL demo & evidence, test report, deployment report.
- [ ] Báo cáo tiếng Việt cuối: những gì thực sự hoàn thành, PASS/FAIL/SKIP, link repo/deploy, file SQL/log và cách tìm, cách chạy local, kết nối ngắn pgAdmin, kịch bản demo giảng viên, hạn chế/blocker và hành động tôi cần làm.

BẮT ĐẦU NGAY: inventory workspace và tools, test skills/MCP Supabase/R2, xác minh target, đọc schema và repo cũ nếu có quyền, kiểm tra pgsql/pgAdmin, lập kế hoạch và điều phối agents; rồi làm lần lượt Bước 11–16. Không dừng ở kế hoạch suông. Giữ Lite đúng yêu cầu giảng viên, mọi bằng chứng phải thật.
