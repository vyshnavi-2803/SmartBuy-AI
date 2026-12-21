import type {
  CategoryRecommendationBucket,
  ExtractedContext,
  Product,
  RankedRecommendations,
  ReviewAnalysis,
  ReviewItem,
} from '../../src/types.ts';
import { estimateSentiment } from './suspiciousReviews.ts';

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'this', 'that', 'from', 'have', 'was', 'are', 'but',
  'not', 'has', 'its', 'you', 'your', 'very', 'just', 'into', 'than', 'then', 'about',
  'need', 'want', 'best', 'good', 'looking', 'find', 'show', 'give', 'tell', 'what',
  'which', 'would', 'could', 'please', 'under', 'below', 'above', 'over', 'around',
  'also', 'some', 'more', 'great', 'nice', 'really', 'only', 'help', 'buy', 'recommend',
  'suggest', 'something', 'device', 'model',
]);

function normalizeTokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .map((t) => {
      if (t.length > 5 && t.endsWith('ing')) return t.slice(0, -3);
      if (t.length > 4 && t.endsWith('ed')) return t.slice(0, -2);
      if (t.length > 4 && t.endsWith('s') && !t.endsWith('ss')) return t.slice(0, -1);
      return t;
    })
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

function buildProductDoc(p: Product): string {
  return [
    p.name,
    p.brand,
    p.category,
    p.tagline,
    p.specs.processor,
    `${p.specs.ramGb}gb ram`,
    `${p.specs.storageGb}gb ${p.specs.storageType}`,
    p.specs.displaySpec,
    `${p.specs.refreshRateHz}hz`,
    p.specs.cameraOrGpu,
    p.specs.batterySpec,
    p.specs.os,
    p.specs.buildMaterial,
    `${p.warrantyMonths} months warranty`,
    p.specs.useCaseTags.join(' '),
  ].join(' ');
}

export function computeTfidfScores(query: string, products: Product[]): Record<string, number> {
  const qTokens = normalizeTokens(query);
  if (qTokens.length === 0 || products.length === 0) return {};

  const docTokenLists = products.map((p) => normalizeTokens(buildProductDoc(p)));
  const N = products.length;

  const df = new Map<string, number>();
  for (const tokens of docTokenLists) {
    const uniq = new Set(tokens);
    for (const t of uniq) {
      df.set(t, (df.get(t) ?? 0) + 1);
    }
  }

  const idf = (term: string) => Math.log((N + 1) / ((df.get(term) ?? 0) + 1)) + 1;

  const qCounts = new Map<string, number>();
  for (const t of qTokens) qCounts.set(t, (qCounts.get(t) ?? 0) + 1);
  const qVec = new Map<string, number>();
  let qMagSq = 0;
  for (const [term, count] of qCounts) {
    const w = (1 + Math.log(count)) * idf(term);
    qVec.set(term, w);
    qMagSq += w * w;
  }
  const qMag = Math.sqrt(qMagSq);
  if (qMag === 0) return {};

  const scores: Record<string, number> = {};
  products.forEach((p, idx) => {
    const dCounts = new Map<string, number>();
    for (const t of docTokenLists[idx]) dCounts.set(t, (dCounts.get(t) ?? 0) + 1);

    let dot = 0;
    let dMagSq = 0;
    for (const [term, count] of dCounts) {
      const w = (1 + Math.log(count)) * idf(term);
      dMagSq += w * w;
      const qW = qVec.get(term);
      if (qW) dot += w * qW;
    }
    const dMag = Math.sqrt(dMagSq);
    scores[p.id] = dMag === 0 ? 0 : dot / (qMag * dMag);
  });

  return scores;
}

