import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import {
  AUTH_COOKIE_NAME,
  authenticate,
  requireRole,
  signToken,
  verifyToken,
} from '../../src/middleware/auth.js';
import { csrfProtection } from '../../src/middleware/csrf.js';
import { redactSensitive } from '../../src/utils/logger.js';

const TEST_SECRET = 'unit-test-only-jwt-secret-key-at-least-32-chars-long';

beforeAll(() => {
  process.env.JWT_SECRET = TEST_SECRET;
  process.env.APP_ORIGIN = 'http://localhost:5173';
});

function createMockReq({ method = 'GET', headers = {}, cookies = {}, user = null } = {}) {
  const lowerHeaders = {};
  for (const [k, v] of Object.entries(headers)) {
    lowerHeaders[k.toLowerCase()] = v;
  }
  return {
    method,
    headers: lowerHeaders,
    cookies,
    user,
    protocol: 'http',
    get(name) {
      return lowerHeaders[name.toLowerCase()];
    },
  };
}

describe('bcrypt & JWT helpers', () => {
  it('hashes and verifies passwords via bcryptjs', async () => {
    const hash = await bcrypt.hash('MySecurePass!2026', 8);
    expect(await bcrypt.compare('MySecurePass!2026', hash)).toBe(true);
    expect(await bcrypt.compare('WrongPass', hash)).toBe(false);
  });

  it('signs and verifies HS256 JWTs and rejects expired/forged tokens', () => {
    const token = signToken('123');
    const decoded = verifyToken(token);
    expect(decoded.sub).toBe('123');
    expect(typeof decoded.jti).toBe('string');

    const forged = jwt.sign({ sub: '123' }, 'another-secret-with-32-plus-characters-long', {
      algorithm: 'HS256',
    });
    expect(() => verifyToken(forged)).toThrow(/không hợp lệ/i);

    const expired = signToken('123', { expiresIn: -10 });
    expect(() => verifyToken(expired)).toThrow(/hết hạn/i);
  });
});

describe('authenticate & requireRole middleware', () => {
  it('authenticates active user and strips password_hash', async () => {
    const token = signToken('7');
    const db = {
      query: vi.fn().mockResolvedValue({
        rows: [
          {
            user_id: '7',
            email: 'customer@test.local',
            password_hash: 'must-never-leak',
            full_name: 'Khách Hàng',
            phone: '0900000000',
            role: 'CUSTOMER',
            is_active: true,
            created_at: '2026-01-01T00:00:00.000Z',
          },
        ],
      }),
    };

    const req = createMockReq({ headers: { authorization: `Bearer ${token}` } });
    const next = vi.fn();
    await authenticate(db)(req, {}, next);

    expect(next).toHaveBeenCalledWith();
    expect(req.authVia).toBe('bearer');
    expect(req.user.user_id).toBe('7');
    expect(req.user.password_hash).toBeUndefined();
  });

  it('blocks inactive accounts immediately with 401', async () => {
    const token = signToken('8');
    const db = {
      query: vi.fn().mockResolvedValue({
        rows: [
          {
            user_id: '8',
            email: 'disabled@test.local',
            full_name: 'Disabled User',
            phone: null,
            role: 'CUSTOMER',
            is_active: false,
            created_at: '2026-01-01T00:00:00.000Z',
          },
        ],
      }),
    };

    const req = createMockReq({ cookies: { [AUTH_COOKIE_NAME]: token } });
    const next = vi.fn();
    await authenticate(db)(req, {}, next);

    const err = next.mock.calls[0][0];
    expect(err.status).toBe(401);
  });

  it('enforces RBAC role matrix cleanly', () => {
    const customerReq = createMockReq({ user: { user_id: '1', role: 'CUSTOMER' } });
    const staffReq = createMockReq({ user: { user_id: '2', role: 'STAFF' } });
    const adminReq = createMockReq({ user: { user_id: '3', role: 'ADMIN' } });

    const next1 = vi.fn();
    requireRole('ADMIN', 'STAFF')(customerReq, {}, next1);
    expect(next1.mock.calls[0][0].status).toBe(403);

    const next2 = vi.fn();
    requireRole('ADMIN')(staffReq, {}, next2);
    expect(next2.mock.calls[0][0].status).toBe(403);

    const next3 = vi.fn();
    requireRole('ADMIN')(adminReq, {}, next3);
    expect(next3).toHaveBeenCalledWith();
  });
});

