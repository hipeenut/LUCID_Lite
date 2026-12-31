import 'dotenv/config';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const PG17_PSQL = path.join(
  process.env.LOCALAPPDATA || '',
  'LUCID',
  'pg17-tools',
  'pgsql',
  'bin',
  'psql.exe',
);

const DEMO_SCRIPTS = [
  { id: '01', file: '01_schema_constraints.sql', mode: 'READ-ONLY', output: '01_schema_constraints_output.txt' },
  { id: '02', file: '02_select_join_aggregation.sql', mode: 'READ-ONLY', output: '02_select_join_aggregation_output.txt' },
  { id: '03', file: '03_views_functions.sql', mode: 'READ-ONLY', output: '03_views_functions_output.txt' },
  { id: '04', file: '04_transactions_procedures.sql', mode: 'TRANSACTION ROLLBACK', output: '04_transactions_procedures_output.txt' },
  { id: '05', file: '05_triggers_constraints.sql', mode: 'TRANSACTION ROLLBACK', output: '05_triggers_constraints_output.txt' },
  { id: '06', file: '06_indexes_explain.sql', mode: 'READ-ONLY (EXPLAIN ANALYZE)', output: '06_indexes_explain_output.txt' },
  { id: '07', file: '07_permissions_rls.sql', mode: 'READ-ONLY + ROLLBACK', output: '07_permissions_rls_output.txt' },
  { id: '08', file: '08_integrity_audit.sql', mode: 'READ-ONLY (REPEATABLE READ)', output: '08_integrity_audit_output.txt' },
];

const CSV_EXPORTS = [
  {
    name: 'vw_product_summary.csv',
    sql: 'SELECT product_id, product_name, slug, gender, is_active, category_name, brand_name, active_variant_count, min_price, max_price, active_stock_quantity, (primary_image_key IS NOT NULL) AS has_image FROM reporting.vw_product_summary ORDER BY product_id',
  },
  {
    name: 'vw_daily_revenue.csv',
    sql: 'SELECT * FROM reporting.vw_daily_revenue ORDER BY revenue_date DESC',
  },
  {
    name: 'vw_best_selling_products.csv',
    sql: 'SELECT * FROM reporting.vw_best_selling_products ORDER BY sold_quantity DESC, product_id ASC',
  },
  {
    name: 'vw_low_stock.csv',
    sql: 'SELECT * FROM reporting.vw_low_stock ORDER BY stock_quantity ASC, variant_id ASC',
  },
];

function redactSecrets(text, secretValues) {
  let clean = text;
  for (const s of secretValues) {
    if (s && s.length >= 6) {
      clean = clean.split(s).join('[REDACTED]');
    }
  }
  return clean;
}

