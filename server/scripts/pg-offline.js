import bcrypt from 'bcryptjs';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import pg from 'pg';
import { DRIVE_PRODUCT_IMAGE_MAP, findLocalDriveFile } from './download-drive-images.js';

const { Client } = pg;

const PG17_BIN = path.join(process.env.LOCALAPPDATA || '', 'LUCID', 'pg17-tools', 'pgsql', 'bin');
const PG_INITDB = path.join(PG17_BIN, 'initdb.exe');
const PG_CTL = path.join(PG17_BIN, 'pg_ctl.exe');
const PG_PSQL = path.join(PG17_BIN, 'psql.exe');

const DATA_DIR = path.join(process.env.LOCALAPPDATA || '', 'LUCID_Lite', 'pgdata');
const LOG_FILE = path.join(process.env.LOCALAPPDATA || '', 'LUCID_Lite', 'postgres-5433.log');
const PG_HOST = '127.0.0.1';
const PG_PORT = 5433;
const DB_NAME = 'lucid_lite_offline';
const ENV_OFFLINE_PATH = path.resolve('.env.offline');
const ENV_ONLINE_PATH = path.resolve('.env');
const LOCAL_MEDIA_DIR = path.resolve('server/local-uploads/media');

function assertBinaries() {
  for (const bin of [PG_INITDB, PG_CTL, PG_PSQL]) {
    if (!fs.existsSync(bin)) {
      throw new Error(`Missing PostgreSQL 17.12 binary: ${bin}`);
    }
  }
}

function runCmd(bin, args, env = process.env, allowFail = false) {
  const res = spawnSync(bin, args, { env, encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 });
  if (!allowFail && res.status !== 0) {
    throw new Error(
      `Command failed (${path.basename(bin)} ${args.join(' ')}): ${res.stderr || res.stdout}`,
    );
  }
  return res;
}

function isRunning() {
  if (!fs.existsSync(path.join(DATA_DIR, 'PG_VERSION'))) return false;
  const res = runCmd(PG_CTL, ['-D', DATA_DIR, 'status'], process.env, true);
  return res.status === 0;
}

function startCluster() {
  assertBinaries();
  if (!fs.existsSync(path.join(DATA_DIR, 'PG_VERSION'))) {
    throw new Error(`Offline cluster not initialized at ${DATA_DIR}. Run: npm run pg:offline:init`);
  }
  if (isRunning()) {
    console.log(`[OK] PostgreSQL 17.12 offline server already running on ${PG_HOST}:${PG_PORT}.`);
    return;
  }
  fs.mkdirSync(path.dirname(LOG_FILE), { recursive: true });
  // On Windows, pg_ctl start spawns postgres.exe which inherits pipe handles if stdio='pipe',
  // causing spawnSync to wait forever. Use stdio='ignore' (server logs go to LOG_FILE via -l).
  const res = spawnSync(
    PG_CTL,
    ['-D', DATA_DIR, '-l', LOG_FILE, '-w', '-t', '30', '-o', `-h ${PG_HOST} -p ${PG_PORT}`, 'start'],
    { env: process.env, stdio: 'ignore', windowsHide: true },
  );
  if (res.status !== 0 && !isRunning()) {
    const tail = fs.existsSync(LOG_FILE) ? fs.readFileSync(LOG_FILE, 'utf8').slice(-1500) : '';
    throw new Error(`pg_ctl start failed (exit=${res.status}). Log:\n${tail}`);
  }
  console.log(`[OK] Started PostgreSQL 17.12 offline server on ${PG_HOST}:${PG_PORT}.`);
}

function stopCluster() {
  assertBinaries();
  if (!isRunning()) {
    console.log('[OK] PostgreSQL 17.12 offline server is already stopped.');
    return;
  }
  runCmd(PG_CTL, ['-D', DATA_DIR, '-m', 'fast', 'stop']);
  console.log('[OK] Stopped PostgreSQL 17.12 offline server.');
}

function readExistingEnvMap(filePath) {
  if (!fs.existsSync(filePath)) return {};
  return dotenv.parse(fs.readFileSync(filePath, 'utf8'));
}

