import { Heart, Scale, Trash2 } from 'lucide-react';
import type { Product, WishlistRecord } from '../types.ts';
import { formatINR } from '../lib/format.ts';

interface WishlistPageProps {
  isSignedIn: boolean;
  items: WishlistRecord[];
  allProducts: Product[];
  loading: boolean;
  onSignIn: () => void;
  onRemove: (productId: string) => void;
  onInspect: (product: Product) => void;
  onCompareAll: (products: Product[]) => void;
  onBrowseCatalog: () => void;
}

export function WishlistPage({
  isSignedIn,
  items,
  allProducts,
  loading,
  onSignIn,
  onRemove,
  onInspect,
  onCompareAll,
  onBrowseCatalog,
}: WishlistPageProps) {
  const productMap = new Map(allProducts.map((p) => [p.id, p]));

  if (!isSignedIn) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-20 text-center">
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-10 space-y-4">
          <Heart className="w-8 h-8 text-[#0F766E] mx-auto" strokeWidth={1.6} />
          <h1 className="font-display text-2xl font-bold text-[#0F172A]">Save products to your wishlist</h1>
          <p className="text-sm text-[#475569] max-w-md mx-auto">
            Sign in with Google to sync your saved laptops and smartphones securely across sessions and compare them anytime.
          </p>
          <button
            onClick={onSignIn}
            className="px-5 py-2.5 text-sm font-medium text-white bg-[#0F766E] hover:bg-[#115E59] rounded-lg cursor-pointer"
          >
            Sign in with Google
          </button>
        </div>
      </div>
    );
  }

  const matchedProducts = items
    .map((item) => productMap.get(item.productId))
    .filter((p): p is Product => Boolean(p));

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 pb-20 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0F172A]">
            Saved Wishlist
          </h1>
          <p className="text-sm text-[#475569] mt-0.5">
            Synced to your account for quick price tracking and side-by-side comparison.
          </p>
        </div>
        {matchedProducts.length >= 2 && (
          <button
            onClick={() => onCompareAll(matchedProducts.slice(0, 4))}
            className="px-4 py-2 text-sm font-medium text-white bg-[#0F766E] hover:bg-[#115E59] rounded-lg flex items-center gap-2 cursor-pointer"
          >
            <Scale className="w-4 h-4" />
            Compare Top {Math.min(4, matchedProducts.length)}
          </button>
        )}
      </div>

      {loading ? (
        <div className="space-y-3 animate-pulse">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-20 bg-white border border-[#E2E8F0] rounded-xl" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-12 text-center space-y-3">
          <h2 className="font-display text-lg font-semibold text-[#0F172A]">Your wishlist is empty</h2>
          <p className="text-sm text-[#475569]">
            Save devices from the Catalog or AI Advisor to revisit their specs and prices later.
          </p>
          <button
            onClick={onBrowseCatalog}
            className="px-4 py-2 text-sm font-medium text-white bg-[#0F766E] hover:bg-[#115E59] rounded-lg cursor-pointer mt-2"
          >
            Browse Catalog
          </button>
        </div>
      ) : (
        <div className="bg-white border border-[#E2E8F0] rounded-xl divide-y divide-[#F1F5F9]">
          {items.map((item) => {
            const live = productMap.get(item.productId);
            const priceDrop = live && live.originalPriceInr > live.priceInr
              ? live.originalPriceInr - live.priceInr
              : 0;
            return (
              <div key={item.productId} className="p-5 flex flex-wrap items-center justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-[#64748B]">
                    {item.brand} · {item.category === 'laptop' ? 'Laptop' : 'Smartphone'} · Value {live?.valueScore ?? item.valueScore}/100
                  </p>
                  <button
                    onClick={() => live && onInspect(live)}
                    className="font-display text-base font-semibold text-[#0F172A] hover:text-[#0F766E] text-left cursor-pointer"
                  >
                    {item.productName}
                  </button>
                  {live && (
                    <p className="text-xs text-[#64748B] mt-0.5 truncate">
                      {live.specs.processor} · {live.specs.ramGb}GB RAM · {live.warrantyMonths} mo warranty
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-5 shrink-0">
                  <div className="text-right">
                    <p className="font-mono text-base font-semibold text-[#0F172A] tabular-nums">
                      {formatINR(live?.priceInr ?? item.priceInr)}
                    </p>
                    {priceDrop > 0 && (
                      <p className="text-xs font-mono text-[#15803D] tabular-nums">
                        {formatINR(priceDrop)} below launch
                      </p>
                    )}
                  </div>
                  <button
                    onClick={() => onRemove(item.productId)}
                    aria-label={`Remove ${item.productName} from wishlist`}
                    className="p-2 text-[#64748B] hover:text-[#B91C1C] hover:bg-[#FEF2F2] rounded-lg transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
