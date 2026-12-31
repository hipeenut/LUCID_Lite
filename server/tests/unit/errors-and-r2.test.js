import { describe, expect, it, vi } from 'vitest';
import { buildSslConfig } from '../../src/db/pool.js';
import {
  createR2Service,
  generateProductImageKey,
  isOwnedProductKey,
} from '../../src/services/r2.service.js';
import { mapPgError } from '../../src/utils/errors.js';

describe('mapPgError PostgreSQL SQLSTATE mapping', () => {
  it('maps 22023 and 22P02 to 400 Bad Request with localized message', () => {
    const err1 = mapPgError({ code: '22023', message: 'Order does not meet the voucher minimum' });
    expect(err1.status).toBe(400);
    expect(err1.message).toContain('tối thiểu');

    const err2 = mapPgError({ code: '22P02', message: 'invalid input syntax for type bigint' });
    expect(err2.status).toBe(400);
    expect(err2.message).not.toContain('bigint');
  });

  it('maps 42501 to 403 Forbidden', () => {
    const err = mapPgError({ code: '42501', message: 'Address not owned by customer' });
    expect(err.status).toBe(403);
    expect(err.code).toBe('FORBIDDEN');
  });

  it('maps 23505 unique violations to 409 Conflict with friendly messages', () => {
    const err = mapPgError({ code: '23505', constraint: 'users_email_key' });
    expect(err.status).toBe(409);
    expect(err.message).toContain('Email');
  });

  it('maps 23503 FK violations to 409 on DELETE and 400 on POST/PATCH', () => {
    expect(mapPgError({ code: '23503' }, { method: 'DELETE' }).status).toBe(409);
    expect(mapPgError({ code: '23503' }, { method: 'POST' }).status).toBe(400);
  });

  it('maps 23514 check violations to 400 and 55000 business rules to 409', () => {
    expect(mapPgError({ code: '23514' }).status).toBe(400);

    const stockErr = mapPgError({ code: '55000', message: 'Insufficient stock for SKU variant 9' });
    expect(stockErr.status).toBe(409);
    expect(stockErr.message).toContain('Tồn kho');

    const receiptErr = mapPgError({ code: '55000', message: 'Posted receipt items are immutable' });
    expect(receiptErr.status).toBe(409);
    expect(receiptErr.message).toContain('POSTED');
  });
});

describe('PostgreSQL TLS configuration guardrails', () => {
  it('enforces rejectUnauthorized: true by default', () => {
    const ssl = buildSslConfig(
      { sslMode: 'verify-full', sslCaCert: '', sslCaPath: '' },
      'postgresql://user:pass@aws-0-eu-west-1.pooler.supabase.com:6543/postgres',
    );
    expect(ssl).toEqual({ rejectUnauthorized: true });
  });

  it('refuses disabling SSL on remote hosts but allows localhost', () => {
    expect(() =>
      buildSslConfig(
        { sslMode: 'disable' },
        'postgresql://user:pass@aws-0-eu-west-1.pooler.supabase.com:6543/postgres',
      ),
    ).toThrow(/Refusing to disable/i);

    expect(
      buildSslConfig({ sslMode: 'disable' }, 'postgresql://user:pass@127.0.0.1:5432/testdb'),
    ).toBe(false);
  });
});

describe('R2 key security & service behavior', () => {
  it('generates prefixed product keys and blocks path traversal / foreign prefixes', () => {
    const key = generateProductImageKey('15', 'webp', 'lucid-lite');
    expect(key).toMatch(/^lucid-lite\/products\/15\/\d+-[0-9a-f-]+\.webp$/);
    expect(isOwnedProductKey(key, '15', 'lucid-lite')).toBe(true);
    expect(isOwnedProductKey(key, '16', 'lucid-lite')).toBe(false);

    expect(isOwnedProductKey('../lucid-lite/products/15/a.jpg', null, 'lucid-lite')).toBe(false);
    expect(isOwnedProductKey('/lucid-lite/products/15/a.jpg', null, 'lucid-lite')).toBe(false);
    expect(isOwnedProductKey('lucid-lite/products/15/../../secret.jpg', null, 'lucid-lite')).toBe(false);
    expect(isOwnedProductKey('other-app/products/15/a.jpg', null, 'lucid-lite')).toBe(false);
    expect(isOwnedProductKey('lucid-lite/products/15/evil.svg', null, 'lucid-lite')).toBe(false);
  });

  it('refuses deleteOwnedObject for keys outside allowed product prefix', async () => {
    const send = vi.fn();
    const r2 = createR2Service({
      client: { send },
      r2Config: {
        bucket: 'lucid-lite-images',
        keyPrefix: 'lucid-lite',
        publicBaseUrl: 'https://cdn.example.com',
      },
    });

    await expect(r2.deleteOwnedObject('legacy-bucket/old-image.jpg')).rejects.toMatchObject({
      status: 400,
      code: 'INVALID_OBJECT_KEY',
    });
    expect(send).not.toHaveBeenCalled();

    const validKey = 'lucid-lite/products/5/1700000000-abc.jpg';
    send.mockResolvedValue({});
    const res = await r2.deleteOwnedObject(validKey);
    expect(res).toEqual({ deleted: true, objectKey: validKey });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('validates magic bytes on uploadProductImage and resolves public base URLs', async () => {
    const send = vi.fn().mockResolvedValue({});
    const r2 = createR2Service({
      client: { send },
      r2Config: {
        bucket: 'lucid-lite-images',
        keyPrefix: 'lucid-lite',
        publicBaseUrl: 'https://cdn.lucid.example',
      },
    });

    const badBuf = Buffer.from('<svg>not-an-image</svg>');
    await expect(r2.uploadProductImage({ productId: '9', buffer: badBuf })).rejects.toMatchObject({
      status: 400,
      code: 'INVALID_IMAGE_FILE',
    });
    expect(send).not.toHaveBeenCalled();

    const jpegBuf = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1]);
    const uploaded = await r2.uploadProductImage({ productId: '9', buffer: jpegBuf });
    expect(uploaded.objectKey).toMatch(/^lucid-lite\/products\/9\/.+\.jpg$/);
    expect(uploaded.contentType).toBe('image/jpeg');
    expect(uploaded.imageUrl).toBe(`https://cdn.lucid.example/${uploaded.objectKey}`);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('verifies uploaded objects via HeadObject and rejects invalid content-type', async () => {
    const send = vi.fn().mockResolvedValue({
      ContentLength: 2048,
      ContentType: 'text/html',
    });
    const r2 = createR2Service({
      client: { send },
      r2Config: { bucket: 'lucid-lite-images', keyPrefix: 'lucid-lite', publicBaseUrl: '' },
    });

    await expect(
      r2.verifyUploadedObject('lucid-lite/products/3/1700-file.png', '3'),
    ).rejects.toMatchObject({
      status: 400,
      code: 'INVALID_OBJECT_TYPE',
    });
  });
});
