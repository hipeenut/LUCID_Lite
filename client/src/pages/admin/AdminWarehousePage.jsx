import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Pencil,
  Eye,
  Trash2,
  CheckCircle2,
  Lock,
  AlertTriangle,
  Warehouse,
} from 'lucide-react';
import { adminApi } from '../../api/client.js';
import { useToast } from '../../context/ToastContext.jsx';
import StatusBadge from '../../components/StatusBadge.jsx';
import { LoadingSpinner, TableSkeleton } from '../../components/LoadingState.jsx';
import ErrorState from '../../components/ErrorState.jsx';
import EmptyState from '../../components/EmptyState.jsx';
import Modal from '../../components/Modal.jsx';
import ConfirmDialog from '../../components/ConfirmDialog.jsx';
import { formatDateTime, formatVnd, toNumber } from '../../utils/format.js';

export default function AdminWarehousePage() {
  const toast = useToast();
  const [activeTab, setActiveTab] = useState('receipts');

  // Data
  const [statusFilter, setStatusFilter] = useState('');
  const [reloadTick, setReloadTick] = useState(0);
  const requestKey = `${statusFilter}|${reloadTick}`;
  const [warehouseState, setWarehouseState] = useState({
    key: '',
    receipts: [],
    suppliers: [],
    lowStock: [],
    products: [],
    error: '',
  });

  // Supplier Modal
  const [supModalOpen, setSupModalOpen] = useState(false);
  const [editingSup, setEditingSup] = useState(null);
  const [supForm, setSupForm] = useState({
    name: '',
    phone: '',
    email: '',
    address_text: '',
    is_active: true,
  });
  const [savingSup, setSavingSup] = useState(false);

  // Create DRAFT Receipt Modal
  const [createReceiptOpen, setCreateReceiptOpen] = useState(false);
  const [newReceiptForm, setNewReceiptForm] = useState({ supplier_id: '', note: '' });
  const [creatingReceipt, setCreatingReceipt] = useState(false);

  // Receipt Detail Editor Modal
  const [selectedReceiptId, setSelectedReceiptId] = useState(null);
  const [receiptDetail, setReceiptDetail] = useState(null);
  const [receiptDetailLoading, setReceiptDetailLoading] = useState(false);

  // 2-step SKU selector for adding line item to DRAFT receipt
  const [pickerProductId, setPickerProductId] = useState('');
  const [pickerVariants, setPickerVariants] = useState([]);
  const [loadingPickerVariants, setLoadingPickerVariants] = useState(false);
  const [lineForm, setLineForm] = useState({ variant_id: '', quantity: '10', unit_cost: '150000' });
  const [mutatingReceipt, setMutatingReceipt] = useState(false);

  // Confirm Dialogs
  const [confirmPostOpen, setConfirmPostOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    (async () => {
      try {
        const [recRes, supRes, lowRes, prodRes] = await Promise.all([
          adminApi.receipts({ status: statusFilter || undefined }, controller.signal),
          adminApi.suppliers(controller.signal),
          adminApi.lowStock(controller.signal),
          adminApi.products({}, controller.signal),
        ]);
        if (!cancelled) {
          setWarehouseState({
            key: requestKey,
            receipts: Array.isArray(recRes?.items) ? recRes.items : [],
            suppliers: Array.isArray(supRes?.items) ? supRes.items : [],
            lowStock: Array.isArray(lowRes?.items) ? lowRes.items : [],
            products: Array.isArray(prodRes?.items) ? prodRes.items : [],
            error: '',
          });
        }
      } catch (err) {
        if (cancelled || err?.name === 'AbortError') return;
        setWarehouseState((prev) => ({
          ...prev,
          key: requestKey,
          error: err.message || 'Không thể tải dữ liệu kho và nhà cung cấp.',
        }));
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [statusFilter, requestKey]);

  const loading = warehouseState.key !== requestKey;
  const { receipts, suppliers, lowStock, products, error } = warehouseState;
  const loadAll = () => setReloadTick((n) => n + 1);

  const loadReceiptDetail = useCallback(
    async (receiptId) => {
      setReceiptDetailLoading(true);
      try {
        const res = await adminApi.receiptDetail(receiptId);
        setReceiptDetail(res);
      } catch (err) {
        toast.error(err.message || 'Không thể tải chi tiết phiếu nhập.');
        setSelectedReceiptId(null);
      } finally {
        setReceiptDetailLoading(false);
      }
    },
    [toast],
  );

  const openReceiptModal = (receiptId) => {
    setSelectedReceiptId(receiptId);
    setPickerProductId('');
    setPickerVariants([]);
    setLineForm({ variant_id: '', quantity: '10', unit_cost: '150000' });
    loadReceiptDetail(receiptId);
  };

  // Load variants when user chooses a product in the line-item picker
  const handleSelectPickerProduct = async (productId) => {
    setPickerProductId(productId);
    setLineForm((p) => ({ ...p, variant_id: '' }));
    if (!productId) {
      setPickerVariants([]);
      return;
    }
    setLoadingPickerVariants(true);
    try {
      const res = await adminApi.productDetail(productId);
      const vars = Array.isArray(res?.variants) ? res.variants : [];
      setPickerVariants(vars);
      if (vars.length > 0) {
        setLineForm((p) => ({ ...p, variant_id: String(vars[0].variant_id) }));
      }
    } catch (err) {
      toast.error(err.message || 'Không thể tải SKU của sản phẩm.');
    } finally {
      setLoadingPickerVariants(false);
    }
  };

  // Supplier handlers
  const openCreateSupplier = () => {
    setEditingSup(null);
    setSupForm({ name: '', phone: '', email: '', address_text: '', is_active: true });
    setSupModalOpen(true);
  };

  const openEditSupplier = (sup) => {
    setEditingSup(sup);
    setSupForm({
      name: sup.name || '',
      phone: sup.phone || '',
      email: sup.email || '',
      address_text: sup.address_text || '',
      is_active: Boolean(sup.is_active),
    });
    setSupModalOpen(true);
  };

  const handleSaveSupplier = async (e) => {
    e.preventDefault();
    if (!supForm.name.trim()) {
      toast.error('Tên nhà cung cấp không được để trống.');
      return;
    }
    setSavingSup(true);
    try {
      const payload = {
        name: supForm.name.trim(),
        phone: supForm.phone.trim() || null,
        email: supForm.email.trim() || null,
        address_text: supForm.address_text.trim() || null,
        is_active: Boolean(supForm.is_active),
      };
      if (editingSup) {
        await adminApi.updateSupplier(editingSup.supplier_id, payload);
        toast.success('Đã cập nhật nhà cung cấp.');
      } else {
        await adminApi.createSupplier(payload);
        toast.success('Đã thêm nhà cung cấp mới.');
      }
      setSupModalOpen(false);
      await loadAll();
    } catch (err) {
      toast.error(err.message || 'Không thể lưu nhà cung cấp.');
    } finally {
      setSavingSup(false);
    }
  };

  const handleToggleSupplierActive = async (sup) => {
    try {
      await adminApi.updateSupplier(sup.supplier_id, { is_active: !sup.is_active });
      toast.success(sup.is_active ? 'Đã tạm ngưng nhà cung cấp.' : 'Đã kích hoạt nhà cung cấp.');
      await loadAll();
    } catch (err) {
      toast.error(err.message || 'Không thể đổi trạng thái nhà cung cấp.');
    }
  };

  // Receipt handlers
  const activeSuppliers = useMemo(() => suppliers.filter((s) => s.is_active), [suppliers]);

  const openCreateReceipt = () => {
    setNewReceiptForm({
      supplier_id: activeSuppliers[0]?.supplier_id ? String(activeSuppliers[0].supplier_id) : '',
      note: '',
    });
    setCreateReceiptOpen(true);
  };

  const handleCreateReceipt = async (e) => {
    e.preventDefault();
    if (!newReceiptForm.supplier_id) {
      toast.error('Vui lòng chọn nhà cung cấp đang hoạt động.');
      return;
    }
    setCreatingReceipt(true);
    try {
      const res = await adminApi.createReceipt({
        supplier_id: String(newReceiptForm.supplier_id),
        note: newReceiptForm.note.trim() || null,
      });
      setCreateReceiptOpen(false);
      toast.success(`Đã tạo phiếu nhập nháp #${res?.receipt?.receipt_id}.`);
      await loadAll();
      if (res?.receipt?.receipt_id) {
        openReceiptModal(res.receipt.receipt_id);
      }
    } catch (err) {
      toast.error(err.message || 'Không thể tạo phiếu nhập kho.');
    } finally {
      setCreatingReceipt(false);
    }
  };

  const handleUpsertLine = async (e) => {
    e.preventDefault();
    if (!selectedReceiptId || !lineForm.variant_id) {
      toast.error('Vui lòng chọn SKU cần nhập kho.');
      return;
    }
    setMutatingReceipt(true);
    try {
      const res = await adminApi.upsertReceiptItem(selectedReceiptId, {
        variant_id: String(lineForm.variant_id),
        quantity: Number(lineForm.quantity),
        unit_cost: Number(lineForm.unit_cost),
      });
      setReceiptDetail(res);
      toast.success('Đã cập nhật dòng nhập kho.');
      await loadAll();
    } catch (err) {
      toast.error(err.message || 'Không thể cập nhật dòng phiếu nhập.');
    } finally {
      setMutatingReceipt(false);
    }
  };

  const handleDeleteLine = async (variantId) => {
    if (!selectedReceiptId) return;
    setMutatingReceipt(true);
    try {
      const res = await adminApi.deleteReceiptItem(selectedReceiptId, variantId);
      setReceiptDetail(res);
      toast.info('Đã xóa dòng SKU khỏi phiếu nháp.');
      await loadAll();
    } catch (err) {
      toast.error(err.message || 'Không thể xóa dòng phiếu nhập.');
    } finally {
      setMutatingReceipt(false);
    }
  };

  const handlePostReceipt = async () => {
    if (!selectedReceiptId) return;
    setMutatingReceipt(true);
    try {
      const res = await adminApi.postReceipt(selectedReceiptId);
      setReceiptDetail(res);
      setConfirmPostOpen(false);
      toast.success(`Đã chốt phiếu nhập #${selectedReceiptId} và cộng tồn kho thành công!`);
      await loadAll();
    } catch (err) {
      toast.error(err.message || 'Không thể chốt phiếu nhập.');
    } finally {
      setMutatingReceipt(false);
    }
  };

  const handleDeleteDraftReceipt = async () => {
    if (!selectedReceiptId) return;
    setMutatingReceipt(true);
    try {
      await adminApi.deleteReceipt(selectedReceiptId);
      setConfirmDeleteOpen(false);
      setSelectedReceiptId(null);
      setReceiptDetail(null);
      toast.info('Đã xóa phiếu nhập nháp.');
      await loadAll();
    } catch (err) {
      toast.error(err.message || 'Không thể xóa phiếu nhập nháp.');
    } finally {
      setMutatingReceipt(false);
    }
  };

  const receipt = receiptDetail?.receipt || null;
  const receiptItems = Array.isArray(receiptDetail?.items) ? receiptDetail.items : [];
  const isDraft = receipt?.status === 'DRAFT';
  const receiptTotalCost = receiptItems.reduce(
    (sum, item) => sum + toNumber(item.quantity, 0) * toNumber(item.unit_cost, 0),
    0,
  );

  return (
    <div className="lux-enter space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b border-border pb-5 sm:flex-row sm:items-end">
        <div>
          <p className="text-[11px] font-medium tracking-[0.2em] text-bronze-text uppercase">
            Quản trị kho hàng · Warehouse
          </p>
          <h1 className="mt-1 font-serif text-3xl font-medium text-ink sm:text-4xl">
            Kho, Nhà cung cấp &amp; Phiếu nhập
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {activeTab === 'receipts' && (
            <button
              type="button"
              onClick={openCreateReceipt}
              className="inline-flex items-center gap-2 bg-ink px-5 py-2.5 text-xs font-medium tracking-[0.14em] text-canvas uppercase hover:bg-ink/85"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Tạo phiếu nhập DRAFT
            </button>
          )}
          {activeTab === 'suppliers' && (
            <button
              type="button"
              onClick={openCreateSupplier}
              className="inline-flex items-center gap-2 bg-ink px-5 py-2.5 text-xs font-medium tracking-[0.14em] text-canvas uppercase hover:bg-ink/85"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Thêm nhà cung cấp
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2" role="tablist">
        {[
          { key: 'receipts', label: `Phiếu nhập kho (${receipts.length})` },
          { key: 'suppliers', label: `Nhà cung cấp (${suppliers.length})` },
          { key: 'low-stock', label: `Cảnh báo tồn thấp (${lowStock.length})` },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={`border px-4 py-2 text-xs font-medium tracking-[0.08em] uppercase transition-colors ${
              activeTab === tab.key
                ? 'border-ink bg-ink text-canvas'
                : 'border-border bg-canvas text-muted-strong hover:border-ink hover:text-ink'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading ? (
        <TableSkeleton rows={6} cols={5} />
      ) : error ? (
        <ErrorState message={error} onRetry={() => loadAll()} />
      ) : activeTab === 'receipts' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {[
              { value: '', label: 'Tất cả trạng thái' },
              { value: 'DRAFT', label: 'Nháp (DRAFT)' },
              { value: 'POSTED', label: 'Đã chốt sổ (POSTED)' },
            ].map((st) => (
              <button
                key={st.value || 'ALL'}
                type="button"
                onClick={() => setStatusFilter(st.value)}
                className={`border px-3 py-1.5 text-xs ${
                  statusFilter === st.value
                    ? 'border-ink bg-cream font-medium text-ink'
                    : 'border-border bg-canvas text-muted-strong hover:border-ink'
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>

          {receipts.length === 0 ? (
            <EmptyState
              icon={Warehouse}
              title="Chưa có phiếu nhập kho"
              description="Tạo phiếu nhập DRAFT, thêm các SKU cần nhập và nhấn Chốt phiếu (POST) để cộng tồn kho an toàn."
            />
          ) : (
            <div className="overflow-x-auto border border-border bg-canvas">
              <table className="w-full min-w-[720px] text-left text-xs">
                <thead className="border-b border-border bg-alabaster text-[11px] tracking-[0.1em] text-muted uppercase">
                  <tr>
                    <th className="px-4 py-3 font-medium">Mã phiếu</th>
                    <th className="px-4 py-3 font-medium">Nhà cung cấp</th>
                    <th className="px-4 py-3 font-medium">Người tạo / Thời gian</th>
                    <th className="px-4 py-3 font-medium">Trạng thái</th>
                    <th className="px-4 py-3 font-medium">Ghi chú</th>
                    <th className="px-4 py-3 text-right font-medium">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {receipts.map((rec) => (
                    <tr key={rec.receipt_id} className="hover:bg-alabaster/50">
                      <td className="tabular-nums px-4 py-3 font-medium text-ink">
                        #{rec.receipt_id}
                      </td>
                      <td className="px-4 py-3 font-medium text-ink">
                        {rec.supplier_name || `NCC #${rec.supplier_id}`}
                      </td>
                      <td className="tabular-nums px-4 py-3 text-muted-strong">
                        <p>{rec.created_by_name || `User #${rec.created_by}`}</p>
                        <p className="text-[11px] text-muted">
                          Tạo: {formatDateTime(rec.created_at)}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge type="receipt" status={rec.status} />
                      </td>
                      <td className="max-w-[200px] truncate px-4 py-3 text-muted-strong">
                        {rec.note || '—'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => openReceiptModal(rec.receipt_id)}
                          className="inline-flex items-center gap-1.5 border border-ink px-3 py-1.5 text-[11px] font-medium uppercase text-ink hover:bg-ink hover:text-canvas"
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          {rec.status === 'DRAFT' ? 'Biên tập / Chốt' : 'Xem sổ'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : activeTab === 'suppliers' ? (
        <div className="overflow-x-auto border border-border bg-canvas">
          <table className="w-full min-w-[700px] text-left text-xs">
            <thead className="border-b border-border bg-alabaster text-[11px] tracking-[0.1em] text-muted uppercase">
              <tr>
                <th className="px-4 py-3 font-medium">Nhà cung cấp</th>
                <th className="px-4 py-3 font-medium">Liên hệ</th>
                <th className="px-4 py-3 font-medium">Địa chỉ</th>
                <th className="px-4 py-3 font-medium">Trạng thái</th>
                <th className="px-4 py-3 text-right font-medium">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {suppliers.map((sup) => (
                <tr key={sup.supplier_id} className="hover:bg-alabaster/50">
                  <td className="px-4 py-3 font-medium text-ink">{sup.name}</td>
                  <td className="px-4 py-3 text-muted-strong">
                    <p className="tabular-nums">{sup.phone || '—'}</p>
                    <p className="text-[11px] text-muted">{sup.email || ''}</p>
                  </td>
                  <td className="max-w-xs px-4 py-3 text-muted-strong">
                    {sup.address_text || '—'}
                  </td>
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => handleToggleSupplierActive(sup)}
                      title="Nhấn để đổi trạng thái"
                    >
                      <StatusBadge type="active" status={sup.is_active} />
                    </button>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => openEditSupplier(sup)}
                      className="inline-flex items-center gap-1 border border-border px-3 py-1.5 text-[11px] font-medium text-ink hover:border-ink"
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      Sửa
                    </button>
                  </td>
                </tr>
              ))}
              {suppliers.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-muted">
                    Chưa có nhà cung cấp nào.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="overflow-x-auto border border-border bg-canvas">
          {lowStock.length === 0 ? (
            <div className="px-6 py-12 text-center text-sm text-success">
              Không có SKU đang mở bán nào có tồn kho ≤ 5.
            </div>
          ) : (
            <table className="w-full min-w-[600px] text-left text-xs">
              <thead className="border-b border-border bg-alabaster text-[11px] tracking-[0.1em] text-muted uppercase">
                <tr>
                  <th className="px-4 py-3 font-medium">SKU</th>
                  <th className="px-4 py-3 font-medium">Sản phẩm</th>
                  <th className="px-4 py-3 font-medium">Màu / Size</th>
                  <th className="px-4 py-3 text-right font-medium">Ngưỡng</th>
                  <th className="px-4 py-3 text-right font-medium">Tồn hiện tại</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {lowStock.map((row) => {
                  const qty = toNumber(row.stock_quantity, 0);
                  return (
                    <tr key={row.variant_id}>
                      <td className="px-4 py-3 font-mono text-[11px] font-medium text-ink">
                        {row.sku}
                      </td>
                      <td className="px-4 py-3 font-medium text-ink">{row.product_name}</td>
                      <td className="px-4 py-3 text-muted-strong">
                        {row.color_name} · {row.size_code}
                      </td>
                      <td className="tabular-nums px-4 py-3 text-right text-muted">
                        ≤ {row.low_stock_threshold ?? 5}
                      </td>
                      <td className="tabular-nums px-4 py-3 text-right">
                        <span
                          className={`inline-flex items-center gap-1 border px-2 py-0.5 font-semibold ${
                            qty === 0
                              ? 'border-danger/30 bg-[#fdf2f2] text-danger'
                              : 'border-bronze/50 bg-cream text-bronze-text'
                          }`}
                        >
                          <AlertTriangle className="h-3 w-3" aria-hidden="true" />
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
      )}

      {/* Supplier Create / Edit Modal */}
      <Modal
        open={supModalOpen}
        onClose={() => setSupModalOpen(false)}
        title={editingSup ? 'Cập nhật nhà cung cấp' : 'Thêm nhà cung cấp'}
      >
        <form onSubmit={handleSaveSupplier} className="space-y-4">
          <div>
            <label htmlFor="sup-name" className="mb-1 block text-xs font-medium text-ink">
              Tên nhà cung cấp <span className="text-danger">*</span>
            </label>
            <input
              id="sup-name"
              type="text"
              required
              value={supForm.name}
              onChange={(e) => setSupForm((p) => ({ ...p, name: e.target.value }))}
              className="h-10 w-full border border-border bg-canvas px-3 text-sm text-ink"
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="sup-phone" className="mb-1 block text-xs font-medium text-ink">
                Số điện thoại
              </label>
              <input
                id="sup-phone"
                type="tel"
                value={supForm.phone}
                onChange={(e) => setSupForm((p) => ({ ...p, phone: e.target.value }))}
                className="h-10 w-full border border-border bg-canvas px-3 text-sm text-ink"
              />
            </div>
            <div>
              <label htmlFor="sup-email" className="mb-1 block text-xs font-medium text-ink">
                Email
              </label>
              <input
                id="sup-email"
                type="email"
                value={supForm.email}
                onChange={(e) => setSupForm((p) => ({ ...p, email: e.target.value }))}
                className="h-10 w-full border border-border bg-canvas px-3 text-sm text-ink"
              />
            </div>
          </div>
          <div>
            <label htmlFor="sup-address" className="mb-1 block text-xs font-medium text-ink">
              Địa chỉ
            </label>
            <textarea
              id="sup-address"
              rows={2}
              value={supForm.address_text}
              onChange={(e) => setSupForm((p) => ({ ...p, address_text: e.target.value }))}
              className="w-full border border-border bg-canvas px-3 py-2 text-sm text-ink"
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-ink">
            <input
              type="checkbox"
              checked={supForm.is_active}
              onChange={(e) => setSupForm((p) => ({ ...p, is_active: e.target.checked }))}
              className="h-4 w-4 accent-ink"
            />
            Đang hợp tác (is_active)
          </label>
          <div className="flex justify-end gap-2 border-t border-border-subtle pt-4">
            <button
              type="button"
              onClick={() => setSupModalOpen(false)}
              className="border border-border px-4 py-2 text-xs uppercase"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={savingSup}
              className="bg-ink px-5 py-2 text-xs font-medium tracking-[0.12em] text-canvas uppercase disabled:opacity-50"
            >
              {savingSup ? 'Đang lưu...' : 'Lưu'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Create DRAFT Receipt Modal */}
      <Modal
        open={createReceiptOpen}
        onClose={() => setCreateReceiptOpen(false)}
        title="Tạo phiếu nhập kho nháp (DRAFT)"
      >
        <form onSubmit={handleCreateReceipt} className="space-y-4">
          <div>
            <label htmlFor="rec-supplier" className="mb-1 block text-xs font-medium text-ink">
              Nhà cung cấp đang hoạt động <span className="text-danger">*</span>
            </label>
            <select
              id="rec-supplier"
              required
              value={newReceiptForm.supplier_id}
              onChange={(e) => setNewReceiptForm((p) => ({ ...p, supplier_id: e.target.value }))}
              className="h-10 w-full border border-border bg-canvas px-3 text-sm text-ink"
            >
              <option value="">Chọn nhà cung cấp</option>
              {activeSuppliers.map((s) => (
                <option key={s.supplier_id} value={s.supplier_id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="rec-note" className="mb-1 block text-xs font-medium text-ink">
              Ghi chú nhập hàng
            </label>
            <textarea
              id="rec-note"
              rows={2}
              value={newReceiptForm.note}
              onChange={(e) => setNewReceiptForm((p) => ({ ...p, note: e.target.value }))}
              placeholder="Đợt bổ sung tồn kho tháng..."
              className="w-full border border-border bg-canvas px-3 py-2 text-sm text-ink"
            />
          </div>
          <div className="flex justify-end gap-2 border-t border-border-subtle pt-4">
            <button
              type="button"
              onClick={() => setCreateReceiptOpen(false)}
              className="border border-border px-4 py-2 text-xs uppercase"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={creatingReceipt}
              className="bg-ink px-5 py-2 text-xs font-medium tracking-[0.12em] text-canvas uppercase disabled:opacity-50"
            >
              {creatingReceipt ? 'Đang tạo...' : 'Tạo phiếu nháp'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Receipt Detail Editor Modal */}
      <Modal
        open={Boolean(selectedReceiptId)}
        onClose={() => {
          setSelectedReceiptId(null);
          setReceiptDetail(null);
        }}
        title={`Phiếu nhập kho #${selectedReceiptId || ''}`}
        maxWidth="max-w-4xl"
      >
        {receiptDetailLoading ? (
          <LoadingSpinner label="Đang tải chi tiết phiếu nhập..." className="py-10" />
        ) : receipt ? (
          <div className="space-y-5">
            {/* Header Status Banner */}
            <div className="flex flex-wrap items-center justify-between gap-3 border border-border bg-alabaster p-4">
              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <StatusBadge type="receipt" status={receipt.status} />
                  <span className="text-xs font-medium text-ink">
                    {receipt.supplier_name || `NCC #${receipt.supplier_id}`}
                  </span>
                </div>
                <p className="tabular-nums mt-1.5 text-xs text-muted">
                  Tạo lúc: {formatDateTime(receipt.created_at)}
                  {receipt.posted_at && ` · Chốt sổ lúc: ${formatDateTime(receipt.posted_at)}`}
                </p>
                {receipt.note && <p className="mt-1 text-xs text-muted-strong">{receipt.note}</p>}
              </div>

              {isDraft ? (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={mutatingReceipt}
                    onClick={() => setConfirmDeleteOpen(true)}
                    className="inline-flex items-center gap-1.5 border border-danger bg-canvas px-3.5 py-2 text-xs font-medium tracking-[0.1em] text-danger uppercase hover:bg-danger hover:text-canvas disabled:opacity-40"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Xóa phiếu nháp
                  </button>
                  <button
                    type="button"
                    disabled={mutatingReceipt || receiptItems.length === 0}
                    onClick={() => setConfirmPostOpen(true)}
                    className="inline-flex items-center gap-1.5 bg-ink px-4 py-2 text-xs font-medium tracking-[0.1em] text-canvas uppercase hover:bg-ink/85 disabled:opacity-40"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Chốt phiếu nhập (POST)
                  </button>
                </div>
              ) : (
                <div className="inline-flex items-center gap-2 border border-success/35 bg-[#eef6f0] px-3.5 py-2 text-xs text-success">
                  <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Đã khóa bất biến (Trigger DB bảo vệ phiếu POSTED)</span>
                </div>
              )}
            </div>

            {/* DRAFT Line Item Editor */}
            {isDraft && (
              <form
                onSubmit={handleUpsertLine}
                className="space-y-3 border border-border bg-canvas p-4"
              >
                <p className="text-xs font-semibold tracking-[0.12em] text-ink uppercase">
                  Thêm / Cập nhật dòng SKU vào phiếu nháp
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                  <div className="sm:col-span-4">
                    <label htmlFor="line-product" className="mb-1 block text-[11px] text-muted">
                      1. Chọn sản phẩm
                    </label>
                    <select
                      id="line-product"
                      value={pickerProductId}
                      onChange={(e) => handleSelectPickerProduct(e.target.value)}
                      className="h-9 w-full border border-border bg-canvas px-2 text-xs text-ink"
                    >
                      <option value="">-- Chọn sản phẩm --</option>
                      {products.map((p) => (
                        <option key={p.product_id} value={p.product_id}>
                          {p.product_name || p.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-4">
                    <label htmlFor="line-variant" className="mb-1 block text-[11px] text-muted">
                      2. Chọn SKU
                    </label>
                    <select
                      id="line-variant"
                      required
                      disabled={!pickerProductId || loadingPickerVariants}
                      value={lineForm.variant_id}
                      onChange={(e) => setLineForm((p) => ({ ...p, variant_id: e.target.value }))}
                      className="h-9 w-full border border-border bg-canvas px-2 text-xs text-ink disabled:bg-alabaster"
                    >
                      {loadingPickerVariants ? (
                        <option value="">Đang tải SKU...</option>
                      ) : pickerVariants.length === 0 ? (
                        <option value="">-- Chọn SKU --</option>
                      ) : (
                        pickerVariants.map((v) => (
                          <option key={v.variant_id} value={v.variant_id}>
                            {v.sku} ({v.color_name}/{v.size_code}) · Tồn: {v.stock_quantity}
                          </option>
                        ))
                      )}
                    </select>
                  </div>

                  <div className="sm:col-span-2">
                    <label htmlFor="line-qty" className="mb-1 block text-[11px] text-muted">
                      Số lượng nhập
                    </label>
                    <input
                      id="line-qty"
                      type="number"
                      min={1}
                      required
                      value={lineForm.quantity}
                      onChange={(e) => setLineForm((p) => ({ ...p, quantity: e.target.value }))}
                      className="tabular-nums h-9 w-full border border-border bg-canvas px-2 text-xs text-ink"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label htmlFor="line-cost" className="mb-1 block text-[11px] text-muted">
                      Giá vốn (VND)
                    </label>
                    <input
                      id="line-cost"
                      type="number"
                      min={0}
                      step={1000}
                      required
                      value={lineForm.unit_cost}
                      onChange={(e) => setLineForm((p) => ({ ...p, unit_cost: e.target.value }))}
                      className="tabular-nums h-9 w-full border border-border bg-canvas px-2 text-xs text-ink"
                    />
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={mutatingReceipt || !lineForm.variant_id}
                    className="bg-ink px-4 py-2 text-xs font-medium tracking-[0.12em] text-canvas uppercase disabled:opacity-40"
                  >
                    {mutatingReceipt ? 'Đang lưu...' : 'Lưu dòng SKU'}
                  </button>
                </div>
              </form>
            )}

            {/* Items Table */}
            <div className="overflow-x-auto border border-border">
              <table className="w-full min-w-[560px] text-left text-xs">
                <thead className="border-b border-border bg-alabaster text-[11px] text-muted uppercase">
                  <tr>
                    <th className="px-3 py-2.5 font-medium">SKU / Sản phẩm</th>
                    <th className="px-3 py-2.5 text-right font-medium">Số lượng</th>
                    <th className="px-3 py-2.5 text-right font-medium">Đơn giá nhập</th>
                    <th className="px-3 py-2.5 text-right font-medium">Thành tiền</th>
                    {isDraft && <th className="px-3 py-2.5 text-right font-medium">Xóa</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {receiptItems.map((item) => {
                    const qty = toNumber(item.quantity, 0);
                    const cost = toNumber(item.unit_cost, 0);
                    return (
                      <tr key={item.variant_id}>
                        <td className="px-3 py-2.5">
                          <p className="font-mono text-[11px] font-medium text-ink">
                            {item.sku || `Variant #${item.variant_id}`}
                          </p>
                          <p className="text-[11px] text-muted">
                            {[item.product_name, item.color_name, item.size_code]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        </td>
                        <td className="tabular-nums px-3 py-2.5 text-right font-medium text-ink">
                          {qty}
                        </td>
                        <td className="tabular-nums px-3 py-2.5 text-right text-muted-strong">
                          {formatVnd(cost)}
                        </td>
                        <td className="tabular-nums px-3 py-2.5 text-right font-medium text-ink">
                          {formatVnd(qty * cost)}
                        </td>
                        {isDraft && (
                          <td className="px-3 py-2.5 text-right">
                            <button
                              type="button"
                              disabled={mutatingReceipt}
                              onClick={() => handleDeleteLine(item.variant_id)}
                              aria-label="Xóa dòng phiếu nhập"
                              className="p-1 text-danger hover:bg-[#fdf2f2]"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                  {receiptItems.length === 0 && (
                    <tr>
                      <td colSpan={isDraft ? 5 : 4} className="px-4 py-8 text-center text-muted">
                        Phiếu nhập chưa có dòng SKU nào.
                      </td>
                    </tr>
                  )}
                </tbody>
                {receiptItems.length > 0 && (
                  <tfoot className="border-t border-border bg-alabaster font-semibold text-ink">
                    <tr>
                      <td colSpan={3} className="px-3 py-2.5 text-right">
                        Tổng giá trị phiếu nhập:
                      </td>
                      <td className="tabular-nums px-3 py-2.5 text-right">
                        {formatVnd(receiptTotalCost)}
                      </td>
                      {isDraft && <td />}
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={confirmPostOpen}
        loading={mutatingReceipt}
        title={`Chốt phiếu nhập kho #${selectedReceiptId}`}
        message="Hệ thống sẽ gọi thủ tục warehouse.sp_post_receipt để chuyển phiếu sang POSTED và cộng tồn kho đúng một lần. Sau khi chốt, phiếu nhập sẽ bị khóa vĩnh viễn và không thể sửa hay xóa."
        confirmLabel="Xác nhận chốt sổ"
        onConfirm={handlePostReceipt}
        onCancel={() => setConfirmPostOpen(false)}
      />

      <ConfirmDialog
        open={confirmDeleteOpen}
        danger
        loading={mutatingReceipt}
        title={`Xóa phiếu nhập nháp #${selectedReceiptId}`}
        message="Phiếu nháp và toàn bộ dòng hàng bên trong sẽ bị xóa vĩnh viễn (không ảnh hưởng tồn kho)."
        confirmLabel="Xóa phiếu nháp"
        onConfirm={handleDeleteDraftReceipt}
        onCancel={() => setConfirmDeleteOpen(false)}
      />
    </div>
  );
}
