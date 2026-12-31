import { ORDER_STATUS_META, RECEIPT_STATUS_META } from '../utils/format.js';

export default function StatusBadge({ status, type = 'order', short = false, className = '' }) {
  if (type === 'active') {
    const active = Boolean(status);
    return (
      <span
        className={`inline-flex items-center gap-1.5 border px-2.5 py-0.5 text-[11px] font-medium tracking-[0.06em] ${
          active
            ? 'border-[#b7dfc2] bg-[#eef6f0] text-success'
            : 'border-border bg-alabaster text-muted'
        } ${className}`}
      >
        <span
          className={`h-1.5 w-1.5 rounded-full ${active ? 'bg-success' : 'bg-muted/60'}`}
          aria-hidden="true"
        />
        {active ? 'Đang hoạt động' : 'Tạm ngưng'}
      </span>
    );
  }

  const map = type === 'receipt' ? RECEIPT_STATUS_META : ORDER_STATUS_META;
  const meta = map[status] || {
    label: status || '—',
    shortLabel: status || '—',
    badgeClass: 'border-border bg-alabaster text-muted-strong',
    dotClass: 'bg-muted',
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 border px-2.5 py-0.5 text-[11px] font-medium tracking-[0.04em] ${meta.badgeClass} ${className}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} aria-hidden="true" />
      {short && meta.shortLabel ? meta.shortLabel : meta.label}
    </span>
  );
}