describe('csrfProtection middleware', () => {
  const mw = csrfProtection({ allowedOrigins: ['http://localhost:5173'] });

  it('blocks cookie-authenticated mutations missing X-Requested-With', () => {
    const req = createMockReq({
      method: 'POST',
      cookies: { [AUTH_COOKIE_NAME]: 'some-token' },
      headers: { origin: 'http://localhost:5173' },
    });
    const next = vi.fn();
    mw(req, {}, next);
    expect(next.mock.calls[0][0].status).toBe(403);
    expect(next.mock.calls[0][0].code).toBe('CSRF_REQUIRED');
  });

  it('blocks cookie-authenticated mutations from disallowed Origin', () => {
    const req = createMockReq({
      method: 'DELETE',
      cookies: { [AUTH_COOKIE_NAME]: 'some-token' },
      headers: {
        'x-requested-with': 'XMLHttpRequest',
        origin: 'https://evil.example.com',
        host: 'localhost:4000',
      },
    });
    const next = vi.fn();
    mw(req, {}, next);
    expect(next.mock.calls[0][0].status).toBe(403);
    expect(next.mock.calls[0][0].code).toBe('CSRF_ORIGIN_MISMATCH');
  });

  it('allows cookie mutation with valid header & allowed origin, Bearer mutations, and GETs', () => {
    const validCookie = createMockReq({
      method: 'PATCH',
      cookies: { [AUTH_COOKIE_NAME]: 'some-token' },
      headers: {
        'x-requested-with': 'XMLHttpRequest',
        origin: 'http://localhost:5173',
      },
    });
    const next1 = vi.fn();
    mw(validCookie, {}, next1);
    expect(next1).toHaveBeenCalledWith();

    const bearerReq = createMockReq({
      method: 'POST',
      cookies: { [AUTH_COOKIE_NAME]: 'some-token' },
      headers: { authorization: 'Bearer abc' },
    });
    const next2 = vi.fn();
    mw(bearerReq, {}, next2);
    expect(next2).toHaveBeenCalledWith();

    const getReq = createMockReq({
      method: 'GET',
      cookies: { [AUTH_COOKIE_NAME]: 'some-token' },
    });
    const next3 = vi.fn();
    mw(getReq, {}, next3);
    expect(next3).toHaveBeenCalledWith();
  });
});

describe('logger sensitive redaction', () => {
  it('recursively redacts sensitive keys, connection strings, JWTs, and bcrypt hashes', async () => {
    const runtimeJwt = signToken('42');
    const runtimeHash = await bcrypt.hash('secret-pw', 4);
    const fakePgUri = `postgresql://user:${'supersecret123'}@db.host.example:6543/postgres`;

    const redacted = redactSensitive({
      password: 'plain',
      nested: {
        password_hash: runtimeHash,
        authorization: `Bearer ${runtimeJwt}`,
        cookie: 'lucid_lite_token=abc',
        DATABASE_URL: fakePgUri,
        R2_SECRET_ACCESS_KEY: 'r2-secret',
        R2_ACCESS_KEY_ID: 'r2-key',
        note: `Failed connecting to ${fakePgUri} with ${runtimeJwt}`,
      },
      safeField: 'visible',
    });

    const serialized = JSON.stringify(redacted);
    expect(redacted.password).toBe('[REDACTED]');
    expect(redacted.nested.password_hash).toBe('[REDACTED]');
    expect(redacted.nested.authorization).toBe('[REDACTED]');
    expect(redacted.nested.cookie).toBe('[REDACTED]');
    expect(redacted.nested.DATABASE_URL).toBe('[REDACTED]');
    expect(redacted.nested.R2_SECRET_ACCESS_KEY).toBe('[REDACTED]');
    expect(redacted.nested.R2_ACCESS_KEY_ID).toBe('[REDACTED]');
    expect(redacted.safeField).toBe('visible');
    expect(serialized).not.toContain('supersecret123');
    expect(serialized).not.toContain(runtimeJwt);
    expect(serialized).not.toContain(runtimeHash);
  });
});
