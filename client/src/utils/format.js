const vndFormatter = new Intl.NumberFormat('vi-VN', {
  maximumFractionDigits: 0,
});

const dateFormatter = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: 'Asia/Ho_Chi_Minh',
});

const dateTimeFormatter = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Asia/Ho_Chi_Minh',
});

export function toNumber(value, fallback = 0) {
  if (value === null || value === undefined || value === '') return fallback;
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

export function formatVnd(amount) {
  if (amount === null || amount === undefined || amount === '') return '—';
  const num = Number(amount);
  if (!Number.isFinite(num)) return '—';
  return `${vndFormatter.format(Math.round(num))} ₫`;
}

export function formatPriceRange(minPrice, maxPrice) {
  if (minPrice === null || minPrice === undefined) return 'Chưa có giá';
  const min = toNumber(minPrice, NaN);
  const max = maxPrice === null || maxPrice === undefined ? min : toNumber(maxPrice, min);
  if (!Number.isFinite(min)) return 'Chưa có giá';
  if (!Number.isFinite(max) || min === max) {
    return formatVnd(min);
  }
  return `${formatVnd(min)} – ${formatVnd(max)}`;
}

export function formatDate(iso) {
  if (!iso) return '—';
  const date = typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(iso)
    ? new Date(`${iso}T00:00:00+07:00`)
    : new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return dateFormatter.format(date);
}

export function formatDateTime(iso) {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return dateTimeFormatter.format(date);
}

export function formatShortDate(iso) {
  if (!iso) return '';
  if (typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    const [, m, d] = iso.split('-');
    return `${d}/${m}`;
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(date);
}

export function toLocalDateInputValue(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).formatToParts(date);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${map.year}-${map.month}-${map.day}`;
}

export function toDateTimeLocalValue(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function slugifyText(input) {
  if (!input) return '';
  return String(input)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export const ORDER_STATUS_META = {
  PENDING: {
    label: 'Chờ xác nhận',
    shortLabel: 'Chờ duyệt',
    badgeClass: 'bg-cream text-bronze-text border-bronze/50',
    dotClass: 'bg-bronze-text',
  },
  CONFIRMED: {
    label: 'Đã xác nhận',
    shortLabel: 'Đã xác nhận',
    badgeClass: 'bg-alabaster text-ink border-ink/30',
    dotClass: 'bg-ink',
  },
  SHIPPING: {
    label: 'Đang giao hàng',
    shortLabel: 'Đang giao',
    badgeClass: 'bg-[#f4efe4] text-[#6d4c1d] border-[#c8ae82]',
    dotClass: 'bg-[#8a652d]',
  },
  COMPLETED: {
    label: 'Hoàn thành (Đã thu COD)',
    shortLabel: 'Hoàn thành',
    badgeClass: 'bg-[#eef6f0] text-success border-[#b7dfc2]',
    dotClass: 'bg-success',
  },
  CANCELLED: {
    label: 'Đã hủy',
    shortLabel: 'Đã hủy',
    badgeClass: 'bg-[#fdf2f2] text-danger border-[#efc7c7]',
    dotClass: 'bg-danger',
  },
};

export const RECEIPT_STATUS_META = {
  DRAFT: {
    label: 'Nháp (DRAFT)',
    badgeClass: 'bg-cream text-bronze-text border-bronze/50',
    dotClass: 'bg-bronze-text',
  },
  POSTED: {
    label: 'Đã chốt sổ (POSTED)',
    badgeClass: 'bg-[#eef6f0] text-success border-[#b7dfc2]',
    dotClass: 'bg-success',
  },
};

export const GENDER_LABELS = {
  MEN: 'Nam',
  WOMEN: 'Nữ',
  UNISEX: 'Unisex',
};

export const ROLE_LABELS = {
  ADMIN: 'Quản trị viên',
  STAFF: 'Nhân viên',
  CUSTOMER: 'Khách hàng',
};

export const COD_SHIPPING_FEE = 30000;
