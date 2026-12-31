import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateMagicBytes } from '../src/utils/validators.js';

export const DRIVE_FOLDER_URL = 'https://drive.google.com/drive/folders/18KLV8gTgPC5Lyfy4htX6DLvUIQTi_OAj';
export const DRIVE_SOURCE_DIR = path.resolve('server/local-uploads/drive-source');

// 24 curated images owned by project author from Google Drive folder "images 01"
// Mapped 1:1 by category order (Áo thun, Áo sơ mi, Áo khoác, Quần dài, Quần short, Váy và đầm)
export const DRIVE_PRODUCT_IMAGE_MAP = [
  // Áo thun (category 3)
  { slug: 'ao-thun-cotton-essential', driveId: '1-mFMPpQSxbEJqTCBKnThIDCXImzMzEHQ', originalName: 'Áo thun ESSENTIALS màu be tối giản.png' },
  { slug: 'ao-thun-relaxed-fit', driveId: '1tCn9tWdp3m4N2LBumh9iyASBXJoLylao', originalName: 'Áo thun Essentials đen tối giản.png' },
  { slug: 'ao-thun-ribbed', driveId: '1jBu6V7Pck5EA70mhCZv1nIlrUUtNjdyt', originalName: 'Áo thun trắng Essentials tối giản.png' },
  { slug: 'ao-thun-minimal-crew', driveId: '1RDBjd-EMsx1h5FGK0aznFFnUrea8BOw5', originalName: 'Áo thun ESSENTIALS xám than.png' },
  // Áo sơ mi (category 4)
  { slug: 'ao-so-mi-linen-classic', driveId: '15JxrviHf-SlNwvssc1cL1JX4ZIroy4NL', originalName: 'imgi_31_ao-so-mi-nam-burberry-shefford-check.png' },
  { slug: 'ao-so-mi-oxford', driveId: '1NGz-o7F538SZtsIvVP2ZVOQPFlz4E2xL', originalName: 'imgi_19_ao-so-mi-nam-carrera-jeans.png' },
  { slug: 'ao-so-mi-soft-drape', driveId: '1jZKU9tbsgfB0dhm_m4B2sMnWJfQsc9Tp', originalName: 'imgi_136_ao-so-mi-dai-tay-tommy-hilfiger.jpg' },
  { slug: 'ao-so-mi-weekend-stripe', driveId: '1n-VCcgPmDssK5r5Kzn8PcjNbcmm6BVPy', originalName: 'imgi_150_ao-so-mi-nam-burberry-nelson-charcoal.jpg' },
  // Áo khoác (category 5)
  { slug: 'ao-khoac-urban-light', driveId: '1fPEVw-x-KhQA3WJEbCfSfYkvtRhCrpOT', originalName: 'imgi_138_ao-khoac-nam-adidas-adilenium.jpg' },
  { slug: 'ao-khoac-structured', driveId: '1Vg9YrvEGtcAm9wX4TElhbKw6UTMoU-c_', originalName: 'imgi_156_ao-khoac-nam-burberry-military-padded-jacket.jpg' },
  { slug: 'ao-khoac-cropped', driveId: '1Zonqsevz8DiwOLanL96gybu4Tp0-0ySG', originalName: 'imgi_26_ao-khoac-nu-lacoste-pleated-back-jacket.png' },
  { slug: 'ao-khoac-cotton-work', driveId: '1d9gfHzkL5Rg1bX-GdZ9kajq99egrznin', originalName: 'imgi_161_ao-khoac-da-nam-calvin-klein.jpg' },
  // Quần dài (category 6)
  { slug: 'quan-dai-straight-chino', driveId: '1aPbI9BNPWKdnXlEWVC3YSDZgPRZbZ5-m', originalName: 'imgi_18_quan-jean-nam-calvin-klein-skinny.png' },
  { slug: 'quan-dai-wide-leg', driveId: '1sOxPMsoEPXpzsF2eEY_eLLjrSuAmrHlx', originalName: 'imgi_218_quan-jean-carrera-jeans.jpg' },
  { slug: 'quan-dai-daily-denim', driveId: '14p2oZHEldJLvlKwy_pwLmjaLd29TSky7', originalName: 'quan-bo-amiri-suede-jeans-classic-blue.webp' },
  { slug: 'quan-dai-tapered', driveId: '1tEz4vEQqlmE1OAO-eez6vncMxlKrqlBT', originalName: 'quan-jean-nam-levi-s-511-slim-fit.webp' },
  // Quần short (category 7)
  { slug: 'quan-short-cotton', driveId: '1-4rboB38DOczJKR4dyfDbPjbofxL7Tjj', originalName: 'imgi_154_quan-short-nam-dolce-gabbana.jpg' },
  { slug: 'quan-short-utility', driveId: '16iA6xM6X-likGUZANxFu7jpX4uo89SmZ', originalName: 'imgi_159_quan-short-nam-lacoste-commuter-shorts.jpg' },
  { slug: 'quan-short-linen', driveId: '1AJNvxxPXGQd8kOh6XoYamxBeC4OCOaby', originalName: 'quan-short-nam-stussy-bigstock-brown.webp' },
  { slug: 'quan-short-pleated', driveId: '1xoOBXxs97KozWeMUmlHA8yLI35ovc2Rk', originalName: 'imgi_162_quan_short_train_essentials.jpg' },
  // Váy và đầm (category 8)
  { slug: 'dam-minimal-midi', driveId: '1O4vZHonNFdoji-7ai5BnbXluJ6Bcydh6', originalName: 'imgi_16_vay-polo-mlb-monogram-one-piece.jpg' },
  { slug: 'vay-daily-a-line', driveId: '1oImJhXnOzWPn5kcK9gjw9sSyIfFamrbX', originalName: 'imgi_156_chan-vay-nu-le-coq-sportif.jpg' },
  { slug: 'dam-linen-summer', driveId: '1bsH4caD-uf3SYAPaifUPoW8B-0rneJkd', originalName: 'imgi_32_vay-the-thao-lacoste-tennis-dress.png' },
  { slug: 'vay-structured-pleat', driveId: '1sZ3x7W6B2N4d9qmYoP6lYHu_GCMWQdFB', originalName: 'chan-vay-versace-jean-couture-black.webp' },
];

