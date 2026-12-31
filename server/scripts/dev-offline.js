import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

if (!fs.existsSync(path.resolve('.env.offline'))) {
  console.error('[ABORT] Missing .env.offline. Run `npm run pg:offline:init` first.');
  process.exit(1);
}

// 1. Ensure offline PG 17.12 server (127.0.0.1:5433) is started
const startRes = spawnSync(process.execPath, ['server/scripts/pg-offline.js', 'start'], {
  stdio: 'inherit',
});
if (startRes.status !== 0) {
  process.exit(startRes.status || 1);
}

// 2. Launch Express API (with ENV_FILE=.env.offline) + Vite client concurrently without shell arg splitting
const concurrentlyBin = path.resolve('node_modules/concurrently/dist/bin/concurrently.js');
const child = spawn(
  process.execPath,
  [
    concurrentlyBin,
    '-n',
    'API-OFFLINE,WEB-OFFLINE',
    '-c',
    'green,yellow',
    'npm --workspace=server run dev',
    'npm --workspace=client run dev',
  ],
  {
    stdio: 'inherit',
    env: {
      ...process.env,
      ENV_FILE: '.env.offline',
    },
  },
);

child.on('exit', (code) => process.exit(code ?? 0));