const BRAND_ALIASES: Array<[RegExp, string]> = [
  [/\b(apple|macbook|iphone|macos|ios)\b/i, 'Apple'],
  [/\b(lenovo|thinkpad|ideapad|loq|yoga|legion)\b/i, 'Lenovo'],
  [/\b(hp|pavilion|omen|15s)\b/i, 'HP'],
  [/\b(asus|vivobook|zenbook|rog|zephyrus)\b/i, 'ASUS'],
  [/\b(dell|inspiron|g15)\b/i, 'Dell'],
  [/\b(acer|aspire|nitro)\b/i, 'Acer'],
  [/\b(oneplus|nord)\b/i, 'OnePlus'],
  [/\b(samsung|galaxy|book4)\b/i, 'Samsung'],
  [/\b(google|pixel)\b/i, 'Google'],
  [/\b(vivo|zeiss|x200)\b/i, 'Vivo'],
  [/\b(motorola|moto)\b/i, 'Motorola'],
  [/\b(nothing|cmf)\b/i, 'Nothing'],
  [/\b(iqoo)\b/i, 'iQOO'],
  [/\b(poco)\b/i, 'POCO'],
  [/\b(xiaomi|redmi|civi)\b/i, 'Xiaomi'],
  [/\b(realme)\b/i, 'Realme'],
];

const USE_CASE_RULES: Array<[RegExp, string]> = [
  [/\b(cod(?:e|ing)|program(?:ming)?|develop(?:er|ment)|software|b\.?tech|cs|computer science|docker|python|web dev)\b/i, 'coding'],
  [/\b(gam(?:e|ing|er)|fps|bgmi|valorant|rtx|gpu|esports)\b/i, 'gaming'],
  [/\b(student|college|university|school|study|lecture|assignment)\b/i, 'student'],
  [/\b(camera|photo(?:graphy)?|portrait|selfie|video|zoom|telephoto|night mode)\b/i, 'camera'],
  [/\b(battery|backup|endurance|all-day|long lasting|mah|screen-on)\b/i, 'battery'],
  [/\b(creat(?:or|ive)|edit(?:ing)?|design|premiere|photoshop|blender|youtube)\b/i, 'creator'],
  [/\b(office|work|business|excel|zoom|meetings|corporate)\b/i, 'office'],
  [/\b(lightweight|compact|thin|travel|ultrabook|small|one hand|light(?!\s+(?:gam|use|work|task|edit|cod|brows)))\b/i, 'portability'],
  [/\b(ml|ai|machine learning|deep learning|cuda|tensorflow|pytorch|llm)\b/i, 'ml-ai'],
  [/\b(oled|amoled|display|screen|bright|120hz|144hz|165hz|2k|3k)\b/i, 'display'],
  [/\b(budget|cheap|affordable|value|under 20k|under 30k|under 40k|entry)\b/i, 'budget'],
  [/\b(everyday|daily|normal|general|casual)\b/i, 'everyday'],
];

const PRIORITY_RULES: Array<[RegExp, string]> = [
  [/\boled|amoled\b/i, 'OLED / AMOLED display'],
  [/\blightweight|compact|thin|portable\b/i, 'Lightweight portability'],
  [/\bbattery|all-day|endurance|6000|6500\b/i, 'Long battery life'],
  [/\bfast charg|supervooc|90w|100w|80w\b/i, 'Fast charging'],
  [/\bwarranty|3 year|36 month|durab\b/i, 'Extended warranty & durability'],
  [/\btelephoto|periscope|portrait|zoom\b/i, 'Telephoto camera'],
  [/\bclean (os|ui|software|android)|no bloat\b/i, 'Clean software experience'],
  [/\b120hz|144hz|165hz\b/i, 'High refresh rate'],
  [/\bcool|thermal|quiet|fanless\b/i, 'Quiet / cool thermals'],
];

function parseAmountInr(numStr: string, unit?: string): number {
  const n = parseFloat(numStr);
  if (unit && unit.startsWith('l')) return Math.round(n * 100000);
  if (unit === 'k') return Math.round(n * 1000);
  return Math.round(n);
}

