import bcrypt from 'bcryptjs';
import readline from 'node:readline';
import { createPool } from '../src/db/pool.js';

const REQUIRED_CONFIRM_FLAG = '--confirm-target=lucid-lite';
const BCRYPT_ROUNDS = 10;

const DEMO_ACCOUNTS = [
  {
    envVar: 'DEMO_ADMIN_PASSWORD',
    email: 'demo.admin@lucid-lite.local',
    fullName: 'Quản trị viên Demo LUCID',
    phone: '0901000001',
    role: 'ADMIN',
  },
  {
    envVar: 'DEMO_STAFF_PASSWORD',
    email: 'demo.staff@lucid-lite.local',
    fullName: 'Nhân viên Demo LUCID',
    phone: '0901000002',
    role: 'STAFF',
  },
  {
    envVar: 'DEMO_CUSTOMER_PASSWORD',
    email: 'demo.customer@lucid-lite.local',
    fullName: 'Khách hàng Demo LUCID',
    phone: '0901000003',
    role: 'CUSTOMER',
  },
];

function promptHidden(question) {
  return new Promise((resolve, reject) => {
    if (!process.stdin.isTTY) {
      reject(new Error('Interactive TTY is not available for password prompt.'));
      return;
    }

    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
      terminal: true,
    });

    const originalWrite = rl._writeToOutput;
    rl._writeToOutput = function writeMuted(stringToWrite) {
      if (stringToWrite.includes('\n') || stringToWrite.includes('\r')) {
        originalWrite.call(rl, stringToWrite);
      } else if (stringToWrite === question) {
        originalWrite.call(rl, stringToWrite);
      } else {
        originalWrite.call(rl, '*');
      }
    };

    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer);
    });
  });
}

async function resolvePassword(account) {
  const fromEnv = process.env[account.envVar];
  if (fromEnv && fromEnv.trim().length > 0) {
    return fromEnv.trim();
  }

  if (process.stdin.isTTY) {
    return (await promptHidden(`Enter password for ${account.email} (${account.role}, min 12 chars): `)).trim();
  }

  throw new Error(
    `Missing ${account.envVar} environment variable (and no interactive TTY available).`,
  );
}

async function main() {
  if (!process.argv.includes(REQUIRED_CONFIRM_FLAG)) {
    console.error(
      `[ABORT] Refusing to bootstrap demo users without explicit flag: ${REQUIRED_CONFIRM_FLAG}`,
    );
    process.exit(1);
  }

  const passwords = new Map();
  for (const acc of DEMO_ACCOUNTS) {
    const pw = await resolvePassword(acc);
    if (pw.length < 12) {
      throw new Error(`Password for ${acc.email} must be at least 12 characters.`);
    }
    passwords.set(acc.email, pw);
  }

  const pool = createPool();
  const client = await pool.connect();
  try {
    const targetRes = await client.query(
      `SELECT current_database() AS db, current_user AS db_user,
              (SELECT COUNT(*)::int FROM information_schema.tables
               WHERE table_schema IN ('accounts','catalog','warehouse','sales','marketing','reporting')
                 AND table_type = 'BASE TABLE') AS table_count`,
    );
    const target = targetRes.rows[0];
    console.log(`Target DB: ${target.db} (user=${target.db_user}, tables=${target.table_count})`);
    if (Number(target.table_count) !== 20) {
      throw new Error(`Refusing to run: expected 20 LUCID_Lite tables, found ${target.table_count}.`);
    }

    await client.query('BEGIN');

    const results = [];
    let demoCustomerId = null;

    for (const acc of DEMO_ACCOUNTS) {
      // Guardrail: never touch seed accounts under @lucid.example.invalid
      if (acc.email.endsWith('@lucid.example.invalid')) {
        throw new Error('Guardrail violation: refusing to modify seed account.');
      }

      const passwordHash = await bcrypt.hash(passwords.get(acc.email), BCRYPT_ROUNDS);
      const upsertRes = await client.query(
        `INSERT INTO accounts.users (email, password_hash, full_name, phone, role, is_active)
         VALUES ($1, $2, $3, $4, $5, TRUE)
         ON CONFLICT (email)
         DO UPDATE SET
           password_hash = EXCLUDED.password_hash,
           full_name = EXCLUDED.full_name,
           phone = EXCLUDED.phone,
           role = EXCLUDED.role,
           is_active = TRUE
         RETURNING user_id, email, role, is_active`,
        [acc.email, passwordHash, acc.fullName, acc.phone, acc.role],
      );
      const row = upsertRes.rows[0];
      results.push(row);
      if (acc.role === 'CUSTOMER') {
        demoCustomerId = row.user_id;
      }
    }

    if (demoCustomerId) {
      const addrCheck = await client.query(
        'SELECT address_id FROM accounts.addresses WHERE user_id = $1 LIMIT 1',
        [demoCustomerId],
      );
      if (addrCheck.rows.length === 0) {
        await client.query(
          `INSERT INTO accounts.addresses (user_id, recipient_name, recipient_phone, address_text)
           VALUES ($1, $2, $3, $4)`,
          [
            demoCustomerId,
            'Khách hàng Demo LUCID',
            '0901000003',
            '128 Nguyễn Huệ, Phường Bến Nghé, Quận 1, TP. Hồ Chí Minh',
          ],
        );
        console.log('[OK] Created 1 demo shipping address for demo customer.');
      } else {
        console.log('[OK] Demo customer already has a shipping address; kept existing.');
      }
    }

    await client.query('COMMIT');

    console.log('\n=== Bootstrapped Controlled Demo Accounts ===');
    for (const r of results) {
      console.log(`  - user_id=${r.user_id} | role=${r.role} | email=${r.email} | active=${r.is_active}`);
    }
    console.log('[PASS] Demo accounts ready (seed @lucid.example.invalid accounts untouched).');
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // ignore rollback errors
    }
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error(`[FAIL] Demo bootstrap error: ${err?.message || err}`);
  process.exit(1);
});
