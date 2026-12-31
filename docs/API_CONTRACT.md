# API Contract & Role Matrix — LUCID_Lite

> Base path: `/api` (same-origin on Vercel & local Vite proxy).
> Content-Type: `application/json` (except `POST /api/admin/products/:productId/images/upload` which accepts `multipart/form-data`).
> IDs (`BIGINT`) are serialized as **strings**. Currency (`NUMERIC(14,0)`) is integer **VND** (exact integer strings/safe numbers). Timestamps are ISO-8601 UTC; reporting daily buckets use `Asia/Ho_Chi_Minh`.

## 1. Authentication & CSRF Strategy
- **Session Transport**: `HttpOnly`, `SameSite=Lax`, `Secure` (production HTTPS) cookie `lucid_lite_token` containing a signed HS256 JWT (`{ sub: userId, jti }`, 24h expiry).
- **CSRF Protection**: All cookie-authenticated mutations (`POST`, `PUT`, `PATCH`, `DELETE`) require header `X-Requested-With: XMLHttpRequest` AND same-origin `Origin`/`Referer` check (when present). `Authorization: Bearer <token>` is also accepted for automated API tests and never stored in `localStorage` by the browser UI.
- **Live DB Verification**: Every protected route re-checks `accounts.users` (`is_active`, `role`) by `user_id` so disabled accounts and role changes take effect immediately (`401` if inactive/missing, `403` if role insufficient).
- **Error Envelope**: `{ error: { code, message, details? } }` — never exposes SQL stack traces, schema internals, `password_hash`, or credentials.

## 2. Role Access Matrix

| Capability | Public | CUSTOMER | STAFF | ADMIN | Enforcement |
|---|:---:|:---:|:---:|:---:|---|
| Health / Ready / Catalog / Products / Product Reviews | ✓ | ✓ | ✓ | ✓ | Public (`is_active = true` filtered) |
| Register / Login / Logout / Me / Change Password | ✓ (reg/login) | ✓ | ✓ | ✓ | Register forces `role = 'CUSTOMER'` |
| Own Addresses CRUD | ✗ | ✓ | ✗ | ✗ | `requireRole('CUSTOMER')` + `WHERE user_id = req.user.user_id` |
| Own Cart & Voucher Preview | ✗ | ✓ | ✗ | ✗ | `requireRole('CUSTOMER')` + `sp_upsert_cart_item` / `fn_voucher_discount` |
| Checkout (COD) & Own Orders / Cancel / Reviews | ✗ | ✓ | ✗ | ✗ | `sp_checkout`, `sp_change_order_status`, `fn_can_review`, ownership `WHERE` |
| Admin Dashboard & Reporting Views | ✗ | ✗ | ✓ | ✓ | `requireRole('ADMIN', 'STAFF')` |
| Catalog, Variants, R2 Images, Vouchers, Suppliers, Receipts | ✗ | ✗ | ✓ | ✓ | `requireRole('ADMIN', 'STAFF')` |
| All Orders Read & Status Transitions | ✗ | ✗ | ✓ | ✓ | `requireRole('ADMIN', 'STAFF')` + `sp_change_order_status` |
| User Listing & Active/Role Management | ✗ | ✗ | ✗ | ✓ | `requireRole('ADMIN')` + blocks self-lockout & last-admin disable/demote |

## 3. Endpoint Specification & Database Object Mapping

### A. System & Health
| Method & Path | Auth | Purpose | Database Object(s) |
|---|---|---|---|
| `GET /api/health` | Public | Liveness check (`{ status: 'ok', service: 'lucid-lite', timestamp }`) | None (no DB info exposed) |
| `GET /api/ready` | Public | Readiness check (`200` or `503`, generic status only) | `SELECT 1` |

### B. Authentication & Profile
| Method & Path | Auth | Purpose | Database Object(s) |
|---|---|---|---|
| `POST /api/auth/register` | Public | Register active `CUSTOMER` (`email`, `password`, `full_name`, `phone?`), hash via `bcryptjs`, set cookie | `INSERT accounts.users` |
| `POST /api/auth/login` | Public | Verify active user & bcrypt hash, issue JWT cookie | `SELECT accounts.users` |
| `POST /api/auth/logout` | Any | Clear auth cookie | None |
| `GET /api/auth/me` | Authenticated | Return fresh user profile (no `password_hash`) | `SELECT accounts.users` |
| `PATCH /api/auth/me` | Authenticated | Update own `full_name`, `phone` only | `UPDATE accounts.users` |
| `POST /api/auth/change-password` | Authenticated | Verify `current_password`, update `password_hash` | `SELECT` + `UPDATE accounts.users` |

### C. Public Storefront Catalog
| Method & Path | Auth | Purpose | Database Object(s) |
|---|---|---|---|
| `GET /api/catalog/filters` | Public | Lists categories, brands, colors, sizes | `catalog.categories`, `brands`, `colors`, `sizes` |
| `GET /api/products` | Public | Search/filter/paginate active products (`q`, `category_id`, `brand_id`, `gender`, `page`, `limit`, allowlisted `sort`) | `catalog.fn_search_products(...)`, `reporting.vw_product_summary` |
| `GET /api/products/:slugOrId` | Public | Active product detail, active variants with stock, ordered images (resolved R2 URLs), customer reviews (display name only) | `catalog.products`, `product_variants`, `warehouse.inventory`, `product_images`, `sales.reviews`, `order_items`, `orders`, `accounts.users` (first/full name only) |

