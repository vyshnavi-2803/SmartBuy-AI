import { z } from 'zod';
import type { Product } from '../../src/types.ts';

const BLOCKED_HOST_PATTERNS = [
  /^localhost$/i,
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^169\.254\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^0\./,
  /^\[?::1\]?$/,
];

function validateExternalApiUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (BLOCKED_HOST_PATTERNS.some((rx) => rx.test(parsed.hostname))) return null;
    return parsed;
  } catch {
    return null;
  }
}

const priceFeedPayloadSchema = z.object({
  items: z.array(
    z.object({
      id: z.string().min(1),
      priceInr: z.number().int().positive(),
      source: z.string().min(1).max(80).default('External Price API'),
    })
  ),
});

export interface PriceFeedStatus {
  liveConfigured: boolean;
  providerHost: string | null;
  activeStatus: 'live' | 'curated';
  message: string;
}

export function getPriceFeedStatus(): PriceFeedStatus {
  const rawUrl = process.env.PRICE_API_BASE_URL?.trim();
  const apiKey = process.env.PRICE_API_KEY?.trim();

  if (!rawUrl || !apiKey) {
    return {
      liveConfigured: false,
      providerHost: null,
      activeStatus: 'curated',
      message: 'No external retail price API is configured. Catalog displays curated or last-updated INR snapshots honestly.',
    };
  }

  const parsed = validateExternalApiUrl(rawUrl);
  if (!parsed) {
    return {
      liveConfigured: false,
      providerHost: null,
      activeStatus: 'curated',
      message: 'PRICE_API_BASE_URL is invalid or blocked. Keeping curated INR snapshots.',
    };
  }

  return {
    liveConfigured: true,
    providerHost: parsed.hostname,
    activeStatus: 'live',
    message: `Connected to external price feed host: ${parsed.hostname}.`,
  };
}

/**
 * Optional pluggable adapter for a verified retail price API.
 * Never fabricates live prices when PRICE_API_BASE_URL / PRICE_API_KEY are unset.
 */
export async function syncLivePrices(
  products: Product[]
): Promise<{ syncedCount: number; status: PriceFeedStatus }> {
  const status = getPriceFeedStatus();
  if (!status.liveConfigured) {
    return { syncedCount: 0, status };
  }

  const targetUrl = validateExternalApiUrl(process.env.PRICE_API_BASE_URL!.trim());
  if (!targetUrl) {
    return { syncedCount: 0, status };
  }

  const response = await fetch(targetUrl.toString(), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${process.env.PRICE_API_KEY!.trim()}`,
    },
    body: JSON.stringify({ productIds: products.map((p) => p.id) }),
  });

  if (!response.ok) {
    throw new Error(`External price provider returned HTTP ${response.status}`);
  }

  const json = await response.json();
  const parsed = priceFeedPayloadSchema.safeParse(json);
  if (!parsed.success) {
    throw new Error('External price feed response did not match expected schema.');
  }

  const updates = new Map(parsed.data.items.map((item) => [item.id, item]));
  const today = new Date().toISOString().slice(0, 10);
  const monthLabel = new Date().toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
  let syncedCount = 0;

  for (const product of products) {
    const u = updates.get(product.id);
    if (!u) continue;
    product.priceInr = u.priceInr;
    product.priceStatus = 'live';
    product.dataSource = u.source;
    product.lastUpdated = today;
    product.priceHistory.push({ date: monthLabel, priceInr: u.priceInr, source: u.source });
    if (product.priceHistory.length > 12) product.priceHistory.shift();
    syncedCount += 1;
  }

  return { syncedCount, status };
}
