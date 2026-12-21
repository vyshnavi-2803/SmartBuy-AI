export type ProductCategory = 'laptop' | 'smartphone';

export type PriceStatus = 'curated' | 'updated' | 'live';

export interface ProductSpecs {
  processor: string;
  processorTier: number; // 1-10 normalized performance tier within category
  ramGb: number;
  storageGb: number;
  storageType: string;
  displaySizeIn: number;
  displaySpec: string;
  refreshRateHz: number;
  batterySpec: string;
  batteryHoursEst: number;
  weightKg: number;
  cameraOrGpu: string;
  os: string;
  buildMaterial: string;
  connectivity: string;
  useCaseTags: string[];
}

export interface PricePoint {
  date: string; // e.g. 'Jul 2026'
  priceInr: number;
  source: string;
}

export interface FlaggedSignal {
  type: 'duplicate' | 'burst' | 'mismatch' | 'promo';
  severity: 'low' | 'medium' | 'high';
  detail: string;
  similarityPct?: number;
  clusterSize?: number;
}

export interface ReviewItem {
  id: string;
  productId: string;
  reviewerName: string;
  rating: number; // 1-5
  title: string;
  body: string;
  verifiedPurchase: boolean;
  reviewDate: string; // YYYY-MM-DD
  sentimentLabel?: 'positive' | 'neutral' | 'negative';
  sentimentScore?: number; // -1 to 1
  isFlaggedSuspicious?: boolean;
  suspiciousReasons?: string[];
  flaggedSignals?: FlaggedSignal[];
}

export type SampleConfidence = 'none' | 'low' | 'moderate' | 'good';

export interface AspectSentiment {
  aspect: string;
  mentions: number;
  positiveCount: number;
  neutralCount: number;
  negativeCount: number;
  score: number; // 0-100 positive share score
  sampleConfidence: SampleConfidence;
}

export interface MatchWeights {
  specFit: number;
  budgetValue: number;
  useCaseMatch: number;
  reviewTrust: number;
  brandMatch: number;
}

export interface MatchBreakdown {
  specFit: number; // 0-100
  budgetValue: number; // 0-100
  useCaseMatch: number; // 0-100
  reviewTrust: number; // 0-100
  brandMatch: number; // 0-100
  weights: MatchWeights;
  contributions: {
    specFit: number;
    budgetValue: number;
    useCaseMatch: number;
    reviewTrust: number;
    brandMatch: number;
  };
  lowUseCaseNote?: string;
  total: number; // Strictly Math.round(sum of factor * weight)
}

export interface ValueScoreBreakdown {
  overall: number; // 0-100
  specScore: number;
  priceFairness: number;
  ratingScore: number;
  trustScore: number;
  warrantyScore: number;
}

export interface ReviewAnalysis {
  productId: string;
  totalReviews: number;
  avgRating: number;
  positivePct: number;
  neutralPct: number;
  negativePct: number;
  summaryText: string;
  topPros: string[];
  topCons: string[];
  integrityScore: number; // 0-100
  flaggedCount: number;
  suspiciousSummary: string;
  sampleConfidence: 'low' | 'moderate' | 'good';
  confidenceNote: string;
  sentimentSummaryLabel: string;
  authenticitySummaryLabel: string;
  analyzedBy: 'algorithm' | 'gemini';
  analyzedAt: string;
  aspectSentiments: AspectSentiment[];
  evidenceHighlights: {
    positiveQuote?: { reviewerName: string; rating: number; quote: string };
    negativeQuote?: { reviewerName: string; rating: number; quote: string };
  };
  ratingDistribution: { rating: number; count: number; avgSentiment: number }[];
  reviews: ReviewItem[];
}