### D. Customer Account, Cart, Checkout, Orders & Reviews
| Method & Path | Auth | Purpose | Database Object(s) |
|---|---|---|---|
| `GET /api/addresses` | CUSTOMER | List own shipping addresses | `accounts.addresses` (`idx_addresses_user`) |
| `POST /api/addresses` | CUSTOMER | Create shipping address for `req.user.user_id` | `INSERT accounts.addresses` |
| `PATCH /api/addresses/:addressId` | CUSTOMER | Update own shipping address (`404` if not owned) | `UPDATE accounts.addresses` |
| `DELETE /api/addresses/:addressId` | CUSTOMER | Delete own shipping address (`404` if not owned) | `DELETE accounts.addresses` |
| `GET /api/cart` | CUSTOMER | Read own cart lines with current variant prices, stock, primary image, computed subtotal | `sales.carts`, `cart_items`, `product_variants`, `products`, `colors`, `sizes`, `inventory`, `product_images` |
| `PUT /api/cart/items` | CUSTOMER | Set SKU quantity (`0` removes item) | `CALL sales.sp_upsert_cart_item(userId, variantId, qty)` |
| `DELETE /api/cart/items/:variantId` | CUSTOMER | Remove SKU from cart | `CALL sales.sp_upsert_cart_item(userId, variantId, 0)` |
| `POST /api/cart/voucher-preview` | CUSTOMER | Validate voucher code against server-computed cart subtotal | `marketing.vouchers` + `marketing.fn_voucher_discount(voucherId, subtotal, now)` |
| `POST /api/orders/checkout` | CUSTOMER | Checkout entire cart as COD (`address_id`, `voucher_code?`) | `CALL sales.sp_checkout(userId, addressId, voucherCode, NULL::bigint)` -> returns `order_id` + `trg_order_status_history` |
| `GET /api/orders` | CUSTOMER | List own orders paginated (`idx_orders_user_created`) | `sales.orders`, `reporting.vw_order_totals` |
| `GET /api/orders/:orderId` | CUSTOMER | Own order detail, snapshot address, line items + `can_review` + existing review, status timeline | `sales.orders`, `vw_order_totals`, `order_items`, `order_status_history`, `sales.reviews`, `sales.fn_can_review` |
| `POST /api/orders/:orderId/cancel` | CUSTOMER | Cancel own `PENDING`/`CONFIRMED` order & restock once | `CALL sales.sp_change_order_status(userId, orderId, 'CANCELLED')` |
| `POST /api/reviews` | CUSTOMER | Create review for completed own order item | `sales.fn_can_review` + `INSERT sales.reviews` (`trg_validate_review`) |
| `PATCH /api/reviews/:orderItemId` | CUSTOMER | Update own review `rating`/`content` | Ownership check + `UPDATE sales.reviews` (`trg_validate_review`) |

