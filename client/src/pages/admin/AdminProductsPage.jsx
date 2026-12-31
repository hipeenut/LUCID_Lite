import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Pencil,
  Layers,
  Image as ImageIcon,
  Upload,
  Trash2,
  Search,
  Check,
  X,
} from 'lucide-react';
import { adminApi } from '../../api/client.js';
import { useToast } from '../../context/ToastContext.jsx';
import StatusBadge from '../../components/StatusBadge.jsx';
import ProductPlaceholder from '../../components/ProductPlaceholder.jsx';
import { LoadingSpinner, TableSkeleton } from '../../components/LoadingState.jsx';
import ErrorState from '../../components/ErrorState.jsx';
import Modal from '../../components/Modal.jsx';
import ConfirmDialog from '../../components/ConfirmDialog.jsx';
import {
  formatPriceRange,
  formatVnd,
  GENDER_LABELS,
  slugifyText,
  toNumber,
} from '../../utils/format.js';

const MAX_IMAGE_BYTES = 4 * 1024 * 1024; // 4MB

function TaxonomyCard({
  title,
  items,
  idKey,
  labelKey,
  extraColor = false,
  placeholder,
  onCreate,
  onUpdate,
  onDelete,
}) {
  const toast = useToast();
  const [name, setName] = useState('');
  const [hex, setHex] = useState('#111111');
  const [saving, setSaving] = useState(false);

  const [editId, setEditId] = useState(null);
  const [editName, setEditName] = useState('');
  const [editHex, setEditHex] = useState('#111111');
  const [deleteTarget, setDeleteTarget] = useState(null);

  const handleAdd = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      const payload = extraColor
        ? { [labelKey]: name.trim(), hex_code: hex.toUpperCase() }
        : { [labelKey]: name.trim() };
      await onCreate(payload);
      setName('');
      toast.success(`Đã thêm ${title.toLowerCase()} mới.`);
    } catch (err) {
      toast.error(err.message || `Không thể thêm ${title.toLowerCase()}.`);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEdit = async (id) => {
    if (!editName.trim()) return;
    setSaving(true);
    try {
      const payload = extraColor
        ? { [labelKey]: editName.trim(), hex_code: editHex.toUpperCase() }
        : { [labelKey]: editName.trim() };
      await onUpdate(id, payload);
      setEditId(null);
      toast.success(`Đã cập nhật ${title.toLowerCase()}.`);
    } catch (err) {
      toast.error(err.message || `Không thể cập nhật ${title.toLowerCase()}.`);
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await onDelete(deleteTarget[idKey]);
      setDeleteTarget(null);
      toast.success(`Đã xóa ${title.toLowerCase()}.`);
    } catch (err) {
      toast.error(err.message || 'Không thể xóa (mục này có thể đang được sản phẩm tham chiếu).');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="flex flex-col border border-border bg-canvas">
      <div className="border-b border-border px-5 py-3.5">
        <h2 className="font-serif text-xl font-medium text-ink">
          {title} ({items.length})
        </h2>
      </div>

      <form onSubmit={handleAdd} className="flex flex-wrap gap-2 border-b border-border-subtle bg-alabaster p-4">
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={placeholder}
          aria-label={`Thêm ${title}`}
          className="h-9 min-w-[140px] flex-1 border border-border bg-canvas px-3 text-xs text-ink focus:border-ink focus:outline-none"
        />
        {extraColor && (
          <div className="flex items-center gap-1.5 border border-border bg-canvas px-2">
            <input
              type="color"
              value={hex}
              onChange={(e) => setHex(e.target.value)}
              aria-label="Chọn mã màu"
              className="h-6 w-6 cursor-pointer border-0 bg-transparent p-0"
            />
            <input
              type="text"
              value={hex}
              onChange={(e) => setHex(e.target.value)}
              maxLength={7}
              aria-label="Mã màu hex"
              className="w-16 font-mono text-[11px] text-ink uppercase focus:outline-none"
            />
          </div>
        )}
        <button
          type="submit"
          disabled={saving || !name.trim()}
          className="h-9 bg-ink px-3.5 text-[11px] font-medium tracking-[0.12em] text-canvas uppercase disabled:opacity-40"
        >
          Thêm
        </button>
      </form>

      <ul className="max-h-72 divide-y divide-border-subtle overflow-y-auto">
        {items.map((item) => {
          const id = item[idKey];
          const isEditing = String(editId) === String(id);
          return (
            <li key={id} className="flex items-center justify-between gap-2 px-4 py-2.5 text-xs">
              {isEditing ? (
                <div className="flex flex-1 flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="h-8 flex-1 border border-ink bg-canvas px-2 text-xs text-ink focus:outline-none"
                  />
                  {extraColor && (
                    <input
                      type="color"
                      value={editHex}
                      onChange={(e) => setEditHex(e.target.value)}
                      className="h-7 w-7 cursor-pointer border border-border"
                    />
                  )}
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleSaveEdit(id)}
                    aria-label="Lưu thay đổi"
                    className="p-1 text-success hover:bg-cream"
                  >
                    <Check className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditId(null)}
                    aria-label="Hủy chỉnh sửa"
                    className="p-1 text-muted hover:bg-cream"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              ) : (
                <>
                  <div className="flex min-w-0 items-center gap-2">
                    {extraColor && (
                      <span
                        className="h-4 w-4 shrink-0 rounded-full border border-ink/20"
                        style={{ backgroundColor: item.hex_code || '#111111' }}
                        aria-hidden="true"
                      />
                    )}
                    <span className="truncate font-medium text-ink">{item[labelKey]}</span>
                    {extraColor && item.hex_code && (
                      <span className="font-mono text-[10px] text-muted">{item.hex_code}</span>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setEditId(id);
                        setEditName(item[labelKey] || '');
                        setEditHex(item.hex_code || '#111111');
                      }}
                      aria-label={`Sửa ${item[labelKey]}`}
                      className="p-1 text-muted hover:text-ink"
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(item)}
                      aria-label={`Xóa ${item[labelKey]}`}
                      className="p-1 text-muted hover:text-danger"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </>
              )}
            </li>
          );
        })}
        {items.length === 0 && (
          <li className="px-4 py-6 text-center text-xs text-muted">Chưa có dữ liệu.</li>
        )}
      </ul>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        danger
        loading={saving}
        title={`Xóa ${title.toLowerCase()}`}
        message={`Xác nhận xóa "${deleteTarget?.[labelKey] || ''}"? Nếu mục này đang được sản phẩm tham chiếu, hệ thống sẽ từ chối xóa để bảo toàn dữ liệu.`}
        confirmLabel="Xóa"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </section>
  );
}

