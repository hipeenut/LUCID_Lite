import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { getConfig, isConfiguredValue } from '../config/env.js';
import { AppError } from '../utils/errors.js';
import { toId } from '../utils/validators.js';

export const AUTH_COOKIE_NAME = 'lucid_lite_token';

function getJwtSecret() {
  const secret = getConfig().auth.jwtSecret;
  if (!isConfiguredValue(secret) || secret.length < 32) {
    throw new AppError(
      500,
      'AUTH_CONFIG_ERROR',
      'Cấu hình xác thực JWT chưa hợp lệ trên máy chủ.',
    );
  }
  return secret;
}

export function signToken(userId, options = {}) {
  const secret = options.secret || getJwtSecret();
  const expiresIn = options.expiresIn || getConfig().auth.jwtExpiresIn || '24h';
  return jwt.sign({ jti: crypto.randomUUID() }, secret, {
    algorithm: 'HS256',
    subject: String(userId),
    expiresIn,
  });
}

export function verifyToken(token, options = {}) {
  const secret = options.secret || getJwtSecret();
  try {
    const payload = jwt.verify(token, secret, { algorithms: ['HS256'] });
    if (!payload || typeof payload !== 'object' || !payload.sub) {
      throw new AppError(401, 'INVALID_TOKEN', 'Phiên đăng nhập không hợp lệ.');
    }
    return payload;
  } catch (err) {
    if (err instanceof AppError) throw err;
    if (err?.name === 'TokenExpiredError') {
      throw new AppError(401, 'TOKEN_EXPIRED', 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
    }
    throw new AppError(401, 'INVALID_TOKEN', 'Phiên đăng nhập không hợp lệ.');
  }
}

export function setAuthCookie(res, token) {
  const cfg = getConfig().auth;
  res.cookie(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: cfg.cookieSecure,
    path: '/',
    maxAge: cfg.cookieMaxAgeMs,
  });
}

export function clearAuthCookie(res) {
  const cfg = getConfig().auth;
  res.clearCookie(AUTH_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: cfg.cookieSecure,
    path: '/',
  });
}

export function extractAuthToken(req) {
  const authHeader = req.get?.('authorization') || req.headers?.authorization || '';
  if (typeof authHeader === 'string' && authHeader.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) {
      return { token, via: 'bearer' };
    }
  }

  const cookieToken = req.cookies?.[AUTH_COOKIE_NAME];
  if (typeof cookieToken === 'string' && cookieToken.trim()) {
    return { token: cookieToken.trim(), via: 'cookie' };
  }

  return null;
}

export function serializeUser(row) {
  if (!row) return null;
  return {
    user_id: toId(row.user_id),
    email: row.email,
    full_name: row.full_name,
    phone: row.phone ?? null,
    role: row.role,
    is_active: Boolean(row.is_active),
    created_at: row.created_at,
  };
}

export function authenticate(db) {
  return async (req, _res, next) => {
    try {
      const extracted = extractAuthToken(req);
      if (!extracted) {
        throw new AppError(401, 'UNAUTHORIZED', 'Vui lòng đăng nhập để tiếp tục.');
      }

      const payload = verifyToken(extracted.token);
      const userId = String(payload.sub);

      if (!/^[1-9]\d{0,18}$/.test(userId)) {
        throw new AppError(401, 'INVALID_TOKEN', 'Phiên đăng nhập không hợp lệ.');
      }

      const result = await db.query(
        `SELECT user_id, email, full_name, phone, role, is_active, created_at
         FROM accounts.users
         WHERE user_id = $1`,
        [userId],
      );

      const userRow = result.rows?.[0];
      if (!userRow || !userRow.is_active) {
        throw new AppError(
          401,
          'ACCOUNT_INACTIVE',
          'Tài khoản không tồn tại hoặc đã bị vô hiệu hóa.',
        );
      }

      req.user = serializeUser(userRow);
      req.authVia = extracted.via;
      next();
    } catch (err) {
      next(err);
    }
  };
}

export function requireRole(...roles) {
  const allowed = new Set(roles);
  return (req, _res, next) => {
    if (!req.user) {
      return next(new AppError(401, 'UNAUTHORIZED', 'Vui lòng đăng nhập để tiếp tục.'));
    }
    if (!allowed.has(req.user.role)) {
      return next(new AppError(403, 'FORBIDDEN', 'Bạn không có quyền truy cập chức năng này.'));
    }
    return next();
  };
}
