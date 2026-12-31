import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, MapPin, Clock, Star, XCircle } from 'lucide-react';
import { customerApi } from '../../api/client.js';
import { useToast } from '../../context/ToastContext.jsx';
import StatusBadge from '../../components/StatusBadge.jsx';
import { LoadingSpinner } from '../../components/LoadingState.jsx';
import ErrorState from '../../components/ErrorState.jsx';
import ConfirmDialog from '../../components/ConfirmDialog.jsx';
import { formatDateTime, formatVnd, ORDER_STATUS_META, toNumber } from '../../utils/format.js';

function InlineReviewBox({ item, orderStatus, onSaved }) {
  const toast = useToast();

  // Support both nested item.review object or flat review_rating/review_content fields
  const existingReview =
    item.review ||
    (item.review_rating !== undefined && item.review_rating !== null
      ? {
          rating: item.review_rating,
          content: item.review_content,
          created_at: item.review_created_at,
        }
      : null);

  const canCreate = Boolean(item.can_review) && !existingReview && orderStatus === 'COMPLETED';
  const canEdit = Boolean(existingReview) && orderStatus === 'COMPLETED';

  const [openForm, setOpenForm] = useState(false);
  const [rating, setRating] = useState(toNumber(existingReview?.rating, 5));
  const [content, setContent] = useState(existingReview?.content || '');
  const [saving, setSaving] = useState(false);

  if (!canCreate && !existingReview) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (existingReview) {
        await customerApi.updateReview(item.order_item_id, {
          rating: Number(rating),
          content: content.trim(),
        });
        toast.success('Đã cập nhật đánh giá sản phẩm.');
      } else {
        await customerApi.createReview({
          order_item_id: String(item.order_item_id),
          rating: Number(rating),
          content: content.trim(),
        });
        toast.success('Cảm ơn bạn đã gửi đánh giá sản phẩm!');
      }
      setOpenForm(false);
      onSaved?.();
    } catch (err) {
      toast.error(err.message || 'Không thể lưu đánh giá.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mt-3 border-t border-border-subtle pt-3">
      {existingReview && !openForm && (
        <div className="flex flex-wrap items-start justify-between gap-2 bg-alabaster px-3.5 py-2.5 text-xs">
          <div>
            <div className="flex items-center gap-1">
              {Array.from({ length: 5 }).map((_, i) => (
                <Star
                  key={i}
                  className={`h-3.5 w-3.5 ${
                    i < toNumber(existingReview.rating, 5)
                      ? 'fill-bronze-text text-bronze-text'
                      : 'text-border'
                  }`}
                  aria-hidden="true"
                />
              ))}
              <span className="ml-1 font-medium text-ink">Đánh giá của bạn</span>
            </div>
            {existingReview.content && (
              <p className="mt-1 text-muted-strong">{existingReview.content}</p>
            )}
          </div>
          {canEdit && (
            <button
              type="button"
              onClick={() => {
                setRating(toNumber(existingReview.rating, 5));
                setContent(existingReview.content || '');
                setOpenForm(true);
              }}
              className="text-xs font-medium text-bronze-text underline underline-offset-4 hover:text-ink"
            >
              Chỉnh sửa
            </button>
          )}
        </div>
      )}

      {canCreate && !openForm && (
        <button
          type="button"
          onClick={() => setOpenForm(true)}
          className="inline-flex items-center gap-1.5 border border-ink px-3 py-1.5 text-[11px] font-medium tracking-[0.12em] text-ink uppercase hover:bg-ink hover:text-canvas"
        >
          <Star className="h-3.5 w-3.5" aria-hidden="true" />
          Viết đánh giá sản phẩm
        </button>
      )}

      {openForm && (
        <form onSubmit={handleSubmit} className="space-y-3 border border-border bg-alabaster p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-ink">
              {existingReview ? 'Cập nhật đánh giá' : 'Đánh giá sản phẩm đã nhận'}
            </span>
            <div className="flex items-center gap-1" role="radiogroup" aria-label="Chọn số sao">
              {[1, 2, 3, 4, 5].map((starVal) => (
                <button
                  key={starVal}
                  type="button"
                  onClick={() => setRating(starVal)}
                  aria-label={`${starVal} sao`}
                  className="p-0.5"
                >
                  <Star
                    className={`h-5 w-5 ${
                      starVal <= rating
                        ? 'fill-bronze-text text-bronze-text'
                        : 'text-border hover:text-bronze'
                    }`}
                    aria-hidden="true"
                  />
                </button>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor={`review-text-${item.order_item_id}`} className="sr-only">
              Nội dung đánh giá
            </label>
            <textarea
              id={`review-text-${item.order_item_id}`}
              rows={2}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Chia sẻ cảm nhận của bạn về chất liệu, phom dáng, kích cỡ..."
              className="w-full border border-border bg-canvas px-3 py-2 text-xs text-ink focus:border-ink focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setOpenForm(false)}
              className="border border-border bg-canvas px-3 py-1.5 text-[11px] font-medium text-ink uppercase"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={saving}
              className="bg-ink px-4 py-1.5 text-[11px] font-medium tracking-[0.12em] text-canvas uppercase disabled:opacity-50"
            >
              {saving ? 'Đang lưu...' : existingReview ? 'Cập nhật' : 'Gửi đánh giá'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

export default function OrderDetailPage() {
  const { orderId } = useParams();
  const toast = useToast();

  const [reloadTick, setReloadTick] = useState(0);
  const requestKey = `${orderId}|${reloadTick}`;
  const [state, setState] = useState({ key: '', data: null, error: '' });
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    (async () => {
      try {
        const res = await customerApi.orderDetail(orderId, controller.signal);
        if (!cancelled) {
          setState({ key: requestKey, data: res, error: '' });
        }
      } catch (err) {
        if (cancelled || err?.name === 'AbortError') return;
        setState({
          key: requestKey,
          data: null,
          error: err.message || 'Không thể tải thông tin đơn hàng.',
        });
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [orderId, requestKey]);

  const loading = state.key !== requestKey;
  const data = state.data;
  const error = state.error;
  const loadOrder = () => setReloadTick((n) => n + 1);

  const handleCancelOrder = async () => {
    setCancelling(true);
    try {
      const res = await customerApi.cancelOrder(orderId);
      setState((prev) => ({
        ...prev,
        data: prev.data
          ? {
              ...prev.data,
              order: res?.order ? { ...prev.data.order, ...res.order } : prev.data.order,
              history: Array.isArray(res?.history) ? res.history : prev.data.history,
            }
          : prev.data,
      }));
      setCancelOpen(false);
      toast.success(`Đã hủy đơn hàng #${orderId} và hoàn tồn kho.`);
    } catch (err) {
      toast.error(err.message || 'Không thể hủy đơn hàng.');
    } finally {
      setCancelling(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
        <LoadingSpinner label="Đang tải chi tiết đơn hàng..." />
      </div>
    );
  }

  if (error || !data?.order) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6 lg:px-8">
        <ErrorState
          title="Không thể tải đơn hàng"
          message={error || 'Đơn hàng không tồn tại hoặc bạn không có quyền xem.'}
          onRetry={() => loadOrder()}
        />
      </div>
    );
  }

  const { order, items = [], history = [] } = data;
  const canCancel = order.status === 'PENDING' || order.status === 'CONFIRMED';

  return (
    <div className="lux-enter mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
      <Link
        to="/account?tab=orders"
        className="inline-flex items-center gap-1.5 text-xs font-medium tracking-[0.12em] text-muted uppercase hover:text-ink"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        Quay lại lịch sử đơn hàng
      </Link>

      {/* Header */}
      <div className="mt-5 flex flex-col justify-between gap-4 border-b border-border pb-6 sm:flex-row sm:items-end">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="tabular-nums font-serif text-4xl font-medium text-ink">
              Đơn hàng #{order.order_id}
            </h1>
            <StatusBadge status={order.status} />
          </div>
          <p className="tabular-nums mt-2 text-xs text-muted">
            Đặt lúc: {formatDateTime(order.created_at)}
            {order.completed_at && ` · Hoàn thành thu COD: ${formatDateTime(order.completed_at)}`}
          </p>
        </div>

        {canCancel && (
          <button
            type="button"
            onClick={() => setCancelOpen(true)}
            className="inline-flex items-center gap-1.5 border border-danger px-4 py-2 text-xs font-medium tracking-[0.12em] text-danger uppercase transition-colors hover:bg-danger hover:text-canvas"
          >
            <XCircle className="h-4 w-4" aria-hidden="true" />
            Hủy đơn hàng
          </button>
        )}
      </div>

      <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Left: Items & Reviews */}
        <div className="space-y-8 lg:col-span-8">
          <section className="border border-border bg-canvas p-6">
            <h2 className="border-b border-border-subtle pb-4 font-serif text-2xl font-medium text-ink">
              Sản phẩm đã đặt ({items.length} dòng)
            </h2>
            <div className="divide-y divide-border-subtle">
              {items.map((item) => {
                const qty = toNumber(item.quantity, 0);
                const unitPrice = toNumber(item.unit_price, 0);
                return (
                  <div key={item.order_item_id || item.variant_id} className="py-4">
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0">
                        <p className="font-medium text-ink">
                          {item.product_name || `SKU ${item.sku || item.variant_id}`}
                        </p>
                        <p className="mt-0.5 text-xs text-muted">
                          {[item.color_name, item.size_code, item.sku].filter(Boolean).join(' · ')}
                        </p>
                        <p className="tabular-nums mt-1 text-xs text-muted-strong">
                          Đơn giá lúc mua: {formatVnd(unitPrice)} × {qty}
                        </p>
                      </div>
                      <p className="tabular-nums shrink-0 text-sm font-medium text-ink">
                        {formatVnd(unitPrice * qty)}
                      </p>
                    </div>

                    <InlineReviewBox
                      item={item}
                      orderStatus={order.status}
                      onSaved={() => loadOrder()}
                    />
                  </div>
                );
              })}
            </div>
          </section>

          {/* Status History Timeline */}
          <section className="border border-border bg-canvas p-6">
            <div className="flex items-center gap-2 border-b border-border-subtle pb-4">
              <Clock className="h-4 w-4 text-bronze-text" aria-hidden="true" />
              <h2 className="font-serif text-2xl font-medium text-ink">Lịch sử trạng thái</h2>
            </div>

            {history.length === 0 ? (
              <p className="mt-4 text-sm text-muted">Chưa có bản ghi lịch sử.</p>
            ) : (
              <ol className="mt-5 space-y-4 border-l border-border pl-5">
                {history.map((entry) => {
                  const newMeta = ORDER_STATUS_META[entry.new_status];
                  const oldMeta = entry.old_status ? ORDER_STATUS_META[entry.old_status] : null;
                  return (
                    <li key={entry.history_id || `${entry.new_status}-${entry.created_at}`} className="relative">
                      <span
                        className="absolute top-1.5 -left-[25px] h-2.5 w-2.5 rounded-full border-2 border-canvas bg-ink"
                        aria-hidden="true"
                      />
                      <p className="text-sm font-medium text-ink">
                        {oldMeta
                          ? `${oldMeta.shortLabel} → ${newMeta?.label || entry.new_status}`
                          : `Khởi tạo đơn: ${newMeta?.label || entry.new_status}`}
                      </p>
                      <time className="tabular-nums mt-0.5 block text-xs text-muted">
                        {formatDateTime(entry.created_at)}
                      </time>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        </div>

        {/* Right: Shipping Snapshot & Totals */}
        <div className="space-y-6 lg:col-span-4">
          <section className="border border-border bg-alabaster p-6">
            <div className="flex items-center gap-2 border-b border-border pb-3">
              <MapPin className="h-4 w-4 text-bronze-text" aria-hidden="true" />
              <h2 className="font-serif text-xl font-medium text-ink">Địa chỉ giao hàng</h2>
            </div>
            <div className="mt-4 space-y-1.5 text-sm">
              <p className="font-medium text-ink">{order.recipient_name}</p>
              <p className="tabular-nums text-muted-strong">{order.recipient_phone}</p>
              <p className="leading-relaxed text-muted-strong">{order.shipping_address}</p>
              <p className="pt-2 text-[11px] text-muted">
                Bản chụp cố định tại thời điểm đặt đơn.
              </p>
            </div>
          </section>

          <section className="border border-border bg-alabaster p-6">
            <h2 className="border-b border-border pb-3 font-serif text-xl font-medium text-ink">
              Chi tiết thanh toán COD
            </h2>
            <dl className="mt-4 space-y-2.5 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted-strong">Tiền hàng (tạm tính)</dt>
                <dd className="tabular-nums font-medium text-ink">{formatVnd(order.subtotal)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-strong">
                  Giảm giá voucher{order.voucher_code ? ` (${order.voucher_code})` : ''}
                </dt>
                <dd className="tabular-nums font-medium text-success">
                  {toNumber(order.discount_amount, 0) > 0
                    ? `- ${formatVnd(order.discount_amount)}`
                    : '0 ₫'}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-strong">Phí giao hàng COD</dt>
                <dd className="tabular-nums font-medium text-ink">
                  {formatVnd(order.shipping_fee)}
                </dd>
              </div>
              <div className="flex items-baseline justify-between border-t border-border pt-3">
                <dt className="font-medium text-ink">Tổng thu COD</dt>
                <dd className="tabular-nums text-lg font-semibold text-ink">
                  {formatVnd(order.total_amount)}
                </dd>
              </div>
            </dl>
          </section>
        </div>
      </div>

      <ConfirmDialog
        open={cancelOpen}
        danger
        loading={cancelling}
        title={`Hủy đơn hàng #${order.order_id}`}
        message="Bạn có chắc muốn hủy đơn hàng này? Hệ thống sẽ chuyển trạng thái sang Đã hủy và hoàn lại số lượng tồn kho tương ứng."
        confirmLabel="Xác nhận hủy đơn"
        onConfirm={handleCancelOrder}
        onCancel={() => setCancelOpen(false)}
      />
    </div>
  );
}
