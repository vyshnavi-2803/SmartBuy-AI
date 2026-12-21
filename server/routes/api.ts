import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { loadCatalogStore, saveCatalogStore } from '../data/catalogRepository.ts';
import {
  compareProducts,
  computeValueScore,
  cosineSimilarity,
  scoreAndRankProducts,
} from '../engines/scoring.ts';
import {
  buildExtractiveSummary,
  composeLocalAdvisorReply,
  computeTfidfScores,
  extractLocalContext,
} from '../engines/localNlp.ts';
import { runSuspiciousReviewAnalysis } from '../engines/suspiciousReviews.ts';
import {
  analyzeReviewsWithGemini,
  embedTexts,
  extractQueryContext,
  generateAdvisorResponse,
  getProductEmbeddings,
} from '../services/gemini.ts';
import { getPriceFeedStatus, syncLivePrices } from '../services/priceFeed.ts';
import { optionalAuth, requireAdmin, type AuthedRequest } from '../middleware/auth.ts';
import type { ExtractedContext, MatchBreakdown, Product, ReviewAnalysis, ReviewItem } from '../../src/types.ts';

export const apiRouter = Router();

// Once a project returns 403 (billing/free-tier unavailable), avoid spamming failing Gemini calls
let geminiBillingBlocked = false;

function isBillingOrPermissionError(error: unknown): boolean {
  const raw = error instanceof Error ? error.message : String(error);
  return /free tier is not available|billing|PERMISSION_DENIED|API_KEY_INVALID|403/i.test(raw);
}

// Editable JSON-backed catalog store (auto-seeds 36 curated products & reviews into ./data/)
const initialStore = loadCatalogStore();
let catalogProducts: Product[] = initialStore.products.map((p) => ({ ...p }));
let reviewsByProduct: Record<string, ReviewItem[]> = { ...initialStore.reviewsByProduct };
const reviewAnalyses: Record<string, ReviewAnalysis> = {};

function recalculateCatalogScores() {
  const laptops = catalogProducts.filter((p) => p.category === 'laptop');
  const phones = catalogProducts.filter((p) => p.category === 'smartphone');
  for (const product of catalogProducts) {
    const analysis = reviewAnalyses[product.id];
    const peers = product.category === 'laptop' ? laptops : phones;
    const breakdown = computeValueScore(product, peers, analysis);
    product.valueScore = breakdown.overall;
    product.valueBreakdown = breakdown;
    product.integrityScore = analysis?.integrityScore ?? 85;
    product.flaggedReviewsCount = analysis?.flaggedCount ?? 0;
  }
}

function rebuildAllAnalyses() {
  for (const key of Object.keys(reviewAnalyses)) {
    delete reviewAnalyses[key];
  }
  for (const product of catalogProducts) {
    const reviews = reviewsByProduct[product.id] ?? [];
    reviewAnalyses[product.id] = runSuspiciousReviewAnalysis(product, reviews);
  }
  recalculateCatalogScores();
}

function persistCatalog() {
  saveCatalogStore(catalogProducts, reviewsByProduct);
}