export function findLocalDriveFile(slug) {
  for (const ext of ['.jpg', '.png', '.webp']) {
    const candidate = path.join(DRIVE_SOURCE_DIR, `${slug}${ext}`);
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

async function main() {
  fs.mkdirSync(DRIVE_SOURCE_DIR, { recursive: true });
  let downloaded = 0;
  let cached = 0;

  for (const item of DRIVE_PRODUCT_IMAGE_MAP) {
    const existing = findLocalDriveFile(item.slug);
    if (existing) {
      const buf = fs.readFileSync(existing);
      if (validateMagicBytes(buf)) {
        cached += 1;
        console.log(`[CACHED] ${item.slug} -> ${path.basename(existing)} (${Math.round(buf.length / 1024)}KB)`);
        continue;
      }
    }

    const tmpOut = path.join(DRIVE_SOURCE_DIR, `${item.slug}.download`);
    const relOut = path.relative(process.cwd(), tmpOut).replace(/\\/g, '/');
    let res = null;
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      if (fs.existsSync(tmpOut)) fs.unlinkSync(tmpOut);
      res = spawnSync(
        'gdrive',
        ['readonly', 'download', item.driveId, '--out', relOut],
        { encoding: 'utf8', shell: process.platform === 'win32' },
      );
      if (res.status === 0 && fs.existsSync(tmpOut) && fs.statSync(tmpOut).size > 0) {
        break;
      }
      if (attempt < 4) {
        console.log(`[RETRY ${attempt}/3] ${item.slug} transient download error, retrying...`);
        await new Promise((r) => setTimeout(r, 1800 * attempt));
      }
    }
    if (!res || res.status !== 0 || !fs.existsSync(tmpOut)) {
      throw new Error(
        `Failed to download ${item.slug} (${item.driveId}): ${res?.stderr || res?.stdout || 'unknown error'}`,
      );
    }

    const buf = fs.readFileSync(tmpOut);
    const detected = validateMagicBytes(buf);
    if (!detected) {
      fs.unlinkSync(tmpOut);
      throw new Error(`File ${item.slug} (${item.driveId}) failed magic-byte image validation!`);
    }

    const finalPath = path.join(DRIVE_SOURCE_DIR, `${item.slug}.${detected.ext}`);
    fs.renameSync(tmpOut, finalPath);
    downloaded += 1;
    console.log(
      `[OK] ${item.slug} -> ${path.basename(finalPath)} (${detected.mime}, ${Math.round(buf.length / 1024)}KB)`,
    );
  }

  console.log(`[PASS] Drive images ready: ${downloaded} downloaded, ${cached} cached (total ${DRIVE_PRODUCT_IMAGE_MAP.length}).`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  main().catch((err) => {
    console.error(`[FAIL] ${err.message}`);
    process.exit(1);
  });
}
