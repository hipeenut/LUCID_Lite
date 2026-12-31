import { z } from 'zod';
import { AppError } from './errors.js';

const POSITIVE_BIGINT_RE = /^[1-9]\d{0,18}$/;
const MAX_PG_BIGINT = 9223372036854775807n;
const MAX_VND = 99999999999999; // NUMERIC(14,0)

export function parseBigIntId(value, fieldName = 'id') {
  const str = typeof value === 'bigint' ? value.toString() : String(value ?? '').trim();
  if (!POSITIVE_BIGINT_RE.test(str)) {
    throw new AppError(400, 'INVALID_ID', `Giá trị ${fieldName} không hợp lệ.`);
  }
  const parsed = BigInt(str);
  if (parsed < 1n || parsed > MAX_PG_BIGINT) {
    throw new AppError(400, 'INVALID_ID', `Giá trị ${fieldName} nằm ngoài phạm vi hợp lệ.`);
  }
  return str;
}

export function parseOptionalBigIntId(value, fieldName = 'id') {
  if (value === undefined || value === null || String(value).trim() === '') {
    return null;
  }
  return parseBigIntId(value, fieldName);
}

export function parseVndInt(value, { fieldName = 'amount', min = 0, max = MAX_VND } = {}) {
  if (typeof value === 'boolean' || value === null || value === undefined || value === '') {
    throw new AppError(400, 'INVALID_AMOUNT', `Giá trị ${fieldName} phải là số nguyên VND.`);
  }
  const num = typeof value === 'number' ? value : Number(String(value).trim());
  if (!Number.isSafeInteger(num) || num < min || num > max) {
    throw new AppError(
      400,
      'INVALID_AMOUNT',
      `Giá trị ${fieldName} phải là số nguyên VND trong khoảng ${min}..${max}.`,
    );
  }
  return num;
}

export function sanitizePagination(query = {}, { defaultLimit = 24, maxLimit = 100 } = {}) {
  const rawPage = query.page ?? 1;
  const rawLimit = query.limit ?? defaultLimit;

  const page = Number.parseInt(String(rawPage), 10);
  const limit = Number.parseInt(String(rawLimit), 10);

  if (!Number.isInteger(page) || page < 1 || page > 10000) {
    throw new AppError(400, 'INVALID_PAGINATION', 'Số trang (page) không hợp lệ.');
  }
  if (!Number.isInteger(limit) || limit < 1 || limit > maxLimit) {
    throw new AppError(
      400,
      'INVALID_PAGINATION',
      `Số mục mỗi trang (limit) phải từ 1 đến ${maxLimit}.`,
    );
  }

  return {
    page,
    limit,
    offset: (page - 1) * limit,
  };
}

export const PRODUCT_SORT_SQL = Object.freeze({
  newest: 'p.product_id DESC',
  price_asc: 'p.min_price ASC NULLS LAST, p.product_id DESC',
  price_desc: 'p.min_price DESC NULLS LAST, p.product_id DESC',
});

export function parseProductSort(rawSort) {
  const key = rawSort === undefined || rawSort === null || rawSort === '' ? 'newest' : String(rawSort).trim();
  if (!Object.prototype.hasOwnProperty.call(PRODUCT_SORT_SQL, key)) {
    throw new AppError(400, 'INVALID_SORT', 'Tùy chọn sắp xếp không hợp lệ.');
  }
  return { key, orderBySql: PRODUCT_SORT_SQL[key] };
}

export function validateMagicBytes(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) {
    return null;
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mime: 'image/jpeg', ext: 'jpg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mime: 'image/png', ext: 'png' };
  }

  // WebP: RIFF....WEBP
  if (
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return { mime: 'image/webp', ext: 'webp' };
  }

  return null;
}

// Reusable Zod primitives
export const bigIntIdSchema = z
  .union([z.string(), z.number().int().positive()])
  .transform((val, ctx) => {
    const str = String(val).trim();
    if (!POSITIVE_BIGINT_RE.test(str)) {
      ctx.addIssue({ code: 'custom', message: 'ID không hợp lệ' });
      return z.NEVER;
    }
    const big = BigInt(str);
    if (big < 1n || big > MAX_PG_BIGINT) {
      ctx.addIssue({ code: 'custom', message: 'ID nằm ngoài phạm vi' });
      return z.NEVER;
    }
    return str;
  });