function slugifyId(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return base || `product-${Date.now()}`;
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function currentMonthLabel(): string {
  return new Date().toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
}

rebuildAllAnalyses();

// Lightweight deterministic keyword extractor for instant catalog filtering
function quickKeywordContext(query: string): ExtractedContext {
  const lower = query.toLowerCase();
  let category: 'all' | 'laptop' | 'smartphone' = 'all';
  if (/laptop|notebook|macbook|thinkpad|ultrabook|rtx|coding laptop|zenbook|yoga|legion|book4|g15/.test(lower)) category = 'laptop';
  else if (/phone|smartphone|mobile|5g|iphone|pixel|android|camera phone|redmi|xiaomi|realme|civi/.test(lower)) category = 'smartphone';

  let budgetMax: number | null = null;
  const lakhMatch = lower.match(/(?:under|below|max|within|around|budget)?\s*₹?\s*(\d+(?:\.\d+)?)\s*(?:lakh|lac|l)\b/);
  const kMatch = lower.match(/(?:under|below|max|within|around|budget)?\s*₹?\s*(\d+(?:\.\d+)?)\s*k\b/);
  const numMatch = lower.match(/(?:under|below|max|within|budget)\s*₹?\s*([\d,]{4,7})/);
  if (lakhMatch) budgetMax = Math.round(parseFloat(lakhMatch[1]) * 100000);
  else if (kMatch) budgetMax = Math.round(parseFloat(kMatch[1]) * 1000);
  else if (numMatch) budgetMax = parseInt(numMatch[1].replace(/,/g, ''), 10);

  const useCaseCandidates = ['coding', 'gaming', 'student', 'camera', 'battery', 'creator', 'office', 'portability', 'budget', 'ml-ai', 'display', 'everyday'];
  const useCases = useCaseCandidates.filter((u) => lower.includes(u) || (u === 'ml-ai' && /\b(ai|ml|machine learning|deep learning)\b/.test(lower)));

  const brandCandidates = Array.from(new Set(catalogProducts.map((p) => p.brand)));
  const brands = brandCandidates.filter((b) => lower.includes(b.toLowerCase()));

  const ramMatch = lower.match(/(\d+)\s*gb\s*ram/);
  const minRamGb = ramMatch ? parseInt(ramMatch[1], 10) : null;

  return {
    category,
    budgetMin: null,
    budgetMax,
    useCases,
    brands,
    priorities: [],
    minRamGb,
    searchQuery: query,
  };
}

// GET /api/auth/me — Verify caller's Firebase ID token and admin status
apiRouter.get('/auth/me', optionalAuth, (req: AuthedRequest, res: Response) => {
  if (!req.authUser) {
    res.json({ authenticated: false, email: null, isAdmin: false });
    return;
  }
  res.json({
    authenticated: true,
    email: req.authUser.email,
    isAdmin: req.authUser.isAdmin,
  });
});

// GET /api/prices/status — Honest external retail price API configuration status
apiRouter.get('/prices/status', (_req: Request, res: Response) => {
  res.json(getPriceFeedStatus());
});

// POST /api/prices/refresh — Sync verified external prices if PRICE_API_* configured (admin only)
apiRouter.post('/prices/refresh', requireAdmin, async (_req: Request, res: Response) => {
  try {
    const result = await syncLivePrices(catalogProducts);
    if (result.syncedCount > 0) {
      recalculateCatalogScores();
      persistCatalog();
    }
    res.json(result);
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Unable to sync external prices.' });
  }
});

// GET /api/health/ai — Transparent AI engine & catalog store health (never exposes keys)
apiRouter.get('/health/ai', (_req: Request, res: Response) => {
  const configured = Boolean(process.env.GEMINI_API_KEY);
  const available = configured && !geminiBillingBlocked;
  const totalReviews = Object.values(reviewsByProduct).reduce((sum, list) => sum + list.length, 0);
  res.json({
    geminiConfigured: configured,
    geminiAvailable: available,
    geminiBillingBlocked,
    activeEngine: available ? 'gemini' : 'local-nlp',
    totalProducts: catalogProducts.length,
    laptops: catalogProducts.filter((p) => p.category === 'laptop').length,
    smartphones: catalogProducts.filter((p) => p.category === 'smartphone').length,
    totalReviews,
    dataStore: 'json',
    priceFeed: getPriceFeedStatus(),
  });
});

// GET /api/products — Filtered, sorted & optional semantic/natural-language search
apiRouter.get('/products', async (req: Request, res: Response) => {
  try {
    const category = typeof req.query.category === 'string' ? req.query.category : 'all';
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const budgetMin = req.query.budgetMin ? Number(req.query.budgetMin) : null;
    const budgetMax = req.query.budgetMax ? Number(req.query.budgetMax) : null;
    const minRam = req.query.minRam ? Number(req.query.minRam) : null;
    const sort = typeof req.query.sort === 'string' ? req.query.sort : 'value';
    const brandsParam = typeof req.query.brands === 'string' && req.query.brands.trim()
      ? req.query.brands.split(',').map((b) => b.trim().toLowerCase()).filter(Boolean)
      : [];

    let list = [...catalogProducts];
    let usedSemantic = false;
    const semanticScores: Record<string, number> = {};

    const inferred = q ? quickKeywordContext(q) : null;

    if (category === 'laptop' || category === 'smartphone') {
      list = list.filter((p) => p.category === category);
    } else if (inferred && inferred.category !== 'all') {
      list = list.filter((p) => p.category === inferred.category);
    }

    const effectiveMax = budgetMax && budgetMax > 0 ? budgetMax : inferred?.budgetMax ?? null;
    if (effectiveMax && Number.isFinite(effectiveMax)) {
      list = list.filter((p) => p.priceInr <= effectiveMax);
    }
    if (budgetMin && Number.isFinite(budgetMin)) {
      list = list.filter((p) => p.priceInr >= budgetMin);
    }
    if (minRam && Number.isFinite(minRam)) {
      list = list.filter((p) => p.specs.ramGb >= minRam);
    }
    if (brandsParam.length > 0) {
      list = list.filter((p) => brandsParam.includes(p.brand.toLowerCase()));
    }

    if (q) {
      if (process.env.GEMINI_API_KEY && !geminiBillingBlocked) {
        try {
          const [productVecs, queryVecs] = await Promise.all([
            getProductEmbeddings(list),
            embedTexts([q]),
          ]);
          const qVec = queryVecs[0];
          if (qVec?.length) {
            usedSemantic = true;
            for (const p of list) {
              const pVec = productVecs[p.id];
              if (pVec) {
                semanticScores[p.id] = cosineSimilarity(qVec, pVec);
              }
            }
          }
        } catch (err) {
          if (isBillingOrPermissionError(err)) geminiBillingBlocked = true;
        }
      }

      if (!usedSemantic) {
        const tfidf = computeTfidfScores(q, list);
        const maxScore = Math.max(0, ...Object.values(tfidf));
        if (maxScore > 0) {
          usedSemantic = true;
          Object.assign(semanticScores, tfidf);
          const mapped = list.map((p) => ({
            ...p,
            semanticScore: Number((tfidf[p.id] ?? 0).toFixed(3)),
          }));
          const strong = mapped.filter((p) => (p.semanticScore ?? 0) > 0.04);
          list = strong.length > 0 ? strong : mapped;
        }
      } else {
        list = list.map((p) => ({
          ...p,
          semanticScore: semanticScores[p.id] !== undefined ? Number(semanticScores[p.id].toFixed(3)) : undefined,
        }));
      }
    }

    if (usedSemantic && sort === 'value') {
      list.sort((a, b) => (b.semanticScore ?? 0) * 0.65 + (b.valueScore / 100) * 0.35 - ((a.semanticScore ?? 0) * 0.65 + (a.valueScore / 100) * 0.35));
    } else if (sort === 'price-asc') {
      list.sort((a, b) => a.priceInr - b.priceInr);
    } else if (sort === 'price-desc') {
      list.sort((a, b) => b.priceInr - a.priceInr);
    } else if (sort === 'rating') {
      list.sort((a, b) => b.avgRating - a.avgRating || b.reviewCount - a.reviewCount);
    } else if (sort === 'newest') {
      list.sort((a, b) => b.releaseYear - a.releaseYear || b.valueScore - a.valueScore);
    } else {
      list.sort((a, b) => b.valueScore - a.valueScore);
    }

    res.json({
      products: list,
      total: list.length,
      brands: Array.from(new Set(catalogProducts.map((p) => p.brand))).sort(),
      semanticSearchUsed: usedSemantic,
      appliedInferredBudgetMax: inferred?.budgetMax ?? null,
    });
  } catch (error) {
    console.error('GET /api/products error:', error);
    res.status(500).json({ error: 'Unable to load products right now.' });
  }
});

// ── CATALOG MANAGEMENT CRUD (persisted to ./data/products.json & ./data/reviews.json) ──
const productSpecsSchema = z.object({
  processor: z.string().min(2).max(120),
  processorTier: z.number().min(1).max(10).default(7),
  ramGb: z.number().int().min(2).max(128),
  storageGb: z.number().int().min(64).max(4096),
  storageType: z.string().min(2).max(40).default('NVMe SSD'),
  displaySizeIn: z.number().min(4).max(20).default(14),
  displaySpec: z.string().min(2).max(100),
  refreshRateHz: z.number().int().min(60).max(360).default(120),
  batterySpec: z.string().min(2).max(80),
  batteryHoursEst: z.number().min(2).max(48).default(10),
  weightKg: z.number().min(0.1).max(5).default(1.4),
  cameraOrGpu: z.string().min(2).max(120),
  os: z.string().min(2).max(60).default('Windows 11 Home'),
  buildMaterial: z.string().min(2).max(80).default('Aluminum chassis'),
  connectivity: z.string().min(2).max(120).default('Wi-Fi 6, Bluetooth 5.3, USB-C'),
  useCaseTags: z.array(z.string().min(1)).max(8).default(['everyday']),
});

const createProductSchema = z.object({
  id: z.string().min(2).max(64).optional(),
  name: z.string().min(2).max(120),
  brand: z.string().min(1).max(50),
  category: z.enum(['laptop', 'smartphone']),
  priceInr: z.number().int().min(5000).max(500000),
  originalPriceInr: z.number().int().min(5000).max(600000).optional(),
  avgRating: z.number().min(1).max(5).default(4.2),
  reviewCount: z.number().int().min(0).default(0),
  warrantyMonths: z.number().int().min(6).max(60).default(12),
  releaseYear: z.number().int().min(2020).max(2028).default(2026),
  imageKey: z.enum(['ultrabook', 'gaming', 'student', 'flagship_phone', 'camera_phone', 'vector']).optional(),
  tagline: z.string().min(4).max(240),
  specs: productSpecsSchema,
  dataSource: z.string().max(80).optional(),
});

const updateProductSchema = createProductSchema.partial();

apiRouter.post('/products', requireAdmin, (req: Request, res: Response) => {
  const parsed = createProductSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid product payload.' });
    return;
  }

  const input = parsed.data;
  let id = input.id ? slugifyId(input.id) : slugifyId(input.name);
  if (catalogProducts.some((p) => p.id === id)) {
    id = `${id}-${Math.floor(100 + Math.random() * 900)}`;
  }

  const orig = input.originalPriceInr && input.originalPriceInr >= input.priceInr
    ? input.originalPriceInr
    : Math.round(input.priceInr * 1.12);

  const defaultImageKey = input.category === 'laptop' ? 'ultrabook' : 'flagship_phone';

  const product: Product = {
    id,
    name: input.name,
    brand: input.brand,
    category: input.category,
    priceInr: input.priceInr,
    originalPriceInr: orig,
    avgRating: input.avgRating,
    reviewCount: input.reviewCount,
    warrantyMonths: input.warrantyMonths,
    releaseYear: input.releaseYear,
    imageKey: input.imageKey ?? defaultImageKey,
    tagline: input.tagline,
    specs: input.specs,
    priceHistory: [
      { date: currentMonthLabel(), priceInr: input.priceInr, source: input.dataSource ?? 'Manual Catalog Entry' },
    ],
    valueScore: 75,
    priceStatus: 'updated',
    dataSource: input.dataSource ?? 'Catalog Manager Entry',
    lastUpdated: todayIso(),
  };

  catalogProducts.push(product);
  reviewsByProduct[id] = [];
  reviewAnalyses[id] = runSuspiciousReviewAnalysis(product, []);
  recalculateCatalogScores();
  persistCatalog();

  res.status(201).json({ product, reviewAnalysis: reviewAnalyses[id] });
});

