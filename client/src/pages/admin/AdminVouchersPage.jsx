import { useEffect, useState } from 'react';
import { Plus, Pencil, Ticket } from 'lucide-react';
import { adminApi } from '../../api/client.js';
import { useToast } from '../../context/ToastContext.jsx';
import { TableSkeleton } from '../../components/LoadingState.jsx';
import ErrorState from '../../components/ErrorState.jsx';
import EmptyState from '../../components/EmptyState.jsx';
import Modal from '../../components/Modal.jsx';
import { formatDateTime, formatVnd, toDateTimeLocalValue } from '../../utils/format.js';

function getVoucherLifecycle(v) {
  if (!v.is_active) {
    return {
      label: 'Tạm ngưng',
      cls: 'border-border bg-alabaster text-muted',
    };
  }
  const now = Date.now();
  const start = new Date(v.starts_at).getTime();
  const end = new Date(v.ends_at).getTime();
  if (Number.isFinite(start) && now < start) {
    return {
      label: 'Sắp diễn ra',
      cls: 'border-bronze/50 bg-cream text-bronze-text',
    };
  }
  if (Number.isFinite(end) && now >= end) {
    return {
      label: 'Đã hết hạn',
      cls: 'border-danger/30 bg-[#fdf2f2] text-danger',
    };
  }
  return {
    label: 'Đang hiệu lực',
    cls: 'border-[#b7dfc2] bg-[#eef6f0] text-success',
  };
}

