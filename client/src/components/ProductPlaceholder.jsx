export default function ProductPlaceholder({ label = 'Chưa có ảnh sản phẩm', compact = false, className = '' }) {
  return (
    <div
      className={`flex h-full w-full flex-col items-center justify-center bg-cream text-muted select-none ${className}`}
      role="img"
      aria-label={label}
    >
      <svg
        viewBox="0 0 120 150"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={compact ? 'h-10 w-10 text-muted/60' : 'h-20 w-16 text-muted/55'}
        aria-hidden="true"
      >
        {/* Minimalist luxury garment hanger + architectural frame */}
        <path
          d="M60 22C60 17.5817 63.5817 14 68 14C72.4183 14 76 17.5817 76 22C76 25.3 74 28.1 71 29.3C67 30.8 60 32.5 60 38"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
        <path
          d="M60 38L24 59C21.8 60.3 22.7 63.6 25.3 63.6H94.7C97.3 63.6 98.2 60.3 96 59L60 38Z"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
        <path
          d="M36 64V128H84V64"
          stroke="currentColor"
          strokeWidth="1.2"
          strokeDasharray="3 3"
        />
        <line x1="48" y1="88" x2="72" y2="88" stroke="#B49B72" strokeWidth="1.3" />
        <line x1="53" y1="96" x2="67" y2="96" stroke="#B49B72" strokeWidth="1.1" />
      </svg>
      {!compact && (
        <span className="mt-3 px-3 text-center text-[10px] font-medium tracking-[0.2em] text-muted uppercase">
          LUCID LITE
        </span>
      )}
    </div>
  );
}