export const vndPositiveSchema = z
  .union([z.number(), z.string()])
  .transform((val, ctx) => {
    const num = typeof val === 'number' ? val : Number(String(val).trim());
    if (!Number.isSafeInteger(num) || num < 1 || num > MAX_VND) {
      ctx.addIssue({ code: 'custom', message: 'Số tiền VND phải là số nguyên dương' });
      return z.NEVER;
    }
    return num;
  });

export const vndNonNegativeSchema = z
  .union([z.number(), z.string()])
  .transform((val, ctx) => {
    const num = typeof val === 'number' ? val : Number(String(val).trim());
    if (!Number.isSafeInteger(num) || num < 0 || num > MAX_VND) {
      ctx.addIssue({ code: 'custom', message: 'Số tiền VND phải là số nguyên >= 0' });
      return z.NEVER;
    }
    return num;
  });

const trimmedNonEmpty = (max = 255) =>
  z
    .string()
    .transform((s) => s.trim())
    .pipe(z.string().min(1, 'Không được để trống').max(max));

const optionalNullableString = (max = 255) =>
  z
    .union([z.string(), z.null()])
    .transform((v) => {
      if (v === null) return null;
      const trimmed = v.trim();
      return trimmed === '' ? null : trimmed;
    })
    .refine((v) => v === null || v.length <= max, {
      message: `Tối đa ${max} ký tự`,
    })
    .optional();

