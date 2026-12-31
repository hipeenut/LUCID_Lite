import { describe, expect, it } from 'vitest';
import {
  colorCreateSchema,
  parseBigIntId,
  parseProductSort,
  parseVndInt,
  productCreateSchema,
  registerSchema,
  reviewCreateSchema,
  sanitizePagination,
  validateMagicBytes,
  variantUpdateSchema,
  voucherCreateSchema,
} from '../../src/utils/validators.js';

describe('validateMagicBytes', () => {
  it('accepts valid JPEG, PNG, and WebP magic headers', () => {
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
    const webp = Buffer.from([
      0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20,
    ]);

    expect(validateMagicBytes(jpeg)).toEqual({ mime: 'image/jpeg', ext: 'jpg' });
    expect(validateMagicBytes(png)).toEqual({ mime: 'image/png', ext: 'png' });
    expect(validateMagicBytes(webp)).toEqual({ mime: 'image/webp', ext: 'webp' });
  });

  it('rejects spoofed SVG, HTML, executables, and truncated buffers', () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    const html = Buffer.from('<!DOCTYPE html><html><body>x</body></html>');
    const peExe = Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00, 0x04, 0x00, 0x00, 0x00]);
    const elf = Buffer.from([0x7f, 0x45, 0x4c, 0x46, 0x02, 0x01, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00]);
    const tooShort = Buffer.from([0xff, 0xd8, 0xff]);

    expect(validateMagicBytes(svg)).toBeNull();
    expect(validateMagicBytes(html)).toBeNull();
    expect(validateMagicBytes(peExe)).toBeNull();
    expect(validateMagicBytes(elf)).toBeNull();
    expect(validateMagicBytes(tooShort)).toBeNull();
    expect(validateMagicBytes(null)).toBeNull();
  });
});

describe('parseBigIntId & parseVndInt', () => {
  it('parses valid positive BigInt IDs as canonical strings', () => {
    expect(parseBigIntId('1')).toBe('1');
    expect(parseBigIntId(42)).toBe('42');
    expect(parseBigIntId('9223372036854775807')).toBe('9223372036854775807');
  });

  it('rejects invalid, zero, negative, overflow, or SQLi IDs', () => {
    expect(() => parseBigIntId('0')).toThrow();
    expect(() => parseBigIntId('-5')).toThrow();
    expect(() => parseBigIntId('1; DROP TABLE accounts.users')).toThrow();
    expect(() => parseBigIntId('9223372036854775808')).toThrow();
    expect(() => parseBigIntId('01')).toThrow();
  });

  it('validates exact VND integers', () => {
    expect(parseVndInt(30000)).toBe(30000);
    expect(parseVndInt('450000')).toBe(450000);
    expect(parseVndInt(0, { min: 0 })).toBe(0);
    expect(() => parseVndInt(12.5)).toThrow();
    expect(() => parseVndInt(-100)).toThrow();
    expect(() => parseVndInt(true)).toThrow();
    expect(() => parseVndInt('NaN')).toThrow();
  });
});

describe('sanitizePagination & parseProductSort', () => {
  it('computes safe pagination bounds and rejects out-of-range values', () => {
    expect(sanitizePagination({})).toEqual({ page: 1, limit: 24, offset: 0 });
    expect(sanitizePagination({ page: '3', limit: '10' })).toEqual({ page: 3, limit: 10, offset: 20 });
    expect(() => sanitizePagination({ page: '0' })).toThrow();
    expect(() => sanitizePagination({ limit: '101' })).toThrow();
    expect(() => sanitizePagination({ limit: '-5' })).toThrow();
  });

  it('enforces strict allowlisted sort mapping', () => {
    expect(parseProductSort(undefined).key).toBe('newest');
    expect(parseProductSort('price_asc').orderBySql).toContain('p.min_price ASC');
    expect(parseProductSort('price_desc').orderBySql).toContain('p.min_price DESC');
    expect(() => parseProductSort('min_price; DROP TABLE catalog.products')).toThrow();
  });
});

describe('Zod request schemas', () => {
  it('normalizes register email and validates password length', () => {
    const parsed = registerSchema.parse({
      email: '  USER@Example.COM ',
      password: 'StrongPassword123!',
      full_name: '  Nguyễn Văn A ',
      phone: '',
    });
    expect(parsed.email).toBe('user@example.com');
    expect(parsed.full_name).toBe('Nguyễn Văn A');
    expect(parsed.phone).toBeNull();

    expect(() =>
      registerSchema.parse({
        email: 'bad-email',
        password: 'short',
        full_name: '',
      }),
    ).toThrow();
  });

  it('validates voucher dates, color hex codes, product slugs, variants, and reviews', () => {
    const voucher = voucherCreateSchema.parse({
      code: ' lucid50k ',
      discount_amount: 50000,
      min_order_amount: 300000,
      starts_at: '2026-01-01T00:00:00Z',
      ends_at: '2026-12-31T23:59:59Z',
    });
    expect(voucher.code).toBe('LUCID50K');

    expect(() =>
      voucherCreateSchema.parse({
        code: 'BAD',
        discount_amount: 50000,
        starts_at: '2026-12-31T00:00:00Z',
        ends_at: '2026-01-01T00:00:00Z',
      }),
    ).toThrow();

    expect(colorCreateSchema.parse({ name: 'Đen', hex_code: '#111111' }).hex_code).toBe('#111111');
    expect(() => colorCreateSchema.parse({ name: 'Đen', hex_code: 'black' })).toThrow();

    expect(
      productCreateSchema.parse({
        category_id: '1',
        brand_id: '2',
        name: 'Áo sơ mi Linen',
        slug: 'ao-so-mi-linen',
        gender: 'MEN',
      }).is_active,
    ).toBe(true);
    expect(() =>
      productCreateSchema.parse({
        category_id: '1',
        brand_id: '2',
        name: 'Bad Slug',
        slug: 'Invalid_Slug!',
        gender: 'MEN',
      }),
    ).toThrow();

    expect(variantUpdateSchema.parse({ selling_price: 550000 }).selling_price).toBe(550000);
    expect(() => variantUpdateSchema.parse({})).toThrow();

    expect(reviewCreateSchema.parse({ order_item_id: '9', rating: 5, content: 'Rất đẹp' }).rating).toBe(5);
    expect(() => reviewCreateSchema.parse({ order_item_id: '9', rating: 6 })).toThrow();
  });
});
