import { getConfig, isConfiguredValue } from '../src/config/env.js';
import { createPool } from '../src/db/pool.js';

async function main() {
  const cfg = getConfig();
  console.log('=== LUCID_Lite Database Connectivity Check ===');
  console.log(`DATABASE_URL configured : ${isConfiguredValue(cfg.db.connectionString) ? 'YES' : 'NO'}`);
  console.log(`DB_SSL_MODE             : ${cfg.db.sslMode}`);
  console.log(`DB_SSL_CA_PATH set      : ${cfg.db.sslCaPath ? 'YES' : 'NO'}`);
  console.log(`DB_SSL_CA_CERT set      : ${cfg.db.sslCaCert ? 'YES' : 'NO'}`);

  if (!isConfiguredValue(cfg.db.connectionString)) {
    console.error('[FAIL] DATABASE_URL is missing or still set to a placeholder.');
    process.exit(1);
  }

  const pool = createPool();
  try {
    const infoRes = await pool.query(
      'SELECT current_database() AS db, current_user AS db_user, version() AS pg_version',
    );
    const info = infoRes.rows[0];
    console.log(`Connected database      : ${info.db}`);
    console.log(`Connected user          : ${info.db_user}`);
    console.log(`PostgreSQL version      : ${info.pg_version.split(',')[0]}`);

    if (info.db_user === 'lucid_lite_backend') {
      console.log('[OK] Connected using least-privilege role lucid_lite_backend.');
    } else {
      console.warn(
        `[WARN] Connected as "${info.db_user}" instead of expected "lucid_lite_backend".`,
      );
    }

    const schemaRes = await pool.query(
      `SELECT table_schema, COUNT(*)::int AS table_count
       FROM information_schema.tables
       WHERE table_schema IN ('accounts','catalog','warehouse','sales','marketing','reporting')
         AND table_type = 'BASE TABLE'
       GROUP BY table_schema
       ORDER BY table_schema`,
    );
    const totalTables = schemaRes.rows.reduce((sum, r) => sum + Number(r.table_count), 0);
    console.log(`Business base tables    : ${totalTables} (expected 20)`);
    for (const row of schemaRes.rows) {
      console.log(`  - ${row.table_schema}: ${row.table_count}`);
    }

    const viewsRes = await pool.query(
      `SELECT COUNT(*)::int AS view_count
       FROM information_schema.views
       WHERE table_schema = 'reporting'`,
    );
    console.log(`Reporting views         : ${viewsRes.rows[0].view_count} (expected 5)`);

    const searchRes = await pool.query('SELECT * FROM catalog.fn_search_products(p_limit => 1)');
    console.log(
      `fn_search_products(1)   : OK (${searchRes.rows.length} row returned${
        searchRes.rows[0] ? `, sample="${searchRes.rows[0].slug}"` : ''
      })`,
    );

    if (totalTables !== 20 || Number(viewsRes.rows[0].view_count) !== 5) {
      console.error('[FAIL] Unexpected schema/table/view counts.');
      process.exitCode = 1;
      return;
    }

    console.log('[PASS] Database check succeeded.');
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(`[FAIL] Database check error: ${err?.code || ''} ${err?.message || err}`);
  process.exit(1);
});