### E. Admin & Staff Management
| Method & Path | Auth | Purpose | Database Object(s) |
|---|---|---|---|
| `GET /api/admin/dashboard` | STAFF, ADMIN | Revenue summary (`from`, `to`), daily series, top selling products, low stock, order counts by status. Separates `net_merchandise_revenue`, `shipping_collected`, `cod_collected`. | `reporting.fn_revenue_summary`, `vw_daily_revenue`, `vw_best_selling_products`, `vw_low_stock`, `sales.orders` |
| `GET /api/admin/inventory/low-stock` | STAFF, ADMIN | Active SKUs with `stock_quantity <= 5` | `reporting.vw_low_stock` |
| `GET/POST/PATCH/DELETE /api/admin/categories` | STAFF, ADMIN | Manage categories (FK protects referenced rows) | `catalog.categories` |
| `GET/POST/PATCH/DELETE /api/admin/brands` | STAFF, ADMIN | Manage brands | `catalog.brands` |
| `GET/POST/PATCH/DELETE /api/admin/colors` | STAFF, ADMIN | Manage colors (`#RRGGBB`) | `catalog.colors` |
| `GET/POST/PATCH/DELETE /api/admin/sizes` | STAFF, ADMIN | Manage sizes | `catalog.sizes` |
| `GET /api/admin/products` | STAFF, ADMIN | List all products (including inactive) with variant/stock summary | `reporting.vw_product_summary` |
| `GET /api/admin/products/:productId` | STAFF, ADMIN | Full product detail with all variants, stock, and images | `catalog.products`, `product_variants`, `inventory`, `product_images` |
| `POST /api/admin/products` | STAFF, ADMIN | Create product | `INSERT catalog.products` |
| `PATCH /api/admin/products/:productId` | STAFF, ADMIN | Update or deactivate product (`is_active`) | `UPDATE catalog.products` |
| `POST /api/admin/products/:productId/variants` | STAFF, ADMIN | Create SKU (auto-creates `inventory=0` via trigger) | `INSERT catalog.product_variants` + `trg_init_inventory` |
| `PATCH /api/admin/variants/:variantId` | STAFF, ADMIN | Update `selling_price` or `is_active` only (identity immutable) | `UPDATE catalog.product_variants` |
| `POST /api/admin/products/:productId/images/upload` | STAFF, ADMIN | Direct upload JPG/PNG/WebP (<=4MB, magic-byte verified) to R2 + insert metadata (compensates R2 on DB error) | Cloudflare R2 `PutObject` + `INSERT catalog.product_images` |
| `POST /api/admin/products/:productId/images/presign` | STAFF, ADMIN | Issue presigned R2 PUT URL for valid image MIME/size under `lucid-lite/products/:id/` | Cloudflare R2 presigned PUT |
| `POST /api/admin/products/:productId/images/confirm` | STAFF, ADMIN | Verify uploaded object via R2 `HeadObject` (size/type/prefix), then insert metadata | Cloudflare R2 `HeadObject` + `INSERT catalog.product_images` |
| `PATCH /api/admin/images/:imageId` | STAFF, ADMIN | Update `alt_text` or `sort_order` | `UPDATE catalog.product_images` |
| `DELETE /api/admin/images/:imageId` | STAFF, ADMIN | Delete DB row and remove R2 object (only under `lucid-lite/` prefix) | `DELETE catalog.product_images` + R2 `DeleteObject` |
| `GET /api/admin/orders` | STAFF, ADMIN | List/filter orders by status (`idx_orders_status_created`) | `sales.orders`, `vw_order_totals`, `accounts.users` |
| `GET /api/admin/orders/:orderId` | STAFF, ADMIN | Order details, items, history | `sales.orders`, `vw_order_totals`, `order_items`, `order_status_history` |
| `PATCH /api/admin/orders/:orderId/status` | STAFF, ADMIN | Advance/cancel order via procedure | `CALL sales.sp_change_order_status(actorId, orderId, newStatus)` |
| `GET/POST/PATCH /api/admin/vouchers` | STAFF, ADMIN | List, create, update/deactivate vouchers (`code` immutable) | `marketing.vouchers` |
| `GET/POST/PATCH /api/admin/suppliers` | STAFF, ADMIN | List, create, update/deactivate suppliers | `warehouse.suppliers` |
| `GET /api/admin/receipts` | STAFF, ADMIN | List stock receipts (filter by supplier/status) | `warehouse.stock_receipts`, `suppliers`, `users` |
| `POST /api/admin/receipts` | STAFF, ADMIN | Create `DRAFT` stock receipt (`created_by = req.user.user_id`) | `INSERT warehouse.stock_receipts` |
| `GET /api/admin/receipts/:receiptId` | STAFF, ADMIN | Receipt header + line items | `warehouse.stock_receipts`, `stock_receipt_items` |
| `DELETE /api/admin/receipts/:receiptId` | STAFF, ADMIN | Delete `DRAFT` receipt (cascades lines in tx after `FOR UPDATE` header lock) | `DELETE stock_receipt_items` + `DELETE stock_receipts` |
| `PUT /api/admin/receipts/:receiptId/items` | STAFF, ADMIN | Upsert DRAFT line item (`FOR UPDATE` header lock -> `INSERT ... ON CONFLICT DO UPDATE`, guarded by `trg_protect_receipt_items`) | `warehouse.stock_receipts` (`FOR UPDATE`), `stock_receipt_items` |
| `DELETE /api/admin/receipts/:receiptId/items/:variantId` | STAFF, ADMIN | Delete DRAFT line item (`FOR UPDATE` header lock) | `warehouse.stock_receipts` (`FOR UPDATE`), `stock_receipt_items` |
| `POST /api/admin/receipts/:receiptId/post` | STAFF, ADMIN | Post receipt `DRAFT -> POSTED` & increase stock once | `CALL warehouse.sp_post_receipt(actorId, receiptId)` |
| `GET /api/admin/users` | ADMIN | List users (no `password_hash`) | `accounts.users` |
| `PATCH /api/admin/users/:userId` | ADMIN | Update `role` / `is_active` (blocks self-change & disabling/demoting last active ADMIN) | `accounts.users` (`FOR UPDATE` transaction) |

## 4. PostgreSQL SQLSTATE → HTTP Status Mapping
| PostgreSQL SQLSTATE | Meaning in LUCID_Lite | HTTP Status |
|---|---|---|
| `22023`, `22P02` | Invalid parameter / syntax / voucher rule (`fn_*`, `sp_*`) | `400 Bad Request` |
| `42501` | Insufficient privilege / ownership / active role check | `403 Forbidden` |
| `23505` | Unique violation (duplicate email, slug, SKU, voucher code, review) | `409 Conflict` |
| `23503` | Foreign key violation (referenced record / invalid FK) | `409 Conflict` (on delete) or `400 Bad Request` (on insert/update) |
| `23514` | Check constraint violation | `400 Bad Request` |
| `55000` | Business rule violation (stock insufficient, illegal status transition, posted receipt immutable, review before completed) | `409 Conflict` |
