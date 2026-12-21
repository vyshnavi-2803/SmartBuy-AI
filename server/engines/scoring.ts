import type {
  CategoryRecommendationBucket,
  ComparisonResult,
  ComparisonRow,
  ExtractedContext,
  MatchBreakdown,
  MatchWeights,
  PickReasons,
  Product,
  ProductCategory,
  RankedRecommendations,
  ReviewAnalysis,
  ValueScoreBreakdown,
} from '../../src/types.ts';

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || !b.length || a.length !== b.length) return 0;
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }
  const denom = Math.sqrt(magA) * Math.sqrt(magB);
  return denom === 0 ? 0 : dot / denom;
}

function clamp(val: number, min = 0, max = 100): number {
  return Math.max(min, Math.min(max, Math.round(val)));
}

function round1(val: number): number {
  return Number(val.toFixed(1));
}

/**
 * Dynamic, transparent weights that ALWAYS sum strictly to 1.00.
 * When the user states explicit use cases (coding, gaming, camera, etc.),
 * Use-Case Match becomes the highest single weight (35%).
 */
export function resolveWeights(context: Pick<ExtractedContext, 'useCases'>): MatchWeights {
  if (context.useCases && context.useCases.length > 0) {
    return {
      specFit: 0.25,
      budgetValue: 0.20,
      useCaseMatch: 0.35,
      reviewTrust: 0.12,
      brandMatch: 0.08,
    };
  }
  return {
    specFit: 0.30,
    budgetValue: 0.28,
    useCaseMatch: 0.14,
    reviewTrust: 0.18,
    brandMatch: 0.10,
  };
}

export function computeValueScore(
  product: Product,
  categoryPeers: Product[],
  analysis?: ReviewAnalysis
): ValueScoreBreakdown {
  const prices = categoryPeers.map((p) => p.priceInr);
  const minPrice = Math.min(...prices);
  const maxPrice = Math.max(...prices);
  const priceNorm = maxPrice === minPrice ? 0.5 : (product.priceInr - minPrice) / (maxPrice - minPrice);

  const ramMax = product.category === 'laptop' ? 32 : 16;
  const storageMax = product.category === 'laptop' ? 1024 : 512;
  const refreshMax = product.category === 'laptop' ? 165 : 144;
  const batteryMax = product.category === 'laptop' ? 16 : 20;

  const specRaw =
    (product.specs.processorTier / 10) * 40 +
    Math.min(1, product.specs.ramGb / ramMax) * 18 +
    Math.min(1, product.specs.storageGb / storageMax) * 14 +
    Math.min(1, product.specs.refreshRateHz / refreshMax) * 12 +
    Math.min(1, product.specs.batteryHoursEst / batteryMax) * 16;
  const specScore = clamp(specRaw);

  const expectedSpecForPrice = 42 + priceNorm * 50;
  const priceFairness = clamp(76 + (specScore - expectedSpecForPrice) * 1.15);

  const ratingScore = clamp((product.avgRating / 5) * 100);
  const trustScore = clamp(analysis?.integrityScore ?? 85);
  const warrantyScore = clamp((product.warrantyMonths / 36) * 40 + 60);

  const overall = clamp(
    specScore * 0.30 +
    priceFairness * 0.28 +
    ratingScore * 0.20 +
    trustScore * 0.14 +
    warrantyScore * 0.08
  );

  return { overall, specScore, priceFairness, ratingScore, trustScore, warrantyScore };
}

