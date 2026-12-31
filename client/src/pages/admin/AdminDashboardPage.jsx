import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import {
  AlertTriangle,
  Banknote,
  Info,
  PackageCheck,
  TrendingUp,
  Truck,
  RefreshCw,
} from 'lucide-react';
import { adminApi } from '../../api/client.js';
import { LoadingSpinner } from '../../components/LoadingState.jsx';
import ErrorState from '../../components/ErrorState.jsx';
import StatusBadge from '../../components/StatusBadge.jsx';
import {
  formatDate,
  formatShortDate,
  formatVnd,
  ORDER_STATUS_META,
  toLocalDateInputValue,
  toNumber,
} from '../../utils/format.js';

function getDefaultDateRange() {
  const today = new Date();
  const fromDate = new Date(today.getTime() - 29 * 24 * 60 * 60 * 1000);
  return {
    from: toLocalDateInputValue(fromDate),
    to: toLocalDateInputValue(today),
  };
}

function normalizeStatusCounts(raw) {
  const counts = {
    PENDING: 0,
    CONFIRMED: 0,
    SHIPPING: 0,
    COMPLETED: 0,
    CANCELLED: 0,
  };
  if (Array.isArray(raw)) {
    raw.forEach((row) => {
      if (row?.status && Object.prototype.hasOwnProperty.call(counts, row.status)) {
        counts[row.status] = toNumber(row.count ?? row.order_count ?? row.total, 0);
      }
    });
  } else if (raw && typeof raw === 'object') {
    Object.keys(counts).forEach((key) => {
      if (raw[key] !== undefined) {
        counts[key] = toNumber(raw[key], 0);
      }
    });
  }
  return counts;
}

function RevenueTooltip({ active, payload }) {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload;
  if (!row) return null;

  return (
    <div className="border border-border bg-canvas px-4 py-3 text-xs shadow-lg">
      <p className="font-medium text-ink">Ngày {formatDate(row.revenue_date)}</p>
      <dl className="mt-2 space-y-1">
        <div className="flex justify-between gap-4">
          <dt className="text-muted">Đơn hoàn thành:</dt>
          <dd className="tabular-nums font-medium text-ink">{row.completed_orders}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-muted">Doanh thu hàng thuần:</dt>
          <dd className="tabular-nums font-medium text-ink">
            {formatVnd(row.net_merchandise_revenue)}
          </dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-muted">Phí giao hàng thu hộ:</dt>
          <dd className="tabular-nums font-medium text-bronze-text">
            {formatVnd(row.shipping_collected)}
          </dd>
        </div>
        <div className="flex justify-between gap-4 border-t border-border-subtle pt-1">
          <dt className="font-medium text-ink">Tổng thu COD:</dt>
          <dd className="tabular-nums font-semibold text-ink">{formatVnd(row.cod_collected)}</dd>
        </div>
      </dl>
    </div>
  );
}

