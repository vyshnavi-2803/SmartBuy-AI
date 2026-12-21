import type {
  CategoryRecommendationBucket,
  ComparisonResult,
  ExtractedContext,
  MatchBreakdown,
  MatchWeights,
  PickReasons,
  Product,
  ProductCategory,
  ProductSpecs,
  RankedRecommendations,
  ReviewAnalysis,
  ReviewItem,
} from '../types.ts';
import { auth } from './firebase.ts';

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

async function fetchAuthJson<T>(url: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  const currentUser = auth.currentUser;
  if (currentUser) {
    const token = await currentUser.getIdToken();
    headers.set('Authorization', `Bearer ${token}`);
  }
  return fetchJson<T>(url, { ...init, headers });
}

export interface AuthRoleStatus {
  authenticated: boolean;
  email: string | null;
  isAdmin: boolean;
}

export function fetchAuthStatus(): Promise<AuthRoleStatus> {
  return fetchAuthJson<AuthRoleStatus>('/api/auth/me');
}

export interface PriceFeedStatus {
  liveConfigured: boolean;
  providerHost: string | null;
  activeStatus: 'live' | 'curated';
  message: string;
}

export function fetchPriceFeedStatus(): Promise<PriceFeedStatus> {
  return fetchJson<PriceFeedStatus>('/api/prices/status');
}

export function refreshLivePricesApi(): Promise<{ syncedCount: number; status: PriceFeedStatus }> {
  return fetchAuthJson('/api/prices/refresh', { method: 'POST' });
}

export interface AiHealthStatus {
  geminiConfigured: boolean;
  geminiAvailable: boolean;
  geminiBillingBlocked: boolean;
  activeEngine: 'gemini' | 'local-nlp';
  totalProducts: number;
  laptops: number;
  smartphones: number;
  totalReviews: number;
  dataStore: 'json';
  priceFeed?: PriceFeedStatus;
}

export function fetchAiHealth(): Promise<AiHealthStatus> {
  return fetchJson<AiHealthStatus>('/api/health/ai');
}

export interface CatalogQueryParams {
  category?: 'all' | 'laptop' | 'smartphone';
  q?: string;
  budgetMin?: number | null;
  budgetMax?: number | null;
  brands?: string[];
  minRam?: number | null;
  sort?: 'value' | 'price-asc' | 'price-desc' | 'rating' | 'newest';
}

export interface CatalogResponse {
  products: Product[];
  total: number;
  brands: string[];
  semanticSearchUsed: boolean;
  appliedInferredBudgetMax: number | null;
}

export function fetchCatalog(params: CatalogQueryParams = {}): Promise<CatalogResponse> {
  const sp = new URLSearchParams();
  if (params.category && params.category !== 'all') sp.set('category', params.category);
  if (params.q?.trim()) sp.set('q', params.q.trim());
  if (params.budgetMin) sp.set('budgetMin', String(params.budgetMin));
  if (params.budgetMax) sp.set('budgetMax', String(params.budgetMax));
  if (params.brands?.length) sp.set('brands', params.brands.join(','));
  if (params.minRam) sp.set('minRam', String(params.minRam));
  if (params.sort) sp.set('sort', params.sort);
  const qs = sp.toString();
  return fetchJson<CatalogResponse>(`/api/products${qs ? `?${qs}` : ''}`);
}

export function fetchProductDetail(id: string): Promise<{
  product: Product;
  reviewAnalysis: ReviewAnalysis;
  alternatives: Product[];
}> {
  return fetchJson(`/api/products/${encodeURIComponent(id)}`);
}

export interface UpsertProductPayload {
  name: string;
  brand: string;
  category: ProductCategory;
  priceInr: number;
  originalPriceInr?: number;
  avgRating?: number;
  reviewCount?: number;
  warrantyMonths: number;
  releaseYear: number;
  imageKey?: Product['imageKey'];
  tagline: string;
  specs: ProductSpecs;
  dataSource?: string;
}

export function createProductApi(payload: UpsertProductPayload): Promise<{
  product: Product;
  reviewAnalysis: ReviewAnalysis;
}> {
  return fetchAuthJson('/api/products', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function updateProductApi(
  id: string,
  payload: Partial<UpsertProductPayload>
): Promise<{
  product: Product;
  reviewAnalysis: ReviewAnalysis;
}> {
  return fetchAuthJson(`/api/products/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function deleteProductApi(id: string): Promise<{ deletedId: string; totalProducts: number }> {
  return fetchAuthJson(`/api/products/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function addReviewApi(
  productId: string,
  payload: {
    reviewerName: string;
    rating: number;
    title: string;
    body: string;
    verifiedPurchase: boolean;
    reviewDate?: string;
  }
): Promise<{
  review: ReviewItem;
  product: Product;
  analysis: ReviewAnalysis;
}> {
  return fetchAuthJson(`/api/products/${encodeURIComponent(productId)}/reviews`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function getCatalogExportUrl(): string {
  return '/api/catalog/export';
}

export function importCatalogApi(payload: {
  products: Product[];
  reviewsByProduct: Record<string, ReviewItem[]>;
}): Promise<{ importedProducts: number; totalReviews: number }> {
  return fetchAuthJson('/api/catalog/import', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function compareProductsApi(
  productIds: string[],
  budgetMax?: number | null,
  useCases?: string[]
): Promise<ComparisonResult> {
  return fetchJson('/api/products/compare', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ productIds, budgetMax: budgetMax ?? null, useCases: useCases ?? [] }),
  });
}

export function fetchReviewAnalysis(productId: string): Promise<{
  product: Product;
  analysis: ReviewAnalysis;
}> {
  return fetchJson(`/api/reviews/${encodeURIComponent(productId)}/analysis`);
}

export function analyzeReviewsWithAiApi(productId: string): Promise<{
  product: Product;
  analysis: ReviewAnalysis;
}> {
  return fetchJson(`/api/reviews/${encodeURIComponent(productId)}/analyze`, {
    method: 'POST',
  });
}

export function fetchRecommendations(params: {
  category: 'all' | 'laptop' | 'smartphone';
  budgetMax?: number | null;
  useCases?: string[];
  brands?: string[];
}): Promise<RankedRecommendations> {
  return fetchJson('/api/recommend', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
}

export interface ChatApiResponse {
  reply: string;
  followUpSuggestions: string[];
  extractedContext: ExtractedContext;
  engine: 'gemini' | 'local-nlp';
  fallbackNotice?: string;
  weights?: MatchWeights;
  pickReasons?: PickReasons;
  isMixedCategory?: boolean;
  byCategory?: {
    laptops: CategoryRecommendationBucket;
    smartphones: CategoryRecommendationBucket;
  };
  budgetNotice?: string;
  matchBreakdowns?: Record<string, { total: number; reason: string; breakdown?: MatchBreakdown }>;
  productSnapshots?: Record<string, Product>;
  recommendations: {
    bestOverall: Product | null;
    bestBudget: Product | null;
    bestPerformance: Product | null;
    topProducts: Product[];
  };
}

export function sendChatTurn(params: {
  message: string;
  context: ExtractedContext;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
}): Promise<ChatApiResponse> {
  return fetchJson('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
}
