import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, AlertCircle } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';

export default function RegisterPage() {
  const { user, register } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    full_name: '',
    email: '',
    phone: '',
    password: '',
    confirm_password: '',
  });
  const [showPw, setShowPw] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (user) {
    return <Navigate to="/account" replace />;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setError('');

    const fullName = form.full_name.trim();
    const email = form.email.trim().toLowerCase();
    const phone = form.phone.trim();

    if (!fullName || !email || !form.password) {
      setError('Vui lòng điền đầy đủ họ tên, email và mật khẩu.');
      return;
    }
    if (form.password.length < 8) {
      setError('Mật khẩu cần tối thiểu 8 ký tự.');
      return;
    }
    if (form.password !== form.confirm_password) {
      setError('Mật khẩu xác nhận không khớp.');
      return;
    }

    setSubmitting(true);
    try {
      await register({
        full_name: fullName,
        email,
        phone: phone || undefined,
        password: form.password,
      });
      toast.success('Đăng ký tài khoản thành công! Chào mừng bạn đến với LUCID Lite.');
      navigate('/', { replace: true });
    } catch (err) {
      setError(err.message || 'Không thể đăng ký tài khoản. Vui lòng kiểm tra thông tin.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="lux-enter mx-auto max-w-md px-4 py-12 sm:px-6 sm:py-16">
      <div className="border border-border bg-canvas p-7 sm:p-9">
        <div className="text-center">
          <p className="text-[11px] font-medium tracking-[0.22em] text-bronze-text uppercase">
            Khách hàng mới
          </p>
          <h1 className="mt-2 font-serif text-4xl font-medium text-ink">Tạo tài khoản</h1>
          <p className="mt-2 text-sm text-muted">
            Lưu sổ địa chỉ, đặt đơn COD nhanh chóng và theo dõi hành trình giao hàng.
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

        <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
          <div>
            <label htmlFor="reg-fullname" className="mb-1.5 block text-xs font-medium text-ink">
              Họ và tên <span className="text-danger">*</span>
            </label>
            <input
              id="reg-fullname"
              type="text"
              autoComplete="name"
              required
              value={form.full_name}
              onChange={(e) => setForm((p) => ({ ...p, full_name: e.target.value }))}
              placeholder="Nguyễn Minh Anh"
              className="h-11 w-full border border-border bg-canvas px-3.5 text-sm text-ink placeholder:text-muted/60 focus:border-ink focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="reg-email" className="mb-1.5 block text-xs font-medium text-ink">
              Email <span className="text-danger">*</span>
            </label>
            <input
              id="reg-email"
              type="email"
              autoComplete="email"
              required
              value={form.email}
              onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
              placeholder="name@example.com"
              className="h-11 w-full border border-border bg-canvas px-3.5 text-sm text-ink placeholder:text-muted/60 focus:border-ink focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="reg-phone" className="mb-1.5 block text-xs font-medium text-ink">
              Số điện thoại (tùy chọn)
            </label>
            <input
              id="reg-phone"
              type="tel"
              autoComplete="tel"
              value={form.phone}
              onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
              placeholder="0901234567"
              className="h-11 w-full border border-border bg-canvas px-3.5 text-sm text-ink placeholder:text-muted/60 focus:border-ink focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="reg-password" className="mb-1.5 block text-xs font-medium text-ink">
              Mật khẩu (tối thiểu 8 ký tự) <span className="text-danger">*</span>
            </label>
            <div className="relative">
              <input
                id="reg-password"
                type={showPw ? 'text' : 'password'}
                autoComplete="new-password"
                required
                minLength={8}
                value={form.password}
                onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))}
                placeholder="••••••••"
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

          <div>
            <label htmlFor="reg-confirm" className="mb-1.5 block text-xs font-medium text-ink">
              Xác nhận mật khẩu <span className="text-danger">*</span>
            </label>
            <input
              id="reg-confirm"
              type={showPw ? 'text' : 'password'}
              autoComplete="new-password"
              required
              value={form.confirm_password}
              onChange={(e) => setForm((p) => ({ ...p, confirm_password: e.target.value }))}
              placeholder="Nhập lại mật khẩu"
              className="h-11 w-full border border-border bg-canvas px-3.5 text-sm text-ink placeholder:text-muted/60 focus:border-ink focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="mt-2 h-11 w-full bg-ink text-xs font-medium tracking-[0.18em] text-canvas uppercase transition-colors hover:bg-ink/85 disabled:bg-ink/50"
          >
            {submitting ? 'Đang đăng ký...' : 'Đăng ký tài khoản'}
          </button>
        </form>

        <p className="mt-6 border-t border-border-subtle pt-5 text-center text-xs text-muted-strong">
          Đã có tài khoản?{' '}
          <Link
            to="/login"
            className="font-medium text-ink underline underline-offset-4 hover:text-bronze-text"
          >
            Đăng nhập
          </Link>
        </p>
      </div>
    </div>
  );
}
