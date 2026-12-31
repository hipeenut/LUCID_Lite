import request from 'supertest';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { signToken } from '../../src/middleware/auth.js';

const TEST_SECRET = 'unit-test-route-jwt-secret-key-minimum-32-chars!!';

beforeAll(() => {
  process.env.JWT_SECRET = TEST_SECRET;
  process.env.APP_ORIGIN = 'http://localhost:5173';
});

function createMockR2() {
  return {
    isConfigured: () => true,
    isOwnedProductKey: (key) => /^lucid-lite\/products\/[1-9]\d*\/[a-zA-Z0-9._-]+\.(jpg|png|webp)$/.test(key),
    uploadProductImage: vi.fn(async ({ productId }) => ({
      objectKey: `lucid-lite/products/${productId}/1700000-test.jpg`,
      contentType: 'image/jpeg',
      size: 128,
      imageUrl: `https://cdn.example.com/lucid-lite/products/${productId}/1700000-test.jpg`,
    })),
    createPresignedUpload: vi.fn(async ({ productId, contentType }) => ({
      objectKey: `lucid-lite/products/${productId}/1700000-presign.jpg`,
      uploadUrl: 'https://r2.example.com/signed-put',
      expiresIn: 300,
      headers: { 'Content-Type': contentType, 'Cache-Control': 'public, max-age=31536000, immutable' },
    })),
    verifyUploadedObject: vi.fn(async (key) => ({
      objectKey: key,
      contentType: 'image/jpeg',
      contentLength: 1024,
    })),
    deleteOwnedObject: vi.fn(async (key) => ({ deleted: true, objectKey: key })),
    resolveImageUrl: vi.fn(async (key) => (key ? `https://cdn.example.com/${key}` : null)),
    attachImageUrls: vi.fn(async (rows, keyField = 'object_key', urlField = 'image_url') =>
      rows.map((r) => ({
        ...r,
        [urlField]: r[keyField] ? `https://cdn.example.com/${r[keyField]}` : null,
      })),
    ),
  };
}

function makeUserRow({ id, role = 'CUSTOMER', isActive = true }) {
  return {
    user_id: String(id),
    email: `${role.toLowerCase()}${id}@lucid.test`,
    full_name: `${role} ${id}`,
    phone: '0901234567',
    role,
    is_active: isActive,
    created_at: '2026-01-01T00:00:00.000Z',
  };
}

describe('Health & readiness endpoints', () => {
  it('returns 200 on /api/health and 200/503 on /api/ready without leaking DB details', async () => {
    const okDb = { query: vi.fn().mockResolvedValue({ rows: [{ ok: 1 }] }) };
    const appOk = createApp({ db: okDb, r2: createMockR2(), disableRateLimit: true });

    const health = await request(appOk).get('/api/health');
    expect(health.status).toBe(200);
    expect(health.body.status).toBe('ok');
    expect(health.body.service).toBe('lucid-lite');

    const ready = await request(appOk).get('/api/ready');
    expect(ready.status).toBe(200);
    expect(ready.body.status).toBe('ready');

    const failDb = {
      query: vi.fn().mockRejectedValue(new Error('connect ECONNREFUSED 10.0.0.5:6543')),
    };
    const appFail = createApp({ db: failDb, r2: createMockR2(), disableRateLimit: true });
    const notReady = await request(appFail).get('/api/ready');
    expect(notReady.status).toBe(503);
    expect(notReady.body.status).toBe('not_ready');
    expect(JSON.stringify(notReady.body)).not.toContain('10.0.0.5');
  });
});