function buildProductProsCons(
  product: Product,
  peers: Product[],
  analysis?: ReviewAnalysis
): { pros: string[]; cons: string[] } {
  const pros: string[] = [];
  const cons: string[] = [];

  if (peers.length > 0) {
    const lowestPrice = Math.min(...peers.map((p) => p.priceInr));
    const maxProcTier = Math.max(...peers.map((p) => p.specs.processorTier));
    const maxBattery = Math.max(...peers.map((p) => p.specs.batteryHoursEst));
    const minWeight = Math.min(...peers.map((p) => p.specs.weightKg));
    const maxRefresh = Math.max(...peers.map((p) => p.specs.refreshRateHz));
    const maxValue = Math.max(...peers.map((p) => p.valueScore));
    const weightFmt = (p: Product) =>
      p.category === 'laptop' ? `${p.specs.weightKg.toFixed(2)} kg` : `${Math.round(p.specs.weightKg * 1000)} g`;

    if (product.priceInr === lowestPrice && peers.length > 1) {
      pros.push(`Lowest price in this group (₹${product.priceInr.toLocaleString('en-IN')})`);
    }
    if (product.specs.processorTier === maxProcTier && peers.length > 1) {
      pros.push(`Strongest CPU tier here (${product.specs.processor})`);
    }
    if (product.specs.batteryHoursEst === maxBattery && peers.length > 1) {
      pros.push(`Longest estimated endurance (~${product.specs.batteryHoursEst} hrs)`);
    }
    if (product.specs.weightKg === minWeight && peers.length > 1) {
      pros.push(`Lightest to carry (${weightFmt(product)})`);
    }
    if (product.valueScore === maxValue && peers.length > 1) {
      pros.push(`Highest Value Score in this group (${product.valueScore}/100)`);
    }
    if (product.priceInr > lowestPrice * 1.25) {
      cons.push(`₹${(product.priceInr - lowestPrice).toLocaleString('en-IN')} pricier than the lowest-cost option shown`);
    }
    if (product.specs.batteryHoursEst < maxBattery - 3) {
      cons.push(`Shorter battery estimate (~${product.specs.batteryHoursEst} hrs vs ${maxBattery} hrs best)`);
    }
    if (product.specs.weightKg > minWeight * 1.25) {
      cons.push(`Heavier than lighter alternatives (${weightFmt(product)})`);
    }
    if (product.specs.refreshRateHz < maxRefresh) {
      cons.push(`Lower ${product.specs.refreshRateHz}Hz refresh rate`);
    }
  }

  if (product.warrantyMonths > 12) pros.push(`Extended ${product.warrantyMonths}-month warranty`);
  if (/oled|amoled|poled/i.test(product.specs.displaySpec)) pros.push(`${product.specs.displaySpec} panel`);
  if (analysis?.topPros?.length && pros.length < 3) {
    pros.push(analysis.topPros[0]);
  }
  if (analysis?.flaggedCount && analysis.flaggedCount >= 2) {
    cons.push(`${analysis.flaggedCount} reviews flagged with possible pattern indicators`);
  }
  if (analysis?.topCons?.length && cons.length < 2) {
    cons.push(analysis.topCons[0]);
  }

  if (pros.length === 0) pros.push(`${product.specs.ramGb}GB RAM with ${product.specs.processor}`);
  if (cons.length === 0) cons.push('No major category trade-offs relative to peers');

  return { pros: pros.slice(0, 3), cons: cons.slice(0, 3) };
}

export function buildMatchReason(
  product: Product,
  context: ExtractedContext,
  trustScore: number,
  useCaseMatch: number
): string {
  const parts: string[] = [];
  if (context.budgetMax) {
    if (product.priceInr <= context.budgetMax) {
      const saved = context.budgetMax - product.priceInr;
      parts.push(
        saved >= 2000
          ? `Fits ₹${saved.toLocaleString('en-IN')} under your ₹${context.budgetMax.toLocaleString('en-IN')} budget`
          : `Right inside your ₹${context.budgetMax.toLocaleString('en-IN')} budget`
      );
    } else {
      parts.push(`₹${(product.priceInr - context.budgetMax).toLocaleString('en-IN')} above target budget as a stretch option`);
    }
  } else {
    parts.push(`Curated at ₹${product.priceInr.toLocaleString('en-IN')} with ${product.valueScore}/100 Value Score`);
  }

  const matchedUses = context.useCases.filter((u) =>
    product.specs.useCaseTags.some((tag) => tag.toLowerCase().includes(u.toLowerCase()) || u.toLowerCase().includes(tag.toLowerCase()))
  );
  if (matchedUses.length > 0) {
    parts.push(`matches ${matchedUses.slice(0, 2).join(' & ')} (${useCaseMatch}/100 use-case fit)`);
  } else if (context.useCases.length > 0) {
    parts.push(`partial use-case match (${useCaseMatch}/100) — included for ${product.specs.ramGb}GB RAM & value`);
  } else {
    parts.push(`delivers ${product.specs.ramGb}GB RAM and ${product.specs.processor}`);
  }

  parts.push(`${trustScore}/100 review integrity`);
  return parts.join(', ') + '.';
}

