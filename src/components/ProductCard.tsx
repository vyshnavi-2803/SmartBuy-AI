import { Heart, Scale, Star } from 'lucide-react';
import type { Product } from '../types.ts';
import { formatINR } from '../lib/format.ts';
import { ProductVisual } from './ProductVisual.tsx';

interface ProductCardProps {
  product: Product;
  isCompared: boolean;
  isWishlisted: boolean;
  onInspect: (product: Product) => void;
  onToggleCompare: (product: Product) => void;
  onToggleWishlist: (product: Product) => void;
}

export function ProductCard({
  product,
  isCompared,
  isWishlisted,
  onInspect,
  onToggleCompare,
  onToggleWishlist,
}: ProductCardProps) {
  const discountPct =
    product.originalPriceInr > product.priceInr
      ? Math.round(((product.originalPriceInr - product.priceInr) / product.originalPriceInr) * 100)
      : 0;

  return (
    <article className="group bg-white border border-[#E2E8F0] rounded-xl overflow-hidden flex flex-col transition-transform duration-200 ease-out hover:-translate-y-0.5 hover:border-[#CBD5E1]">
      <button
        type="button"
        onClick={() => onInspect(product)}
        className="w-full text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0F766E]"
        aria-label={`Inspect ${product.name}`}
      >
        <ProductVisual product={product} className="aspect-[4/3]" />
      </button>

      <div className="p-5 flex flex-col flex-1">
        {/* Clean unboxed metadata */}
        <div className="flex items-center justify-between gap-2 text-xs text-[#64748B] mb-1.5">
          <span className="truncate">
            {product.brand}
            <span className="mx-1.5" aria-hidden="true">·</span>
            {product.category === 'laptop' ? 'Laptop' : 'Smartphone'}
          </span>
          <span className="font-mono tabular-nums text-[#0F766E] shrink-0">
            Value {product.valueScore}
          </span>
        </div>

        <button
          type="button"
          onClick={() => onInspect(product)}
          className="text-left cursor-pointer"
        >
          <h3 className="font-display text-base font-semibold text-[#0F172A] leading-snug line-clamp-1 group-hover:text-[#0F766E] transition-colors">
            {product.name}
          </h3>
        </button>

        <p className="text-xs text-[#64748B] mt-1 line-clamp-1">
          {product.specs.processor} · {product.specs.ramGb}GB · {product.specs.storageGb >= 1024 ? `${product.specs.storageGb / 1024}TB` : `${product.specs.storageGb}GB`}
        </p>

        <div className="mt-4 pt-3.5 border-t border-[#F1F5F9] flex items-baseline justify-between gap-2">
          <div>
            <span className="font-mono text-base font-semibold text-[#0F172A] tabular-nums">
              {formatINR(product.priceInr)}
            </span>
            {discountPct >= 5 && (
              <span className="ml-2 font-mono text-xs text-[#64748B] line-through tabular-nums">
                {formatINR(product.originalPriceInr)}
              </span>
            )}
            <p className="text-[11px] text-[#64748B] mt-0.5">
              {product.priceStatus === 'live' ? 'Live price' : product.priceStatus === 'updated' ? 'Last Updated' : 'Curated'}
              {product.lastUpdated ? ` · ${product.lastUpdated}` : ''}
            </p>
          </div>
          <div className="flex items-center gap-1 text-xs font-mono text-[#475569] tabular-nums">
            <Star className="w-3.5 h-3.5 fill-[#0F766E] text-[#0F766E]" />
            <span>{product.avgRating.toFixed(1)}</span>
          </div>
        </div>

        <div className="mt-4 flex items-center gap-2">
          <button
            type="button"
            onClick={() => onInspect(product)}
            className="flex-1 px-3 py-2 text-xs font-medium text-[#0F172A] bg-[#F1F5F9] hover:bg-[#E2E8F0] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            Inspect Specs
          </button>
          <button
            type="button"
            onClick={() => onToggleCompare(product)}
            aria-label={isCompared ? `Remove ${product.name} from compare` : `Add ${product.name} to compare`}
            className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              isCompared
                ? 'bg-[#F0FDFA] border-[#0F766E] text-[#0F766E]'
                : 'bg-white border-[#E2E8F0] text-[#475569] hover:border-[#CBD5E1] hover:text-[#0F172A]'
            }`}
          >
            <Scale className="w-3.5 h-3.5" />
            {isCompared ? 'Added' : 'Compare'}
          </button>
          <button
            type="button"
            onClick={() => onToggleWishlist(product)}
            aria-label={isWishlisted ? `Remove ${product.name} from wishlist` : `Save ${product.name} to wishlist`}
            className={`p-2 rounded-lg border transition-colors cursor-pointer ${
              isWishlisted
                ? 'bg-[#F0FDFA] border-[#0F766E] text-[#0F766E]'
                : 'bg-white border-[#E2E8F0] text-[#64748B] hover:border-[#CBD5E1] hover:text-[#0F172A]'
            }`}
          >
            <Heart className={`w-4 h-4 ${isWishlisted ? 'fill-[#0F766E]' : ''}`} />
          </button>
        </div>
      </div>
    </article>
  );
}
