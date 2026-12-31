import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, AlertCircle } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';

export default function LoginPage() {
  const { user, login } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (user) {
    const fallback = user.role === 'ADMIN' || user.role === 'STAFF' ? '/admin' : '/account';
    return <Navigate to={fallback} replace />;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setError('');

    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !password) {
      setError('Vui lòng nhập đầy đủ email và mật khẩu.');
      return;
    }

    setSubmitting(true);
    try {
      const signedInUser = await login({ email: normalizedEmail, password });
      toast.success(`Chào mừng ${signedInUser?.full_name || 'bạn'} quay trở lại LUCID Lite.`);
      const fromPath = location.state?.from?.pathname
        ? `${location.state.from.pathname}${location.state.from.search || ''}`
        : signedInUser?.role === 'ADMIN' || signedInUser?.role === 'STAFF'
          ? '/admin'
          : '/';
      navigate(fromPath, { replace: true });
    } catch (err) {
      setError(err.message || 'Email hoặc mật khẩu không chính xác.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="lux-enter mx-auto max-w-md px-4 py-14 sm:px-6 sm:py-20">
      <div className="border border-border bg-canvas p-7 sm:p-9">
        <div className="text-center">
          <p className="text-[11px] font-medium tracking-[0.22em] text-bronze-text uppercase">
            LUCID Lite Member
          </p>
          <h1 className="mt-2 font-serif text-4xl font-medium text-ink">Đăng nhập</h1>
          <p className="mt-2 text-sm text-muted">
            Truy cập giỏ hàng, lịch sử đơn COD hoặc cổng quản trị.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-6 flex items-start gap-2.5 border border-danger/30 bg-[#fdf2f2] px-4 py-3 text-xs text-danger"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-5" noValidate>
          <div>
            <label htmlFor="login-email" className="mb-1.5 block text-xs font-medium text-ink">
              Email
            </label>
            <input
              id="login-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
              className="h-11 w-full border border-border bg-canvas px-3.5 text-sm text-ink placeholder:text-muted/60 focus:border-ink focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="login-password" className="mb-1.5 block text-xs font-medium text-ink">
              Mật khẩu
            </label>
            <div className="relative">
              <input
                id="login-password"
                type={showPw ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Nhập mật khẩu của bạn"
                className="h-11 w-full border border-border bg-canvas pr-11 pl-3.5 text-sm text-ink placeholder:text-muted/60 focus:border-ink focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPw((v) => !v)}
                aria-label={showPw ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                className="absolute top-1/2 right-3 -translate-y-1/2 p-1 text-muted hover:text-ink"
              >
                {showPw ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="h-11 w-full bg-ink text-xs font-medium tracking-[0.18em] text-canvas uppercase transition-colors hover:bg-ink/85 disabled:bg-ink/50"
          >
            {submitting ? 'Đang đăng nhập...' : 'Đăng nhập'}
          </button>
        </form>

        <p className="mt-6 border-t border-border-subtle pt-5 text-center text-xs text-muted-strong">
          Chưa có tài khoản LUCID Lite?{' '}
          <Link
            to="/register"
            className="font-medium text-ink underline underline-offset-4 hover:text-bronze-text"
          >
            Đăng ký ngay
          </Link>
        </p>
      </div>
    </div>
  );
}
