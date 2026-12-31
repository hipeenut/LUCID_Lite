import bcrypt from 'bcryptjs';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { getConfig } from '../config/env.js';
import {
  authenticate,
  clearAuthCookie,
  extractAuthToken,
  serializeUser,
  setAuthCookie,
  signToken,
  verifyToken,
} from '../middleware/auth.js';
import { AppError } from '../utils/errors.js';
import {
  changePasswordSchema,
  loginSchema,
  registerSchema,
  updateProfileSchema,
} from '../utils/validators.js';

const BCRYPT_ROUNDS = 10;
// Pre-computed dummy hash solely for timing equalization when email does not exist (never an account password)
let dummyHashPromise = null;
function getDummyHash() {
  if (!dummyHashPromise) {
    dummyHashPromise = bcrypt.hash('dummy-timing-equalizer-not-a-secret', BCRYPT_ROUNDS);
  }
  return dummyHashPromise;
}

export function createAuthRouter({ db, disableRateLimit = false }) {
  const router = Router();
  const skipLimiter = disableRateLimit || getConfig().isTest;

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => skipLimiter,
    handler: (_req, res) => {
      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message: 'Quá nhiều yêu cầu xác thực. Vui lòng thử lại sau ít phút.',
        },
      });
    },
  });

  router.post('/register', authLimiter, async (req, res) => {
    const input = registerSchema.parse(req.body || {});
    const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);

    // Explicitly force role = 'CUSTOMER' and is_active = TRUE regardless of client payload
    const result = await db.query(
      `INSERT INTO accounts.users (email, password_hash, full_name, phone, role, is_active)
       VALUES ($1, $2, $3, $4, 'CUSTOMER', TRUE)
       RETURNING user_id, email, full_name, phone, role, is_active, created_at`,
      [input.email, passwordHash, input.full_name, input.phone ?? null],
    );

    const user = serializeUser(result.rows[0]);
    const token = signToken(user.user_id);
    setAuthCookie(res, token);

    res.status(201).json({ user });
  });

  router.post('/login', authLimiter, async (req, res) => {
    const input = loginSchema.parse(req.body || {});

    const result = await db.query(
      `SELECT user_id, email, password_hash, full_name, phone, role, is_active, created_at
       FROM accounts.users
       WHERE email = $1`,
      [input.email],
    );

    const row = result.rows?.[0];
    if (!row) {
      await bcrypt.compare(input.password, await getDummyHash());
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Email hoặc mật khẩu không đúng.');
    }

    const valid = await bcrypt.compare(input.password, row.password_hash);
    if (!valid) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Email hoặc mật khẩu không đúng.');
    }

    if (!row.is_active) {
      throw new AppError(401, 'ACCOUNT_INACTIVE', 'Tài khoản đã bị vô hiệu hóa.');
    }

    const user = serializeUser(row);
    const token = signToken(user.user_id);
    setAuthCookie(res, token);

    res.status(200).json({ user });
  });

  router.post('/logout', (_req, res) => {
    clearAuthCookie(res);
    res.status(200).json({ ok: true });
  });

  // Clean session probe for SPA boot: returns 200 { user: null } for guests (avoids noisy 401 console errors)
  router.get('/session', async (req, res) => {
    const extracted = extractAuthToken(req);
    if (!extracted) {
      res.status(200).json({ user: null });
      return;
    }
    try {
      const payload = verifyToken(extracted.token);
      const userRes = await db.query(
        `SELECT user_id, email, full_name, phone, role, is_active, created_at
         FROM accounts.users
         WHERE user_id = $1`,
        [String(payload.sub)],
      );
      const row = userRes.rows?.[0];
      if (!row || !row.is_active) {
        if (extracted.via === 'cookie') clearAuthCookie(res);
        res.status(200).json({ user: null });
        return;
      }
      res.status(200).json({ user: serializeUser(row) });
    } catch {
      if (extracted.via === 'cookie') clearAuthCookie(res);
      res.status(200).json({ user: null });
    }
  });

  router.get('/me', authenticate(db), (req, res) => {
    res.status(200).json({ user: req.user });
  });

  router.patch('/me', authenticate(db), async (req, res) => {
    const input = updateProfileSchema.parse(req.body || {});
    const updatePhone = input.phone !== undefined;

    const result = await db.query(
      `UPDATE accounts.users
       SET full_name = COALESCE($2, full_name),
           phone = CASE WHEN $3::boolean THEN $4 ELSE phone END
       WHERE user_id = $1
       RETURNING user_id, email, full_name, phone, role, is_active, created_at`,
      [req.user.user_id, input.full_name ?? null, updatePhone, updatePhone ? input.phone : null],
    );

    if (!result.rows?.[0]) {
      throw new AppError(404, 'USER_NOT_FOUND', 'Không tìm thấy tài khoản.');
    }

    res.status(200).json({ user: serializeUser(result.rows[0]) });
  });

  router.post('/change-password', authenticate(db), async (req, res) => {
    const input = changePasswordSchema.parse(req.body || {});

    const currentRes = await db.query(
      `SELECT password_hash FROM accounts.users WHERE user_id = $1`,
      [req.user.user_id],
    );
    const row = currentRes.rows?.[0];
    if (!row) {
      throw new AppError(404, 'USER_NOT_FOUND', 'Không tìm thấy tài khoản.');
    }

    const matches = await bcrypt.compare(input.current_password, row.password_hash);
    if (!matches) {
      throw new AppError(400, 'INVALID_CURRENT_PASSWORD', 'Mật khẩu hiện tại không đúng.');
    }

    const nextHash = await bcrypt.hash(input.new_password, BCRYPT_ROUNDS);
    await db.query(
      `UPDATE accounts.users SET password_hash = $2 WHERE user_id = $1`,
      [req.user.user_id, nextHash],
    );

    res.status(200).json({ ok: true });
  });

  return router;
}