export default function AdminProductsPage() {
  const toast = useToast();
  const [activeTab, setActiveTab] = useState('products');

  // Lists
  const [reloadTick, setReloadTick] = useState(0);
  const [catalogState, setCatalogState] = useState({
    loadedTick: -1,
    products: [],
    categories: [],
    brands: [],
    colors: [],
    sizes: [],
    error: '',
  });
  const [searchTerm, setSearchTerm] = useState('');

  // Product Create/Edit Modal
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [productForm, setProductForm] = useState({
    name: '',
    slug: '',
    category_id: '',
    brand_id: '',
    gender: 'UNISEX',
    description: '',
    is_active: true,
  });
  const [savingProduct, setSavingProduct] = useState(false);

  // Detail Modal (Variants + R2 Images)
  const [detailProductId, setDetailProductId] = useState(null);
  const [detailData, setDetailData] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailSection, setDetailSection] = useState('variants');

  // Variant Create/Edit
  const [variantForm, setVariantForm] = useState({
    color_id: '',
    size_id: '',
    sku: '',
    selling_price: '',
    is_active: true,
  });
  const [savingVariant, setSavingVariant] = useState(false);
  const [editingVariantId, setEditingVariantId] = useState(null);
  const [editVariantPrice, setEditVariantPrice] = useState('');

  // R2 Image Upload & Edit
  const [imageFile, setImageFile] = useState(null);
  const [imagePreview, setImagePreview] = useState('');
  const [imageAlt, setImageAlt] = useState('');
  const [imageSort, setImageSort] = useState('0');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [deletingImage, setDeletingImage] = useState(null);
  const [imgMetaEdits, setImgMetaEdits] = useState({});

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    (async () => {
      try {
        const [prodRes, catRes, brandRes, colorRes, sizeRes] = await Promise.all([
          adminApi.products({}, controller.signal),
          adminApi.categories(controller.signal),
          adminApi.brands(controller.signal),
          adminApi.colors(controller.signal),
          adminApi.sizes(controller.signal),
        ]);
        if (!cancelled) {
          setCatalogState({
            loadedTick: reloadTick,
            products: Array.isArray(prodRes?.items) ? prodRes.items : [],
            categories: Array.isArray(catRes?.items) ? catRes.items : [],
            brands: Array.isArray(brandRes?.items) ? brandRes.items : [],
            colors: Array.isArray(colorRes?.items) ? colorRes.items : [],
            sizes: Array.isArray(sizeRes?.items) ? sizeRes.items : [],
            error: '',
          });
        }
      } catch (err) {
        if (cancelled || err?.name === 'AbortError') return;
        setCatalogState((prev) => ({
          ...prev,
          loadedTick: reloadTick,
          error: err.message || 'Không thể tải dữ liệu sản phẩm và danh mục.',
        }));
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [reloadTick]);

  const loading = catalogState.loadedTick !== reloadTick;
  const { products, categories, brands, colors, sizes, error } = catalogState;
  const loadAll = () => setReloadTick((n) => n + 1);

  useEffect(() => {
    return () => {
      if (imagePreview) URL.revokeObjectURL(imagePreview);
    };
  }, [imagePreview]);

  const loadProductDetail = useCallback(async (productId) => {
    setDetailLoading(true);
    try {
      const res = await adminApi.productDetail(productId);
      setDetailData(res);
      const edits = {};
      (res?.images || []).forEach((img) => {
        edits[img.image_id] = {
          alt_text: img.alt_text || '',
          sort_order: String(img.sort_order ?? 0),
        };
      });
      setImgMetaEdits(edits);
    } catch (err) {
      toast.error(err.message || 'Không thể tải chi tiết sản phẩm.');
    } finally {
      setDetailLoading(false);
    }
  }, [toast]);

  const openDetailModal = (productId, section = 'variants') => {
    setDetailProductId(productId);
    setDetailSection(section);
    setEditingVariantId(null);
    setImageFile(null);
    setImagePreview('');
    setImageAlt('');
    setImageSort('0');
    setVariantForm({
      color_id: colors[0]?.color_id ? String(colors[0].color_id) : '',
      size_id: sizes[0]?.size_id ? String(sizes[0].size_id) : '',
      sku: '',
      selling_price: '',
      is_active: true,
    });
    loadProductDetail(productId);
  };

  const openCreateProduct = () => {
    setEditingProduct(null);
    setProductForm({
      name: '',
      slug: '',
      category_id: categories[0]?.category_id ? String(categories[0].category_id) : '',
      brand_id: brands[0]?.brand_id ? String(brands[0].brand_id) : '',
      gender: 'UNISEX',
      description: '',
      is_active: true,
    });
    setProductModalOpen(true);
  };

  const openEditProduct = async (prodSummary) => {
    setEditingProduct(prodSummary);
    setProductForm({
      name: prodSummary.product_name || prodSummary.name || '',
      slug: prodSummary.slug || '',
      category_id: String(prodSummary.category_id || ''),
      brand_id: String(prodSummary.brand_id || ''),
      gender: prodSummary.gender || 'UNISEX',
      description: prodSummary.description || '',
      is_active: Boolean(prodSummary.is_active),
    });
    setProductModalOpen(true);
    // Fetch full product description if summary didn't include it
    try {
      const detail = await adminApi.productDetail(prodSummary.product_id);
      if (detail?.product) {
        setProductForm((prev) => ({
          ...prev,
          description: detail.product.description || '',
        }));
      }
    } catch {
      // ignore optional enrichment error
    }
  };

  const handleSaveProduct = async (e) => {
    e.preventDefault();
    if (!productForm.name.trim() || !productForm.slug.trim()) {
      toast.error('Vui lòng nhập tên sản phẩm và đường dẫn slug hợp lệ.');
      return;
    }
    setSavingProduct(true);
    try {
      const payload = {
        name: productForm.name.trim(),
        slug: productForm.slug.trim().toLowerCase(),
        category_id: String(productForm.category_id),
        brand_id: String(productForm.brand_id),
        gender: productForm.gender,
        description: productForm.description.trim() || null,
        is_active: Boolean(productForm.is_active),
      };
      if (editingProduct) {
        await adminApi.updateProduct(editingProduct.product_id, payload);
        toast.success('Đã cập nhật sản phẩm.');
      } else {
        await adminApi.createProduct(payload);
        toast.success('Đã tạo sản phẩm mới.');
      }
      setProductModalOpen(false);
      await loadAll();
    } catch (err) {
      toast.error(err.message || 'Không thể lưu sản phẩm.');
    } finally {
      setSavingProduct(false);
    }
  };

  const handleToggleProductActive = async (prod) => {
    try {
      await adminApi.updateProduct(prod.product_id, { is_active: !prod.is_active });
      toast.success(prod.is_active ? 'Đã tạm ngưng sản phẩm.' : 'Đã mở bán lại sản phẩm.');
      await loadAll();
    } catch (err) {
      toast.error(err.message || 'Không thể cập nhật trạng thái sản phẩm.');
    }
  };

  const handleCreateVariant = async (e) => {
    e.preventDefault();
    if (!detailProductId) return;
    if (!variantForm.sku.trim() || !variantForm.selling_price) {
      toast.error('Vui lòng nhập mã SKU và giá bán VND.');
      return;
    }
    setSavingVariant(true);
    try {
      await adminApi.createVariant(detailProductId, {
        color_id: String(variantForm.color_id),
        size_id: String(variantForm.size_id),
        sku: variantForm.sku.trim().toUpperCase(),
        selling_price: Number(variantForm.selling_price),
        is_active: Boolean(variantForm.is_active),
      });
      setVariantForm((p) => ({ ...p, sku: '', selling_price: '' }));
      toast.success('Đã tạo SKU mới (tồn kho tự động khởi tạo = 0).');
      await Promise.all([loadProductDetail(detailProductId), loadAll()]);
    } catch (err) {
      toast.error(err.message || 'Không thể tạo biến thể SKU.');
    } finally {
      setSavingVariant(false);
    }
  };

  const handleUpdateVariant = async (variantId, patch) => {
    setSavingVariant(true);
    try {
      await adminApi.updateVariant(variantId, patch);
      setEditingVariantId(null);
      toast.success('Đã cập nhật SKU.');
      await Promise.all([loadProductDetail(detailProductId), loadAll()]);
    } catch (err) {
      toast.error(err.message || 'Không thể cập nhật SKU.');
    } finally {
      setSavingVariant(false);
    }
  };

  const handleSelectImageFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      toast.error('Chỉ chấp nhận ảnh định dạng JPG, PNG hoặc WebP.');
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      toast.error('Dung lượng ảnh tối đa là 4 MB.');
      return;
    }
    if (imagePreview) URL.revokeObjectURL(imagePreview);
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
  };

  const handleUploadImage = async (e) => {
    e.preventDefault();
    if (!detailProductId || !imageFile) {
      toast.error('Vui lòng chọn tệp ảnh để tải lên R2.');
      return;
    }
    setUploadingImage(true);
    try {
      const fd = new FormData();
      fd.append('file', imageFile);
      if (imageAlt.trim()) fd.append('alt_text', imageAlt.trim());
      fd.append('sort_order', String(Math.max(0, parseInt(imageSort || '0', 10) || 0)));

      await adminApi.uploadProductImage(detailProductId, fd);
      setImageFile(null);
      if (imagePreview) URL.revokeObjectURL(imagePreview);
      setImagePreview('');
      setImageAlt('');
      setImageSort('0');
      toast.success('Đã tải ảnh lên Cloudflare R2 và lưu vào sản phẩm.');
      await Promise.all([loadProductDetail(detailProductId), loadAll()]);
    } catch (err) {
      toast.error(err.message || 'Tải ảnh lên R2 thất bại.');
    } finally {
      setUploadingImage(false);
    }
  };

  const handleSaveImageMeta = async (imageId) => {
    const edit = imgMetaEdits[imageId];
    if (!edit) return;
    try {
      await adminApi.updateImage(imageId, {
        alt_text: edit.alt_text.trim() || null,
        sort_order: Math.max(0, parseInt(edit.sort_order || '0', 10) || 0),
      });
      toast.success('Đã cập nhật thông tin ảnh.');
      await Promise.all([loadProductDetail(detailProductId), loadAll()]);
    } catch (err) {
      toast.error(err.message || 'Không thể cập nhật ảnh.');
    }
  };

  const handleDeleteImage = async () => {
    if (!deletingImage) return;
    try {
      await adminApi.deleteImage(deletingImage.image_id);
      setDeletingImage(null);
      toast.success('Đã xóa ảnh khỏi sản phẩm và R2.');
      await Promise.all([loadProductDetail(detailProductId), loadAll()]);
    } catch (err) {
      toast.error(err.message || 'Không thể xóa ảnh.');
    }
  };

  const filteredProducts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        (p.product_name || p.name || '').toLowerCase().includes(q) ||
        (p.slug || '').toLowerCase().includes(q) ||
        (p.brand_name || '').toLowerCase().includes(q) ||
        (p.category_name || '').toLowerCase().includes(q),
    );
  }, [products, searchTerm]);

  return (
    <div className="lux-enter space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b border-border pb-5 sm:flex-row sm:items-end">
        <div>
          <p className="text-[11px] font-medium tracking-[0.2em] text-bronze-text uppercase">
            Quản trị danh mục &amp; Cloudflare R2
          </p>
          <h1 className="mt-1 font-serif text-3xl font-medium text-ink sm:text-4xl">
            Sản phẩm, SKU &amp; Kho ảnh
          </h1>
        </div>
        {activeTab === 'products' && (
          <button
            type="button"
            onClick={openCreateProduct}
            className="inline-flex items-center gap-2 bg-ink px-5 py-2.5 text-xs font-medium tracking-[0.14em] text-canvas uppercase hover:bg-ink/85"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Thêm sản phẩm
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2" role="tablist">
        {[
          { key: 'products', label: `Sản phẩm & SKU & Ảnh (${products.length})` },
          { key: 'taxonomy', label: 'Danh mục / Thương hiệu / Màu / Size' },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={`border px-4 py-2 text-xs font-medium tracking-[0.1em] uppercase transition-colors ${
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
        <TableSkeleton rows={6} cols={6} />
      ) : error ? (
        <ErrorState message={error} onRetry={() => loadAll()} />
      ) : activeTab === 'products' ? (
        <div className="space-y-4">
          <div className="relative max-w-md">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Lọc nhanh theo tên, slug, thương hiệu, danh mục..."
              aria-label="Tìm sản phẩm quản trị"
              className="h-10 w-full border border-border bg-canvas pr-3 pl-10 text-sm text-ink focus:border-ink focus:outline-none"
            />
          </div>

          <div className="overflow-x-auto border border-border bg-canvas">
            <table className="w-full min-w-[780px] text-left text-xs">
              <thead className="border-b border-border bg-alabaster text-[11px] tracking-[0.1em] text-muted uppercase">
                <tr>
                  <th className="px-4 py-3 font-medium">Sản phẩm</th>
                  <th className="px-4 py-3 font-medium">Danh mục / Hãng</th>
                  <th className="px-4 py-3 font-medium">Giới tính</th>
                  <th className="px-4 py-3 text-right font-medium">SKU / Tồn</th>
                  <th className="px-4 py-3 text-right font-medium">Khoảng giá</th>
                  <th className="px-4 py-3 font-medium">Trạng thái</th>
                  <th className="px-4 py-3 text-right font-medium">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {filteredProducts.map((prod) => (
                  <tr key={prod.product_id} className="hover:bg-alabaster/50">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div className="h-12 w-9 shrink-0 overflow-hidden border border-border-subtle bg-cream">
                          {prod.primary_image_url ? (
                            <img
                              src={prod.primary_image_url}
                              alt={prod.product_name}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <ProductPlaceholder compact />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="font-medium text-ink">{prod.product_name || prod.name}</p>
                          <p className="font-mono text-[11px] text-muted">{prod.slug}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-ink">{prod.category_name}</p>
                      <p className="text-[11px] text-muted">{prod.brand_name}</p>
                    </td>
                    <td className="px-4 py-3 text-muted-strong">
                      {GENDER_LABELS[prod.gender] || prod.gender}
                    </td>
                    <td className="tabular-nums px-4 py-3 text-right">
                      <p className="font-medium text-ink">
                        {toNumber(prod.active_variant_count, 0)} SKU
                      </p>
                      <p className="text-[11px] text-muted">
                        Tồn: {toNumber(prod.active_stock_quantity, 0)}
                      </p>
                    </td>
                    <td className="tabular-nums px-4 py-3 text-right font-medium text-ink">
                      {formatPriceRange(prod.min_price, prod.max_price)}
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => handleToggleProductActive(prod)}
                        title="Nhấn để bật / tạm ngưng"
                      >
                        <StatusBadge type="active" status={prod.is_active} />
                      </button>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openDetailModal(prod.product_id, 'variants')}
                          className="inline-flex items-center gap-1 border border-border bg-canvas px-2.5 py-1.5 text-[11px] font-medium text-ink hover:border-ink"
                        >
                          <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                          SKU
                        </button>
                        <button
                          type="button"
                          onClick={() => openDetailModal(prod.product_id, 'images')}
                          className="inline-flex items-center gap-1 border border-border bg-canvas px-2.5 py-1.5 text-[11px] font-medium text-ink hover:border-ink"
                        >
                          <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
                          Ảnh R2
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditProduct(prod)}
                          aria-label={`Chỉnh sửa ${prod.product_name}`}
                          className="border border-border bg-canvas p-1.5 text-muted hover:border-ink hover:text-ink"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {filteredProducts.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-muted">
                      Không tìm thấy sản phẩm nào.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <TaxonomyCard
            title="Danh mục"
            items={categories}
            idKey="category_id"
            labelKey="name"
            placeholder="Tên danh mục (VD: Áo khoác)"
            onCreate={async (p) => {
              await adminApi.createCategory(p);
              await loadAll();
            }}
            onUpdate={async (id, p) => {
              await adminApi.updateCategory(id, p);
              await loadAll();
            }}
            onDelete={async (id) => {
              await adminApi.deleteCategory(id);
              await loadAll();
            }}
          />
          <TaxonomyCard
            title="Thương hiệu"
            items={brands}
            idKey="brand_id"
            labelKey="name"
            placeholder="Tên thương hiệu (VD: LUCID Atelier)"
            onCreate={async (p) => {
              await adminApi.createBrand(p);
              await loadAll();
            }}
            onUpdate={async (id, p) => {
              await adminApi.updateBrand(id, p);
              await loadAll();
            }}
            onDelete={async (id) => {
              await adminApi.deleteBrand(id);
              await loadAll();
            }}
          />
          <TaxonomyCard
            title="Màu sắc"
            items={colors}
            idKey="color_id"
            labelKey="name"
            extraColor
            placeholder="Tên màu (VD: Đen tuyền)"
            onCreate={async (p) => {
              await adminApi.createColor(p);
              await loadAll();
            }}
            onUpdate={async (id, p) => {
              await adminApi.updateColor(id, p);
              await loadAll();
            }}
            onDelete={async (id) => {
              await adminApi.deleteColor(id);
              await loadAll();
            }}
          />
          <TaxonomyCard
            title="Kích cỡ"
            items={sizes}
            idKey="size_id"
            labelKey="size_code"
            placeholder="Mã size (VD: S, M, L, XL)"
            onCreate={async (p) => {
              await adminApi.createSize(p);
              await loadAll();
            }}
            onUpdate={async (id, p) => {
              await adminApi.updateSize(id, p);
              await loadAll();
            }}
            onDelete={async (id) => {
              await adminApi.deleteSize(id);
              await loadAll();
            }}
          />
        </div>
      )}

      {/* Create/Edit Product Modal */}
      <Modal
        open={productModalOpen}
        onClose={() => setProductModalOpen(false)}
        title={editingProduct ? 'Chỉnh sửa sản phẩm' : 'Tạo sản phẩm mới'}
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleSaveProduct} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="prod-name" className="mb-1 block text-xs font-medium text-ink">
                Tên sản phẩm <span className="text-danger">*</span>
              </label>
              <input
                id="prod-name"
                type="text"
                required
                value={productForm.name}
                onChange={(e) => {
                  const val = e.target.value;
                  setProductForm((prev) => ({
                    ...prev,
                    name: val,
                    slug: editingProduct ? prev.slug : slugifyText(val),
                  }));
                }}
                className="h-10 w-full border border-border bg-canvas px-3 text-sm text-ink focus:border-ink focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="prod-slug" className="mb-1 block text-xs font-medium text-ink">
                Slug URL <span className="text-danger">*</span>
              </label>
              <input
                id="prod-slug"
                type="text"
                required
                value={productForm.slug}
                onChange={(e) =>
                  setProductForm((prev) => ({ ...prev, slug: e.target.value.toLowerCase() }))
                }
                placeholder="ao-so-mi-linen-toi-gian"
                className="h-10 w-full border border-border bg-canvas px-3 font-mono text-xs text-ink focus:border-ink focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="prod-cat" className="mb-1 block text-xs font-medium text-ink">
                Danh mục
              </label>
              <select
                id="prod-cat"
                required
                value={productForm.category_id}
                onChange={(e) => setProductForm((p) => ({ ...p, category_id: e.target.value }))}
                className="h-10 w-full border border-border bg-canvas px-2.5 text-sm text-ink focus:border-ink focus:outline-none"
              >
                <option value="">Chọn danh mục</option>
                {categories.map((c) => (
                  <option key={c.category_id} value={c.category_id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="prod-brand" className="mb-1 block text-xs font-medium text-ink">
                Thương hiệu
              </label>
              <select
                id="prod-brand"
                required
                value={productForm.brand_id}
                onChange={(e) => setProductForm((p) => ({ ...p, brand_id: e.target.value }))}
                className="h-10 w-full border border-border bg-canvas px-2.5 text-sm text-ink focus:border-ink focus:outline-none"
              >
                <option value="">Chọn thương hiệu</option>
                {brands.map((b) => (
                  <option key={b.brand_id} value={b.brand_id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="prod-gender" className="mb-1 block text-xs font-medium text-ink">
                Giới tính
              </label>
              <select
                id="prod-gender"
                value={productForm.gender}
                onChange={(e) => setProductForm((p) => ({ ...p, gender: e.target.value }))}
                className="h-10 w-full border border-border bg-canvas px-2.5 text-sm text-ink focus:border-ink focus:outline-none"
              >
                <option value="MEN">Nam</option>
                <option value="WOMEN">Nữ</option>
                <option value="UNISEX">Unisex</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="prod-desc" className="mb-1 block text-xs font-medium text-ink">
              Mô tả thiết kế
            </label>
            <textarea
              id="prod-desc"
              rows={3}
              value={productForm.description}
              onChange={(e) => setProductForm((p) => ({ ...p, description: e.target.value }))}
              className="w-full border border-border bg-canvas px-3 py-2 text-sm text-ink focus:border-ink focus:outline-none"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-ink">
            <input
              type="checkbox"
              checked={productForm.is_active}
              onChange={(e) => setProductForm((p) => ({ ...p, is_active: e.target.checked }))}
              className="h-4 w-4 accent-ink"
            />
            Đang mở bán trên Storefront (is_active)
          </label>

          <div className="flex justify-end gap-2 border-t border-border-subtle pt-4">
            <button
              type="button"
              onClick={() => setProductModalOpen(false)}
              className="border border-border px-4 py-2 text-xs font-medium tracking-[0.12em] text-ink uppercase"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={savingProduct}
              className="bg-ink px-5 py-2 text-xs font-medium tracking-[0.12em] text-canvas uppercase disabled:opacity-50"
            >
              {savingProduct ? 'Đang lưu...' : 'Lưu sản phẩm'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Product Detail Modal: Variants/SKU & R2 Images */}
      <Modal
        open={Boolean(detailProductId)}
        onClose={() => {
          setDetailProductId(null);
          setDetailData(null);
        }}
        title={detailData?.product?.name || 'Quản lý SKU & Kho ảnh R2'}
        subtitle={detailData?.product?.slug ? `Slug: ${detailData.product.slug}` : ''}
        maxWidth="max-w-4xl"
      >
        {detailLoading ? (
          <LoadingSpinner label="Đang tải SKU và kho ảnh..." className="py-10" />
        ) : detailData ? (
          <div className="space-y-5">
            <div className="flex gap-2 border-b border-border pb-3">
              <button
                type="button"
                onClick={() => setDetailSection('variants')}
                className={`border px-4 py-2 text-xs font-medium tracking-[0.1em] uppercase ${
                  detailSection === 'variants'
                    ? 'border-ink bg-ink text-canvas'
                    : 'border-border bg-canvas text-muted-strong'
                }`}
              >
                Biến thể SKU ({(detailData.variants || []).length})
              </button>
              <button
                type="button"
                onClick={() => setDetailSection('images')}
                className={`border px-4 py-2 text-xs font-medium tracking-[0.1em] uppercase ${
                  detailSection === 'images'
                    ? 'border-ink bg-ink text-canvas'
                    : 'border-border bg-canvas text-muted-strong'
                }`}
              >
                Kho ảnh R2 ({(detailData.images || []).length})
              </button>
            </div>

            {detailSection === 'variants' ? (
              <div className="space-y-5">
                {/* Create Variant Form */}
                <form
                  onSubmit={handleCreateVariant}
                  className="space-y-3 border border-border bg-alabaster p-4"
                >
                  <p className="text-xs font-semibold tracking-[0.12em] text-ink uppercase">
                    Thêm biến thể SKU mới (tồn kho tự động khởi tạo = 0)
                  </p>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                    <div>
                      <label htmlFor="var-color" className="mb-1 block text-[11px] text-muted">
                        Màu sắc
                      </label>
                      <select
                        id="var-color"
                        required
                        value={variantForm.color_id}
                        onChange={(e) => setVariantForm((p) => ({ ...p, color_id: e.target.value }))}
                        className="h-9 w-full border border-border bg-canvas px-2 text-xs text-ink"
                      >
                        {colors.map((c) => (
                          <option key={c.color_id} value={c.color_id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="var-size" className="mb-1 block text-[11px] text-muted">
                        Kích cỡ
                      </label>
                      <select
                        id="var-size"
                        required
                        value={variantForm.size_id}
                        onChange={(e) => setVariantForm((p) => ({ ...p, size_id: e.target.value }))}
                        className="h-9 w-full border border-border bg-canvas px-2 text-xs text-ink"
                      >
                        {sizes.map((s) => (
                          <option key={s.size_id} value={s.size_id}>
                            {s.size_code}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="var-sku" className="mb-1 block text-[11px] text-muted">
                        Mã SKU
                      </label>
                      <input
                        id="var-sku"
                        type="text"
                        required
                        value={variantForm.sku}
                        onChange={(e) =>
                          setVariantForm((p) => ({ ...p, sku: e.target.value.toUpperCase() }))
                        }
                        placeholder="LUCID-TS-BLK-M"
                        className="h-9 w-full border border-border bg-canvas px-2.5 font-mono text-xs text-ink uppercase"
                      />
                    </div>
                    <div>
                      <label htmlFor="var-price" className="mb-1 block text-[11px] text-muted">
                        Giá bán (VND)
                      </label>
                      <input
                        id="var-price"
                        type="number"
                        min={1000}
                        step={1000}
                        required
                        value={variantForm.selling_price}
                        onChange={(e) =>
                          setVariantForm((p) => ({ ...p, selling_price: e.target.value }))
                        }
                        placeholder="450000"
                        className="tabular-nums h-9 w-full border border-border bg-canvas px-2.5 text-xs text-ink"
                      />
                    </div>
                    <div className="flex items-end">
                      <button
                        type="submit"
                        disabled={savingVariant}
                        className="h-9 w-full bg-ink text-xs font-medium tracking-[0.12em] text-canvas uppercase disabled:opacity-50"
                      >
                        {savingVariant ? 'Đang tạo...' : 'Tạo SKU'}
                      </button>
                    </div>
                  </div>
                </form>

                {/* Variants Table */}
                <div className="overflow-x-auto border border-border">
                  <table className="w-full min-w-[600px] text-left text-xs">
                    <thead className="border-b border-border bg-alabaster text-[11px] tracking-[0.08em] text-muted uppercase">
                      <tr>
                        <th className="px-3 py-2.5 font-medium">SKU (cố định)</th>
                        <th className="px-3 py-2.5 font-medium">Màu / Size (cố định)</th>
                        <th className="px-3 py-2.5 text-right font-medium">Giá bán (VND)</th>
                        <th className="px-3 py-2.5 text-right font-medium">Tồn kho</th>
                        <th className="px-3 py-2.5 font-medium">Trạng thái</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-subtle">
                      {(detailData.variants || []).map((v) => {
                        const isEditing = String(editingVariantId) === String(v.variant_id);
                        return (
                          <tr key={v.variant_id}>
                            <td className="px-3 py-2.5 font-mono text-[11px] font-medium text-ink">
                              {v.sku}
                            </td>
                            <td className="px-3 py-2.5">
                              <span className="inline-flex items-center gap-1.5">
                                {v.hex_code && (
                                  <span
                                    className="h-3.5 w-3.5 rounded-full border border-ink/20"
                                    style={{ backgroundColor: v.hex_code }}
                                    aria-hidden="true"
                                  />
                                )}
                                {v.color_name} · {v.size_code}
                              </span>
                            </td>
                            <td className="tabular-nums px-3 py-2.5 text-right">
                              {isEditing ? (
                                <div className="inline-flex items-center gap-1">
                                  <input
                                    type="number"
                                    min={1000}
                                    step={1000}
                                    value={editVariantPrice}
                                    onChange={(e) => setEditVariantPrice(e.target.value)}
                                    className="h-7 w-24 border border-ink px-2 text-right text-xs"
                                  />
                                  <button
                                    type="button"
                                    disabled={savingVariant}
                                    onClick={() =>
                                      handleUpdateVariant(v.variant_id, {
                                        selling_price: Number(editVariantPrice),
                                      })
                                    }
                                    aria-label="Lưu giá bán"
                                    className="p-1 text-success"
                                  >
                                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingVariantId(null)}
                                    aria-label="Hủy sửa giá"
                                    className="p-1 text-muted"
                                  >
                                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingVariantId(v.variant_id);
                                    setEditVariantPrice(String(v.selling_price));
                                  }}
                                  className="inline-flex items-center gap-1 font-medium text-ink hover:text-bronze-text"
                                >
                                  {formatVnd(v.selling_price)}
                                  <Pencil className="h-3 w-3 text-muted" aria-hidden="true" />
                                </button>
                              )}
                            </td>
                            <td className="tabular-nums px-3 py-2.5 text-right font-medium text-ink">
                              {toNumber(v.stock_quantity, 0)}
                            </td>
                            <td className="px-3 py-2.5">
                              <button
                                type="button"
                                disabled={savingVariant}
                                onClick={() =>
                                  handleUpdateVariant(v.variant_id, { is_active: !v.is_active })
                                }
                              >
                                <StatusBadge type="active" status={v.is_active} />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                      {(detailData.variants || []).length === 0 && (
                        <tr>
                          <td colSpan={5} className="px-4 py-8 text-center text-muted">
                            Sản phẩm chưa có SKU nào. Hãy tạo SKU ở khung phía trên.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                <p className="text-[11px] text-muted">
                  Lưu ý nghiệp vụ: SKU, màu sắc và kích cỡ không thể sửa sau khi tạo. Tồn kho chỉ
                  tăng qua chức năng Chốt phiếu nhập kho (POSTED) và giảm khi khách đặt đơn COD.
                </p>
              </div>
            ) : (
              <div className="space-y-5">
                {/* R2 Upload Form */}
                <form
                  onSubmit={handleUploadImage}
                  className="space-y-4 border border-border bg-alabaster p-4"
                >
                  <p className="text-xs font-semibold tracking-[0.12em] text-ink uppercase">
                    Tải ảnh sản phẩm lên Cloudflare R2 (JPG / PNG / WebP · tối đa 4 MB)
                  </p>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
                    <div className="sm:col-span-5">
                      <label htmlFor="r2-file" className="mb-1 block text-[11px] text-muted">
                        Chọn tệp ảnh
                      </label>
                      <input
                        id="r2-file"
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={handleSelectImageFile}
                        className="block w-full border border-border bg-canvas p-1.5 text-xs text-ink file:mr-3 file:border-0 file:bg-ink file:px-3 file:py-1 file:text-[11px] file:text-canvas"
                      />
                    </div>
                    <div className="sm:col-span-4">
                      <label htmlFor="r2-alt" className="mb-1 block text-[11px] text-muted">
                        Mô tả ảnh (alt_text)
                      </label>
                      <input
                        id="r2-alt"
                        type="text"
                        value={imageAlt}
                        onChange={(e) => setImageAlt(e.target.value)}
                        placeholder="Góc chụp chính diện..."
                        className="h-9 w-full border border-border bg-canvas px-2.5 text-xs text-ink"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label htmlFor="r2-sort" className="mb-1 block text-[11px] text-muted">
                        Thứ tự hiển thị
                      </label>
                      <input
                        id="r2-sort"
                        type="number"
                        min={0}
                        value={imageSort}
                        onChange={(e) => setImageSort(e.target.value)}
                        className="tabular-nums h-9 w-full border border-border bg-canvas px-2.5 text-xs text-ink"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-4">
                    {imagePreview ? (
                      <div className="flex items-center gap-3">
                        <img
                          src={imagePreview}
                          alt="Xem trước ảnh tải lên"
                          className="h-16 w-12 border border-border object-cover"
                        />
                        <div className="text-xs">
                          <p className="font-medium text-ink">{imageFile?.name}</p>
                          <p className="tabular-nums text-muted">
                            {((imageFile?.size || 0) / 1024).toFixed(0)} KB
                          </p>
                        </div>
                      </div>
                    ) : (
                      <span className="text-xs text-muted">Chưa chọn tệp ảnh mới.</span>
                    )}

                    <button
                      type="submit"
                      disabled={uploadingImage || !imageFile}
                      className="inline-flex items-center gap-2 bg-ink px-5 py-2 text-xs font-medium tracking-[0.12em] text-canvas uppercase disabled:opacity-40"
                    >
                      <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                      {uploadingImage ? 'Đang tải lên R2...' : 'Tải ảnh lên'}
                    </button>
                  </div>
                </form>

                {/* Existing Images Grid */}
                {(detailData.images || []).length === 0 ? (
                  <p className="border border-border-subtle bg-alabaster py-8 text-center text-xs text-muted">
                    Sản phẩm chưa có ảnh nào trên R2. Storefront hiện hiển thị khung minh họa mặc
                    định.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    {(detailData.images || []).map((img) => {
                      const edit = imgMetaEdits[img.image_id] || {
                        alt_text: img.alt_text || '',
                        sort_order: String(img.sort_order ?? 0),
                      };
                      return (
                        <div
                          key={img.image_id}
                          className="flex gap-3 border border-border bg-canvas p-3"
                        >
                          <div className="h-28 w-21 shrink-0 overflow-hidden border border-border-subtle bg-cream">
                            {img.image_url ? (
                              <img
                                src={img.image_url}
                                alt={img.alt_text || 'Ảnh sản phẩm'}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <ProductPlaceholder compact />
                            )}
                          </div>
                          <div className="min-w-0 flex-1 space-y-2 text-xs">
                            <p className="truncate font-mono text-[10px] text-muted" title={img.object_key}>
                              {img.object_key}
                            </p>
                            <input
                              type="text"
                              value={edit.alt_text}
                              onChange={(e) =>
                                setImgMetaEdits((prev) => ({
                                  ...prev,
                                  [img.image_id]: { ...edit, alt_text: e.target.value },
                                }))
                              }
                              placeholder="Mô tả alt_text"
                              aria-label="Mô tả ảnh"
                              className="h-8 w-full border border-border px-2 text-xs text-ink"
                            />
                            <div className="flex items-center gap-2">
                              <label className="text-[11px] text-muted">Thứ tự:</label>
                              <input
                                type="number"
                                min={0}
                                value={edit.sort_order}
                                onChange={(e) =>
                                  setImgMetaEdits((prev) => ({
                                    ...prev,
                                    [img.image_id]: { ...edit, sort_order: e.target.value },
                                  }))
                                }
                                className="tabular-nums h-8 w-16 border border-border px-2 text-xs text-ink"
                              />
                              <button
                                type="button"
                                onClick={() => handleSaveImageMeta(img.image_id)}
                                className="border border-ink px-2.5 py-1 text-[11px] font-medium text-ink hover:bg-ink hover:text-canvas"
                              >
                                Lưu
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeletingImage(img)}
                                aria-label="Xóa ảnh"
                                className="ml-auto p-1 text-danger hover:bg-[#fdf2f2]"
                              >
                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={Boolean(deletingImage)}
        danger
        title="Xóa ảnh sản phẩm"
        message="Ảnh sẽ bị xóa khỏi sản phẩm và đối tượng tương ứng trên Cloudflare R2. Bạn có chắc chắn?"
        confirmLabel="Xóa ảnh"
        onConfirm={handleDeleteImage}
        onCancel={() => setDeletingImage(null)}
      />
    </div>
  );
}