apiRouter.put('/products/:id', requireAdmin, (req: Request, res: Response) => {
  const idx = catalogProducts.findIndex((p) => p.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }

  const parsed = updateProductSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid update payload.' });
    return;
  }

  const existing = catalogProducts[idx];
  const input = parsed.data;
  const priceChanged = input.priceInr !== undefined && input.priceInr !== existing.priceInr;

  const updatedHistory = [...existing.priceHistory];
  if (priceChanged && input.priceInr !== undefined) {
    updatedHistory.push({
      date: currentMonthLabel(),
      priceInr: input.priceInr,
      source: 'Updated via Manager',
    });
    if (updatedHistory.length > 12) updatedHistory.shift();
  }

  const updated: Product = {
    ...existing,
    ...input,
    id: existing.id, // Immutable primary key
    specs: input.specs ? { ...existing.specs, ...input.specs } : existing.specs,
    priceHistory: updatedHistory,
    priceStatus: 'updated',
    dataSource: input.dataSource ?? existing.dataSource ?? 'Catalog Manager Entry',
    lastUpdated: todayIso(),
  };

  catalogProducts[idx] = updated;
  reviewAnalyses[updated.id] = runSuspiciousReviewAnalysis(updated, reviewsByProduct[updated.id] ?? []);
  recalculateCatalogScores();
  persistCatalog();

  res.json({ product: updated, reviewAnalysis: reviewAnalyses[updated.id] });
});

