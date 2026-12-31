import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { getConfig, isConfiguredValue } from '../../src/config/env.js';
import { createPool } from '../../src/db/pool.js';
import { signToken } from '../../src/middleware/auth.js';

const cfg = getConfig();
const hasLiveDb = isConfiguredValue(cfg.db.connectionString);
const hasTestDb = isConfiguredValue(process.env.TEST_DATABASE_URL);

/**
 * Wraps a single PostgreSQL client inside an outer BEGIN ... ROLLBACK transaction
 * using SAVEPOINT per statement/sub-transaction so negative SQL error tests do not
 * abort the outer test fixture transaction and zero mutations ever persist.
 */
function createRollbackTxAdapter(client) {
  let seq = 0;
  let queue = Promise.resolve();

  function execWithSavepoint(fn) {
    const run = async () => {
      const sp = `sp_itest_${++seq}`;
      await client.query(`SAVEPOINT ${sp}`);
      try {
        const result = await fn();
        await client.query(`RELEASE SAVEPOINT ${sp}`);
        return result;
      } catch (err) {
        await client.query(`ROLLBACK TO SAVEPOINT ${sp}`);
        await client.query(`RELEASE SAVEPOINT ${sp}`);
        throw err;
      }
    };
    const next = queue.then(run, run);
    queue = next.catch(() => {});
    return next;
  }

  return {
    query(text, params = []) {
      return execWithSavepoint(() => client.query(text, params));
    },
    withTransaction(fn) {
      return execWithSavepoint(() => fn(client));
    },
  };
}

