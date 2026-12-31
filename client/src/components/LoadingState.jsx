export function LoadingSpinner({ label = 'Đang tải dữ liệu...', className = '' }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex flex-col items-center justify-center gap-3 py-16 text-muted ${className}`}
    >
      <span className="h-6 w-6 animate-spin rounded-full border-2 border-border border-t-ink" />
      <p className="text-xs tracking-[0.14em] uppercase">{label}</p>
    </div>
  );
}

export function ProductGridSkeleton({ count = 8 }) {
  return (
    <div
      aria-busy="true"
      aria-label="Đang tải danh sách sản phẩm"
      className="grid grid-cols-2 gap-4 sm:gap-6 lg:grid-cols-4"
    >
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="border border-border-subtle bg-canvas">
          <div className="aspect-[3/4] animate-pulse bg-cream" />
          <div className="space-y-2.5 p-4">
            <div className="h-2.5 w-1/3 animate-pulse bg-border-subtle" />
            <div className="h-4 w-5/6 animate-pulse bg-border-subtle" />
            <div className="h-3.5 w-1/2 animate-pulse bg-border-subtle" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function TableSkeleton({ rows = 5, cols = 5 }) {
  return (
    <div aria-busy="true" aria-label="Đang tải bảng dữ liệu" className="w-full border border-border bg-canvas">
      <div className="border-b border-border bg-alabaster px-4 py-3">
        <div className="h-3 w-40 animate-pulse bg-border" />
      </div>
      <div className="divide-y divide-border-subtle">
        {Array.from({ length: rows }).map((_, r) => (
          <div key={r} className="grid gap-4 px-4 py-3.5" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
            {Array.from({ length: cols }).map((__, c) => (
              <div key={c} className="h-3.5 animate-pulse bg-cream" />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export default LoadingSpinner;
