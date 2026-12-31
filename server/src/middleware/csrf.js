import { getConfig } from '../config/env.js';
import { AppError } from '../utils/errors.js';
import { AUTH_COOKIE_NAME } from './auth.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function normalizeOrigin(urlStr) {
  try {
    return new URL(urlStr).origin.toLowerCase();
  } catch {
    return null;
  }
}

function getAllowedOrigins(req, extraOrigins = []) {
  const allowed = new Set();

  for (const origin of [...getConfig().appOrigins, ...extraOrigins]) {
    const normalized = normalizeOrigin(origin);
    if (normalized) allowed.add(normalized);
  }

  const host = req.get?.('host') || req.headers?.host;
  if (host) {
    const proto =
      (req.get?.('x-forwarded-proto') || req.protocol || 'http').split(',')[0].trim().toLowerCase();
    allowed.add(`${proto}://${host}`.toLowerCase());
    allowed.add(`http://${host}`.toLowerCase());
    allowed.add(`https://${host}`.toLowerCase());
  }

  return allowed;
}

export function csrfProtection({ allowedOrigins = [] } = {}) {
  return (req, _res, next) => {
    if (SAFE_METHODS.has(String(req.method || 'GET').toUpperCase())) {
      return next();
    }

    const authHeader = req.get?.('authorization') || req.headers?.authorization || '';
    if (typeof authHeader === 'string' && authHeader.toLowerCase().startsWith('bearer ')) {
      return next();
    }

    const hasAuthCookie = Boolean(req.cookies?.[AUTH_COOKIE_NAME]);
    if (!hasAuthCookie) {
      return next();
    }

    const xrw = req.get?.('x-requested-with') || req.headers?.['x-requested-with'];
    if (xrw !== 'XMLHttpRequest') {
      return next(
        new AppError(
          403,
          'CSRF_REQUIRED',
          'Thiếu tiêu đề bảo mật X-Requested-With cho yêu cầu xác thực bằng cookie.',
        ),
      );
    }

    const originHeader = req.get?.('origin') || req.headers?.origin;
    const refererHeader = req.get?.('referer') || req.headers?.referer;
    const sourceOrigin = originHeader
      ? normalizeOrigin(originHeader)
      : refererHeader
        ? normalizeOrigin(refererHeader)
        : null;

    if (originHeader && !sourceOrigin) {
      return next(new AppError(403, 'CSRF_INVALID_ORIGIN', 'Nguồn yêu cầu (Origin) không hợp lệ.'));
    }

    if (sourceOrigin) {
      const allowed = getAllowedOrigins(req, allowedOrigins);
      if (!allowed.has(sourceOrigin)) {
        return next(
          new AppError(403, 'CSRF_ORIGIN_MISMATCH', 'Nguồn yêu cầu (Origin) không được phép.'),
        );
      }
    }

    return next();
  };
}