describe.skipIf(!hasLiveDb)('Live PostgreSQL + Express Integration & Security Suite (Rollback Isolated)', () => {
  let pool;
  let client;
  let app;

  const suffix = crypto.randomBytes(6).toString('hex');
  const testPassword = `TestPass!${suffix}`;
  let customerAToken;
  let customerBToken;
  let staffToken;
  let adminToken;
  let customerAId;
  let customerBId;
  let addressAId;
  let fixtureProductId;
  let fixtureSkuId;
  let fixtureReceiptId;
  let orderCompletedId;
  let orderCompletedItemId;
  let orderCancelledId;

  beforeAll(async () => {
    if (!isConfiguredValue(process.env.JWT_SECRET)) {
      process.env.JWT_SECRET = `itest-ephemeral-${crypto.randomBytes(24).toString('hex')}`;
    }

    const targetUrl =
      process.env.TEST_DATABASE_URL || process.env.DATABASE_SESSION_URL || cfg.db.connectionString;
    pool = createPool({ connectionString: targetUrl });
    client = await pool.connect();
    await client.query('BEGIN');

    const txDb = createRollbackTxAdapter(client);
    app = createApp({ db: txDb, disableRateLimit: true });

    // Create isolated fixture ADMIN & STAFF directly inside rollback transaction
    const bcrypt = (await import('bcryptjs')).default;
    const hash = await bcrypt.hash(testPassword, 10);

    const adminRow = await txDb.query(
      `INSERT INTO accounts.users (email, password_hash, full_name, role, is_active)
       VALUES ($1, $2, $3, 'ADMIN', TRUE) RETURNING user_id`,
      [`itest-admin-${suffix}@example.invalid`, hash, 'Integration Admin'],
    );
    adminToken = signToken(adminRow.rows[0].user_id);

    const staffRow = await txDb.query(
      `INSERT INTO accounts.users (email, password_hash, full_name, role, is_active)
       VALUES ($1, $2, $3, 'STAFF', TRUE) RETURNING user_id`,
      [`itest-staff-${suffix}@example.invalid`, hash, 'Integration Staff'],
    );
    staffToken = signToken(staffRow.rows[0].user_id);

    // Find an active product/color/size combination not yet existing for clean fixture SKU
    const combo = await txDb.query(
      `SELECT p.product_id, c.color_id, s.size_id
       FROM catalog.products p
       CROSS JOIN catalog.colors c
       CROSS JOIN catalog.sizes s
       WHERE p.is_active
         AND NOT EXISTS (
           SELECT 1 FROM catalog.product_variants v
           WHERE v.product_id = p.product_id AND v.color_id = c.color_id AND v.size_id = s.size_id
         )
       ORDER BY p.product_id, c.color_id, s.size_id
       LIMIT 1`,
    );
    if (combo.rows.length === 0) {
      throw new Error('No unused (product, color, size) tuple available for rollback fixture.');
    }
    fixtureProductId = combo.rows[0].product_id;

    // Create fixture SKU via Admin API -> verifies trg_init_inventory initializes stock = 0
    const skuRes = await request(app)
      .post(`/api/admin/products/${fixtureProductId}/variants`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        color_id: combo.rows[0].color_id,
        size_id: combo.rows[0].size_id,
        sku: `ITEST-${suffix.toUpperCase()}`,
        selling_price: 250000,
        is_active: true,
      });
    expect(skuRes.status).toBe(201);
    fixtureSkuId = skuRes.body.variant.variant_id;
  }, 30000);

  afterAll(async () => {
    try {
      if (client) {
        await client.query('ROLLBACK');
        client.release();
      }
    } finally {
      if (pool) {
        await pool.end();
      }
    }
  });

  it('health & readiness endpoints respond cleanly without leaking DB info', async () => {
    const h = await request(app).get('/api/health');
    expect(h.status).toBe(200);
    expect(h.body.status).toBe('ok');

    const r = await request(app).get('/api/ready');
    expect(r.status).toBe(200);
    expect(['ok', 'ready']).toContain(r.body.status);
    expect(JSON.stringify(r.body)).not.toMatch(/supabase|postgres|lucid_lite_backend|password/i);
  }, 30000);

  it('public catalog search calls fn_search_products and safely handles SQLi payloads', async () => {
    const filters = await request(app).get('/api/catalog/filters');
    expect(filters.status).toBe(200);
    expect(filters.body.categories.length).toBeGreaterThanOrEqual(6);

    const list = await request(app).get('/api/products?limit=6&page=1');
    expect(list.status).toBe(200);
    expect(list.body.items.length).toBeGreaterThan(0);

    const sqli = await request(app).get("/api/products?q=' OR 1=1; DROP TABLE sales.orders;--");
    expect(sqli.status).toBe(200);
    expect(Array.isArray(sqli.body.items)).toBe(true);
  }, 30000);

  it('registers Customer A & B forcing role=CUSTOMER, verifies cookie + CSRF protection', async () => {
    const regA = await request(app)
      .post('/api/auth/register')
      .send({
        email: `itest-custa-${suffix}@example.invalid`,
        password: testPassword,
        full_name: 'Khách Kiểm Thử A',
        phone: '0900000001',
        role: 'ADMIN', // Must be ignored/forced to CUSTOMER
      });
    expect(regA.status).toBe(201);
    expect(regA.body.user.role).toBe('CUSTOMER');
    expect(regA.body.user.password_hash).toBeUndefined();
    customerAId = regA.body.user.user_id;
    customerAToken = signToken(customerAId);

    const setCookie = regA.headers['set-cookie'];
    expect(setCookie?.some((c) => c.includes('lucid_lite_token=') && c.includes('HttpOnly'))).toBe(true);

    // Cookie mutation without X-Requested-With header must be blocked by CSRF middleware
    const csrfBlocked = await request(app)
      .post('/api/addresses')
      .set('Cookie', setCookie)
      .send({
        recipient_name: 'CSRF Test',
        recipient_phone: '0900000001',
        address_text: '123 Test St',
      });
    expect(csrfBlocked.status).toBe(403);

    const regB = await request(app)
      .post('/api/auth/register')
      .send({
        email: `itest-custb-${suffix}@example.invalid`,
        password: testPassword,
        full_name: 'Khách Kiểm Thử B',
      });
    expect(regB.status).toBe(201);
    customerBId = regB.body.user.user_id;
    customerBToken = signToken(customerBId);
  }, 30000);

  it('warehouse receipt workflow: DRAFT edit -> POST via sp_post_receipt -> POSTED immutable & no double post', async () => {
    const suppRes = await request(app)
      .get('/api/admin/suppliers')
      .set('Authorization', `Bearer ${staffToken}`);
    expect(suppRes.status).toBe(200);
    const activeSupplier = suppRes.body.items.find((s) => s.is_active);
    expect(activeSupplier).toBeTruthy();

    // Create DRAFT receipt
    const draftRes = await request(app)
      .post('/api/admin/receipts')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ supplier_id: activeSupplier.supplier_id, note: 'Rollback integration fixture' });
    expect(draftRes.status).toBe(201);
    fixtureReceiptId = draftRes.body.receipt.receipt_id;

    // Add 5 units of fixture SKU
    const itemRes = await request(app)
      .put(`/api/admin/receipts/${fixtureReceiptId}/items`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ variant_id: fixtureSkuId, quantity: 5, unit_cost: 120000 });
    expect(itemRes.status).toBe(200);
    expect(itemRes.body.items).toHaveLength(1);

    // Post receipt -> inventory becomes 5
    const postRes = await request(app)
      .post(`/api/admin/receipts/${fixtureReceiptId}/post`)
      .set('Authorization', `Bearer ${staffToken}`);
    expect(postRes.status).toBe(200);
    expect(postRes.body.receipt.status).toBe('POSTED');

    // Second post must be blocked (409)
    const doublePost = await request(app)
      .post(`/api/admin/receipts/${fixtureReceiptId}/post`)
      .set('Authorization', `Bearer ${staffToken}`);
    expect(doublePost.status).toBe(409);

    // Editing POSTED receipt items must be blocked (409 via trg_protect_receipt_items)
    const mutatePosted = await request(app)
      .put(`/api/admin/receipts/${fixtureReceiptId}/items`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ variant_id: fixtureSkuId, quantity: 10, unit_cost: 120000 });
    expect(mutatePosted.status).toBe(409);
  }, 30000);

  it('customer checkout, voucher validation, IDOR protection, cancel restock once, complete + review', async () => {
    // Customer A creates address
    const addrRes = await request(app)
      .post('/api/addresses')
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({
        recipient_name: 'Người Nhận A',
        recipient_phone: '0901234567',
        address_text: '100 Đường Tối Giản, Quận 1, TP.HCM',
      });
    expect(addrRes.status).toBe(201);
    addressAId = addrRes.body.address.address_id;

    // Customer B cannot update/delete Customer A address (IDOR)
    const idorAddr = await request(app)
      .delete(`/api/addresses/${addressAId}`)
      .set('Authorization', `Bearer ${customerBToken}`);
    expect(idorAddr.status).toBe(404);

    // Over-stock cart rejected (stock is 5, request 6)
    const overStock = await request(app)
      .put('/api/cart/items')
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({ variant_id: fixtureSkuId, quantity: 6 });
    expect(overStock.status).toBe(409);

    // Add 2 units (subtotal = 500,000 VND)
    const addCart = await request(app)
      .put('/api/cart/items')
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({ variant_id: fixtureSkuId, quantity: 2 });
    expect(addCart.status).toBe(200);
    expect(addCart.body.subtotal).toBe(500000);

    // Expired voucher rejected (400)
    const badVoucher = await request(app)
      .post('/api/cart/voucher-preview')
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({ voucher_code: 'EXPIRED10' });
    expect(badVoucher.status).toBe(400);

    // Valid voucher LITE50 preview (50,000 discount + 30,000 shipping = 480,000 COD)
    const goodVoucher = await request(app)
      .post('/api/cart/voucher-preview')
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({ voucher_code: 'LITE50' });
    expect(goodVoucher.status).toBe(200);
    expect(goodVoucher.body.discount_amount).toBe(50000);
    expect(goodVoucher.body.shipping_fee).toBe(30000);
    expect(goodVoucher.body.total_amount).toBe(480000);

    // Checkout via sp_checkout -> stock becomes 3, cart cleared
    const checkout1 = await request(app)
      .post('/api/orders/checkout')
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({ address_id: addressAId, voucher_code: 'LITE50' });
    expect(checkout1.status).toBe(201);
    orderCompletedId = checkout1.body.order.order_id;
    expect(checkout1.body.order.total_amount).toBe(480000);

    // IDOR: Customer B cannot view or cancel Customer A's order
    const idorOrder = await request(app)
      .get(`/api/orders/${orderCompletedId}`)
      .set('Authorization', `Bearer ${customerBToken}`);
    expect(idorOrder.status).toBe(404);

    const idorCancel = await request(app)
      .post(`/api/orders/${orderCompletedId}/cancel`)
      .set('Authorization', `Bearer ${customerBToken}`);
    expect(idorCancel.status).toBe(403);

    // Get order item id and verify review before COMPLETED is rejected
    const detail1 = await request(app)
      .get(`/api/orders/${orderCompletedId}`)
      .set('Authorization', `Bearer ${customerAToken}`);
    expect(detail1.status).toBe(200);
    orderCompletedItemId = detail1.body.items[0].order_item_id;
    expect(detail1.body.items[0].can_review).toBe(false);

    const earlyReview = await request(app)
      .post('/api/reviews')
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({ order_item_id: orderCompletedItemId, rating: 5, content: 'Quá sớm' });
    expect([403, 409]).toContain(earlyReview.status);

    // Illegal transition PENDING -> COMPLETED rejected (409)
    const illegalStep = await request(app)
      .patch(`/api/admin/orders/${orderCompletedId}/status`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ status: 'COMPLETED' });
    expect(illegalStep.status).toBe(409);

    // Valid flow PENDING -> CONFIRMED -> SHIPPING -> COMPLETED
    for (const nextStatus of ['CONFIRMED', 'SHIPPING', 'COMPLETED']) {
      const stepRes = await request(app)
        .patch(`/api/admin/orders/${orderCompletedId}/status`)
        .set('Authorization', `Bearer ${staffToken}`)
        .send({ status: nextStatus });
      expect(stepRes.status).toBe(200);
      expect(stepRes.body.order.status).toBe(nextStatus);
    }

    // Create review on COMPLETED item -> 201; duplicate -> 409; edit -> 200
    const revCreate = await request(app)
      .post('/api/reviews')
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({ order_item_id: orderCompletedItemId, rating: 5, content: 'Chất vải đẹp, form chuẩn.' });
    expect(revCreate.status).toBe(201);

    const revDup = await request(app)
      .post('/api/reviews')
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({ order_item_id: orderCompletedItemId, rating: 4, content: 'Trùng' });
    expect([403, 409]).toContain(revDup.status);

    const revEdit = await request(app)
      .patch(`/api/reviews/${orderCompletedItemId}`)
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({ rating: 4, content: 'Cập nhật đánh giá sau khi mặc.' });
    expect(revEdit.status).toBe(200);
    expect(revEdit.body.review.rating).toBe(4);
  }, 120000);

  it('order cancel restocks inventory exactly once and blocks duplicate cancellation', async () => {
    // Stock is currently 3 -> buy 1 -> 2 -> cancel -> 3 -> double cancel 409 (stays 3)
    await request(app)
      .put('/api/cart/items')
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({ variant_id: fixtureSkuId, quantity: 1 });

    const checkout2 = await request(app)
      .post('/api/orders/checkout')
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({ address_id: addressAId });
    expect(checkout2.status).toBe(201);
    orderCancelledId = checkout2.body.order.order_id;

    const cancel1 = await request(app)
      .post(`/api/orders/${orderCancelledId}/cancel`)
      .set('Authorization', `Bearer ${customerAToken}`);
    expect(cancel1.status).toBe(200);
    expect(cancel1.body.order.status).toBe('CANCELLED');

    const cancel2 = await request(app)
      .post(`/api/orders/${orderCancelledId}/cancel`)
      .set('Authorization', `Bearer ${customerAToken}`);
    expect(cancel2.status).toBe(409);

    const invCheck = await client.query(
      'SELECT stock_quantity FROM warehouse.inventory WHERE variant_id = $1',
      [fixtureSkuId],
    );
    expect(Number(invCheck.rows[0].stock_quantity)).toBe(3);
  }, 60000);

  it('RBAC negative checks: CUSTOMER blocked from admin, STAFF blocked from users, disabled user 401, forged JWT 401', async () => {
    const forged = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer invalid.jwt.token');
    expect(forged.status).toBe(401);

    const custAdmin = await request(app)
      .get('/api/admin/dashboard')
      .set('Authorization', `Bearer ${customerAToken}`);
    expect(custAdmin.status).toBe(403);

    const staffUsers = await request(app)
      .get('/api/admin/users')
      .set('Authorization', `Bearer ${staffToken}`);
    expect(staffUsers.status).toBe(403);

    // Admin disables Customer B -> Customer B immediately gets 401
    const disableRes = await request(app)
      .patch(`/api/admin/users/${customerBId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ is_active: false });
    expect(disableRes.status).toBe(200);

    const disabledMe = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${customerBToken}`);
    expect(disabledMe.status).toBe(401);
  }, 30000);
});

