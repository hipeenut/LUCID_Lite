import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../..');

const EXCLUDED_DIRS = new Set([
  '.git',
  'node_modules',
  'dist',
  'build',
  'coverage',
  '.vercel',
  '.next',
]);

const EXCLUDED_REL_PREFIXES = [
  'database/reference/private',
];

const EXCLUDED_FILENAMES = new Set([
  '.env',
  '.env.local',
  '.env.production',
  '.env.development',
  '.env.test',
  'package-lock.json',
]);

const BINARY_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.ico',
  '.pdf',
  '.woff',
  '.woff2',
  '.ttf',
  '.eot',
  '.zip',
  '.gz',
  '.mp4',
  '.webm',
]);

const SECRET_RULES = [
  {
    name: 'Private Key Block',
    regex: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/,
  },
  {
    name: 'PostgreSQL URI With Non-Placeholder Password',
    regex: /postgres(?:ql)?:\/\/[^:\s'"`]+:(?!CHANGE_ME|YOUR_|<|\[|\$\{|password@|pass@|test@)[^\s@'"`]{8,}@[^\s'"`]+/i,
  },
  {
    name: 'AWS Access Key ID',
    regex: /\bAKIA[0-9A-Z]{16}\b/,
  },
  {
    name: 'Supabase Secret / Management Token',
    regex: /\b(?:sb_secret_[A-Za-z0-9_-]{20,}|sbp_[A-Za-z0-9]{20,})\b/,
  },
  {
    name: 'Hardcoded JWT Token',
    regex: /\beyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}\b/,
  },
  {
    name: 'Hardcoded Bcrypt Password Hash',
    regex: /\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}/,
  },
  {
    name: 'Non-Placeholder R2/JWT Secret Assignment',
    regex: /^(?:R2_SECRET_ACCESS_KEY|R2_ACCESS_KEY_ID|JWT_SECRET)\s*=\s*(?!CHANGE_ME|YOUR_|<|\s*$)[^\s#]{16,}/,
  },
];

function walk(dir, files = []) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    const relPath = path.relative(REPO_ROOT, fullPath).replace(/\\/g, '/');

    if (entry.isDirectory()) {
      if (EXCLUDED_DIRS.has(entry.name)) continue;
      if (EXCLUDED_REL_PREFIXES.some((prefix) => relPath === prefix || relPath.startsWith(`${prefix}/`))) {
        continue;
      }
      walk(fullPath, files);
    } else if (entry.isFile()) {
      if (EXCLUDED_FILENAMES.has(entry.name) || entry.name.startsWith('.env.')) {
        if (entry.name !== '.env.example') continue;
      }
      const ext = path.extname(entry.name).toLowerCase();
      if (BINARY_EXTENSIONS.has(ext)) continue;
      files.push({ fullPath, relPath });
    }
  }
  return files;
}

function scanFile({ fullPath, relPath }) {
  const stat = fs.statSync(fullPath);
  if (stat.size > 2 * 1024 * 1024) return [];

  const content = fs.readFileSync(fullPath, 'utf8');
  const lines = content.split(/\r?\n/);
  const findings = [];

  for (let idx = 0; idx < lines.length; idx += 1) {
    const line = lines[idx];
    for (const rule of SECRET_RULES) {
      if (rule.regex.test(line)) {
        findings.push({
          file: relPath,
          line: idx + 1,
          rule: rule.name,
        });
      }
    }
  }

  return findings;
}

function main() {
  const files = walk(REPO_ROOT);
  const allFindings = [];

  for (const file of files) {
    allFindings.push(...scanFile(file));
  }

  console.log(`Scanned ${files.length} workspace file(s).`);

  if (allFindings.length > 0) {
    console.error(`[FAIL] Detected ${allFindings.length} potential secret(s):`);
    for (const f of allFindings) {
      console.error(`  - ${f.file}:${f.line} [${f.rule}]`);
    }
    process.exit(1);
  }

  console.log('[PASS] Secret scan clean — zero leaked credentials, keys, JWTs, or hashes found.');
}

main();
