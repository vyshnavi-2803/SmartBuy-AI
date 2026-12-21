import type {
  AspectSentiment,
  FlaggedSignal,
  Product,
  ReviewAnalysis,
  ReviewItem,
  SampleConfidence,
} from '../../src/types.ts';

const POSITIVE_WORDS = new Set([
  'great', 'good', 'smooth', 'fast', 'crisp', 'vivid', 'solid', 'reliable', 'excellent',
  'superb', 'love', 'awesome', 'amazing', 'clean', 'quiet', 'comfortable', 'worth',
  'responsive', 'stable', 'balanced', 'future-ready', 'recommended', 'best', 'fluid',
  'silky', 'snappy', 'bright', 'instant', 'favorite', 'dependable', 'impressive', 'ideal',
  'sharp', 'stunning', 'punchy', 'effortless', 'cool', 'durable', 'fantastic', 'accurate',
  'long-lasting', 'spacious', 'minimal', 'premium', 'lightweight', 'compact', 'clear',
]);

const NEGATIVE_WORDS = new Set([
  'terrible', 'awful', 'pathetic', 'bad', 'worst', 'defective', 'regret', 'disappointment',
  'issue', 'issues', 'flickering', 'heating', 'heats', 'warm', 'drains', 'slow', 'lag',
  'bulky', 'noise', 'noisy', 'annoyances', 'weak', 'poor', 'soften', 'average', 'dim',
  'uncomfortably', 'broken', 'drain', 'expensive', 'overheating', 'bloat', 'bloatware',
  'mediocre', 'heavy', 'throttles', 'throttle', 'loud', 'crack', 'flimsy', 'stutter',
  'drops', 'disappointing', 'mushy', 'grainy', 'muddy', 'overpriced', 'plastic', 'short',
]);

const PROMO_WORDS = ['must buy', 'best ever', 'super fast delivery', 'totally value', 'awesome product', 'right now', 'buy immediately', '10/10 must'];

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'this', 'that', 'from', 'have', 'was', 'are', 'but',
  'not', 'has', 'its', 'you', 'your', 'very', 'just', 'into', 'than', 'then', 'about',
]);

function tokenize(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length > 2 && !STOP_WORDS.has(t))
  );
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const token of a) {
    if (b.has(token)) intersection += 1;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

function aspectConfidence(mentions: number): SampleConfidence {
  if (mentions === 0) return 'none';
  if (mentions < 3) return 'low';
  if (mentions < 6) return 'moderate';
  return 'good';
}

export function estimateSentiment(text: string): { label: 'positive' | 'neutral' | 'negative'; score: number } {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  let pos = 0;
  let neg = 0;
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const prev = i > 0 ? words[i - 1] : '';
    const negated = prev === 'not' || prev === 'no' || prev === 'never' || prev === 'hardly';
    if (POSITIVE_WORDS.has(w)) {
      if (negated) neg += 1;
      else pos += 1;
    } else if (NEGATIVE_WORDS.has(w)) {
      if (negated) pos += 0.5;
      else neg += 1;
    }
  }

  const raw = pos + neg === 0 ? 0 : (pos - neg) / (pos + neg);
  const score = Math.max(-1, Math.min(1, Number(raw.toFixed(2))));
  if (score >= 0.22) return { label: 'positive', score };
  if (score <= -0.22) return { label: 'negative', score };
  return { label: 'neutral', score };
}

function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.replace(/[.!?]+$/, '').trim())
    .filter((s) => s.length >= 18 && s.length <= 210);
}