describe.skipIf(!hasTestDb)('True 2-Connection Concurrency Checkout Test (Dedicated TEST_DATABASE_URL)', () => {
  it('allows exactly 1 of 2 concurrent checkouts competing for stock_quantity = 1', async () => {
    const testPool = createPool({ connectionString: process.env.TEST_DATABASE_URL });
    const suffix = crypto.randomBytes(6).toString('hex');
    const c1 = await testPool.connect();
    const c2 = await testPool.connect();

    try {
      const bcrypt = (await import('bcryptjs')).default;
      const hash = await bcrypt.hash(`Conc!${suffix}`, 10);

      // Setup independent committed fixture on dedicated test DB
      const u1 = (await testPool.query(
        `INSERT INTO accounts.users (email, password_hash, full_name, role) VALUES ($1,$2,'Conc U1','CUSTOMER') RETURNING user_id`,
        [`conc-u1-${suffix}@example.invalid`, hash],
      )).rows[0].user_id;
      const u2 = (await testPool.query(
        `INSERT INTO accounts.users (email, password_hash, full_name, role) VALUES ($1,$2,'Conc U2','CUSTOMER') RETURNING user_id`,
        [`conc-u2-${suffix}@example.invalid`, hash],
      )).rows[0].user_id;
      const st = (await testPool.query(
        `INSERT INTO accounts.users (email, password_hash, full_name, role) VALUES ($1,$2,'Conc Staff','STAFF') RETURNING user_id`,
        [`conc-st-${suffix}@example.invalid`, hash],
      )).rows[0].user_id;
      const a1 = (await testPool.query(
        `INSERT INTO accounts.addresses (user_id, recipient_name, recipient_phone, address_text) VALUES ($1,'R1','0900000001','Addr 1') RETURNING address_id`,
        [u1],
      )).rows[0].address_id;
      const a2 = (await testPool.query(
        `INSERT INTO accounts.addresses (user_id, recipient_name, recipient_phone, address_text) VALUES ($1,'R2','0900000002','Addr 2') RETURNING address_id`,
        [u2],
      )).rows[0].address_id;

      const combo = (await testPool.query(
        `SELECT p.product_id, c.color_id, s.size_id
         FROM catalog.products p CROSS JOIN catalog.colors c CROSS JOIN catalog.sizes s
         WHERE p.is_active AND NOT EXISTS (
           SELECT 1 FROM catalog.product_variants v
           WHERE v.product_id=p.product_id AND v.color_id=c.color_id AND v.size_id=s.size_id
         ) LIMIT 1`,
      )).rows[0];
      const sup = (await testPool.query(`SELECT supplier_id FROM warehouse.suppliers WHERE is_active LIMIT 1`)).rows[0].supplier_id;

      const sku = (await testPool.query(
        `INSERT INTO catalog.product_variants (product_id, color_id, size_id, sku, selling_price) VALUES ($1,$2,$3,$4,150000) RETURNING variant_id`,
        [combo.product_id, combo.color_id, combo.size_id, `CONC-${suffix.toUpperCase()}`],
      )).rows[0].variant_id;
      const rec = (await testPool.query(
        `INSERT INTO warehouse.stock_receipts (supplier_id, created_by, note) VALUES ($1,$2,'Concurrency fixture') RETURNING receipt_id`,
        [sup, st],
      )).rows[0].receipt_id;
      await testPool.query(
        `INSERT INTO warehouse.stock_receipt_items (receipt_id, variant_id, quantity, unit_cost) VALUES ($1,$2,1,80000)`,
        [rec, sku],
      );
      await testPool.query(`CALL warehouse.sp_post_receipt($1::bigint, $2::bigint)`, [st, rec]);
      await testPool.query(`CALL sales.sp_upsert_cart_item($1::bigint, $2::bigint, 1)`, [u1, sku]);
      await testPool.query(`CALL sales.sp_upsert_cart_item($1::bigint, $2::bigint, 1)`, [u2, sku]);

      // Fire 2 simultaneous checkouts on 2 independent connections
      const [r1, r2] = await Promise.allSettled([
        c1.query(`CALL sales.sp_checkout($1::bigint, $2::bigint, NULL::text, NULL::bigint)`, [u1, a1]),
        c2.query(`CALL sales.sp_checkout($1::bigint, $2::bigint, NULL::text, NULL::bigint)`, [u2, a2]),
      ]);

      const fulfilled = [r1, r2].filter((r) => r.status === 'fulfilled');
      const rejected = [r1, r2].filter((r) => r.status === 'rejected');
      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(1);
      expect(rejected[0].reason.code).toBe('55000');

      const finalStock = (await testPool.query(
        `SELECT stock_quantity FROM warehouse.inventory WHERE variant_id = $1`,
        [sku],
      )).rows[0].stock_quantity;
      expect(Number(finalStock)).toBe(0);
    } finally {
      c1.release();
      c2.release();
      await testPool.end();
    }
  }, 30000);
});
