import { useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Heart, MessageSquareText, Scale, ShieldCheck, X } from 'lucide-react';
import type { Product, ReviewAnalysis } from '../types.ts';
import { fetchProductDetail } from '../lib/api.ts';
import { formatINR } from '../lib/format.ts';
import { ProductVisual } from './ProductVisual.tsx';

interface ProductDetailModalProps {
  productId: string | null;
  onClose: () => void;
  isCompared: (id: string) => boolean;
  isWishlisted: (id: string) => boolean;
  onToggleCompare: (product: Product) => void;
  onToggleWishlist: (product: Product) => void;
  onOpenReviews: (productId: string) => void;
  onSelectProduct: (productId: string) => void;
  onEditProduct?: (productId: string) => void;
}

export function ProductDetailModal({
  productId,
  onClose,
  isCompared,
  isWishlisted,
  onToggleCompare,
  onToggleWishlist,
  onOpenReviews,
  onSelectProduct,
  onEditProduct,
}: ProductDetailModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<{
    product: Product;
    reviewAnalysis: ReviewAnalysis;
    alternatives: Product[];
  } | null>(null);

  useEffect(() => {
    if (!productId) return;
    let active = true;
    setLoading(true);
    setError(null);
    fetchProductDetail(productId)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load product details.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [productId]);

  if (!productId) return null;

  const product = data?.product;
  const breakdown = product?.valueBreakdown;

  const scoreBars = breakdown
    ? [
        { label: 'Hardware Specs', value: breakdown.specScore },
        { label: 'Price Fairness', value: breakdown.priceFairness },
        { label: 'Customer Rating', value: breakdown.ratingScore },
        { label: 'Review Integrity', value: breakdown.trustScore },
        { label: 'Warranty Coverage', value: breakdown.warrantyScore },
      ]
    : [];

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0F172A]/40 backdrop-blur-[2px] flex items-center justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Product specifications"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white w-full max-w-2xl h-full overflow-y-auto border-l border-[#E2E8F0] flex flex-col">
        <div className="sticky top-0 z-10 bg-white/95 backdrop-blur-sm border-b border-[#E2E8F0] px-6 py-4 flex items-center justify-between">
          <span className="text-xs font-medium text-[#64748B]">
            Product Details & Price History
          </span>
          <button
            onClick={onClose}
            className="p-1.5 text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] rounded-lg transition-colors cursor-pointer"
            aria-label="Close product details"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-8 flex-1">
          {loading && (
            <div className="space-y-4 animate-pulse">
              <div className="h-56 bg-[#F1F5F9] rounded-xl" />
              <div className="h-7 w-2/3 bg-[#F1F5F9] rounded" />
              <div className="h-4 w-full bg-[#F1F5F9] rounded" />
              <div className="h-40 bg-[#F1F5F9] rounded-xl" />
            </div>
          )}

          {error && (
            <div className="p-4 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-sm text-[#B91C1C]">
              {error}
            </div>
          )}

          {!loading && product && data && (
            <>
              <div>
                <ProductVisual product={product} className="aspect-[16/9] rounded-xl border border-[#E2E8F0]" />
                <div className="mt-5">
                  <p className="text-xs text-[#64748B]">
                    {product.brand} · {product.category === 'laptop' ? 'Laptop' : 'Smartphone'} · {product.releaseYear} Release
                  </p>
                  <h2 className="font-display text-2xl font-bold text-[#0F172A] mt-1">{product.name}</h2>
                  <p className="text-sm text-[#475569] mt-2 leading-relaxed">{product.tagline}</p>

                  <div className="mt-4 flex flex-wrap items-baseline gap-3">
                    <span className="font-mono text-2xl font-semibold text-[#0F172A] tabular-nums">
                      {formatINR(product.priceInr)}
                    </span>
                    <span className="text-xs font-medium text-[#64748B]">
                      {product.priceStatus === 'live' ? 'Live market price' : product.priceStatus === 'updated' ? 'Last Updated price' : 'Curated snapshot price'}
                    </span>
                    {product.originalPriceInr > product.priceInr && (
                      <span className="font-mono text-sm text-[#64748B] line-through tabular-nums">
                        {formatINR(product.originalPriceInr)}
                      </span>
                    )}
                    <span className="text-xs text-[#64748B] font-mono tabular-nums">
                      {product.avgRating.toFixed(1)}/5 ({product.reviewCount.toLocaleString('en-IN')} ratings) · {product.warrantyMonths} mo warranty
                    </span>
                  </div>

                  <div className="mt-5 flex flex-wrap gap-2.5">
                    <button
                      onClick={() => onToggleCompare(product)}
                      className={`px-4 py-2 text-xs font-medium rounded-lg border flex items-center gap-2 transition-colors cursor-pointer ${
                        isCompared(product.id)
                          ? 'bg-[#F0FDFA] border-[#0F766E] text-[#0F766E]'
                          : 'bg-white border-[#E2E8F0] text-[#0F172A] hover:border-[#CBD5E1]'
                      }`}
                    >
                      <Scale className="w-4 h-4" />
                      {isCompared(product.id) ? 'In Compare List' : 'Add to Compare'}
                    </button>
                    <button
                      onClick={() => onToggleWishlist(product)}
                      className={`px-4 py-2 text-xs font-medium rounded-lg border flex items-center gap-2 transition-colors cursor-pointer ${
                        isWishlisted(product.id)
                          ? 'bg-[#F0FDFA] border-[#0F766E] text-[#0F766E]'
                          : 'bg-white border-[#E2E8F0] text-[#0F172A] hover:border-[#CBD5E1]'
                      }`}
                    >
                      <Heart className={`w-4 h-4 ${isWishlisted(product.id) ? 'fill-[#0F766E]' : ''}`} />
                      {isWishlisted(product.id) ? 'Saved in Wishlist' : 'Save to Wishlist'}
                    </button>
                    <button
                      onClick={() => {
                        onClose();
                        onOpenReviews(product.id);
                      }}
                      className="px-4 py-2 text-xs font-medium rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white flex items-center gap-2 transition-colors cursor-pointer"
                    >
                      <MessageSquareText className="w-4 h-4" />
                      Inspect Reviews
                    </button>
                    {onEditProduct && (
                      <button
                        onClick={() => {
                          onClose();
                          onEditProduct(product.id);
                        }}
                        className="px-4 py-2 text-xs font-medium rounded-lg border border-[#E2E8F0] text-[#475569] hover:text-[#0F172A] hover:border-[#CBD5E1] transition-colors cursor-pointer"
                      >
                        Edit Specs / Price
                      </button>
                    )}
                  </div>
                  <p className="mt-3 text-[11px] text-[#64748B]">
                    Data source: {product.dataSource ?? 'Curated catalog snapshot'} (not a live retail feed)
                    {product.lastUpdated ? ` · Last updated ${product.lastUpdated}` : ''}
                  </p>
                </div>
              </div>

              {/* Value Score Breakdown */}
              <section className="pt-6 border-t border-[#E2E8F0]">
                <div className="flex items-baseline justify-between mb-4">
                  <h3 className="font-display text-base font-semibold text-[#0F172A]">
                    SmartBuy Value Score
                  </h3>
                  <span className="font-mono text-lg font-semibold text-[#0F766E] tabular-nums">
                    {product.valueScore} / 100
                  </span>
                </div>
                <div className="space-y-3">
                  {scoreBars.map((item) => (
                    <div key={item.label} className="grid grid-cols-[140px_1fr_42px] items-center gap-3 text-xs">
                      <span className="text-[#475569]">{item.label}</span>
                      <div className="h-2 bg-[#F1F5F9] rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#0F766E] rounded-full transition-all duration-300"
                          style={{ width: `${item.value}%` }}
                        />
                      </div>
                      <span className="font-mono text-right text-[#0F172A] tabular-nums">{item.value}</span>
                    </div>
                  ))}
                </div>
                <p className="mt-3 text-xs text-[#64748B] flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#0F766E]" />
                  Review integrity: {data.reviewAnalysis.integrityScore}/100 ({data.reviewAnalysis.flaggedCount} flagged indicator{data.reviewAnalysis.flaggedCount === 1 ? '' : 's'})
                </p>
              </section>

              {/* 6-Month Price History */}
              <section className="pt-6 border-t border-[#E2E8F0]">
                <h3 className="font-display text-base font-semibold text-[#0F172A] mb-1">
                  6-Month Price History (INR)
                </h3>
                <p className="text-xs text-[#64748B] mb-4">
                  Tracks typical launch, retail, and festive sale pricing snapshots.
                </p>
                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={product.priceHistory} margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
                      <defs>
                        <linearGradient id="priceFill" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#0F766E" stopOpacity={0.18} />
                          <stop offset="100%" stopColor="#0F766E" stopOpacity={0.01} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                      <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                      <YAxis
                        tick={{ fontSize: 11, fill: '#64748B' }}
                        axisLine={false}
                        tickLine={false}
                        width={62}
                        domain={['dataMin - 2000', 'dataMax + 2000']}
                        tickFormatter={(v) => `₹${Math.round(v / 1000)}k`}
                      />
                      <Tooltip
                        formatter={(value: unknown) => [formatINR(Number(value)), 'Price']}
                        contentStyle={{
                          borderRadius: '10px',
                          border: '1px solid #E2E8F0',
                          fontSize: '12px',
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="priceInr"
                        stroke="#0F766E"
                        strokeWidth={2}
                        fill="url(#priceFill)"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </section>

              {/* Normalized Specifications Table */}
              <section className="pt-6 border-t border-[#E2E8F0]">
                <h3 className="font-display text-base font-semibold text-[#0F172A] mb-3">
                  Key Specifications
                </h3>
                <dl className="divide-y divide-[#F1F5F9] text-sm">
                  {[
                    ['Processor', product.specs.processor],
                    ['RAM', `${product.specs.ramGb} GB`],
                    ['Storage', `${product.specs.storageGb >= 1024 ? `${product.specs.storageGb / 1024} TB` : `${product.specs.storageGb} GB`} ${product.specs.storageType}`],
                    ['Display', `${product.specs.displaySizeIn}" ${product.specs.displaySpec} (${product.specs.refreshRateHz}Hz)`],
                    [product.category === 'laptop' ? 'Graphics' : 'Camera System', product.specs.cameraOrGpu],
                    ['Battery', `${product.specs.batterySpec} (~${product.specs.batteryHoursEst} hrs)`],
                    ['Weight', product.category === 'laptop' ? `${product.specs.weightKg.toFixed(2)} kg` : `${Math.round(product.specs.weightKg * 1000)} g`],
                    ['Operating System', product.specs.os],
                    ['Build', product.specs.buildMaterial],
                    ['Connectivity', product.specs.connectivity],
                    ['Warranty', `${product.warrantyMonths} months standard`],
                  ].map(([label, value]) => (
                    <div key={label} className="py-2.5 grid grid-cols-[140px_1fr] gap-4">
                      <dt className="text-[#64748B]">{label}</dt>
                      <dd className="text-[#0F172A] font-medium text-right sm:text-left">{value}</dd>
                    </div>
                  ))}
                </dl>
              </section>

              {/* Alternatives Within Similar Budget */}
              {data.alternatives.length > 0 && (
                <section className="pt-6 border-t border-[#E2E8F0]">
                  <h3 className="font-display text-base font-semibold text-[#0F172A] mb-3">
                    Similar-Budget Alternatives
                  </h3>
                  <div className="divide-y divide-[#F1F5F9]">
                    {data.alternatives.map((alt) => (
                      <button
                        key={alt.id}
                        onClick={() => onSelectProduct(alt.id)}
                        className="w-full py-3 flex items-center justify-between gap-4 text-left hover:bg-[#F8FAFC] px-2 -mx-2 rounded-lg transition-colors cursor-pointer"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[#0F172A] truncate">{alt.name}</p>
                          <p className="text-xs text-[#64748B] truncate">
                            {alt.specs.processor} · {alt.specs.ramGb}GB RAM · Value {alt.valueScore}
                          </p>
                        </div>
                        <span className="font-mono text-sm font-semibold text-[#0F172A] tabular-nums shrink-0">
                          {formatINR(alt.priceInr)}
                        </span>
                      </button>
                    ))}
                  </div>
                </section>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