export interface Product {
  id: string;
  name: string;
  brand: string;
  category: ProductCategory;
  priceInr: number;
  originalPriceInr: number;
  avgRating: number;
  reviewCount: number;
  warrantyMonths: number;
  releaseYear: number;
  imageKey: 'ultrabook' | 'gaming' | 'student' | 'flagship_phone' | 'camera_phone' | 'vector';
  tagline: string;
  specs: ProductSpecs;
  priceHistory: PricePoint[];
  valueScore: number;
  valueBreakdown?: ValueScoreBreakdown;
  integrityScore?: number;
  flaggedReviewsCount?: number;
  matchScore?: number;
  matchReason?: string;
  matchBreakdown?: MatchBreakdown;
  semanticScore?: number;
  dataSource?: string;
  priceStatus?: PriceStatus;
  lastUpdated?: string;
  prosCons?: { pros: string[]; cons: string[] };
}

export interface ExtractedContext {
  category: 'all' | ProductCategory;
  budgetMin: number | null;
  budgetMax: number | null;
  useCases: string[];
  brands: string[];
  priorities: string[];
  minRamGb: number | null;
  searchQuery: string;
  budgetConflict?: string | null;
  splitCategories?: boolean;
}

export interface PickReasons {
  bestOverallReason?: string;
  bestBudgetReason?: string;
  bestPerformanceReason?: string;
}

export interface CategoryRecommendationBucket {
  category: ProductCategory;
  bestOverall: Product | null;
  bestBudget: Product | null;
  bestPerformance: Product | null;
  pickReasons: PickReasons;
  ranked: Product[];
  budgetNotice?: string;
  weights: MatchWeights;
}

export interface RankedRecommendations {
  bestOverall: Product | null;
  bestBudget: Product | null;
  bestPerformance: Product | null;
  pickReasons: PickReasons;
  weights: MatchWeights;
  budgetNotice?: string;
  isMixedCategory?: boolean;
  byCategory?: {
    laptops: CategoryRecommendationBucket;
    smartphones: CategoryRecommendationBucket;
  };
  ranked: Product[];
}

export interface ComparisonRow {
  group: string;
  label: string;
  values: { productId: string; display: string; isWinner: boolean }[];
}

export interface ComparisonResult {
  products: Product[];
  rows: ComparisonRow[];
  prosCons: Record<string, { pros: string[]; cons: string[] }>;
  bestMatchId: string | null;
  bestMatchReason: string;
  isMixedCategory?: boolean;
  mixedCategoryNotice?: string;
  takeaway?: string;
  weights?: MatchWeights;
  matchBreakdowns?: Record<string, MatchBreakdown>;
}

export interface ChatTurnMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  engine?: 'gemini' | 'local-nlp';
  fallbackNotice?: string;
  recommendedIds?: string[];
  productSnapshots?: Record<string, Product>;
  matchBreakdowns?: Record<string, { total: number; reason: string; breakdown?: MatchBreakdown }>;
  picks?: {
    bestOverallId?: string;
    bestBudgetId?: string;
    bestPerformanceId?: string;
  };
  pickReasons?: PickReasons;
  isMixedCategory?: boolean;
  byCategory?: {
    laptops: CategoryRecommendationBucket;
    smartphones: CategoryRecommendationBucket;
  };
  weights?: MatchWeights;
  budgetNotice?: string;
  activeContextSnapshot?: ExtractedContext;
  followUpSuggestions?: string[];
  createdAt: string;
}

export interface WishlistRecord {
  userId: string;
  productId: string;
  productName: string;
  brand: string;
  category: ProductCategory;
  priceInr: number;
  valueScore: number;
  addedAtMs?: number;
}

export interface ChatSessionRecord {
  id: string;
  userId: string;
  title: string;
  contextSummary: string;
  category: 'all' | ProductCategory;
  budgetMax: number;
  messageCount: number;
  updatedAtMs?: number;
  createdAtMs?: number;
}

export type AppRoute = 'home' | 'advisor' | 'catalog' | 'compare' | 'reviews' | 'wishlist' | 'history';
