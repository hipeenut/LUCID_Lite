# MCP & Service Connection Report — LUCID_Lite

> Generated during Pre-Flight verification on **2026-12-31T07:55:00+07:00** (UTC `2026-12-31T00:55:00Z`).
> All probes used least-privilege read-only operations. Secrets, tokens, passwords, and raw hashes were never printed or stored.

## Summary Matrix

| Service / MCP | Status | Actual Tool / CLI Used | Verified Target | Notes & Fallback |
|---|---|---|---|---|
| **Supabase MCP** | **PASS** (Control/Read) | `supabase_mcp` (`list_organizations`, `list_projects`, `execute_sql`) | Org `LUCID-Lite` (`tfhmvukrzcpwxwaddaar`), Project `lucid-lite` (`hgcpnppywvycxjzfxnqr`), Region `eu-west-1`, Status `ACTIVE_HEALTHY`, PostgreSQL `17.12` | Live audit `37/37 PASS` (Step 10A already applied). `lucid_lite_backend` is currently `NOLOGIN NOINHERIT`; runtime `pg` connection requires user to set password + `ALTER ROLE lucid_lite_backend LOGIN` and populate `.env`. |
| **Cloudflare / R2 MCP** | **PARTIAL / FAIL (R2 scope)** | `cloudflare_cloudflare` (`whoami`, `execute`) | Account `524b6d4651969bbb39713bb857048ff1` (`nguyenhailamnd2006@gmail.com`) | `whoami` PASS, `GET /accounts` PASS, `GET /accounts/.../r2/buckets` returned HTTP `403` (`code: 10000` — OAuth connection lacks `workers-r2.*` scopes). **Fallback:** Data plane & smoke checks via official AWS SDK v3 (`@aws-sdk/client-s3`) with bucket-scoped S3 API token for new bucket `lucid-lite-images` after user confirmation. |
| **GitHub** | **PASS** (CLI Fallback) | `gh` CLI (`gh auth status`, `gh repo view`, `gh api`) | Authenticated user `hipeenut` (`repo`, `workflow`, `read:org`, `gist` scopes). Ref repo `hipeenut/LUCID` (public, read-only) verified; target repo `hipeenut/LUCID_Lite` confirmed available (does not exist yet). | No GitHub MCP server configured in workspace; official `gh` CLI is installed and authenticated. |
| **Vercel** | **PASS** | `vercel-plugin_vercel` (`get_auth_user`, `list_teams`, `list_projects`) | User `iamhailam` (`nguyenhailamnd2006@gmail.com`), Team `Hailam1206` (`team_C2CaGLlIFRYY3L2x2Ey5fqxd`, Hobby plan). Existing projects: `lucid-fashion-boutique` (old LUCID — untouched), `ngocson` (untouched). | Ready to create new single project `lucid-lite` linked to private repo `hipeenut/LUCID_Lite` after user confirms repo creation & configures server env secrets. |
| **Browser / Playwright MCP** | **PASS** | `playwright` (`browser_tabs`), `chrome-devtools` (`list_pages`) | Local browser automation ready (`about:blank` tab accessible) | Both `playwright` and `chrome-devtools` MCP servers responded cleanly for live UI/network/console verification. |
| **Docs MCP (Context7)** | **PASS** | `context7` (`resolve-library-id`, `query-docs`) | `/websites/supabase_guides`, `/websites/vercel` | Verified Supavisor shared pooler format (`[ROLE].[PROJECT-REF]`, port `6543` transaction mode / `5432` session mode, `sslmode=verify-full`, no prepared statements in transaction mode) and Vercel single-project Vite SPA + Express serverless pattern. |

## Detailed Probe Evidence

### 1. Supabase MCP (`hgcpnppywvycxjzfxnqr`)
- `SELECT current_database(), current_user, version();`
  - `current_database`: `postgres`
  - `current_user`: `postgres`
  - `version`: `PostgreSQL 17.12 on aarch64-unknown-linux-gnu, compiled by gcc (GCC) 15.2.0, 64-bit`