apiRouter.delete('/products/:id', requireAdmin, (req: Request, res: Response) => {
  const idx = catalogProducts.findIndex((p) => p.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }

  const [removed] = catalogProducts.splice(idx, 1);
  delete reviewsByProduct[removed.id];
  delete reviewAnalyses[removed.id];
  recalculateCatalogScores();
  persistCatalog();

  res.json({ deletedId: removed.id, totalProducts: catalogProducts.length });
});

const addReviewSchema = z.object({
  reviewerName: z.string().min(2).max(60),
  rating: z.number().int().min(1).max(5),
  title: z.string().min(2).max(120),
  body: z.string().min(5).max(1000),
  verifiedPurchase: z.boolean().default(true),
  reviewDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

apiRouter.post('/products/:id/reviews', requireAdmin, (req: Request, res: Response) => {
  const product = catalogProducts.find((p) => p.id === req.params.id);
  if (!product) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }

  const parsed = addReviewSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid review fields.' });
    return;
  }

  const newReview: ReviewItem = {
    id: `${product.id}-rev-${Date.now()}`,
    productId: product.id,
    reviewerName: parsed.data.reviewerName,
    rating: parsed.data.rating,
    title: parsed.data.title,
    body: parsed.data.body,
    verifiedPurchase: parsed.data.verifiedPurchase,
    reviewDate: parsed.data.reviewDate ?? todayIso(),
  };

  if (!reviewsByProduct[product.id]) reviewsByProduct[product.id] = [];
  reviewsByProduct[product.id].unshift(newReview);

  // Immediately re-run aspect sentiment & anomaly indicator analysis and update Value Score
  const analysis = runSuspiciousReviewAnalysis(product, reviewsByProduct[product.id]);
  analysis.summaryText = buildExtractiveSummary(product, analysis.reviews).replace(/\*\*/g, '');
  reviewAnalyses[product.id] = analysis;

  product.reviewCount = Math.max(product.reviewCount + 1, reviewsByProduct[product.id].length);
  product.avgRating = analysis.avgRating;
  product.lastUpdated = todayIso();

  recalculateCatalogScores();
  persistCatalog();

  res.status(201).json({ review: newReview, product, analysis });
});

