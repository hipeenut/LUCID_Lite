import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { getConfig, isConfiguredValue } from '../config/env.js';
import { logger } from '../utils/logger.js';

const { Pool } = pg;

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);

let singletonPool = null;

function extractHostname(connectionString) {
  try {
    const parsed = new URL(connectionString);
    return parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  } catch {
    return '';
  }
}

export function buildSslConfig(dbConfig = getConfig().db, connectionString = dbConfig.connectionString) {
  const mode = (dbConfig.sslMode || 'verify-full').toLowerCase();
  const host = extractHostname(connectionString);

  if (mode === 'disable') {
    if (!LOCAL_HOSTS.has(host)) {
      throw new Error(
        'Refusing to disable PostgreSQL TLS verification for non-localhost connection.',
      );
    }
    return false;
  }

  const ssl = { rejectUnauthorized: true };

  if (dbConfig.sslCaCert) {
    ssl.ca = dbConfig.sslCaCert.replace(/\\n/g, '\n');
  } else if (dbConfig.sslCaPath) {
    ssl.ca = fs.readFileSync(path.resolve(dbConfig.sslCaPath), 'utf8');
  }

  return ssl;
}

export function createPool({ connectionString, dbConfig } = {}) {
  const cfg = dbConfig || getConfig().db;
  const connStr = connectionString || cfg.connectionString;

  if (!isConfiguredValue(connStr)) {
    throw new Error('DATABASE_URL is not configured.');
  }

  const ssl = buildSslConfig(cfg, connStr);

  const pool = new Pool({
    connectionString: connStr,
    ssl,
    max: cfg.poolMax || 5,
    idleTimeoutMillis: 10000,
    connectionTimeoutMillis: 10000,
    allowExitOnIdle: true,
  });

  pool.on('error', (err) => {
    logger.error('Unexpected idle PostgreSQL client error', { code: err?.code, message: err?.message });
  });

  return pool;
}

export function getPool() {
  if (!singletonPool) {
    singletonPool = createPool();
  }
  return singletonPool;
}

export async function query(text, params = [], customPool = null) {
  if (typeof text !== 'string') {
    throw new TypeError('Parameterized SQL query text must be a string (no named prepared statements).');
  }
  const executor = customPool || getPool();
  return executor.query(text, params);
}

export async function withTransaction(fn, customPool = null) {
  const target = customPool || getPool();

  if (typeof target.withTransaction === 'function') {
    return target.withTransaction(fn);
  }

  if (typeof target.connect !== 'function') {
    return fn(target);
  }

  const client = await target.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackErr) {
      logger.error('PostgreSQL transaction rollback failed', {
        code: rollbackErr?.code,
        message: rollbackErr?.message,
      });
    }
    throw err;
  } finally {
    client.release();
  }
}

export async function closePool() {
  if (singletonPool) {
    const closing = singletonPool;
    singletonPool = null;
    await closing.end();
  }
}

export function createDbAdapter(customDb = null) {
  if (!customDb) {
    return {
      query: (text, params = []) => query(text, params),
      withTransaction: (fn) => withTransaction(fn),
    };
  }

  return {
    query: (text, params = []) => {
      if (typeof text !== 'string') {
        throw new TypeError('SQL query text must be a string.');
      }
      return customDb.query(text, params);
    },
    withTransaction: (fn) => withTransaction(fn, customDb),
  };
}