const optionalNullableHex = z
  .union([
    z.string().trim().regex(/^#[0-9A-Fa-f]{6}$/, 'Mã màu phải có dạng #RRGGBB'),
    z.literal(''),
    z.null(),
  ])
  .transform((v) => (v === '' ? null : v))
  .optional();

export const registerSchema = z.object({
  email: z
    .string()
    .transform((s) => s.trim().toLowerCase())
    .pipe(z.string().email('Email không hợp lệ').max(255)),
  password: z.string().min(8, 'Mật khẩu tối thiểu 8 ký tự').max(128, 'Mật khẩu tối đa 128 ký tự'),
  full_name: trimmedNonEmpty(120),
  phone: optionalNullableString(20),
});

export const loginSchema = z.object({
  email: z
    .string()
    .transform((s) => s.trim().toLowerCase())
    .pipe(z.string().email('Email không hợp lệ').max(255)),
  password: z.string().min(1, 'Vui lòng nhập mật khẩu').max(128),
});

export const updateProfileSchema = z
  .object({
    full_name: trimmedNonEmpty(120).optional(),
    phone: optionalNullableString(20),
  })
  .refine((data) => data.full_name !== undefined || data.phone !== undefined, {
    message: 'Cần cung cấp ít nhất một trường để cập nhật.',
  });

export const changePasswordSchema = z.object({
  current_password: z.string().min(1, 'Vui lòng nhập mật khẩu hiện tại').max(128),
  new_password: z
    .string()
    .min(8, 'Mật khẩu mới tối thiểu 8 ký tự')
    .max(128, 'Mật khẩu mới tối đa 128 ký tự'),
});

export const addressCreateSchema = z.object({
  recipient_name: trimmedNonEmpty(120),
  recipient_phone: trimmedNonEmpty(20),
  address_text: trimmedNonEmpty(500),
});

export const addressUpdateSchema = z
  .object({
    recipient_name: trimmedNonEmpty(120).optional(),
    recipient_phone: trimmedNonEmpty(20).optional(),
    address_text: trimmedNonEmpty(500).optional(),
  })
  .refine(
    (d) =>
      d.recipient_name !== undefined ||
      d.recipient_phone !== undefined ||
      d.address_text !== undefined,
    { message: 'Cần cung cấp ít nhất một trường để cập nhật.' },
  );

export const cartUpsertSchema = z.object({
  variant_id: bigIntIdSchema,
  quantity: z.coerce.number().int().min(0, 'Số lượng không được âm').max(999),
});

export const voucherPreviewSchema = z
  .object({
    voucher_code: z.string().optional(),
    code: z.string().optional(),
  })
  .transform((val) => ({
    voucher_code: (val.voucher_code ?? val.code ?? '').trim().toUpperCase(),
  }))
  .refine((val) => val.voucher_code.length > 0, {
    message: 'Vui lòng nhập mã giảm giá.',
  });

export const checkoutSchema = z.object({
  address_id: bigIntIdSchema,
  voucher_code: optionalNullableString(64),
});

export const reviewCreateSchema = z.object({
  order_item_id: bigIntIdSchema,
  rating: z.coerce.number().int().min(1).max(5),
  content: optionalNullableString(2000),
});

export const reviewUpdateSchema = z
  .object({
    rating: z.coerce.number().int().min(1).max(5).optional(),
    content: optionalNullableString(2000),
  })
  .refine((d) => d.rating !== undefined || d.content !== undefined, {
    message: 'Cần cung cấp điểm đánh giá hoặc nội dung.',
  });

export const genderEnum = z.enum(['MEN', 'WOMEN', 'UNISEX']);
export const orderStatusEnum = z.enum([
  'PENDING',
  'CONFIRMED',
  'SHIPPING',
  'COMPLETED',
  'CANCELLED',
]);
export const userRoleEnum = z.enum(['ADMIN', 'STAFF', 'CUSTOMER']);

export const categorySchema = z.object({ name: trimmedNonEmpty(120) });
export const brandSchema = z.object({ name: trimmedNonEmpty(120) });
export const colorCreateSchema = z.object({
  name: trimmedNonEmpty(80),
  hex_code: optionalNullableHex,
});
export const colorUpdateSchema = z
  .object({
    name: trimmedNonEmpty(80).optional(),
    hex_code: optionalNullableHex,
  })
  .refine((d) => d.name !== undefined || d.hex_code !== undefined, {
    message: 'Cần cung cấp ít nhất một trường để cập nhật.',
  });
export const sizeSchema = z.object({ size_code: trimmedNonEmpty(32) });

export const productCreateSchema = z.object({
  category_id: bigIntIdSchema,
  brand_id: bigIntIdSchema,
  name: trimmedNonEmpty(200),
  slug: z
    .string()
    .trim()
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Slug chỉ gồm chữ thường, số và dấu gạch ngang'),
  description: optionalNullableString(5000),
  gender: genderEnum,
  is_active: z.boolean().optional().default(true),
});

export const productUpdateSchema = z
  .object({
    category_id: bigIntIdSchema.optional(),
    brand_id: bigIntIdSchema.optional(),
    name: trimmedNonEmpty(200).optional(),
    slug: z
      .string()
      .trim()
      .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Slug chỉ gồm chữ thường, số và dấu gạch ngang')
      .optional(),
    description: optionalNullableString(5000),
    gender: genderEnum.optional(),
    is_active: z.boolean().optional(),
  })
  .refine((d) => Object.values(d).some((v) => v !== undefined), {
    message: 'Cần cung cấp ít nhất một trường để cập nhật.',
  });

export const variantCreateSchema = z.object({
  color_id: bigIntIdSchema,
  size_id: bigIntIdSchema,
  sku: trimmedNonEmpty(64),
  selling_price: vndPositiveSchema,
  is_active: z.boolean().optional().default(true),
});

export const variantUpdateSchema = z
  .object({
    selling_price: vndPositiveSchema.optional(),
    is_active: z.boolean().optional(),
  })
  .refine((d) => d.selling_price !== undefined || d.is_active !== undefined, {
    message: 'Chỉ được cập nhật giá bán (selling_price) hoặc trạng thái (is_active).',
  });

export const imagePresignSchema = z
  .object({
    content_type: z.string().optional(),
    contentType: z.string().optional(),
    content_length: z.coerce.number().int().optional(),
    contentLength: z.coerce.number().int().optional(),
  })
  .transform((v) => ({
    contentType: (v.content_type ?? v.contentType ?? '').trim().toLowerCase(),
    contentLength: v.content_length ?? v.contentLength,
  }))
  .refine((v) => ['image/jpeg', 'image/png', 'image/webp'].includes(v.contentType), {
    message: 'Định dạng ảnh chỉ hỗ trợ image/jpeg, image/png hoặc image/webp.',
  })
  .refine(
    (v) => Number.isInteger(v.contentLength) && v.contentLength > 0 && v.contentLength <= 5 * 1024 * 1024,
    { message: 'Dung lượng ảnh phải lớn hơn 0 và không vượt quá 5MB.' },
  );

export const imageConfirmSchema = z.object({
  object_key: trimmedNonEmpty(512),
  alt_text: optionalNullableString(255),
  sort_order: z.coerce.number().int().min(0).max(10000).optional().default(0),
});

export const imageUpdateSchema = z
  .object({
    alt_text: optionalNullableString(255),
    sort_order: z.coerce.number().int().min(0).max(10000).optional(),
  })
  .refine((d) => d.alt_text !== undefined || d.sort_order !== undefined, {
    message: 'Cần cung cấp alt_text hoặc sort_order.',
  });

export const orderStatusUpdateSchema = z.object({
  status: orderStatusEnum,
});

export const voucherCreateSchema = z
  .object({
    code: z
      .string()
      .transform((s) => s.trim().toUpperCase())
      .pipe(z.string().regex(/^[A-Z0-9][A-Z0-9_-]*$/, 'Mã voucher chỉ gồm chữ in hoa, số, _, -')),
    discount_amount: vndPositiveSchema,
    min_order_amount: vndNonNegativeSchema.optional().default(0),
    starts_at: z.string().datetime({ offset: true }),
    ends_at: z.string().datetime({ offset: true }),
    is_active: z.boolean().optional().default(true),
  })
  .refine((d) => new Date(d.ends_at).getTime() > new Date(d.starts_at).getTime(), {
    message: 'Thời gian kết thúc phải sau thời gian bắt đầu.',
  });

export const voucherUpdateSchema = z
  .object({
    discount_amount: vndPositiveSchema.optional(),
    min_order_amount: vndNonNegativeSchema.optional(),
    starts_at: z.string().datetime({ offset: true }).optional(),
    ends_at: z.string().datetime({ offset: true }).optional(),
    is_active: z.boolean().optional(),
  })
  .refine((d) => Object.values(d).some((v) => v !== undefined), {
    message: 'Cần cung cấp ít nhất một trường để cập nhật.',
  });

export const supplierCreateSchema = z.object({
  name: trimmedNonEmpty(200),
  phone: optionalNullableString(20),
  email: optionalNullableString(255),
  address_text: optionalNullableString(500),
  is_active: z.boolean().optional().default(true),
});

export const supplierUpdateSchema = z
  .object({
    name: trimmedNonEmpty(200).optional(),
    phone: optionalNullableString(20),
    email: optionalNullableString(255),
    address_text: optionalNullableString(500),
    is_active: z.boolean().optional(),
  })
  .refine((d) => Object.values(d).some((v) => v !== undefined), {
    message: 'Cần cung cấp ít nhất một trường để cập nhật.',
  });

export const receiptCreateSchema = z.object({
  supplier_id: bigIntIdSchema,
  note: optionalNullableString(1000),
});

export const receiptItemUpsertSchema = z.object({
  variant_id: bigIntIdSchema,
  quantity: z.coerce.number().int().min(1, 'Số lượng nhập phải >= 1').max(1000000),
  unit_cost: vndNonNegativeSchema,
});

export const adminUserUpdateSchema = z
  .object({
    role: userRoleEnum.optional(),
    is_active: z.boolean().optional(),
  })
  .refine((d) => d.role !== undefined || d.is_active !== undefined, {
    message: 'Cần cung cấp role hoặc is_active để cập nhật.',
  });

export const isoDateSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày phải có định dạng YYYY-MM-DD');

export function toId(val) {
  return val === null || val === undefined ? null : String(val);
}

export function toInt(val) {
  return val === null || val === undefined ? null : Number(val);
}