apiRouter.get('/catalog/export', (_req: Request, res: Response) => {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', `attachment; filename="smartbuy-catalog-${todayIso()}.json"`);
  res.send(JSON.stringify({
    exportedAt: new Date().toISOString(),
    version: 2,
    products: catalogProducts,
    reviewsByProduct,
  }, null, 2));
});

const importCatalogSchema = z.object({
  products: z.array(z.object({
    id: z.string().min(1),
    name: z.string().min(2),
    brand: z.string().min(1),
    category: z.enum(['laptop', 'smartphone']),
    priceInr: z.number().positive(),
    originalPriceInr: z.number().positive(),
    avgRating: z.number().min(1).max(5),
    reviewCount: z.number().min(0),
    warrantyMonths: z.number().min(0),
    releaseYear: z.number().int(),
    imageKey: z.enum(['ultrabook', 'gaming', 'student', 'flagship_phone', 'camera_phone', 'vector']),
    tagline: z.string(),
    specs: productSpecsSchema,
    priceHistory: z.array(z.object({ date: z.string(), priceInr: z.number(), source: z.string() })).default([]),
    valueScore: z.number().default(75),
    dataSource: z.string().optional(),
    lastUpdated: z.string().optional(),
  })).min(1).max(250),
  reviewsByProduct: z.record(z.string(), z.array(z.any())).default({}),
});

apiRouter.post('/catalog/import', requireAdmin, (req: Request, res: Response) => {
  const parsed = importCatalogSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid catalog JSON structure.' });
    return;
  }

  catalogProducts = parsed.data.products.map((p) => ({
    ...p,
    priceStatus: 'updated',
    dataSource: p.dataSource ?? 'Imported JSON Catalog',
    lastUpdated: p.lastUpdated ?? todayIso(),
  }));
  reviewsByProduct = parsed.data.reviewsByProduct as Record<string, ReviewItem[]>;
  rebuildAllAnalyses();
  persistCatalog();

  res.json({
    importedProducts: catalogProducts.length,
    totalReviews: Object.values(reviewsByProduct).reduce((s, r) => s + r.length, 0),
  });
});

