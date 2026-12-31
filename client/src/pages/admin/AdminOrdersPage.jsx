import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Eye, CheckCircle2, Truck, PackageCheck, XCircle } from 'lucide-react';
import { adminApi } from '../../api/client.js';
import { useToast } from '../../context/ToastContext.jsx';
import StatusBadge from '../../components/StatusBadge.jsx';
import { LoadingSpinner, TableSkeleton } from '../../components/LoadingState.jsx';
import ErrorState from '../../components/ErrorState.jsx';
import Modal from '../../components/Modal.jsx';
import ConfirmDialog from '../../components/ConfirmDialog.jsx';
import { formatDateTime, formatVnd, ORDER_STATUS_META, toNumber } from '../../utils/format.js';

const STATUS_TABS = [
  { value: '', label: 'Tất cả' },
  { value: 'PENDING', label: 'Chờ xác nhận' },
  { value: 'CONFIRMED', label: 'Đã xác nhận' },
  { value: 'SHIPPING', label: 'Đang giao' },
  { value: 'COMPLETED', label: 'Hoàn thành' },
  { value: 'CANCELLED', label: 'Đã hủy' },
];

const NEXT_ACTIONS = {
  PENDING: [
    { status: 'CONFIRMED', label: 'Xác nhận đơn', icon: CheckCircle2, danger: false },
    { status: 'CANCELLED', label: 'Hủy đơn & Hoàn tồn', icon: XCircle, danger: true },
  ],
  CONFIRMED: [
    { status: 'SHIPPING', label: 'Chuyển giao hàng', icon: Truck, danger: false },
    { status: 'CANCELLED', label: 'Hủy đơn & Hoàn tồn', icon: XCircle, danger: true },
  ],
  SHIPPING: [
    { status: 'COMPLETED', label: 'Hoàn thành & Thu COD', icon: PackageCheck, danger: false },
  ],
};