export default function AdminDashboardPage() {
  const initialRange = useMemo(() => getDefaultDateRange(), []);
  const [from, setFrom] = useState(initialRange.from);
  const [to, setTo] = useState(initialRange.to);
  const [appliedRange, setAppliedRange] = useState(initialRange);

  const [reloadTick, setReloadTick] = useState(0);
  const requestKey = `${appliedRange.from}|${appliedRange.to}|${reloadTick}`;
  const [state, setState] = useState({ key: '', data: null, error: '' });
  const [rangeError, setRangeError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    (async () => {
      try {
        const res = await adminApi.dashboard(appliedRange, controller.signal);
        if (!cancelled) {
          setState({ key: requestKey, data: res, error: '' });
        }
      } catch (err) {
        if (cancelled || err?.name === 'AbortError') return;
        setState({
          key: requestKey,
          data: null,
          error: err.message || 'Không thể tải báo cáo tổng quan.',
        });
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [appliedRange, requestKey]);

  const loading = state.key !== requestKey;
  const data = state.data;
  const error = rangeError || state.error;
  const loadDashboard = () => {
    setRangeError('');
    setReloadTick((n) => n + 1);
  };

  const applyPreset = (days) => {
    const now = new Date();
    const start = new Date(now.getTime() - (days - 1) * 24 * 60 * 60 * 1000);
    const next = {
      from: toLocalDateInputValue(start),
      to: toLocalDateInputValue(now),
    };
    setRangeError('');
    setFrom(next.from);
    setTo(next.to);
    setAppliedRange(next);
  };

  const handleFilterSubmit = (e) => {
    e.preventDefault();
    if (!from || !to) return;
    if (from > to) {
      setRangeError('Ngày bắt đầu không được lớn hơn ngày kết thúc.');
      return;
    }
    setRangeError('');
    setAppliedRange({ from, to });
  };

  const summary = data?.summary || {};
  const dailySeries = useMemo(() => {
    const raw = Array.isArray(data?.daily_revenue) ? data.daily_revenue : [];
    return raw
      .map((row) => ({
        ...row,
        label: formatShortDate(row.revenue_date),
        completed_orders: toNumber(row.completed_orders, 0),
        net_merchandise_revenue: toNumber(row.net_merchandise_revenue, 0),
        shipping_collected: toNumber(row.shipping_collected, 0),
        cod_collected: toNumber(row.cod_collected, 0),
      }))
      .sort((a, b) => String(a.revenue_date).localeCompare(String(b.revenue_date)));
  }, [data]);

  const bestSellers = Array.isArray(data?.best_selling_products)
    ? data.best_selling_products
    : [];
  const lowStock = Array.isArray(data?.low_stock) ? data.low_stock : [];
  const statusCounts = useMemo(
    () => normalizeStatusCounts(data?.orders_by_status),
    [data],
  );

  return (
    <div className="lux-enter space-y-6">
      {/* Header & Date Filter */}
      <div className="flex flex-col justify-between gap-4 border-b border-border pb-5 xl:flex-row xl:items-end">
        <div>
          <p className="text-[11px] font-medium tracking-[0.2em] text-bronze-text uppercase">
            Báo cáo vận hành · PostgreSQL Views
          </p>
          <h1 className="mt-1 font-serif text-3xl font-medium text-ink sm:text-4xl">
            Tổng quan doanh thu &amp; tồn kho
          </h1>
        </div>

        <form onSubmit={handleFilterSubmit} className="flex flex-wrap items-end gap-2.5">
          <div>
            <label htmlFor="dash-from" className="mb-1 block text-[11px] font-medium text-muted">
              Từ ngày
            </label>
            <input
              id="dash-from"
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="h-9 border border-border bg-canvas px-2.5 text-xs text-ink focus:border-ink focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="dash-to" className="mb-1 block text-[11px] font-medium text-muted">
              Đến ngày
            </label>
            <input
              id="dash-to"
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="h-9 border border-border bg-canvas px-2.5 text-xs text-ink focus:border-ink focus:outline-none"
            />
          </div>
          <button
            type="submit"
            className="h-9 bg-ink px-4 text-xs font-medium tracking-[0.12em] text-canvas uppercase hover:bg-ink/85"
          >
            Xem báo cáo
          </button>
          <div className="flex gap-1">
            {[
              { label: '7N', days: 7 },
              { label: '30N', days: 30 },
              { label: '90N', days: 90 },
            ].map((p) => (
              <button
                key={p.days}
                type="button"
                onClick={() => applyPreset(p.days)}
                className="h-9 border border-border bg-canvas px-2.5 text-[11px] font-medium text-muted-strong hover:border-ink hover:text-ink"
              >
                {p.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => loadDashboard(appliedRange)}
              aria-label="Làm mới dữ liệu tổng quan"
              className="flex h-9 w-9 items-center justify-center border border-border bg-canvas text-ink hover:bg-cream"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </form>
      </div>

      {/* Explicit Accounting Disclaimer Banner */}
      <div className="flex items-start gap-3 border border-bronze/50 bg-cream px-4 py-3.5 text-xs leading-relaxed text-muted-strong">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-bronze-text" aria-hidden="true" />
        <p>
          <strong className="text-ink">Lưu ý phân tách số liệu kế toán:</strong> Chỉ ghi nhận đơn ở
          trạng thái <strong className="text-ink">COMPLETED</strong> (đã giao &amp; thu COD, theo
          ngày Việt Nam <code className="text-[11px]">Asia/Ho_Chi_Minh</code>).{' '}
          <strong className="text-ink">Doanh thu hàng thuần</strong> = Tiền hàng gộp − Giảm giá
          voucher; <strong className="text-ink">Phí giao hàng thu hộ</strong> được tách riêng;{' '}
          <strong className="text-ink">Tổng thu COD</strong> = Doanh thu hàng thuần + Phí giao hàng
          thu hộ. Các chỉ số này phản ánh doanh thu và dòng tiền thu hộ,{' '}
          <strong className="text-ink">không phải lợi nhuận</strong> (chưa khấu trừ giá vốn nhập kho
          và chi phí vận hành).
        </p>
      </div>

      {loading ? (
        <LoadingSpinner label="Đang tổng hợp số liệu báo cáo..." />
      ) : error ? (
        <ErrorState message={error} onRetry={() => loadDashboard(appliedRange)} />
      ) : (
        <>
          {/* KPI Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="border border-border bg-canvas p-5">
              <div className="flex items-center justify-between text-xs text-muted">
                <span className="tracking-[0.12em] uppercase">Đơn hoàn thành</span>
                <PackageCheck className="h-4 w-4 text-success" aria-hidden="true" />
              </div>
              <p className="tabular-nums mt-3 font-serif text-3xl font-semibold text-ink">
                {toNumber(summary.completed_orders, 0)}
              </p>
              <p className="tabular-nums mt-1.5 text-xs text-muted">
                Tổng sản phẩm đã giao: {toNumber(summary.sold_quantity, 0)} sp
              </p>
            </div>

            <div className="border border-border bg-canvas p-5">
              <div className="flex items-center justify-between text-xs text-muted">
                <span className="tracking-[0.12em] uppercase">Doanh thu hàng thuần</span>
                <TrendingUp className="h-4 w-4 text-ink" aria-hidden="true" />
              </div>
              <p className="tabular-nums mt-3 font-serif text-3xl font-semibold text-ink">
                {formatVnd(summary.net_merchandise_revenue)}
              </p>
              <p className="tabular-nums mt-1.5 text-xs text-muted">
                Gộp {formatVnd(summary.gross_merchandise_amount)} · Giảm{' '}
                {formatVnd(summary.discount_amount)}
              </p>
            </div>

            <div className="border border-border bg-canvas p-5">
              <div className="flex items-center justify-between text-xs text-muted">
                <span className="tracking-[0.12em] uppercase">Phí giao hàng thu hộ</span>
                <Truck className="h-4 w-4 text-bronze-text" aria-hidden="true" />
              </div>
              <p className="tabular-nums mt-3 font-serif text-3xl font-semibold text-ink">
                {formatVnd(summary.shipping_collected)}
              </p>
              <p className="mt-1.5 text-xs text-muted">
                Tách riêng khỏi doanh thu hàng hóa
              </p>
            </div>

            <div className="border border-ink bg-ink p-5 text-canvas">
              <div className="flex items-center justify-between text-xs text-cream/80">
                <span className="tracking-[0.12em] uppercase">Tổng thu COD</span>
                <Banknote className="h-4 w-4 text-bronze" aria-hidden="true" />
              </div>
              <p className="tabular-nums mt-3 font-serif text-3xl font-semibold text-canvas">
                {formatVnd(summary.cod_collected)}
              </p>
              <p className="mt-1.5 text-xs text-cream/75">
                Tiền hàng thuần + Phí giao hàng thu hộ
              </p>
            </div>
          </div>

          {/* Order Status Breakdown */}
          <section className="border border-border bg-canvas p-5">
            <div className="flex items-center justify-between border-b border-border-subtle pb-3">
              <h2 className="font-serif text-xl font-medium text-ink">
                Phân bổ đơn hàng theo trạng thái (toàn hệ thống)
              </h2>
              <Link
                to="/admin/orders"
                className="text-xs font-medium text-bronze-text underline underline-offset-4 hover:text-ink"
              >
                Quản lý đơn hàng
              </Link>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {Object.keys(ORDER_STATUS_META).map((statusKey) => (
                <Link
                  key={statusKey}
                  to={`/admin/orders?status=${statusKey}`}
                  className="border border-border-subtle bg-alabaster p-3.5 transition-colors hover:border-ink"
                >
                  <StatusBadge status={statusKey} short />
                  <p className="tabular-nums mt-3 font-serif text-2xl font-semibold text-ink">
                    {statusCounts[statusKey]}
                  </p>
                </Link>
              ))}
            </div>
          </section>

          {/* Daily Revenue Chart */}
          <section className="border border-border bg-canvas p-5">
            <div className="border-b border-border-subtle pb-3">
              <h2 className="font-serif text-2xl font-medium text-ink">
                Biểu đồ doanh thu hàng thuần &amp; phí giao hàng theo ngày
              </h2>
              <p className="mt-0.5 text-xs text-muted">
                Nguồn dữ liệu: <code className="text-[11px]">reporting.vw_daily_revenue</code> (
                {formatDate(appliedRange.from)} – {formatDate(appliedRange.to)})
              </p>
            </div>

            {dailySeries.length === 0 ? (
              <div className="py-12 text-center text-sm text-muted">
                Chưa có đơn hàng hoàn thành (COMPLETED) trong khoảng ngày đã chọn.
              </div>
            ) : (
              <div className="mt-5 h-72 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={dailySeries} margin={{ top: 8, right: 12, left: 4, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#eeebe5" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: '#666666' }}
                      axisLine={{ stroke: '#e5e2dc' }}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#666666' }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(val) =>
                        val >= 1_000_000
                          ? `${(val / 1_000_000).toFixed(1)}tr`
                          : val >= 1_000
                            ? `${Math.round(val / 1_000)}k`
                            : String(val)
                      }
                    />
                    <Tooltip content={<RevenueTooltip />} />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Bar
                      dataKey="net_merchandise_revenue"
                      name="Doanh thu hàng thuần"
                      stackId="cod"
                      fill="#111111"
                    />
                    <Bar
                      dataKey="shipping_collected"
                      name="Phí giao hàng thu hộ"
                      stackId="cod"
                      fill="#b49b72"
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>

          {/* Best Sellers & Low Stock Split */}
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
            {/* Best Selling Products */}
            <section className="border border-border bg-canvas">
              <div className="border-b border-border px-5 py-4">
                <h2 className="font-serif text-2xl font-medium text-ink">
                  Sản phẩm bán chạy (COMPLETED)
                </h2>
                <p className="mt-0.5 text-xs text-muted">
                  Doanh số gộp hàng hóa trước voucher (không phân bổ giảm giá cấp đơn, không phải
                  lợi nhuận).
                </p>
              </div>
              <div className="overflow-x-auto">
                {bestSellers.length === 0 ? (
                  <p className="px-5 py-10 text-center text-sm text-muted">
                    Chưa có dữ liệu sản phẩm bán chạy.
                  </p>
                ) : (
                  <table className="w-full min-w-[460px] text-left text-xs">
                    <thead className="border-b border-border bg-alabaster text-[11px] tracking-[0.1em] text-muted uppercase">
                      <tr>
                        <th className="px-4 py-3 font-medium">Sản phẩm</th>
                        <th className="px-4 py-3 text-right font-medium">SL bán</th>
                        <th className="px-4 py-3 text-right font-medium">Số đơn</th>
                        <th className="px-4 py-3 text-right font-medium">Doanh số gộp</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-subtle">
                      {bestSellers.map((row) => (
                        <tr key={row.product_id} className="hover:bg-alabaster/60">
                          <td className="px-4 py-3 font-medium text-ink">{row.product_name}</td>
                          <td className="tabular-nums px-4 py-3 text-right text-ink">
                            {row.sold_quantity}
                          </td>
                          <td className="tabular-nums px-4 py-3 text-right text-muted-strong">
                            {row.completed_orders}
                          </td>
                          <td className="tabular-nums px-4 py-3 text-right font-medium text-ink">
                            {formatVnd(row.gross_merchandise_sales)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </section>

            {/* Low Stock Alerts */}
            <section className="border border-border bg-canvas">
              <div className="flex items-center justify-between gap-2 border-b border-border px-5 py-4">
                <div>
                  <h2 className="flex items-center gap-2 font-serif text-2xl font-medium text-ink">
                    <AlertTriangle className="h-5 w-5 text-bronze-text" aria-hidden="true" />
                    Cảnh báo tồn thấp (≤ 5)
                  </h2>
                  <p className="mt-0.5 text-xs text-muted">
                    Các SKU đang mở bán có tồn kho ≤ 5 (bao gồm tồn = 0).
                  </p>
                </div>
                <Link
                  to="/admin/warehouse"
                  className="shrink-0 border border-ink px-3 py-1.5 text-[11px] font-medium tracking-[0.1em] text-ink uppercase hover:bg-ink hover:text-canvas"
                >
                  Nhập kho
                </Link>
              </div>
              <div className="overflow-x-auto">
                {lowStock.length === 0 ? (
                  <p className="px-5 py-10 text-center text-sm text-success">
                    Tất cả SKU đang mở bán đều có tồn kho an toàn (&gt; 5).
                  </p>
                ) : (
                  <table className="w-full min-w-[460px] text-left text-xs">
                    <thead className="border-b border-border bg-alabaster text-[11px] tracking-[0.1em] text-muted uppercase">
                      <tr>
                        <th className="px-4 py-3 font-medium">SKU</th>
                        <th className="px-4 py-3 font-medium">Sản phẩm / Phân loại</th>
                        <th className="px-4 py-3 text-right font-medium">Tồn hiện tại</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-subtle">
                      {lowStock.map((row) => {
                        const qty = toNumber(row.stock_quantity, 0);
                        return (
                          <tr key={row.variant_id} className="hover:bg-alabaster/60">
                            <td className="tabular-nums px-4 py-3 font-mono text-[11px] text-ink">
                              {row.sku}
                            </td>
                            <td className="px-4 py-3">
                              <p className="font-medium text-ink">{row.product_name}</p>
                              <p className="text-[11px] text-muted">
                                {row.color_name} · Size {row.size_code}
                              </p>
                            </td>
                            <td className="tabular-nums px-4 py-3 text-right">
                              <span
                                className={`inline-block border px-2 py-0.5 font-semibold ${
                                  qty === 0
                                    ? 'border-danger/30 bg-[#fdf2f2] text-danger'
                                    : 'border-bronze/50 bg-cream text-bronze-text'
                                }`}
                              >
                                {qty}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
