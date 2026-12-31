import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ShieldCheck, Truck, Sparkles } from 'lucide-react';
import { catalogApi } from '../../api/client.js';
import ProductCard from '../../components/ProductCard.jsx';
import { ProductGridSkeleton } from '../../components/LoadingState.jsx';
import ErrorState from '../../components/ErrorState.jsx';
import EmptyState from '../../components/EmptyState.jsx';

export default function HomePage() {
  const [reloadTick, setReloadTick] = useState(0);
  const [state, setState] = useState({
    loadedTick: -1,
    products: [],
    categories: [],
    error: '',
  });

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    (async () => {
      try {
        const [filtersRes, productsRes] = await Promise.all([
          catalogApi.filters(controller.signal),
          catalogApi.products({ limit: 8, sort: 'newest' }, controller.signal),
        ]);
        if (!cancelled) {
          setState({
            loadedTick: reloadTick,
            categories: Array.isArray(filtersRes?.categories) ? filtersRes.categories : [],
            products: Array.isArray(productsRes?.items) ? productsRes.items : [],
            error: '',
          });
        }
      } catch (err) {
        if (cancelled || err?.name === 'AbortError') return;
        setState((prev) => ({
          ...prev,
          loadedTick: reloadTick,
          error: err.message || 'Không thể tải dữ liệu trang chủ.',
        }));
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [reloadTick]);

  const loading = state.loadedTick !== reloadTick;
  const { products, categories, error } = state;
  const loadHome = () => setReloadTick((n) => n + 1);

  return (
    <div className="lux-enter">
      {/* Editorial Hero */}
      <section className="border-b border-border bg-ink text-canvas">
        <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-10 px-4 py-16 sm:px-6 sm:py-24 lg:grid-cols-12 lg:px-8 lg:py-28">
          <div className="lg:col-span-7">
            <p className="text-[11px] font-medium tracking-[0.26em] text-bronze uppercase">
              Bộ sưu tập tối giản đương đại · LUCID Lite
            </p>
            <h1 className="mt-5 font-serif text-4xl leading-[1.08] font-medium tracking-tight text-canvas sm:text-5xl lg:text-6xl">
              Vẻ đẹp tinh giản từ cấu trúc &amp; chất liệu thuần khiết.
            </h1>
            <p className="mt-6 max-w-xl text-sm leading-relaxed text-cream/80 sm:text-base">
              Khám phá những thiết kế may đo tinh gọn dành cho nhịp sống hiện đại. Tồn kho được cập
              nhật theo thời gian thực, thanh toán COD minh bạch với cước giao đồng giá 30.000 ₫
              toàn quốc.
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-3.5">
              <Link
                to="/products"
                className="inline-flex items-center gap-2.5 bg-canvas px-7 py-3.5 text-xs font-medium tracking-[0.16em] text-ink uppercase transition-colors hover:bg-cream"
              >
                Khám phá bộ sưu tập
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                to="/products?gender=UNISEX"
                className="inline-flex items-center gap-2 border border-cream/35 px-6 py-3.5 text-xs font-medium tracking-[0.16em] text-cream uppercase transition-colors hover:border-canvas hover:text-canvas"
              >
                Thiết kế Unisex
              </Link>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="border border-cream/15 bg-[#181818] p-7 sm:p-9">
              <p className="text-[11px] tracking-[0.22em] text-bronze uppercase">
                Tuyên ngôn LUCID
              </p>
              <p className="mt-4 font-serif text-2xl leading-snug text-cream sm:text-3xl">
                “Ít chi tiết hơn, để mỗi đường cắt và phom dáng đều mang trọn giá trị sử dụng lâu
                dài.”
              </p>
              <div className="mt-8 grid grid-cols-2 gap-4 border-t border-cream/15 pt-6 text-xs">
                <div>
                  <p className="tracking-[0.14em] text-bronze uppercase">Giao hàng COD</p>
                  <p className="tabular-nums mt-1 text-base font-medium text-canvas">30.000 ₫</p>
                </div>
                <div>
                  <p className="tracking-[0.14em] text-bronze uppercase">Kiểm soát kho</p>
                  <p className="mt-1 text-base font-medium text-canvas">Theo từng SKU</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Categories Section */}
      {categories.length > 0 && (
        <section className="mx-auto max-w-7xl px-4 pt-16 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-4 border-b border-border pb-5 sm:flex-row sm:items-end">
            <div>
              <p className="text-[11px] font-medium tracking-[0.2em] text-bronze-text uppercase">
                Danh mục tuyển chọn
              </p>
              <h2 className="mt-1.5 font-serif text-3xl font-medium text-ink">
                Mua sắm theo dòng sản phẩm
              </h2>
            </div>
            <Link
              to="/products"
              className="inline-flex items-center gap-1.5 text-xs font-medium tracking-[0.14em] text-ink uppercase transition-colors hover:text-bronze-text"
            >
              Xem toàn bộ
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          <div className="mt-7 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {categories.map((cat) => (
              <Link
                key={cat.category_id}
                to={`/products?category_id=${encodeURIComponent(cat.category_id)}`}
                className="group flex items-center justify-between border border-border bg-alabaster px-5 py-5 transition-colors hover:border-ink hover:bg-cream"
              >
                <span className="font-serif text-xl font-medium text-ink transition-colors group-hover:text-bronze-text">
                  {cat.name}
                </span>
                <ArrowRight
                  className="h-4 w-4 text-muted transition-transform group-hover:translate-x-1 group-hover:text-ink"
                  aria-hidden="true"
                />
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Featured Products */}
      <section className="mx-auto max-w-7xl px-4 pt-16 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-4 border-b border-border pb-5 sm:flex-row sm:items-end">
          <div>
            <p className="text-[11px] font-medium tracking-[0.2em] text-bronze-text uppercase">
              Mới ra mắt
            </p>
            <h2 className="mt-1.5 font-serif text-3xl font-medium text-ink">Thiết kế tiêu biểu</h2>
          </div>
          <Link
            to="/products?sort=newest"
            className="inline-flex items-center gap-1.5 text-xs font-medium tracking-[0.14em] text-ink uppercase transition-colors hover:text-bronze-text"
          >
            Xem tất cả sản phẩm
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        <div className="mt-8">
          {loading ? (
            <ProductGridSkeleton count={8} />
          ) : error ? (
            <ErrorState message={error} onRetry={() => loadHome()} />
          ) : products.length === 0 ? (
            <EmptyState
              title="Hiện chưa có sản phẩm mở bán"
              description="Bộ sưu tập đang được cập nhật. Vui lòng quay lại sau."
            />
          ) : (
            <div className="grid grid-cols-2 gap-4 sm:gap-6 lg:grid-cols-4">
              {products.map((product) => (
                <ProductCard key={product.product_id} product={product} />
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Craftsmanship & COD Strip */}
      <section className="mx-auto mt-20 max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 divide-y divide-border border border-border bg-alabaster md:grid-cols-3 md:divide-x md:divide-y-0">
          <div className="p-8">
            <Truck className="h-5 w-5 text-bronze-text" aria-hidden="true" />
            <h3 className="mt-4 font-serif text-xl font-medium text-ink">
              COD Toàn quốc 30.000 ₫
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-muted-strong">
              Đồng giá giao hàng tiêu chuẩn 30.000 ₫. Kiểm tra và thanh toán tiền mặt trực tiếp khi
              nhận hàng.
            </p>
          </div>
          <div className="p-8">
            <ShieldCheck className="h-5 w-5 text-bronze-text" aria-hidden="true" />
            <h3 className="mt-4 font-serif text-xl font-medium text-ink">
              Minh bạch đơn hàng &amp; giá bán
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-muted-strong">
              Giá bán, ưu đãi voucher và địa chỉ giao hàng được cố định tại thời điểm đặt đơn, theo
              dõi chi tiết từng mốc trạng thái.
            </p>
          </div>
          <div className="p-8">
            <Sparkles className="h-5 w-5 text-bronze-text" aria-hidden="true" />
            <h3 className="mt-4 font-serif text-xl font-medium text-ink">
              Tối giản chuẩn mực LUCID
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-muted-strong">
              Tập trung vào tỷ lệ phom dáng cân đối, gam màu trung tính vượt thời gian và trải
              nghiệm mặc thoải mái mỗi ngày.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
