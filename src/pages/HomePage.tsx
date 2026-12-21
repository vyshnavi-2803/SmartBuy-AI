import { useState, type FormEvent } from 'react';
import { ArrowRight, Search } from 'lucide-react';
import type { AppRoute, Product } from '../types.ts';
import { STUDIO_IMAGES } from '../lib/format.ts';
import { ProductCard } from '../components/ProductCard.tsx';

interface HomePageProps {
  featuredProducts: Product[];
  onStartAdvisor: (query: string) => void;
  onNavigate: (route: AppRoute, presetCategory?: 'all' | 'laptop' | 'smartphone', presetBudget?: number | null) => void;
  isCompared: (id: string) => boolean;
  isWishlisted: (id: string) => boolean;
  onInspect: (product: Product) => void;
  onToggleCompare: (product: Product) => void;
  onToggleWishlist: (product: Product) => void;
}

const STARTER_PROMPTS = [
  'Best laptop under ₹75,000 for CS coding and light gaming',
  'Camera smartphone under ₹45,000 with great battery life',
  'Lightweight ultrabook under ₹90,000 for all-day college use',
  'Gaming phone under ₹30,000 that stays cool',
];

export function HomePage({
  featuredProducts,
  onStartAdvisor,
  onNavigate,
  isCompared,
  isWishlisted,
  onInspect,
  onToggleCompare,
  onToggleWishlist,
}: HomePageProps) {
  const [prompt, setPrompt] = useState('');

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const q = prompt.trim();
    if (!q) {
      onNavigate('advisor');
      return;
    }
    onStartAdvisor(q);
  };

  return (
    <div className="space-y-20 pb-20">
      {/* Editorial Hero Split */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 lg:pt-14">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
          <div className="lg:col-span-7 flex flex-col justify-center">
            <p className="text-xs font-medium text-[#0F766E] mb-4">
              India Hardware Catalog · INR Pricing · Review Integrity Analysis
            </p>
            <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-[#0F172A] leading-[1.12] max-w-2xl">
              Buy laptops and phones backed by specs, not hype.
            </h1>
            <p className="mt-5 text-base sm:text-lg text-[#475569] leading-relaxed max-w-xl">
              Tell SmartBuy AI your budget and workload. We rank verified hardware, compare trade-offs side by side, and surface suspicious review patterns before you spend.
            </p>

            <form onSubmit={handleSubmit} className="mt-8 max-w-xl">
              <div className="flex flex-col sm:flex-row gap-2.5 p-2 bg-white border border-[#CBD5E1] rounded-xl focus-within:border-[#0F766E] focus-within:ring-2 focus-within:ring-[#0F766E]/15 transition-all">
                <div className="flex items-center gap-2.5 flex-1 px-2.5">
                  <Search className="w-4 h-4 text-[#64748B] shrink-0" />
                  <input
                    type="text"
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    placeholder="e.g., Coding laptop under ₹70,000 with good battery"
                    className="w-full py-2 text-sm text-[#0F172A] placeholder:text-[#94A3B8] bg-transparent focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  className="px-5 py-2.5 text-sm font-medium text-white bg-[#0F766E] hover:bg-[#115E59] rounded-lg transition-colors flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Ask Advisor
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </form>

            <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#64748B]">
              <span>Try:</span>
              {STARTER_PROMPTS.slice(0, 2).map((item) => (
                <button
                  key={item}
                  onClick={() => onStartAdvisor(item)}
                  className="text-[#475569] hover:text-[#0F766E] underline underline-offset-4 decoration-[#CBD5E1] hover:decoration-[#0F766E] transition-colors cursor-pointer text-left"
                >
                  {item}
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="h-full min-h-[280px] lg:min-h-[380px] rounded-2xl overflow-hidden border border-[#E2E8F0] bg-[#F1F5F9] grid grid-rows-2 gap-1 bg-white p-1">
              <div className="overflow-hidden rounded-xl bg-[#F1F5F9]">
                <img
                  src={STUDIO_IMAGES.ultrabook}
                  alt="Minimalist silver ultrabook laptop"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="overflow-hidden rounded-xl bg-[#F1F5F9]">
                <img
                  src={STUDIO_IMAGES.camera_phone}
                  alt="Minimalist teal-slate flagship smartphone"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Full-width quick entry strip below hero split */}
        <div className="mt-12 grid grid-cols-2 lg:grid-cols-4 border border-[#E2E8F0] bg-white rounded-xl divide-y lg:divide-y-0 divide-x divide-[#E2E8F0]">
          <button
            onClick={() => onNavigate('catalog', 'laptop', null)}
            className="p-5 text-left hover:bg-[#F8FAFC] transition-colors cursor-pointer"
          >
            <p className="font-mono text-xs text-[#0F766E] tabular-nums">12 Models</p>
            <p className="font-display text-base font-semibold text-[#0F172A] mt-1">Laptops</p>
            <p className="text-xs text-[#64748B] mt-0.5">Coding, creator & gaming</p>
          </button>
          <button
            onClick={() => onNavigate('catalog', 'smartphone', null)}
            className="p-5 text-left hover:bg-[#F8FAFC] transition-colors cursor-pointer"
          >
            <p className="font-mono text-xs text-[#0F766E] tabular-nums">12 Models</p>
            <p className="font-display text-base font-semibold text-[#0F172A] mt-1">Smartphones</p>
            <p className="text-xs text-[#64748B] mt-0.5">Budget to flagship 5G</p>
          </button>
          <button
            onClick={() => onNavigate('catalog', 'all', 50000)}
            className="p-5 text-left hover:bg-[#F8FAFC] transition-colors cursor-pointer"
          >
            <p className="font-mono text-xs text-[#0F766E] tabular-nums">Under ₹50,000</p>
            <p className="font-display text-base font-semibold text-[#0F172A] mt-1">Value Picks</p>
            <p className="text-xs text-[#64748B] mt-0.5">Ranked by specs per rupee</p>
          </button>
          <button
            onClick={() => onNavigate('reviews')}
            className="p-5 text-left hover:bg-[#F8FAFC] transition-colors cursor-pointer"
          >
            <p className="font-mono text-xs text-[#0F766E] tabular-nums">Integrity Audit</p>
            <p className="font-display text-base font-semibold text-[#0F172A] mt-1">Review Analysis</p>
            <p className="text-xs text-[#64748B] mt-0.5">Sentiment & anomaly signals</p>
          </button>
        </div>
      </section>

      {/* Featured Hardware Showcase */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-end justify-between gap-4 mb-8">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0F172A]">
              Highest Value Right Now
            </h2>
            <p className="text-sm text-[#475569] mt-1">
              Top-scoring laptops and smartphones normalized by specs, INR price fairness, warranty, and review integrity.
            </p>
          </div>
          <button
            onClick={() => onNavigate('catalog', 'all', null)}
            className="text-sm font-medium text-[#0F766E] hover:text-[#115E59] whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer"
          >
            Browse all {featuredProducts.length || 36}
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {featuredProducts.slice(0, 6).map((product) => (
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
      </section>

      {/* How SmartBuy AI Works */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="border-t border-[#E2E8F0] pt-14">
          <h2 className="font-display text-2xl font-bold text-[#0F172A] mb-10">
            How recommendations stay grounded
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-10">
            <div>
              <p className="font-mono text-xs text-[#0F766E] mb-2">01. Structured Filtering</p>
              <h3 className="font-display text-lg font-semibold text-[#0F172A]">
                Real specs and budgets first
              </h3>
              <p className="text-sm text-[#475569] mt-2 leading-relaxed">
                Natural-language queries extract your category, INR budget, RAM needs, and intended workload—then filter verified hardware rows before scoring.
              </p>
            </div>
            <div>
              <p className="font-mono text-xs text-[#0F766E] mb-2">02. Review Integrity Signals</p>
              <h3 className="font-display text-lg font-semibold text-[#0F172A]">
                Sentiment plus anomaly checks
              </h3>
              <p className="text-sm text-[#475569] mt-2 leading-relaxed">
                Customer reviews are scanned for duplicate phrasing, unverified rating bursts, and mismatches between star scores and written feedback—reported cautiously as indicators.
              </p>
            </div>
            <div>
              <p className="font-mono text-xs text-[#0F766E] mb-2">03. Explainable Rankings</p>
              <h3 className="font-display text-lg font-semibold text-[#0F172A]">
                Clear winners for your use case
              </h3>
              <p className="text-sm text-[#475569] mt-2 leading-relaxed">
                Every recommendation exposes its weighted match reasoning, side-by-side comparison winners, and 6-month INR price trajectory.
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