describe('Public catalog & privacy guards', () => {
  it('calls catalog.fn_search_products on default GET /api/products and attaches image URLs', async () => {
    const mockDb = {
      query: vi.fn(async (sql) => {
        if (sql.includes('catalog.fn_search_products')) {
          return {
            rows: [
              {
                product_id: '10',
                product_name: 'Áo sơ mi Linen Trắng',
                slug: 'ao-so-mi-linen-trang',
                gender: 'MEN',
                category_id: '1',
                category_name: 'Áo sơ mi',
                brand_id: '1',
                brand_name: 'LUCID Studio',
                active_variant_count: '3',
                min_price: '690000',
                max_price: '690000',
                active_stock_quantity: '15',
                primary_image_key: 'lucid-lite/products/10/hero.jpg',
              },
            ],
          };
        }
        return { rows: [{ total: 1 }] };
      }),
    };

    const app = createApp({ db: mockDb, r2: createMockR2(), disableRateLimit: true });
    const res = await request(app).get('/api/products?q=linen');

    expect(res.status).toBe(200);
    expect(res.body.total).toBe(1);
    expect(res.body.items[0].product_id).toBe('10');
    expect(res.body.items[0].min_price).toBe(690000);
    expect(res.body.items[0].primary_image_url).toBe(
      'https://cdn.example.com/lucid-lite/products/10/hero.jpg',
    );
    expect(mockDb.query.mock.calls.some(([sql]) => sql.includes('catalog.fn_search_products'))).toBe(
      true,
    );
  });

  it('forces role=CUSTOMER on POST /api/auth/register even if payload attempts privilege escalation', async () => {
    const mockDb = {
      query: vi.fn(async () => ({
        rows: [makeUserRow({ id: 99, role: 'CUSTOMER' })],
      })),
    };
    const app = createApp({ db: mockDb, r2: createMockR2(), disableRateLimit: true });

    const res = await request(app).post('/api/auth/register').send({
      email: 'attacker@test.local',
      password: 'Password123!',
      full_name: 'Escalation Test',
      role: 'ADMIN',
    });

    expect(res.status).toBe(201);
    expect(res.body.user.role).toBe('CUSTOMER');
    const [insertSql] = mockDb.query.mock.calls[0];
    expect(insertSql).toContain("'CUSTOMER'");
  });
});

describe('Customer workflows & DB procedure integration', () => {
  it('calls sales.sp_upsert_cart_item on PUT /api/cart/items', async () => {
    const customerToken = signToken('11');
    const mockDb = {
      query: vi.fn(async (sql) => {
        if (sql.includes('FROM accounts.users')) return { rows: [makeUserRow({ id: 11, role: 'CUSTOMER' })] };
        if (sql.includes('CALL sales.sp_upsert_cart_item')) return { rows: [] };
        if (sql.includes('FROM sales.carts')) return { rows: [{ cart_id: '5' }] };
        if (sql.includes('FROM sales.cart_items')) {
          return {
            rows: [
              {
                variant_id: '20',
                quantity: 2,
                product_id: '10',
                sku: 'SKU-20',
                selling_price: '450000',
                variant_is_active: true,
                product_name: 'Áo thun Minimal',
                slug: 'ao-thun-minimal',
                product_is_active: true,
                color_id: '1',
                color_name: 'Đen',
                hex_code: '#111111',
                size_id: '2',
                size_code: 'M',
                stock_quantity: 10,
                primary_image_key: 'lucid-lite/products/10/a.jpg',
              },
            ],
          };
        }
        return { rows: [] };
      }),
    };

    const app = createApp({ db: mockDb, r2: createMockR2(), disableRateLimit: true });
    const res = await request(app)
      .put('/api/cart/items')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ variant_id: '20', quantity: 2 });

    expect(res.status).toBe(200);
    expect(res.body.subtotal).toBe(900000);
    expect(res.body.item_count).toBe(2);
    expect(
      mockDb.query.mock.calls.some(
        ([sql, params]) =>
          sql.includes('CALL sales.sp_upsert_cart_item') &&
          params[0] === '11' &&
          params[1] === '20' &&
          params[2] === 2,
      ),
    ).toBe(true);
  });

  it('calls sales.sp_checkout on POST /api/orders/checkout and returns canonical { order }', async () => {
    const customerToken = signToken('11');
    const mockDb = {
      query: vi.fn(async (sql) => {
        if (sql.includes('FROM accounts.users')) return { rows: [makeUserRow({ id: 11, role: 'CUSTOMER' })] };
        if (sql.includes('CALL sales.sp_checkout')) return { rows: [{ p_order_id: '501' }] };
        if (sql.includes('reporting.vw_order_totals')) {
          return {
            rows: [
              {
                order_id: '501',
                user_id: '11',
                voucher_id: null,
                voucher_code: null,
                recipient_name: 'Khách A',
                recipient_phone: '0901111111',
                shipping_address: '123 Lê Lợi',
                status: 'PENDING',
                created_at: '2026-06-01T00:00:00.000Z',
                completed_at: null,
                line_count: 1,
                total_quantity: 2,
                subtotal: '900000',
                discount_amount: '0',
                shipping_fee: '30000',
                total_amount: '930000',
              },
            ],
          };
        }
        return { rows: [] };
      }),
    };

    const app = createApp({ db: mockDb, r2: createMockR2(), disableRateLimit: true });
    const res = await request(app)
      .post('/api/orders/checkout')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ address_id: '3' });

    expect(res.status).toBe(201);
    expect(res.body.order.order_id).toBe('501');
    expect(res.body.order.total_amount).toBe(930000);
    expect(mockDb.query.mock.calls.some(([sql]) => sql.includes('CALL sales.sp_checkout'))).toBe(
      true,
    );
  });

  it('enforces address ownership (404 when not owned)', async () => {
    const customerToken = signToken('11');
    const mockDb = {
      query: vi.fn(async (sql) => {
        if (sql.includes('FROM accounts.users')) return { rows: [makeUserRow({ id: 11, role: 'CUSTOMER' })] };
        return { rows: [] };
      }),
    };

    const app = createApp({ db: mockDb, r2: createMockR2(), disableRateLimit: true });
    const res = await request(app)
      .delete('/api/addresses/999')
      .set('Authorization', `Bearer ${customerToken}`);

    expect(res.status).toBe(404);
  });
});

