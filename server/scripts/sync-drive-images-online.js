import 'dotenv/config';
import fs from 'node:fs';
import { createPool } from '../src/db/pool.js';
import { createR2Service } from '../src/services/r2.service.js';
import { DRIVE_PRODUCT_IMAGE_MAP, findLocalDriveFile } from './download-drive-images.js';

const REQUIRED_CONFIRM_FLAG = '--confirm-target=lucid-lite';

async function main() {
  if (!process.argv.includes(REQUIRED_CONFIRM_FLAG)) {
    console.error(`[ABORT] Refusing to sync Drive images to online R2 without ${REQUIRED_CONFIRM_FLAG}`);
    process.exit(1);
  }

  const r2 = createR2Service();
  if (!r2.isConfigured()) {
    throw new Error('Cloudflare R2 credentials are not configured in .env.');
  }

  const driveBySlug = new Map(DRIVE_PRODUCT_IMAGE_MAP.map((m) => [m.slug, m]));
  const pool = createPool();
  const uploadedNewKeys = [];

  try {
    const productsRes = await pool.query(
      `SELECT p.product_id, p.name, p.slug, c.name AS category_name
       FROM catalog.products p
       JOIN catalog.categories c ON c.category_id = p.category_id
       WHERE p.slug = ANY($1::text[])
       ORDER BY p.product_id ASC`,
      [DRIVE_PRODUCT_IMAGE_MAP.map((m) => m.slug)],
    );

    if (productsRes.rows.length !== 24) {
      throw new Error(`Expected 24 core LUCID_Lite products, found ${productsRes.rows.length}.`);
    }

    const oldKeysRes = await pool.query(
      `SELECT image_id, product_id, object_key
       FROM catalog.product_images
       WHERE product_id = ANY($1::bigint[])`,
      [productsRes.rows.map((r) => r.product_id)],
    );
    const oldKeys = oldKeysRes.rows.map((r) => r.object_key);

    // Upload all 24 owner Drive images to R2 first & verify HeadObject
    const prepared = [];
    for (const product of productsRes.rows) {
      const localPath = findLocalDriveFile(product.slug);
      if (!localPath) {
        throw new Error(`Missing downloaded Drive file for ${product.slug}. Run download-drive-images.js first.`);
      }
      const buffer = fs.readFileSync(localPath);
      const uploaded = await r2.uploadProductImage({
        productId: String(product.product_id),
        buffer,
      });
      uploadedNewKeys.push(uploaded.objectKey);
      await r2.verifyUploadedObject(uploaded.objectKey, String(product.product_id));
      const meta = driveBySlug.get(product.slug);
      prepared.push({
        productId: product.product_id,
        slug: product.slug,
        objectKey: uploaded.objectKey,
        altText: `${product.name} — ${product.category_name} LUCID Lite`,
        originalName: meta?.originalName || '',
      });
      console.log(`[R2 OK] product_id=${product.product_id} (${product.slug}) -> ${uploaded.objectKey}`);
    }

    // Swap catalog.product_images atomically inside a single transaction
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `DELETE FROM catalog.product_images WHERE product_id = ANY($1::bigint[])`,
        [prepared.map((p) => p.productId)],
      );
      for (const item of prepared) {
        await client.query(
          `INSERT INTO catalog.product_images (product_id, object_key, alt_text, sort_order)
           VALUES ($1, $2, $3, 0)`,
          [item.productId, item.objectKey, item.altText],
        );
      }
      await client.query('COMMIT');
      console.log(`[DB OK] Replaced 24 catalog.product_images rows with owner Google Drive images.`);
    } catch (err) {
      await client.query('ROLLBACK');
      // Compensate newly uploaded keys only
      for (const key of uploadedNewKeys) {
        await r2.deleteOwnedObject(key).catch(() => {});
      }
      throw err;
    } finally {
      client.release();
    }

    // Cleanup previous owned R2 keys (only keys under lucid-lite/products/ no longer referenced)
    let cleaned = 0;
    for (const oldKey of oldKeys) {
      if (!uploadedNewKeys.includes(oldKey) && r2.isOwnedProductKey(oldKey)) {
        await r2.deleteOwnedObject(oldKey).catch(() => {});
        cleaned += 1;
      }
    }
    console.log(`[PASS] Synced 24 Drive images to R2 & Supabase; cleaned ${cleaned} previous Unsplash object(s).`);
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(`[FAIL] ${err.message}`);
  process.exit(1);
});
