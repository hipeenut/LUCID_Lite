const SENSITIVE_KEY_PATTERN =
  /(password|password_hash|authorization|cookie|token|secret|database_url|database_session_url|test_database_url|r2_secret_access_key|r2_access_key_id|access_key|private_key|api_key)/i;

const SECRET_VALUE_PATTERNS = [
  /postgres(?:ql)?:\/\/[^@\s]+@[^\s]+/gi,
  /Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi,
  /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g,
  /\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}/g,
];

function redactString(value) {
  let out = value;
  for (const re of SECRET_VALUE_PATTERNS) {
    out = out.replace(re, '[REDACTED]');
  }
  return out;
}

export function redactSensitive(value, seen = new WeakSet()) {
  if (value === null || value === undefined) return value;

  if (typeof value === 'string') {
    return redactString(value);
  }

  if (typeof value === 'bigint') {
    return value.toString();
  }

  if (typeof value !== 'object') {
    return value;
  }

  if (value instanceof Date) {
    return value.toISOString();
  }

  if (value instanceof Error) {
    return {
      name: value.name,
      message: redactString(value.message || ''),
      code: value.code,
    };
  }

  if (seen.has(value)) {
    return '[CIRCULAR]';
  }
  seen.add(value);

  if (Array.isArray(value)) {
    return value.map((item) => redactSensitive(item, seen));
  }

  const clean = {};
  for (const [key, val] of Object.entries(value)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      clean[key] = '[REDACTED]';
    } else {
      clean[key] = redactSensitive(val, seen);
    }
  }
  return clean;
}

function writeLog(level, message, meta = undefined) {
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    service: 'lucid-lite',
    message: redactString(String(message)),
  };
  if (meta !== undefined) {
    entry.meta = redactSensitive(meta);
  }
  const line = JSON.stringify(entry);
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }
  return entry;
}

export const logger = {
  info: (message, meta) => writeLog('info', message, meta),
  warn: (message, meta) => writeLog('warn', message, meta),
  error: (message, meta) => writeLog('error', message, meta),
};
