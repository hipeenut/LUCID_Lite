import crypto from 'node:crypto';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { getConfig, isConfiguredValue } from '../config/env.js';
import { AppError } from '../utils/errors.js';
import { parseBigIntId, validateMagicBytes } from '../utils/validators.js';

const MAX_DIRECT_UPLOAD_BYTES = 4 * 1024 * 1024; // 4MB
const MAX_PRESIGN_UPLOAD_BYTES = 5 * 1024 * 1024; // 5MB
const PRESIGN_PUT_EXPIRES_SECONDS = 300;
const PRESIGN_GET_EXPIRES_SECONDS = 3600;
const URL_CACHE_TTL_MS = 45 * 60 * 1000;
const URL_CACHE_MAX_ENTRIES = 500;

const MIME_TO_EXT = Object.freeze({
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
});

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getNormalizedPrefix(prefixOverride) {
  const raw = prefixOverride ?? getConfig().r2.keyPrefix ?? 'lucid-lite';
  const cleaned = String(raw).trim().replace(/^\/+|\/+$/g, '');
  return cleaned || 'lucid-lite';
}

export function isOwnedProductKey(objectKey, expectedProductId = null, prefixOverride = null) {
  if (typeof objectKey !== 'string' || objectKey.length === 0 || objectKey.length > 512) {
    return false;
  }
  if (
    objectKey.includes('..') ||
    objectKey.includes('\\') ||
    objectKey.startsWith('/') ||
    /[\x00-\x1f\x7f]/.test(objectKey) // eslint-disable-line no-control-regex
  ) {
    return false;
  }

  const prefix = getNormalizedPrefix(prefixOverride);
  const re = new RegExp(
    `^${escapeRegex(prefix)}/products/([1-9]\\d*)/[a-zA-Z0-9._-]+\\.(jpg|png|webp)$`,
  );
  const match = objectKey.match(re);
  if (!match) return false;

  if (expectedProductId !== null && expectedProductId !== undefined) {
    return match[1] === String(expectedProductId);
  }
  return true;
}

export function generateProductImageKey(productId, ext, prefixOverride = null) {
  const safeProductId = parseBigIntId(productId, 'product_id');
  const safeExt = String(ext || '').toLowerCase();
  if (!['jpg', 'png', 'webp'].includes(safeExt)) {
    throw new AppError(400, 'INVALID_IMAGE_TYPE', 'Định dạng ảnh không được hỗ trợ.');
  }
  const prefix = getNormalizedPrefix(prefixOverride);
  return `${prefix}/products/${safeProductId}/${Date.now()}-${crypto.randomUUID()}.${safeExt}`;
}

