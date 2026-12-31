import { describe, expect, it } from 'vitest';
import {
  COD_SHIPPING_FEE,
  formatPriceRange,
  formatVnd,
  GENDER_LABELS,
  ORDER_STATUS_META,
  ROLE_LABELS,
  slugifyText,
} from '../src/utils/format.js';
import { ApiError, buildQueryString } from '../src/api/client.js';

describe('formatVnd & price helpers', () => {
  it('formats integer VND numbers and numeric strings with vi-VN separators', () => {
    expect(formatVnd(350000)).toBe('350.000 ₫');
    expect(formatVnd('1250000')).toBe('1.250.000 ₫');
    expect(formatVnd(0)).toBe('0 ₫');
    expect(formatVnd(null)).toBe('—');
    expect(formatVnd(undefined)).toBe('—');
    expect(formatVnd('not-a-number')).toBe('—');
  });

  it('formats single price and price ranges cleanly', () => {
    expect(formatPriceRange(350000, 350000)).toBe('350.000 ₫');
    expect(formatPriceRange('350000', '590000')).toBe('350.000 ₫ – 590.000 ₫');
    expect(formatPriceRange(null, null)).toBe('Chưa có giá');
  });

  it('defines fixed COD shipping fee as 30000 VND', () => {
    expect(COD_SHIPPING_FEE).toBe(30000);
  });

  it('slugifies Vietnamese product names into valid catalog slugs', () => {
    expect(slugifyText('Áo Sơ Mi Linen Đen Tối Giản')).toBe('ao-so-mi-linen-den-toi-gian');
    expect(slugifyText('  Quần Tây Ống Đứng!  ')).toBe('quan-tay-ong-dung');
  });
});

describe('domain metadata maps', () => {
  it('contains all 5 order statuses with Vietnamese labels', () => {
    expect(Object.keys(ORDER_STATUS_META)).toEqual([
      'PENDING',
      'CONFIRMED',
      'SHIPPING',
      'COMPLETED',
      'CANCELLED',
    ]);
    expect(ORDER_STATUS_META.PENDING.label).toBe('Chờ xác nhận');
    expect(ORDER_STATUS_META.COMPLETED.label).toContain('COD');
    expect(ORDER_STATUS_META.CANCELLED.label).toBe('Đã hủy');
  });

  it('maps genders and roles to Vietnamese labels', () => {
    expect(GENDER_LABELS).toEqual({
      MEN: 'Nam',
      WOMEN: 'Nữ',
      UNISEX: 'Unisex',
    });
    expect(ROLE_LABELS.ADMIN).toBeTruthy();
    expect(ROLE_LABELS.STAFF).toBeTruthy();
    expect(ROLE_LABELS.CUSTOMER).toBeTruthy();
  });
});

describe('ApiError & buildQueryString', () => {
  it('constructs structured ApiError instances', () => {
    const err = new ApiError(409, 'OUT_OF_STOCK', 'Tồn kho không đủ', { variant_id: '12' });
    expect(err).toBeInstanceOf(Error);
    expect(err.name).toBe('ApiError');
    expect(err.status).toBe(409);
    expect(err.code).toBe('OUT_OF_STOCK');
    expect(err.message).toBe('Tồn kho không đủ');
    expect(err.details).toEqual({ variant_id: '12' });
  });

  it('omits empty, null, and undefined query params', () => {
    expect(
      buildQueryString({
        q: 'linen',
        category_id: '',
        brand_id: null,
        gender: 'UNISEX',
        page: 2,
        unused: undefined,
      }),
    ).toBe('?q=linen&gender=UNISEX&page=2');
    expect(buildQueryString({})).toBe('');
  });
});
