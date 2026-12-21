import { useEffect, useState, type FormEvent } from 'react';
import { RotateCcw, Search, SlidersHorizontal } from 'lucide-react';
import type { Product } from '../types.ts';
import { fetchCatalog } from '../lib/api.ts';
import { formatINR } from '../lib/format.ts';
import { ProductCard } from '../components/ProductCard.tsx';

interface CatalogPageProps {
  initialCategory: 'all' | 'laptop' | 'smartphone';
  initialBudgetMax: number | null;
  catalogVersion: number;
  totalCatalogCount: number;
  isCompared: (id: string) => boolean;
  isWishlisted: (id: string) => boolean;
  onInspect: (product: Product) => void;
  onToggleCompare: (product: Product) => void;
  onToggleWishlist: (product: Product) => void;
  onOpenManager: () => void;
}

export function CatalogPage({
  initialCategory,
  initialBudgetMax,
  catalogVersion,
  totalCatalogCount,
  isCompared,
  isWishlisted,
  onInspect,
  onToggleCompare,
  onToggleWishlist,
  onOpenManager,
}: CatalogPageProps) {
  const [category, setCategory] = useState<'all' | 'laptop' | 'smartphone'>(initialCategory);
  const [searchInput, setSearchInput] = useState('');
  const [activeQuery, setActiveQuery] = useState('');
  const [budgetMax, setBudgetMax] = useState<number>(initialBudgetMax ?? 160000);
  const [selectedBrands, setSelectedBrands] = useState<string[]>([]);
  const [minRam, setMinRam] = useState<number | null>(null);
  const [sort, setSort] = useState<'value' | 'price-asc' | 'price-desc' | 'rating' | 'newest'>('value');

  const [products, setProducts] = useState<Product[]>([]);
  const [availableBrands, setAvailableBrands] = useState<string[]>([]);
  const [semanticUsed, setSemanticUsed] = useState(false);
  const [inferredBudget, setInferredBudget] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setCategory(initialCategory);
  }, [initialCategory]);

  useEffect(() => {
    if (initialBudgetMax) setBudgetMax(initialBudgetMax);
  }, [initialBudgetMax]);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    fetchCatalog({
      category,
      q: activeQuery,
      budgetMax: budgetMax < 160000 ? budgetMax : null,
      brands: selectedBrands,
      minRam,
      sort,
    })
      .then((res) => {
        if (!alive) return;
        setProducts(res.products);
        setAvailableBrands(res.brands);
        setSemanticUsed(res.semanticSearchUsed);
        setInferredBudget(res.appliedInferredBudgetMax);
      })
      .catch((err) => {
        if (alive) setError(err instanceof Error ? err.message : 'Could not load catalog.');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [category, activeQuery, budgetMax, selectedBrands, minRam, sort, catalogVersion]);

  const handleSearch = (e: FormEvent) => {
    e.preventDefault();
    setActiveQuery(searchInput.trim());
  };

  const toggleBrand = (brand: string) => {
    setSelectedBrands((prev) =>
      prev.includes(brand) ? prev.filter((b) => b !== brand) : [...prev, brand]
    );
  };

  const resetFilters = () => {
    setCategory('all');
    setSearchInput('');
    setActiveQuery('');
    setBudgetMax(160000);
    setSelectedBrands([]);
    setMinRam(null);
    setSort('value');
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 pb-24">
      <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0F172A]">
            Product Catalog
          </h1>
          <p className="text-sm text-[#475569] mt-0.5">
            Search naturally across {totalCatalogCount || products.length} curated laptops and smartphones in India · Editable JSON snapshot.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={onOpenManager}
            className="px-3.5 py-2 text-xs font-medium text-[#0F172A] bg-white border border-[#E2E8F0] hover:border-[#0F766E] rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#0F766E]" />
            Manage Catalog
          </button>
          <div className="flex items-center gap-1 p-1 bg-[#F1F5F9] rounded-lg">
            {([
              ['all', 'All'],
              ['laptop', 'Laptops'],
              ['smartphone', 'Smartphones'],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                onClick={() => setCategory(id)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  category === id ? 'bg-white text-[#0F172A] shadow-xs' : 'text-[#64748B] hover:text-[#0F172A]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Natural Language + Semantic Search Bar */}
      <form onSubmit={handleSearch} className="mb-6 flex flex-col sm:flex-row gap-2.5">
        <div className="flex items-center gap-2.5 flex-1 px-4 py-2.5 bg-white border border-[#E2E8F0] rounded-xl focus-within:border-[#0F766E] focus-within:ring-2 focus-within:ring-[#0F766E]/15">
          <Search className="w-4 h-4 text-[#64748B] shrink-0" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Try: 'OLED laptop under 70k for coding' or 'compact 5G phone great camera'"
            className="w-full text-sm text-[#0F172A] placeholder:text-[#94A3B8] bg-transparent focus:outline-none"
          />
        </div>
        <button
          type="submit"
          className="px-5 py-2.5 text-sm font-medium text-white bg-[#0F766E] hover:bg-[#115E59] rounded-xl transition-colors whitespace-nowrap cursor-pointer"
        >
          Smart Search
        </button>
      </form>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Filter Sidebar */}
        <aside className="lg:col-span-3 bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-6">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-[#0F172A]">Filters</h2>
            <button
              onClick={resetFilters}
              className="text-xs text-[#64748B] hover:text-[#0F172A] flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              Reset
            </button>
          </div>

          <div>
            <div className="flex justify-between text-xs mb-2">
              <span className="text-[#475569]">Max Budget</span>
              <span className="font-mono font-medium text-[#0F172A] tabular-nums">
                {budgetMax >= 160000 ? 'No limit' : formatINR(budgetMax)}
              </span>
            </div>
            <input
              type="range"
              min={15000}
              max={160000}
              step={5000}
              value={budgetMax}
              onChange={(e) => setBudgetMax(Number(e.target.value))}
              className="w-full accent-[#0F766E] cursor-pointer"
            />
            <div className="flex justify-between text-[11px] text-[#94A3B8] font-mono tabular-nums mt-1">
              <span>₹15k</span>
              <span>₹80k</span>
              <span>₹1.6L</span>
            </div>
          </div>

          <div className="pt-4 border-t border-[#F1F5F9]">
            <p className="text-xs font-medium text-[#475569] mb-2.5">Minimum RAM</p>
            <div className="grid grid-cols-4 gap-1.5">
              {([null, 8, 12, 16] as const).map((ram) => (
                <button
                  key={String(ram)}
                  onClick={() => setMinRam(ram)}
                  className={`py-1.5 text-xs font-mono rounded-lg border transition-colors cursor-pointer ${
                    minRam === ram
                      ? 'bg-[#F0FDFA] border-[#0F766E] text-[#0F766E]'
                      : 'border-[#E2E8F0] text-[#475569] hover:border-[#CBD5E1]'
                  }`}
                >
                  {ram ? `${ram}G` : 'Any'}
                </button>
              ))}
            </div>
          </div>

          <div className="pt-4 border-t border-[#F1F5F9]">
            <p className="text-xs font-medium text-[#475569] mb-2.5">Brands</p>
            <div className="max-h-52 overflow-y-auto space-y-2 pr-1">
              {availableBrands.map((brand) => (
                <label key={brand} className="flex items-center gap-2 text-xs text-[#0F172A] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selectedBrands.includes(brand)}
                    onChange={() => toggleBrand(brand)}
                    className="rounded border-[#CBD5E1] accent-[#0F766E]"
                  />
                  <span>{brand}</span>
                </label>
              ))}
            </div>
          </div>
        </aside>

        {/* Results Grid */}
        <section className="lg:col-span-9">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4 text-xs text-[#64748B]">
            <p>
              Showing <span className="font-mono font-medium text-[#0F172A] tabular-nums">{products.length}</span> products
              {activeQuery && (
                <span>
                  {' '}for &ldquo;{activeQuery}&rdquo;
                  {semanticUsed ? ' · semantic match' : ''}
                  {inferredBudget ? ` · max ${formatINR(inferredBudget)}` : ''}
                </span>
              )}
            </p>
            <div className="flex items-center gap-2">
              <label htmlFor="sort-select">Sort by</label>
              <select
                id="sort-select"
                value={sort}
                onChange={(e) => setSort(e.target.value as typeof sort)}
                className="bg-white border border-[#E2E8F0] rounded-lg px-2.5 py-1.5 text-xs text-[#0F172A] focus:outline-none focus:border-[#0F766E]"
              >
                <option value="value">Value Score</option>
                <option value="price-asc">Price: Low to High</option>
                <option value="price-desc">Price: High to Low</option>
                <option value="rating">Customer Rating</option>
                <option value="newest">Newest Release</option>
              </select>
            </div>
          </div>

          {error && (
            <div className="p-4 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-sm text-[#B91C1C] mb-4">
              {error}
            </div>
          )}

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden animate-pulse">
                  <div className="aspect-[4/3] bg-[#F1F5F9]" />
                  <div className="p-5 space-y-3">
                    <div className="h-3 w-24 bg-[#F1F5F9] rounded" />
                    <div className="h-5 w-3/4 bg-[#F1F5F9] rounded" />
                    <div className="h-4 w-full bg-[#F1F5F9] rounded" />
                    <div className="h-8 w-full bg-[#F1F5F9] rounded-lg mt-4" />
                  </div>
                </div>
              ))}
            </div>
          ) : products.length === 0 ? (
            <div className="bg-white border border-[#E2E8F0] rounded-xl p-12 text-center">
              <h3 className="font-display text-lg font-semibold text-[#0F172A]">No products match those filters</h3>
              <p className="text-sm text-[#475569] mt-1 mb-5">
                Try increasing your budget cap or clearing brand filters.
              </p>
              <button
                onClick={resetFilters}
                className="px-4 py-2 text-sm font-medium text-white bg-[#0F766E] hover:bg-[#115E59] rounded-lg cursor-pointer"
              >
                Reset filters
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
              {products.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  isCompared={isCompared(product.id)}
                  isWishlisted={isWishlisted(product.id)}
                  onInspect={onInspect}
                  onToggleCompare={onToggleCompare}
                  onToggleWishlist={onToggleWishlist}
                />
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