function ensureOfflineEnv() {
  const existing = readExistingEnvMap(ENV_OFFLINE_PATH);
  const online = readExistingEnvMap(ENV_ONLINE_PATH);

  let backendPass = existing.OFFLINE_BACKEND_PASSWORD;
  if (!backendPass || backendPass.length < 16) {
    backendPass = `LLOff_${crypto.randomBytes(12).toString('hex')}`;
  }
  let jwtSecret = existing.JWT_SECRET;
  if (!jwtSecret || jwtSecret.length < 32) {
    jwtSecret = crypto.randomBytes(32).toString('hex');
  }

  const demoAdminPass =
    existing.DEMO_ADMIN_PASSWORD || online.DEMO_ADMIN_PASSWORD || `OfflineAdmin_${crypto.randomBytes(6).toString('hex')}`;
  const demoStaffPass =
    existing.DEMO_STAFF_PASSWORD || online.DEMO_STAFF_PASSWORD || `OfflineStaff_${crypto.randomBytes(6).toString('hex')}`;
  const demoCustPass =
    existing.DEMO_CUSTOMER_PASSWORD || online.DEMO_CUSTOMER_PASSWORD || `OfflineCust_${crypto.randomBytes(6).toString('hex')}`;

  const dbUrl = `postgresql://lucid_lite_backend:${backendPass}@${PG_HOST}:${PG_PORT}/${DB_NAME}`;
  const content = [
    '# =====================================================================',
    '# LUCID_Lite — Local 100% Offline Environment (GITIGNORED, DO NOT COMMIT)',
    `# PostgreSQL 17.12 isolated server on ${PG_HOST}:${PG_PORT}/${DB_NAME}`,
    '# =====================================================================',
    'NODE_ENV=development',
    'PORT=4000',
    'APP_ORIGIN=http://localhost:5173',
    '',
    `DATABASE_URL=${dbUrl}`,
    `DATABASE_SESSION_URL=${dbUrl}`,
    'DB_SSL_MODE=disable',
    'DB_POOL_MAX=5',
    `OFFLINE_BACKEND_PASSWORD=${backendPass}`,
    '',
    `JWT_SECRET=${jwtSecret}`,
    'JWT_EXPIRES_IN=24h',
    'COOKIE_SECURE=false',
    '',
    'STORAGE_DRIVER=local',
    'LOCAL_STORAGE_DIR=server/local-uploads/media',
    'R2_KEY_PREFIX=lucid-lite',
    '',
    '# Demo account passwords for offline local login (synced with .env if present)',
    `DEMO_ADMIN_PASSWORD=${demoAdminPass}`,
    `DEMO_STAFF_PASSWORD=${demoStaffPass}`,
    `DEMO_CUSTOMER_PASSWORD=${demoCustPass}`,
    '',
  ].join('\n');

  fs.writeFileSync(ENV_OFFLINE_PATH, content, 'utf8');
  return { backendPass, dbUrl, demoAdminPass, demoStaffPass, demoCustPass };
}

function runPsqlFile(sqlFile, dbName = DB_NAME, user = 'postgres') {
  const fullPath = path.resolve(sqlFile);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`SQL file not found: ${fullPath}`);
  }
  const env = {
    ...process.env,
    PGHOST: PG_HOST,
    PGPORT: String(PG_PORT),
    PGUSER: user,
    PGDATABASE: dbName,
    PGSSLMODE: 'disable',
    PGCLIENTENCODING: 'UTF8',
  };
  runCmd(PG_PSQL, ['-X', '-v', 'ON_ERROR_STOP=1', '-f', fullPath], env);
}

function runPsqlCommand(sql, dbName = DB_NAME, user = 'postgres') {
  const env = {
    ...process.env,
    PGHOST: PG_HOST,
    PGPORT: String(PG_PORT),
    PGUSER: user,
    PGDATABASE: dbName,
    PGSSLMODE: 'disable',
    PGCLIENTENCODING: 'UTF8',
  };
  return runCmd(PG_PSQL, ['-X', '-v', 'ON_ERROR_STOP=1', '-c', sql], env);
}