- Role check (`pg_roles` for `lucid_lite_backend`):
  - `rolcanlogin=false`, `rolsuper=false`, `rolcreaterole=false`, `rolcreatedb=false`, `rolreplication=false`, `rolbypassrls=false`, `rolinherit=false`.
- Step 10B Read-Only Acceptance Audit (`LUCID_Lite_10_audit.sql`): **37 / 37 PASS**
  - Structure: 6 schemas, 20 tables, 100 columns, 5 views (`security_invoker=true`), 4 business functions, 4 trigger functions, 4 procedures, 4 enabled triggers, 20 PK, 21 FK, 12 UNIQUE, 44 CHECK, 39 indexes (32 constraint + 7 custom), 0 invalid constraints/indexes.
  - Security: 20 RLS-enabled tables, 29 policies, 0 `SECURITY DEFINER` routines, 0 `anon`/`authenticated` schema privileges, 1 least-privilege backend role.
  - Integrity & Reporting: 0 missing/negative/unreconciled inventory, 0 empty receipts/orders, 0 invalid order totals/timestamps/history transitions, 0 invalid reviews (`sales.reviews.created_at` default confirmed `clock_timestamp()`), 0 reporting mismatches.
- Live Seed Row Counts (20 tables):
  - `accounts.users`: 33 (1 ADMIN, 2 STAFF, 30 CUSTOMER — all active)
  - `accounts.addresses`: 30
  - `catalog.categories`: 6 | `brands`: 4 | `colors`: 5 | `sizes`: 4 | `products`: 24 | `product_variants`: 96 | `product_images`: 0
  - `warehouse.suppliers`: 3 | `inventory`: 96 | `stock_receipts`: 3 | `stock_receipt_items`: 93
  - `marketing.vouchers`: 6 (`LITE10`, `LITE20`, `LITE50`, `EXPIRED10`, `FUTURE30`, `DISABLED20`)
  - `sales.carts`: 30 | `cart_items`: 20 | `orders`: 90 (50 COMPLETED, 10 PENDING, 10 CONFIRMED, 10 SHIPPING, 10 CANCELLED) | `order_items`: 180 | `order_status_history`: 285 | `reviews`: 25

### 2. Runtime Connectivity Status (Separate from MCP!)
> **Important:** MCP Supabase access does **not** prove runtime `node-postgres` connectivity, and Cloudflare `whoami` does **not** prove R2 S3 upload/read works.

| Runtime Layer | Status | Verification Command | Blocker (if any) |
|---|---|---|---|
| Node `pg` → Supabase (`lucid_lite_backend`) | **PASS** | `npm run db:check` | Connected via Transaction Pooler `:6543` (`verify-full` with `prod-ca-2021.crt`) as `lucid_lite_backend`, PostgreSQL `17.12`, 20 tables, 5 views, `fn_search_products(1)` OK. Evidence in `database/evidence/db_check_output.txt`. |
| Node AWS SDK v3 → Cloudflare R2 (`lucid-lite-images`) | **PASS** | `npm run r2:check -- --write-smoke` | Verified `HeadBucket`, `ListObjectsV2`, `PutObject`, `HeadObject` (33 bytes), `GetObject`, `DeleteObject` cleanup, plus 24 real product images uploaded & verified over HTTPS (`HTTP 200`, `image/jpeg`, `immutable`). Evidence in `database/evidence/r2_check_output.txt`. |
| Local PostgreSQL 17 CLI (`psql` / `pg_dump`) | **PASS (Verified Live)** | `psql (PostgreSQL) 17.12` | Executed all 8 SQL demo scripts (`01..08`) + 4 CSV exports via Session Pooler `:5432` (`verify-full`) with `exit=0` (8/8 PASS). Evidence in `database/evidence/EVIDENCE_INDEX.md`. |
| Vercel Deployment Runtime | **READY (Awaiting Repo & Env)** | `vercel-plugin_vercel` | Authenticated (`Hailam1206`); awaiting user confirmation to create `hipeenut/LUCID_Lite` & new Vercel project `lucid-lite` with server env secrets |
