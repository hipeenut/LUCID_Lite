import { Link, Navigate, useLocation } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { LoadingSpinner } from './LoadingState.jsx';

export default function ProtectedRoute({ allowedRoles = null, children }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-12">
        <LoadingSpinner label="Đang kiểm tra phiên đăng nhập..." />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  if (Array.isArray(allowedRoles) && allowedRoles.length > 0 && !allowedRoles.includes(user.role)) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center border border-danger/30 bg-[#fffafa] text-danger">
          <ShieldAlert className="h-5 w-5" aria-hidden="true" />
        </div>
        <p className="mt-4 text-[11px] font-medium tracking-[0.18em] text-bronze-text uppercase">
          403 · Không đủ quyền truy cập
        </p>
        <h1 className="mt-2 font-serif text-3xl font-medium text-ink">
          Tài khoản không thuộc phân quyền của trang này
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-muted-strong">
          Tài khoản hiện tại có vai trò <strong className="text-ink">{user.role}</strong>. Quyền truy
          cập luôn được xác thực trực tiếp trên máy chủ.
        </p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <Link
            to="/"
            className="bg-ink px-5 py-2.5 text-xs font-medium tracking-[0.14em] text-canvas uppercase transition-colors hover:bg-ink/85"
          >
            Về trang chủ
          </Link>
          {(user.role === 'ADMIN' || user.role === 'STAFF') && (
            <Link
              to="/admin"
              className="border border-border px-5 py-2.5 text-xs font-medium tracking-[0.14em] text-ink uppercase transition-colors hover:bg-alabaster"
            >
              Vào quản trị
            </Link>
          )}
        </div>
      </div>
    );
  }

  return children;
}
