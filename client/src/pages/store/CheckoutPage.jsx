import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  MapPin,
  Plus,
  Ticket,
  Truck,
  CheckCircle2,
  X,
  ShoppingBag,
  AlertCircle,
} from 'lucide-react';
import { customerApi } from '../../api/client.js';
import { useCart } from '../../context/CartContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { LoadingSpinner } from '../../components/LoadingState.jsx';
import ErrorState from '../../components/ErrorState.jsx';
import EmptyState from '../../components/EmptyState.jsx';
import { COD_SHIPPING_FEE, formatVnd, toNumber } from '../../utils/format.js';

export default function CheckoutPage() {
  const { cart, loading: cartLoading, clearLocalCart, refreshCart } = useCart();
  const toast = useToast();
  const navigate = useNavigate();

  const [addresses, setAddresses] = useState([]);
  const [addrTick, setAddrTick] = useState(0);
  const [addrState, setAddrState] = useState({ loadedTick: -1, error: '' });
  const [selectedAddressId, setSelectedAddressId] = useState('');

  // Inline new address form
  const [showNewAddr, setShowNewAddr] = useState(false);
  const [addrForm, setAddrForm] = useState({
    recipient_name: '',
    recipient_phone: '',
    address_text: '',
  });
  const [savingAddr, setSavingAddr] = useState(false);

  // Voucher preview
  const [voucherInput, setVoucherInput] = useState('');
  const [voucherPreview, setVoucherPreview] = useState(null);
  const [voucherError, setVoucherError] = useState('');
  const [checkingVoucher, setCheckingVoucher] = useState(false);

  // Submit lock
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    (async () => {
      try {
        const res = await customerApi.addresses(controller.signal);
        if (cancelled) return;
        const list = Array.isArray(res?.items) ? res.items : [];
        setAddresses(list);
        setAddrState({ loadedTick: addrTick, error: '' });
        if (list.length > 0) {
          setSelectedAddressId((prev) => prev || String(list[0].address_id));
        } else {
          setShowNewAddr(true);
        }
      } catch (err) {
        if (cancelled || err?.name === 'AbortError') return;
        setAddrState({
          loadedTick: addrTick,
          error: err.message || 'Không thể tải sổ địa chỉ.',
        });
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [addrTick]);

  const loadingAddr = addrState.loadedTick !== addrTick;
  const addrError = addrState.error;
  const loadAddresses = () => setAddrTick((n) => n + 1);

  const items = cart.items || [];
  const subtotal = toNumber(cart.subtotal, 0);
  const discountAmount = voucherPreview ? toNumber(voucherPreview.discount_amount, 0) : 0;
  const shippingFee = voucherPreview
    ? toNumber(voucherPreview.shipping_fee, COD_SHIPPING_FEE)
    : COD_SHIPPING_FEE;
  const totalAmount = Math.max(0, subtotal - discountAmount + shippingFee);

  const handleCreateAddress = async (e) => {
    e.preventDefault();
    if (
      !addrForm.recipient_name.trim() ||
      !addrForm.recipient_phone.trim() ||
      !addrForm.address_text.trim()
    ) {
      toast.error('Vui lòng điền đầy đủ họ tên, số điện thoại và địa chỉ giao hàng.');
      return;
    }

    setSavingAddr(true);
    try {
      const res = await customerApi.createAddress({
        recipient_name: addrForm.recipient_name.trim(),
        recipient_phone: addrForm.recipient_phone.trim(),
        address_text: addrForm.address_text.trim(),
      });
      const created = res?.address;
      if (created) {
        setAddresses((prev) => [created, ...prev]);
        setSelectedAddressId(String(created.address_id));
        setAddrForm({ recipient_name: '', recipient_phone: '', address_text: '' });
        setShowNewAddr(false);
        toast.success('Đã lưu địa chỉ giao hàng mới.');
      }
    } catch (err) {
      toast.error(err.message || 'Không thể thêm địa chỉ mới.');
    } finally {
      setSavingAddr(false);
    }
  };

  const handleApplyVoucher = async (e) => {
    e.preventDefault();
    const code = voucherInput.trim().toUpperCase();
    setVoucherError('');
    if (!code) {
      setVoucherPreview(null);
      return;
    }

    setCheckingVoucher(true);
    try {
      const res = await customerApi.previewVoucher(code);
      setVoucherPreview(res);
      setVoucherInput(res?.code || code);
      toast.success(`Áp dụng mã ${res?.code || code} thành công.`);
    } catch (err) {
      setVoucherPreview(null);
      setVoucherError(err.message || 'Mã voucher không hợp lệ hoặc không đủ điều kiện áp dụng.');
    } finally {
      setCheckingVoucher(false);
    }
  };

  const handleRemoveVoucher = () => {
    setVoucherPreview(null);
    setVoucherInput('');
    setVoucherError('');
  };

  const handlePlaceOrder = async () => {
    if (submitting) return;
    setSubmitError('');

    if (!selectedAddressId) {
      setSubmitError('Vui lòng chọn hoặc tạo mới địa chỉ giao hàng.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await customerApi.checkout({
        address_id: String(selectedAddressId),
        voucher_code: voucherPreview?.code || null,
      });
      const orderId = res?.order?.order_id;
      clearLocalCart();
      refreshCart().catch(() => {});
      toast.success(`Đặt hàng COD thành công! Mã đơn #${orderId}.`);
      navigate(orderId ? `/account/orders/${orderId}` : '/account?tab=orders', {
        replace: true,
      });
    } catch (err) {
      setSubmitError(err.message || 'Không thể hoàn tất đặt hàng. Vui lòng kiểm tra lại.');
      toast.error(err.message || 'Đặt hàng thất bại.');
    } finally {
      setSubmitting(false);
    }
  };

  if (cartLoading && items.length === 0) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <LoadingSpinner label="Đang chuẩn bị trang thanh toán..." />
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6 lg:px-8">
        <EmptyState
          icon={ShoppingBag}
          title="Chưa có sản phẩm để thanh toán"
          description="Giỏ hàng của bạn hiện đang trống. Hãy chọn sản phẩm trước khi tiến hành đặt hàng COD."
          action={
            <Link
              to="/products"
              className="bg-ink px-6 py-3 text-xs font-medium tracking-[0.14em] text-canvas uppercase hover:bg-ink/85"
            >
              Khám phá sản phẩm
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div className="lux-enter mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="border-b border-border pb-6">
        <p className="text-[11px] font-medium tracking-[0.2em] text-bronze-text uppercase">
          Thanh toán COD
        </p>
        <h1 className="mt-2 font-serif text-4xl font-medium text-ink">Xác nhận đặt hàng</h1>
      </div>

      <div className="mt-8 grid grid-cols-1 gap-10 lg:grid-cols-12">
        {/* Left column: Address + Voucher + Payment Method */}
        <div className="space-y-8 lg:col-span-7">
          {/* 1. Shipping Address */}
          <section className="border border-border bg-canvas p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle pb-4">
              <div className="flex items-center gap-2">
                <MapPin className="h-4 w-4 text-bronze-text" aria-hidden="true" />
                <h2 className="font-serif text-2xl font-medium text-ink">1. Địa chỉ giao hàng</h2>
              </div>
              <button
                type="button"
                onClick={() => setShowNewAddr((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-medium tracking-[0.12em] text-bronze-text uppercase hover:text-ink"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                {showNewAddr ? 'Đóng biểu mẫu' : 'Thêm địa chỉ mới'}
              </button>
            </div>

            {loadingAddr ? (
              <LoadingSpinner label="Đang tải sổ địa chỉ..." className="py-8" />
            ) : addrError ? (
              <div className="mt-4">
                <ErrorState message={addrError} onRetry={() => loadAddresses()} />
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                {addresses.map((addr) => {
                  const id = String(addr.address_id);
                  const checked = selectedAddressId === id;
                  return (
                    <label
                      key={id}
                      className={`flex cursor-pointer items-start gap-3 border p-4 transition-colors ${
                        checked
                          ? 'border-ink bg-cream/60'
                          : 'border-border bg-canvas hover:border-ink/40'
                      }`}
                    >
                      <input
                        type="radio"
                        name="shipping_address"
                        value={id}
                        checked={checked}
                        onChange={() => setSelectedAddressId(id)}
                        className="mt-1 h-4 w-4 accent-ink"
                      />
                      <div className="min-w-0 flex-1 text-sm">
                        <p className="font-medium text-ink">
                          {addr.recipient_name}{' '}
                          <span className="tabular-nums font-normal text-muted">
                            · {addr.recipient_phone}
                          </span>
                        </p>
                        <p className="mt-1 text-muted-strong">{addr.address_text}</p>
                      </div>
                    </label>
                  );
                })}

                {addresses.length === 0 && !showNewAddr && (
                  <p className="text-sm text-muted-strong">
                    Bạn chưa có địa chỉ giao hàng nào. Hãy thêm địa chỉ mới bên dưới.
                  </p>
                )}
              </div>
            )}

            {/* Inline Add Address Form */}
            {showNewAddr && (
              <form
                onSubmit={handleCreateAddress}
                className="mt-5 space-y-4 border border-border-subtle bg-alabaster p-5"
              >
                <p className="text-xs font-semibold tracking-[0.14em] text-ink uppercase">
                  Địa chỉ nhận hàng mới
                </p>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="checkout-recipient-name"
                      className="mb-1 block text-xs font-medium text-ink"
                    >
                      Họ tên người nhận
                    </label>
                    <input
                      id="checkout-recipient-name"
                      type="text"
                      required
                      value={addrForm.recipient_name}
                      onChange={(e) =>
                        setAddrForm((prev) => ({ ...prev, recipient_name: e.target.value }))
                      }
                      placeholder="Nguyễn Văn A"
                      className="h-10 w-full border border-border bg-canvas px-3 text-sm text-ink focus:border-ink focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="checkout-recipient-phone"
                      className="mb-1 block text-xs font-medium text-ink"
                    >
                      Số điện thoại
                    </label>
                    <input
                      id="checkout-recipient-phone"
                      type="tel"
                      required
                      value={addrForm.recipient_phone}
                      onChange={(e) =>
                        setAddrForm((prev) => ({ ...prev, recipient_phone: e.target.value }))
                      }
                      placeholder="0901234567"
                      className="h-10 w-full border border-border bg-canvas px-3 text-sm text-ink focus:border-ink focus:outline-none"
                    />
                  </div>
                </div>
                <div>
                  <label
                    htmlFor="checkout-address-text"
                    className="mb-1 block text-xs font-medium text-ink"
                  >
                    Địa chỉ chi tiết
                  </label>
                  <textarea
                    id="checkout-address-text"
                    rows={2}
                    required
                    value={addrForm.address_text}
                    onChange={(e) =>
                      setAddrForm((prev) => ({ ...prev, address_text: e.target.value }))
                    }
                    placeholder="Số nhà, tên đường, phường/xã, quận/huyện, tỉnh/thành phố"
                    className="w-full border border-border bg-canvas px-3 py-2 text-sm text-ink focus:border-ink focus:outline-none"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowNewAddr(false)}
                    className="border border-border bg-canvas px-4 py-2 text-xs font-medium tracking-[0.12em] text-ink uppercase"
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
            )}
          </section>

          {/* 2. Voucher */}
          <section className="border border-border bg-canvas p-6">
            <div className="flex items-center gap-2 border-b border-border-subtle pb-4">
              <Ticket className="h-4 w-4 text-bronze-text" aria-hidden="true" />
              <h2 className="font-serif text-2xl font-medium text-ink">2. Mã ưu đãi (Voucher)</h2>
            </div>

            <form onSubmit={handleApplyVoucher} className="mt-4 flex flex-col gap-3 sm:flex-row">
              <label htmlFor="voucher-code-input" className="sr-only">
                Nhập mã voucher
              </label>
              <input
                id="voucher-code-input"
                type="text"
                value={voucherInput}
                onChange={(e) => setVoucherInput(e.target.value.toUpperCase())}
                placeholder="Nhập mã voucher (VD: LUCID50K)"
                className="h-10 flex-1 border border-border bg-canvas px-3.5 text-sm tracking-[0.08em] text-ink uppercase placeholder:normal-case placeholder:tracking-normal focus:border-ink focus:outline-none"
              />
              <button
                type="submit"
                disabled={checkingVoucher || !voucherInput.trim()}
                className="h-10 border border-ink bg-canvas px-6 text-xs font-medium tracking-[0.14em] text-ink uppercase transition-colors hover:bg-ink hover:text-canvas disabled:opacity-40"
              >
                {checkingVoucher ? 'Đang kiểm tra...' : 'Áp dụng'}
              </button>
            </form>

            {voucherPreview && (
              <div className="mt-3 flex items-center justify-between gap-3 border border-success/35 bg-[#eef6f0] px-4 py-3 text-xs text-success">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    Đã áp dụng mã <strong>{voucherPreview.code}</strong> — giảm{' '}
                    <strong className="tabular-nums">
                      {formatVnd(voucherPreview.discount_amount)}
                    </strong>{' '}
                    vào tiền hàng.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleRemoveVoucher}
                  aria-label="Gỡ mã voucher"
                  className="p-0.5 text-success hover:text-ink"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            )}

            {voucherError && (
              <div
                role="alert"
                className="mt-3 flex items-start gap-2 border border-danger/30 bg-[#fdf2f2] px-4 py-3 text-xs text-danger"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{voucherError}</span>
              </div>
            )}
          </section>

          {/* 3. Payment Method */}
          <section className="border border-border bg-canvas p-6">
            <div className="flex items-center gap-2 border-b border-border-subtle pb-4">
              <Truck className="h-4 w-4 text-bronze-text" aria-hidden="true" />
              <h2 className="font-serif text-2xl font-medium text-ink">
                3. Phương thức thanh toán
              </h2>
            </div>
            <div className="mt-4 border border-ink bg-cream/60 p-4">
              <p className="text-sm font-medium text-ink">
                Thanh toán tiền mặt khi nhận hàng (COD)
              </p>
              <p className="mt-1 text-xs leading-relaxed text-muted-strong">
                Phí giao hàng tiêu chuẩn toàn quốc 30.000 ₫ (voucher chỉ giảm trên tiền hàng, không
                giảm phí giao hàng). Đơn hàng sẽ được hoàn tất sau khi giao và xác nhận thu COD.
              </p>
            </div>
          </section>
        </div>

        {/* Right column: Order Summary */}
        <aside className="lg:col-span-5">
          <div className="sticky top-24 border border-border bg-alabaster p-6">
            <h2 className="font-serif text-2xl font-medium text-ink">
              Đơn hàng ({cart.item_count} sản phẩm)
            </h2>

            <ul className="mt-4 max-h-72 divide-y divide-border-subtle overflow-y-auto border-t border-b border-border py-2">
              {items.map((item) => {
                const qty = toNumber(item.quantity, 0);
                const price = toNumber(item.selling_price ?? item.unit_price, 0);
                return (
                  <li key={item.variant_id} className="flex items-start justify-between gap-3 py-3 text-sm">
                    <div className="min-w-0">
                      <p className="font-medium text-ink">{item.product_name}</p>
                      <p className="mt-0.5 text-xs text-muted">
                        {[item.color_name, item.size_code].filter(Boolean).join(' · ')} × {qty}
                      </p>
                    </div>
                    <span className="tabular-nums shrink-0 font-medium text-ink">
                      {formatVnd(price * qty)}
                    </span>
                  </li>
                );
              })}
            </ul>

            <dl className="mt-5 space-y-2.5 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted-strong">Tạm tính tiền hàng</dt>
                <dd className="tabular-nums font-medium text-ink">{formatVnd(subtotal)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-strong">Giảm giá voucher</dt>
                <dd className="tabular-nums font-medium text-success">
                  {discountAmount > 0 ? `- ${formatVnd(discountAmount)}` : '0 ₫'}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-strong">Phí giao hàng COD</dt>
                <dd className="tabular-nums font-medium text-ink">{formatVnd(shippingFee)}</dd>
              </div>
              <div className="flex items-baseline justify-between border-t border-border pt-3">
                <dt className="font-medium text-ink">Tổng thanh toán COD</dt>
                <dd className="tabular-nums text-xl font-semibold text-ink">
                  {formatVnd(totalAmount)}
                </dd>
              </div>
            </dl>

            {submitError && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2 border border-danger/30 bg-[#fdf2f2] px-4 py-3 text-xs text-danger"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{submitError}</span>
              </div>
            )}

            <button
              type="button"
              disabled={submitting || !selectedAddressId}
              onClick={handlePlaceOrder}
              className="mt-6 w-full bg-ink px-6 py-4 text-xs font-medium tracking-[0.18em] text-canvas uppercase transition-colors hover:bg-ink/85 disabled:bg-ink/40"
            >
              {submitting ? 'Đang tạo đơn hàng...' : `Đặt hàng COD · ${formatVnd(totalAmount)}`}
            </button>

            <p className="mt-3 text-center text-[11px] text-muted">
              Bằng việc nhấn đặt hàng, hệ thống sẽ chốt đơn và trừ tồn kho ngay lập tức.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
