import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  User,
  MapPin,
  ShoppingBag,
  Plus,
  Pencil,
  Trash2,
  ArrowRight,
  KeyRound,
  LayoutDashboard,
} from 'lucide-react';
import { authApi, customerApi } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import StatusBadge from '../../components/StatusBadge.jsx';
import { LoadingSpinner } from '../../components/LoadingState.jsx';
import ErrorState from '../../components/ErrorState.jsx';
import EmptyState from '../../components/EmptyState.jsx';
import Modal from '../../components/Modal.jsx';
import ConfirmDialog from '../../components/ConfirmDialog.jsx';
import { formatDateTime, formatVnd, ROLE_LABELS } from '../../utils/format.js';

export default function AccountPage() {
  const { user, setUser } = useAuth();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const isCustomer = user?.role === 'CUSTOMER';
  const requestedTab = searchParams.get('tab') || 'profile';
  const activeTab =
    !isCustomer && (requestedTab === 'addresses' || requestedTab === 'orders')
      ? 'profile'
      : requestedTab;

  const setTab = (tab) => {
    setSearchParams({ tab });
  };

  // Profile state
  const [profileForm, setProfileForm] = useState({
    full_name: user?.full_name || '',
    phone: user?.phone || '',
  });
  const [savingProfile, setSavingProfile] = useState(false);

  // Change password state
  const [pwForm, setPwForm] = useState({
    current_password: '',
    new_password: '',
    confirm_password: '',
  });
  const [savingPw, setSavingPw] = useState(false);

  // Addresses state
  const [addrTick, setAddrTick] = useState(0);
  const [addrState, setAddrState] = useState({ loadedTick: -1, items: [], error: '' });
  const [addrModalOpen, setAddrModalOpen] = useState(false);
  const [editingAddr, setEditingAddr] = useState(null);
  const [addrForm, setAddrForm] = useState({
    recipient_name: '',
    recipient_phone: '',
    address_text: '',
  });
  const [savingAddr, setSavingAddr] = useState(false);
  const [deletingAddr, setDeletingAddr] = useState(null);

  // Orders state
  const [ordersPage, setOrdersPage] = useState(1);
  const [ordersTick, setOrdersTick] = useState(0);
  const ordersReqKey = `${ordersPage}|${ordersTick}`;
  const [ordersState, setOrdersState] = useState({ key: '', items: [], total: 0, error: '' });

  useEffect(() => {
    if (activeTab !== 'addresses' || !isCustomer) return undefined;
    const controller = new AbortController();
    let cancelled = false;

    (async () => {
      try {
        const res = await customerApi.addresses(controller.signal);
        if (!cancelled) {
          setAddrState({
            loadedTick: addrTick,
            items: Array.isArray(res?.items) ? res.items : [],
            error: '',
          });
        }
      } catch (err) {
        if (cancelled || err?.name === 'AbortError') return;
        setAddrState((prev) => ({
          ...prev,
          loadedTick: addrTick,
          error: err.message || 'Không thể tải danh sách địa chỉ.',
        }));
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [activeTab, isCustomer, addrTick]);

  useEffect(() => {
    if (activeTab !== 'orders' || !isCustomer) return undefined;
    const controller = new AbortController();
    let cancelled = false;

    (async () => {
      try {
        const res = await customerApi.orders({ page: ordersPage, limit: 10 }, controller.signal);
        if (!cancelled) {
          setOrdersState({
            key: ordersReqKey,
            items: Array.isArray(res?.items) ? res.items : [],
            total: Number(res?.total ?? 0),
            error: '',
          });
        }
      } catch (err) {
        if (cancelled || err?.name === 'AbortError') return;
        setOrdersState((prev) => ({
          ...prev,
          key: ordersReqKey,
          error: err.message || 'Không thể tải lịch sử đơn hàng.',
        }));
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [activeTab, isCustomer, ordersPage, ordersReqKey]);

  const addresses = addrState.items;
  const addrLoading = activeTab === 'addresses' && addrState.loadedTick !== addrTick;
  const addrError = addrState.error;
  const loadAddresses = () => setAddrTick((n) => n + 1);

  const orders = ordersState.items;
  const ordersTotal = ordersState.total;
  const ordersLoading = activeTab === 'orders' && ordersState.key !== ordersReqKey;
  const ordersError = ordersState.error;
  const loadOrders = () => setOrdersTick((n) => n + 1);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (!profileForm.full_name.trim()) {
      toast.error('Họ và tên không được để trống.');
      return;
    }
    setSavingProfile(true);
    try {
      const res = await authApi.updateMe({
        full_name: profileForm.full_name.trim(),
        phone: profileForm.phone.trim() || null,
      });
      if (res?.user) setUser(res.user);
      toast.success('Đã cập nhật thông tin hồ sơ.');
    } catch (err) {
      toast.error(err.message || 'Không thể cập nhật hồ sơ.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (!pwForm.current_password || !pwForm.new_password) {
      toast.error('Vui lòng nhập mật khẩu hiện tại và mật khẩu mới.');
      return;
    }
    if (pwForm.new_password.length < 8) {
      toast.error('Mật khẩu mới cần tối thiểu 8 ký tự.');
      return;
    }
    if (pwForm.new_password !== pwForm.confirm_password) {
      toast.error('Mật khẩu xác nhận không khớp.');
      return;
    }
    setSavingPw(true);
    try {
      await authApi.changePassword({
        current_password: pwForm.current_password,
        new_password: pwForm.new_password,
      });
      setPwForm({ current_password: '', new_password: '', confirm_password: '' });
      toast.success('Đổi mật khẩu thành công.');
    } catch (err) {
      toast.error(err.message || 'Không thể đổi mật khẩu.');
    } finally {
      setSavingPw(false);
    }
  };

  const openNewAddress = () => {
    setEditingAddr(null);
    setAddrForm({ recipient_name: user?.full_name || '', recipient_phone: user?.phone || '', address_text: '' });
    setAddrModalOpen(true);
  };

  const openEditAddress = (addr) => {
    setEditingAddr(addr);
    setAddrForm({
      recipient_name: addr.recipient_name || '',
      recipient_phone: addr.recipient_phone || '',
      address_text: addr.address_text || '',
    });
    setAddrModalOpen(true);
  };

  const handleSaveAddress = async (e) => {
    e.preventDefault();
    if (
      !addrForm.recipient_name.trim() ||
      !addrForm.recipient_phone.trim() ||
      !addrForm.address_text.trim()
    ) {
      toast.error('Vui lòng nhập đầy đủ thông tin địa chỉ.');
      return;
    }

    setSavingAddr(true);
    try {
      const payload = {
        recipient_name: addrForm.recipient_name.trim(),
        recipient_phone: addrForm.recipient_phone.trim(),
        address_text: addrForm.address_text.trim(),
      };
      if (editingAddr) {
        await customerApi.updateAddress(editingAddr.address_id, payload);
        toast.success('Đã cập nhật địa chỉ giao hàng.');
      } else {
        await customerApi.createAddress(payload);
        toast.success('Đã thêm địa chỉ giao hàng mới.');
      }
      setAddrModalOpen(false);
      await loadAddresses();
    } catch (err) {
      toast.error(err.message || 'Không thể lưu địa chỉ.');
    } finally {
      setSavingAddr(false);
    }
  };

  const handleConfirmDeleteAddress = async () => {
    if (!deletingAddr) return;
    setSavingAddr(true);
    try {
      await customerApi.deleteAddress(deletingAddr.address_id);
      setDeletingAddr(null);
      toast.success('Đã xóa địa chỉ.');
      await loadAddresses();
    } catch (err) {
      toast.error(err.message || 'Không thể xóa địa chỉ.');
    } finally {
      setSavingAddr(false);
    }
  };

  const tabs = [
    { key: 'profile', label: 'Hồ sơ', icon: User },
    ...(isCustomer
      ? [
          { key: 'addresses', label: 'Sổ địa chỉ', icon: MapPin },
          { key: 'orders', label: 'Đơn hàng', icon: ShoppingBag },
        ]
      : []),
  ];

  const totalOrderPages = Math.max(1, Math.ceil(ordersTotal / 10));

  return (
    <div className="lux-enter mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-col justify-between gap-4 border-b border-border pb-6 sm:flex-row sm:items-end">
        <div>
          <p className="text-[11px] font-medium tracking-[0.2em] text-bronze-text uppercase">
            {ROLE_LABELS[user?.role] || user?.role}
          </p>
          <h1 className="mt-2 font-serif text-4xl font-medium text-ink">
            Xin chào, {user?.full_name}
          </h1>
          <p className="mt-1 text-sm text-muted">{user?.email}</p>
        </div>
        {(user?.role === 'ADMIN' || user?.role === 'STAFF') && (
          <Link
            to="/admin"
            className="inline-flex items-center gap-2 bg-ink px-5 py-2.5 text-xs font-medium tracking-[0.14em] text-canvas uppercase hover:bg-ink/85"
          >
            <LayoutDashboard className="h-4 w-4" aria-hidden="true" />
            Vào cổng quản trị
          </Link>
        )}
      </div>

      {/* Tabs */}
      <div className="mt-6 flex flex-wrap gap-2 border-b border-border pb-4" role="tablist">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(tab.key)}
              className={`inline-flex items-center gap-2 border px-4 py-2.5 text-xs font-medium tracking-[0.12em] uppercase transition-colors ${
                active
                  ? 'border-ink bg-ink text-canvas'
                  : 'border-border bg-canvas text-muted-strong hover:border-ink hover:text-ink'
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      <div className="mt-8">
        {activeTab === 'profile' && (
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
            {/* Profile Info */}
            <form onSubmit={handleSaveProfile} className="border border-border bg-canvas p-6">
              <div className="flex items-center gap-2 border-b border-border-subtle pb-4">
                <User className="h-4 w-4 text-bronze-text" aria-hidden="true" />
                <h2 className="font-serif text-2xl font-medium text-ink">Thông tin cá nhân</h2>
              </div>

              <div className="mt-5 space-y-4">
                <div>
                  <label htmlFor="profile-email" className="mb-1.5 block text-xs font-medium text-muted">
                    Email đăng nhập (cố định)
                  </label>
                  <input
                    id="profile-email"
                    type="email"
                    disabled
                    value={user?.email || ''}
                    className="h-10 w-full border border-border-subtle bg-alabaster px-3 text-sm text-muted"
                  />
                </div>
                <div>
                  <label htmlFor="profile-fullname" className="mb-1.5 block text-xs font-medium text-ink">
                    Họ và tên
                  </label>
                  <input
                    id="profile-fullname"
                    type="text"
                    required
                    value={profileForm.full_name}
                    onChange={(e) => setProfileForm((p) => ({ ...p, full_name: e.target.value }))}
                    className="h-10 w-full border border-border bg-canvas px-3 text-sm text-ink focus:border-ink focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="profile-phone" className="mb-1.5 block text-xs font-medium text-ink">
                    Số điện thoại
                  </label>
                  <input
                    id="profile-phone"
                    type="tel"
                    value={profileForm.phone}
                    onChange={(e) => setProfileForm((p) => ({ ...p, phone: e.target.value }))}
                    placeholder="0901234567"
                    className="h-10 w-full border border-border bg-canvas px-3 text-sm text-ink focus:border-ink focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={savingProfile}
                className="mt-6 bg-ink px-6 py-2.5 text-xs font-medium tracking-[0.14em] text-canvas uppercase hover:bg-ink/85 disabled:opacity-50"
              >
                {savingProfile ? 'Đang lưu...' : 'Lưu thay đổi'}
              </button>
            </form>

            {/* Change Password */}
            <form onSubmit={handleChangePassword} className="border border-border bg-canvas p-6">
              <div className="flex items-center gap-2 border-b border-border-subtle pb-4">
                <KeyRound className="h-4 w-4 text-bronze-text" aria-hidden="true" />
                <h2 className="font-serif text-2xl font-medium text-ink">Đổi mật khẩu</h2>
              </div>

              <div className="mt-5 space-y-4">
                <div>
                  <label htmlFor="pw-current" className="mb-1.5 block text-xs font-medium text-ink">
                    Mật khẩu hiện tại
                  </label>
                  <input
                    id="pw-current"
                    type="password"
                    autoComplete="current-password"
                    required
                    value={pwForm.current_password}
                    onChange={(e) => setPwForm((p) => ({ ...p, current_password: e.target.value }))}
                    className="h-10 w-full border border-border bg-canvas px-3 text-sm text-ink focus:border-ink focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="pw-new" className="mb-1.5 block text-xs font-medium text-ink">
                    Mật khẩu mới (tối thiểu 8 ký tự)
                  </label>
                  <input
                    id="pw-new"
                    type="password"
                    autoComplete="new-password"
                    required
                    minLength={8}
                    value={pwForm.new_password}
                    onChange={(e) => setPwForm((p) => ({ ...p, new_password: e.target.value }))}
                    className="h-10 w-full border border-border bg-canvas px-3 text-sm text-ink focus:border-ink focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="pw-confirm" className="mb-1.5 block text-xs font-medium text-ink">
                    Xác nhận mật khẩu mới
                  </label>
                  <input
                    id="pw-confirm"
                    type="password"
                    autoComplete="new-password"
                    required
                    value={pwForm.confirm_password}
                    onChange={(e) => setPwForm((p) => ({ ...p, confirm_password: e.target.value }))}
                    className="h-10 w-full border border-border bg-canvas px-3 text-sm text-ink focus:border-ink focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={savingPw}
                className="mt-6 border border-ink bg-canvas px-6 py-2.5 text-xs font-medium tracking-[0.14em] text-ink uppercase transition-colors hover:bg-ink hover:text-canvas disabled:opacity-50"
              >
                {savingPw ? 'Đang cập nhật...' : 'Cập nhật mật khẩu'}
              </button>
            </form>
          </div>
        )}

        {activeTab === 'addresses' && isCustomer && (
          <div>
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-serif text-2xl font-medium text-ink">Sổ địa chỉ giao hàng</h2>
              <button
                type="button"
                onClick={openNewAddress}
                className="inline-flex items-center gap-2 bg-ink px-4 py-2.5 text-xs font-medium tracking-[0.14em] text-canvas uppercase hover:bg-ink/85"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Thêm địa chỉ mới
              </button>
            </div>

            {addrLoading ? (
              <LoadingSpinner label="Đang tải sổ địa chỉ..." />
            ) : addrError ? (
              <ErrorState message={addrError} onRetry={() => loadAddresses()} />
            ) : addresses.length === 0 ? (
              <EmptyState
                icon={MapPin}
                title="Chưa có địa chỉ giao hàng"
                description="Lưu sẵn địa chỉ nhận hàng để thanh toán COD nhanh chóng hơn."
                action={
                  <button
                    type="button"
                    onClick={openNewAddress}
                    className="bg-ink px-5 py-2.5 text-xs font-medium tracking-[0.14em] text-canvas uppercase"
                  >
                    Thêm địa chỉ đầu tiên
                  </button>
                }
              />
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {addresses.map((addr) => (
                  <div
                    key={addr.address_id}
                    className="flex flex-col justify-between border border-border bg-canvas p-5"
                  >
                    <div>
                      <p className="text-sm font-medium text-ink">{addr.recipient_name}</p>
                      <p className="tabular-nums mt-1 text-xs text-muted">{addr.recipient_phone}</p>
                      <p className="mt-2 text-sm leading-relaxed text-muted-strong">
                        {addr.address_text}
                      </p>
                    </div>
                    <div className="mt-4 flex items-center gap-3 border-t border-border-subtle pt-3">
                      <button
                        type="button"
                        onClick={() => openEditAddress(addr)}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-ink hover:text-bronze-text"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        Chỉnh sửa
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeletingAddr(addr)}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-danger hover:underline"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Xóa
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'orders' && isCustomer && (
          <div>
            <h2 className="mb-6 font-serif text-2xl font-medium text-ink">
              Lịch sử đơn hàng COD ({ordersTotal})
            </h2>

            {ordersLoading ? (
              <LoadingSpinner label="Đang tải đơn hàng..." />
            ) : ordersError ? (
              <ErrorState message={ordersError} onRetry={() => loadOrders(ordersPage)} />
            ) : orders.length === 0 ? (
              <EmptyState
                icon={ShoppingBag}
                title="Bạn chưa có đơn hàng nào"
                description="Khi đặt mua sản phẩm tại LUCID Lite, lịch sử đơn hàng và trạng thái COD sẽ hiển thị tại đây."
                action={
                  <Link
                    to="/products"
                    className="bg-ink px-5 py-2.5 text-xs font-medium tracking-[0.14em] text-canvas uppercase"
                  >
                    Mua sắm ngay
                  </Link>
                }
              />
            ) : (
              <>
                <div className="space-y-3">
                  {orders.map((order) => (
                    <div
                      key={order.order_id}
                      className="flex flex-col justify-between gap-4 border border-border bg-canvas p-5 transition-colors hover:border-ink/40 sm:flex-row sm:items-center"
                    >
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="tabular-nums font-serif text-xl font-medium text-ink">
                            Đơn #{order.order_id}
                          </span>
                          <StatusBadge status={order.status} />
                        </div>
                        <p className="tabular-nums text-xs text-muted">
                          Đặt lúc: {formatDateTime(order.created_at)}
                          {order.total_quantity !== undefined && ` · ${order.total_quantity} sản phẩm`}
                        </p>
                        {order.shipping_address && (
                          <p className="line-clamp-1 text-xs text-muted-strong">
                            Giao đến: {order.recipient_name} — {order.shipping_address}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-5 sm:flex-col sm:items-end">
                        <div className="text-left sm:text-right">
                          <p className="text-[11px] tracking-[0.12em] text-muted uppercase">
                            Tổng thanh toán COD
                          </p>
                          <p className="tabular-nums text-base font-semibold text-ink">
                            {formatVnd(order.total_amount)}
                          </p>
                        </div>
                        <Link
                          to={`/account/orders/${order.order_id}`}
                          className="inline-flex items-center gap-1.5 border border-ink px-4 py-2 text-xs font-medium tracking-[0.12em] text-ink uppercase transition-colors hover:bg-ink hover:text-canvas"
                        >
                          Xem chi tiết
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>

                {totalOrderPages > 1 && (
                  <div className="mt-8 flex items-center justify-center gap-3">
                    <button
                      type="button"
                      disabled={ordersPage <= 1}
                      onClick={() => setOrdersPage((p) => p - 1)}
                      className="border border-border bg-canvas px-4 py-2 text-xs uppercase disabled:opacity-40"
                    >
                      Trang trước
                    </button>
                    <span className="tabular-nums text-xs text-muted">
                      Trang {ordersPage} / {totalOrderPages}
                    </span>
                    <button
                      type="button"
                      disabled={ordersPage >= totalOrderPages}
                      onClick={() => setOrdersPage((p) => p + 1)}
                      className="border border-border bg-canvas px-4 py-2 text-xs uppercase disabled:opacity-40"
                    >
                      Trang sau
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* Address Create / Edit Modal */}
      <Modal
        open={addrModalOpen}
        onClose={() => setAddrModalOpen(false)}
        title={editingAddr ? 'Chỉnh sửa địa chỉ' : 'Thêm địa chỉ mới'}
      >
        <form onSubmit={handleSaveAddress} className="space-y-4">
          <div>
            <label htmlFor="modal-addr-name" className="mb-1 block text-xs font-medium text-ink">
              Họ tên người nhận
            </label>
            <input
              id="modal-addr-name"
              type="text"
              required
              value={addrForm.recipient_name}
              onChange={(e) => setAddrForm((p) => ({ ...p, recipient_name: e.target.value }))}
              className="h-10 w-full border border-border bg-canvas px-3 text-sm text-ink focus:border-ink focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="modal-addr-phone" className="mb-1 block text-xs font-medium text-ink">
              Số điện thoại
            </label>
            <input
              id="modal-addr-phone"
              type="tel"
              required
              value={addrForm.recipient_phone}
              onChange={(e) => setAddrForm((p) => ({ ...p, recipient_phone: e.target.value }))}
              className="h-10 w-full border border-border bg-canvas px-3 text-sm text-ink focus:border-ink focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="modal-addr-text" className="mb-1 block text-xs font-medium text-ink">
              Địa chỉ chi tiết
            </label>
            <textarea
              id="modal-addr-text"
              rows={3}
              required
              value={addrForm.address_text}
              onChange={(e) => setAddrForm((p) => ({ ...p, address_text: e.target.value }))}
              className="w-full border border-border bg-canvas px-3 py-2 text-sm text-ink focus:border-ink focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setAddrModalOpen(false)}
              className="border border-border px-4 py-2 text-xs font-medium tracking-[0.12em] text-ink uppercase"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={savingAddr}
              className="bg-ink px-5 py-2 text-xs font-medium tracking-[0.12em] text-canvas uppercase disabled:opacity-50"
            >
              {savingAddr ? 'Đang lưu...' : 'Lưu địa chỉ'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Confirm Delete Address */}
      <ConfirmDialog
        open={Boolean(deletingAddr)}
        danger
        loading={savingAddr}
        title="Xóa địa chỉ giao hàng"
        message={`Bạn có chắc muốn xóa địa chỉ của ${deletingAddr?.recipient_name || ''}? Các đơn hàng đã đặt trước đây vẫn giữ nguyên địa chỉ chụp lúc đặt đơn.`}
        confirmLabel="Xóa địa chỉ"
        onConfirm={handleConfirmDeleteAddress}
        onCancel={() => setDeletingAddr(null)}
      />
    </div>
  );
}