function buildPickReasons(
  bestOverall: Product | null,
  bestBudget: Product | null,
  bestPerformance: Product | null,
  context: ExtractedContext
): PickReasons {
  const out: PickReasons = {};
  if (bestOverall) {
    const bd = bestOverall.matchBreakdown;
    out.bestOverallReason = bd
      ? `Highest weighted Match Score (${bd.total}/100) balancing Use-Case (${bd.useCaseMatch}), Spec Fit (${bd.specFit}), Budget Value (${bd.budgetValue}), and Review Trust (${bd.reviewTrust}).`
      : `Highest overall alignment for your criteria.`;
  }
  if (bestBudget) {
    const savings = bestOverall ? Math.max(0, bestOverall.priceInr - bestBudget.priceInr) : 0;
    out.bestBudgetReason = savings > 0
      ? `Best Value Score (${bestBudget.valueScore}/100) in the lower-priced tier, saving ₹${savings.toLocaleString('en-IN')} compared to Best Overall.`
      : `Strongest Value Score (${bestBudget.valueScore}/100) among affordable options${context.budgetMax ? ` under ₹${context.budgetMax.toLocaleString('en-IN')}` : ''}.`;
  }
  if (bestPerformance) {
    out.bestPerformanceReason = `Top hardware tier in this set with ${bestPerformance.specs.processor}, ${bestPerformance.specs.ramGb}GB RAM, and ${bestPerformance.specs.cameraOrGpu}.`;
  }
  return out;
}

/**
 * Ranks products strictly inside ONE category so laptops and smartphones are never
 * compared apples-to-oranges. Match Score is ALWAYS the exact rounded weighted sum
 * of the 5 visible factors — zero hidden bonuses.
 */