function main() {
  if (!fs.existsSync(PG17_PSQL)) {
    throw new Error(`PostgreSQL 17 psql binary not found at ${PG17_PSQL}`);
  }

  const rawUrl = process.env.DATABASE_SESSION_URL || process.env.DATABASE_URL;
  if (!rawUrl) {
    throw new Error('DATABASE_SESSION_URL or DATABASE_URL must be configured in .env');
  }

  const parsed = new URL(rawUrl);
  const password = decodeURIComponent(parsed.password);
  const caPath = process.env.DB_SSL_CA_PATH ? path.resolve(process.env.DB_SSL_CA_PATH) : '';
  const sslMode = process.env.DB_SSL_MODE || 'verify-full';

  const psqlEnv = {
    ...process.env,
    PGHOST: parsed.hostname,
    PGPORT: parsed.port || '5432',
    PGDATABASE: parsed.pathname.replace(/^\//, '') || 'postgres',
    PGUSER: decodeURIComponent(parsed.username),
    PGPASSWORD: password,
    PGSSLMODE: sslMode,
    ...(caPath ? { PGSSLROOTCERT: caPath } : {}),
    PGCLIENTENCODING: 'UTF8',
  };

  const versionRes = spawnSync(PG17_PSQL, ['--version'], { encoding: 'utf8' });
  const psqlVersion = (versionRes.stdout || '').trim();
  console.log(`Using ${psqlVersion}`);

  const evidenceDir = path.resolve('database/evidence');
  fs.mkdirSync(evidenceDir, { recursive: true });

  const secretsToRedact = [password, rawUrl, process.env.DATABASE_URL, process.env.JWT_SECRET];
  const summary = [];

  for (const item of DEMO_SCRIPTS) {
    const sqlPath = path.resolve('database/demo', item.file);
    const sha256 = crypto
      .createHash('sha256')
      .update(fs.readFileSync(sqlPath))
      .digest('hex')
      .slice(0, 16);

    const startedAt = new Date().toISOString();
    const t0 = Date.now();
    const res = spawnSync(
      PG17_PSQL,
      ['-X', '-v', 'ON_ERROR_STOP=1', '-f', sqlPath],
      { env: psqlEnv, encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 },
    );
    const durationMs = Date.now() - t0;

    const header = [
      `# LUCID_Lite SQL Execution Evidence`,
      `# Timestamp (UTC) : ${startedAt}`,
      `# Client Tool     : ${psqlVersion}`,
      `# Target Host     : ${parsed.hostname}:${parsed.port || '5432'}/${psqlEnv.PGDATABASE} (project ref hgcpnppywvycxjzfxnqr)`,
      `# Role / SSL      : ${psqlEnv.PGUSER} | sslmode=${sslMode}`,
      `# Script          : database/demo/${item.file} (sha256:${sha256})`,
      `# Execution Mode  : ${item.mode}`,
      `# Exit Code       : ${res.status}`,
      `# Duration        : ${durationMs} ms`,
      `========================================================================`,
      '',
    ].join('\n');

    const rawBody = `${res.stdout || ''}${res.stderr ? `\n--- STDERR / NOTICES ---\n${res.stderr}` : ''}`;
    const sanitized = redactSecrets(`${header}${rawBody}`, secretsToRedact);
    fs.writeFileSync(path.join(evidenceDir, item.output), sanitized, 'utf8');

    const status = res.status === 0 ? 'PASS' : 'FAIL';
    summary.push({
      id: item.id,
      file: item.file,
      sha256,
      mode: item.mode,
      timestamp: startedAt,
      exitCode: res.status,
      durationMs,
      status,
      output: item.output,
    });
    console.log(`[${status}] ${item.file} -> database/evidence/${item.output} (${durationMs}ms, exit=${res.status})`);
  }

  for (const exp of CSV_EXPORTS) {
    const t0 = Date.now();
    const res = spawnSync(
      PG17_PSQL,
      ['-X', '-v', 'ON_ERROR_STOP=1', '--csv', '-c', exp.sql],
      { env: psqlEnv, encoding: 'utf8', maxBuffer: 5 * 1024 * 1024 },
    );
    const durationMs = Date.now() - t0;
    const outPath = path.join(evidenceDir, exp.name);
    fs.writeFileSync(outPath, redactSecrets(res.stdout || '', secretsToRedact), 'utf8');
    const rows = Math.max(0, (res.stdout || '').trim().split(/\r?\n/).length - 1);
    console.log(`[${res.status === 0 ? 'PASS' : 'FAIL'}] CSV ${exp.name} (${rows} rows, ${durationMs}ms)`);
  }

  fs.writeFileSync(
    path.join(evidenceDir, 'run_summary.json'),
    JSON.stringify({ executedAt: new Date().toISOString(), psqlVersion, summary }, null, 2),
    'utf8',
  );

  const failed = summary.filter((s) => s.status !== 'PASS');
  if (failed.length > 0) {
    console.error(`[FAIL] ${failed.length} SQL script(s) failed.`);
    process.exit(1);
  }
  console.log('[PASS] All 8 SQL demo scripts + 4 CSV exports executed and captured cleanly.');
}

main();