export default function AdminVouchersPage() {
  const toast = useToast();
  const [reloadTick, setReloadTick] = useState(0);
  const [state, setState] = useState({ loadedTick: -1, items: [], error: '' });

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    code: '',
    discount_amount: '',
    min_order_amount: '0',
    starts_at: '',
    ends_at: '',
    is_active: true,
  });

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    (async () => {
      try {
        const res = await adminApi.vouchers(controller.signal);
        if (!cancelled) {
          setState({
            loadedTick: reloadTick,
            items: Array.isArray(res?.items) ? res.items : [],
            error: '',
          });
        }
      } catch (err) {
        if (cancelled || err?.name === 'AbortError') return;
        setState((prev) => ({
          ...prev,
          loadedTick: reloadTick,
          error: err.message || 'Không thể tải danh sách voucher.',
        }));
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [reloadTick]);

  const loading = state.loadedTick !== reloadTick;
  const vouchers = state.items;
  const error = state.error;
  const loadVouchers = () => setReloadTick((n) => n + 1);

  const openCreate = () => {
    const now = new Date();
    const nextMonth = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    setEditing(null);
    setForm({
      code: '',
      discount_amount: '50000',
      min_order_amount: '300000',
      starts_at: toDateTimeLocalValue(now.toISOString()),
      ends_at: toDateTimeLocalValue(nextMonth.toISOString()),
      is_active: true,
    });
    setModalOpen(true);
  };

  const openEdit = (v) => {
    setEditing(v);
    setForm({
      code: v.code || '',
      discount_amount: String(v.discount_amount ?? ''),
      min_order_amount: String(v.min_order_amount ?? 0),
      starts_at: toDateTimeLocalValue(v.starts_at),
      ends_at: toDateTimeLocalValue(v.ends_at),
      is_active: Boolean(v.is_active),
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    const startsDate = new Date(form.starts_at);
    const endsDate = new Date(form.ends_at);
    if (Number.isNaN(startsDate.getTime()) || Number.isNaN(endsDate.getTime())) {
      toast.error('Vui lòng nhập thời gian bắt đầu và kết thúc hợp lệ.');
      return;
    }
    if (endsDate <= startsDate) {
      toast.error('Thời gian kết thúc phải lớn hơn thời gian bắt đầu.');
      return;
    }

    setSaving(true);
    try {
      const commonPayload = {
        discount_amount: Number(form.discount_amount),
        min_order_amount: Number(form.min_order_amount || 0),
        starts_at: startsDate.toISOString(),
        ends_at: endsDate.toISOString(),
        is_active: Boolean(form.is_active),
      };

      if (editing) {
        await adminApi.updateVoucher(editing.voucher_id, commonPayload);
        toast.success(`Đã cập nhật voucher ${editing.code}.`);
      } else {
        const cleanCode = form.code.trim().toUpperCase();
        if (!/^[A-Z0-9][A-Z0-9_-]*$/.test(cleanCode)) {
          toast.error('Mã voucher chỉ gồm chữ in hoa, số, dấu gạch ngang (-) hoặc gạch dưới (_).');
          setSaving(false);
          return;
        }
        await adminApi.createVoucher({
          code: cleanCode,
          ...commonPayload,
        });
        toast.success(`Đã tạo voucher ${cleanCode}.`);
      }
      setModalOpen(false);
      await loadVouchers();
    } catch (err) {
      toast.error(err.message || 'Không thể lưu voucher.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="lux-enter space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b border-border pb-5 sm:flex-row sm:items-end">
        <div>
          <p className="text-[11px] font-medium tracking-[0.2em] text-bronze-text uppercase">
            Khuyến mãi · Marketing
          </p>
          <h1 className="mt-1 font-serif text-3xl font-medium text-ink sm:text-4xl">
            Quản lý Voucher
          </h1>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 bg-ink px-5 py-2.5 text-xs font-medium tracking-[0.14em] text-canvas uppercase hover:bg-ink/85"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Tạo voucher
        </button>
      </div>

      {loading ? (
        <TableSkeleton rows={6} cols={6} />
      ) : error ? (
        <ErrorState message={error} onRetry={() => loadVouchers()} />
      ) : vouchers.length === 0 ? (
        <EmptyState
          icon={Ticket}
          title="Chưa có mã voucher nào"
          description="Tạo mã giảm giá cố định VND theo giá trị đơn tối thiểu và khung thời gian hiệu lực."
          action={
            <button
              type="button"
              onClick={openCreate}
              className="bg-ink px-5 py-2.5 text-xs font-medium tracking-[0.14em] text-canvas uppercase"
            >
              Tạo voucher đầu tiên
            </button>
          }
        />
      ) : (
        <div className="overflow-x-auto border border-border bg-canvas">
          <table className="w-full min-w-[760px] text-left text-xs">
            <thead className="border-b border-border bg-alabaster text-[11px] tracking-[0.1em] text-muted uppercase">
              <tr>
                <th className="px-4 py-3 font-medium">Mã voucher</th>
                <th className="px-4 py-3 text-right font-medium">Mức giảm (VND)</th>
                <th className="px-4 py-3 text-right font-medium">Đơn tối thiểu</th>
                <th className="px-4 py-3 font-medium">Thời gian hiệu lực</th>
                <th className="px-4 py-3 font-medium">Trạng thái</th>
                <th className="px-4 py-3 text-right font-medium">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {vouchers.map((v) => {
                const life = getVoucherLifecycle(v);
                return (
                  <tr key={v.voucher_id} className="hover:bg-alabaster/50">
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-ink">{v.code}</td>
                    <td className="tabular-nums px-4 py-3 text-right font-medium text-ink">
                      {formatVnd(v.discount_amount)}
                    </td>
                    <td className="tabular-nums px-4 py-3 text-right text-muted-strong">
                      {formatVnd(v.min_order_amount)}
                    </td>
                    <td className="tabular-nums px-4 py-3 text-muted-strong">
                      <div>Từ: {formatDateTime(v.starts_at)}</div>
                      <div>Đến: {formatDateTime(v.ends_at)}</div>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex border px-2.5 py-0.5 text-[11px] font-medium ${life.cls}`}
                      >
                        {life.label}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => openEdit(v)}
                        className="inline-flex items-center gap-1 border border-border bg-canvas px-3 py-1.5 text-[11px] font-medium text-ink hover:border-ink"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        Sửa
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Create / Edit Voucher Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Cập nhật voucher ${editing.code}` : 'Tạo voucher mới'}
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label htmlFor="v-code" className="mb-1 block text-xs font-medium text-ink">
              Mã voucher {editing ? '(không thể đổi sau khi tạo)' : '*'}
            </label>
            <input
              id="v-code"
              type="text"
              required
              disabled={Boolean(editing)}
              value={form.code}
              onChange={(e) => setForm((p) => ({ ...p, code: e.target.value.toUpperCase() }))}
              placeholder="LUCID50K"
              className="h-10 w-full border border-border bg-canvas px-3 font-mono text-sm text-ink uppercase disabled:bg-alabaster disabled:text-muted"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="v-discount" className="mb-1 block text-xs font-medium text-ink">
                Số tiền giảm (VND) <span className="text-danger">*</span>
              </label>
              <input
                id="v-discount"
                type="number"
                min={1000}
                step={1000}
                required
                value={form.discount_amount}
                onChange={(e) => setForm((p) => ({ ...p, discount_amount: e.target.value }))}
                className="tabular-nums h-10 w-full border border-border bg-canvas px-3 text-sm text-ink"
              />
            </div>
            <div>
              <label htmlFor="v-min" className="mb-1 block text-xs font-medium text-ink">
                Giá trị đơn tối thiểu (VND)
              </label>
              <input
                id="v-min"
                type="number"
                min={0}
                step={1000}
                required
                value={form.min_order_amount}
                onChange={(e) => setForm((p) => ({ ...p, min_order_amount: e.target.value }))}
                className="tabular-nums h-10 w-full border border-border bg-canvas px-3 text-sm text-ink"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="v-start" className="mb-1 block text-xs font-medium text-ink">
                Bắt đầu hiệu lực <span className="text-danger">*</span>
              </label>
              <input
                id="v-start"
                type="datetime-local"
                required
                value={form.starts_at}
                onChange={(e) => setForm((p) => ({ ...p, starts_at: e.target.value }))}
                className="h-10 w-full border border-border bg-canvas px-2.5 text-xs text-ink"
              />
            </div>
            <div>
              <label htmlFor="v-end" className="mb-1 block text-xs font-medium text-ink">
                Kết thúc hiệu lực <span className="text-danger">*</span>
              </label>
              <input
                id="v-end"
                type="datetime-local"
                required
                value={form.ends_at}
                onChange={(e) => setForm((p) => ({ ...p, ends_at: e.target.value }))}
                className="h-10 w-full border border-border bg-canvas px-2.5 text-xs text-ink"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-ink">
            <input
              type="checkbox"
              checked={form.is_active}
              onChange={(e) => setForm((p) => ({ ...p, is_active: e.target.checked }))}
              className="h-4 w-4 accent-ink"
            />
            Kích hoạt voucher (is_active)
          </label>

          <p className="text-[11px] text-muted">
            Voucher chỉ giảm trên tiền hàng (tối đa bằng tạm tính), không giảm phí giao hàng COD
            30.000 ₫. Mọi thay đổi không ảnh hưởng đến các đơn đã đặt trước đó.
          </p>

          <div className="flex justify-end gap-2 border-t border-border-subtle pt-4">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="border border-border px-4 py-2 text-xs font-medium tracking-[0.12em] text-ink uppercase"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={saving}
              className="bg-ink px-5 py-2 text-xs font-medium tracking-[0.12em] text-canvas uppercase disabled:opacity-50"
            >
              {saving ? 'Đang lưu...' : 'Lưu voucher'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
