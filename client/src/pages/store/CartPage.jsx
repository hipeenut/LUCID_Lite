import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Minus, Plus, Trash2, ShoppingBag, AlertTriangle, ArrowRight } from 'lucide-react';
import { useCart } from '../../context/CartContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import ProductPlaceholder from '../../components/ProductPlaceholder.jsx';
import { LoadingSpinner } from '../../components/LoadingState.jsx';
import EmptyState from '../../components/EmptyState.jsx';
import { COD_SHIPPING_FEE, formatVnd, toNumber } from '../../utils/format.js';

export default function CartPage() {
  const { cart, loading, upsertItem, removeItem } = useCart();
  const toast = useToast();
  const [busyId, setBusyId] = useState(null);
  const [failedImages, setFailedImages] = useState({});

  const items = cart.items || [];
  const subtotal = toNumber(cart.subtotal, 0);

  const hasStockIssue = items.some((item) => {
    const stock = toNumber(item.stock_quantity, 0);
    const qty = toNumber(item.quantity, 0);
    const inactive =
      item.is_available === false ||
      item.is_active === false ||
      item.variant_active === false ||
      item.product_active === false;
    return inactive || stock <= 0 || qty > stock;
  });

  const handleQtyChange = async (variantId, nextQty) => {
    setBusyId(String(variantId));
    try {
      if (nextQty <= 0) {
        await removeItem(variantId);
        toast.info('Đã xóa sản phẩm khỏi giỏ hàng.');
      } else {
        await upsertItem(variantId, nextQty);
      }
    } catch (err) {
      toast.error(err.message || 'Không thể cập nhật số lượng.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRemove = async (variantId) => {
    setBusyId(String(variantId));
    try {
      await removeItem(variantId);
      toast.info('Đã xóa sản phẩm khỏi giỏ hàng.');
    } catch (err) {
      toast.error(err.message || 'Không thể xóa sản phẩm khỏi giỏ hàng.');
    } finally {
      setBusyId(null);
    }
  };

  if (loading && items.length === 0) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <LoadingSpinner label="Đang tải giỏ hàng..." />
      </div>
    );
  }

  return (
    <div className="lux-enter mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="border-b border-border pb-6">
        <p className="text-[11px] font-medium tracking-[0.2em] text-bronze-text uppercase">
          Giỏ hàng của bạn
        </p>
        <div className="mt-2 flex flex-wrap items-end justify-between gap-2">
          <h1 className="font-serif text-4xl font-medium text-ink">Giỏ hàng</h1>
          <p className="tabular-nums text-xs tracking-[0.12em] text-muted uppercase">
            {cart.item_count} sản phẩm
          </p>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="mt-10">
          <EmptyState
            icon={ShoppingBag}
            title="Giỏ hàng đang trống"
            description="Hãy khám phá các thiết kế tối giản của LUCID Lite và chọn sản phẩm phù hợp."
            action={
              <Link
                to="/products"
                className="inline-flex items-center gap-2 bg-ink px-6 py-3 text-xs font-medium tracking-[0.14em] text-canvas uppercase hover:bg-ink/85"
              >
                Tiếp tục mua sắm
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            }
          />
        </div>
      ) : (
        <div className="mt-8 grid grid-cols-1 gap-10 lg:grid-cols-12">
          {/* Line Items */}
          <div className="divide-y divide-border border-t border-b border-border lg:col-span-8">
            {items.map((item) => {
              const variantId = String(item.variant_id);
              const stock = toNumber(item.stock_quantity, 0);
              const qty = toNumber(item.quantity, 0);
              const unitPrice = toNumber(item.selling_price ?? item.unit_price, 0);
              const lineTotal = toNumber(item.line_total, unitPrice * qty);
              const isBusy = busyId === variantId;
              const imgUrl = item.primary_image_url || item.image_url || null;
              const imgBroken = Boolean(failedImages[variantId]);
              const inactive =
                item.is_available === false ||
                item.is_active === false ||
                item.variant_active === false ||
                item.product_active === false;
              const exceedsStock = !inactive && (stock <= 0 || qty > stock);

              return (
                <div key={variantId} className="flex gap-4 py-6 sm:gap-6">
                  <Link
                    to={`/products/${encodeURIComponent(item.slug || item.product_id)}`}
                    className="h-28 w-22 shrink-0 overflow-hidden border border-border-subtle bg-cream sm:h-32 sm:w-24"
                  >
                    {imgUrl && !imgBroken ? (
                      <img
                        src={imgUrl}
                        alt={item.product_name}
                        onError={() =>
                          setFailedImages((prev) => ({ ...prev, [variantId]: true }))
                        }
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <ProductPlaceholder compact />
                    )}
                  </Link>

                  <div className="flex min-w-0 flex-1 flex-col justify-between">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <Link
                          to={`/products/${encodeURIComponent(item.slug || item.product_id)}`}
                          className="font-serif text-xl font-medium text-ink transition-colors hover:text-bronze-text"
                        >
                          {item.product_name}
                        </Link>
                        <p className="mt-1 text-xs text-muted">
                          {[item.color_name, item.size_code, item.sku].filter(Boolean).join(' · ')}
                        </p>
                      </div>
                      <p className="tabular-nums shrink-0 text-sm font-medium text-ink">
                        {formatVnd(lineTotal)}
                      </p>
                    </div>

                    {(inactive || exceedsStock) && (
                      <div className="mt-3 flex items-center gap-2 border border-danger/30 bg-[#fdf2f2] px-3 py-2 text-xs text-danger">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>
                          {inactive
                            ? 'SKU này hiện đã ngừng kinh doanh. Vui lòng xóa khỏi giỏ.'
                            : stock <= 0
                              ? 'SKU này vừa hết hàng. Vui lòng xóa khỏi giỏ trước khi đặt.'
                              : `Số lượng vượt tồn kho hiện tại (chỉ còn ${stock}). Vui lòng giảm số lượng.`}
                        </span>
                      </div>
                    )}

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="inline-flex h-9 items-center border border-border bg-canvas">
                          <button
                            type="button"
                            disabled={isBusy}
                            aria-label={`Giảm số lượng ${item.product_name}`}
                            onClick={() => handleQtyChange(variantId, qty - 1)}
                            className="flex h-full w-8 items-center justify-center text-ink hover:bg-alabaster disabled:opacity-40"
                          >
                            <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <span className="tabular-nums w-9 text-center text-xs font-medium text-ink">
                            {qty}
                          </span>
                          <button
                            type="button"
                            disabled={isBusy || inactive || qty >= stock}
                            aria-label={`Tăng số lượng ${item.product_name}`}
                            onClick={() => handleQtyChange(variantId, qty + 1)}
                            className="flex h-full w-8 items-center justify-center text-ink hover:bg-alabaster disabled:opacity-40"
                          >
                            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                        <span className="tabular-nums text-xs text-muted">
                          {formatVnd(unitPrice)} / sp · Tồn: {stock}
                        </span>
                      </div>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleRemove(variantId)}
                        className="inline-flex items-center gap-1.5 text-xs text-muted transition-colors hover:text-danger disabled:opacity-40"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Xóa
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Summary Sidebar */}
          <aside className="lg:col-span-4">
            <div className="sticky top-24 border border-border bg-alabaster p-6">
              <h2 className="font-serif text-2xl font-medium text-ink">Tóm tắt đơn hàng</h2>

              <dl className="mt-5 space-y-3 border-t border-border pt-4 text-sm">
                <div className="flex items-center justify-between">
                  <dt className="text-muted-strong">Tạm tính tiền hàng</dt>
                  <dd className="tabular-nums font-medium text-ink">{formatVnd(subtotal)}</dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-muted-strong">Phí giao hàng COD</dt>
                  <dd className="tabular-nums font-medium text-ink">
                    {formatVnd(COD_SHIPPING_FEE)}
                  </dd>
                </div>
                <div className="flex items-baseline justify-between border-t border-border pt-3">
                  <dt className="font-medium text-ink">Dự kiến thanh toán</dt>
                  <dd className="tabular-nums text-lg font-semibold text-ink">
                    {formatVnd(subtotal + COD_SHIPPING_FEE)}
                  </dd>
                </div>
              </dl>

              <p className="mt-3 text-xs leading-relaxed text-muted">
                Bạn có thể nhập mã voucher ưu đãi và chọn địa chỉ nhận hàng ở bước thanh toán tiếp
                theo.
              </p>

              {hasStockIssue ? (
                <div className="mt-5 border border-danger/30 bg-[#fdf2f2] px-4 py-3 text-xs text-danger">
                  Vui lòng xử lý các sản phẩm vượt tồn kho hoặc ngừng bán trước khi đặt hàng.
                </div>
              ) : (
                <Link
                  to="/checkout"
                  className="mt-6 flex w-full items-center justify-center gap-2 bg-ink px-6 py-3.5 text-xs font-medium tracking-[0.16em] text-canvas uppercase transition-colors hover:bg-ink/85"
                >
                  Tiến hành đặt hàng COD
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              )}

              <Link
                to="/products"
                className="mt-3 block w-full border border-border bg-canvas py-2.5 text-center text-xs font-medium tracking-[0.12em] text-ink uppercase transition-colors hover:bg-cream"
              >
                Tiếp tục chọn thêm
              </Link>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
