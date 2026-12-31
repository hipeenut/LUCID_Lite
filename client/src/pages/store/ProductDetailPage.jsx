import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  ChevronRight,
  Minus,
  Plus,
  ShoppingBag,
  Star,
  Truck,
  Check,
  Info,
} from 'lucide-react';
import { catalogApi } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useCart } from '../../context/CartContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import ProductPlaceholder from '../../components/ProductPlaceholder.jsx';
import { LoadingSpinner } from '../../components/LoadingState.jsx';
import ErrorState from '../../components/ErrorState.jsx';
import {
  formatDate,
  formatPriceRange,
  formatVnd,
  GENDER_LABELS,
  toNumber,
} from '../../utils/format.js';

export default function ProductDetailPage() {
  const { slugOrId } = useParams();
  const { user } = useAuth();
  const { cart, upsertItem } = useCart();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const [reloadTick, setReloadTick] = useState(0);
  const requestKey = `${slugOrId}|${reloadTick}`;
  const [state, setState] = useState({ key: '', data: null, error: '' });

  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [failedImages, setFailedImages] = useState({});
  const [selectedColorId, setSelectedColorId] = useState('');
  const [selectedSizeId, setSelectedSizeId] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    (async () => {
      try {
        const res = await catalogApi.productDetail(slugOrId, controller.signal);
        if (cancelled) return;
        setState({ key: requestKey, data: res, error: '' });
        setActiveImageIdx(0);
        setFailedImages({});

        const list = Array.isArray(res?.variants) ? res.variants : [];
        const firstInStock =
          list.find((v) => toNumber(v.stock_quantity, 0) > 0) || list[0];
        if (firstInStock) {
          setSelectedColorId(String(firstInStock.color_id));
          setSelectedSizeId(String(firstInStock.size_id));
        } else {
          setSelectedColorId('');
          setSelectedSizeId('');
        }
        setQuantity(1);
      } catch (err) {
        if (cancelled || err?.name === 'AbortError') return;
        setState({
          key: requestKey,
          data: null,
          error: err.message || 'Không thể tải thông tin sản phẩm.',
        });
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [slugOrId, requestKey]);

  const loading = state.key !== requestKey;
  const data = state.data;
  const error = state.error;
  const loadProduct = () => setReloadTick((n) => n + 1);

  const product = data?.product || null;
  const variants = useMemo(
    () => (Array.isArray(data?.variants) ? data.variants : []),
    [data],
  );
  const images = useMemo(
    () => (Array.isArray(data?.images) ? data.images : []),
    [data],
  );
  const reviews = useMemo(
    () => (Array.isArray(data?.reviews) ? data.reviews : []),
    [data],
  );

  // Unique colors & sizes from variants
  const colors = useMemo(() => {
    const map = new Map();
    variants.forEach((v) => {
      const key = String(v.color_id);
      if (!map.has(key)) {
        map.set(key, {
          color_id: key,
          name: v.color_name || `Màu #${key}`,
          hex_code: v.hex_code || '#111111',
        });
      }
    });
    return Array.from(map.values());
  }, [variants]);

  const sizesForColor = useMemo(() => {
    const allSizesMap = new Map();
    variants.forEach((v) => {
      const key = String(v.size_id);
      if (!allSizesMap.has(key)) {
        allSizesMap.set(key, {
          size_id: key,
          size_code: v.size_code || `#${key}`,
        });
      }
    });
    return Array.from(allSizesMap.values()).map((size) => {
      const match = variants.find(
        (v) => String(v.color_id) === String(selectedColorId) && String(v.size_id) === size.size_id,
      );
      return {
        ...size,
        variant: match || null,
        stock: match ? toNumber(match.stock_quantity, 0) : 0,
      };
    });
  }, [variants, selectedColorId]);

  const selectedVariant = useMemo(() => {
    return (
      variants.find(
        (v) =>
          String(v.color_id) === String(selectedColorId) &&
          String(v.size_id) === String(selectedSizeId),
      ) || null
    );
  }, [variants, selectedColorId, selectedSizeId]);

  const maxStock = selectedVariant ? toNumber(selectedVariant.stock_quantity, 0) : 0;

  const existingInCart = useMemo(() => {
    if (!selectedVariant) return 0;
    const found = cart.items.find(
      (item) => String(item.variant_id) === String(selectedVariant.variant_id),
    );
    return found ? toNumber(found.quantity, 0) : 0;
  }, [cart.items, selectedVariant]);

  const minMaxPrice = useMemo(() => {
    if (variants.length === 0) return { min: null, max: null };
    const prices = variants.map((v) => toNumber(v.selling_price, 0)).filter((p) => p > 0);
    if (prices.length === 0) return { min: null, max: null };
    return { min: Math.min(...prices), max: Math.max(...prices) };
  }, [variants]);

  const avgRating = useMemo(() => {
    if (reviews.length === 0) return null;
    const sum = reviews.reduce((acc, r) => acc + toNumber(r.rating, 0), 0);
    return (sum / reviews.length).toFixed(1);
  }, [reviews]);

  const handleSelectColor = (colorId) => {
    setSelectedColorId(colorId);
    const matching = variants.filter((v) => String(v.color_id) === String(colorId));
    const currentSizeExists = matching.some((v) => String(v.size_id) === String(selectedSizeId));
    if (!currentSizeExists && matching.length > 0) {
      const preferred = matching.find((v) => toNumber(v.stock_quantity, 0) > 0) || matching[0];
      setSelectedSizeId(String(preferred.size_id));
    }
    setQuantity(1);
  };

  const handleSelectSize = (sizeId) => {
    setSelectedSizeId(sizeId);
    setQuantity(1);
  };

  const handleAddToCart = async () => {
    if (!user) {
      toast.info('Vui lòng đăng nhập tài khoản khách hàng để thêm vào giỏ.');
      navigate('/login', { state: { from: location } });
      return;
    }
    if (user.role !== 'CUSTOMER') {
      toast.info('Tính năng giỏ hàng chỉ áp dụng cho tài khoản Khách hàng.');
      return;
    }
    if (!selectedVariant || maxStock <= 0) {
      toast.error('Phiên bản sản phẩm hiện đang hết hàng.');
      return;
    }

    const desiredQty = existingInCart + quantity;
    if (desiredQty > maxStock) {
      toast.error(
        `Giỏ hàng đã có ${existingInCart} sản phẩm SKU này. Chỉ có thể thêm tối đa ${Math.max(0, maxStock - existingInCart)} sản phẩm nữa.`,
      );
      return;
    }

    setAdding(true);
    try {
      await upsertItem(selectedVariant.variant_id, desiredQty);
      toast.success(`Đã thêm ${quantity} × ${product.name || product.product_name} vào giỏ hàng.`);
      setQuantity(1);
    } catch (err) {
      toast.error(err.message || 'Không thể thêm vào giỏ hàng.');
    } finally {
      setAdding(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <LoadingSpinner label="Đang tải chi tiết sản phẩm..." />
      </div>
    );
  }

  if (error || !product) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6 lg:px-8">
        <ErrorState
          title="Không tìm thấy sản phẩm"
          message={error || 'Sản phẩm không tồn tại hoặc đã ngừng kinh doanh.'}
          onRetry={() => loadProduct()}
        />
      </div>
    );
  }

  const productName = product.name || product.product_name;
  const activeImage = images[activeImageIdx] || null;
  const activeImageUrl = activeImage?.image_url || null;
  const isImageBroken = activeImage ? Boolean(failedImages[activeImage.image_id]) : true;

  return (
    <div className="lux-enter mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Breadcrumb */}
      <nav aria-label="Đường dẫn" className="mb-8 flex flex-wrap items-center gap-1.5 text-xs text-muted">
        <Link to="/" className="hover:text-ink">
          Trang chủ
        </Link>
        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        <Link to="/products" className="hover:text-ink">
          Sản phẩm
        </Link>
        {product.category_id && product.category_name && (
          <>
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            <Link
              to={`/products?category_id=${encodeURIComponent(product.category_id)}`}
              className="hover:text-ink"
            >
              {product.category_name}
            </Link>
          </>
        )}
        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        <span className="font-medium text-ink">{productName}</span>
      </nav>

      {/* Main Split View */}
      <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:gap-14">
        {/* Left: Gallery */}
        <div className="lg:col-span-6">
          <div className="aspect-[3/4] overflow-hidden border border-border bg-cream">
            {activeImageUrl && !isImageBroken ? (
              <img
                src={activeImageUrl}
                alt={activeImage?.alt_text || productName}
                onError={() =>
                  setFailedImages((prev) => ({ ...prev, [activeImage.image_id]: true }))
                }
                className="h-full w-full object-cover object-center"
              />
            ) : (
              <ProductPlaceholder label={`Chưa có hình ảnh cho ${productName}`} />
            )}
          </div>

          {images.length > 1 && (
            <div className="mt-3 grid grid-cols-5 gap-2.5">
              {images.map((img, idx) => {
                const broken = Boolean(failedImages[img.image_id]);
                const active = idx === activeImageIdx;
                return (
                  <button
                    key={img.image_id || idx}
                    type="button"
                    onClick={() => setActiveImageIdx(idx)}
                    aria-label={`Xem ảnh ${idx + 1} của ${productName}`}
                    className={`aspect-[3/4] overflow-hidden border transition-colors ${
                      active ? 'border-ink ring-1 ring-ink' : 'border-border hover:border-ink/50'
                    }`}
                  >
                    {img.image_url && !broken ? (
                      <img
                        src={img.image_url}
                        alt={img.alt_text || `${productName} ${idx + 1}`}
                        onError={() =>
                          setFailedImages((prev) => ({ ...prev, [img.image_id]: true }))
                        }
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <ProductPlaceholder compact />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Configuration & Purchase */}
        <div className="flex flex-col lg:col-span-6">
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium tracking-[0.16em] text-muted uppercase">
            {product.brand_name && <span>{product.brand_name}</span>}
            {product.brand_name && product.category_name && <span aria-hidden="true">·</span>}
            {product.category_name && <span>{product.category_name}</span>}
            {product.gender && (
              <span className="border border-border bg-alabaster px-2 py-0.5 text-[10px] text-ink">
                {GENDER_LABELS[product.gender] || product.gender}
              </span>
            )}
          </div>

          <h1 className="mt-3 font-serif text-3xl leading-tight font-medium text-ink sm:text-4xl">
            {productName}
          </h1>

          {/* Rating & Price */}
          <div className="mt-4 flex flex-wrap items-baseline justify-between gap-4 border-b border-border pb-5">
            <p className="tabular-nums text-2xl font-medium text-ink">
              {selectedVariant
                ? formatVnd(selectedVariant.selling_price)
                : formatPriceRange(minMaxPrice.min, minMaxPrice.max)}
            </p>
            {avgRating && (
              <a
                href="#product-reviews"
                className="inline-flex items-center gap-1.5 text-xs text-muted-strong hover:text-ink"
              >
                <Star className="h-4 w-4 fill-bronze-text text-bronze-text" aria-hidden="true" />
                <span className="tabular-nums font-medium text-ink">{avgRating}</span>
                <span>({reviews.length} đánh giá)</span>
              </a>
            )}
          </div>

          {/* Color Selector */}
          {colors.length > 0 && (
            <div className="mt-6">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium tracking-[0.14em] text-muted uppercase">Màu sắc</span>
                <span className="font-medium text-ink">
                  {colors.find((c) => c.color_id === selectedColorId)?.name || '—'}
                </span>
              </div>
              <div className="mt-3 flex flex-wrap gap-2.5" role="radiogroup" aria-label="Chọn màu sắc">
                {colors.map((color) => {
                  const selected = color.color_id === selectedColorId;
                  return (
                    <button
                      key={color.color_id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => handleSelectColor(color.color_id)}
                      className={`inline-flex items-center gap-2 border px-3 py-2 text-xs transition-colors ${
                        selected
                          ? 'border-ink bg-cream font-medium text-ink'
                          : 'border-border bg-canvas text-muted-strong hover:border-ink/50'
                      }`}
                    >
                      <span
                        className="h-4 w-4 shrink-0 rounded-full border border-ink/20"
                        style={{ backgroundColor: color.hex_code }}
                        aria-hidden="true"
                      />
                      <span>{color.name}</span>
                      {selected && <Check className="h-3.5 w-3.5 text-ink" aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Size Selector */}
          {sizesForColor.length > 0 && (
            <div className="mt-6">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium tracking-[0.14em] text-muted uppercase">Kích cỡ</span>
                {selectedVariant && (
                  <span className="tabular-nums text-muted">SKU: {selectedVariant.sku}</span>
                )}
              </div>
              <div className="mt-3 flex flex-wrap gap-2" role="radiogroup" aria-label="Chọn kích cỡ">
                {sizesForColor.map((s) => {
                  const exists = Boolean(s.variant);
                  const outOfStock = !exists || s.stock <= 0;
                  const selected = s.size_id === selectedSizeId && exists;
                  return (
                    <button
                      key={s.size_id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      disabled={!exists}
                      onClick={() => handleSelectSize(s.size_id)}
                      className={`min-w-[3.25rem] border px-3.5 py-2 text-xs font-medium tracking-[0.08em] uppercase transition-colors ${
                        selected
                          ? 'border-ink bg-ink text-canvas'
                          : !exists
                            ? 'border-border-subtle bg-alabaster text-muted/40 line-through'
                            : outOfStock
                              ? 'border-border bg-alabaster text-muted line-through hover:border-ink/40'
                              : 'border-border bg-canvas text-ink hover:border-ink'
                      }`}
                    >
                      {s.size_code}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Live Stock Status */}
          <div className="mt-5 flex items-center justify-between border border-border-subtle bg-alabaster px-4 py-3 text-xs">
            <span className="text-muted-strong">Tình trạng tồn kho SKU</span>
            {selectedVariant ? (
              maxStock > 0 ? (
                <span className="tabular-nums font-medium text-success">
                  Còn {maxStock} sản phẩm
                  {existingInCart > 0 ? ` (trong giỏ: ${existingInCart})` : ''}
                </span>
              ) : (
                <span className="font-medium text-danger">Tạm hết hàng</span>
              )
            ) : (
              <span className="text-muted">Vui lòng chọn màu &amp; kích cỡ</span>
            )}
          </div>

          {/* Quantity & Add to Cart */}
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <div className="inline-flex h-12 items-center border border-border bg-canvas">
              <button
                type="button"
                aria-label="Giảm số lượng"
                disabled={quantity <= 1 || maxStock <= 0}
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                className="flex h-full w-11 items-center justify-center text-ink transition-colors hover:bg-alabaster disabled:opacity-40"
              >
                <Minus className="h-4 w-4" aria-hidden="true" />
              </button>
              <span className="tabular-nums w-12 text-center text-sm font-medium text-ink">
                {quantity}
              </span>
              <button
                type="button"
                aria-label="Tăng số lượng"
                disabled={maxStock <= 0 || quantity >= Math.max(1, maxStock - existingInCart)}
                onClick={() =>
                  setQuantity((q) => Math.min(Math.max(1, maxStock - existingInCart), q + 1))
                }
                className="flex h-full w-11 items-center justify-center text-ink transition-colors hover:bg-alabaster disabled:opacity-40"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <button
              type="button"
              disabled={
                adding ||
                !selectedVariant ||
                maxStock <= 0 ||
                (user && user.role !== 'CUSTOMER')
              }
              onClick={handleAddToCart}
              className="flex h-12 flex-1 items-center justify-center gap-2.5 bg-ink px-6 text-xs font-medium tracking-[0.16em] text-canvas uppercase transition-colors hover:bg-ink/85 disabled:bg-ink/40"
            >
              <ShoppingBag className="h-4 w-4" aria-hidden="true" />
              {adding
                ? 'Đang thêm...'
                : maxStock <= 0
                  ? 'Tạm hết hàng'
                  : !user
                    ? 'Đăng nhập để mua hàng'
                    : 'Thêm vào giỏ hàng'}
            </button>
          </div>

          {user && user.role !== 'CUSTOMER' && (
            <div className="mt-3 flex items-start gap-2.5 border border-bronze/45 bg-cream px-4 py-3 text-xs text-muted-strong">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-bronze-text" aria-hidden="true" />
              <p>
                Bạn đang đăng nhập bằng tài khoản <strong className="text-ink">{user.role}</strong>.
                Giỏ hàng và đặt hàng COD chỉ áp dụng cho tài khoản Khách hàng (CUSTOMER).
              </p>
            </div>
          )}

          {/* COD Policy */}
          <div className="mt-6 flex items-start gap-3 border-t border-border pt-6 text-xs text-muted-strong">
            <Truck className="mt-0.5 h-4 w-4 shrink-0 text-bronze-text" aria-hidden="true" />
            <div>
              <p className="font-medium text-ink">Giao hàng thu hộ COD toàn quốc · 30.000 ₫</p>
              <p className="mt-1 leading-relaxed">
                Giỏ hàng không giữ tồn kho trước khi đặt đơn. Hệ thống tự động giữ và trừ tồn chính
                xác ngay khi đơn hàng COD được xác nhận tạo thành công.
              </p>
            </div>
          </div>

          {/* Description */}
          {product.description && (
            <div className="mt-6 border-t border-border pt-6">
              <h2 className="font-sans text-[11px] font-semibold tracking-[0.18em] text-ink uppercase">
                Mô tả thiết kế
              </h2>
              <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-muted-strong">
                {product.description}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Customer Reviews Section */}
      <section id="product-reviews" className="mt-20 border-t border-border pt-12">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
          <div>
            <p className="text-[11px] font-medium tracking-[0.2em] text-bronze-text uppercase">
              Trải nghiệm thực tế
            </p>
            <h2 className="mt-1.5 font-serif text-3xl font-medium text-ink">
              Đánh giá từ khách hàng đã mua ({reviews.length})
            </h2>
          </div>
          {avgRating && (
            <div className="flex items-center gap-2">
              <span className="tabular-nums font-serif text-3xl font-semibold text-ink">
                {avgRating}
              </span>
              <span className="text-xs text-muted">/ 5.0 sao</span>
            </div>
          )}
        </div>

        {reviews.length === 0 ? (
          <div className="mt-8 border border-border-subtle bg-alabaster px-6 py-10 text-center">
            <p className="text-sm text-muted-strong">
              Chưa có đánh giá nào cho thiết kế này. Khách hàng có thể gửi đánh giá sau khi đơn hàng
              hoàn tất giao &amp; thu COD.
            </p>
          </div>
        ) : (
          <div className="mt-8 divide-y divide-border border-t border-b border-border">
            {reviews.map((rev) => {
              const reviewerName =
                rev.reviewer_name || rev.full_name || rev.user_name || 'Khách hàng LUCID';
              const stars = Math.min(5, Math.max(1, toNumber(rev.rating, 5)));
              return (
                <article key={rev.order_item_id || `${reviewerName}-${rev.created_at}`} className="py-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-medium text-ink">{reviewerName}</p>
                      {(rev.color_name || rev.size_code) && (
                        <p className="mt-0.5 text-xs text-muted">
                          Phiên bản: {[rev.color_name, rev.size_code].filter(Boolean).join(' · ')}
                        </p>
                      )}
                    </div>
                    <time className="tabular-nums text-xs text-muted">
                      {formatDate(rev.created_at)}
                    </time>
                  </div>
                  <div
                    className="mt-2.5 flex items-center gap-0.5"
                    aria-label={`${stars} trên 5 sao`}
                  >
                    {Array.from({ length: 5 }).map((_, i) => (
                      <Star
                        key={i}
                        className={`h-3.5 w-3.5 ${
                          i < stars
                            ? 'fill-bronze-text text-bronze-text'
                            : 'text-border'
                        }`}
                        aria-hidden="true"
                      />
                    ))}
                  </div>
                  {rev.content && (
                    <p className="mt-3 text-sm leading-relaxed text-muted-strong">{rev.content}</p>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
