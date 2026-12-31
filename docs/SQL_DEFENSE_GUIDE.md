# Cẩm nang Vấn đáp Cơ sở dữ liệu — LUCID_Lite (PostgreSQL 17)

> **Hệ quản trị CSDL:** PostgreSQL 17 (`17.12`) triển khai trên Supabase (`lucid-lite`, `eu-west-1`)  
> **Quy mô cốt lõi:** `6` schema · `20` bảng vật lý (`100` cột) · `20` PK · `21` FK · `12` UNIQUE · `44` CHECK · `5` View (`security_invoker`) · `4` Business Function · `4` Trigger Function · `4` Procedure · `4` Trigger · `39` Index (`32` constraint + `7` custom) · `29` RLS Policy  
> **Kết quả nghiệm thu Bước 10B:** `37/37 PASS` (chỉ đọc qua Supabase MCP tại [MCP_CONNECTION_REPORT.md](file:///c:/ProjectGit/LUCID%20Lite/docs/MCP_CONNECTION_REPORT.md)).

---

## 1. Bài toán & Phạm vi tinh gọn LUCID_Lite (so với LUCID đầy đủ)

**LUCID_Lite** là hệ thống thương mại điện tử thời trang tối giản (Việt Nam, đơn vị tiền tệ **VND số nguyên** `NUMERIC(14,0)`), được thiết kế lại tinh gọn từ hệ thống lớn LUCID để tập trung tối đa vào **chất lượng thiết kế CSDL quan hệ (3NF), giao dịch ACID, toàn vẹn dữ liệu ở tầng DBMS và bảo mật phân tầng**.

| Khía cạnh | LUCID đầy đủ (tham chiếu) | LUCID_Lite (phạm vi chuẩn khóa học) | Lý do tinh gọn |
|---|---|---|---|
| **Quy mô CSDL** | Nhiều module mở rộng (membership, loyalty, wishlist, chatbot, thanh toán online, đổi trả, vận đơn nhiều hãng…) | Đúng **6 schema / 20 bảng / 100 cột** | Tập trung vào vòng đời lõi: Danh mục → Nhập kho → Giỏ hàng → Đặt đơn COD → Giao hàng → Đánh giá → Báo cáo |
| **Thanh toán** | Nhiều cổng thanh toán online | **COD duy nhất** (`shipping_fee = 30000` VND trong `sp_checkout`, ghi nhận doanh thu khi `COMPLETED`) | Tránh phụ thuộc webhook bên thứ 3; quy tắc thu COD rõ ràng |
| **Khuyến mãi** | Flash sale, tier, tích điểm, voucher % & giới hạn lượt | **Voucher giảm tiền cố định** (`marketing.vouchers`), hiệu lực `[starts_at, ends_at)`, `min_order_amount`, giảm tối đa `subtotal` | Giữ ràng buộc nghiệp vụ sắc gọn, chứng minh được tính lịch sử (`discount_amount` snapshot) |
| **Đánh giá** | Nhiều loại media/phản hồi | **Tối đa 1 đánh giá / `order_item_id`** (PK = FK 1:1), chỉ khi đơn `COMPLETED` | Khóa chính tự nhiên chống đánh giá trùng ngay cả khi request đồng thời |
| **Kho vận** | Đa kho, chuyển kho, hoàn trả | **Một kho duy nhất** (`warehouse.inventory` 1:1 với SKU), nhập kho theo phiếu `DRAFT → POSTED` | Bảo đảm bất biến đối soát tồn kho: `SUM(nhập POSTED) - SUM(đặt không hủy) = SUM(inventory)` |
| **Lưu trữ ảnh** | CDN / đa nguồn | Lưu `object_key` nhẹ trong `catalog.product_images`, tệp ảnh nằm trên **Cloudflare R2** | Không phình dung lượng PostgreSQL bằng `BYTEA` |

---

## 2. Kiến trúc 6 Schema & Lý do phân tách

Thay vì đổ toàn bộ 20 bảng vào schema `public`, LUCID_Lite tách rõ **6 miền trách nhiệm (bounded contexts)**:

| Schema | Số bảng | Số cột | Đối tượng khác | Vai trò & lý do phân tách |
|---|---:|---:|---|---|
| **`accounts`** | 2 | 13 | — | Định danh người dùng (`users`) và sổ địa chỉ giao hàng (`addresses`). Tách riêng dữ liệu nhạy cảm (`password_hash`, `role`) để kiểm soát quyền truy cập chặt. |
| **`catalog`** | 7 | 30 | 1 function (`fn_search_products`) | Dữ liệu chủ sản phẩm: `categories`, `brands`, `colors`, `sizes`, `products`, `product_variants` (SKU), `product_images`. Đọc nhiều, ghi ít. |
| **`warehouse`** | 4 | 19 | 1 procedure (`sp_post_receipt`), 2 trigger | Vận hành kho: `suppliers`, `inventory` (1:1 với SKU), `stock_receipts`, `stock_receipt_items`. Cô lập luồng nhập kho với luồng bán hàng. |
| **`marketing`** | 1 | 7 | 1 function (`fn_voucher_discount`) | Quản trị khuyến mãi (`vouchers`). Tạo trước `sales` vì `sales.orders` tham chiếu `voucher_id`. |
| **`sales`** | 6 | 31 | 1 function, 3 procedure, 2 trigger | Giao dịch thương mại tần suất cao: `carts`, `cart_items`, `orders`, `order_items`, `order_status_history`, `reviews`. Nơi tập trung khóa hàng và giao dịch ACID. |
| **`reporting`** | **0** | **0** | **5 views**, 1 function (`fn_revenue_summary`) | Lớp trình diễn/báo cáo thuần logic (`security_invoker = true`), **không chứa bảng vật lý** để không bao giờ phát sinh dữ liệu dư thừa lệch nguồn chân lý. |

---

## 3. Sơ đồ Thực thể — Liên kết (ERD đầy đủ 20 bảng, 21 FK)

```mermaid
erDiagram
    ACCOUNTS_USERS {
        bigint user_id PK
        text email UK
        text password_hash
        text full_name
        varchar phone
        varchar role
        boolean is_active
        timestamptz created_at
    }
    ACCOUNTS_ADDRESSES {
        bigint address_id PK
        bigint user_id FK
        text recipient_name
        varchar recipient_phone
        text address_text
    }
    CATALOG_CATEGORIES {
        bigint category_id PK
        text name UK
    }
    CATALOG_BRANDS {
        bigint brand_id PK
        text name UK
    }
    CATALOG_COLORS {
        bigint color_id PK
        text name UK
        varchar hex_code
    }
    CATALOG_SIZES {
        bigint size_id PK
        text size_code UK
    }
    CATALOG_PRODUCTS {
        bigint product_id PK
        bigint category_id FK
        bigint brand_id FK
        text name
        text slug UK
        text description
        varchar gender
        boolean is_active
        timestamptz created_at
    }
    CATALOG_PRODUCT_VARIANTS {
        bigint variant_id PK
        bigint product_id FK
        bigint color_id FK
        bigint size_id FK
        text sku UK
        numeric selling_price
        boolean is_active
    }
    CATALOG_PRODUCT_IMAGES {
        bigint image_id PK
        bigint product_id FK
        text object_key
        text alt_text
        integer sort_order
    }
    WAREHOUSE_SUPPLIERS {
        bigint supplier_id PK
        text name
        varchar phone
        text email
        text address_text
        boolean is_active
    }
    WAREHOUSE_INVENTORY {
        bigint variant_id PK,FK
        integer stock_quantity
    }
    WAREHOUSE_STOCK_RECEIPTS {
        bigint receipt_id PK
        bigint supplier_id FK
        bigint created_by FK
        varchar status
        text note
        timestamptz created_at
        timestamptz posted_at
    }
    WAREHOUSE_STOCK_RECEIPT_ITEMS {
        bigint receipt_id PK,FK
        bigint variant_id PK,FK
        integer quantity
        numeric unit_cost
    }
    MARKETING_VOUCHERS {
        bigint voucher_id PK
        text code UK
        numeric discount_amount
        numeric min_order_amount
        timestamptz starts_at
        timestamptz ends_at
        boolean is_active
    }
    SALES_CARTS {
        bigint cart_id PK
        bigint user_id FK,UK
        timestamptz created_at
    }
    SALES_CART_ITEMS {
        bigint cart_id PK,FK
        bigint variant_id PK,FK
        integer quantity
    }
    SALES_ORDERS {
        bigint order_id PK
        bigint user_id FK
        bigint voucher_id FK
        text recipient_name
        varchar recipient_phone
        text shipping_address
        numeric shipping_fee
        numeric discount_amount
        varchar status
        timestamptz created_at
        timestamptz completed_at
    }
    SALES_ORDER_ITEMS {
        bigint order_item_id PK
        bigint order_id FK
        bigint variant_id FK
        integer quantity
        numeric unit_price
    }
    SALES_ORDER_STATUS_HISTORY {
        bigint history_id PK
        bigint order_id FK
        varchar old_status
        varchar new_status
        timestamptz created_at
    }
    SALES_REVIEWS {
        bigint order_item_id PK,FK
        smallint rating
        text content
        timestamptz created_at
    }

    ACCOUNTS_USERS ||--o{ ACCOUNTS_ADDRESSES : "owns"
    ACCOUNTS_USERS ||--o{ WAREHOUSE_STOCK_RECEIPTS : "creates"
    ACCOUNTS_USERS ||--o| SALES_CARTS : "has_one"
    ACCOUNTS_USERS ||--o{ SALES_ORDERS : "places"

    CATALOG_CATEGORIES ||--o{ CATALOG_PRODUCTS : "classifies"
    CATALOG_BRANDS ||--o{ CATALOG_PRODUCTS : "manufactures"
    CATALOG_PRODUCTS ||--o{ CATALOG_PRODUCT_VARIANTS : "has_skus"
    CATALOG_PRODUCTS ||--o{ CATALOG_PRODUCT_IMAGES : "has_images"
    CATALOG_COLORS ||--o{ CATALOG_PRODUCT_VARIANTS : "colors"
    CATALOG_SIZES ||--o{ CATALOG_PRODUCT_VARIANTS : "sizes"

    CATALOG_PRODUCT_VARIANTS ||--|| WAREHOUSE_INVENTORY : "tracks_1_to_1"
    WAREHOUSE_SUPPLIERS ||--o{ WAREHOUSE_STOCK_RECEIPTS : "supplies"
    WAREHOUSE_STOCK_RECEIPTS ||--o{ WAREHOUSE_STOCK_RECEIPT_ITEMS : "contains"
    CATALOG_PRODUCT_VARIANTS ||--o{ WAREHOUSE_STOCK_RECEIPT_ITEMS : "received_in"

    MARKETING_VOUCHERS |o--o{ SALES_ORDERS : "applied_to"
    SALES_CARTS ||--o{ SALES_CART_ITEMS : "contains_cascade"
    CATALOG_PRODUCT_VARIANTS ||--o{ SALES_CART_ITEMS : "added_to_cart"
    SALES_ORDERS ||--o{ SALES_ORDER_ITEMS : "contains"
    CATALOG_PRODUCT_VARIANTS ||--o{ SALES_ORDER_ITEMS : "purchased_as"
    SALES_ORDERS ||--o{ SALES_ORDER_STATUS_HISTORY : "audits"
    SALES_ORDER_ITEMS ||--o| SALES_REVIEWS : "reviewed_once"
```

> **Ghi chú hành vi khóa ngoại (21 FK):** Chỉ duy nhất `sales.cart_items(cart_id) → sales.carts(cart_id)` dùng `ON DELETE CASCADE`; toàn bộ **20 FK còn lại** dùng mặc định `NO ACTION` để bảo vệ tuyệt đối dữ liệu lịch sử (không thể xóa danh mục đang có sản phẩm, không thể xóa SKU đã phát sinh nhập kho hay đơn hàng).

---

## 4. Từ điển Dữ liệu (Data Dictionary — Đủ 20 bảng / 100 cột)

### 4.1. Schema `accounts` (2 bảng · 13 cột)

#### 1. `accounts.users` (8 cột)
| Cột | Kiểu dữ liệu | Ràng buộc & Mặc định | Ý nghĩa nghiệp vụ |
|---|---|---|---|
| `user_id` | `BIGINT` | `PK`, `GENERATED ALWAYS AS IDENTITY` | Mã định danh tài khoản |
| `email` | `TEXT` | `NOT NULL`, `UNIQUE`, `CHECK (email = lower(btrim(email)) AND btrim(email) <> '')` | Email đăng nhập đã chuẩn hóa chữ thường, bỏ khoảng trắng |
| `password_hash` | `TEXT` | `NOT NULL`, `CHECK (btrim(password_hash) <> '')` | Chuỗi băm mật khẩu (`bcryptjs`), không bao giờ trả ra frontend |
| `full_name` | `TEXT` | `NOT NULL`, `CHECK (btrim(full_name) <> '')` | Họ tên hiển thị |
| `phone` | `VARCHAR(20)` | Nullable | Số điện thoại liên hệ |
| `role` | `VARCHAR(10)` | `NOT NULL`, `DEFAULT 'CUSTOMER'`, `CHECK (role IN ('ADMIN','STAFF','CUSTOMER'))` | Vai trò nghiệp vụ ứng dụng |
| `is_active` | `BOOLEAN` | `NOT NULL`, `DEFAULT TRUE` | Khóa mềm tài khoản (thay cho xóa cứng) |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL`, `DEFAULT CURRENT_TIMESTAMP` | Thời điểm tạo tài khoản |

#### 2. `accounts.addresses` (5 cột)
| Cột | Kiểu dữ liệu | Ràng buộc & Mặc định | Ý nghĩa nghiệp vụ |
|---|---|---|---|
| `address_id` | `BIGINT` | `PK`, `GENERATED ALWAYS AS IDENTITY` | Mã địa chỉ giao hàng |
| `user_id` | `BIGINT` | `NOT NULL`, `FK → accounts.users(user_id)` | Chủ sở hữu địa chỉ |
| `recipient_name` | `TEXT` | `NOT NULL`, `CHECK (btrim(recipient_name) <> '')` | Tên người nhận mặc định |
| `recipient_phone` | `VARCHAR(20)` | `NOT NULL`, `CHECK (btrim(recipient_phone) <> '')` | SĐT người nhận |
| `address_text` | `TEXT` | `NOT NULL`, `CHECK (btrim(address_text) <> '')` | Địa chỉ giao hàng chi tiết |

### 4.2. Schema `catalog` (7 bảng · 30 cột)

#### 3. `catalog.categories` (2 cột)
| Cột | Kiểu dữ liệu | Ràng buộc & Mặc định | Ý nghĩa nghiệp vụ |
|---|---|---|---|
| `category_id` | `BIGINT` | `PK`, `GENERATED ALWAYS AS IDENTITY` | Mã danh mục |
| `name` | `TEXT` | `NOT NULL`, `UNIQUE`, `CHECK (btrim(name) <> '')` | Tên danh mục duy nhất |

#### 4. `catalog.brands` (2 cột)
| Cột | Kiểu dữ liệu | Ràng buộc & Mặc định | Ý nghĩa nghiệp vụ |
|---|---|---|---|
| `brand_id` | `BIGINT` | `PK`, `GENERATED ALWAYS AS IDENTITY` | Mã thương hiệu |
| `name` | `TEXT` | `NOT NULL`, `UNIQUE`, `CHECK (btrim(name) <> '')` | Tên thương hiệu duy nhất |

#### 5. `catalog.colors` (3 cột)
| Cột | Kiểu dữ liệu | Ràng buộc & Mặc định | Ý nghĩa nghiệp vụ |
|---|---|---|---|
| `color_id` | `BIGINT` | `PK`, `GENERATED ALWAYS AS IDENTITY` | Mã màu sắc |
| `name` | `TEXT` | `NOT NULL`, `UNIQUE`, `CHECK (btrim(name) <> '')` | Tên màu duy nhất |
| `hex_code` | `VARCHAR(7)` | Nullable, `CHECK (hex_code ~ '^#[0-9A-Fa-f]{6}$')` | Mã màu Hex hiển thị swatch trên giao diện |

#### 6. `catalog.sizes` (2 cột)
| Cột | Kiểu dữ liệu | Ràng buộc & Mặc định | Ý nghĩa nghiệp vụ |
|---|---|---|---|
| `size_id` | `BIGINT` | `PK`, `GENERATED ALWAYS AS IDENTITY` | Mã kích cỡ |
| `size_code` | `TEXT` | `NOT NULL`, `UNIQUE`, `CHECK (btrim(size_code) <> '')` | Ký hiệu size (`S`, `M`, `L`, `XL`…) |

#### 7. `catalog.products` (9 cột)
| Cột | Kiểu dữ liệu | Ràng buộc & Mặc định | Ý nghĩa nghiệp vụ |
|---|---|---|---|
| `product_id` | `BIGINT` | `PK`, `GENERATED ALWAYS AS IDENTITY` | Mã sản phẩm cha |
| `category_id` | `BIGINT` | `NOT NULL`, `FK → catalog.categories(category_id)` | Danh mục sản phẩm |
| `brand_id` | `BIGINT` | `NOT NULL`, `FK → catalog.brands(brand_id)` | Thương hiệu sản phẩm |
| `name` | `TEXT` | `NOT NULL`, `CHECK (btrim(name) <> '')` | Tên sản phẩm |
| `slug` | `TEXT` | `NOT NULL`, `UNIQUE`, `CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$')` | Đường dẫn URL thân thiện SEO |
| `description` | `TEXT` | Nullable | Mô tả chi tiết chất liệu/form dáng |
| `gender` | `VARCHAR(10)` | `NOT NULL`, `CHECK (gender IN ('MEN','WOMEN','UNISEX'))` | Đối tượng giới tính |
| `is_active` | `BOOLEAN` | `NOT NULL`, `DEFAULT TRUE` | Trạng thái mở bán |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL`, `DEFAULT CURRENT_TIMESTAMP` | Thời điểm tạo sản phẩm |

#### 8. `catalog.product_variants` (7 cột)
| Cột | Kiểu dữ liệu | Ràng buộc & Mặc định | Ý nghĩa nghiệp vụ |
|---|---|---|---|
| `variant_id` | `BIGINT` | `PK`, `GENERATED ALWAYS AS IDENTITY` | Mã biến thể SKU nội bộ |
| `product_id` | `BIGINT` | `NOT NULL`, `FK → catalog.products(product_id)` | Sản phẩm cha |
| `color_id` | `BIGINT` | `NOT NULL`, `FK → catalog.colors(color_id)` | Màu sắc của SKU |
| `size_id` | `BIGINT` | `NOT NULL`, `FK → catalog.sizes(size_id)` | Kích cỡ của SKU (`UQ (product_id, color_id, size_id)`) |
| `sku` | `TEXT` | `NOT NULL`, `UNIQUE`, `CHECK (btrim(sku) <> '')` | Mã SKU thương mại duy nhất (bất biến sau tạo qua column GRANT) |
| `selling_price` | `NUMERIC(14,0)` | `NOT NULL`, `CHECK (selling_price > 0)` | Giá bán hiện hành (VND nguyên dương) |
| `is_active` | `BOOLEAN` | `NOT NULL`, `DEFAULT TRUE` | Trạng thái mở bán SKU |

#### 9. `catalog.product_images` (5 cột)
| Cột | Kiểu dữ liệu | Ràng buộc & Mặc định | Ý nghĩa nghiệp vụ |
|---|---|---|---|
| `image_id` | `BIGINT` | `PK`, `GENERATED ALWAYS AS IDENTITY` | Mã bản ghi ảnh |
| `product_id` | `BIGINT` | `NOT NULL`, `FK → catalog.products(product_id)` | Sản phẩm sở hữu ảnh |
| `object_key` | `TEXT` | `NOT NULL`, `CHECK (btrim(object_key) <> '')`, `UQ (product_id, object_key)` | Khóa đối tượng trên Cloudflare R2 (`lucid-lite/products/{id}/...`) |
| `alt_text` | `TEXT` | Nullable | Văn bản mô tả thay thế (accessibility) |
| `sort_order` | `INTEGER` | `NOT NULL`, `DEFAULT 0`, `CHECK (sort_order >= 0)` | Thứ tự hiển thị (nhỏ nhất là ảnh đại diện) |

### 4.3. Schema `warehouse` (4 bảng · 19 cột)

#### 10. `warehouse.suppliers` (6 cột)
| Cột | Kiểu dữ liệu | Ràng buộc & Mặc định | Ý nghĩa nghiệp vụ |
|---|---|---|---|
| `supplier_id` | `BIGINT` | `PK`, `GENERATED ALWAYS AS IDENTITY` | Mã nhà cung cấp |
| `name` | `TEXT` | `NOT NULL`, `CHECK (btrim(name) <> '')` | Tên nhà cung cấp |
| `phone` | `VARCHAR(20)` | Nullable | Điện thoại liên hệ |
| `email` | `TEXT` | Nullable | Email liên hệ |
| `address_text` | `TEXT` | Nullable | Địa chỉ nhà cung cấp |
| `is_active` | `BOOLEAN` | `NOT NULL`, `DEFAULT TRUE` | Chỉ NCC active mới được chốt phiếu nhập |

#### 11. `warehouse.inventory` (2 cột)
| Cột | Kiểu dữ liệu | Ràng buộc & Mặc định | Ý nghĩa nghiệp vụ |
|---|---|---|---|
| `variant_id` | `BIGINT` | `PK`, `FK → catalog.product_variants(variant_id)` | Khóa 1:1 với SKU; tự khởi tạo bởi `trg_init_inventory` |
| `stock_quantity` | `INTEGER` | `NOT NULL`, `DEFAULT 0`, `CHECK (stock_quantity >= 0)` | Tồn kho khả dụng hiện tại (không bao giờ âm) |

#### 12. `warehouse.stock_receipts` (7 cột)
| Cột | Kiểu dữ liệu | Ràng buộc & Mặc định | Ý nghĩa nghiệp vụ |
|---|---|---|---|
| `receipt_id` | `BIGINT` | `PK`, `GENERATED ALWAYS AS IDENTITY` | Mã phiếu nhập kho |
| `supplier_id` | `BIGINT` | `NOT NULL`, `FK → warehouse.suppliers(supplier_id)` | Nhà cung cấp giao hàng |
| `created_by` | `BIGINT` | `NOT NULL`, `FK → accounts.users(user_id)` | Nhân viên/Admin lập phiếu |
| `status` | `VARCHAR(10)` | `NOT NULL`, `DEFAULT 'DRAFT'`, `CHECK (status IN ('DRAFT','POSTED'))` | Trạng thái phiếu (chỉ chuyển 1 chiều `DRAFT → POSTED`) |
| `note` | `TEXT` | Nullable | Ghi chú nhập kho |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL`, `DEFAULT CURRENT_TIMESTAMP` | Thời điểm tạo phiếu |
| `posted_at` | `TIMESTAMPTZ` | Nullable, `CHECK ck_receipt_posted_at` (`DRAFT ↔ NULL`, `POSTED ↔ >= created_at`) | Thời điểm chốt phiếu & cộng tồn kho |

#### 13. `warehouse.stock_receipt_items` (4 cột)
| Cột | Kiểu dữ liệu | Ràng buộc & Mặc định | Ý nghĩa nghiệp vụ |
|---|---|---|---|
| `receipt_id` | `BIGINT` | `PK (1/2)`, `FK → warehouse.stock_receipts(receipt_id)` | Phiếu nhập chứa dòng hàng |
| `variant_id` | `BIGINT` | `PK (2/2)`, `FK → catalog.product_variants(variant_id)` | SKU được nhập (mỗi SKU xuất hiện tối đa 1 dòng/phiếu) |
| `quantity` | `INTEGER` | `NOT NULL`, `CHECK (quantity > 0)` | Số lượng nhập dương |
| `unit_cost` | `NUMERIC(14,0)` | `NOT NULL`, `CHECK (unit_cost >= 0)` | Giá vốn nhập (VND nguyên không âm) |

### 4.4. Schema `marketing` (1 bảng · 7 cột)

#### 14. `marketing.vouchers` (7 cột)
| Cột | Kiểu dữ liệu | Ràng buộc & Mặc định | Ý nghĩa nghiệp vụ |
|---|---|---|---|
| `voucher_id` | `BIGINT` | `PK`, `GENERATED ALWAYS AS IDENTITY` | Mã voucher nội bộ |
| `code` | `TEXT` | `NOT NULL`, `UNIQUE`, `CHECK (code ~ '^[A-Z0-9][A-Z0-9_-]*$')` | Mã nhập khuyến mãi (chữ hoa/số, bất biến sau tạo) |
| `discount_amount` | `NUMERIC(14,0)` | `NOT NULL`, `CHECK (discount_amount > 0)` | Mức giảm tiền cố định (VND) |
| `min_order_amount` | `NUMERIC(14,0)` | `NOT NULL`, `DEFAULT 0`, `CHECK (min_order_amount >= 0)` | Giá trị tiền hàng tối thiểu để áp dụng |
| `starts_at` | `TIMESTAMPTZ` | `NOT NULL` | Thời điểm bắt đầu hiệu lực (bao gồm) |
| `ends_at` | `TIMESTAMPTZ` | `NOT NULL`, `CHECK (ends_at > starts_at)` | Thời điểm hết hiệu lực (loại trừ, nửa khoảng `[starts_at, ends_at)`) |
| `is_active` | `BOOLEAN` | `NOT NULL`, `DEFAULT TRUE` | Bật/tắt voucher thay vì xóa lịch sử |

### 4.5. Schema `sales` (6 bảng · 31 cột)

#### 15. `sales.carts` (3 cột)
| Cột | Kiểu dữ liệu | Ràng buộc & Mặc định | Ý nghĩa nghiệp vụ |
|---|---|---|---|
| `cart_id` | `BIGINT` | `PK`, `GENERATED ALWAYS AS IDENTITY` | Mã giỏ hàng |
| `user_id` | `BIGINT` | `NOT NULL`, `UNIQUE`, `FK → accounts.users(user_id)` | Mỗi khách hàng có tối đa 1 giỏ hàng (`1:1`) |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL`, `DEFAULT CURRENT_TIMESTAMP` | Thời điểm khởi tạo giỏ |

#### 16. `sales.cart_items` (3 cột)
| Cột | Kiểu dữ liệu | Ràng buộc & Mặc định | Ý nghĩa nghiệp vụ |
|---|---|---|---|
| `cart_id` | `BIGINT` | `PK (1/2)`, `FK → sales.carts(cart_id) ON DELETE CASCADE` | Giỏ hàng chứa sản phẩm |
| `variant_id` | `BIGINT` | `PK (2/2)`, `FK → catalog.product_variants(variant_id)` | SKU trong giỏ (giỏ **không giữ/trừ tồn kho**) |
| `quantity` | `INTEGER` | `NOT NULL`, `CHECK (quantity > 0)` | Số lượng dự kiến mua (đặt `0` qua procedure sẽ xóa dòng) |

#### 17. `sales.orders` (11 cột)
| Cột | Kiểu dữ liệu | Ràng buộc & Mặc định | Ý nghĩa nghiệp vụ |
|---|---|---|---|
| `order_id` | `BIGINT` | `PK`, `GENERATED ALWAYS AS IDENTITY` | Mã đơn hàng |
| `user_id` | `BIGINT` | `NOT NULL`, `FK → accounts.users(user_id)` | Khách hàng đặt đơn |
| `voucher_id` | `BIGINT` | Nullable, `FK → marketing.vouchers(voucher_id)` | Voucher đã áp dụng (nếu có) |
| `recipient_name` | `TEXT` | `NOT NULL`, `CHECK (btrim(recipient_name) <> '')` | **Snapshot** tên người nhận tại thời điểm đặt |
| `recipient_phone` | `VARCHAR(20)` | `NOT NULL`, `CHECK (btrim(recipient_phone) <> '')` | **Snapshot** SĐT người nhận tại thời điểm đặt |
| `shipping_address` | `TEXT` | `NOT NULL`, `CHECK (btrim(shipping_address) <> '')` | **Snapshot** địa chỉ giao hàng tại thời điểm đặt |
| `shipping_fee` | `NUMERIC(14,0)` | `NOT NULL`, `DEFAULT 30000`, `CHECK (shipping_fee >= 0)` | Phí vận chuyển áp dụng cho đơn (mặc định 30.000 VND) |
| `discount_amount` | `NUMERIC(14,0)` | `NOT NULL`, `DEFAULT 0`, `CHECK >= 0`, `CHECK ck_order_voucher_discount` | **Snapshot** số tiền giảm thực tế (không đổi nếu voucher sửa sau này) |
| `status` | `VARCHAR(10)` | `NOT NULL`, `DEFAULT 'PENDING'`, `CHECK IN ('PENDING','CONFIRMED','SHIPPING','COMPLETED','CANCELLED')` | Trạng thái đơn hàng hiện tại |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL`, `DEFAULT CURRENT_TIMESTAMP` | Thời điểm tạo đơn |
| `completed_at` | `TIMESTAMPTZ` | Nullable, `CHECK ck_order_completed_at` (`COMPLETED ↔ NOT NULL & >= created_at`) | Thời điểm giao thành công và thu COD |

#### 18. `sales.order_items` (5 cột)
| Cột | Kiểu dữ liệu | Ràng buộc & Mặc định | Ý nghĩa nghiệp vụ |
|---|---|---|---|
| `order_item_id` | `BIGINT` | `PK`, `GENERATED ALWAYS AS IDENTITY` | Mã dòng đơn hàng (được `sales.reviews` tham chiếu 1:1) |
| `order_id` | `BIGINT` | `NOT NULL`, `FK → sales.orders(order_id)` | Đơn hàng chứa dòng (`UQ (order_id, variant_id)`) |
| `variant_id` | `BIGINT` | `NOT NULL`, `FK → catalog.product_variants(variant_id)` | SKU đã mua |
| `quantity` | `INTEGER` | `NOT NULL`, `CHECK (quantity > 0)` | Số lượng mua |
| `unit_price` | `NUMERIC(14,0)` | `NOT NULL`, `CHECK (unit_price > 0)` | **Snapshot** đơn giá bán tại thời điểm mua |

#### 19. `sales.order_status_history` (5 cột)
| Cột | Kiểu dữ liệu | Ràng buộc & Mặc định | Ý nghĩa nghiệp vụ |
|---|---|---|---|
| `history_id` | `BIGINT` | `PK`, `GENERATED ALWAYS AS IDENTITY` | Mã bản ghi nhật ký trạng thái |
| `order_id` | `BIGINT` | `NOT NULL`, `FK → sales.orders(order_id)` | Đơn hàng được theo dõi |
| `old_status` | `VARCHAR(10)` | Nullable, `CHECK IN 5 status`, `CHECK ck_history_status_change` | Trạng thái cũ (`NULL` duy nhất khi mới tạo `PENDING`) |
| `new_status` | `VARCHAR(10)` | `NOT NULL`, `CHECK IN 5 status` | Trạng thái mới (`old_status <> new_status`) |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL`, `DEFAULT CURRENT_TIMESTAMP` | Thời điểm ghi nhận chuyển trạng thái |

#### 20. `sales.reviews` (4 cột)
| Cột | Kiểu dữ liệu | Ràng buộc & Mặc định | Ý nghĩa nghiệp vụ |
|---|---|---|---|
| `order_item_id` | `BIGINT` | `PK`, `FK → sales.order_items(order_item_id)` | Khóa 1:1 đảm bảo mỗi dòng đã mua tối đa 1 đánh giá |
| `rating` | `SMALLINT` | `NOT NULL`, `CHECK (rating BETWEEN 1 AND 5)` | Điểm đánh giá 1–5 sao |
| `content` | `TEXT` | Nullable | Nội dung nhận xét |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL`, `DEFAULT clock_timestamp()` *(cập nhật ở Bước 10A)* | Thời điểm thực tế gửi đánh giá (đảm bảo `>= orders.completed_at` ngay cả trong cùng giao dịch) |

> **Kiểm tra tổng cột:** `13 (accounts) + 30 (catalog) + 19 (warehouse) + 7 (marketing) + 31 (sales) = 100 cột`.

---

## 5. Chứng minh Chuẩn hóa 1NF → 2NF → 3NF từ Phụ thuộc hàm (FD) & Khóa ứng viên

> **Nguyên tắc học thuật:** Tuyệt đối **không** lập luận *"hệ thống đạt 3NF vì có 20 bảng"*. Chuẩn hóa chỉ được chứng minh bằng **tập Phụ thuộc hàm (Functional Dependencies — FD)** và **Khóa ứng viên (Candidate Keys — CK)** thực tế của từng quan hệ!

### 5.1. Đạt Chuẩn 1 (1NF) trên toàn bộ 20 bảng
- Mọi cột trong cả 20 bảng đều mang giá trị **nguyên tử (atomic)**: không có mảng danh sách màu/size/ảnh gộp thành chuỗi phân tách dấu phẩy (đã tách thành `product_variants`, `product_images`, `order_items`, `stock_receipt_items`, `addresses`).
- Không có nhóm cột lặp (`image_1, image_2, image_3` hay `item_1, item_2`).
- Mọi bảng đều có Khóa chính (`PRIMARY KEY`) xác định duy nhất từng bộ dữ liệu.

### 5.2. Chứng minh 2NF & 3NF theo từng nhóm quan hệ

Nhắc lại định nghĩa:
- **2NF:** Đạt 1NF và **không có thuộc tính không khóa nào phụ thuộc bộ phận (partial dependency)** vào một tập con thực sự của bất kỳ khóa ứng viên nào.
- **3NF:** Đạt 2NF và với mọi FD không tầm thường `X → A`, hoặc `X` là siêu khóa (superkey), hoặc `A` là thuộc tính khóa (prime attribute) — tức **không có phụ thuộc bắc cầu (transitive dependency)** từ khóa qua thuộc tính không khóa sang thuộc tính không khóa khác.

#### Nhóm A — Bảng danh mục đơn khóa (`categories`, `brands`, `colors`, `sizes`, `suppliers`, `vouchers`, `users`, `addresses`, `carts`, `inventory`, `reviews`)
- **Các khóa ứng viên (CK):**
  - `accounts.users`: `CK1 = {user_id}`, `CK2 = {email}`. FD: `user_id → {email, password_hash, full_name, phone, role, is_active, created_at}` và `email → {user_id, ...}`.
  - `catalog.categories`: `CK1 = {category_id}`, `CK2 = {name}`.
  - `catalog.colors`: `CK1 = {color_id}`, `CK2 = {name}`. FD: `{color_id} → {name, hex_code}` và `{name} → {color_id, hex_code}` (cả hai vế trái đều là khóa ứng viên!).
  - `marketing.vouchers`: `CK1 = {voucher_id}`, `CK2 = {code}`. Mọi thuộc tính (`discount_amount, min_order_amount, starts_at, ends_at, is_active`) phụ thuộc trực tiếp vào `voucher_id` (và `code`), không phụ thuộc lẫn nhau.
  - `sales.carts`: `CK1 = {cart_id}`, `CK2 = {user_id}` (`UNIQUE`).
  - `warehouse.inventory`: `CK = {variant_id}`. Chỉ có 1 thuộc tính không khóa `stock_quantity`.
  - `sales.reviews`: `CK = {order_item_id}`. `order_item_id → {rating, content, created_at}`.
- **Kết luận 2NF/3NF:** Mọi khóa ứng viên đều chỉ có **1 thuộc tính** (nên hiển nhiên không tồn tại phụ thuộc bộ phận → đạt 2NF), và không có thuộc tính không khóa nào xác định thuộc tính không khóa khác (mọi vế trái của FD không tầm thường đều là siêu khóa → đạt **3NF / BCNF**).

#### Nhóm B — Bảng khóa ghép nhiều cột (`warehouse.stock_receipt_items`, `sales.cart_items`)
- `warehouse.stock_receipt_items`: `CK = {(receipt_id, variant_id)}`.
  - FD thực tế: `(receipt_id, variant_id) → {quantity, unit_cost}`.
  - Kiểm tra 2NF: `quantity` (số lượng nhập của SKU đó trong phiếu đó) và `unit_cost` (giá nhập của SKU đó trong lô phiếu đó — có thể khác nhau giữa các phiếu nhập) **không phụ thuộc riêng `receipt_id` cũng không phụ thuộc riêng `variant_id`**, mà phụ thuộc đầy đủ vào cả cặp `(receipt_id, variant_id)` → đạt **2NF**.
  - Kiểm tra 3NF: Không lưu tên NCC hay tên SKU hay `line_total = quantity * unit_cost` trong bảng này → không có phụ thuộc bắc cầu → đạt **3NF / BCNF**.
- `sales.cart_items`: `CK = {(cart_id, variant_id)}`.
  - FD: `(cart_id, variant_id) → quantity`. Phụ thuộc đầy đủ vào khóa ghép, không có thuộc tính bắc cầu → đạt **3NF / BCNF**.

#### Nhóm C — Sản phẩm & Biến thể (`catalog.products`, `catalog.product_variants`, `catalog.product_images`)
- `catalog.products`: `CK1 = {product_id}`, `CK2 = {slug}`.
  - FD: `product_id → {category_id, brand_id, name, slug, description, gender, is_active, created_at}`.
  - Vì tên danh mục nằm ở `catalog.categories` và tên thương hiệu nằm ở `catalog.brands`, bảng `products` chỉ giữ khóa ngoại `category_id`, `brand_id`, **không** tồn tại phụ thuộc bắc cầu `product_id → category_id → category_name` → đạt **3NF / BCNF**.
- `catalog.product_variants`: `CK1 = {variant_id}`, `CK2 = {sku}`, `CK3 = {(product_id, color_id, size_id)}`.
  - Kiểm tra 2NF đối với khóa ghép `CK3`: `selling_price` và `is_active` phụ thuộc vào **toàn bộ tổ hợp** `(product_id, color_id, size_id)` (ví dụ cùng 1 áo nhưng size XL hoặc bản màu giới hạn có thể khác giá/trạng thái mở bán) → không phụ thuộc bộ phận.
  - Kiểm tra 3NF: Không lặp `color_name`, `hex_code`, `size_code`, `product_name` hay `stock_quantity` trong bảng này → đạt **3NF / BCNF**.
- `catalog.product_images`: `CK1 = {image_id}`, `CK2 = {(product_id, object_key)}`. `alt_text` và `sort_order` phụ thuộc vào từng ảnh cụ thể của sản phẩm → đạt **3NF / BCNF**.

#### Nhóm D — Bảng giao dịch có bản chụp lịch sử (`sales.orders`, `sales.order_items`, `warehouse.stock_receipts`, `sales.order_status_history`)
- `sales.orders`: `CK = {order_id}`.
  - FD: `order_id → {user_id, voucher_id, recipient_name, recipient_phone, shipping_address, shipping_fee, discount_amount, status, created_at, completed_at}`.
  - Chú ý: Các giá trị dẫn xuất (`subtotal`, `total_amount`, `line_count`) **KHÔNG** lưu vật lý trong `sales.orders`, mà được tính động qua `reporting.vw_order_totals` → loại bỏ hoàn toàn bất thường cập nhật (update anomaly).
- `sales.order_items`: `CK1 = {order_item_id}`, `CK2 = {(order_id, variant_id)}`.
  - FD: `order_item_id → {order_id, variant_id, quantity, unit_price}` và `(order_id, variant_id) → {order_item_id, quantity, unit_price}`.

#### 5.3. Giải trình trọng tâm: Tại sao các cột Snapshot KHÔNG vi phạm 3NF?
Đây là câu hỏi hay nhất giảng viên thường xoáy sâu:
> *"Tại sao `sales.orders` lại lưu `recipient_name`, `recipient_phone`, `shipping_address`, `discount_amount`, và `sales.order_items` lại lưu `unit_price` trong khi đã có `accounts.addresses`, `marketing.vouchers` và `catalog.product_variants`? Có phải đây là phụ thuộc bắc cầu vi phạm 3NF không?"*

**Câu trả lời chuẩn xác theo lý thuyết Phụ thuộc hàm (FD):**
1. **Không tồn tại FD `voucher_id → orders.discount_amount`:**
   - Giá trị `orders.discount_amount` phụ thuộc vào **chính đơn hàng tại thời điểm đặt `t_order`**: `LEAST(subtotal_at_t_order, voucher.discount_amount_at_t_order)`.
   - Nếu sau đó admin sửa `marketing.vouchers.discount_amount` từ 20.000 thành 50.000, số tiền đã giảm của đơn hàng cũ **tuyệt đối không được thay đổi** (và hai đơn khác nhau dùng cùng 1 `voucher_id` có thể có `discount_amount` khác nhau nếu đơn có `subtotal < voucher.discount_amount` hoặc voucher đổi cấu hình giữa 2 thời điểm).
   - Vì vậy `voucher_id ↛ orders.discount_amount`; chỉ có `order_id → orders.discount_amount`. **Không có phụ thuộc bắc cầu!**
2. **Không tồn tại FD `variant_id → order_items.unit_price`:**
   - `catalog.product_variants.selling_price` là **giá niêm yết hiện tại**, còn `sales.order_items.unit_price` là **giá giao dịch lịch sử tại thời điểm mua `t_order`**.
   - Cùng một `variant_id` có thể được bán với giá `250.000` tháng trước và `290.000` tháng này. Do đó `variant_id ↛ order_items.unit_price`; `unit_price` chỉ phụ thuộc hàm vào `order_item_id` (hay `(order_id, variant_id)`). **Không vi phạm 3NF!**
3. **Không tồn tại FD `user_id → (recipient_name, recipient_phone, shipping_address)`:**
   - Một `user_id` có nhiều địa chỉ, và khách có thể sửa/xóa địa chỉ trong sổ `accounts.addresses` sau khi đặt hàng. `orders` thậm chí **không lưu `address_id`** mà chụp nguyên trạng địa chỉ giao hàng của riêng đơn đó.
   - Do đó các cột địa chỉ giao hàng phụ thuộc trực tiếp và duy nhất vào `order_id`. **Hoàn toàn đạt 3NF!**

---

## 6. Giao dịch ACID, Cơ chế Khóa hàng & Chống Deadlock

Toàn bộ 4 stored procedure trong LUCID_Lite được thiết kế theo nguyên tắc **không tự `COMMIT`/`ROLLBACK` bên trong thân procedure** (để mỗi `CALL` là 1 giao dịch nguyên tử hoặc ghép chung trong `BEGIN...COMMIT` của ứng dụng), mọi lỗi nghiệp vụ đều `RAISE EXCEPTION` để PostgreSQL tự động hủy sạch mọi thay đổi dở dang (**Atomicity**).

### 6.1. Cơ chế khóa và chống Deadlock (`ORDER BY variant_id`)

Giả sử Khách A đặt giỏ gồm `{SKU 10, SKU 20}` và Khách B đồng thời đặt giỏ gồm `{SKU 20, SKU 10}`. Nếu hai giao dịch khóa dòng `warehouse.inventory` theo thứ tự bất kỳ, rất dễ xảy ra **deadlock** (A giữ 10 chờ 20, B giữ 20 chờ 10).

LUCID_Lite triệt tiêu deadlock theo chuẩn công nghiệp bằng **thứ tự khóa toàn phần (canonical lock ordering)**:

| Procedure | Thứ tự khóa hàng (Lock Order) | Mục đích & bảo vệ ACID |
|---|---|---|
| **`sales.sp_upsert_cart_item`** | 1. `accounts.users` (`FOR SHARE`) → 2. `sales.carts` (`FOR UPDATE`) → 3. `product_variants, products` (`FOR SHARE`) | Tuần tự hóa thao tác trên cùng 1 giỏ hàng; đảm bảo khách và SKU vẫn active trong khi kiểm tra tồn. Giỏ **không trừ tồn**. |
| **`sales.sp_checkout`** | 1. `accounts.users` (`FOR SHARE`) → 2. `accounts.addresses` (`FOR SHARE`) → 3. `sales.carts` (`FOR UPDATE`) → 4. `inventory, cart_items` (`FOR UPDATE`) & `product_variants, products` (`FOR SHARE`) **theo `ORDER BY ci.variant_id ASC`** → 5. `marketing.vouchers` (`FOR SHARE`) | Khóa `inventory` tăng dần theo `variant_id` chống deadlock giữa nhiều checkout đồng thời; khóa `FOR SHARE` trên `product_variants`/`vouchers` chống thay đổi giá/trạng thái giữa chừng; kiểm tra `GET DIAGNOSTICS ROW_COUNT = v_expected` chống thiếu dòng; trừ tồn + tạo đơn + xóa giỏ **cùng thành công hoặc cùng rollback**. |
| **`sales.sp_change_order_status`** | 1. `accounts.users` (`FOR SHARE`) → 2. `sales.orders` (`FOR UPDATE`) → 3. *(nếu hủy)* `warehouse.inventory` (`FOR UPDATE`) & `sales.order_items` (`FOR SHARE`) **theo `ORDER BY oi.variant_id ASC`** | Khóa `sales.orders FOR UPDATE` chống 2 request hủy cùng lúc (chống hoàn tồn 2 lần — **double restock**); khóa `inventory` tăng dần theo `variant_id` đồng nhất thứ tự với `sp_checkout` và `sp_post_receipt`! |
| **`warehouse.sp_post_receipt`** | 1. `accounts.users` (`FOR SHARE`) → 2. `warehouse.stock_receipts` (`FOR UPDATE`) → 3. `warehouse.suppliers` (`FOR SHARE`) → 4. `warehouse.inventory` (`FOR UPDATE`) & `stock_receipt_items` (`FOR SHARE`) **theo `ORDER BY ri.variant_id ASC`** | Khóa header `stock_receipts FOR UPDATE` chặn post 2 lần đồng thời và đồng bộ hóa với trigger `trg_protect_receipt_items` (cũng khóa header `FOR UPDATE` trước khi sửa dòng `DRAFT`); khóa `inventory` cùng thứ tự `variant_id` tăng dần. |

---

## 7. Vai trò & Kịch bản Kiểm thử: Functions, Procedures, Triggers, Views & Indexes

### 7.1. 4 Business Functions (`SECURITY INVOKER`, `STABLE`, `SET search_path = pg_catalog`)

| Function | Đầu vào chính | Vai trò & Kịch bản kiểm thử |
|---|---|---|
| `catalog.fn_search_products` | `keyword, category_id, brand_id, gender, limit(1..100), offset(>=0)` | Lọc sản phẩm active có SKU active trên `vw_product_summary`, tìm chuỗi con bằng `strpos(lower(...))` (không bị tấn công wildcard `LIKE %_%`). **Test:** `limit=101` hoặc `gender='BAD'` → `SQLSTATE 22023`. |
| `marketing.fn_voucher_discount` | `voucher_id, subtotal, at` | Trả `0` nếu `voucher_id IS NULL`; kiểm tra active, khoảng `[starts_at, ends_at)`, `subtotal >= min_order_amount`, trả `LEAST(subtotal, discount_amount)` (không giảm phí ship). **Test:** `subtotal < 0`, voucher hết hạn, chưa đạt mức tối thiểu → `22023`. |
| `sales.fn_can_review` | `user_id, order_item_id` | Trả `TRUE` chỉ khi đúng chủ đơn, đơn `COMPLETED` (`completed_at IS NOT NULL`) và chưa tồn tại bản ghi trong `sales.reviews`. **Test:** Đã review / đơn `PENDING` / người khác → `FALSE`. |
| `reporting.fn_revenue_summary` | `from_date, to_date` | Tổng hợp doanh thu trên `vw_daily_revenue` trong `[p_from, p_to]`, **luôn trả đúng 1 dòng** (bằng `0` nếu khoảng rỗng). **Test:** `p_from > p_to` → `22023`; khoảng 2020 → 1 dòng toàn 0. |

### 7.2. 4 Stored Procedures (tập trung đột biến giao dịch có khóa)
- `sales.sp_upsert_cart_item(user_id, variant_id, quantity)`: đặt số lượng tuyệt đối (`0` = xóa), kiểm tra tồn ngay khi thêm giỏ nhưng không giữ tồn.
- `sales.sp_checkout(user_id, address_id, voucher_code, INOUT order_id)`: xác thực địa chỉ, khóa tồn theo `variant_id`, tính voucher, chụp snapshot, tạo `orders` + `order_items`, trừ `inventory`, xóa `cart_items`.
- `sales.sp_change_order_status(actor_id, order_id, new_status)`: máy trạng thái nghiêm ngặt `PENDING → CONFIRMED/CANCELLED`, `CONFIRMED → SHIPPING/CANCELLED`, `SHIPPING → COMPLETED`; khách chỉ được tự hủy trước `SHIPPING`; hoàn tồn duy nhất 1 lần khi hủy.
- `warehouse.sp_post_receipt(actor_id, receipt_id)`: chỉ `ADMIN`/`STAFF`, NCC active, phiếu có ít nhất 1 dòng, tăng tồn 1 lần và chốt `POSTED`.

*(Kịch bản kiểm thử thực thi trực tiếp có snapshot TRƯỚC/SAU nằm tại [04_transactions_procedures.sql](file:///c:/ProjectGit/LUCID%20Lite/database/demo/04_transactions_procedures.sql)).*

### 7.3. 4 Triggers (tự động hóa khởi tạo, kiểm toán & ràng buộc liên bảng)
Nguyên tắc phân vai: **Procedure lo luồng nghiệp vụ và thay đổi tồn kho; Trigger lo khởi tạo 1:1, ghi nhật ký audit và chặn vi phạm bất biến liên bảng** (không cộng/trừ tồn kho trong trigger để tránh hiệu ứng ẩn/trừ kép).

| Trigger | Bảng & Thời điểm | Nhiệm vụ & Ca kiểm thử |
|---|---|---|
| `trg_init_inventory` | `AFTER INSERT` trên `catalog.product_variants` | Tự chèn `(NEW.variant_id, 0)` vào `warehouse.inventory`. **Test:** Thêm SKU mới → tự có tồn `= 0`. |
| `trg_order_status_history` | `AFTER INSERT OR UPDATE OF status` trên `sales.orders` | Chặn đơn mới không bắt đầu từ `'PENDING'` (`55000`); tự ghi `(NULL → PENDING)` và mọi lần chuyển trạng thái khác nhau; bỏ qua khi `UPDATE status = status`. |
| `trg_validate_review` | `BEFORE INSERT OR UPDATE` trên `sales.reviews` | Khóa `FOR SHARE` dòng `order_items` + `orders`, chặn đánh giá nếu đơn chưa `COMPLETED` (`55000`), chặn đổi `order_item_id` sau khi tạo (`55000`). |
| `trg_protect_receipt_items` | `BEFORE INSERT OR UPDATE OR DELETE` trên `warehouse.stock_receipt_items` | Khóa header `stock_receipts FOR UPDATE` để tuần tự hóa với `sp_post_receipt`; chặn mọi thêm/sửa/xóa dòng khi phiếu đã `POSTED` (`55000`) và chặn chuyển dòng sang phiếu khác. |

*(Toàn bộ 18 ca kiểm thử trigger & constraint nằm tại [05_triggers_constraints.sql](file:///c:/ProjectGit/LUCID%20Lite/database/demo/05_triggers_constraints.sql)).*

### 7.4. 5 Reporting Views (`WITH (security_invoker = true)`)
Tại sao bật `security_invoker = true` (tính năng chuẩn PostgreSQL 15+)?  
Mặc định view PostgreSQL chạy dưới quyền **người tạo view** (`postgres` — bỏ qua RLS!). Bật `security_invoker = true` buộc view thực thi dưới quyền và RLS của **người gọi** (`lucid_lite_backend`), đảm bảo `anon`/`authenticated` không bao giờ lách qua view để đọc dữ liệu.

1. `reporting.vw_product_summary`: dùng CTE `variants` tổng hợp trước và `LEFT JOIN LATERAL (... LIMIT 1)` lấy 1 ảnh đại diện → **tránh lỗi nhân bản dòng (fan-out)** khi sản phẩm có nhiều SKU và nhiều ảnh.
2. `reporting.vw_order_totals`: tính `subtotal = SUM(quantity * unit_price)` và `total_amount = subtotal - discount_amount + shipping_fee` theo đúng **giá lịch sử**.
3. `reporting.vw_daily_revenue`: nhóm theo `(completed_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date`, chỉ lấy đơn `COMPLETED`, tách rõ `net_merchandise_revenue`, `shipping_collected`, và `cod_collected`.
4. `reporting.vw_best_selling_products`: sản phẩm bán chạy toàn thời gian (đơn `COMPLETED`), ghi rõ `gross_merchandise_sales` là doanh số hàng trước voucher (không tự ý chia đều voucher cấp đơn vào từng sản phẩm).
5. `reporting.vw_low_stock`: SKU đang mở bán (`p.is_active AND v.is_active`) có `stock_quantity <= 5` (gồm cả `0`).

### 7.5. 7 Custom B-tree Indexes & Lý giải `EXPLAIN (ANALYZE, BUFFERS)`

| Index | Bảng & Cột | Truy vấn phục vụ |
|---|---|---|
| `idx_addresses_user` | `accounts.addresses (user_id)` | Q1: Sổ địa chỉ của 1 khách hàng |
| `idx_products_category_product` | `catalog.products (category_id, product_id DESC)` | Q2: Lọc danh mục + phân trang mới nhất |
| `idx_products_brand_product` | `catalog.products (brand_id, product_id DESC)` | Q3: Lọc thương hiệu + phân trang mới nhất |
| `idx_orders_user_created` | `sales.orders (user_id, created_at DESC, order_id DESC)` | Q4: Lịch sử đơn của khách (có tie-break ổn định) |
| `idx_orders_status_created` | `sales.orders (status, created_at DESC, order_id DESC)` | Q5: Admin/Staff lọc đơn theo trạng thái |
| `idx_order_status_history_order_created` | `sales.order_status_history (order_id, created_at DESC, history_id DESC)` | Q6: Timeline trạng thái của 1 đơn hàng |
| `idx_stock_receipts_supplier_created` | `warehouse.stock_receipts (supplier_id, created_at DESC, receipt_id DESC)` | Q7: Lịch sử phiếu nhập theo NCC |

**Hai điểm chuyên sâu ghi điểm tuyệt đối khi vấn đáp về Index:**
1. **Tại sao tránh tạo thừa index (chống trùng tiền tố PK/UNIQUE)?**  
   Không tạo thêm index cho `product_images(product_id)` vì `uq_product_image_object(product_id, object_key)` đã có tiền tố `product_id`. Tương tự: `product_variants(product_id)` có `uq_variant_product_color_size`; `cart_items(cart_id)` có `cart_items_pkey`; `order_items(order_id)` có `uq_order_variant`; `stock_receipt_items(receipt_id)` có `stock_receipt_items_pkey`; không tạo thêm index đơn `products(category_id)` hay `products(brand_id)` vì đã được phủ bởi 2 composite index Q2/Q3.
2. **Tại sao `EXPLAIN (ANALYZE, BUFFERS)` trên tập seed nhỏ có thể vẫn chọn `Seq Scan`?**  
   PostgreSQL dùng **Cost-Based Optimizer**. Với dữ liệu seed hiện tại (`24` sản phẩm, `30` địa chỉ, `90` đơn hàng, `285` dòng lịch sử, `3` phiếu nhập), toàn bộ mỗi bảng chỉ nằm gọn trong **1–3 trang 8KB** trong bộ nhớ đệm (`shared buffers`). Quét tuần tự 1–2 trang tốn ít chi phí hơn đi qua nhánh B-tree rồi nhảy sang heap. Khi dữ liệu lớn lên (hàng chục nghìn–hàng triệu dòng), các composite index sắp sẵn `DESC` giúp loại bỏ hoàn toàn bước `Sort` và cho phép **Index Scan dừng sớm ngay sau `LIMIT 20/24`**. Tuyệt đối **không** dùng `SET enable_seqscan = off` để "diễn" giả kế hoạch!

---

## 8. Mô hình Bảo mật 2 Lớp (Defense-in-Depth)

LUCID_Lite áp dụng kiến trúc phòng thủ chiều sâu giữa **tầng Database (PostgreSQL)** và **tầng Ứng dụng (Express API)**:

### Lớp 1 — Biên Tin Cậy Database (PostgreSQL Role + Column GRANT + 29 RLS Policies)
- **Đóng hoàn toàn Data API công khai:** Thu hồi mọi quyền (`REVOKE ALL`) trên 6 schema, 20 bảng, 5 view, sequence và 12 routine khỏi `PUBLIC`, `anon`, `authenticated`. Trình duyệt không thể kết nối trực tiếp vào CSDL.
- **Role ứng dụng tối thiểu `lucid_lite_backend`:** `NOINHERIT`, không `SUPERUSER`, không `BYPASSRLS`, không `CREATEDB`, không `CREATEROLE`, không `REPLICATION`, không `CREATE` trên bất kỳ schema nào (không thể chạy DDL phá bảng hay `TRUNCATE`/`DELETE` bảng giao dịch).
- **Phân quyền chi tiết mức cột (Column-Level GRANT):**
  - `catalog.product_variants`: chỉ cho `UPDATE(selling_price, is_active)` — **khóa chết danh tính `sku`, `product_id`, `color_id`, `size_id`** ngay ở tầng ACL!
  - `warehouse.stock_receipts`: chỉ cho `INSERT(supplier_id, created_by, note)` và `UPDATE(status, posted_at)` — không thể sửa lại `supplier_id`, `created_by` hay `created_at`.
  - `sales.orders`: không có quyền `DELETE`; chỉ cho `UPDATE(status, completed_at)`.
  - `sales.order_items`: chỉ cho `INSERT(...)` và `UPDATE(order_item_id)` *(mục đích duy nhất để `SELECT ... FOR SHARE` hợp lệ trong PostgreSQL)*, **kết hợp RLS `WITH CHECK (false)` chặn tuyệt đối mọi lệnh `UPDATE` thật!** (Tương tự cho `sales.carts`).
  - `sales.order_status_history`: chỉ cho `INSERT`, không cho `UPDATE`/`DELETE` (append-only audit log).
  - `sales.reviews`: chỉ cho `UPDATE(rating, content)`, không cho đổi `order_item_id`.
- **29 RLS Policies (biên tin cậy phía server cho `lucid_lite_backend`):**
  - 16 bảng dùng policy `backend_access` kết hợp column GRANT.
  - 4 bảng trọng yếu có policy tách lệnh riêng:
    - `sales.carts` (3): cho `SELECT`/`INSERT`, chặn `UPDATE` bằng `WITH CHECK (false)`.
    - `sales.order_items` (3): cho `SELECT`, chỉ cho `INSERT` vào đơn đang `'PENDING'`, chặn `UPDATE` bằng `WITH CHECK (false)`.
    - `warehouse.inventory` (3): chỉ cho `INSERT` khi `stock_quantity = 0` (trigger), `UPDATE` khi `stock_quantity >= 0`.
    - `warehouse.stock_receipts` (4): chỉ cho `INSERT` trạng thái `'DRAFT'`, chỉ cho `UPDATE` thành `'POSTED'`, chỉ cho `DELETE` khi đang `'DRAFT'`.
- **Không dùng `SECURITY DEFINER`:** Toàn bộ 5 views (`security_invoker=true`) và 12 routines (`prosecdef = false`) chạy bằng quyền người gọi kèm `SET search_path = pg_catalog` chống tấn công search_path hijacking.

### Lớp 2 — Bảo mật Ứng dụng Express (`server/`)
> **Làm rõ ranh giới trách nhiệm:** Vì toàn bộ Express server kết nối qua 1 pool `lucid_lite_backend`, **RLS không làm nhiệm vụ cô lập từng khách hàng trình duyệt** mà là hàng rào chống lỗi logic/đột biến trái phép của server. Cô lập khách hàng & RBAC nằm ở lớp Express:
- **Xác thực phiên:** Cookie `HttpOnly`, `SameSite=Lax`, `Secure` (HTTPS production) chứa JWT ký `HS256` (`24h`), mật khẩu băm `bcryptjs`.
- **Chống CSRF:** Mọi mutation dùng cookie yêu cầu header `X-Requested-With: XMLHttpRequest` + kiểm tra cùng nguồn `Origin`/`Referer`.
- **Tái kiểm tra DB trực tiếp trên mọi request bảo vệ:** Luôn đọc lại `is_active` và `role` từ `accounts.users` theo `user_id` trong token → tài khoản bị khóa hoặc hạ quyền có hiệu lực tức thì.
- **RBAC & Ownership:** Middleware `requireRole(...)` kết hợp điều kiện `WHERE user_id = req.user.user_id` (chống IDOR) và truyền `req.user.user_id` (không bao giờ tin `user_id` từ client body) vào `sp_upsert_cart_item`, `sp_checkout`, `sp_change_order_status`, `fn_can_review`.
- **Parameterized SQL & Error Mapping:** 100% truy vấn tham số hóa `$1, $2...` (chống SQL Injection); ánh xạ `SQLSTATE` (`22023→400`, `42501→403`, `23505→409`, `55000→409`) sang JSON chuẩn `{ error: { code, message } }`, không lộ chi tiết schema hay stack trace.

---

## 9. Hạn chế hiện tại & Hướng mở rộng có kiểm soát

| Hạn chế hiện tại (chủ đích trong LUCID_Lite) | Hướng mở rộng có kiểm soát (phiên bản tiếp theo) |
|---|---|
| Chỉ hỗ trợ thanh toán COD cố định (`shipping_fee = 30000`) | Tách bảng `sales.payments` (trạng thái `INITIATED/PAID/REFUNDED`, idempotency key) và cấu hình bảng phí ship theo khu vực |
| Voucher chỉ giảm số tiền cố định, chưa giới hạn lượt dùng/người | Bổ sung `discount_type`, `max_uses`, bảng `marketing.voucher_redemptions(voucher_id, user_id, order_id)` kiểm soát trong `sp_checkout` |
| Chưa có luồng trả hàng / hoàn tiền sau `COMPLETED` | Thêm bảng `sales.return_requests` + procedure nhập hoàn kho có lý do riêng (không đảo ngược trạng thái `COMPLETED`) |
| Tìm kiếm dùng `strpos(lower(...))` trên tập sản phẩm nhỏ | Khi catalog vượt hàng chục nghìn sản phẩm, thêm extension `pg_trgm` + GIN index hoặc `tsvector` hỗ trợ tiếng Việt không dấu (`unaccent`) |
| Một kho vật lý duy nhất (`inventory` 1:1 `variant_id`) | Đổi khóa chính `inventory` thành `(warehouse_id, variant_id)` và thêm bảng `warehouse.warehouses` |
| Chưa có cột `deleted_at` / audit người cập nhật sản phẩm | Bổ sung bảng audit log hoặc cột `updated_at`/`updated_by` cho các bảng danh mục khi có nhiều nhân viên vận hành |

---

## 10. 18 Câu hỏi Vấn đáp Thường gặp & Đáp án Chuẩn kỹ thuật

1. **Hỏi: Tại sao chọn PostgreSQL 17 và tách thành 6 schema thay vì để tất cả trong `public`?**  
   **Đáp:** Tách 6 schema (`accounts`, `catalog`, `warehouse`, `marketing`, `sales`, `reporting`) giúp ranh giới miền nghiệp vụ rõ ràng, quản trị quyền `USAGE`/`SELECT`/`EXECUTE` gọn theo từng khối, tránh lẫn đối tượng mặc định trong `public`, và tách hoàn toàn lớp báo cáo logic (`reporting` = 0 bảng vật lý) khỏi dữ liệu giao dịch.

2. **Hỏi: Chứng minh database đạt 3NF — lưu `unit_price` trong `order_items` và `shipping_address`/`discount_amount` trong `orders` có vi phạm 3NF không?**  
   **Đáp:** Không vi phạm! Trong lý thuyết phụ thuộc hàm, `order_items.unit_price` là **giá lịch sử tại thời điểm mua**, không phụ thuộc hàm vào `variant_id` (vì giá niêm yết hiện tại thay đổi theo thời gian). Tương tự, `orders.discount_amount` và địa chỉ giao hàng là giá trị chụp riêng của đơn tại thời điểm đặt, chỉ phụ thuộc hàm vào `order_id`, không có phụ thuộc bắc cầu.

3. **Hỏi: Tại sao không lưu cột `total_amount` hay `subtotal` trực tiếp trong `sales.orders`?**  
   **Đáp:** Vì `subtotal` và `total_amount` là thuộc tính dẫn xuất từ `sales.order_items`, `orders.discount_amount` và `orders.shipping_fee`. Tính qua view `reporting.vw_order_totals` loại bỏ hoàn toàn nguy cơ lệch dữ liệu (update anomaly) giữa header và dòng hàng.

4. **Hỏi: Tại sao dùng `NUMERIC(14,0)` cho tiền tệ VND thay vì `FLOAT`/`DOUBLE PRECISION` hay `INTEGER`?**  
   **Đáp:** `FLOAT`/`DOUBLE` bị sai số dấu phẩy động nhị phân (tối kỵ trong tài chính); `INTEGER` tràn ở ~2,14 tỷ VND (tổng doanh thu dễ vượt). `NUMERIC(14,0)` lưu số nguyên chính xác tuyệt đối tới gần 100 nghìn tỷ VND và không có phần thập phân thừa.

5. **Hỏi: Tại sao giỏ hàng (`sales.cart_items`) KHÔNG trừ hay giữ tồn kho?**  
   **Đáp:** Nếu thêm vào giỏ đã trừ tồn, kẻ xấu hoặc khách bỏ quên giỏ sẽ làm "kẹt hàng ảo" (inventory starvation) khiến khách thật không mua được. `sp_upsert_cart_item` chỉ kiểm tra mềm `quantity <= stock`, còn `sp_checkout` khóa cứng `warehouse.inventory FOR UPDATE` và kiểm tra + trừ tồn nguyên tử ngay khi chốt đơn.

6. **Hỏi: Khi hai khách hàng đồng thời mua cùng 2 SKU nhưng theo thứ tự ngược nhau, làm sao tránh Deadlock và bán quá tồn (overselling)?**  
   **Đáp:** `sp_checkout` khóa các dòng `warehouse.inventory` với `FOR UPDATE` theo đúng thứ tự chuẩn `ORDER BY ci.variant_id ASC` (cùng thứ tự với `sp_change_order_status` khi hủy và `sp_post_receipt` khi nhập). Nhờ mọi giao dịch luôn xin khóa theo thứ tự tăng dần `variant_id`, chu trình chờ khóa không thể hình thành (triệt tiêu deadlock), và khóa `FOR UPDATE` tuần tự hóa việc đọc-trừ tồn chống overselling.

7. **Hỏi: Tại sao `sp_checkout` còn phải `FOR SHARE` trên `catalog.product_variants`, `catalog.products` và `marketing.vouchers`?**  
   **Đáp:** Để ngăn giao dịch khác sửa giá bán (`selling_price`), tắt sản phẩm (`is_active = false`), hoặc vô hiệu hóa/sửa mức giảm voucher trong đúng khoảnh khắc `sp_checkout` đang tính tiền và tạo dòng `order_items` (đảm bảo đọc nhất quán giữa bước kiểm tra và bước ghi).

8. **Hỏi: Nếu một khách bấm nút "Hủy đơn" hai lần liên tiếp rất nhanh (race condition), hệ thống có bị hoàn tồn 2 lần không?**  
   **Đáp:** Không! `sp_change_order_status` khóa dòng `sales.orders` bằng `FOR UPDATE` ngay đầu giao dịch. Request 1 chuyển `status` sang `'CANCELLED'` và hoàn tồn; Request 2 chờ nhả khóa xong sẽ đọc thấy `status = 'CANCELLED'`, vi phạm máy trạng thái hợp lệ và bị ném lỗi `SQLSTATE 55000` (`Illegal or repeated order transition`).

9. **Hỏi: Tại sao không đặt logic cộng/trừ tồn kho bên trong Trigger mà đặt trong Stored Procedure?**  
   **Đáp:** Tồn kho liên quan trực tiếp tới quyền actor, thứ tự khóa chống deadlock, máy trạng thái đơn hàng và tính nguyên tử với voucher/giỏ hàng. Đặt trong Procedure giúp luồng giao dịch tường minh, dễ đọc, dễ khóa đa bảng theo thứ tự chuẩn. Trigger chỉ làm đúng 3 việc cục bộ: khởi tạo 1:1 (`trg_init_inventory`), ghi audit (`trg_order_status_history`), và bảo vệ bất biến (`trg_validate_review`, `trg_protect_receipt_items`).

10. **Hỏi: Tại sao `trg_protect_receipt_items` lại chạy `SELECT status ... FROM warehouse.stock_receipts FOR UPDATE`?**  
    **Đáp:** Để đồng bộ hóa (serialize) với `warehouse.sp_post_receipt`. Nếu không khóa `FOR UPDATE` header phiếu nhập, một phiên đang chèn thêm dòng `stock_receipt_items` có thể đọc thấy `status = 'DRAFT'` ngay lúc `sp_post_receipt` vừa chốt phiếu thành `'POSTED'`, làm lọt dòng hàng chưa được cộng tồn kho!

11. **Hỏi: Tại sao lại có bước 10A đổi mặc định `sales.reviews.created_at` từ `CURRENT_TIMESTAMP` sang `clock_timestamp()`?**  
    **Đáp:** Trong PostgreSQL, `CURRENT_TIMESTAMP` giữ nguyên thời điểm **bắt đầu giao dịch** (`transaction_timestamp()`), còn `sp_change_order_status` ghi `orders.completed_at = clock_timestamp()` (thời điểm thực thi thực tế, lớn hơn thời điểm mở transaction). Nếu tạo đơn, hoàn thành và đánh giá trong cùng 1 transaction (ví dụ khi seed hoặc test), `reviews.created_at` dùng `CURRENT_TIMESTAMP` sẽ nhỏ hơn `orders.completed_at` gây nghịch lý thời gian! Đổi sang `clock_timestamp()` giải quyết triệt để.

12. **Hỏi: `reporting.vw_product_summary` làm thế nào để không bị sai số tổng tồn kho khi JOIN cả `product_variants` và `product_images`?**  
    **Đáp:** Nếu JOIN thẳng `products × product_variants × product_images`, 1 sản phẩm có 4 SKU và 3 ảnh sẽ nhân bản thành 12 dòng làm `SUM(stock_quantity)` tăng gấp 3 lần! View đã tách tổng hợp biến thể vào CTE `variants` trước (1 dòng/sản phẩm) và dùng `LEFT JOIN LATERAL (... ORDER BY sort_order, image_id LIMIT 1)` để lấy đúng 1 ảnh đại diện.

13. **Hỏi: Tại sao doanh thu ngày (`vw_daily_revenue`) tách riêng `net_merchandise_revenue`, `shipping_collected`, và `cod_collected`?**  
    **Đáp:** Về kế toán thương mại điện tử, phí vận chuyển thu hộ (`shipping_collected`) không phải doanh thu bán hàng thuần (`net_merchandise_revenue = gross - discount`), còn `cod_collected = net_merchandise_revenue + shipping_collected` là tổng tiền shipper thu thực tế. Đồng thời view quy đổi `completed_at AT TIME ZONE 'Asia/Ho_Chi_Minh'` để chốt ngày đúng giờ Việt Nam thay vì UTC.

14. **Hỏi: Tại sao kết quả `EXPLAIN (ANALYZE, BUFFERS)` ở Script 06 vẫn có thể hiện `Seq Scan` dù đã tạo 7 index?**  
    **Đáp:** Vì PostgreSQL dùng bộ tối ưu hóa theo chi phí (Cost-Based Optimizer). Trên tập seed 24–285 dòng, cả bảng chỉ chiếm 1–3 page 8KB nên `Seq Scan` rẻ hơn `Index Scan`. Khi bảng lớn lên (hàng chục nghìn dòng trở lên), các B-tree composite index khớp `WHERE` + `ORDER BY ... DESC` giúp tránh `Sort` và dừng sớm với `LIMIT`. Không bao giờ gian lận bằng `SET enable_seqscan = off`.

15. **Hỏi: Tại sao cả 5 view đều phải khai báo `WITH (security_invoker = true)` và không có routine nào dùng `SECURITY DEFINER`?**  
    **Đáp:** Mặc định view PostgreSQL chạy bằng quyền owner (`postgres`, vốn vượt qua RLS). Đặt `security_invoker = true` và `SECURITY INVOKER` đảm bảo mọi truy vấn qua view/function/procedure đều chịu kiểm tra quyền và RLS của đúng role gọi (`lucid_lite_backend`), loại bỏ rủi ro leo thang đặc quyền.

16. **Hỏi: Tại sao `lucid_lite_backend` được cấp `GRANT UPDATE(cart_id)` trên `sales.carts` và `GRANT UPDATE(order_item_id)` trên `sales.order_items` dù không được phép sửa 2 bảng đó?**  
    **Đáp:** Trong PostgreSQL, câu lệnh `SELECT ... FOR UPDATE` hoặc `SELECT ... FOR SHARE` bắt buộc người gọi phải có quyền `UPDATE` (hoặc `SELECT` đối với một số lock mức yếu, riêng `FOR UPDATE` yêu cầu `UPDATE` trên ít nhất một cột). Bằng cách chỉ cấp `UPDATE` trên đúng 1 cột khóa danh tính rồi gắn RLS `FOR UPDATE WITH CHECK (false)`, các procedure vẫn khóa hàng hợp lệ (`FOR UPDATE`/`FOR SHARE`) trong khi mọi câu `UPDATE` thực sự đều bị chặn bằng `SQLSTATE 42501`! *(Và khi kiểm thử v2, phải dùng `SET cart_id = DEFAULT` vì cột là `GENERATED ALWAYS AS IDENTITY`)*

17. **Hỏi: RLS trong LUCID_Lite có thay thế kiểm tra ownership ở Express không?**  
    **Đáp:** **Không.** 29 RLS policy được thiết kế như **biên tin cậy phía server cho role `lucid_lite_backend`** (ngăn đột biến sai trạng thái như mở lại phiếu `POSTED`, thêm dòng vào đơn `COMPLETED`, sửa `order_items`), còn phân quyền `ADMIN`/`STAFF`/`CUSTOMER` và cô lập dữ liệu từng khách hàng (`WHERE user_id = req.user.user_id`) được lớp Express cưỡng chế sau khi xác thực JWT HttpOnly cookie và tái kiểm tra `accounts.users`.

18. **Hỏi: Làm sao kiểm chứng nhanh toàn bộ sức khỏe CSDL trước buổi báo cáo hoặc sau một đợt thử nghiệm?**  
    **Đáp:** Chạy [08_integrity_audit.sql](file:///c:/ProjectGit/LUCID%20Lite/database/demo/08_integrity_audit.sql) ở chế độ `REPEATABLE READ READ ONLY`. Script chạy 37 kiểm toán cấu trúc, bảo mật, đối soát tồn kho (`SUM(nhập POSTED) - SUM(đặt không hủy) = SUM(inventory)`), lịch sử trạng thái, thời gian đánh giá và đối chiếu doanh thu — tất cả phải đạt `37/37 PASS`.

---

## 11. Kịch bản Demo Vấn đáp 10–15 Phút (Theo từng phút)

| Thời lượng | Mốc phút | Công cụ / Màn hình | Thao tác trình diễn & Thông điệp cốt lõi |
|---:|---|---|---|
| **2 phút** | `00:00 – 02:00` | Slide / ERD mục 3 | Giới thiệu bài toán **LUCID_Lite**, kiến trúc 6 schema / 20 bảng / 100 cột, chỉ nhanh khóa 1:1 (`inventory`, `carts`, `reviews`) và nhấn mạnh **tại sao snapshot giá/địa chỉ/giảm giá không vi phạm 3NF**. |
| **2 phút** | `02:00 – 04:00` | **pgAdmin 4** (`01_schema_constraints.sql` & `08_integrity_audit.sql`) | Mở `08_integrity_audit.sql` → `F5`: chiếu kết quả **37/37 PASS** và 4 bảng đối chiếu tồn kho (`inventory_delta = 0`), doanh thu khớp 100%. Xuất nhanh CSV (`F8`) minh họa thao tác pgAdmin. |
| **2 phút** | `04:00 – 06:00` | **pgAdmin 4** (`02_select_join_aggregation.sql` & `03_views_functions.sql`) | Bôi đen Q4/Q5 (CTE + Window Function) và Phần C script 03: chứng minh 5 `security_invoker` views + 4 functions hoạt động đúng, đối chiếu `net_merchandise_revenue` vs `shipping_collected` vs `cod_collected` lệch `0`. |
| **3 phút** | `06:00 – 09:00` | **pgAdmin 4** (`04_transactions_procedures.sql` & `05_triggers_constraints.sql`) | Chạy trọn file `04` (`BEGIN...ROLLBACK`): chỉ rõ snapshot TRƯỚC/SAU `sp_post_receipt` (0 → 10), `sp_checkout` (10 → 8, xóa giỏ, trả `INOUT order_id`), hủy hoàn tồn 1 lần, và 8/8 ca lỗi nghiệp vụ PASS; mở nhanh bảng 18/18 PASS của `05`. Giải thích **thứ tự khóa `ORDER BY variant_id` chống deadlock**. |
| **2 phút** | `09:00 – 11:00` | **pgAdmin 4** (`06_indexes_explain.sql` & `07_permissions_rls.sql`) | Chạy Visual Explain (`Shift+F7`) cho Q4 (`idx_orders_user_created`), giải thích trung thực `Seq Scan` trên tập nhỏ và lợi ích khi scale. Chạy `07`: chứng minh `anon`/`authenticated` = 0 quyền, 29 RLS policy, 14/14 ca chặn `42501` PASS. |
| **3 phút** | `11:00 – 14:00` | **Web App (Customer & Admin/Staff)** | **Customer:** tìm sản phẩm (`fn_search_products`) → thêm giỏ (`sp_upsert_cart_item`) → nhập mã giảm giá (`fn_voucher_discount`) → đặt COD (`sp_checkout`). **Admin/Staff:** xem dashboard doanh thu → duyệt đơn `PENDING → CONFIRMED → SHIPPING → COMPLETED` (`sp_change_order_status`) → **Customer** gửi đánh giá (`fn_can_review` + `trg_validate_review`) và thấy ngay trên trang sản phẩm. |
| **1 phút** | `14:00 – 15:00` | Tổng kết & Q&A | Chốt lại 3 điểm mạnh: **3NF chứng minh bằng FD**, **ACID & khóa chống deadlock/oversell ở tầng DBMS**, **bảo mật 2 lớp `lucid_lite_backend` + Express**. Sẵn sàng trả lời câu hỏi giảng viên từ mục 10. |
