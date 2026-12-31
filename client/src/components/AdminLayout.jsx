import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Package,
  ShoppingBag,
  Ticket,
  Warehouse,
  Users,
  ArrowLeft,
  Menu,
  X,
  LogOut,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { ROLE_LABELS } from '../utils/format.js';

export default function AdminLayout() {
  const { user, logout } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const navItems = [
    { to: '/admin', label: 'Tổng quan', icon: BarChart3, end: true },
    { to: '/admin/products', label: 'Sản phẩm & Kho ảnh', icon: Package },
    { to: '/admin/orders', label: 'Đơn hàng', icon: ShoppingBag },
    { to: '/admin/vouchers', label: 'Voucher', icon: Ticket },
    { to: '/admin/warehouse', label: 'Kho & Phiếu nhập', icon: Warehouse },
    ...(user?.role === 'ADMIN'
      ? [{ to: '/admin/users', label: 'Tài khoản', icon: Users }]
      : []),
  ];

  const handleLogout = async () => {
    await logout();
    toast.info('Đã đăng xuất khỏi cổng quản trị.');
    navigate('/login');
  };

  const renderNavLinks = (onSelect) => (
    <nav aria-label="Điều hướng quản trị" className="flex-1 space-y-1 px-3 py-4">
      {navItems.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={onSelect}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3.5 py-2.5 text-xs font-medium tracking-[0.08em] uppercase transition-colors ${
                isActive
                  ? 'bg-ink text-canvas'
                  : 'text-muted-strong hover:bg-cream hover:text-ink'
              }`
            }
          >
            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="truncate">{item.label}</span>
          </NavLink>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-alabaster text-ink">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-border bg-canvas lg:flex">
        <div className="flex h-16 items-center justify-between border-b border-border px-6">
          <Link
            to="/admin"
            className="font-serif text-xl font-semibold tracking-[0.2em] text-ink uppercase"
          >
            LUCID <span className="font-sans text-[10px] text-bronze-text">ADMIN</span>
          </Link>
        </div>

        {renderNavLinks()}

        <div className="border-t border-border p-4">
          <div className="mb-3 border border-border-subtle bg-alabaster px-3 py-2.5">
            <p className="truncate text-xs font-medium text-ink">{user?.full_name}</p>
            <p className="mt-0.5 text-[11px] tracking-[0.12em] text-bronze-text uppercase">
              {ROLE_LABELS[user?.role] || user?.role}
            </p>
          </div>
          <div className="space-y-1.5">
            <Link
              to="/"
              className="flex items-center gap-2 border border-border bg-canvas px-3 py-2 text-xs font-medium text-ink transition-colors hover:bg-cream"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Về cửa hàng
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              className="flex w-full items-center gap-2 border border-border-subtle px-3 py-2 text-xs font-medium text-danger transition-colors hover:bg-[#fdf2f2]"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Đăng xuất
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Menu quản trị"
        >
          <div
            className="fixed inset-0 bg-ink/50"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 flex w-72 max-w-[85vw] flex-col bg-canvas shadow-xl">
            <div className="flex h-16 items-center justify-between border-b border-border px-5">
              <span className="font-serif text-lg font-semibold tracking-[0.2em] uppercase">
                LUCID <span className="font-sans text-[10px] text-bronze-text">ADMIN</span>
              </span>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Đóng menu quản trị"
                className="p-1.5 text-muted hover:text-ink"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            {renderNavLinks(() => setDrawerOpen(false))}
            <div className="space-y-2 border-t border-border p-4">
              <Link
                to="/"
                onClick={() => setDrawerOpen(false)}
                className="flex items-center gap-2 border border-border px-3 py-2 text-xs font-medium text-ink"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Về cửa hàng
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                className="flex w-full items-center gap-2 border border-border-subtle px-3 py-2 text-xs font-medium text-danger"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                Đăng xuất
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main workspace */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-border bg-canvas/95 px-4 backdrop-blur-sm sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Mở menu quản trị"
              className="p-2 text-ink lg:hidden"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <p className="text-[11px] font-medium tracking-[0.18em] text-muted uppercase">
              Hệ thống vận hành · LUCID Lite
            </p>
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden text-xs text-muted sm:inline">{user?.email}</span>
            <Link
              to="/"
              className="border border-border bg-canvas px-3 py-1.5 text-[11px] font-medium tracking-[0.12em] text-ink uppercase transition-colors hover:bg-cream"
            >
              Storefront
            </Link>
          </div>
        </header>

        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-7xl">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