function computeAspectSentiments(reviews: ReviewItem[], product: Product): AspectSentiment[] {
  const isLaptop = product.category === 'laptop';
  const aspects: Array<{ name: string; regex: RegExp }> = [
    { name: 'Display', regex: /\b(display|screen|oled|amoled|poled|ips|brightness|nits|hz|sunlight|panel|color|colour|sharp|crisp)\b/i },
    { name: 'Battery', regex: /\b(battery|backup|endurance|charge|charging|mah|wh|hours|screen-on|adapter|brick|drain)\b/i },
    { name: 'Performance', regex: /\b(performance|speed|fast|snappy|smooth|lag|stutter|multitask|ram|ssd|cpu|processor|coding|docker|compile|render|gaming|fps)\b/i },
    {
      name: isLaptop ? 'Graphics / GPU' : 'Camera',
      regex: isLaptop
        ? /\b(gpu|rtx|graphics|cuda|blender|video edit|premiere|gaming|valorant|fps|ray tracing|arc|radeon)\b/i
        : /\b(camera|photo|portrait|zoom|telephoto|selfie|night|low-light|video|4k|ois|zeiss|leica|shot|shots)\b/i,
    },
    { name: 'Thermals', regex: /\b(heat|heats|heating|warm|hot|thermal|thermals|fan|fans|noise|noisy|cool|quiet|throttle)\b/i },
    { name: 'Build & Warranty', regex: /\b(build|chassis|aluminum|metal|plastic|weight|heavy|light|compact|hinge|keyboard|trackpad|speaker|speakers|warranty|support|service|durable|bloat|software)\b/i },
  ];

  const clean = reviews.filter((r) => !r.isFlaggedSuspicious);
  const pool = clean.length >= 3 ? clean : reviews;

  const results: AspectSentiment[] = [];
  for (const aspect of aspects) {
    let positiveCount = 0;
    let neutralCount = 0;
    let negativeCount = 0;

    for (const r of pool) {
      const fullText = `${r.title}. ${r.body}`;
      const matchedSentences = splitSentences(fullText).filter((s) => aspect.regex.test(s));
      if (matchedSentences.length === 0) continue;

      const avgSent = matchedSentences.reduce((sum, s) => sum + estimateSentiment(s).score, 0) / matchedSentences.length;
      if (avgSent >= 0.18 || (avgSent >= 0 && r.rating >= 4 && !/warm|heat|drain|noisy|dim|bloat|slow|weak|bulky|soften/i.test(matchedSentences.join(' ')))) {
        positiveCount += 1;
      } else if (avgSent <= -0.18 || /overheat|drain|terrible|worst|defective|noisy|dim|bloat/i.test(matchedSentences.join(' '))) {
        negativeCount += 1;
      } else {
        neutralCount += 1;
      }
    }

    const mentions = positiveCount + neutralCount + negativeCount;
    const score = mentions === 0
      ? 0
      : Math.max(10, Math.min(98, Math.round(((positiveCount + neutralCount * 0.5) / mentions) * 100)));

    results.push({
      aspect: aspect.name,
      mentions,
      positiveCount,
      neutralCount,
      negativeCount,
      score,
      sampleConfidence: aspectConfidence(mentions),
    });
  }

  return results;
}

function extractEvidenceHighlights(reviews: ReviewItem[]): {
  positiveQuote?: { reviewerName: string; rating: number; quote: string };
  negativeQuote?: { reviewerName: string; rating: number; quote: string };
} {
  const verifiedClean = reviews.filter((r) => !r.isFlaggedSuspicious && r.verifiedPurchase);
  const pool = verifiedClean.length >= 2 ? verifiedClean : reviews.filter((r) => !r.isFlaggedSuspicious);

  const candidates = pool.flatMap((r) =>
    splitSentences(r.body)
      .filter((s) => s.length >= 26 && s.length <= 170)
      .map((quote) => ({
        reviewerName: r.reviewerName,
        rating: r.rating,
        quote,
        score: estimateSentiment(quote).score,
      }))
  );

  const bestPos = [...candidates].filter((c) => c.score > 0.15).sort((a, b) => b.score - a.score || b.rating - a.rating)[0];
  const bestNeg = [...candidates].filter((c) => c.score < -0.1).sort((a, b) => a.score - b.score || a.rating - b.rating)[0];

  return {
    positiveQuote: bestPos ? { reviewerName: bestPos.reviewerName, rating: bestPos.rating, quote: bestPos.quote } : undefined,
    negativeQuote: bestNeg ? { reviewerName: bestNeg.reviewerName, rating: bestNeg.rating, quote: bestNeg.quote } : undefined,
  };
}

