import { AlertCircle, RotateCcw } from 'lucide-react';

export default function ErrorState({
  title = 'Không thể tải dữ liệu',
  message = 'Đã xảy ra lỗi khi kết nối tới máy chủ. Vui lòng thử lại.',
  onRetry,
  className = '',
}) {
  return (
    <div
      role="alert"
      className={`border border-danger/30 bg-[#fffafa] px-6 py-8 text-center ${className}`}
    >
      <div className="mx-auto flex h-10 w-10 items-center justify-center border border-danger/25 bg-canvas text-danger">
        <AlertCircle className="h-5 w-5" aria-hidden="true" />
      </div>
      <h2 className="mt-4 font-serif text-xl font-medium text-ink">{title}</h2>
      <p className="mx-auto mt-1.5 max-w-md text-sm text-muted-strong">{message}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-5 inline-flex items-center gap-2 bg-ink px-5 py-2.5 text-xs font-medium tracking-[0.14em] text-canvas uppercase transition-colors hover:bg-ink/85"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          Thử lại
        </button>
      )}
    </div>
  );
}
