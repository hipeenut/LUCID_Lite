import { createPool } from '../src/db/pool.js';
import { createR2Service } from '../src/services/r2.service.js';
import { validateMagicBytes } from '../src/utils/validators.js';

const REQUIRED_CONFIRM_FLAG = '--confirm-target=lucid-lite';

// Curated Unsplash fashion & apparel photography (Unsplash License — full attribution in docs/IMAGE_ATTRIBUTION.md)
const CURATED_FASHION_PHOTOS = [
  // Áo thun (4)
  {
    id: 'photo-1521572163474-6864f9cf17ab',
    url: 'https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=1000&q=82&fm=jpg',
    credit: 'Parker Burchfield / Unsplash',
    tags: ['ao-thun', 'cotton', 'essential'],
  },
  {
    id: 'photo-1583743814966-8936f5b7be1a',
    url: 'https://images.unsplash.com/photo-1583743814966-8936f5b7be1a?auto=format&fit=crop&w=1000&q=82&fm=jpg',
    credit: 'Faith Yarn / Unsplash',
    tags: ['ao-thun', 'relaxed', 'men'],
  },
  {
    id: 'photo-1618354691373-d851c5c3a990',
    url: 'https://images.unsplash.com/photo-1618354691373-d851c5c3a990?auto=format&fit=crop&w=1000&q=82&fm=jpg',
    credit: 'Ryan Hoffman / Unsplash',
    tags: ['ao-thun', 'ribbed', 'women'],
  },
  {
    id: 'photo-1576566588028-4147f3842f27',
    url: 'https://images.unsplash.com/photo-1576566588028-4147f3842f27?auto=format&fit=crop&w=1000&q=82&fm=jpg',
    credit: 'Anomaly / Unsplash',
    tags: ['ao-thun', 'minimal', 'crew'],
  },
  // Áo sơ mi (4)
  {
    id: 'photo-1596755094514-f87e34085b2c',
    url: 'https://images.unsplash.com/photo-1596755094514-f87e34085b2c?auto=format&fit=crop&w=1000&q=82&fm=jpg',
    credit: 'Nimble Made / Unsplash',
    tags: ['ao-so-mi', 'linen', 'classic'],
  },
  {
    id: 'photo-1602810318383-e386cc2a3ccf',
    url: 'https://images.unsplash.com/photo-1602810318383-e386cc2a3ccf?auto=format&fit=crop&w=1000&q=82&fm=jpg',
    credit: 'Nimble Made / Unsplash',
    tags: ['ao-so-mi', 'oxford', 'men'],
  },
  {
    id: 'photo-1598033129183-c4f50c736f10',
    url: 'https://images.unsplash.com/photo-1598033129183-c4f50c736f10?auto=format&fit=crop&w=1000&q=82&fm=jpg',
    credit: 'Nimble Made / Unsplash',
    tags: ['ao-so-mi', 'soft', 'drape'],
  },
  {
    id: 'photo-1562157873-818bc0726f68',
    url: 'https://images.unsplash.com/photo-1562157873-818bc0726f68?auto=format&fit=crop&w=1000&q=82&fm=jpg',
    credit: 'Keagan Henman / Unsplash',
    tags: ['ao-so-mi', 'weekend', 'stripe'],
  },
  // Áo khoác (4)
  {
    id: 'photo-1591047139829-d91aecb6caea',
    url: 'https://images.unsplash.com/photo-1591047139829-d91aecb6caea?auto=format&fit=crop&w=1000&q=82&fm=jpg',
    credit: 'Tobias Tullius / Unsplash',
    tags: ['ao-khoac', 'urban', 'light'],
  },
  {
    id: 'photo-1539533018447-63fcce2678e3',
    url: 'https://images.unsplash.com/photo-1539533018447-63fcce2678e3?auto=format&fit=crop&w=1000&q=82&fm=jpg',
    credit: 'Alexander Kovacs / Unsplash',
    tags: ['ao-khoac', 'structured', 'men'],
  },
  {
    id: 'photo-1551028719-00167b16eac5',
    url: 'https://images.unsplash.com/photo-1551028719-00167b16eac5?auto=format&fit=crop&w=1000&q=82&fm=jpg',
    credit: 'Lea Ochel / Unsplash',
    tags: ['ao-khoac', 'cropped', 'women'],
  },
  {
    id: 'photo-1507679799987-c73779587ccf',
    url: 'https://images.unsplash.com/photo-1507679799987-c73779587ccf?auto=format&fit=crop&w=1000&q=82&fm=jpg',
    credit: 'Hunters Race / Unsplash',
    tags: ['ao-khoac', 'cotton', 'work'],
  },
  // Quần dài (4)
  {
    id: 'photo-1624378439575-d8705ad7ae80',
    url: 'https://images.unsplash.com/photo-1624378439575-d8705ad7ae80?auto=format&fit=crop&w=1000&q=82&fm=jpg',
    credit: 'Matthew Moloney / Unsplash',
    tags: ['quan-dai', 'straight', 'chino'],
  },
  {
    id: 'photo-1594633312681-425c7b97ccd1',
    url: 'https://images.unsplash.com/photo-1594633312681-425c7b97ccd1?auto=format&fit=crop&w=1000&q=82&fm=jpg',
    credit: 'Laura Chouette / Unsplash',
    tags: ['quan-dai', 'wide-leg', 'women'],
  },
  {
    id: 'photo-1542272604-787c3835535d',
    url: 'https://images.unsplash.com/photo-1542272604-787c3835535d?auto=format&fit=crop&w=1000&q=82&fm=jpg',
    credit: 'Matthew Moloney / Unsplash',
    tags: ['quan-dai', 'daily', 'denim'],
  },
  {
    id: 'photo-1473966968600-fa801b869a1a',
    url: 'https://images.unsplash.com/photo-1473966968600-fa801b869a1a?auto=format&fit=crop&w=1000&q=82&fm=jpg',
    credit: 'Waldemar / Unsplash',
    tags: ['quan-dai', 'tapered', 'men'],
  },
  // Quần short (4)
  {
    id: 'photo-1591195853828-11db59a44f6b',
    url: 'https://images.unsplash.com/photo-1591195853828-11db59a44f6b?auto=format&fit=crop&w=1000&q=82&fm=jpg',
    credit: 'Unsplash Community',
    tags: ['quan-short', 'cotton'],
  },
  {
    id: 'photo-1552374196-1ab2a1c593e8',
    url: 'https://images.unsplash.com/photo-1552374196-1ab2a1c593e8?auto=format&fit=crop&w=1000&q=82&fm=jpg',
    credit: 'Austin Wade / Unsplash',
    tags: ['quan-short', 'utility', 'men'],
  },
  {
    id: 'photo-1515886657613-9f3515b0c78f',
    url: 'https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?auto=format&fit=crop&w=1000&q=82&fm=jpg',
    credit: 'Dom Hill / Unsplash',
    tags: ['quan-short', 'linen', 'women'],
  },
  {
    id: 'photo-1578932750294-f5075e85f44a',
    url: 'https://images.unsplash.com/photo-1578932750294-f5075e85f44a?auto=format&fit=crop&w=1000&q=82&fm=jpg',
    credit: 'Charles Deluvio / Unsplash',
    tags: ['quan-short', 'pleated'],
  },
  // Váy và đầm (4)
  {
    id: 'photo-1595777457583-95e059d581b8',
    url: 'https://images.unsplash.com/photo-1595777457583-95e059d581b8?auto=format&fit=crop&w=1000&q=82&fm=jpg',
    credit: 'Tamara Bellis / Unsplash',
    tags: ['dam', 'minimal', 'midi'],
  },
  {
    id: 'photo-1583496661160-fb5886a0aaaa',
    url: 'https://images.unsplash.com/photo-1583496661160-fb5886a0aaaa?auto=format&fit=crop&w=1000&q=82&fm=jpg',
    credit: 'Unsplash Community',
    tags: ['vay', 'daily', 'a-line'],
  },
  {
    id: 'photo-1539008835657-9e8e9680c956',
    url: 'https://images.unsplash.com/photo-1539008835657-9e8e9680c956?auto=format&fit=crop&w=1000&q=82&fm=jpg',
    credit: 'Tamara Bellis / Unsplash',
    tags: ['dam', 'linen', 'summer'],
  },
  {
    id: 'photo-1485968579580-b6d095142e6e',
    url: 'https://images.unsplash.com/photo-1485968579580-b6d095142e6e?auto=format&fit=crop&w=1000&q=82&fm=jpg',
    credit: 'Averie Woodard / Unsplash',
    tags: ['vay', 'structured', 'pleat'],
  },
];