function extractThemes(reviews: ReviewItem[], product: Product): { pros: string[]; cons: string[] } {
  const isLaptop = product.category === 'laptop';
  const corpus = reviews
    .filter((r) => !r.isFlaggedSuspicious)
    .map((r) => `${r.title} ${r.body}`.toLowerCase())
    .join(' ');

  const proCandidates: Array<[RegExp, string]> = isLaptop
    ? [
        [/display|screen|oled|crisp|ips/, `${product.specs.displaySpec} praised for sharpness`],
        [/keyboard|trackpad|typing/, 'Comfortable keyboard and accurate trackpad'],
        [/battery|endurance|hours/, `Reliable battery endurance (~${product.specs.batteryHoursEst} hrs est.)`],
        [/multitask|vs code|docker|python|smooth|fast/, `Smooth multitasking with ${product.specs.ramGb}GB RAM`],
        [/build|quiet|design|portable|weight/, `Solid ${product.specs.weightKg}kg portable build`],
        [/warranty|support|safe/, `${product.warrantyMonths}-month warranty peace of mind`],
      ]
    : [
        [/display|amoled|poled|hz|sun|smooth/, `Bright ${product.specs.refreshRateHz}Hz screen visible outdoors`],
        [/battery|mah|charge|morning|day/, `Strong battery life (${product.specs.batterySpec.split(',')[0]})`],
        [/camera|portrait|daylight|shot|color/, 'Clean daylight camera output with natural tones'],
        [/5g|reception|call|jio|wifi/, 'Stable 5G connectivity and clear call quality'],
        [/snappy|stutter|smooth|performance/, `Fast everyday speed via ${product.specs.processor}`],
        [/build|hand|comfort|weight|speaker/, 'Comfortable ergonomics and loud stereo speakers'],
      ];

  const conCandidates: Array<[RegExp, string]> = isLaptop
    ? [
        [/warm|fan|noise|heat/, 'Runs noticeably warm with audible fan under heavy load'],
        [/webcam|dim/, 'Webcam struggles in low-light rooms'],
        [/speaker|bass/, 'Built-in speakers lack deep bass'],
        [/charger|brick|bulky/, 'Power adapter adds weight in travel backpacks'],
        [/battery drops|drains quicker/, 'Battery dips faster during continuous video calls'],
      ]
    : [
        [/heat|warm|gaming session/, 'Frame warms up during extended gaming or 4K video'],
        [/pre-installed|bloat|software annoyances/, 'Some pre-installed apps need manual cleanup'],
        [/night zoom|soften/, 'Low-light zoom shots lose fine detail'],
        [/auto-dim/, 'Peak brightness can dim during sustained load'],
      ];

  const pros = proCandidates.filter(([rx]) => rx.test(corpus)).map(([, label]) => label).slice(0, 4);
  const cons = conCandidates.filter(([rx]) => rx.test(corpus)).map(([, label]) => label).slice(0, 3);

  return {
    pros: pros.length > 0 ? pros : ['Well-balanced hardware specs for its INR tier'],
    cons: cons.length > 0 ? cons : ['Minor trade-offs typical of this price segment'],
  };
}

/**
 * Runs deterministic anomaly detection + lexicon/aspect sentiment scoring.
 * Strictly distinguishes review SENTIMENT (text tone) from AUTHENTICITY (pattern checks),
 * flags small sample sizes explicitly, and never declares reviews "fake".
 */
