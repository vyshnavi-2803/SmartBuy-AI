import { Fragment, useEffect, useState } from 'react';
import { Award, Plus, X } from 'lucide-react';
import type { ComparisonResult, Product } from '../types.ts';
import { compareProductsApi } from '../lib/api.ts';
import { formatINR } from '../lib/format.ts';

interface ComparePageProps {
  allProducts: Product[];
  selectedIds: string[];
  onAddProduct: (product: Product) => void;
  onRemoveProduct: (id: string) => void;
  onInspect: (product: Product) => void;
}

const USE_CASE_OPTIONS = ['coding', 'gaming', 'student', 'camera', 'battery', 'creator', 'office', 'portability'];

export function ComparePage({
  allProducts,
  selectedIds,
  onAddProduct,
  onRemoveProduct,
  onInspect,
}: ComparePageProps) {
  const [result, setResult] = useState<ComparisonResult | null>(null);
  const [budgetMax, setBudgetMax] = useState<number>(100000);
  const [useCase, setUseCase] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [addId, setAddId] = useState('');

  useEffect(() => {
    if (selectedIds.length === 0) {
      setResult(null);
      return;
    }
    let alive = true;
    setLoading(true);
    setError(null);
    compareProductsApi(selectedIds, budgetMax, useCase ? [useCase] : [])
      .then((res) => {
        if (alive) setResult(res);
      })
      .catch((err) => {
        if (alive) setError(err instanceof Error ? err.message : 'Unable to compare products.');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [selectedIds, budgetMax, useCase]);

  const availableToAdd = allProducts.filter((p) => !selectedIds.includes(p.id));
  const bestMatch = result?.products.find((p) => p.id === result.bestMatchId);

  const groupedRows: Array<{ group: string; rows: NonNullable<ComparisonResult['rows']> }> = [];
  if (result) {
    for (const row of result.rows) {
      let bucket = groupedRows.find((g) => g.group === row.group);
      if (!bucket) {
        bucket = { group: row.group, rows: [] };
        groupedRows.push(bucket);
      }
      bucket.rows.push(row);
    }
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 pb-20 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0F172A]">
            Product Comparison
          </h1>
          <p className="text-sm text-[#475569] mt-0.5">
            Compare up to 4 devices side by side with cell-level winners and grounded pros and cons.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {selectedIds.length < 4 && (
            <div className="flex items-center gap-2">
              <select
                value={addId}
                onChange={(e) => setAddId(e.target.value)}
                className="bg-white border border-[#E2E8F0] rounded-lg px-3 py-2 text-xs text-[#0F172A] max-w-[220px]"
              >
                <option value="">Add a product...</option>
                {availableToAdd.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({formatINR(p.priceInr)})
                  </option>
                ))}
              </select>
              <button
                disabled={!addId}
                onClick={() => {
                  const found = allProducts.find((p) => p.id === addId);
                  if (found) onAddProduct(found);
                  setAddId('');
                }}
                className="px-3.5 py-2 text-xs font-medium text-white bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-40 rounded-lg flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Requirement Weight Controls */}
      <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 flex flex-wrap items-center gap-6 text-xs">
        <div className="flex items-center gap-3 min-w-[220px]">
          <span className="text-[#64748B] whitespace-nowrap">Target Budget</span>
          <input
            type="range"
            min={20000}
            max={160000}
            step={5000}
            value={budgetMax}
            onChange={(e) => setBudgetMax(Number(e.target.value))}
            className="w-32 accent-[#0F766E] cursor-pointer"
          />
          <span className="font-mono font-medium text-[#0F172A] tabular-nums">{formatINR(budgetMax)}</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[#64748B]">Primary Use</span>
          <select
            value={useCase}
            onChange={(e) => setUseCase(e.target.value)}
            className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg px-2.5 py-1.5 text-xs text-[#0F172A]"
          >
            <option value="">Balanced (All-round)</option>
            {USE_CASE_OPTIONS.map((u) => (
              <option key={u} value={u}>
                {u.charAt(0).toUpperCase() + u.slice(1)}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-sm text-[#B91C1C]">
          {error}
        </div>
      )}

      {selectedIds.length === 0 ? (
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-12 text-center space-y-4">
          <h2 className="font-display text-lg font-semibold text-[#0F172A]">No products selected yet</h2>
          <p className="text-sm text-[#475569] max-w-md mx-auto">
            Add 2 to 4 laptops or smartphones using the picker above or click Compare on any catalog card.
          </p>
          <div className="flex flex-wrap justify-center gap-2 pt-2">
            <button
              onClick={() => {
                const pair = ['lenovo-loq-rtx4050', 'asus-vivobook-s15-oled', 'lenovo-thinkpad-e14-g6'];
                pair.forEach((id) => {
                  const found = allProducts.find((p) => p.id === id);
                  if (found) onAddProduct(found);
                });
              }}
              className="px-4 py-2 text-xs font-medium text-white bg-[#0F766E] hover:bg-[#115E59] rounded-lg cursor-pointer"
            >
              Compare Popular Student Laptops
            </button>
            <button
              onClick={() => {
                const pair = ['oneplus-13r', 'google-pixel-8a', 'poco-x7-pro'];
                pair.forEach((id) => {
                  const found = allProducts.find((p) => p.id === id);
                  if (found) onAddProduct(found);
                });
              }}
              className="px-4 py-2 text-xs font-medium text-[#0F172A] bg-white border border-[#E2E8F0] hover:border-[#CBD5E1] rounded-lg cursor-pointer"
            >
              Compare Midrange Smartphones
            </button>
          </div>
        </div>
      ) : loading ? (
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-10 animate-pulse space-y-4">
          <div className="h-16 bg-[#F1F5F9] rounded-lg" />
          <div className="h-64 bg-[#F1F5F9] rounded-lg" />
        </div>
      ) : result ? (
        <>
          {/* Mixed Category Notice */}
          {result.isMixedCategory && result.mixedCategoryNotice && (
            <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-xl p-4 text-xs text-[#92400E] leading-relaxed">
              <strong className="font-semibold">Mixed categories selected:</strong> {result.mixedCategoryNotice}
            </div>
          )}

          {/* Best Match Callout / Plain-English Takeaway */}
          {(bestMatch || result.takeaway) && (
            <div className="bg-[#F0FDFA] border border-[#99F6E4] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <Award className="w-5 h-5 text-[#0F766E] shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="text-xs font-medium text-[#0F766E]">
                    {bestMatch ? 'Best Match for Your Requirements' : 'Comparison Summary'}
                  </p>
                  {bestMatch && (
                    <p className="font-display text-lg font-bold text-[#0F172A]">
                      {bestMatch.name}
                      {result.matchBreakdowns?.[bestMatch.id] && (
                        <span className="ml-2 font-mono text-sm font-semibold text-[#0F766E] tabular-nums">
                          Match {result.matchBreakdowns[bestMatch.id].total}/100 · Value {bestMatch.valueScore}/100
                        </span>
                      )}
                    </p>
                  )}
                  <p className="text-xs text-[#475569]">{result.takeaway ?? result.bestMatchReason}</p>
                  {result.weights && (
                    <p className="text-[11px] font-mono text-[#64748B] tabular-nums">
                      Weights: Use-Case {Math.round(result.weights.useCaseMatch * 100)}% · Spec {Math.round(result.weights.specFit * 100)}% · Value {Math.round(result.weights.budgetValue * 100)}% · Trust {Math.round(result.weights.reviewTrust * 100)}% · Brand {Math.round(result.weights.brandMatch * 100)}%
                    </p>
                  )}
                </div>
              </div>
              {bestMatch && (
                <button
                  onClick={() => onInspect(bestMatch)}
                  className="px-4 py-2 text-xs font-medium text-white bg-[#0F766E] hover:bg-[#115E59] rounded-lg cursor-pointer whitespace-nowrap"
                >
                  Inspect Winner
                </button>
              )}
            </div>
          )}

          {/* Comparison Matrix Table */}
          <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-x-auto">
            <table className="w-full min-w-[680px] text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E2E8F0]">
                  <th className="p-4 text-xs font-medium text-[#64748B] w-48 align-bottom">Specification</th>
                  {result.products.map((p) => (
                    <th key={p.id} className="p-4 align-top border-l border-[#F1F5F9]">
                      <div className="flex items-start justify-between gap-2">
                        <button
                          onClick={() => onInspect(p)}
                          className="text-left group cursor-pointer"
                        >
                          <p className="text-[11px] font-normal text-[#64748B]">{p.brand}</p>
                          <p className="font-display text-sm font-semibold text-[#0F172A] group-hover:text-[#0F766E] leading-snug">
                            {p.name}
                          </p>
                        </button>
                        <button
                          onClick={() => onRemoveProduct(p.id)}
                          aria-label={`Remove ${p.name}`}
                          className="p-1 text-[#94A3B8] hover:text-[#0F172A] rounded cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {groupedRows.map((section) => (
                  <Fragment key={section.group}>
                    <tr className="bg-[#F8FAFC] border-y border-[#E2E8F0]">
                      <td colSpan={result.products.length + 1} className="px-4 py-2 text-xs font-semibold text-[#475569]">
                        {section.group}
                      </td>
                    </tr>
                    {section.rows.map((row) => (
                      <tr key={row.label} className="border-b border-[#F1F5F9] last:border-b-0">
                        <td className="px-4 py-3 text-xs text-[#64748B]">{row.label}</td>
                        {row.values.map((cell) => (
                          <td
                            key={`${row.label}-${cell.productId}`}
                            className={`px-4 py-3 text-xs border-l border-[#F1F5F9] font-mono tabular-nums ${
                              cell.isWinner ? 'bg-[#F0FDFA]/80 text-[#0F766E] font-semibold' : 'text-[#0F172A]'
                            }`}
                          >
                            {cell.display}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>

          {/* Grounded Advantages & Disadvantages */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {result.products.map((p) => {
              const pc = result.prosCons[p.id];
              if (!pc) return null;
              return (
                <div key={`pc-${p.id}`} className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-4">
                  <h3 className="font-display text-sm font-semibold text-[#0F172A]">{p.name}</h3>
                  <div>
                    <p className="text-[11px] font-medium text-[#15803D] mb-1.5">Advantages</p>
                    <ul className="space-y-1 text-xs text-[#475569] list-disc pl-4">
                      {pc.pros.map((pro, i) => (
                        <li key={i}>{pro}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="pt-3 border-t border-[#F1F5F9]">
                    <p className="text-[11px] font-medium text-[#B45309] mb-1.5">Trade-offs</p>
                    <ul className="space-y-1 text-xs text-[#475569] list-disc pl-4">
                      {pc.cons.map((con, i) => (
                        <li key={i}>{con}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      ) : null}
    </div>
  );
}
