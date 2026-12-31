import { useState } from 'react';
import { Link } from 'react-router-dom';
import { formatPriceRange, GENDER_LABELS, toNumber } from '../utils/format.js';
import ProductPlaceholder from './ProductPlaceholder.jsx';

export default function ProductCard({ product }) {
  const [imgFailed, setImgFailed] = useState(false);

  const name = product.product_name || product.name || 'Sản phẩm LUCID';
  const brand = product.brand_name || '';
  const category = product.category_name || '';
  const genderLabel = GENDER_LABELS[product.gender] || product.gender || '';
  const stock = toNumber(product.active_stock_quantity, 0);
  const imageUrl = product.primary_image_url || product.image_url || null;
  const href = `/products/${encodeURIComponent(product.slug || product.product_id)}`;

  return (
    <article className="group flex flex-col border border-border-subtle bg-canvas transition-colors duration-300 hover:border-ink/40">
      <Link to={href} className="relative block aspect-[3/4] overflow-hidden bg-cream">
        {imageUrl && !imgFailed ? (
          <img
            src={imageUrl}
            alt={name}
            loading="lazy"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover object-center transition-transform duration-500 ease-out group-hover:scale-[1.03]"
          />
        ) : (
          <ProductPlaceholder label={`Chưa có hình ảnh cho ${name}`} />
        )}

        <div className="pointer-events-none absolute top-3 left-3 flex flex-wrap gap-1.5">
          {genderLabel && (
            <span className="border border-border bg-canvas/90 px-2 py-0.5 text-[10px] font-medium tracking-[0.14em] text-ink uppercase backdrop-blur-xs">
              {genderLabel}
            </span>
          )}
          {stock <= 0 ? (
            <span className="border border-danger/30 bg-[#fdf2f2]/95 px-2 py-0.5 text-[10px] font-medium tracking-[0.1em] text-danger uppercase">
              Hết hàng
            </span>
          ) : stock <= 5 ? (
            <span className="border border-bronze/60 bg-cream/95 px-2 py-0.5 text-[10px] font-medium tracking-[0.1em] text-bronze-text uppercase">
              Còn {stock}
            </span>
          ) : null}
        </div>
      </Link>

      <div className="flex flex-1 flex-col justify-between p-4">
        <div>
          <div className="flex items-center justify-between gap-2 text-[11px] tracking-[0.14em] text-muted uppercase">
            <span className="truncate">{brand || 'LUCID'}</span>
            {category && <span className="shrink-0 text-muted/80">{category}</span>}
          </div>
          <h3 className="mt-1.5 font-serif text-lg leading-snug font-medium text-ink transition-colors group-hover:text-bronze-text">
            <Link to={href} className="line-clamp-2">
              {name}
            </Link>
          </h3>
        </div>

        <div className="mt-3 flex items-baseline justify-between gap-2 border-t border-border-subtle pt-3">
          <p className="tabular-nums text-sm font-medium text-ink">
            {formatPriceRange(product.min_price, product.max_price)}
          </p>
          <span className="text-[11px] text-muted">
            {stock > 0 ? 'Sẵn sàng COD' : 'Tạm hết'}
          </span>
        </div>
      </div>
    </article>
  );
}