export function runSuspiciousReviewAnalysis(product: Product, rawReviews: ReviewItem[]): ReviewAnalysis {
  const reviews: ReviewItem[] = rawReviews.map((r) => {
    const sentiment = r.sentimentLabel && r.sentimentScore !== undefined
      ? { label: r.sentimentLabel, score: r.sentimentScore }
      : estimateSentiment(`${r.title}. ${r.body}`);
    return {
      ...r,
      sentimentLabel: sentiment.label,
      sentimentScore: sentiment.score,
      isFlaggedSuspicious: false,
      suspiciousReasons: [],
      flaggedSignals: [],
    };
  });

  const tokenSets = reviews.map((r) => tokenize(`${r.title} ${r.body}`));
  const duplicateStats = new Map<string, { count: number; maxSim: number }>();

  for (let i = 0; i < reviews.length; i++) {
    for (let j = i + 1; j < reviews.length; j++) {
      const sim = jaccardSimilarity(tokenSets[i], tokenSets[j]);
      if (sim >= 0.58) {
        const pct = Math.round(sim * 100);
        const a = duplicateStats.get(reviews[i].id) ?? { count: 0, maxSim: 0 };
        duplicateStats.set(reviews[i].id, { count: a.count + 1, maxSim: Math.max(a.maxSim, pct) });
        const b = duplicateStats.get(reviews[j].id) ?? { count: 0, maxSim: 0 };
        duplicateStats.set(reviews[j].id, { count: b.count + 1, maxSim: Math.max(b.maxSim, pct) });
      }
    }
  }

  const dateRatingCounts = new Map<string, number>();
  for (const r of reviews) {
    const key = `${r.reviewDate}:${r.rating}`;
    dateRatingCounts.set(key, (dateRatingCounts.get(key) ?? 0) + 1);
  }

  for (const r of reviews) {
    const reasons: string[] = [];
    const signals: FlaggedSignal[] = [];
    const lowerBody = `${r.title} ${r.body}`.toLowerCase();

    const dup = duplicateStats.get(r.id);
    if (dup && dup.count > 0) {
      const detail = `Similar phrasing found in ${dup.count} other review(s) (up to ${dup.maxSim}% token overlap). Repetitive text is a possible indicator worth checking manually.`;
      reasons.push(detail);
      signals.push({
        type: 'duplicate',
        severity: dup.maxSim >= 80 ? 'high' : 'medium',
        detail,
        similarityPct: dup.maxSim,
      });
    }

    const burstCount = dateRatingCounts.get(`${r.reviewDate}:${r.rating}`) ?? 0;
    if (burstCount >= 3 && !r.verifiedPurchase) {
      const detail = `Part of a ${burstCount}-review unverified ${r.rating}-star cluster posted on ${r.reviewDate}. Unusual clustering may reflect a coordinated burst or launch-day wave.`;
      reasons.push(detail);
      signals.push({
        type: 'burst',
        severity: burstCount >= 4 ? 'high' : 'medium',
        detail,
        clusterSize: burstCount,
      });
    }

    if (r.rating >= 4 && r.sentimentLabel === 'negative') {
      const detail = `High numeric rating (${r.rating}/5) contrasts with negative written text tone. Could be accidental rating entry, sarcasm, or a mismatched review.`;
      reasons.push(detail);
      signals.push({ type: 'mismatch', severity: 'high', detail });
    } else if (r.rating <= 2 && r.sentimentLabel === 'positive') {
      const detail = `Low numeric rating (${r.rating}/5) contrasts with positive written text tone. Could be accidental rating entry or mixed context.`;
      reasons.push(detail);
      signals.push({ type: 'mismatch', severity: 'high', detail });
    }

    const wordCount = lowerBody.trim().split(/\s+/).filter(Boolean).length;
    const promoHits = PROMO_WORDS.filter((phrase) => lowerBody.includes(phrase)).length;
    if (!r.verifiedPurchase && (wordCount <= 12 || promoHits >= 2)) {
      const detail = 'Unverified short or generic promotional phrasing without concrete hardware details.';
      reasons.push(detail);
      signals.push({ type: 'promo', severity: promoHits >= 2 ? 'medium' : 'low', detail });
    }

    if (reasons.length > 0) {
      r.isFlaggedSuspicious = true;
      r.suspiciousReasons = reasons;
      r.flaggedSignals = signals;
    }
  }

  const total = reviews.length;
  const denom = total || 1;
  const posCount = reviews.filter((r) => r.sentimentLabel === 'positive').length;
  const neuCount = reviews.filter((r) => r.sentimentLabel === 'neutral').length;
  const negCount = reviews.filter((r) => r.sentimentLabel === 'negative').length;
  const flaggedCount = reviews.filter((r) => r.isFlaggedSuspicious).length;

  const positivePct = total === 0 ? 0 : Math.round((posCount / denom) * 100);
  const neutralPct = total === 0 ? 0 : Math.round((neuCount / denom) * 100);
  const negativePct = total === 0 ? 0 : Math.max(0, 100 - positivePct - neutralPct);

  const weightedPenalty = reviews.reduce((sum, r) => {
    if (!r.flaggedSignals?.length) return sum;
    const worst = r.flaggedSignals.some((s) => s.severity === 'high') ? 1.25 : r.flaggedSignals.some((s) => s.severity === 'medium') ? 0.9 : 0.6;
    return sum + worst;
  }, 0);
  const integrityScore = total === 0
    ? 85
    : Math.max(42, Math.min(98, Math.round(97 - (weightedPenalty / denom) * 95)));

  const avgRating = total === 0
    ? product.avgRating
    : Number((reviews.reduce((s, r) => s + r.rating, 0) / denom).toFixed(1));
  const { pros, cons } = extractThemes(reviews, product);
  const aspectSentiments = computeAspectSentiments(reviews, product);
  const evidenceHighlights = extractEvidenceHighlights(reviews);

  const sampleConfidence: 'low' | 'moderate' | 'good' = total < 5 ? 'low' : total < 10 ? 'moderate' : 'good';
  const confidenceNote =
    sampleConfidence === 'low'
      ? `Low sample confidence (n = ${total} review${total === 1 ? '' : 's'}): treat sentiment and pattern indicators as preliminary only—too few reviews for firm conclusions.`
      : sampleConfidence === 'moderate'
        ? `Moderate sample confidence (n = ${total} reviews): useful directional signal, though individual aspect counts may still be small.`
        : `Good sample coverage (n = ${total} reviews): sentiment trends are reasonably representative for this curated dataset.`;

  const sentimentSummaryLabel = total === 0
    ? 'No text sentiment data yet'
    : `Buyer Sentiment (text tone only): ${positivePct}% positive · ${neutralPct}% neutral · ${negativePct}% negative (n = ${total})`;

  const authenticitySummaryLabel = total === 0
    ? 'Authenticity Indicators: No reviews available to scan'
    : `Authenticity Check (pattern indicators, not proof): ${integrityScore}/100 integrity · ${flaggedCount}/${total} review(s) flagged`;

  const ratingDistribution = [5, 4, 3, 2, 1].map((rating) => {
    const bucket = reviews.filter((r) => r.rating === rating);
    const avgSent = bucket.length > 0
      ? Number((bucket.reduce((s, r) => s + (r.sentimentScore ?? 0), 0) / bucket.length).toFixed(2))
      : 0;
    return { rating, count: bucket.length, avgSentiment: avgSent };
  });

  const suspiciousSummary = total === 0
    ? 'No customer reviews are currently loaded to check for pattern anomalies.'
    : flaggedCount === 0
      ? `No strong duplicate, burst, or rating-mismatch indicators were found across n = ${total} reviews. Automated checks cannot guarantee every review is genuine.`
      : `${flaggedCount} of ${total} reviews show automated anomaly indicators (repetitive phrasing, unverified rating bursts, or star-vs-text mismatch). These are signals for manual inspection—never conclusive proof that a review is fake.`;

  const strongestAspect = [...aspectSentiments]
    .filter((a) => a.mentions >= (sampleConfidence === 'low' ? 1 : 2))
    .sort((a, b) => b.score - a.score)[0];
  const watchAspect = [...aspectSentiments]
    .filter((a) => a.mentions >= 1 && a.negativeCount > 0)
    .sort((a, b) => a.score - b.score)[0];

  const summaryText = total === 0
    ? `No customer reviews are currently loaded for the ${product.name}. Use Catalog Manager to add reviews for live sentiment and anomaly scanning.`
    : sampleConfidence === 'low'
      ? `Preliminary summary from only ${total} review${total === 1 ? '' : 's'} for the ${product.name} (${positivePct}% positive text tone). More reviews are needed before drawing firm conclusions; early feedback notes ${pros[0]?.toLowerCase() ?? 'hardware balance'}.`
      : `Across n = ${total} curated reviews for the ${product.name}, ${positivePct}% express positive written sentiment${strongestAspect ? ` (strongest on ${strongestAspect.aspect} at ${strongestAspect.score}/100, n = ${strongestAspect.mentions})` : ''}. Buyers frequently highlight ${pros[0]?.toLowerCase() ?? 'hardware balance'}. ${watchAspect ? `Caveats noted on ${watchAspect.aspect.toLowerCase()} (${watchAspect.negativeCount} negative of n = ${watchAspect.mentions}).` : `Main caveat: ${cons[0]?.toLowerCase() ?? 'minor segment trade-offs'}.`}`;

  return {
    productId: product.id,
    totalReviews: total,
    avgRating,
    positivePct,
    neutralPct,
    negativePct,
    summaryText,
    topPros: pros,
    topCons: cons,
    integrityScore,
    flaggedCount,
    suspiciousSummary,
    sampleConfidence,
    confidenceNote,
    sentimentSummaryLabel,
    authenticitySummaryLabel,
    analyzedBy: 'algorithm',
    analyzedAt: new Date().toISOString(),
    aspectSentiments,
    evidenceHighlights,
    ratingDistribution,
    reviews,
  };
}