function rankSingleCategoryPool(
  category: ProductCategory,
  allProducts: Product[],
  analyses: Record<string, ReviewAnalysis>,
  context: ExtractedContext,
  semanticScores?: Record<string, number>
): CategoryRecommendationBucket {
  const weights = resolveWeights(context);
  let pool = allProducts.filter((p) => p.category === category);
  const notices: string[] = [];

  if (context.budgetConflict) {
    notices.push(context.budgetConflict);
  }

  if (context.minRamGb) {
    const ramMatches = pool.filter((p) => p.specs.ramGb >= context.minRamGb!);
    if (ramMatches.length > 0) {
      pool = ramMatches;
    } else {
      notices.push(`No ${category} in the catalog currently has ${context.minRamGb}GB+ RAM; showing closest specs.`);
    }
  }

  const hasBudgetMax = typeof context.budgetMax === 'number' && context.budgetMax > 0;
  const hasBudgetMin = typeof context.budgetMin === 'number' && context.budgetMin > 0;

  let scoringPool = pool;
  if (hasBudgetMax || hasBudgetMin) {
    const inRange = pool.filter((p) => {
      if (hasBudgetMax && p.priceInr > context.budgetMax!) return false;
      if (hasBudgetMin && p.priceInr < context.budgetMin!) return false;
      return true;
    });
    if (inRange.length >= 2) {
      scoringPool = inRange;
    } else if (inRange.length === 1) {
      // Include the 1 exact match plus nearest budget peers so user clearly sees alternatives, with explicit notice
      const nearest = pool
        .filter((p) => p.id !== inRange[0].id)
        .sort((a, b) => Math.abs(a.priceInr - (context.budgetMax ?? context.budgetMin ?? 0)) - Math.abs(b.priceInr - (context.budgetMax ?? context.budgetMin ?? 0)))
        .slice(0, 3);
      scoringPool = [...inRange, ...nearest];
      notices.push(
        `Only 1 ${category} fits your exact budget cap; showing ${nearest.length} closest alternative(s) outside target budget for context.`
      );
    } else if (pool.length > 0) {
      const minCatPrice = Math.min(...pool.map((p) => p.priceInr));
      scoringPool = [...pool].sort((a, b) => a.priceInr - b.priceInr).slice(0, 4);
      notices.push(
        `No ${category} fits under ₹${(context.budgetMax ?? context.budgetMin ?? 0).toLocaleString('en-IN')} (lowest curated ${category} is ₹${minCatPrice.toLocaleString('en-IN')}). Showing the most affordable alternatives.`
      );
    }
  }

  const hasUseCases = context.useCases.length > 0;
  const wantsOled = context.priorities.some((pr) => /oled|amoled/i.test(pr));
  const wantsHighHz = context.priorities.some((pr) => /high refresh/i.test(pr));

  const ranked = scoringPool
    .map((product) => {
      const analysis = analyses[product.id];
      const trustScore = clamp(analysis?.integrityScore ?? product.integrityScore ?? 85);

      const specFitRaw =
        (product.specs.processorTier / 10) * 65 +
        Math.min(35, (product.specs.ramGb / (category === 'laptop' ? 16 : 12)) * 28 + (product.specs.batteryHoursEst / 18) * 7);
      const specFit = clamp(specFitRaw);

      let budgetValue = clamp(product.valueScore);
      if (hasBudgetMax) {
        const diff = context.budgetMax! - product.priceInr;
        budgetValue = diff >= 0
          ? clamp(product.valueScore * 0.72 + Math.min(28, (diff / Math.max(10000, context.budgetMax!)) * 55 + 16))
          : clamp(Math.max(15, product.valueScore - (Math.abs(diff) / context.budgetMax!) * 105));
      }

      // Compute Use-Case Match cleanly from tag overlap + display priority match + bounded semantic relevance
      let useCaseMatch = 70;
      const specBlob = `${product.specs.displaySpec} ${product.specs.refreshRateHz}hz ${product.tagline} ${product.specs.cameraOrGpu}`.toLowerCase();
      if (hasUseCases) {
        const hits = context.useCases.filter((u) => {
          const ul = u.toLowerCase();
          return product.specs.useCaseTags.some((t) => t.toLowerCase().includes(ul) || ul.includes(t.toLowerCase()))
            || specBlob.includes(ul);
        }).length;
        const ratio = hits / context.useCases.length;
        const priorityAdjust =
          (wantsOled ? (/oled|amoled/.test(specBlob) ? 8 : -8) : 0) +
          (wantsHighHz ? (product.specs.refreshRateHz >= 120 ? 5 : -6) : 0);
        // Semantic relevance adjusts softly (±5 max) so follow-up phrasing never causes wild jumps
        const sem = semanticScores?.[product.id] ?? 0;
        const semAdjust = Math.min(5, Math.max(0, sem * 12));
        useCaseMatch = clamp(25 + ratio * 72 + priorityAdjust + semAdjust);
      } else if (wantsOled || wantsHighHz) {
        let base = 68;
        if (wantsOled) base += /oled|amoled/.test(specBlob) ? 24 : -28;
        if (wantsHighHz) base += product.specs.refreshRateHz >= 120 ? 12 : -22;
        useCaseMatch = clamp(base);
      }

      const brandMatch = context.brands.length === 0
        ? 75
        : context.brands.some((b) => b.toLowerCase() === product.brand.toLowerCase())
          ? 100
          : 30;

      // Exact weighted sum — NO hidden additive bonuses!
      const cSpec = round1(specFit * weights.specFit);
      const cBudget = round1(budgetValue * weights.budgetValue);
      const cUseCase = round1(useCaseMatch * weights.useCaseMatch);
      const cTrust = round1(trustScore * weights.reviewTrust);
      const cBrand = round1(brandMatch * weights.brandMatch);
      const exactTotal = clamp(
        specFit * weights.specFit +
        budgetValue * weights.budgetValue +
        useCaseMatch * weights.useCaseMatch +
        trustScore * weights.reviewTrust +
        brandMatch * weights.brandMatch
      );

      let lowUseCaseNote: string | undefined;
      if (hasUseCases && useCaseMatch < 60) {
        lowUseCaseNote = `Lower Use-Case Match (${useCaseMatch}/100 for ${context.useCases.slice(0, 2).join(', ')}); surfaced due to limited exact matches within budget, backed by ${product.valueScore}/100 Value Score and ${product.specs.ramGb}GB RAM.`;
      }

      const matchBreakdown: MatchBreakdown = {
        specFit,
        budgetValue,
        useCaseMatch,
        reviewTrust: trustScore,
        brandMatch,
        weights,
        contributions: {
          specFit: cSpec,
          budgetValue: cBudget,
          useCaseMatch: cUseCase,
          reviewTrust: cTrust,
          brandMatch: cBrand,
        },
        lowUseCaseNote,
        total: exactTotal,
      };

      return {
        ...product,
        integrityScore: trustScore,
        flaggedReviewsCount: analysis?.flaggedCount ?? 0,
        matchScore: exactTotal,
        matchBreakdown,
        semanticScore: semanticScores?.[product.id] ? Number(semanticScores[product.id].toFixed(3)) : undefined,
        matchReason: buildMatchReason(product, context, trustScore, useCaseMatch),
      };
    })
    .sort((a, b) => (b.matchScore ?? 0) - (a.matchScore ?? 0) || b.valueScore - a.valueScore);

  // Attach relative pros/cons within this category's top shortlist
  const topPeers = ranked.slice(0, 5);
  const enrichedRanked = ranked.map((p) => ({
    ...p,
    prosCons: buildProductProsCons(p, topPeers, analyses[p.id]),
  }));

  const bestOverall = enrichedRanked[0] ?? null;

  const priceSorted = [...enrichedRanked].sort((a, b) => a.priceInr - b.priceInr);
  const lowerHalf = priceSorted.slice(0, Math.max(2, Math.ceil(priceSorted.length * 0.55)));
  const bestBudget = lowerHalf.sort((a, b) => b.valueScore - a.valueScore || (b.matchScore ?? 0) - (a.matchScore ?? 0))[0]
    ?? enrichedRanked[enrichedRanked.length - 1]
    ?? null;

  const bestPerformance = [...enrichedRanked].sort(
    (a, b) =>
      b.specs.processorTier * 10 + b.specs.ramGb * 0.6 -
      (a.specs.processorTier * 10 + a.specs.ramGb * 0.6)
  )[0] ?? null;

  const pickReasons = buildPickReasons(bestOverall, bestBudget, bestPerformance, context);

  return {
    category,
    bestOverall,
    bestBudget,
    bestPerformance,
    pickReasons,
    ranked: enrichedRanked,
    budgetNotice: notices.length > 0 ? notices.join(' ') : undefined,
    weights,
  };
}