// GET /api/products/:id — Full specs, price history, review summary, and ±15% budget alternatives
apiRouter.get('/products/:id', (req: Request, res: Response) => {
  const product = catalogProducts.find((p) => p.id === req.params.id);
  if (!product) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }

  const analysis = reviewAnalyses[product.id];
  const minAlt = product.priceInr * 0.78;
  const maxAlt = product.priceInr * 1.18;
  const alternatives = catalogProducts
    .filter((p) => p.category === product.category && p.id !== product.id && p.priceInr >= minAlt && p.priceInr <= maxAlt)
    .sort((a, b) => b.valueScore - a.valueScore)
    .slice(0, 3);

  res.json({
    product,
    reviewAnalysis: analysis,
    alternatives,
  });
});

// POST /api/products/compare — Grounded side-by-side matrix (1-4 products)
const compareSchema = z.object({
  productIds: z.array(z.string().min(1)).min(1).max(4),
  budgetMax: z.number().positive().nullable().optional(),
  useCases: z.array(z.string()).optional(),
});

apiRouter.post('/products/compare', (req: Request, res: Response) => {
  const parsed = compareSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide between 1 and 4 valid product IDs to compare.' });
    return;
  }

  const selected = parsed.data.productIds
    .map((id) => catalogProducts.find((p) => p.id === id))
    .filter((p): p is Product => Boolean(p));

  const result = compareProducts(selected, reviewAnalyses, {
    budgetMax: parsed.data.budgetMax ?? null,
    useCases: parsed.data.useCases ?? [],
  });
  res.json(result);
});

// GET /api/reviews/:productId/analysis — Return cached sentiment, summary, aspects & anomaly indicators
apiRouter.get('/reviews/:productId/analysis', (req: Request, res: Response) => {
  const product = catalogProducts.find((p) => p.id === req.params.productId);
  if (!product) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }
  const analysis = reviewAnalyses[product.id];
  res.json({ product, analysis });
});

function formatGeminiError(error: unknown): { status: number; message: string } {
  const raw = error instanceof Error ? error.message : String(error);
  if (/free tier is not available|billing/i.test(raw)) {
    return {
      status: 403,
      message: 'The Gemini API key attached to this project requires billing to be enabled in AI Studio Settings > Secrets.',
    };
  }
  if (/API_KEY_INVALID|invalid api key|PERMISSION_DENIED/i.test(raw)) {
    return {
      status: 403,
      message: 'The Gemini API key is invalid or lacks permission. Please verify it in Settings > Secrets.',
    };
  }
  if (/RESOURCE_EXHAUSTED|429/.test(raw)) {
    return {
      status: 429,
      message: 'Gemini API rate limit or quota exceeded. Using local NLP engine instead.',
    };
  }
  return {
    status: 502,
    message: raw.length > 220 ? `${raw.slice(0, 220)}...` : raw,
  };
}

// POST /api/reviews/:productId/analyze — Run Gemini NLP if available, otherwise extractive NLP + aspect + anomaly engine
apiRouter.post('/reviews/:productId/analyze', async (req: Request, res: Response) => {
  const product = catalogProducts.find((p) => p.id === req.params.productId);
  if (!product) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }

  const rawReviews = reviewsByProduct[product.id] ?? [];

  if (process.env.GEMINI_API_KEY && !geminiBillingBlocked) {
    try {
      const aiResult = await analyzeReviewsWithGemini(product, rawReviews);

      const sentimentMap = new Map(aiResult.reviewSentiments.map((s) => [s.id, s]));
      const enrichedReviews = rawReviews.map((r) => {
        const s = sentimentMap.get(r.id);
        return {
          ...r,
          sentimentLabel: s?.label,
          sentimentScore: s?.score,
        };
      });

      const analysis = runSuspiciousReviewAnalysis(product, enrichedReviews);
      analysis.summaryText = aiResult.summaryText;
      analysis.topPros = aiResult.topPros.slice(0, 4);
      analysis.topCons = aiResult.topCons.slice(0, 3);
      analysis.analyzedBy = 'gemini';
      analysis.analyzedAt = new Date().toISOString();

      reviewAnalyses[product.id] = analysis;
      recalculateCatalogScores();

      res.json({ product, analysis });
      return;
    } catch (error) {
      if (isBillingOrPermissionError(error)) {
        geminiBillingBlocked = true;
      } else {
        const { status, message } = formatGeminiError(error);
        res.status(status).json({ error: message });
        return;
      }
    }
  }

  const analysis = runSuspiciousReviewAnalysis(product, rawReviews);
  analysis.summaryText = buildExtractiveSummary(product, analysis.reviews).replace(/\*\*/g, '');
  analysis.analyzedBy = 'algorithm';
  analysis.analyzedAt = new Date().toISOString();

  reviewAnalyses[product.id] = analysis;
  recalculateCatalogScores();

  res.json({ product, analysis });
});

