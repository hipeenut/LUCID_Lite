import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  ShoppingBag,
  User,
  Menu,
  X,
  LayoutDashboard,
  LogOut,
  Search,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useCart } from '../context/CartContext.jsx';
import { useToast } from '../context/ToastContext.jsx';

const NAV_ITEMS = [
  { label: 'Trang chủ', to: '/', end: true },
  { label: 'Sản phẩm', to: '/products', end: false },
  { label: 'Nam', to: '/products?gender=MEN', gender: 'MEN' },
  { label: 'Nữ', to: '/products?gender=WOMEN', gender: 'WOMEN' },
  { label: 'Unisex', to: '/products?gender=UNISEX', gender: 'UNISEX' },
];

export default function StoreLayout() {
  const { user, logout } = useAuth();
  const { itemCount } = useCart();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  const isStaffOrAdmin = user?.role === 'ADMIN' || user?.role === 'STAFF';
  const isCustomer = user?.role === 'CUSTOMER';
  const currentGender = new URLSearchParams(location.search).get('gender');

  const isNavActive = (item) => {
    if (item.gender) {
      return location.pathname === '/products' && currentGender === item.gender;
    }
    if (item.to === '/products') {
      return location.pathname === '/products' && !currentGender;
    }
    return location.pathname === item.to;
  };

  const handleLogout = async () => {
    await logout();
    setMobileOpen(false);
    toast.info('Bạn đã đăng xuất khỏi LUCID Lite.');
    navigate('/');
  };

  return (
    <div className="flex min-h-screen flex-col bg-canvas text-ink">
      {/* Subtle Announcement Strip */}
      <div className="border-b border-border-subtle bg-ink px-4 py-2 text-center text-[11px] tracking-[0.16em] text-cream uppercase">
        Miễn phí tư vấn chọn size · Giao hàng toàn quốc COD cố định 30.000 ₫
      </div>

      {/* Sticky Minimalist Header */}
      <header className="sticky top-0 z-40 border-b border-border bg-canvas/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          {/* Mobile menu button */}
          <div className="flex items-center gap-2 lg:hidden">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Mở menu điều hướng"
              className="p-2 text-ink transition-colors hover:text-bronze-text"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          {/* Brand wordmark */}
          <Link
            to="/"
            className="flex items-baseline gap-1.5 font-serif text-xl font-semibold tracking-[0.22em] text-ink uppercase sm:text-2xl"
          >
            <span>LUCID</span>
            <span className="font-sans text-[10px] font-medium tracking-[0.28em] text-bronze-text">
              LITE
            </span>
          </Link>

          {/* Desktop Navigation */}
          <nav aria-label="Điều hướng chính" className="hidden items-center gap-7 lg:flex">
            {NAV_ITEMS.map((item) => {
              const active = isNavActive(item);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`border-b-2 py-1 text-xs font-medium tracking-[0.14em] uppercase transition-colors ${
                    active
                      ? 'border-ink text-ink'
                      : 'border-transparent text-muted-strong hover:text-ink'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          {/* Action Icons */}
          <div className="flex items-center gap-1 sm:gap-2">
            <Link
              to="/products"
              aria-label="Tìm kiếm sản phẩm"
              className="p-2 text-ink transition-colors hover:text-bronze-text"
            >
              <Search className="h-[18px] w-[18px]" aria-hidden="true" />
            </Link>

            {isStaffOrAdmin && (
              <Link
                to="/admin"
                className="hidden items-center gap-1.5 border border-bronze/50 bg-cream px-3 py-1.5 text-[11px] font-medium tracking-[0.12em] text-bronze-text uppercase transition-colors hover:border-ink hover:text-ink sm:inline-flex"
              >
                <LayoutDashboard className="h-3.5 w-3.5" aria-hidden="true" />
                Quản trị
              </Link>
            )}

            {isCustomer && (
              <Link
                to="/cart"
                aria-label={`Giỏ hàng (${itemCount} sản phẩm)`}
                className="relative p-2 text-ink transition-colors hover:text-bronze-text"
              >
                <ShoppingBag className="h-[18px] w-[18px]" aria-hidden="true" />
                {itemCount > 0 && (
                  <span className="tabular-nums absolute top-0.5 right-0.5 flex h-4 min-w-4 items-center justify-center bg-ink px-1 text-[10px] font-medium text-canvas">
                    {itemCount > 99 ? '99+' : itemCount}
                  </span>
                )}
              </Link>
            )}

            {user ? (
              <div className="hidden items-center gap-1 sm:flex">
                <Link
                  to="/account"
                  aria-label="Tài khoản cá nhân"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-ink transition-colors hover:text-bronze-text"
                >
                  <User className="h-4 w-4" aria-hidden="true" />
                  <span className="max-w-[110px] truncate">{user.full_name}</span>
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  aria-label="Đăng xuất"
                  className="p-2 text-muted transition-colors hover:text-danger"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            ) : (
              <div className="hidden items-center gap-2 sm:flex">
                <Link
                  to="/login"
                  className="px-3 py-1.5 text-xs font-medium tracking-[0.12em] text-ink uppercase transition-colors hover:text-bronze-text"
                >
                  Đăng nhập
                </Link>
                <Link
                  to="/register"
                  className="bg-ink px-3.5 py-2 text-[11px] font-medium tracking-[0.14em] text-canvas uppercase transition-colors hover:bg-ink/85"
                >
                  Đăng ký
                </Link>
              </div>
            )}

            {/* Mobile account shortcut */}
            <Link
              to={user ? '/account' : '/login'}
              aria-label={user ? 'Tài khoản cá nhân' : 'Đăng nhập'}
              className="p-2 text-ink transition-colors hover:text-bronze-text sm:hidden"
            >
              <User className="h-[18px] w-[18px]" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </header>

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Menu điều hướng di động"
        >
          <div
            className="fixed inset-0 bg-ink/50"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 flex w-80 max-w-[85vw] flex-col bg-canvas shadow-xl">
            <div className="flex h-16 items-center justify-between border-b border-border px-5">
              <span className="font-serif text-lg font-semibold tracking-[0.2em] uppercase">
                LUCID <span className="font-sans text-[10px] text-bronze-text">LITE</span>
              </span>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Đóng menu"
                className="p-1.5 text-muted hover:text-ink"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <nav className="flex-1 divide-y divide-border-subtle overflow-y-auto px-5 py-4">
              <div className="space-y-1 pb-4">
                {NAV_ITEMS.map((item) => (
                  <Link
                    key={item.to}
                    to={item.to}
                    onClick={() => setMobileOpen(false)}
                    className={`block py-2.5 text-sm font-medium tracking-[0.12em] uppercase ${
                      isNavActive(item) ? 'text-bronze-text' : 'text-ink'
                    }`}
                  >
                    {item.label}
                  </Link>
                ))}
              </div>

              <div className="space-y-2 pt-4">
                {user ? (
                  <>
                    <div className="pb-2">
                      <p className="text-xs font-medium text-ink">{user.full_name}</p>
                      <p className="text-xs text-muted">{user.email}</p>
                    </div>
                    <NavLink
                      to="/account"
                      onClick={() => setMobileOpen(false)}
                      className="block py-2 text-xs font-medium tracking-[0.12em] text-ink uppercase"
                    >
                      Tài khoản &amp; Đơn hàng
                    </NavLink>
                    {isCustomer && (
                      <NavLink
                        to="/cart"
                        onClick={() => setMobileOpen(false)}
                        className="block py-2 text-xs font-medium tracking-[0.12em] text-ink uppercase"
                      >
                        Giỏ hàng ({itemCount})
                      </NavLink>
                    )}
                    {isStaffOrAdmin && (
                      <NavLink
                        to="/admin"
                        onClick={() => setMobileOpen(false)}
                        className="block py-2 text-xs font-medium tracking-[0.12em] text-bronze-text uppercase"
                      >
                        Cổng quản trị
                      </NavLink>
                    )}
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="mt-2 flex w-full items-center justify-center gap-2 border border-border py-2.5 text-xs font-medium tracking-[0.14em] text-danger uppercase"
                    >
                      <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                      Đăng xuất
                    </button>
                  </>
                ) : (
                  <div className="flex flex-col gap-2.5">
                    <Link
                      to="/login"
                      onClick={() => setMobileOpen(false)}
                      className="border border-ink py-2.5 text-center text-xs font-medium tracking-[0.14em] text-ink uppercase"
                    >
                      Đăng nhập
                    </Link>
                    <Link
                      to="/register"
                      onClick={() => setMobileOpen(false)}
                      className="bg-ink py-2.5 text-center text-xs font-medium tracking-[0.14em] text-canvas uppercase"
                    >
                      Đăng ký thành viên
                    </Link>
                  </div>
                )}
              </div>
            </nav>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1">
        <Outlet />
      </main>

      {/* Editorial Luxury Footer */}
      <footer className="mt-20 border-t border-border bg-alabaster">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-10 md:grid-cols-4">
            <div className="md:col-span-2">
              <Link
                to="/"
                className="font-serif text-2xl font-semibold tracking-[0.22em] text-ink uppercase"
              >
                LUCID <span className="font-sans text-[11px] text-bronze-text">LITE</span>
              </Link>
              <p className="mt-4 max-w-md text-sm leading-relaxed text-muted-strong">
                Thời trang tối giản đương đại, đề cao phom dáng chuẩn mực, chất liệu bền bỉ và sự
                minh bạch tuyệt đối trong từng đơn hàng giao thu hộ COD.
              </p>
            </div>

            <div>
              <h2 className="font-sans text-[11px] font-semibold tracking-[0.18em] text-ink uppercase">
                Bộ sưu tập
              </h2>
              <ul className="mt-4 space-y-2.5 text-sm text-muted-strong">
                <li>
                  <Link to="/products" className="transition-colors hover:text-ink">
                    Tất cả sản phẩm
                  </Link>
                </li>
                <li>
                  <Link to="/products?gender=MEN" className="transition-colors hover:text-ink">
                    Thời trang Nam
                  </Link>
                </li>
                <li>
                  <Link to="/products?gender=WOMEN" className="transition-colors hover:text-ink">
                    Thời trang Nữ
                  </Link>
                </li>
                <li>
                  <Link to="/products?gender=UNISEX" className="transition-colors hover:text-ink">
                    Thiết kế Unisex
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <h2 className="font-sans text-[11px] font-semibold tracking-[0.18em] text-ink uppercase">
                Dịch vụ khách hàng
              </h2>
              <ul className="mt-4 space-y-2.5 text-sm text-muted-strong">
                <li>Thanh toán COD toàn quốc (30.000 ₫)</li>
                <li>Kiểm tra trạng thái đơn minh bạch</li>
                <li>
                  <Link to="/account" className="transition-colors hover:text-ink">
                    Quản lý tài khoản &amp; Đơn hàng
                  </Link>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-12 flex flex-col items-start justify-between gap-3 border-t border-border pt-6 text-xs text-muted sm:flex-row sm:items-center">
            <p>© {new Date().getFullYear()} LUCID Lite. All rights reserved.</p>
            <p className="tracking-[0.12em] uppercase">Luxury &amp; Minimalism · VND</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