export function scoreAndRankProducts(
  products: Product[],
  analyses: Record<string, ReviewAnalysis>,
  context: ExtractedContext,
  semanticScores?: Record<string, number>
): RankedRecommendations {
  if (context.category === 'laptop' || context.category === 'smartphone') {
    const bucket = rankSingleCategoryPool(context.category, products, analyses, context, semanticScores);
    return {
      bestOverall: bucket.bestOverall,
      bestBudget: bucket.bestBudget,
      bestPerformance: bucket.bestPerformance,
      pickReasons: bucket.pickReasons,
      weights: bucket.weights,
      budgetNotice: bucket.budgetNotice,
      isMixedCategory: false,
      ranked: bucket.ranked,
    };
  }

  // Mixed / 'all' category: ALWAYS score laptops and smartphones separately!
  const laptopBucket = rankSingleCategoryPool('laptop', products, analyses, context, semanticScores);
  const phoneBucket = rankSingleCategoryPool('smartphone', products, analyses, context, semanticScores);

  const combinedNotices = Array.from(
    new Set([laptopBucket.budgetNotice, phoneBucket.budgetNotice].filter((n): n is string => Boolean(n)))
  );

  // Interleave top 2 laptops and top 2 smartphones so topProducts reflects both without ranking them against each other
  const interleaved: Product[] = [];
  const maxLen = Math.max(laptopBucket.ranked.length, phoneBucket.ranked.length);
  for (let i = 0; i < maxLen; i++) {
    if (laptopBucket.ranked[i]) interleaved.push(laptopBucket.ranked[i]);
    if (phoneBucket.ranked[i]) interleaved.push(phoneBucket.ranked[i]);
  }

  return {
    bestOverall: laptopBucket.bestOverall ?? phoneBucket.bestOverall,
    bestBudget: phoneBucket.bestBudget ?? laptopBucket.bestBudget,
    bestPerformance: laptopBucket.bestPerformance ?? phoneBucket.bestPerformance,
    pickReasons: {
      bestOverallReason: 'Top recommendations are split separately into Laptops and Smartphones so each category is evaluated against its own peers.',
    },
    weights: laptopBucket.weights,
    budgetNotice: combinedNotices.length > 0 ? combinedNotices.join(' ') : undefined,
    isMixedCategory: true,
    byCategory: {
      laptops: laptopBucket,
      smartphones: phoneBucket,
    },
    ranked: interleaved,
  };
}