function parseBudgetInr(text: string): {
  min: number | null;
  max: number | null;
  delta: number | null;
  conflict: string | null;
} {
  const lower = text.toLowerCase().replace(/,/g, '');

  const incMatch = lower.match(/\b(?:stretch|increase|raise|bump|add|more)(?:\s+(?:budget|it))?(?:\s+by)?\s*₹?\s*(\d+(?:\.\d+)?)\s*(k|lakh|lac|l)?\b/);
  if (incMatch) {
    const val = parseAmountInr(incMatch[1], incMatch[2]);
    if (val >= 1000 && val <= 100000) return { min: null, max: null, delta: val, conflict: null };
  }
  const decMatch = lower.match(/\b(?:reduce|lower|drop|cut|decrease)(?:\s+(?:budget|it))?(?:\s+by)?\s*₹?\s*(\d+(?:\.\d+)?)\s*(k|lakh|lac|l)?\b/);
  if (decMatch) {
    const val = parseAmountInr(decMatch[1], decMatch[2]);
    if (val >= 1000 && val <= 100000) return { min: null, max: null, delta: -val, conflict: null };
  }

  // Range: handles both valid ("40k to 70k") and reversed/conflicting ("between 90k and 40k")
  const rangeMatch = lower.match(/(?:between\s+)?₹?\s*(\d+(?:\.\d+)?)\s*(k|lakh|lac|l)?\s*(?:and|to|-)\s*₹?\s*(\d+(?:\.\d+)?)\s*(k|lakh|lac|l)\b/);
  if (rangeMatch) {
    const n1 = parseAmountInr(rangeMatch[1], rangeMatch[2] || rangeMatch[4]);
    const n2 = parseAmountInr(rangeMatch[3], rangeMatch[4]);
    if (n1 >= 5000 && n2 >= 5000) {
      if (n1 > n2) {
        return {
          min: n2,
          max: n1,
          delta: null,
          conflict: `Your stated budget range (₹${n1.toLocaleString('en-IN')} to ₹${n2.toLocaleString('en-IN')}) was reversed — interpreted as ₹${n2.toLocaleString('en-IN')} to ₹${n1.toLocaleString('en-IN')}.`,
        };
      }
      return { min: n1, max: n2, delta: null, conflict: null };
    }
  }

  const lakhMax = lower.match(/(?:under|below|max|within|around|upto|up to|budget(?: of| is)?|<=?)?\s*₹?\s*(\d+(?:\.\d+)?)\s*(?:lakh|lac|l)\b/);
  if (lakhMax) {
    return { min: null, max: Math.round(parseFloat(lakhMax[1]) * 100000), delta: null, conflict: null };
  }
  const kMax = lower.match(/(?:under|below|max|within|around|upto|up to|budget(?: of| is)?|<=?)?\s*₹?\s*(\d+(?:\.\d+)?)\s*k\b/);
  if (kMax) {
    const val = Math.round(parseFloat(kMax[1]) * 1000);
    if (val >= 5000 && val <= 300000) return { min: null, max: val, delta: null, conflict: null };
  }
  const rawNum = lower.match(/(?:under|below|max|within|around|upto|up to|budget(?: of| is)?|₹)\s*(\d{5,6})\b/);
  if (rawNum) {
    return { min: null, max: parseInt(rawNum[1], 10), delta: null, conflict: null };
  }

  return { min: null, max: null, delta: null, conflict: null };
}

/**
 * Deterministic multi-turn NLP requirement extractor that properly detects
 * laptops-only, smartphones-only, and explicit mixed-category queries.
 */