export default function AdminOrdersPage() {
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const statusFilter = searchParams.get('status') || '';
  const [page, setPage] = useState(1);

  const [reloadTick, setReloadTick] = useState(0);
  const requestKey = `${statusFilter}|${page}|${reloadTick}`;
  const [state, setState] = useState({ key: '', items: [], total: 0, error: '' });

  // Order detail modal
  const [selectedOrderId, setSelectedOrderId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Confirm transition
  const [pendingAction, setPendingAction] = useState(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    (async () => {
      try {
        const res = await adminApi.orders(
          { status: statusFilter || undefined, page, limit: 15 },
          controller.signal,
        );
        if (!cancelled) {
          setState({
            key: requestKey,
            items: Array.isArray(res?.items) ? res.items : [],
            total: Number(res?.total ?? 0),
            error: '',
          });
        }
      } catch (err) {
        if (cancelled || err?.name === 'AbortError') return;
        setState((prev) => ({
          ...prev,
          key: requestKey,
          error: err.message || 'Không thể tải danh sách đơn hàng.',
        }));
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [statusFilter, page, requestKey]);

  const loading = state.key !== requestKey;
  const orders = state.items;
  const total = state.total;
  const error = state.error;
  const loadOrders = () => setReloadTick((n) => n + 1);

  const openOrderDetail = async (orderId) => {
    setSelectedOrderId(orderId);
    setDetailLoading(true);
    try {
      const res = await adminApi.orderDetail(orderId);
      setDetail(res);
    } catch (err) {
      toast.error(err.message || 'Không thể tải chi tiết đơn hàng.');
      setSelectedOrderId(null);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleConfirmStatusChange = async () => {
    if (!pendingAction || !selectedOrderId) return;
    setUpdatingStatus(true);
    try {
      const res = await adminApi.updateOrderStatus(selectedOrderId, pendingAction.status);
      setDetail((prev) => ({
        ...prev,
        order: res?.order ? { ...prev?.order, ...res.order } : prev?.order,
        history: Array.isArray(res?.history) ? res.history : prev?.history,
      }));
      setPendingAction(null);
      toast.success(
        `Đã chuyển đơn #${selectedOrderId} sang trạng thái ${ORDER_STATUS_META[pendingAction.status]?.shortLabel || pendingAction.status}.`,
      );
      await loadOrders();
    } catch (err) {
      toast.error(err.message || 'Không thể cập nhật trạng thái đơn hàng.');
    } finally {
      setUpdatingStatus(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / 15));

  return (
    <div className="lux-enter space-y-6">
      <div className="border-b border-border pb-5">
        <p className="text-[11px] font-medium tracking-[0.2em] text-bronze-text uppercase">
          Vận hành bán hàng COD
        </p>
        <div className="mt-1 flex flex-wrap items-end justify-between gap-2">
          <h1 className="font-serif text-3xl font-medium text-ink sm:text-4xl">Quản lý đơn hàng</h1>
          <p className="tabular-nums text-xs tracking-[0.12em] text-muted uppercase">
            {total} đơn hàng
          </p>
        </div>
      </div>

      {/* Status Filter Tabs */}
      <div className="flex flex-wrap gap-2" role="tablist">
        {STATUS_TABS.map((tab) => {
          const active = statusFilter === tab.value;
          return (
            <button
              key={tab.value || 'ALL'}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setPage(1);
                setSearchParams(tab.value ? { status: tab.value } : {});
              }}
              className={`border px-3.5 py-2 text-xs font-medium tracking-[0.08em] uppercase transition-colors ${
                active
                  ? 'border-ink bg-ink text-canvas'
                  : 'border-border bg-canvas text-muted-strong hover:border-ink hover:text-ink'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Table */}
      {loading ? (
        <TableSkeleton rows={8} cols={6} />
      ) : error ? (
        <ErrorState message={error} onRetry={() => loadOrders()} />
      ) : (
        <>
          <div className="overflow-x-auto border border-border bg-canvas">
            <table className="w-full min-w-[740px] text-left text-xs">
              <thead className="border-b border-border bg-alabaster text-[11px] tracking-[0.1em] text-muted uppercase">
                <tr>
                  <th className="px-4 py-3 font-medium">Mã đơn</th>
                  <th className="px-4 py-3 font-medium">Khách hàng / Người nhận</th>
                  <th className="px-4 py-3 font-medium">Thời gian đặt</th>
                  <th className="px-4 py-3 text-right font-medium">Tổng COD</th>
                  <th className="px-4 py-3 font-medium">Trạng thái</th>
                  <th className="px-4 py-3 text-right font-medium">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {orders.map((order) => (
                  <tr key={order.order_id} className="hover:bg-alabaster/50">
                    <td className="tabular-nums px-4 py-3 font-medium text-ink">
                      #{order.order_id}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-ink">
                        {order.recipient_name || order.customer_name || '—'}
                      </p>
                      <p className="tabular-nums text-[11px] text-muted">
                        {order.customer_email || order.recipient_phone || ''}
                      </p>
                    </td>
                    <td className="tabular-nums px-4 py-3 text-muted-strong">
                      {formatDateTime(order.created_at)}
                    </td>
                    <td className="tabular-nums px-4 py-3 text-right font-medium text-ink">
                      {formatVnd(order.total_amount)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={order.status} short />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => openOrderDetail(order.order_id)}
                        className="inline-flex items-center gap-1.5 border border-ink px-3 py-1.5 text-[11px] font-medium tracking-[0.08em] text-ink uppercase hover:bg-ink hover:text-canvas"
                      >
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        Chi tiết
                      </button>
                    </td>
                  </tr>
                ))}
                {orders.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-muted">
                      Không có đơn hàng nào ở trạng thái này.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="border border-border bg-canvas px-4 py-2 text-xs uppercase disabled:opacity-40"
              >
                Trước
              </button>
              <span className="tabular-nums text-xs text-muted">
                Trang {page} / {totalPages}
              </span>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="border border-border bg-canvas px-4 py-2 text-xs uppercase disabled:opacity-40"
              >
                Sau
              </button>
            </div>
          )}
        </>
      )}

      {/* Order Detail Modal */}
      <Modal
        open={Boolean(selectedOrderId)}
        onClose={() => {
          setSelectedOrderId(null);
          setDetail(null);
        }}
        title={`Đơn hàng #${selectedOrderId || ''}`}
        maxWidth="max-w-3xl"
      >
        {detailLoading ? (
          <LoadingSpinner label="Đang tải chi tiết đơn hàng..." className="py-10" />
        ) : detail?.order ? (
          <div className="space-y-6">
            {/* Status & Actions */}
            <div className="flex flex-wrap items-center justify-between gap-3 border border-border bg-alabaster p-4">
              <div>
                <StatusBadge status={detail.order.status} />
                <p className="tabular-nums mt-1.5 text-xs text-muted">
                  Đặt lúc: {formatDateTime(detail.order.created_at)}
                  {detail.order.completed_at &&
                    ` · Hoàn thành: ${formatDateTime(detail.order.completed_at)}`}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {(NEXT_ACTIONS[detail.order.status] || []).map((act) => {
                  const Icon = act.icon;
                  return (
                    <button
                      key={act.status}
                      type="button"
                      onClick={() => setPendingAction(act)}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium tracking-[0.1em] uppercase transition-colors ${
                        act.danger
                          ? 'border border-danger bg-canvas text-danger hover:bg-danger hover:text-canvas'
                          : 'bg-ink text-canvas hover:bg-ink/85'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                      {act.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Shipping Snapshot & Totals */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="border border-border-subtle p-4 text-xs">
                <p className="font-semibold tracking-[0.12em] text-muted uppercase">
                  Thông tin giao hàng (Snapshot)
                </p>
                <p className="mt-2 font-medium text-ink">{detail.order.recipient_name}</p>
                <p className="tabular-nums mt-0.5 text-muted-strong">
                  {detail.order.recipient_phone}
                </p>
                <p className="mt-1 leading-relaxed text-muted-strong">
                  {detail.order.shipping_address}
                </p>
              </div>

              <div className="border border-border-subtle p-4 text-xs">
                <p className="font-semibold tracking-[0.12em] text-muted uppercase">
                  Tổng tiền đơn hàng
                </p>
                <dl className="mt-2 space-y-1.5">
                  <div className="flex justify-between">
                    <dt className="text-muted">Tiền hàng (tạm tính):</dt>
                    <dd className="tabular-nums text-ink">{formatVnd(detail.order.subtotal)}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-muted">Giảm giá voucher:</dt>
                    <dd className="tabular-nums text-success">
                      {toNumber(detail.order.discount_amount, 0) > 0
                        ? `- ${formatVnd(detail.order.discount_amount)}`
                        : '0 ₫'}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-muted">Phí giao hàng COD:</dt>
                    <dd className="tabular-nums text-ink">
                      {formatVnd(detail.order.shipping_fee)}
                    </dd>
                  </div>
                  <div className="flex justify-between border-t border-border pt-1.5 font-semibold text-ink">
                    <dt>Tổng thu COD:</dt>
                    <dd className="tabular-nums">{formatVnd(detail.order.total_amount)}</dd>
                  </div>
                </dl>
              </div>
            </div>

            {/* Order Items */}
            <div>
              <h3 className="mb-2 text-xs font-semibold tracking-[0.14em] text-ink uppercase">
                Chi tiết mặt hàng ({(detail.items || []).length})
              </h3>
              <div className="overflow-x-auto border border-border">
                <table className="w-full min-w-[460px] text-left text-xs">
                  <thead className="border-b border-border bg-alabaster text-[11px] text-muted uppercase">
                    <tr>
                      <th className="px-3 py-2 font-medium">SKU / Sản phẩm</th>
                      <th className="px-3 py-2 text-right font-medium">Đơn giá mua</th>
                      <th className="px-3 py-2 text-right font-medium">SL</th>
                      <th className="px-3 py-2 text-right font-medium">Thành tiền</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle">
                    {(detail.items || []).map((item) => {
                      const qty = toNumber(item.quantity, 0);
                      const price = toNumber(item.unit_price, 0);
                      return (
                        <tr key={item.order_item_id || item.variant_id}>
                          <td className="px-3 py-2.5">
                            <p className="font-medium text-ink">
                              {item.product_name || `Variant #${item.variant_id}`}
                            </p>
                            <p className="font-mono text-[10px] text-muted">
                              {[item.sku, item.color_name, item.size_code]
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                          </td>
                          <td className="tabular-nums px-3 py-2.5 text-right">
                            {formatVnd(price)}
                          </td>
                          <td className="tabular-nums px-3 py-2.5 text-right">{qty}</td>
                          <td className="tabular-nums px-3 py-2.5 text-right font-medium text-ink">
                            {formatVnd(price * qty)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* History Timeline */}
            <div>
              <h3 className="mb-2 text-xs font-semibold tracking-[0.14em] text-ink uppercase">
                Lịch sử chuyển trạng thái
              </h3>
              <ol className="space-y-2 border-l border-border pl-4 text-xs">
                {(detail.history || []).map((h) => (
                  <li key={h.history_id || `${h.new_status}-${h.created_at}`}>
                    <span className="font-medium text-ink">
                      {h.old_status ? `${h.old_status} → ${h.new_status}` : `Khởi tạo: ${h.new_status}`}
                    </span>
                    <span className="tabular-nums ml-2 text-muted">
                      ({formatDateTime(h.created_at)})
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={Boolean(pendingAction)}
        danger={Boolean(pendingAction?.danger)}
        loading={updatingStatus}
        title={pendingAction?.label || 'Chuyển trạng thái đơn hàng'}
        message={
          pendingAction?.status === 'CANCELLED'
            ? `Xác nhận hủy đơn #${selectedOrderId}? Hệ thống sẽ hoàn lại tồn kho tương ứng đúng một lần qua sp_change_order_status.`
            : pendingAction?.status === 'COMPLETED'
              ? `Xác nhận đã giao hàng và thu đủ tiền mặt COD cho đơn #${selectedOrderId}? Đơn sẽ được ghi nhận vào báo cáo doanh thu.`
              : `Xác nhận chuyển đơn #${selectedOrderId} sang trạng thái ${ORDER_STATUS_META[pendingAction?.status]?.label || pendingAction?.status}?`
        }
        confirmLabel={pendingAction?.label || 'Xác nhận'}
        onConfirm={handleConfirmStatusChange}
        onCancel={() => setPendingAction(null)}
      />
    </div>
  );
}