export function compareProducts(
  selected: Product[],
  analyses: Record<string, ReviewAnalysis>,
  context?: Partial<ExtractedContext>
): ComparisonResult {
  if (selected.length === 0) {
    return {
      products: [],
      rows: [],
      prosCons: {},
      bestMatchId: null,
      bestMatchReason: 'Select at least 2 products to compare.',
    };
  }

  const categories = new Set(selected.map((p) => p.category));
  const isMixedCategory = categories.size > 1;
  const canHighlightWinners = selected.length > 1 && !isMixedCategory;

  const lowestPrice = Math.min(...selected.map((p) => p.priceInr));
  const maxRating = Math.max(...selected.map((p) => p.avgRating));
  const maxWarranty = Math.max(...selected.map((p) => p.warrantyMonths));
  const maxProcTier = Math.max(...selected.map((p) => p.specs.processorTier));
  const maxRam = Math.max(...selected.map((p) => p.specs.ramGb));
  const maxStorage = Math.max(...selected.map((p) => p.specs.storageGb));
  const maxRefresh = Math.max(...selected.map((p) => p.specs.refreshRateHz));
  const maxBattery = Math.max(...selected.map((p) => p.specs.batteryHoursEst));
  const minWeight = Math.min(...selected.map((p) => p.specs.weightKg));
  const maxValue = Math.max(...selected.map((p) => p.valueScore));
  const maxIntegrity = Math.max(...selected.map((p) => analyses[p.id]?.integrityScore ?? 85));

  const formatWeight = (p: Product) =>
    p.category === 'laptop' ? `${p.specs.weightKg.toFixed(2)} kg` : `${Math.round(p.specs.weightKg * 1000)} g`;

  const formatPriceTag = (p: Product) =>
    p.priceStatus === 'live' ? 'Live' : p.priceStatus === 'updated' ? 'Updated' : 'Curated';

  const fullContext: ExtractedContext = {
    category: isMixedCategory ? 'all' : selected[0].category,
    budgetMin: context?.budgetMin ?? null,
    budgetMax: context?.budgetMax ?? null,
    useCases: context?.useCases ?? [],
    brands: context?.brands ?? [],
    priorities: context?.priorities ?? [],
    minRamGb: null,
    searchQuery: '',
  };

  // Compute exact 5-factor match breakdown for every product inside its own category scale
  const matchBreakdowns: Record<string, MatchBreakdown> = {};
  const weights = resolveWeights(fullContext);
  if (isMixedCategory) {
    const laptops = rankSingleCategoryPool('laptop', selected, analyses, fullContext);
    const phones = rankSingleCategoryPool('smartphone', selected, analyses, fullContext);
    for (const p of [...laptops.ranked, ...phones.ranked]) {
      if (p.matchBreakdown) matchBreakdowns[p.id] = p.matchBreakdown;
    }
  } else {
    const single = rankSingleCategoryPool(selected[0].category, selected, analyses, fullContext);
    for (const p of single.ranked) {
      if (p.matchBreakdown) matchBreakdowns[p.id] = p.matchBreakdown;
    }
  }

  const maxMatch = Math.max(0, ...selected.map((p) => matchBreakdowns[p.id]?.total ?? 0));

  const rows: ComparisonRow[] = [
    {
      group: 'Price & Provenance',
      label: 'Price (INR)',
      values: selected.map((p) => ({
        productId: p.id,
        display: `₹${p.priceInr.toLocaleString('en-IN')} (${formatPriceTag(p)})`,
        isWinner: canHighlightWinners && p.priceInr === lowestPrice,
      })),
    },
    {
      group: 'Price & Provenance',
      label: 'Data Source & Date',
      values: selected.map((p) => ({
        productId: p.id,
        display: `${p.dataSource ?? 'Curated snapshot'}${p.lastUpdated ? ` · ${p.lastUpdated}` : ''}`,
        isWinner: false,
      })),
    },
    {
      group: 'Price & Provenance',
      label: 'Customer Rating',
      values: selected.map((p) => ({
        productId: p.id,
        display: `${p.avgRating.toFixed(1)} / 5 (${p.reviewCount.toLocaleString('en-IN')})`,
        isWinner: canHighlightWinners && p.avgRating === maxRating,
      })),
    },
    {
      group: 'Price & Provenance',
      label: 'Warranty',
      values: selected.map((p) => ({
        productId: p.id,
        display: `${p.warrantyMonths} months`,
        isWinner: canHighlightWinners && p.warrantyMonths === maxWarranty,
      })),
    },
    {
      group: 'Performance',
      label: 'Processor',
      values: selected.map((p) => ({
        productId: p.id,
        display: p.specs.processor,
        isWinner: canHighlightWinners && p.specs.processorTier === maxProcTier,
      })),
    },
    {
      group: 'Performance',
      label: 'RAM',
      values: selected.map((p) => ({
        productId: p.id,
        display: `${p.specs.ramGb} GB`,
        isWinner: canHighlightWinners && p.specs.ramGb === maxRam,
      })),
    },
    {
      group: 'Performance',
      label: 'Storage',
      values: selected.map((p) => ({
        productId: p.id,
        display: `${p.specs.storageGb >= 1024 ? `${p.specs.storageGb / 1024} TB` : `${p.specs.storageGb} GB`} ${p.specs.storageType}`,
        isWinner: canHighlightWinners && p.specs.storageGb === maxStorage,
      })),
    },
    {
      group: 'Performance',
      label: selected.every((p) => p.category === 'laptop') ? 'Graphics / GPU' : selected.every((p) => p.category === 'smartphone') ? 'Camera System' : 'GPU / Camera',
      values: selected.map((p) => ({
        productId: p.id,
        display: p.specs.cameraOrGpu,
        isWinner: false,
      })),
    },
    {
      group: 'Display',
      label: 'Panel',
      values: selected.map((p) => ({
        productId: p.id,
        display: `${p.specs.displaySizeIn}" · ${p.specs.displaySpec}`,
        isWinner: false,
      })),
    },
    {
      group: 'Display',
      label: 'Refresh Rate',
      values: selected.map((p) => ({
        productId: p.id,
        display: `${p.specs.refreshRateHz} Hz`,
        isWinner: canHighlightWinners && p.specs.refreshRateHz === maxRefresh,
      })),
    },
    {
      group: 'Battery & Build',
      label: 'Battery Capacity',
      values: selected.map((p) => ({
        productId: p.id,
        display: `${p.specs.batterySpec} (~${p.specs.batteryHoursEst} hrs)`,
        isWinner: canHighlightWinners && p.specs.batteryHoursEst === maxBattery,
      })),
    },
    {
      group: 'Battery & Build',
      label: 'Weight',
      values: selected.map((p) => ({
        productId: p.id,
        display: formatWeight(p),
        isWinner: canHighlightWinners && p.specs.weightKg === minWeight,
      })),
    },
    {
      group: 'Battery & Build',
      label: 'OS & Build',
      values: selected.map((p) => ({
        productId: p.id,
        display: `${p.specs.os} · ${p.specs.buildMaterial}`,
        isWinner: false,
      })),
    },
    {
      group: 'SmartBuy Scores',
      label: 'Value Score (Category-normalized)',
      values: selected.map((p) => ({
        productId: p.id,
        display: `${p.valueScore} / 100`,
        isWinner: canHighlightWinners && p.valueScore === maxValue,
      })),
    },
    {
      group: 'SmartBuy Scores',
      label: 'Match Score (Weighted 5-Factor)',
      values: selected.map((p) => {
        const score = matchBreakdowns[p.id]?.total ?? 0;
        return {
          productId: p.id,
          display: `${score} / 100`,
          isWinner: canHighlightWinners && score === maxMatch,
        };
      }),
    },
    {
      group: 'SmartBuy Scores',
      label: 'Review Authenticity Indicators',
      values: selected.map((p) => {
        const integrity = analyses[p.id]?.integrityScore ?? 85;
        const flagged = analyses[p.id]?.flaggedCount ?? 0;
        const totalRev = analyses[p.id]?.totalReviews ?? 0;
        return {
          productId: p.id,
          display: `${integrity}/100 (${flagged}/${totalRev} flagged)`,
          isWinner: canHighlightWinners && integrity === maxIntegrity,
        };
      }),
    },
  ];

  const prosCons: Record<string, { pros: string[]; cons: string[] }> = {};
  for (const p of selected) {
    const sameCatPeers = selected.filter((x) => x.category === p.category);
    prosCons[p.id] = buildProductProsCons(p, sameCatPeers, analyses[p.id]);
  }

  let bestMatchId: string | null = null;
  let bestMatchReason = '';
  let takeaway = '';
  let mixedCategoryNotice: string | undefined;

  if (isMixedCategory) {
    mixedCategoryNotice = 'You selected both laptops and smartphones. Cross-category winner highlights are paused because battery (Wh vs mAh), weight (kg vs g), and display sizes are not directly comparable across device types.';
    bestMatchReason = 'Compare laptops with laptops and smartphones with smartphones for an exact head-to-head winner.';
    takeaway = 'Each device shows its own category-normalized Value Score and Match Score. Remove one device type to unlock direct head-to-head winner badges.';
  } else {
    const sorted = [...selected].sort((a, b) => (matchBreakdowns[b.id]?.total ?? 0) - (matchBreakdowns[a.id]?.total ?? 0));
    const winner = sorted[0];
    const runnerUp = sorted[1];
    bestMatchId = winner?.id ?? null;
    if (winner && runnerUp) {
      const priceDiff = Math.abs(winner.priceInr - runnerUp.priceInr);
      const cheaper = winner.priceInr <= runnerUp.priceInr ? winner : runnerUp;
      const faster = winner.specs.processorTier >= runnerUp.specs.processorTier ? winner : runnerUp;
      bestMatchReason = buildMatchReason(
        winner,
        fullContext,
        analyses[winner.id]?.integrityScore ?? 85,
        matchBreakdowns[winner.id]?.useCaseMatch ?? 70
      );
      takeaway = `In simple terms: ${winner.name} ranks #1 (${matchBreakdowns[winner.id]?.total ?? 0}/100 vs ${matchBreakdowns[runnerUp.id]?.total ?? 0}/100). ${cheaper.name} costs ₹${priceDiff.toLocaleString('en-IN')} less, while ${faster.name} has the stronger processor (${faster.specs.processor}).`;
    } else if (winner) {
      bestMatchReason = buildMatchReason(
        winner,
        fullContext,
        analyses[winner.id]?.integrityScore ?? 85,
        matchBreakdowns[winner.id]?.useCaseMatch ?? 70
      );
      takeaway = `Add a second ${winner.category} to see side-by-side price and performance trade-offs.`;
    }
  }

  return {
    products: selected,
    rows,
    prosCons,
    bestMatchId,
    bestMatchReason,
    isMixedCategory,
    mixedCategoryNotice,
    takeaway,
    weights,
    matchBreakdowns,
  };
}