// POST /api/recommend — Deterministic weighted personalized ranking
const recommendSchema = z.object({
  category: z.enum(['all', 'laptop', 'smartphone']).default('all'),
  budgetMax: z.number().positive().nullable().optional(),
  useCases: z.array(z.string()).default([]),
  brands: z.array(z.string()).default([]),
  minRamGb: z.number().positive().nullable().optional(),
});

apiRouter.post('/recommend', (req: Request, res: Response) => {
  const parsed = recommendSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid recommendation parameters.' });
    return;
  }
  const context: ExtractedContext = {
    category: parsed.data.category,
    budgetMin: null,
    budgetMax: parsed.data.budgetMax ?? null,
    useCases: parsed.data.useCases,
    brands: parsed.data.brands,
    priorities: [],
    minRamGb: parsed.data.minRamGb ?? null,
    searchQuery: '',
  };
  res.json(scoreAndRankProducts(catalogProducts, reviewAnalyses, context));
});

// POST /api/chat — Multi-turn grounded AI advisor with automatic local NLP fallback
const chatSchema = z.object({
  message: z.string().min(1).max(1200),
  context: z.object({
    category: z.enum(['all', 'laptop', 'smartphone']).default('all'),
    budgetMin: z.number().nullable().default(null),
    budgetMax: z.number().nullable().default(null),
    useCases: z.array(z.string()).default([]),
    brands: z.array(z.string()).default([]),
    priorities: z.array(z.string()).default([]),
    minRamGb: z.number().nullable().default(null),
    searchQuery: z.string().default(''),
    budgetConflict: z.string().nullable().optional(),
    splitCategories: z.boolean().optional(),
  }).optional(),
  history: z.array(z.object({
    role: z.enum(['user', 'assistant']),
    content: z.string(),
  })).max(20).default([]),
});

