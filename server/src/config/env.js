import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_ENV_PATH = path.resolve(__dirname, '../../../.env');
const SERVER_ENV_PATH = path.resolve(__dirname, '../../.env');

let envLoaded = false;

export function loadEnv() {
  if (envLoaded) return;
  const customEnvFile = process.env.ENV_FILE ? String(process.env.ENV_FILE).trim() : '';
  if (customEnvFile) {
    const resolved = path.isAbsolute(customEnvFile)
      ? customEnvFile
      : path.resolve(__dirname, '../../..', customEnvFile);
    dotenv.config({ path: resolved, override: true, quiet: true });
  } else {
    dotenv.config({ path: ROOT_ENV_PATH, quiet: true });
    dotenv.config({ path: SERVER_ENV_PATH, quiet: true });
  }
  envLoaded = true;
}

loadEnv();

const PLACEHOLDER_RE = /^CHANGE_ME/i;

function cleanString(value, fallback = '') {
  if (value === undefined || value === null) return fallback;
  return String(value).trim();
}

function parsePositiveInt(value, fallback) {
  const num = Number.parseInt(String(value ?? ''), 10);
  return Number.isInteger(num) && num > 0 ? num : fallback;
}

function parseOrigins(raw) {
  const items = cleanString(raw)
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  const vercelUrl = cleanString(process.env.VERCEL_URL);
  if (vercelUrl) {
    const normalized = vercelUrl.startsWith('http') ? vercelUrl : `https://${vercelUrl}`;
    if (!items.includes(normalized)) items.push(normalized);
  }
  const vercelProdUrl = cleanString(process.env.VERCEL_PROJECT_PRODUCTION_URL);
  if (vercelProdUrl) {
    const normalized = vercelProdUrl.startsWith('http') ? vercelProdUrl : `https://${vercelProdUrl}`;
    if (!items.includes(normalized)) items.push(normalized);
  }
  return items;
}

export function isConfiguredValue(value) {
  const s = cleanString(value);
  return Boolean(s) && !PLACEHOLDER_RE.test(s);
}

export function getConfig() {
  const nodeEnv = cleanString(process.env.NODE_ENV, 'development');
  const isProd = nodeEnv === 'production';
  const cookieSecureRaw = cleanString(process.env.COOKIE_SECURE).toLowerCase();
  const cookieSecure =
    cookieSecureRaw === 'true' ? true : cookieSecureRaw === 'false' ? false : isProd;

  return {
    nodeEnv,
    isProd,
    isTest: nodeEnv === 'test' || Boolean(process.env.VITEST),
    port: parsePositiveInt(process.env.PORT, 4000),
    appOrigins: parseOrigins(process.env.APP_ORIGIN || 'http://localhost:5173'),
    db: {
      connectionString: cleanString(process.env.DATABASE_URL),
      sessionConnectionString: cleanString(process.env.DATABASE_SESSION_URL),
      sslMode: cleanString(process.env.DB_SSL_MODE, 'verify-full').toLowerCase(),
      sslCaPath: cleanString(process.env.DB_SSL_CA_PATH),
      sslCaCert: cleanString(process.env.DB_SSL_CA_CERT),
      poolMax: Math.min(parsePositiveInt(process.env.DB_POOL_MAX, 5), 20),
    },
    auth: {
      jwtSecret: cleanString(process.env.JWT_SECRET),
      jwtExpiresIn: cleanString(process.env.JWT_EXPIRES_IN, '24h'),
      cookieName: 'lucid_lite_token',
      cookieSecure,
      cookieMaxAgeMs: 24 * 60 * 60 * 1000,
    },
    r2: {
      accountId: cleanString(process.env.R2_ACCOUNT_ID),
      accessKeyId: cleanString(process.env.R2_ACCESS_KEY_ID),
      secretAccessKey: cleanString(process.env.R2_SECRET_ACCESS_KEY),
      bucket: cleanString(process.env.R2_BUCKET, 'lucid-lite-images'),
      publicBaseUrl: cleanString(process.env.R2_PUBLIC_BASE_URL).replace(/\/+$/, ''),
      keyPrefix: cleanString(process.env.R2_KEY_PREFIX, 'lucid-lite').replace(/^\/+|\/+$/g, ''),
    },
    storage: {
      driver: cleanString(process.env.STORAGE_DRIVER, 'r2').toLowerCase() === 'local' ? 'local' : 'r2',
      localDir: (() => {
        const raw = cleanString(process.env.LOCAL_STORAGE_DIR);
        if (!raw) return path.resolve(__dirname, '../../local-uploads/media');
        return path.isAbsolute(raw) ? raw : path.resolve(__dirname, '../../..', raw);
      })(),
    },
  };
}

export function validateRuntimeEnv({ requireDb = true, requireAuth = true, requireR2 = false } = {}) {
  const cfg = getConfig();
  const missing = [];

  if (requireDb && !isConfiguredValue(cfg.db.connectionString)) {
    missing.push('DATABASE_URL');
  }

  if (requireAuth) {
    if (!isConfiguredValue(cfg.auth.jwtSecret) || cfg.auth.jwtSecret.length < 32) {
      missing.push('JWT_SECRET (minimum 32 characters, non-placeholder)');
    }
  }

  if (requireR2) {
    if (!isConfiguredValue(cfg.r2.accountId)) missing.push('R2_ACCOUNT_ID');
    if (!isConfiguredValue(cfg.r2.accessKeyId)) missing.push('R2_ACCESS_KEY_ID');
    if (!isConfiguredValue(cfg.r2.secretAccessKey)) missing.push('R2_SECRET_ACCESS_KEY');
    if (!isConfiguredValue(cfg.r2.bucket)) missing.push('R2_BUCKET');
  }

  if (missing.length > 0) {
    throw new Error(`Invalid or missing runtime configuration: ${missing.join(', ')}`);
  }

  return cfg;
}