export function extractLocalContext(message: string, prev: ExtractedContext): ExtractedContext {
  const lower = message.toLowerCase();

  if (/\b(reset filters|start over|clear all filters|show top value picks)\b/.test(lower)) {
    return {
      category: 'all',
      budgetMin: null,
      budgetMax: null,
      useCases: [],
      brands: [],
      priorities: [],
      minRamGb: null,
      searchQuery: message.slice(0, 200),
      budgetConflict: null,
      splitCategories: true,
    };
  }

  const wantsLaptop = /\b(laptops?|notebooks?|macbooks?|thinkpads?|ideapads?|vivobooks?|zenbooks?|yoga|legion|ultrabooks?|rtx|inspiron|omen|zephyrus|book4|g15)\b/.test(lower);
  const wantsPhone = /\b(phones?|smartphones?|mobiles?|5g|iphones?|pixels?|galaxy\s+(?:s|a|m)|oneplus|nord|iqoo|poco|moto|redmi|xiaomi|realme|civi|camera phone)\b/.test(lower);
  const wantsBoth = (wantsLaptop && wantsPhone) || /\b(both|either|laptop and phone|phone and laptop|any category)\b/.test(lower);

  let category = prev.category;
  let splitCategories = prev.splitCategories ?? prev.category === 'all';
  if (wantsBoth) {
    category = 'all';
    splitCategories = true;
  } else if (wantsLaptop) {
    category = 'laptop';
    splitCategories = false;
  } else if (wantsPhone) {
    category = 'smartphone';
    splitCategories = false;
  }

  const parsedBudget = parseBudgetInr(message);
  let budgetMin = prev.budgetMin;
  let budgetMax = prev.budgetMax;
  let budgetConflict = parsedBudget.conflict;

  if (parsedBudget.delta !== null && prev.budgetMax) {
    budgetMax = Math.max(12000, Math.min(200000, prev.budgetMax + parsedBudget.delta));
    budgetConflict = null;
  } else if (parsedBudget.max !== null || parsedBudget.min !== null) {
    if (parsedBudget.max !== null) budgetMax = parsedBudget.max;
    if (parsedBudget.min !== null) budgetMin = parsedBudget.min;
    // Detect explicit min > max across separate turns
    if (budgetMin !== null && budgetMax !== null && budgetMin > budgetMax) {
      budgetConflict = `Minimum budget (₹${budgetMin.toLocaleString('en-IN')}) exceeded max (₹${budgetMax.toLocaleString('en-IN')}) — cleared minimum bound so results can appear.`;
      budgetMin = null;
    }
  } else if (/\b(cheaper|lower budget|more affordable|less expensive)\b/.test(lower) && prev.budgetMax) {
    budgetMax = Math.max(12000, Math.round((prev.budgetMax * 0.82) / 5000) * 5000);
    budgetConflict = null;
  } else if (/\b(stretch|slightly higher|increase budget|higher budget)\b/.test(lower) && prev.budgetMax) {
    budgetMax = Math.min(200000, Math.round((prev.budgetMax * 1.2) / 5000) * 5000);
    budgetConflict = null;
  } else if (/\b(no budget|any budget|remove budget|clear budget)\b/.test(lower)) {
    budgetMin = null;
    budgetMax = null;
    budgetConflict = null;
  }

  const categoryChanged = category !== prev.category && prev.category !== 'all' && category !== 'all';

  const detectedUseCases = USE_CASE_RULES.filter(([rx]) => rx.test(message)).map(([, tag]) => tag);
  const useCases = categoryChanged
    ? detectedUseCases.slice(0, 6)
    : Array.from(new Set([...prev.useCases, ...detectedUseCases])).slice(0, 6);

  const clearingBrand = /\b(any brand|all brands|no brand|remove brand|clear brand|drop brand)\b/.test(lower);
  const detectedBrands = BRAND_ALIASES.filter(([rx]) => rx.test(message)).map(([, name]) => name);
  const brands = clearingBrand
    ? []
    : detectedBrands.length > 0
      ? Array.from(new Set(detectedBrands)).slice(0, 5)
      : categoryChanged
        ? []
        : prev.brands;

  const detectedPriorities = PRIORITY_RULES.filter(([rx]) => rx.test(message)).map(([, label]) => label);
  const priorities = categoryChanged
    ? detectedPriorities.slice(0, 5)
    : Array.from(new Set([...prev.priorities, ...detectedPriorities])).slice(0, 5);

  const ramMatch = lower.match(/(\d{1,2})\s*gb\s*(?:ram|memory)?/);
  let minRamGb = categoryChanged ? null : prev.minRamGb;
  if (ramMatch) {
    const ram = parseInt(ramMatch[1], 10);
    if ([8, 12, 16, 24, 32].includes(ram)) minRamGb = ram;
  }

  // Note impossible spec+budget combo early (e.g., dedicated RTX laptop under ₹40k)
  if (!budgetConflict && /\brtx\b/.test(lower) && category !== 'smartphone' && budgetMax && budgetMax < 45000) {
    budgetConflict = `No curated RTX gaming laptop is priced under ₹${budgetMax.toLocaleString('en-IN')}; closest options are shown above your cap.`;
  }

  return {
    category,
    budgetMin,
    budgetMax,
    useCases,
    brands,
    priorities,
    minRamGb,
    searchQuery: message.slice(0, 200),
    budgetConflict,
    splitCategories,
  };
}

