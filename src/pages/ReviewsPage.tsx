import { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, MessageSquarePlus, RefreshCw, ShieldCheck, Star } from 'lucide-react';
import type { Product, ReviewAnalysis } from '../types.ts';
import { analyzeReviewsWithAiApi, fetchReviewAnalysis } from '../lib/api.ts';
import { formatINR } from '../lib/format.ts';

interface ReviewsPageProps {
  allProducts: Product[];
  initialProductId: string | null;
  reviewsVersion: number;
  onInspectProduct: (product: Product) => void;
  onOpenAddReview: (productId: string) => void;
}

export function ReviewsPage({
  allProducts,
  initialProductId,
  reviewsVersion,
  onInspectProduct,
  onOpenAddReview,
}: ReviewsPageProps) {
  const [selectedId, setSelectedId] = useState<string>(
    initialProductId || allProducts[0]?.id || 'acer-aspire-lite-15'
  );
  const [analysis, setAnalysis] = useState<ReviewAnalysis | null>(null);
  const [product, setProduct] = useState<Product | null>(null);
  const [filter, setFilter] = useState<'all' | 'flagged' | 'positive' | 'negative'>('all');
  const [loading, setLoading] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initialProductId) setSelectedId(initialProductId);
  }, [initialProductId]);

  useEffect(() => {
    if (!selectedId) return;
    let alive = true;
    setLoading(true);
    setError(null);
    fetchReviewAnalysis(selectedId)
      .then((res) => {
        if (!alive) return;
        setProduct(res.product);
        setAnalysis(res.analysis);
      })
      .catch((err) => {
        if (alive) setError(err instanceof Error ? err.message : 'Unable to load review analysis.');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [selectedId, reviewsVersion]);

  const handleRunAiAnalysis = async () => {
    if (!selectedId || analyzing) return;
    setAnalyzing(true);
    setError(null);
    try {
      const res = await analyzeReviewsWithAiApi(selectedId);
      setProduct(res.product);
      setAnalysis(res.analysis);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Review analysis failed.');
    } finally {
      setAnalyzing(false);
    }
  };

  const sentimentData = analysis
    ? [
        { name: 'Positive', value: analysis.positivePct, color: '#0F766E' },
        { name: 'Neutral', value: analysis.neutralPct, color: '#64748B' },
        { name: 'Negative', value: analysis.negativePct, color: '#B91C1C' },
      ]
    : [];

  const filteredReviews = (analysis?.reviews ?? []).filter((r) => {
    if (filter === 'flagged') return r.isFlaggedSuspicious;
    if (filter === 'positive') return r.sentimentLabel === 'positive';
    if (filter === 'negative') return r.sentimentLabel === 'negative';
    return true;
  });

  const severityTextClass = (sev: 'low' | 'medium' | 'high') =>
    sev === 'high' ? 'text-[#B91C1C]' : sev === 'medium' ? 'text-[#B45309]' : 'text-[#78350F]';

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 pb-20 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0F172A]">
            Review Analysis Dashboard
          </h1>
          <p className="text-sm text-[#475569] mt-0.5">
            Aspect-level sentiment, verified buyer evidence quotes, and structured anomaly indicators.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedId}
            onChange={(e) => setSelectedId(e.target.value)}
            aria-label="Select product for review analysis"
            className="bg-white border border-[#E2E8F0] rounded-lg px-3.5 py-2 text-sm text-[#0F172A] max-w-xs"
          >
            {allProducts.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({formatINR(p.priceInr)})
              </option>
            ))}
          </select>
          <button
            onClick={() => onOpenAddReview(selectedId)}
            className="px-3.5 py-2 text-xs font-medium text-[#0F172A] bg-white border border-[#E2E8F0] hover:border-[#0F766E] rounded-lg flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <MessageSquarePlus className="w-4 h-4 text-[#0F766E]" />
            Add Review
          </button>
          <button
            onClick={() => void handleRunAiAnalysis()}
            disabled={analyzing || loading}
            className="px-4 py-2 text-xs font-medium text-white bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-50 rounded-lg flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${analyzing ? 'animate-spin' : ''}`} />
            {analyzing ? 'Analyzing...' : 'Run NLP Analysis'}
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-sm text-[#B91C1C]">
          {error}
        </div>
      )}

      {loading || !analysis || !product ? (
        <div className="space-y-4 animate-pulse">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-24 bg-white border border-[#E2E8F0] rounded-xl" />
            ))}
          </div>
          <div className="h-64 bg-white border border-[#E2E8F0] rounded-xl" />
        </div>
      ) : (
        <>
          {/* Sample Confidence Banner */}
          {analysis.confidenceNote && (
            <div
              className={`rounded-xl px-4 py-3 text-xs flex items-start gap-2 border ${
                analysis.sampleConfidence === 'low'
                  ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]'
                  : 'bg-[#F8FAFC] border-[#E2E8F0] text-[#475569]'
              }`}
            >
              {analysis.sampleConfidence === 'low' ? (
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <ShieldCheck className="w-4 h-4 text-[#0F766E] shrink-0 mt-0.5" />
              )}
              <div className="space-y-0.5">
                <p className="font-medium">{analysis.confidenceNote}</p>
                <p className="text-[11px] opacity-90">
                  {analysis.sentimentSummaryLabel} · {analysis.authenticitySummaryLabel}
                </p>
              </div>
            </div>
          )}

          {/* KPI Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 border border-[#E2E8F0] bg-white rounded-xl divide-y lg:divide-y-0 divide-x divide-[#E2E8F0]">
            <div className="p-5">
              <p className="text-xs text-[#64748B]">Buyer Sentiment (Text Tone)</p>
              <p className="font-mono text-2xl font-semibold text-[#0F172A] tabular-nums mt-1">
                {analysis.positivePct}% <span className="text-sm font-normal text-[#64748B]">positive</span>
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-[#64748B]">Authenticity Pattern Score</p>
              <p className="font-mono text-2xl font-semibold text-[#0F766E] tabular-nums mt-1">
                {analysis.integrityScore} <span className="text-sm font-normal text-[#64748B]">/ 100</span>
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-[#64748B]">Flagged Pattern Indicators</p>
              <p className={`font-mono text-2xl font-semibold tabular-nums mt-1 ${analysis.flaggedCount > 0 ? 'text-[#B45309]' : 'text-[#15803D]'}`}>
                {analysis.flaggedCount} <span className="text-sm font-normal text-[#64748B]">/ {analysis.totalReviews}</span>
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-[#64748B]">Review Sample Size</p>
              <p className="font-mono text-2xl font-semibold text-[#0F172A] tabular-nums mt-1">
                n = {analysis.totalReviews}
              </p>
            </div>
          </div>

          {/* NLP Summary + Verified Evidence Quotes + Sentiment Chart */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 bg-white border border-[#E2E8F0] rounded-xl p-6 space-y-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <button
                  onClick={() => onInspectProduct(product)}
                  className="font-display text-lg font-bold text-[#0F172A] hover:text-[#0F766E] text-left cursor-pointer"
                >
                  {product.name}
                </button>
                <span className="text-xs text-[#64748B]">
                  {analysis.analyzedBy === 'gemini' ? 'Gemini NLP Summary' : 'Extractive NLP & Anomaly Check'}
                </span>
              </div>
              <p className="text-sm text-[#475569] leading-relaxed">{analysis.summaryText}</p>

              {/* Verified Buyer Evidence Quotes */}
              {(analysis.evidenceHighlights?.positiveQuote || analysis.evidenceHighlights?.negativeQuote) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                  {analysis.evidenceHighlights.positiveQuote && (
                    <div className="p-3.5 rounded-lg bg-[#F0FDFA]/70 border border-[#CCFBF1] space-y-1">
                      <p className="text-[11px] font-semibold text-[#0F766E]">Top Positive Evidence</p>
                      <p className="text-xs text-[#0F172A] italic leading-relaxed">
                        &ldquo;{analysis.evidenceHighlights.positiveQuote.quote}&rdquo;
                      </p>
                      <p className="text-[11px] text-[#64748B]">
                        — {analysis.evidenceHighlights.positiveQuote.reviewerName} · {analysis.evidenceHighlights.positiveQuote.rating}/5 verified
                      </p>
                    </div>
                  )}
                  {analysis.evidenceHighlights.negativeQuote && (
                    <div className="p-3.5 rounded-lg bg-[#FFFBEB]/70 border border-[#FDE68A] space-y-1">
                      <p className="text-[11px] font-semibold text-[#92400E]">Key Caveat Mentioned</p>
                      <p className="text-xs text-[#0F172A] italic leading-relaxed">
                        &ldquo;{analysis.evidenceHighlights.negativeQuote.quote}&rdquo;
                      </p>
                      <p className="text-[11px] text-[#64748B]">
                        — {analysis.evidenceHighlights.negativeQuote.reviewerName} · {analysis.evidenceHighlights.negativeQuote.rating}/5 verified
                      </p>
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-4 border-t border-[#F1F5F9]">
                <div>
                  <h3 className="text-xs font-semibold text-[#15803D] mb-2">Frequently Appreciated</h3>
                  <ul className="space-y-1.5 text-sm text-[#0F172A] list-disc pl-4">
                    {analysis.topPros.map((pro, i) => (
                      <li key={i}>{pro}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h3 className="text-xs font-semibold text-[#B45309] mb-2">Common Complaints</h3>
                  <ul className="space-y-1.5 text-sm text-[#0F172A] list-disc pl-4">
                    {analysis.topCons.map((con, i) => (
                      <li key={i}>{con}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>

            {/* Sentiment Distribution Chart */}
            <div className="lg:col-span-5 bg-white border border-[#E2E8F0] rounded-xl p-6 flex flex-col">
              <h2 className="font-display text-base font-semibold text-[#0F172A]">
                Text Sentiment Distribution (%)
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5 mb-4">
                Classified strictly from written review text, independent of star rating.
              </p>
              <div className="h-52 w-full mt-auto">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={sentimentData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#475569' }} axisLine={false} tickLine={false} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                    <Tooltip formatter={(v: unknown) => [`${v}%`, 'Share']} />
                    <Bar dataKey="value" radius={[6, 6, 0, 0]} maxBarSize={56}>
                      {sentimentData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Aspect-Level Sentiment Breakdown */}
          {analysis.aspectSentiments && analysis.aspectSentiments.length > 0 && (
            <section className="bg-white border border-[#E2E8F0] rounded-xl p-6">
              <div className="mb-4">
                <h2 className="font-display text-base font-semibold text-[#0F172A]">
                  Aspect-Level Buyer Sentiment
                </h2>
                <p className="text-xs text-[#64748B] mt-0.5">
                  Sentence-level sentiment scored across non-flagged reviews for key hardware attributes.
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-4">
                {analysis.aspectSentiments.map((aspect) => {
                  const hasData = aspect.mentions > 0;
                  const barColor = !hasData
                    ? 'bg-[#E2E8F0]'
                    : aspect.score >= 70
                      ? 'bg-[#0F766E]'
                      : aspect.score >= 45
                        ? 'bg-[#B45309]'
                        : 'bg-[#B91C1C]';

                  return (
                    <div key={aspect.aspect} className="space-y-1.5">
                      <div className="flex items-baseline justify-between text-xs">
                        <span className="font-medium text-[#0F172A]">{aspect.aspect}</span>
                        <span className="font-mono text-[#475569] tabular-nums">
                          {hasData ? `${aspect.score}/100` : 'No mentions'}
                        </span>
                      </div>
                      <div className="h-2 bg-[#F1F5F9] rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                          style={{ width: hasData ? `${aspect.score}%` : '0%' }}
                        />
                      </div>
                      <p className="text-[11px] text-[#64748B]">
                        {hasData
                          ? `n = ${aspect.mentions} review${aspect.mentions === 1 ? '' : 's'} (${aspect.sampleConfidence} sample) · ${aspect.positiveCount} pos · ${aspect.neutralCount} neu · ${aspect.negativeCount} neg`
                          : 'n = 0 — not referenced in current curated sample'}
                      </p>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Star Histogram + Suspicious Indicators Notice */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 bg-white border border-[#E2E8F0] rounded-xl p-6">
              <h2 className="font-display text-base font-semibold text-[#0F172A]">
                Star Rating Histogram
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5 mb-4">
                Count of ratings by star level across this product&apos;s analyzed sample.
              </p>
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={analysis.ratingDistribution.map((d) => ({ ...d, label: `${d.rating}★` }))}
                    margin={{ top: 8, right: 8, left: -20, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#475569' }} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                    <Tooltip />
                    <Bar dataKey="count" fill="#0F766E" radius={[6, 6, 0, 0]} maxBarSize={44} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="lg:col-span-7 bg-[#FFFBEB] border border-[#FDE68A] rounded-xl p-6 flex flex-col justify-center gap-3">
              <div className="flex items-center gap-2 text-[#92400E]">
                {analysis.flaggedCount > 0 ? (
                  <AlertTriangle className="w-5 h-5 shrink-0" />
                ) : (
                  <ShieldCheck className="w-5 h-5 text-[#15803D] shrink-0" />
                )}
                <h2 className="font-display text-base font-semibold">
                  Suspicious Review Pattern Check
                </h2>
              </div>
              <p className="text-sm text-[#78350F] leading-relaxed">
                {analysis.suspiciousSummary}
              </p>
              <p className="text-xs text-[#92400E]">
                Signals inspected: duplicate text similarity (Jaccard ≥ 0.58 with overlap %), same-day unverified rating bursts, star-vs-text sentiment mismatch, and short generic promotional phrasing.
              </p>
            </div>
          </div>

          {/* Individual Review Inspector */}
          <section className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-base font-semibold text-[#0F172A]">
                Customer Reviews ({filteredReviews.length})
              </h2>
              <div className="flex items-center gap-1 p-1 bg-[#F1F5F9] rounded-lg">
                {([
                  ['all', 'All'],
                  ['flagged', `Flagged (${analysis.flaggedCount})`],
                  ['positive', 'Positive'],
                  ['negative', 'Negative'],
                ] as const).map(([id, label]) => (
                  <button
                    key={id}
                    onClick={() => setFilter(id)}
                    className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      filter === id ? 'bg-white text-[#0F172A] shadow-xs' : 'text-[#64748B] hover:text-[#0F172A]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {filteredReviews.length === 0 ? (
              <div className="p-10 text-center text-sm text-[#64748B]">
                No reviews match this filter.
              </div>
            ) : (
              <div className="divide-y divide-[#F1F5F9]">
                {filteredReviews.map((review) => (
                  <article key={review.id} className="p-5 sm:px-6 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 text-xs text-[#64748B]">
                        <span className="font-medium text-[#0F172A]">{review.reviewerName}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums inline-flex items-center gap-0.5 text-[#0F172A]">
                          <Star className="w-3.5 h-3.5 fill-[#0F766E] text-[#0F766E]" />
                          {review.rating}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{review.verifiedPurchase ? 'Verified purchase' : 'Unverified review'}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{review.reviewDate}</span>
                      </div>
                      <span
                        className={`text-xs font-medium ${
                          review.sentimentLabel === 'positive'
                            ? 'text-[#15803D]'
                            : review.sentimentLabel === 'negative'
                              ? 'text-[#B91C1C]'
                              : 'text-[#64748B]'
                        }`}
                      >
                        Text sentiment: {review.sentimentLabel ?? 'neutral'} ({review.sentimentScore ?? 0})
                      </span>
                    </div>

                    <h3 className="text-sm font-semibold text-[#0F172A]">{review.title}</h3>
                    <p className="text-sm text-[#475569] leading-relaxed">{review.body}</p>

                    {review.isFlaggedSuspicious && review.flaggedSignals && review.flaggedSignals.length > 0 ? (
                      <div className="pt-2 flex flex-col gap-1 text-xs">
                        {review.flaggedSignals.map((sig, idx) => (
                          <p key={idx} className={`flex items-center gap-1.5 ${severityTextClass(sig.severity)}`}>
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              <span className="font-semibold uppercase text-[10px] tracking-wide mr-1">
                                {sig.severity}
                              </span>
                              Possible indicator ({sig.type}): {sig.detail}
                            </span>
                          </p>
                        ))}
                      </div>
                    ) : review.isFlaggedSuspicious && review.suspiciousReasons?.length ? (
                      <div className="pt-2 flex flex-col gap-1 text-xs text-[#92400E]">
                        {review.suspiciousReasons.map((reason, idx) => (
                          <p key={idx} className="flex items-center gap-1.5">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            <span>Possible indicator: {reason}</span>
                          </p>
                        ))}
                      </div>
                    ) : null}
                  </article>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
