import { Inbox } from 'lucide-react';

export default function EmptyState({
  icon: Icon = Inbox,
  title = 'Chưa có dữ liệu',
  description = '',
  action = null,
  className = '',
}) {
  return (
    <div
      className={`flex flex-col items-center justify-center border border-border bg-alabaster px-6 py-14 text-center ${className}`}
    >
      <div className="flex h-12 w-12 items-center justify-center border border-border bg-canvas text-muted">
        <Icon className="h-5 w-5" aria-hidden="true" />
      </div>
      <h3 className="mt-4 font-serif text-2xl font-medium text-ink">{title}</h3>
      {description && (
        <p className="mt-2 max-w-md text-sm leading-relaxed text-muted-strong">{description}</p>
      )}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}