export function buildExtractiveSummary(product: Product, reviews: ReviewItem[]): string {
  const clean = reviews.filter((r) => !r.isFlaggedSuspicious);
  const pool = clean.length >= 3 ? clean : reviews;
  if (pool.length === 0) {
    return `No customer reviews are currently loaded for the ${product.name}.`;
  }
  const pos = pool.filter((r) => r.sentimentLabel === 'positive').length;
  const pct = Math.round((pos / (pool.length || 1)) * 100);
  const caveatPrefix = pool.length < 5 ? `Preliminary sample (n = ${pool.length}): ` : `Across n = ${pool.length} non-flagged curated reviews for the **${product.name}**, `;

  const sentences = pool
    .filter((r) => r.verifiedPurchase)
    .flatMap((r) => r.body.split(/(?<=[.!])\s+/).map((s) => s.replace(/[.!]+$/, '').trim()))
    .filter((s) => s.length >= 24 && s.length <= 180)
    .map((text) => ({ text, score: estimateSentiment(text).score }));

  const topPos = [...sentences].sort((a, b) => b.score - a.score)[0];
  const topNeg = [...sentences].sort((a, b) => a.score - b.score)[0];

  const posSnippet = topPos && topPos.score > 0 ? topPos.text : `solid overall ${product.category} value`;
  const negSnippet = topNeg && topNeg.score < 0 ? topNeg.text : 'minor segment-typical trade-offs';

  return `${caveatPrefix}${pct}% express positive text sentiment. Verified buyers mention: "${posSnippet}." Key caveat noted: "${negSnippet}."`;
}

function priceTag(p: Product): string {
  return p.priceStatus === 'live' ? 'Live' : p.priceStatus === 'updated' ? 'Updated' : 'Curated';
}

function formatScoreLine(p: Product): string {
  const b = p.matchBreakdown;
  if (!b) return `Match **${p.matchScore ?? 0}/100**, Value **${p.valueScore}/100**`;
  return `Match **${b.total}/100** (Use-Case ${b.useCaseMatch} · Spec ${b.specFit} · Value ${b.budgetValue} · Trust ${b.reviewTrust} · Brand ${b.brandMatch}), Value **${p.valueScore}/100**`;
}

