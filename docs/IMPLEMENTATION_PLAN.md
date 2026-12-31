# Implementation Plan — LUCID_Lite (Steps 11–16)

## 1. Project Scope & Invariants
- **Goal**: Build, verify, document, and deploy **LUCID_Lite**, a streamlined luxury-minimalist Vietnamese fashion e-commerce web app backed strictly by the deployed 6-schema / 20-table PostgreSQL 17 database on Supabase (`lucid-lite`, ref `hgcpnppywvycxjzfxnqr`).
- **Strict Scope Guardrails**:
  - Keep exact 20 tables / 6 schemas (`accounts`, `catalog`, `warehouse`, `marketing`, `sales`, `reporting`) and 3NF design.
  - Zero unauthorized DDL, zero auto-migrations, zero re-running reference SQL, zero modifying `lucid_uat` or `hipeenut/LUCID`.
  - No out-of-scope features (no membership tiers, loyalty points, wishlist, chatbot, multivendor, online payment, returns, shipment tracking tables, Redis, ORM/Prisma, Supabase Auth).
  - COD only (`shipping_fee = 30000` VND via `sales.sp_checkout`), fixed-amount vouchers, 1 review per `order_item_id`, R2 `object_key` stored in `catalog.product_images` (no binary blobs in DB).

## 2. Architecture Overview
- **Single-repo / Single-origin layout** (optimized for Vercel Fluid Compute + Vite SPA):
  - `server/`: Express 5 (JavaScript ESM), `pg` (parameterized SQL), `bcryptjs`, `jsonwebtoken`, `zod`, `@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner`, `multer` (memoryStorage only), `helmet`, `express-rate-limit`.
  - `client/`: React 19, Vite, Tailwind CSS v4 (`@tailwindcss/vite`), React Router v7, `lucide-react`, `recharts`. Luxury & Minimalism palette (`#111111` ink, `#F6F4EF` cream, `#FAF9F6` alabaster, `#B49B72` / `#7A6037` bronze, `Cormorant Garamond` + `Inter`), Vietnamese UI & VND formatting.
  - `api/index.mjs`: Serverless Express entrypoint for Vercel (`/api/*` -> `api/index.mjs`, SPA fallback `/((?!api/).*)` -> `/index.html`).
  - `database/`: `reference/` (historical read-only SQL; `private/` gitignored), `demo/` (8 pgAdmin-ready Vietnamese educational scripts), `evidence/` (sanitized execution outputs, CSV, EXPLAIN plans, index).
  - `docs/`: `MCP_CONNECTION_REPORT.md`, `IMPLEMENTATION_PLAN.md`, `API_CONTRACT.md`, `PROGRESS.md`, `TOOLS_SETUP.md`, `SQL_DEFENSE_GUIDE.md`, `TEST_REPORT.md`, `DEPLOYMENT.md`.

## 3. Agent Coordination Model
- **Lead Agent**: Owns contracts (`API_CONTRACT.md`, DB invariants), security boundaries, integration, merge review, and final verification.
- **Database & Evidence Agent**: Introspection, 3NF/FD proof, 8 SQL demo scripts in `database/demo/`, `database/README.md`, `docs/SQL_DEFENSE_GUIDE.md`, `psql` evidence capture.
- **Backend Agent**: `server/` core (env validation, TLS-verified `pg` pool, auth/JWT/HttpOnly cookie + CSRF, RBAC/ownership middleware, error mapper, all business routes calling DB FN/SP/Views).
- **R2 & DevOps Agent**: Cloudflare R2 S3 service, magic-byte file validation, compensation rollback, `r2:check` / `db:check` scripts, demo bootstrap script, `vercel.json`, `.github/workflows/ci.yml`, GitHub & Vercel deploy.
- **Frontend Agent**: `client/` storefront (home, listing/search/filter/pagination, product detail/variants/reviews, cart, COD checkout with voucher, auth, account/addresses/orders/reviews) + admin/staff portal (dashboard, catalog/SKU/images, orders, vouchers, suppliers/receipts, low stock, admin user management).
- **QA / Security Agent**: Unit tests, Express+pg integration & concurrency tests, negative security tests (IDOR, RBAC, SQLi, forged JWT, disabled account, double cancel, receipt immutability), Playwright E2E browser inspection, secret scanning.

## 4. Phase Breakdown (Steps 11–16)
1. **Pre-Flight & Tools**: Probe MCPs, verify Supabase 37/37 audit, verify PG 17.12 `psql`/`pg_dump`, install pgAdmin 4, create `.gitignore` & docs.
2. **Step 11 — Backend Core & Auth**: `server/src/config`, `db/pool.js`, `middleware/auth.js`, `middleware/csrf.js`, `middleware/errorHandler.js`, `utils/validators.js`, health/readiness, auth endpoints, `db:check`, controlled demo-account bootstrap script.
3. **Step 12 — Business APIs**: Public catalog/products/reviews, customer addresses/cart/checkout/orders/reviews, staff+admin catalog/orders/vouchers/suppliers/receipts/reporting, admin user management. 100% backed by DB objects (`fn_search_products`, `fn_voucher_discount`, `fn_can_review`, `fn_revenue_summary`, `sp_upsert_cart_item`, `sp_checkout`, `sp_change_order_status`, `sp_post_receipt`, 5 reporting views, 4 triggers).
4. **Step 13 — Cloudflare R2**: `@aws-sdk/client-s3` integration, admin/staff-only upload (direct <=4MB + presigned PUT + `HeadObject` verify), magic-byte validation (JPG/PNG/WebP), key prefix `lucid-lite/products/{productId}/{uuid}.{ext}`, DB-R2 failure compensation, `r2:check` smoke script, real product image upload & browser render check.
5. **Step 14 — Frontend**: Complete Vietnamese/VND React+Vite+Tailwind storefront & admin/staff console, 100% live APIs, accessible keyboard/focus/labels, responsive desktop & mobile, Playwright visual/console/network verification.
6. **Step 15 — SQL Defense Package & Full Testing**: `database/demo/01..08`, real `psql` execution logs/CSV/EXPLAIN plans in `database/evidence/`, `docs/SQL_DEFENSE_GUIDE.md` (ERD, 20-table dictionary, FD/3NF proof, 15+ Q&A, 10–15 min demo script), unit + integration + concurrency + negative + E2E tests, `docs/TEST_REPORT.md`.
7. **Step 16 — GitHub & Vercel**: Secret scan, private repo `hipeenut/LUCID_Lite`, GitHub Actions CI, single-project Vercel preview deploy & live verification, production promote after user approval, `docs/DEPLOYMENT.md`.

## 5. Key Risks & Mitigations
| Risk | Mitigation |
|---|---|
| `lucid_lite_backend` is `NOLOGIN` | Provide exact SQL + `psql \password` steps for user; never hardcode or ask for password in chat. |
| Transaction pooler breaks named prepared statements | Never pass `name` to `pg` queries; keep pool `max <= 5`, strict TLS verification (`rejectUnauthorized: true`). |
| Mutating `POSTED` receipts or bypassing procedures | Enforce `FOR UPDATE` header lock on DRAFT edits; call SPs exclusively for cart/checkout/status/receipt-post. |
| Test mutations dirtying demo dataset | All live verification SQL uses `BEGIN ... ROLLBACK` or isolated fixtures; integration tests run on isolated rollback transactions or confirmed separate test DB; clean up any R2 smoke objects. |
| Accidental commit of raw seed hashes or secrets | `.gitignore` created BEFORE `git init`, pre-push secret scanner inspects working tree, staged diff, and git history. |
