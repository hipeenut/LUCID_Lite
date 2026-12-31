import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';

export default function NotFoundPage() {
  return (
    <div className="lux-enter mx-auto flex max-w-2xl flex-col items-center justify-center px-4 py-24 text-center sm:px-6">
      <p className="text-[11px] font-medium tracking-[0.26em] text-bronze-text uppercase">
        Lỗi 404
      </p>
      <h1 className="mt-3 font-serif text-5xl font-medium text-ink sm:text-6xl">
        Không tìm thấy trang
      </h1>
      <p className="mt-4 max-w-md text-sm leading-relaxed text-muted-strong">
        Đường dẫn bạn truy cập không tồn tại hoặc nội dung đã được chuyển đi. Hãy quay lại cửa hàng
        để tiếp tục khám phá LUCID Lite.
      </p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Link
          to="/"
          className="inline-flex items-center gap-2 bg-ink px-6 py-3 text-xs font-medium tracking-[0.14em] text-canvas uppercase hover:bg-ink/85"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Về trang chủ
        </Link>
        <Link
          to="/products"
          className="border border-border bg-canvas px-6 py-3 text-xs font-medium tracking-[0.14em] text-ink uppercase hover:bg-alabaster"
        >
          Xem bộ sưu tập
        </Link>
      </div>
    </div>
  );
}