apiRouter.post('/chat', async (req: Request, res: Response) => {
  const parsed = chatSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter a valid shopping question (1–1,200 characters).' });
    return;
  }

  const prevContext: ExtractedContext = parsed.data.context ?? {
    category: 'all',
    budgetMin: null,
    budgetMax: null,
    useCases: [],
    brands: [],
    priorities: [],
    minRamGb: null,
    searchQuery: '',
  };

  let usedGemini = false;
  let fallbackNotice: string | undefined;
  let nextContext: ExtractedContext = prevContext;
  let reply = '';
  let followUpSuggestions: string[] = [];
  let rankedResult = scoreAndRankProducts(catalogProducts, reviewAnalyses, prevContext);

  if (process.env.GEMINI_API_KEY && !geminiBillingBlocked) {
    try {
      nextContext = await extractQueryContext(parsed.data.message, prevContext);

      const semanticScores: Record<string, number> = {};
      try {
        const candidatePool = nextContext.category === 'all'
          ? catalogProducts
          : catalogProducts.filter((p) => p.category === nextContext.category);
        const [productVecs, queryVecs] = await Promise.all([
          getProductEmbeddings(candidatePool),
          embedTexts([nextContext.searchQuery || parsed.data.message]),
        ]);
        const qVec = queryVecs[0];
        if (qVec?.length) {
          for (const p of candidatePool) {
            const pVec = productVecs[p.id];
            if (pVec) semanticScores[p.id] = cosineSimilarity(qVec, pVec);
          }
        }
      } catch (err) {
        if (isBillingOrPermissionError(err)) geminiBillingBlocked = true;
      }

      rankedResult = scoreAndRankProducts(catalogProducts, reviewAnalyses, nextContext, semanticScores);

      const aiReply = await generateAdvisorResponse({
        message: parsed.data.message,
        context: nextContext,
        bestOverall: rankedResult.bestOverall,
        bestBudget: rankedResult.bestBudget,
        bestPerformance: rankedResult.bestPerformance,
        topCandidates: rankedResult.ranked,
        analyses: reviewAnalyses,
        history: parsed.data.history,
      });
      reply = aiReply.reply;
      followUpSuggestions = aiReply.followUpSuggestions;
      usedGemini = true;
    } catch (error) {
      if (isBillingOrPermissionError(error)) {
        geminiBillingBlocked = true;
        fallbackNotice = 'Running Local NLP · TF-IDF engine (Gemini billing unavailable on this key).';
      } else {
        console.error('POST /api/chat error:', error);
        const { status, message } = formatGeminiError(error);
        res.status(status).json({ error: message });
        return;
      }
    }
  } else if (geminiBillingBlocked) {
    fallbackNotice = 'Running Local NLP · TF-IDF engine (Gemini billing unavailable on this key).';
  }

  if (!usedGemini) {
    nextContext = extractLocalContext(parsed.data.message, prevContext);
    const candidatePool = nextContext.category === 'all'
      ? catalogProducts
      : catalogProducts.filter((p) => p.category === nextContext.category);
    const tfidfScores = computeTfidfScores(parsed.data.message, candidatePool);
    rankedResult = scoreAndRankProducts(catalogProducts, reviewAnalyses, nextContext, tfidfScores);
    const composed = composeLocalAdvisorReply({
      message: parsed.data.message,
      context: nextContext,
      rankedResult,
      analyses: reviewAnalyses,
    });
    reply = composed.reply;
    followUpSuggestions = composed.followUpSuggestions;
  }

  const topProducts = rankedResult.isMixedCategory && rankedResult.byCategory
    ? [
        ...rankedResult.byCategory.laptops.ranked.slice(0, 3),
        ...rankedResult.byCategory.smartphones.ranked.slice(0, 3),
      ]
    : rankedResult.ranked.slice(0, 4);

  const matchBreakdowns: Record<string, { total: number; reason: string; breakdown?: MatchBreakdown }> = {};
  const productSnapshots: Record<string, Product> = {};
  for (const p of topProducts) {
    productSnapshots[p.id] = p;
    matchBreakdowns[p.id] = {
      total: p.matchScore ?? 0,
      reason: p.matchReason ?? '',
      breakdown: p.matchBreakdown,
    };
  }
  // Ensure verdict picks are also in productSnapshots & matchBreakdowns
  const verdictItems = [
    rankedResult.bestOverall,
    rankedResult.bestBudget,
    rankedResult.bestPerformance,
    rankedResult.byCategory?.laptops.bestOverall,
    rankedResult.byCategory?.laptops.bestBudget,
    rankedResult.byCategory?.laptops.bestPerformance,
    rankedResult.byCategory?.smartphones.bestOverall,
    rankedResult.byCategory?.smartphones.bestBudget,
    rankedResult.byCategory?.smartphones.bestPerformance,
  ].filter((p): p is Product => Boolean(p));

  for (const p of verdictItems) {
    productSnapshots[p.id] = p;
    if (!matchBreakdowns[p.id]) {
      matchBreakdowns[p.id] = {
        total: p.matchScore ?? 0,
        reason: p.matchReason ?? '',
        breakdown: p.matchBreakdown,
      };
    }
  }

  // Trim byCategory ranked arrays to top 3 per category for crisp payload
  const byCategoryPayload = rankedResult.byCategory
    ? {
        laptops: { ...rankedResult.byCategory.laptops, ranked: rankedResult.byCategory.laptops.ranked.slice(0, 3) },
        smartphones: { ...rankedResult.byCategory.smartphones, ranked: rankedResult.byCategory.smartphones.ranked.slice(0, 3) },
      }
    : undefined;

  res.json({
    reply,
    followUpSuggestions,
    extractedContext: nextContext,
    engine: usedGemini ? 'gemini' : 'local-nlp',
    fallbackNotice,
    weights: rankedResult.weights,
    pickReasons: rankedResult.pickReasons,
    isMixedCategory: Boolean(rankedResult.isMixedCategory),
    byCategory: byCategoryPayload,
    budgetNotice: rankedResult.budgetNotice,
    matchBreakdowns,
    productSnapshots,
    recommendations: {
      bestOverall: rankedResult.bestOverall,
      bestBudget: rankedResult.bestBudget,
      bestPerformance: rankedResult.bestPerformance,
      topProducts,
    },
  });
});