async function seedLocalImagesAndDemos({ backendPass, demoAdminPass, demoStaffPass, demoCustPass }) {
  const client = new Client({
    host: PG_HOST,
    port: PG_PORT,
    database: DB_NAME,
    user: 'lucid_lite_backend',
    password: backendPass,
    ssl: false,
  });
  await client.connect();
  try {
    // 1. Copy 24 owned Google Drive images into server/local-uploads/media/lucid-lite/products/{id}/
    const productsRes = await client.query(
      `SELECT p.product_id, p.name, p.slug, c.name AS category_name
       FROM catalog.products p
       JOIN catalog.categories c ON c.category_id = p.category_id
       WHERE p.slug = ANY($1::text[])
       ORDER BY p.product_id ASC`,
      [DRIVE_PRODUCT_IMAGE_MAP.map((m) => m.slug)],
    );

    let copied = 0;
    for (const product of productsRes.rows) {
      const srcPath = findLocalDriveFile(product.slug);
      if (!srcPath) {
        throw new Error(`Missing downloaded Drive file for ${product.slug}. Run download-drive-images.js first.`);
      }
      const ext = path.extname(srcPath).slice(1).toLowerCase();
      const objectKey = `lucid-lite/products/${product.product_id}/drive-${product.slug}.${ext}`;
      const destPath = path.resolve(LOCAL_MEDIA_DIR, objectKey);
      fs.mkdirSync(path.dirname(destPath), { recursive: true });
      fs.copyFileSync(srcPath, destPath);

      await client.query(
        `INSERT INTO catalog.product_images (product_id, object_key, alt_text, sort_order)
         VALUES ($1, $2, $3, 0)
         ON CONFLICT (product_id, object_key) DO NOTHING`,
        [product.product_id, objectKey, `${product.name} — ${product.category_name} LUCID Lite`],
      );
      copied += 1;
    }
    console.log(`[OK] Mapped ${copied} local Google Drive product images into ${DB_NAME}.`);

    // 2. Bootstrap 3 controlled demo accounts (ADMIN / STAFF / CUSTOMER + demo address)
    const demos = [
      { email: 'demo.admin@lucid-lite.local', pw: demoAdminPass, name: 'Quản trị viên Demo LUCID', phone: '0901000001', role: 'ADMIN' },
      { email: 'demo.staff@lucid-lite.local', pw: demoStaffPass, name: 'Nhân viên Demo LUCID', phone: '0901000002', role: 'STAFF' },
      { email: 'demo.customer@lucid-lite.local', pw: demoCustPass, name: 'Khách hàng Demo LUCID', phone: '0901000003', role: 'CUSTOMER' },
    ];
    let demoCustId = null;
    for (const d of demos) {
      const hash = await bcrypt.hash(d.pw, 10);
      const r = await client.query(
        `INSERT INTO accounts.users (email, password_hash, full_name, phone, role, is_active)
         VALUES ($1, $2, $3, $4, $5, TRUE)
         ON CONFLICT (email) DO UPDATE SET
           password_hash = EXCLUDED.password_hash,
           full_name = EXCLUDED.full_name,
           phone = EXCLUDED.phone,
           role = EXCLUDED.role,
           is_active = TRUE
         RETURNING user_id`,
        [d.email, hash, d.name, d.phone, d.role],
      );
      if (d.role === 'CUSTOMER') demoCustId = r.rows[0].user_id;
    }
    if (demoCustId) {
      const addrCheck = await client.query('SELECT 1 FROM accounts.addresses WHERE user_id = $1 LIMIT 1', [demoCustId]);
      if (addrCheck.rows.length === 0) {
        await client.query(
          `INSERT INTO accounts.addresses (user_id, recipient_name, recipient_phone, address_text)
           VALUES ($1, 'Khách hàng Demo LUCID', '0901000003', '128 Nguyễn Huệ, Quận 1, TP. Hồ Chí Minh')`,
          [demoCustId],
        );
      }
    }
    console.log('[OK] Bootstrapped 3 demo accounts (demo.admin / demo.staff / demo.customer) in offline DB.');
  } finally {
    await client.end();
  }
}