function formatBucketSection(title: string, bucket: CategoryRecommendationBucket, analyses?: Record<string, ReviewAnalysis>): string {
  const lines: string[] = [`**${title}**`];
  const { bestOverall, bestBudget, bestPerformance, pickReasons } = bucket;

  if (bucket.budgetNotice) {
    lines.push(`*Budget note:* ${bucket.budgetNotice}`);
  }
  if (!bestOverall) {
    lines.push('No matching options in this category.');
    return lines.join('\n');
  }

  lines.push(
    `- **Best Overall — ${bestOverall.name}** (₹${bestOverall.priceInr.toLocaleString('en-IN')}, ${priceTag(bestOverall)}): ${bestOverall.specs.processor}, ${bestOverall.specs.ramGb}GB RAM, ${formatScoreLine(bestOverall)}. ${pickReasons.bestOverallReason ?? ''}`
  );
  if (bestOverall.matchBreakdown?.lowUseCaseNote) {
    lines.push(`  *Why included:* ${bestOverall.matchBreakdown.lowUseCaseNote}`);
  }
  if (bestBudget && bestBudget.id !== bestOverall.id) {
    lines.push(
      `- **Best Budget — ${bestBudget.name}** (₹${bestBudget.priceInr.toLocaleString('en-IN')}, ${priceTag(bestBudget)}): ${pickReasons.bestBudgetReason ?? ''}`
    );
  }
  if (bestPerformance && bestPerformance.id !== bestOverall.id && bestPerformance.id !== bestBudget?.id) {
    lines.push(
      `- **Best Performance — ${bestPerformance.name}** (₹${bestPerformance.priceInr.toLocaleString('en-IN')}, ${priceTag(bestPerformance)}): ${pickReasons.bestPerformanceReason ?? ''}`
    );
  }

  const topRev = analyses?.[bestOverall.id];
  if (topRev) {
    const sampleNote = topRev.sampleConfidence === 'low'
      ? `low sample (n = ${topRev.totalReviews})`
      : `n = ${topRev.totalReviews}`;
    lines.push(
      `- *Reviews (${bestOverall.name}, ${sampleNote}):* Text sentiment **${topRev.positivePct}% positive** · Authenticity pattern check **${topRev.integrityScore}/100** (${topRev.flaggedCount} flagged indicator${topRev.flaggedCount === 1 ? '' : 's'}, not proof of fake reviews).`
    );
  }

  return lines.join('\n');
}

