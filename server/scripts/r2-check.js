import crypto from 'node:crypto';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getConfig, isConfiguredValue } from '../src/config/env.js';

async function streamToString(stream) {
  const chunks = [];
  for await (const chunk of stream) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function main() {
  const writeSmoke = process.argv.includes('--write-smoke');
  const cfg = getConfig().r2;

  console.log('=== LUCID_Lite Cloudflare R2 Check ===');
  console.log(`R2_ACCOUNT_ID set       : ${isConfiguredValue(cfg.accountId) ? 'YES' : 'NO'}`);
  console.log(`R2_ACCESS_KEY_ID set    : ${isConfiguredValue(cfg.accessKeyId) ? 'YES' : 'NO'}`);
  console.log(`R2_SECRET_ACCESS_KEY set: ${isConfiguredValue(cfg.secretAccessKey) ? 'YES' : 'NO'}`);
  console.log(`R2_BUCKET               : ${cfg.bucket || '(unset)'}`);
  console.log(`R2_KEY_PREFIX           : ${cfg.keyPrefix || 'lucid-lite'}`);
  console.log(`R2_PUBLIC_BASE_URL set  : ${isConfiguredValue(cfg.publicBaseUrl) ? 'YES' : 'NO (presigned GET mode)'}`);

  if (
    !isConfiguredValue(cfg.accountId) ||
    !isConfiguredValue(cfg.accessKeyId) ||
    !isConfiguredValue(cfg.secretAccessKey) ||
    !isConfiguredValue(cfg.bucket)
  ) {
    console.error('[FAIL] Missing required R2 environment variables.');
    process.exit(1);
  }

  const client = new S3Client({
    region: 'auto',
    endpoint: `https://${cfg.accountId}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: cfg.accessKeyId,
      secretAccessKey: cfg.secretAccessKey,
    },
    forcePathStyle: true,
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  });

  await client.send(new HeadBucketCommand({ Bucket: cfg.bucket }));
  console.log(`[OK] HeadBucket succeeded for "${cfg.bucket}".`);

  const prefix = (cfg.keyPrefix || 'lucid-lite').replace(/^\/+|\/+$/g, '');
  const listRes = await client.send(
    new ListObjectsV2Command({
      Bucket: cfg.bucket,
      Prefix: `${prefix}/`,
      MaxKeys: 5,
    }),
  );
  const count = listRes.KeyCount ?? 0;
  console.log(`[OK] ListObjectsV2 under "${prefix}/" returned ${count} key(s) (max 5 shown).`);
  for (const obj of listRes.Contents || []) {
    console.log(`  - ${obj.Key} (${obj.Size} bytes)`);
  }

  if (writeSmoke) {
    const smokeKey = `${prefix}/_smoke/smoke-${crypto.randomUUID()}.txt`;
    const payload = `lucid-lite-r2-smoke-${Date.now()}`;
    console.log(`[INFO] Running write smoke test on key "${smokeKey}"...`);

    try {
      await client.send(
        new PutObjectCommand({
          Bucket: cfg.bucket,
          Key: smokeKey,
          Body: Buffer.from(payload, 'utf8'),
          ContentType: 'text/plain; charset=utf-8',
        }),
      );
      console.log('[OK] PutObject succeeded.');

      const head = await client.send(
        new HeadObjectCommand({ Bucket: cfg.bucket, Key: smokeKey }),
      );
      console.log(`[OK] HeadObject succeeded (${head.ContentLength} bytes).`);

      const getRes = await client.send(
        new GetObjectCommand({ Bucket: cfg.bucket, Key: smokeKey }),
      );
      const downloaded = await streamToString(getRes.Body);
      if (downloaded !== payload) {
        throw new Error('Smoke test payload mismatch on GetObject.');
      }
      console.log('[OK] GetObject verified exact content match.');
    } finally {
      await client.send(
        new DeleteObjectCommand({ Bucket: cfg.bucket, Key: smokeKey }),
      );
      console.log('[OK] DeleteObject cleanup issued.');
    }

    let cleaned = false;
    try {
      await client.send(new HeadObjectCommand({ Bucket: cfg.bucket, Key: smokeKey }));
    } catch (err) {
      if (err?.$metadata?.httpStatusCode === 404 || err?.name === 'NotFound') {
        cleaned = true;
      } else {
        throw err;
      }
    }
    if (!cleaned) {
      throw new Error('Smoke test object still exists after DeleteObject.');
    }
    console.log('[OK] Verified smoke object was deleted.');
  }

  console.log('[PASS] Cloudflare R2 check succeeded.');
}

main().catch((err) => {
  console.error(`[FAIL] R2 check error: ${err?.name || ''} ${err?.message || err}`);
  process.exit(1);
});