async function rebuildDatabase({ expand2000 = true } = {}) {
  const envData = ensureOfflineEnv();

  // Drop and recreate ONLY lucid_lite_offline on 127.0.0.1:5433
  runPsqlCommand(
    `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${DB_NAME}' AND pid <> pg_backend_pid();`,
    'postgres',
  );
  runPsqlCommand(`DROP DATABASE IF EXISTS ${DB_NAME};`, 'postgres');
  runPsqlCommand(`DROP ROLE IF EXISTS lucid_lite_backend;`, 'postgres');
  runPsqlCommand(`CREATE DATABASE ${DB_NAME} ENCODING 'UTF8';`, 'postgres');

  console.log(`[INFO] Applying schema & routines to ${DB_NAME} (127.0.0.1:${PG_PORT})...`);
  const orderedFiles = [
    'database/offline/01_local_bootstrap.sql',
    'database/reference/LUCID_Lite_02_tables.sql',
    'database/reference/LUCID_Lite_03_views.sql',
    'database/reference/LUCID_Lite_04_functions.sql',
    'database/reference/LUCID_Lite_05_procedures.sql',
    'database/reference/LUCID_Lite_06_triggers.sql',
    'database/offline/07_seed_offline.sql',
    'database/reference/LUCID_Lite_08_indexes.sql',
    'database/reference/LUCID_Lite_09_permissions.sql',
    'database/reference/LUCID_Lite_10_fix_review_timestamp.sql',
  ];
  for (const file of orderedFiles) {
    runPsqlFile(file);
    console.log(`  [OK] Applied ${file}`);
  }

  // Enable LOGIN + set local password on lucid_lite_backend (never printed)
  const escapedPw = envData.backendPass.replace(/'/g, "''");
  runPsqlCommand(`ALTER ROLE lucid_lite_backend LOGIN PASSWORD '${escapedPw}';`, DB_NAME);
  console.log('[OK] Configured least-privilege role lucid_lite_backend LOGIN on offline DB.');

  // Seed 24 Drive images & 3 demo accounts BEFORE expanding to 2,000 products so expansion maps all 2,000 images!
  await seedLocalImagesAndDemos(envData);

  if (expand2000) {
    console.log('[INFO] Expanding offline catalog to 2,000 products (cycling 24 Drive images by category)...');
    runPsqlFile('database/offline/seed_expand_to_2000_products.sql');
    console.log('[OK] Expanded offline catalog to 2,000 products.');
  }

  // Run 37-check acceptance audit as lucid_lite_backend
  const auditEnv = {
    ...process.env,
    PGHOST: PG_HOST,
    PGPORT: String(PG_PORT),
    PGUSER: 'lucid_lite_backend',
    PGPASSWORD: envData.backendPass,
    PGDATABASE: DB_NAME,
    PGSSLMODE: 'disable',
    PGCLIENTENCODING: 'UTF8',
  };
  const auditRes = runCmd(
    PG_PSQL,
    ['-X', '-v', 'ON_ERROR_STOP=1', '-f', path.resolve('database/demo/08_integrity_audit.sql')],
    auditEnv,
  );
  const failLines = (auditRes.stdout || '').split(/\r?\n/).filter((l) => /\|\s*FAIL\s*$/.test(l));
  const passLines = (auditRes.stdout || '').split(/\r?\n/).filter((l) => /\|\s*PASS\s*$/.test(l));
  console.log(`[AUDIT] Offline 08_integrity_audit.sql: ${passLines.length} PASS, ${failLines.length} FAIL`);
  if (failLines.length > 0 || passLines.length !== 37) {
    throw new Error(`Offline audit did not reach 37/37 PASS:\n${auditRes.stdout}`);
  }
  console.log('[PASS] Offline PostgreSQL 17.12 environment is 100% READY on 127.0.0.1:5433/lucid_lite_offline.');
}

async function main() {
  const cmd = (process.argv[2] || 'status').toLowerCase();
  assertBinaries();

  if (cmd === 'status') {
    const running = isRunning();
    console.log(`PG17 Offline (${PG_HOST}:${PG_PORT}, data=${DATA_DIR}): ${running ? 'RUNNING' : 'STOPPED'}`);
    return;
  }

  if (cmd === 'start') {
    startCluster();
    return;
  }

  if (cmd === 'stop') {
    stopCluster();
    return;
  }

  if (cmd === 'init') {
    if (!fs.existsSync(path.join(DATA_DIR, 'PG_VERSION'))) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      console.log(`[INFO] Initializing isolated PostgreSQL 17.12 cluster at ${DATA_DIR}...`);
      runCmd(PG_INITDB, [
        '-D',
        DATA_DIR,
        '-U',
        'postgres',
        '-A',
        'trust',
        '--encoding=UTF8',
        '--locale=C',
      ]);
      // Pin port 5433 & loopback-only in postgresql.conf
      const confPath = path.join(DATA_DIR, 'postgresql.conf');
      fs.appendFileSync(
        confPath,
        `\n# LUCID_Lite isolated offline settings\nlisten_addresses = '${PG_HOST}'\nport = ${PG_PORT}\n`,
        'utf8',
      );
      // Require scram-sha-256 for lucid_lite_backend while allowing local postgres admin setup
      const hbaPath = path.join(DATA_DIR, 'pg_hba.conf');
      const hbaContent = [
        '# LUCID_Lite isolated local loopback pg_hba.conf',
        'host    all    postgres            127.0.0.1/32    trust',
        'host    all    postgres            ::1/128         trust',
        'host    all    lucid_lite_backend  127.0.0.1/32    scram-sha-256',
        'host    all    lucid_lite_backend  ::1/128         scram-sha-256',
        '',
      ].join('\n');
      fs.writeFileSync(hbaPath, hbaContent, 'utf8');
    }
    startCluster();
    await rebuildDatabase({ expand2000: !process.argv.includes('--no-2000') });
    return;
  }

  if (cmd === 'reset') {
    startCluster();
    await rebuildDatabase({ expand2000: !process.argv.includes('--no-2000') });
    return;
  }

  throw new Error(`Unknown command "${cmd}". Use: init | start | stop | status | reset`);
}

main().catch((err) => {
  console.error(`[FAIL] pg-offline error: ${err?.message || err}`);
  process.exit(1);
});