describe('Admin & Staff security, procedures, receipts, and R2 compensation', () => {
  it('blocks CUSTOMER from /api/admin/dashboard and STAFF from /api/admin/users', async () => {
    const customerToken = signToken('11');
    const staffToken = signToken('22');

    const mockDb = {
      query: vi.fn(async (_sql, params) => {
        if (params?.[0] === '11') return { rows: [makeUserRow({ id: 11, role: 'CUSTOMER' })] };
        if (params?.[0] === '22') return { rows: [makeUserRow({ id: 22, role: 'STAFF' })] };
        return { rows: [] };
      }),
    };

    const app = createApp({ db: mockDb, r2: createMockR2(), disableRateLimit: true });

    const r1 = await request(app)
      .get('/api/admin/dashboard')
      .set('Authorization', `Bearer ${customerToken}`);
    expect(r1.status).toBe(403);

    const r2 = await request(app)
      .get('/api/admin/users')
      .set('Authorization', `Bearer ${staffToken}`);
    expect(r2.status).toBe(403);
  });

  it('calls sp_change_order_status on PATCH /api/admin/orders/:id/status', async () => {
    const staffToken = signToken('22');
    const mockDb = {
      query: vi.fn(async (sql) => {
        if (sql.includes('FROM accounts.users')) return { rows: [makeUserRow({ id: 22, role: 'STAFF' })] };
        if (sql.includes('CALL sales.sp_change_order_status')) return { rows: [] };
        if (sql.includes('reporting.vw_order_totals')) {
          return {
            rows: [
              {
                order_id: '501',
                user_id: '11',
                customer_name: 'Khách A',
                customer_email: 'a@test.local',
                voucher_id: null,
                voucher_code: null,
                recipient_name: 'Khách A',
                recipient_phone: '0901111111',
                shipping_address: '123 Lê Lợi',
                status: 'CONFIRMED',
                created_at: '2026-06-01T00:00:00.000Z',
                completed_at: null,
                line_count: 1,
                total_quantity: 2,
                subtotal: '900000',
                discount_amount: '0',
                shipping_fee: '30000',
                total_amount: '930000',
              },
            ],
          };
        }
        if (sql.includes('order_status_history')) {
          return {
            rows: [
              {
                history_id: '2',
                order_id: '501',
                old_status: 'PENDING',
                new_status: 'CONFIRMED',
                created_at: '2026-06-01T01:00:00.000Z',
              },
            ],
          };
        }
        return { rows: [] };
      }),
    };

    const app = createApp({ db: mockDb, r2: createMockR2(), disableRateLimit: true });
    const res = await request(app)
      .patch('/api/admin/orders/501/status')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ status: 'CONFIRMED' });

    expect(res.status).toBe(200);
    expect(res.body.order.status).toBe('CONFIRMED');
    expect(
      mockDb.query.mock.calls.some(
        ([sql, params]) =>
          sql.includes('CALL sales.sp_change_order_status') &&
          params[0] === '22' &&
          params[1] === '501' &&
          params[2] === 'CONFIRMED',
      ),
    ).toBe(true);
  });

  it('locks receipt header FOR UPDATE on item edit, blocks POSTED edits (409), and posts via sp_post_receipt', async () => {
    const staffToken = signToken('22');
    const txQueries = [];
    const mockDb = {
      query: vi.fn(async (sql) => {
        if (sql.includes('FROM accounts.users')) return { rows: [makeUserRow({ id: 22, role: 'STAFF' })] };
        if (sql.includes('CALL warehouse.sp_post_receipt')) return { rows: [] };
        if (sql.includes('FROM warehouse.stock_receipts AS sr')) {
          return {
            rows: [
              {
                receipt_id: '88',
                supplier_id: '1',
                supplier_name: 'NCC A',
                created_by: '22',
                created_by_name: 'STAFF 22',
                status: 'POSTED',
                note: null,
                created_at: '2026-06-01T00:00:00.000Z',
                posted_at: '2026-06-01T02:00:00.000Z',
              },
            ],
          };
        }
        return { rows: [] };
      }),
      withTransaction: vi.fn(async (fn) =>
        fn({
          query: vi.fn(async (sql) => {
            txQueries.push(sql);
            if (sql.includes('FOR UPDATE')) {
              return { rows: [{ status: 'POSTED' }] };
            }
            return { rows: [] };
          }),
        }),
      ),
    };

    const app = createApp({ db: mockDb, r2: createMockR2(), disableRateLimit: true });

    const editPosted = await request(app)
      .put('/api/admin/receipts/88/items')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ variant_id: '5', quantity: 10, unit_cost: 120000 });

    expect(editPosted.status).toBe(409);
    expect(txQueries.some((q) => q.includes('FOR UPDATE'))).toBe(true);

    const postRes = await request(app)
      .post('/api/admin/receipts/88/post')
      .set('Authorization', `Bearer ${staffToken}`);

    expect(postRes.status).toBe(200);
    expect(postRes.body.receipt.status).toBe('POSTED');
    expect(
      mockDb.query.mock.calls.some(
        ([sql, params]) =>
          sql.includes('CALL warehouse.sp_post_receipt') && params[0] === '22' && params[1] === '88',
      ),
    ).toBe(true);
  });

  it('blocks admin self-modification (400) and last active admin demotion/disable (409)', async () => {
    const adminToken = signToken('1');
    const mockDb = {
      query: vi.fn(async () => ({ rows: [makeUserRow({ id: 1, role: 'ADMIN' })] })),
      withTransaction: vi.fn(async (fn) =>
        fn({
          query: vi.fn(async (sql) => {
            if (sql.includes('FOR UPDATE')) {
              // Only one active admin (id 2) in the system
              return { rows: [{ user_id: '2', role: 'ADMIN', is_active: true }] };
            }
            return { rows: [] };
          }),
        }),
      ),
    };

    const app = createApp({ db: mockDb, r2: createMockR2(), disableRateLimit: true });

    const selfRes = await request(app)
      .patch('/api/admin/users/1')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ is_active: false });
    expect(selfRes.status).toBe(400);
    expect(selfRes.body.error.code).toBe('SELF_MODIFICATION_BLOCKED');

    const lastAdminRes = await request(app)
      .patch('/api/admin/users/2')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ role: 'STAFF' });
    expect(lastAdminRes.status).toBe(409);
    expect(lastAdminRes.body.error.code).toBe('LAST_ADMIN_PROTECTED');
  });

  it('compensates by deleting uploaded R2 object if DB metadata insert fails', async () => {
    const staffToken = signToken('22');
    const mockR2 = createMockR2();
    const mockDb = {
      query: vi.fn(async (sql) => {
        if (sql.includes('FROM accounts.users')) return { rows: [makeUserRow({ id: 22, role: 'STAFF' })] };
        if (sql.includes('SELECT product_id FROM catalog.products')) return { rows: [{ product_id: '10' }] };
        if (sql.includes('INSERT INTO catalog.product_images')) {
          throw { code: '23505', constraint: 'uq_product_image_object' };
        }
        return { rows: [] };
      }),
    };

    const app = createApp({ db: mockDb, r2: mockR2, disableRateLimit: true });
    const fakeJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1]);

    const res = await request(app)
      .post('/api/admin/products/10/images/upload')
      .set('Authorization', `Bearer ${staffToken}`)
      .attach('file', fakeJpeg, 'test.jpg');

    expect(res.status).toBe(409);
    expect(mockR2.uploadProductImage).toHaveBeenCalledTimes(1);
    expect(mockR2.deleteOwnedObject).toHaveBeenCalledWith('lucid-lite/products/10/1700000-test.jpg');
  });

  it('enforces immutable variant SKU and voucher code, and serves dashboard reporting metrics', async () => {
    const staffToken = signToken('22');
    const mockDb = {
      query: vi.fn(async (sql) => {
        if (sql.includes('FROM accounts.users')) return { rows: [makeUserRow({ id: 22, role: 'STAFF' })] };
        if (sql.includes('reporting.fn_revenue_summary')) {
          return {
            rows: [
              {
                from_date: '2026-05-01',
                to_date: '2026-05-31',
                completed_orders: '5',
                sold_quantity: '12',
                gross_merchandise_amount: '5000000',
                discount_amount: '200000',
                net_merchandise_revenue: '4800000',
                shipping_collected: '150000',
                cod_collected: '4950000',
              },
            ],
          };
        }
        if (sql.includes('reporting.vw_daily_revenue')) return { rows: [] };
        if (sql.includes('reporting.vw_best_selling_products')) return { rows: [] };
        if (sql.includes('reporting.vw_low_stock')) return { rows: [] };
        if (sql.includes('FROM sales.orders GROUP BY status')) {
          return { rows: [{ status: 'PENDING', count: 2 }, { status: 'COMPLETED', count: 5 }] };
        }
        return { rows: [] };
      }),
    };

    const app = createApp({ db: mockDb, r2: createMockR2(), disableRateLimit: true });

    const immSku = await request(app)
      .patch('/api/admin/variants/7')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ sku: 'NEW-SKU', selling_price: 500000 });
    expect(immSku.status).toBe(400);
    expect(immSku.body.error.code).toBe('VARIANT_IDENTITY_IMMUTABLE');

    const immVoucher = await request(app)
      .patch('/api/admin/vouchers/3')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ code: 'CHANGED', is_active: false });
    expect(immVoucher.status).toBe(400);
    expect(immVoucher.body.error.code).toBe('VOUCHER_CODE_IMMUTABLE');

    const dash = await request(app)
      .get('/api/admin/dashboard?from=2026-05-01&to=2026-05-31')
      .set('Authorization', `Bearer ${staffToken}`);
    expect(dash.status).toBe(200);
    expect(dash.body.summary.net_merchandise_revenue).toBe(4800000);
    expect(dash.body.summary.shipping_collected).toBe(150000);
    expect(dash.body.summary.cod_collected).toBe(4950000);
    expect(dash.body.orders_by_status).toEqual({
      PENDING: 2,
      CONFIRMED: 0,
      SHIPPING: 0,
      COMPLETED: 5,
      CANCELLED: 0,
    });
  });

  it('returns public product detail with reviewer_name only (no email/phone) and supports customer cancel & voucher preview', async () => {
    const customerToken = signToken('11');
    const mockDb = {
      query: vi.fn(async (sql) => {
        if (sql.includes('FROM accounts.users')) return { rows: [makeUserRow({ id: 11, role: 'CUSTOMER' })] };
        if (sql.includes('FROM catalog.products AS p')) {
          return {
            rows: [
              {
                product_id: '10',
                category_id: '1',
                category_name: 'Áo sơ mi',
                brand_id: '1',
                brand_name: 'LUCID Studio',
                name: 'Áo sơ mi Linen',
                slug: 'ao-so-mi-linen',
                description: 'Chất liệu linen tự nhiên',
                gender: 'MEN',
                is_active: true,
                created_at: '2026-01-01T00:00:00.000Z',
              },
            ],
          };
        }
        if (sql.includes('FROM sales.reviews AS r')) {
          return {
            rows: [
              {
                order_item_id: '99',
                rating: 5,
                content: 'Đẹp và thoáng mát',
                created_at: '2026-02-01T00:00:00.000Z',
                reviewer_name: 'Nguyễn Minh',
              },
            ],
          };
        }
        if (sql.includes('FROM sales.carts')) return { rows: [{ cart_id: '5' }] };
        if (sql.includes('FROM sales.cart_items')) {
          return {
            rows: [
              {
                variant_id: '20',
                quantity: 1,
                product_id: '10',
                sku: 'SKU-20',
                selling_price: '500000',
                variant_is_active: true,
                product_name: 'Áo sơ mi Linen',
                slug: 'ao-so-mi-linen',
                product_is_active: true,
                color_id: '1',
                color_name: 'Trắng',
                hex_code: '#FFFFFF',
                size_id: '2',
                size_code: 'L',
                stock_quantity: 5,
                primary_image_key: null,
              },
            ],
          };
        }
        if (sql.includes('FROM marketing.vouchers')) {
          return { rows: [{ voucher_id: '4', code: 'LUCID50K' }] };
        }
        if (sql.includes('marketing.fn_voucher_discount')) {
          return { rows: [{ discount_amount: '50000' }] };
        }
        if (sql.includes('CALL sales.sp_change_order_status')) return { rows: [] };
        if (sql.includes('reporting.vw_order_totals')) {
          return {
            rows: [
              {
                order_id: '501',
                user_id: '11',
                voucher_id: null,
                voucher_code: null,
                recipient_name: 'Khách A',
                recipient_phone: '0901111111',
                shipping_address: '123 Lê Lợi',
                status: 'CANCELLED',
                created_at: '2026-06-01T00:00:00.000Z',
                completed_at: null,
                line_count: 1,
                total_quantity: 1,
                subtotal: '500000',
                discount_amount: '0',
                shipping_fee: '30000',
                total_amount: '530000',
              },
            ],
          };
        }
        return { rows: [] };
      }),
    };

    const app = createApp({ db: mockDb, r2: createMockR2(), disableRateLimit: true });

    const detail = await request(app).get('/api/products/ao-so-mi-linen');
    expect(detail.status).toBe(200);
    expect(detail.body.reviews).toEqual([
      {
        order_item_id: '99',
        rating: 5,
        content: 'Đẹp và thoáng mát',
        created_at: '2026-02-01T00:00:00.000Z',
        reviewer_name: 'Nguyễn Minh',
      },
    ]);

    const preview = await request(app)
      .post('/api/cart/voucher-preview')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ voucher_code: 'lucid50k' });
    expect(preview.status).toBe(200);
    expect(preview.body).toEqual({
      valid: true,
      voucher_id: '4',
      code: 'LUCID50K',
      subtotal: 500000,
      discount_amount: 50000,
      shipping_fee: 30000,
      total_amount: 480000,
    });

    const cancel = await request(app)
      .post('/api/orders/501/cancel')
      .set('Authorization', `Bearer ${customerToken}`);
    expect(cancel.status).toBe(200);
    expect(cancel.body.order.status).toBe('CANCELLED');
    expect(
      mockDb.query.mock.calls.some(([sql]) => sql.includes("CALL sales.sp_change_order_status($1::bigint, $2::bigint, 'CANCELLED')")),
    ).toBe(true);
  });
});