function selectPhotoForProduct(product, usedIds, fallbackIndex) {
  const haystack = `${product.slug} ${product.name} ${product.category_name} ${product.gender}`.toLowerCase();
  let best = null;
  let bestScore = -1;

  for (const photo of CURATED_FASHION_PHOTOS) {
    let score = 0;
    for (const tag of photo.tags) {
      if (haystack.includes(tag)) score += 2;
    }
    if (!usedIds.has(photo.id)) score += 1;
    if (score > bestScore) {
      bestScore = score;
      best = photo;
    }
  }

  return best || CURATED_FASHION_PHOTOS[fallbackIndex % CURATED_FASHION_PHOTOS.length];
}

async function downloadImage(url) {
  const response = await fetch(url, {
    headers: { 'User-Agent': 'LUCID-Lite-Image-Seeder/1.0' },
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} downloading ${url}`);
  }
  const arrayBuf = await response.arrayBuffer();
  const buffer = Buffer.from(arrayBuf);
  const detected = validateMagicBytes(buffer);
  if (!detected) {
    throw new Error(`Downloaded file failed magic-byte validation (${url})`);
  }
  return buffer;
}

async function main() {
  if (!process.argv.includes(REQUIRED_CONFIRM_FLAG)) {
    console.error(
      `[ABORT] Refusing to seed R2 images without explicit flag: ${REQUIRED_CONFIRM_FLAG}`,
    );
    process.exit(1);
  }

  const r2 = createR2Service();
  if (!r2.isConfigured()) {
    throw new Error('Cloudflare R2 credentials are not configured.');
  }

  const pool = createPool();
  try {
    const productsRes = await pool.query(
      `SELECT p.product_id, p.name, p.slug, p.gender, c.name AS category_name,
              (SELECT COUNT(*)::int FROM catalog.product_images pi WHERE pi.product_id = p.product_id) AS image_count
       FROM catalog.products AS p
       JOIN catalog.categories AS c ON c.category_id = p.category_id
       ORDER BY p.product_id ASC`,
    );

    const targets = productsRes.rows.filter((p) => Number(p.image_count) === 0);
    const skipped = productsRes.rows.length - targets.length;
    console.log(
      `Found ${productsRes.rows.length} products total: ${targets.length} need images, ${skipped} already have images.`,
    );

    const usedIds = new Set();
    let seededCount = 0;

    for (let i = 0; i < targets.length; i += 1) {
      const product = targets[i];
      const photo = selectPhotoForProduct(product, usedIds, i);
      usedIds.add(photo.id);

      const buffer = await downloadImage(photo.url);
      const uploaded = await r2.uploadProductImage({
        productId: String(product.product_id),
        buffer,
      });

      try {
        await r2.verifyUploadedObject(uploaded.objectKey, String(product.product_id));
        await pool.query(
          `INSERT INTO catalog.product_images (product_id, object_key, alt_text, sort_order)
           VALUES ($1, $2, $3, 0)
           ON CONFLICT (product_id, object_key) DO NOTHING`,
          [product.product_id, uploaded.objectKey, `${product.name} — ${product.category_name} LUCID Lite`],
        );
        seededCount += 1;
        console.log(
          `[OK] product_id=${product.product_id} (${product.slug}) -> ${uploaded.objectKey} [${photo.credit}]`,
        );
      } catch (err) {
        await r2.deleteOwnedObject(uploaded.objectKey).catch(() => {});
        throw err;
      }
    }

    console.log(`[PASS] Seeded ${seededCount} product image(s) into R2 and catalog.product_images.`);
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(`[FAIL] Seed R2 images error: ${err?.message || err}`);
  process.exit(1);
});