export function createR2Service({ client: injectedClient, r2Config: injectedConfig } = {}) {
  let cachedClient = injectedClient || null;
  const signedGetCache = new Map();

  function getR2Cfg() {
    return injectedConfig || getConfig().r2;
  }

  function isConfigured() {
    if (cachedClient) return true;
    const cfg = getR2Cfg();
    return (
      isConfiguredValue(cfg.accountId) &&
      isConfiguredValue(cfg.accessKeyId) &&
      isConfiguredValue(cfg.secretAccessKey) &&
      isConfiguredValue(cfg.bucket)
    );
  }

  function getClient() {
    if (cachedClient) return cachedClient;
    const cfg = getR2Cfg();
    if (!isConfigured()) {
      throw new AppError(
        503,
        'STORAGE_NOT_CONFIGURED',
        'Dịch vụ lưu trữ hình ảnh R2 chưa được cấu hình.',
      );
    }
    cachedClient = new S3Client({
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
    return cachedClient;
  }

  function getBucket() {
    return getR2Cfg().bucket || 'lucid-lite-images';
  }

  function getPrefix() {
    return getNormalizedPrefix(getR2Cfg().keyPrefix);
  }

  async function resolveImageUrl(objectKey) {
    if (!objectKey || typeof objectKey !== 'string') return null;
    const cleanKey = objectKey.trim().replace(/^\/+/, '');
    if (!cleanKey || cleanKey.includes('..') || cleanKey.includes('\\')) return null;

    const cfg = getR2Cfg();
    if (isConfiguredValue(cfg.publicBaseUrl)) {
      return `${cfg.publicBaseUrl.replace(/\/+$/, '')}/${cleanKey}`;
    }

    if (!isConfigured()) {
      return null;
    }

    const now = Date.now();
    const cached = signedGetCache.get(cleanKey);
    if (cached && cached.expiresAt > now) {
      return cached.url;
    }

    const url = await getSignedUrl(
      getClient(),
      new GetObjectCommand({ Bucket: getBucket(), Key: cleanKey }),
      { expiresIn: PRESIGN_GET_EXPIRES_SECONDS },
    );

    if (signedGetCache.size >= URL_CACHE_MAX_ENTRIES) {
      const oldestKey = signedGetCache.keys().next().value;
      if (oldestKey) signedGetCache.delete(oldestKey);
    }
    signedGetCache.set(cleanKey, { url, expiresAt: now + URL_CACHE_TTL_MS });
    return url;
  }

  async function attachImageUrls(rows, keyField = 'object_key', urlField = 'image_url') {
    if (!Array.isArray(rows) || rows.length === 0) return [];
    return Promise.all(
      rows.map(async (row) => ({
        ...row,
        [urlField]: await resolveImageUrl(row[keyField]),
      })),
    );
  }

  async function uploadProductImage({ productId, buffer }) {
    const safeProductId = parseBigIntId(productId, 'product_id');

    if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
      throw new AppError(400, 'EMPTY_FILE', 'Tệp ảnh không hợp lệ hoặc bị trống.');
    }
    if (buffer.length > MAX_DIRECT_UPLOAD_BYTES) {
      throw new AppError(413, 'FILE_TOO_LARGE', 'Kích thước ảnh vượt quá giới hạn 4MB.');
    }

    const detected = validateMagicBytes(buffer);
    if (!detected) {
      throw new AppError(
        400,
        'INVALID_IMAGE_FILE',
        'Chỉ chấp nhận ảnh thực định dạng JPEG, PNG hoặc WebP.',
      );
    }

    const objectKey = generateProductImageKey(safeProductId, detected.ext, getPrefix());

    await getClient().send(
      new PutObjectCommand({
        Bucket: getBucket(),
        Key: objectKey,
        Body: buffer,
        ContentType: detected.mime,
        CacheControl: 'public, max-age=31536000, immutable',
      }),
    );

    const imageUrl = await resolveImageUrl(objectKey);
    return {
      objectKey,
      contentType: detected.mime,
      size: buffer.length,
      imageUrl,
    };
  }

  async function createPresignedUpload({ productId, contentType, contentLength }) {
    const safeProductId = parseBigIntId(productId, 'product_id');
    const normalizedType = String(contentType || '').trim().toLowerCase();
    const ext = MIME_TO_EXT[normalizedType];

    if (!ext) {
      throw new AppError(
        400,
        'INVALID_IMAGE_TYPE',
        'Định dạng ảnh chỉ hỗ trợ image/jpeg, image/png hoặc image/webp.',
      );
    }

    if (
      !Number.isInteger(contentLength) ||
      contentLength <= 0 ||
      contentLength > MAX_PRESIGN_UPLOAD_BYTES
    ) {
      throw new AppError(400, 'INVALID_FILE_SIZE', 'Dung lượng ảnh phải từ 1 byte đến 5MB.');
    }

    const objectKey = generateProductImageKey(safeProductId, ext, getPrefix());
    const headers = {
      'Content-Type': normalizedType,
      'Cache-Control': 'public, max-age=31536000, immutable',
    };

    const uploadUrl = await getSignedUrl(
      getClient(),
      new PutObjectCommand({
        Bucket: getBucket(),
        Key: objectKey,
        ContentType: normalizedType,
        CacheControl: headers['Cache-Control'],
      }),
      { expiresIn: PRESIGN_PUT_EXPIRES_SECONDS },
    );

    return {
      objectKey,
      uploadUrl,
      expiresIn: PRESIGN_PUT_EXPIRES_SECONDS,
      headers,
    };
  }

  async function verifyUploadedObject(objectKey, expectedProductId = null) {
    const prefix = getPrefix();
    if (!isOwnedProductKey(objectKey, expectedProductId, prefix)) {
      throw new AppError(400, 'INVALID_OBJECT_KEY', 'Đường dẫn object_key không hợp lệ.');
    }

    let head;
    try {
      head = await getClient().send(
        new HeadObjectCommand({
          Bucket: getBucket(),
          Key: objectKey,
        }),
      );
    } catch (err) {
      const code = err?.$metadata?.httpStatusCode;
      if (code === 404 || err?.name === 'NotFound' || err?.Code === 'NotFound') {
        throw new AppError(400, 'OBJECT_NOT_FOUND', 'Không tìm thấy tệp ảnh trên kho lưu trữ R2.');
      }
      throw err;
    }

    const size = Number(head?.ContentLength ?? 0);
    const mime = String(head?.ContentType || '')
      .split(';')[0]
      .trim()
      .toLowerCase();

    if (!Number.isFinite(size) || size <= 0 || size > MAX_PRESIGN_UPLOAD_BYTES) {
      throw new AppError(400, 'INVALID_OBJECT_SIZE', 'Dung lượng tệp đã tải lên không hợp lệ.');
    }

    if (!MIME_TO_EXT[mime]) {
      throw new AppError(
        400,
        'INVALID_OBJECT_TYPE',
        'Content-Type của tệp trên R2 không thuộc JPEG, PNG hoặc WebP.',
      );
    }

    return {
      objectKey,
      contentType: mime,
      contentLength: size,
    };
  }

  async function deleteOwnedObject(objectKey) {
    const prefix = getPrefix();
    if (!isOwnedProductKey(objectKey, null, prefix)) {
      throw new AppError(
        400,
        'INVALID_OBJECT_KEY',
        'Từ chối xóa object_key ngoài phạm vi sản phẩm LUCID_Lite.',
      );
    }

    await getClient().send(
      new DeleteObjectCommand({
        Bucket: getBucket(),
        Key: objectKey,
      }),
    );
    signedGetCache.delete(objectKey);
    return { deleted: true, objectKey };
  }

  return {
    isConfigured,
    isOwnedProductKey: (key, productId = null) => isOwnedProductKey(key, productId, getPrefix()),
    generateProductImageKey: (productId, ext) => generateProductImageKey(productId, ext, getPrefix()),
    uploadProductImage,
    createPresignedUpload,
    verifyUploadedObject,
    deleteOwnedObject,
    resolveImageUrl,
    attachImageUrls,
  };
}

export const defaultR2Service = createR2Service();
