import test from 'node:test';
import assert from 'node:assert/strict';
import { loadCatalogStore } from '../data/catalogRepository.ts';
import {
  compareProducts,
  computeValueScore,
  resolveWeights,
  scoreAndRankProducts,
} from '../engines/scoring.ts';
import {
  composeLocalAdvisorReply,
  computeTfidfScores,
  extractLocalContext,
} from '../engines/localNlp.ts';
import { estimateSentiment, runSuspiciousReviewAnalysis } from '../engines/suspiciousReviews.ts';
import type { ExtractedContext, ReviewAnalysis, ReviewItem } from '../../src/types.ts';

const EMPTY_CTX: ExtractedContext = {
  category: 'all',
  budgetMin: null,
  budgetMax: null,
  useCases: [],
  brands: [],
  priorities: [],
  minRamGb: null,
  searchQuery: '',
};

const store = loadCatalogStore();
const products = store.products.map((p) => ({ ...p }));
const analyses: Record<string, ReviewAnalysis> = {};
for (const p of products) {
  analyses[p.id] = runSuspiciousReviewAnalysis(p, store.reviewsByProduct[p.id] ?? []);
}
const laptops = products.filter((p) => p.category === 'laptop');
const phones = products.filter((p) => p.category === 'smartphone');
for (const p of products) {
  const peers = p.category === 'laptop' ? laptops : phones;
  const vb = computeValueScore(p, peers, analyses[p.id]);
  p.valueScore = vb.overall;
  p.valueBreakdown = vb;
}

test('catalog holds 36 devices (18 laptops + 18 smartphones) with non-live provenance', () => {
  assert.equal(products.length, 36);
  assert.equal(laptops.length, 18);
  assert.equal(phones.length, 18);
  for (const p of products) {
    assert.ok(p.priceStatus === 'curated' || p.priceStatus === 'updated');
  }
});

test('scoring weights always sum strictly to 1.00 and elevate use-case to 35%', () => {
  const withUse = resolveWeights({ useCases: ['coding', 'gaming'] });
  assert.equal(withUse.useCaseMatch, 0.35);
  assert.equal(
    Number((withUse.specFit + withUse.budgetValue + withUse.useCaseMatch + withUse.reviewTrust + withUse.brandMatch).toFixed(4)),
    1
  );

  const balanced = resolveWeights({ useCases: [] });
  assert.equal(
    Number((balanced.specFit + balanced.budgetValue + balanced.useCaseMatch + balanced.reviewTrust + balanced.brandMatch).toFixed(4)),
    1
  );
});

test('Match Score strictly equals weighted sum of visible 5 factors (zero hidden bonus)', () => {
  const ctx = extractLocalContext('Best laptop under 75k for B.Tech coding and light gaming', EMPTY_CTX);
  const tfidf = computeTfidfScores('Best laptop under 75k for B.Tech coding and light gaming', laptops);
  const ranked = scoreAndRankProducts(products, analyses, ctx, tfidf);
  assert.ok(ranked.ranked.length > 0);
  for (const p of ranked.ranked) {
    const bd = p.matchBreakdown;
    assert.ok(bd);
    const w = bd.weights;
    const expected = Math.max(
      0,
      Math.min(
        100,
        Math.round(
          bd.specFit * w.specFit +
            bd.budgetValue * w.budgetValue +
            bd.useCaseMatch * w.useCaseMatch +
            bd.reviewTrust * w.reviewTrust +
            bd.brandMatch * w.brandMatch
        )
      )
    );
    assert.equal(bd.total, expected);
    assert.equal(p.matchScore, expected);
  }
});

test('mixed laptop + smartphone queries are split into separate category buckets', () => {
  const ctx = extractLocalContext('Best laptop and smartphone under 1 lakh for student', EMPTY_CTX);
  assert.equal(ctx.category, 'all');
  assert.equal(ctx.splitCategories, true);

  const ranked = scoreAndRankProducts(products, analyses, ctx);
  assert.equal(ranked.isMixedCategory, true);
  assert.ok(ranked.byCategory?.laptops.ranked.every((p) => p.category === 'laptop'));
  assert.ok(ranked.byCategory?.smartphones.ranked.every((p) => p.category === 'smartphone'));

  const composed = composeLocalAdvisorReply({
    message: 'Best laptop and smartphone under 1 lakh for student',
    context: ctx,
    rankedResult: ranked,
    analyses,
  });
  assert.match(composed.reply, /Laptops/i);
  assert.match(composed.reply, /Smartphones/i);
});

test('mixed-category comparison disables misleading cross-category winner badges', () => {
  const res = compareProducts([laptops[0], phones[0]], analyses);
  assert.equal(res.isMixedCategory, true);
  assert.equal(res.bestMatchId, null);
  assert.ok(res.mixedCategoryNotice);
  assert.ok(res.rows.every((r) => r.values.every((v) => v.isWinner === false)));
});

test('localNlp detects reversed budget ranges, relative deltas, and impossible RTX caps', () => {
  const reversed = extractLocalContext('Laptop between 90k and 40k', EMPTY_CTX);
  assert.equal(reversed.budgetMin, 40000);
  assert.equal(reversed.budgetMax, 90000);
  assert.ok(reversed.budgetConflict);

  const stretched = extractLocalContext('stretch by 10k', { ...EMPTY_CTX, category: 'laptop', budgetMax: 75000 });
  assert.equal(stretched.budgetMax, 85000);

  const impossible = extractLocalContext('RTX gaming laptop under 25k', EMPTY_CTX);
  assert.ok(impossible.budgetConflict);
});

test('negation sentiment and duplicate/mismatch anomaly indicators work accurately', () => {
  const neg = estimateSentiment('Display is not good and battery is slow');
  assert.equal(neg.label, 'negative');

  const sampleProduct = laptops[0];
  const synthetic: ReviewItem[] = [
    {
      id: 'r1',
      productId: sampleProduct.id,
      reviewerName: 'A',
      rating: 5,
      title: 'Great screen',
      body: 'Terrible battery heating lag awful experience',
      verifiedPurchase: false,
      reviewDate: '2026-12-01',
    },
    {
      id: 'r2',
      productId: sampleProduct.id,
      reviewerName: 'B',
      rating: 5,
      title: 'Awesome product',
      body: 'Crisp display awesome product super fast delivery must buy right now',
      verifiedPurchase: false,
      reviewDate: '2026-12-02',
    },
    {
      id: 'r3',
      productId: sampleProduct.id,
      reviewerName: 'C',
      rating: 5,
      title: 'Awesome product',
      body: 'Crisp display awesome product super fast delivery must buy right now',
      verifiedPurchase: false,
      reviewDate: '2026-12-02',
    },
  ];

  const out = runSuspiciousReviewAnalysis(sampleProduct, synthetic);
  assert.equal(out.sampleConfidence, 'low');
  assert.ok(out.flaggedCount >= 2);
  assert.ok(out.reviews[0].flaggedSignals?.some((s) => s.type === 'mismatch'));
  assert.ok(out.reviews[1].flaggedSignals?.some((s) => s.type === 'duplicate'));
  assert.ok(out.aspectSentiments.every((a) => typeof a.mentions === 'number' && typeof a.sampleConfidence === 'string'));
});