export function composeLocalAdvisorReply(params: {
  message: string;
  context: ExtractedContext;
  rankedResult: RankedRecommendations;
  analyses?: Record<string, ReviewAnalysis>;
}): { reply: string; followUpSuggestions: string[] } {
  const { message, context, rankedResult, analyses } = params;
  const lower = message.toLowerCase();
  const { bestOverall, bestBudget, bestPerformance, ranked, isMixedCategory, byCategory, weights, budgetNotice } = rankedResult;

  if (!bestOverall || ranked.length === 0) {
    return {
      reply: 'I could not find a matching product under those constraints. Try widening your budget or clearing brand preferences.',
      followUpSuggestions: [
        'Show laptops under ₹75,000',
        'Show smartphones under ₹40,000',
        'Reset filters and show top value picks',
      ],
    };
  }

  const weightSummary = `Weights applied: Use-Case **${Math.round(weights.useCaseMatch * 100)}%** · Spec Fit **${Math.round(weights.specFit * 100)}%** · Budget Value **${Math.round(weights.budgetValue * 100)}%** · Review Trust **${Math.round(weights.reviewTrust * 100)}%** · Brand **${Math.round(weights.brandMatch * 100)}%**.`;

  // Mixed-category response: ALWAYS separate Laptops and Smartphones!
  if (isMixedCategory && byCategory) {
    const sections = [
      `Because laptops and smartphones aren't directly comparable across battery, weight, and screen specs, I evaluated them **separately** in their own categories using curated INR catalog snapshots.`,
      weightSummary,
      formatBucketSection('Laptops (Ranked Against Laptops Only)', byCategory.laptops, analyses),
      formatBucketSection('Smartphones (Ranked Against Smartphones Only)', byCategory.smartphones, analyses),
      `Expand any card below to inspect exact 5-factor contribution math, advantages, trade-offs, and review sample sizes.`,
    ];
    return {
      reply: sections.join('\n\n'),
      followUpSuggestions: [
        'Focus only on laptops',
        'Focus only on smartphones',
        'Stretch budget by ₹10,000',
      ],
    };
  }

  // Head-to-head comparison intent (single category)
  if (/\b(compare top|compare them|head to head|top 2|vs|versus)\b/.test(lower) && ranked.length >= 2) {
    const a = ranked[0];
    const b = ranked[1];
    const priceDiff = Math.abs(a.priceInr - b.priceInr);
    const cheaper = a.priceInr <= b.priceInr ? a : b;
    const strongerCpu = a.specs.processorTier >= b.specs.processorTier ? a : b;
    const betterBatt = a.specs.batteryHoursEst >= b.specs.batteryHoursEst ? a : b;
    const lighter = a.specs.weightKg <= b.specs.weightKg ? a : b;
    const weightFmt = (p: Product) => p.category === 'laptop' ? `${p.specs.weightKg.toFixed(2)}kg` : `${Math.round(p.specs.weightKg * 1000)}g`;

    const lines = [
      `Grounded head-to-head between your top two **${a.category}s** (using curated INR snapshots):`,
      weightSummary,
      `- **${a.name}** (₹${a.priceInr.toLocaleString('en-IN')}, ${priceTag(a)}) — ${formatScoreLine(a)}\n- **${b.name}** (₹${b.priceInr.toLocaleString('en-IN')}, ${priceTag(b)}) — ${formatScoreLine(b)}`,
      `**Key trade-offs in plain English:**\n- **Price:** ${cheaper.name} saves **₹${priceDiff.toLocaleString('en-IN')}**.\n- **Performance:** ${strongerCpu.name} leads with **${strongerCpu.specs.processor}** (${strongerCpu.specs.ramGb}GB RAM).\n- **Battery & Weight:** ${betterBatt.name} lasts longer (~${betterBatt.specs.batteryHoursEst} hrs est.); ${lighter.name} is lighter (${weightFmt(lighter)}).`,
      `**Verdict:** Start with **${a.name}** — ${a.matchReason ?? 'strongest weighted balance for your requirements.'}`,
    ];
    return {
      reply: lines.join('\n\n'),
      followUpSuggestions: [
        'Why pick the winner over the runner-up?',
        'Stretch budget by ₹10,000',
        'Remove brand filter and re-rank',
      ],
    };
  }

  // "Why this over X?" intent
  if (/\b(why this|why pick|why over|why not|explain why)\b/.test(lower) && ranked.length >= 2) {
    const winner = ranked[0];
    const alt = ranked[1];
    const wa = analyses?.[winner.id];
    const topAspect = wa?.aspectSentiments?.filter((x) => x.mentions > 0).sort((x, y) => y.score - x.score)[0];
    const lines = [
      `**Why ${winner.name} ranks #1 over ${alt.name}:**`,
      `- **Exact Match Scores:** **${winner.matchScore}/100** vs ${alt.matchScore}/100 (Value ${winner.valueScore}/100 vs ${alt.valueScore}/100).`,
      `- **Specs & Price:** ${winner.name} offers ${winner.specs.ramGb}GB RAM, ${winner.specs.displaySpec} (${winner.specs.refreshRateHz}Hz), and ~${winner.specs.batteryHoursEst} hrs at ₹${winner.priceInr.toLocaleString('en-IN')} (${priceTag(winner)}) vs ${alt.specs.ramGb}GB RAM at ₹${alt.priceInr.toLocaleString('en-IN')} (${priceTag(alt)}).`,
      `- **Review Signal:** ${topAspect ? `**${topAspect.aspect}** scores **${topAspect.score}/100** (n = ${topAspect.mentions} mention${topAspect.mentions === 1 ? '' : 's'}, ${topAspect.sampleConfidence} confidence).` : `Authenticity pattern score is **${winner.integrityScore ?? 85}/100**.`}`,
      winner.matchBreakdown?.lowUseCaseNote ? `*Note:* ${winner.matchBreakdown.lowUseCaseNote}` : '',
    ].filter(Boolean);
    return {
      reply: lines.join('\n\n'),
      followUpSuggestions: [
        'Compare top 2 side by side',
        'Show cheaper alternatives',
        'Prioritize battery life and light weight',
      ],
    };
  }

  // Standard single-category response
  const catLabel = context.category === 'laptop' ? 'laptops' : 'smartphones';
  const criteria: string[] = [catLabel];
  if (context.budgetMax) criteria.push(`under **₹${context.budgetMax.toLocaleString('en-IN')}**`);
  if (context.useCases.length) criteria.push(`for **${context.useCases.slice(0, 3).join(', ')}**`);
  if (context.brands.length) criteria.push(`prioritizing **${context.brands.join(', ')}**`);
  if (context.minRamGb) criteria.push(`with **${context.minRamGb}GB+ RAM**`);

  const introParts = [
    `I evaluated curated **${criteria.join(' ')}** strictly against peers in the same category.`,
    weightSummary,
  ];
  if (budgetNotice) {
    introParts.push(`**Budget notice:** ${budgetNotice}`);
  }

  const pickLines = [
    `- **Best Overall — ${bestOverall.name}** (₹${bestOverall.priceInr.toLocaleString('en-IN')}, ${priceTag(bestOverall)}): ${bestOverall.specs.processor}, ${bestOverall.specs.ramGb}GB RAM. ${formatScoreLine(bestOverall)}.\n  *Why picked:* ${rankedResult.pickReasons.bestOverallReason ?? ''}`,
  ];
  if (bestOverall.matchBreakdown?.lowUseCaseNote) {
    pickLines.push(`  *Low use-case note:* ${bestOverall.matchBreakdown.lowUseCaseNote}`);
  }
  if (bestBudget && bestBudget.id !== bestOverall.id) {
    pickLines.push(
      `- **Best Budget — ${bestBudget.name}** (₹${bestBudget.priceInr.toLocaleString('en-IN')}, ${priceTag(bestBudget)}): Value **${bestBudget.valueScore}/100**, Match **${bestBudget.matchScore}/100**.\n  *Why picked:* ${rankedResult.pickReasons.bestBudgetReason ?? ''}`
    );
  }
  if (bestPerformance && bestPerformance.id !== bestOverall.id && bestPerformance.id !== bestBudget?.id) {
    pickLines.push(
      `- **Best Performance — ${bestPerformance.name}** (₹${bestPerformance.priceInr.toLocaleString('en-IN')}, ${priceTag(bestPerformance)}): Value **${bestPerformance.valueScore}/100**, Match **${bestPerformance.matchScore}/100**.\n  *Why picked:* ${rankedResult.pickReasons.bestPerformanceReason ?? ''}`
    );
  }

  const topRev = analyses?.[bestOverall.id];
  const reviewBlock = topRev
    ? `**Reviews for ${bestOverall.name} (n = ${topRev.totalReviews}, ${topRev.sampleConfidence} sample confidence):**\n- **Buyer Sentiment (text tone):** ${topRev.positivePct}% positive · ${topRev.neutralPct}% neutral · ${topRev.negativePct}% negative.\n- **Authenticity Check (pattern indicators, not proof):** ${topRev.integrityScore}/100 integrity score (${topRev.flaggedCount} flagged indicator${topRev.flaggedCount === 1 ? '' : 's'}).${topRev.sampleConfidence === 'low' ? ' *Note: small sample — avoid strong conclusions.*' : ''}`
    : '';

  const reply = [introParts.join('\n\n'), pickLines.join('\n'), reviewBlock].filter(Boolean).join('\n\n');

  const followUps: string[] = ['Compare top 2 side by side'];
  if (context.budgetMax) {
    followUps.push('Stretch budget by ₹10,000');
  } else {
    followUps.push(context.category === 'smartphone' ? 'Best options under ₹35,000' : 'Best options under ₹70,000');
  }
  if (context.brands.length > 0) {
    followUps.push('Remove brand filter and re-rank');
  } else if (context.category === 'smartphone') {
    followUps.push(context.useCases.includes('camera') ? 'Prioritize battery life and gaming' : 'Only AMOLED with strong camera');
  } else {
    followUps.push(context.useCases.includes('battery') ? 'Prioritize gaming and RTX GPU' : 'Only OLED with long battery');
  }

  return { reply, followUpSuggestions: followUps.slice(0, 3) };
}
