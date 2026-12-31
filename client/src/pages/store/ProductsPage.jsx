import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search, SlidersHorizontal, X, ChevronLeft, ChevronRight } from 'lucide-react';
import { catalogApi } from '../../api/client.js';
import ProductCard from '../../components/ProductCard.jsx';
import { ProductGridSkeleton } from '../../components/LoadingState.jsx';
import ErrorState from '../../components/ErrorState.jsx';
import EmptyState from '../../components/EmptyState.jsx';
import { GENDER_LABELS } from '../../utils/format.js';

const PAGE_LIMIT = 12;

const SORT_OPTIONS = [
  { value: 'newest', label: 'Mới nhất' },
  { value: 'price_asc', label: 'Giá: Thấp đến cao' },
  { value: 'price_desc', label: 'Giá: Cao đến thấp' },
];

const GENDER_TABS = [
  { value: '', label: 'Tất cả' },
  { value: 'MEN', label: 'Nam' },
  { value: 'WOMEN', label: 'Nữ' },
  { value: 'UNISEX', label: 'Unisex' },
];

export default function ProductsPage() {
  const [searchParams, setSearchParams] = useSearchParams();

  const q = searchParams.get('q') || '';
  const categoryId = searchParams.get('category_id') || '';
  const brandId = searchParams.get('brand_id') || '';
  const gender = searchParams.get('gender') || '';
  const sort = searchParams.get('sort') || 'newest';
  const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);

  const [searchDraft, setSearchDraft] = useState(null);
  const searchInput = searchDraft ?? q;

  const [filters, setFilters] = useState({ categories: [], brands: [] });
  const [reloadTick, setReloadTick] = useState(0);
  const requestKey = `${q}|${categoryId}|${brandId}|${gender}|${sort}|${page}|${reloadTick}`;
  const [result, setResult] = useState({
    key: '',
    items: [],
    total: 0,
    error: '',
  });

  useEffect(() => {
    const controller = new AbortController();
    catalogApi
      .filters(controller.signal)
      .then((res) => {
        setFilters({
          categories: Array.isArray(res?.categories) ? res.categories : [],
          brands: Array.isArray(res?.brands) ? res.brands : [],
        });
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    (async () => {
      try {
        const res = await catalogApi.products(
          {
            q: q || undefined,
            category_id: categoryId || undefined,
            brand_id: brandId || undefined,
            gender: gender || undefined,
            sort: sort || 'newest',
            page,
            limit: PAGE_LIMIT,
          },
          controller.signal,
        );
        if (!cancelled) {
          setResult({
            key: requestKey,
            items: Array.isArray(res?.items) ? res.items : [],
            total: Number(res?.total ?? 0),
            error: '',
          });
        }
      } catch (err) {
        if (cancelled || err?.name === 'AbortError') return;
        setResult({
          key: requestKey,
          items: [],
          total: 0,
          error: err.message || 'Không thể tải danh sách sản phẩm.',
        });
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [q, categoryId, brandId, gender, sort, page, requestKey]);

  const loading = result.key !== requestKey;
  const products = result.items;
  const total = result.total;
  const error = result.error;
  const loadProducts = () => setReloadTick((n) => n + 1);

  const updateParams = (patch, resetPage = true) => {
    const next = new URLSearchParams(searchParams);
    Object.entries(patch).forEach(([key, val]) => {
      if (val === undefined || val === null || val === '') {
        next.delete(key);
      } else {
        next.set(key, String(val));
      }
    });
    if (resetPage) {
      next.delete('page');
    }
    setSearchParams(next);
  };

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    const trimmed = searchInput.trim();
    setSearchDraft(null);
    updateParams({ q: trimmed });
  };

  const clearAllFilters = () => {
    setSearchDraft(null);
    setSearchParams({});
  };

  const hasActiveFilters = Boolean(q || categoryId || brandId || gender);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_LIMIT));

  const selectedCategoryName = filters.categories.find(
    (c) => String(c.category_id) === String(categoryId),
  )?.name;
  const selectedBrandName = filters.brands.find(
    (b) => String(b.brand_id) === String(brandId),
  )?.name;

  return (
    <div className="lux-enter mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      {/* Page Header */}
      <div className="border-b border-border pb-6">
        <p className="text-[11px] font-medium tracking-[0.2em] text-bronze-text uppercase">
          Danh mục sản phẩm
        </p>
        <div className="mt-2 flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
          <h1 className="font-serif text-4xl font-medium text-ink">
            {gender ? `Thời trang ${GENDER_LABELS[gender] || gender}` : 'Tất cả sản phẩm'}
          </h1>
          <p className="tabular-nums text-xs tracking-[0.12em] text-muted uppercase">
            {loading ? 'Đang cập nhật...' : `${total} sản phẩm`}
          </p>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="mt-6 space-y-4 border border-border bg-alabaster p-4 sm:p-5">
        {/* Gender Tabs + Search */}
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Lọc theo giới tính">
            {GENDER_TABS.map((tab) => {
              const active = gender === tab.value;
              return (
                <button
                  key={tab.value || 'ALL'}
                  type="button"
                  onClick={() => updateParams({ gender: tab.value })}
                  className={`border px-4 py-2 text-xs font-medium tracking-[0.12em] uppercase transition-colors ${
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

          <form onSubmit={handleSearchSubmit} className="flex w-full max-w-md items-stretch">
            <label htmlFor="catalog-search" className="sr-only">
              Tìm kiếm theo tên sản phẩm hoặc thương hiệu
            </label>
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <input
                id="catalog-search"
                type="search"
                value={searchInput}
                onChange={(e) => setSearchDraft(e.target.value)}
                placeholder="Tìm tên sản phẩm, thương hiệu..."
                className="h-10 w-full border border-border bg-canvas pr-8 pl-10 text-sm text-ink placeholder:text-muted/70 focus:border-ink focus:outline-none"
              />
              {searchInput && (
                <button
                  type="button"
                  aria-label="Xóa từ khóa tìm kiếm"
                  onClick={() => {
                    setSearchDraft(null);
                    if (q) updateParams({ q: '' });
                  }}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 p-0.5 text-muted hover:text-ink"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
            <button
              type="submit"
              className="bg-ink px-4 text-xs font-medium tracking-[0.14em] text-canvas uppercase transition-colors hover:bg-ink/85"
            >
              Tìm
            </button>
          </form>
        </div>

        {/* Selectors Row */}
        <div className="grid grid-cols-1 gap-3 border-t border-border-subtle pt-4 sm:grid-cols-3">
          <div>
            <label
              htmlFor="filter-category"
              className="mb-1 block text-[11px] font-medium tracking-[0.14em] text-muted uppercase"
            >
              Danh mục
            </label>
            <select
              id="filter-category"
              value={categoryId}
              onChange={(e) => updateParams({ category_id: e.target.value })}
              className="h-10 w-full border border-border bg-canvas px-3 text-sm text-ink focus:border-ink focus:outline-none"
            >
              <option value="">Tất cả danh mục</option>
              {filters.categories.map((cat) => (
                <option key={cat.category_id} value={cat.category_id}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="filter-brand"
              className="mb-1 block text-[11px] font-medium tracking-[0.14em] text-muted uppercase"
            >
              Thương hiệu
            </label>
            <select
              id="filter-brand"
              value={brandId}
              onChange={(e) => updateParams({ brand_id: e.target.value })}
              className="h-10 w-full border border-border bg-canvas px-3 text-sm text-ink focus:border-ink focus:outline-none"
            >
              <option value="">Tất cả thương hiệu</option>
              {filters.brands.map((brand) => (
                <option key={brand.brand_id} value={brand.brand_id}>
                  {brand.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="filter-sort"
              className="mb-1 block text-[11px] font-medium tracking-[0.14em] text-muted uppercase"
            >
              Sắp xếp
            </label>
            <select
              id="filter-sort"
              value={sort}
              onChange={(e) => updateParams({ sort: e.target.value })}
              className="h-10 w-full border border-border bg-canvas px-3 text-sm text-ink focus:border-ink focus:outline-none"
            >
              {SORT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Active Filter Pills */}
        {hasActiveFilters && (
          <div className="flex flex-wrap items-center gap-2 border-t border-border-subtle pt-3">
            <span className="inline-flex items-center gap-1 text-[11px] tracking-[0.12em] text-muted uppercase">
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              Đang lọc:
            </span>
            {q && (
              <button
                type="button"
                onClick={() => updateParams({ q: '' })}
                className="inline-flex items-center gap-1.5 border border-border bg-canvas px-2.5 py-1 text-xs text-ink hover:border-ink"
              >
                Từ khóa: “{q}” <X className="h-3 w-3" aria-hidden="true" />
              </button>
            )}
            {gender && (
              <button
                type="button"
                onClick={() => updateParams({ gender: '' })}
                className="inline-flex items-center gap-1.5 border border-border bg-canvas px-2.5 py-1 text-xs text-ink hover:border-ink"
              >
                Giới tính: {GENDER_LABELS[gender] || gender}{' '}
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            )}
            {selectedCategoryName && (
              <button
                type="button"
                onClick={() => updateParams({ category_id: '' })}
                className="inline-flex items-center gap-1.5 border border-border bg-canvas px-2.5 py-1 text-xs text-ink hover:border-ink"
              >
                Danh mục: {selectedCategoryName} <X className="h-3 w-3" aria-hidden="true" />
              </button>
            )}
            {selectedBrandName && (
              <button
                type="button"
                onClick={() => updateParams({ brand_id: '' })}
                className="inline-flex items-center gap-1.5 border border-border bg-canvas px-2.5 py-1 text-xs text-ink hover:border-ink"
              >
                Thương hiệu: {selectedBrandName} <X className="h-3 w-3" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              onClick={clearAllFilters}
              className="ml-auto text-xs font-medium text-bronze-text underline underline-offset-4 hover:text-ink"
            >
              Xóa tất cả bộ lọc
            </button>
          </div>
        )}
      </div>

      {/* Product Grid */}
      <div className="mt-8">
        {loading ? (
          <ProductGridSkeleton count={PAGE_LIMIT} />
        ) : error ? (
          <ErrorState message={error} onRetry={() => loadProducts()} />
        ) : products.length === 0 ? (
          <EmptyState
            title="Không tìm thấy sản phẩm phù hợp"
            description="Hãy thử điều chỉnh từ khóa hoặc xóa bớt bộ lọc để xem thêm các thiết kế khác."
            action={
              hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="bg-ink px-5 py-2.5 text-xs font-medium tracking-[0.14em] text-canvas uppercase hover:bg-ink/85"
                >
                  Xem tất cả sản phẩm
                </button>
              )
            }
          />
        ) : (
          <>
            <div className="grid grid-cols-2 gap-4 sm:gap-6 lg:grid-cols-4">
              {products.map((product) => (
                <ProductCard key={product.product_id} product={product} />
              ))}
            </div>

            {totalPages > 1 && (
              <nav
                aria-label="Phân trang sản phẩm"
                className="mt-12 flex items-center justify-center gap-2 border-t border-border pt-8"
              >
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => updateParams({ page: page - 1 }, false)}
                  className="inline-flex items-center gap-1 border border-border bg-canvas px-4 py-2 text-xs font-medium tracking-[0.12em] text-ink uppercase transition-colors hover:bg-alabaster disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  Trước
                </button>
                <span className="tabular-nums px-4 text-xs font-medium tracking-[0.14em] text-muted-strong uppercase">
                  Trang {page} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => updateParams({ page: page + 1 }, false)}
                  className="inline-flex items-center gap-1 border border-border bg-canvas px-4 py-2 text-xs font-medium tracking-[0.12em] text-ink uppercase transition-colors hover:bg-alabaster disabled:opacity-40"
                >
                  Sau
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </nav>
            )}
          </>
        )}
      </div>
    </div>
  );
}
