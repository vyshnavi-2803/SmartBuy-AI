import fs from 'fs';
import path from 'path';
import type { PriceStatus, Product, ReviewItem } from '../../src/types.ts';
import { BASE_PRODUCTS, INITIAL_REVIEWS_BY_PRODUCT } from './catalog.ts';
import { buildExtraReviews, EXTRA_PRODUCTS } from './extraProducts.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const PRODUCTS_FILE = path.join(DATA_DIR, 'products.json');
const REVIEWS_FILE = path.join(DATA_DIR, 'reviews.json');

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function writeJsonAtomic(filePath: string, data: unknown) {
  ensureDataDir();
  const tmp = `${filePath}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, filePath);
}

function normalizePriceStatus(p: Product): PriceStatus {
  // Never label curated or local JSON records as 'live' unless backed by an external live pricing feed
  if (p.priceStatus === 'updated') return 'updated';
  if (p.dataSource && /manager|import|manual|updated/i.test(p.dataSource)) return 'updated';
  return 'curated';
}

function withProvenance(p: Product): Product {
  const status = normalizePriceStatus(p);
  return {
    ...p,
    priceStatus: status,
    dataSource: p.dataSource ?? (status === 'updated' ? 'Catalog Manager Entry' : 'Curated catalog snapshot'),
    lastUpdated: p.lastUpdated ?? '2026-12-21',
  };
}

function buildSeedCatalog(): { products: Product[]; reviewsByProduct: Record<string, ReviewItem[]> } {
  const products: Product[] = [
    ...BASE_PRODUCTS.map((p) => withProvenance({ ...p, priceStatus: 'curated' })),
    ...EXTRA_PRODUCTS.map((p) => withProvenance({ ...p, priceStatus: 'curated' })),
  ];
  const extraReviews = buildExtraReviews();
  const reviewsByProduct: Record<string, ReviewItem[]> = {
    ...INITIAL_REVIEWS_BY_PRODUCT,
    ...extraReviews,
  };
  return { products, reviewsByProduct };
}

export interface CatalogSnapshot {
  products: Product[];
  reviewsByProduct: Record<string, ReviewItem[]>;
}

/**
 * Loads the catalog from editable JSON files in ./data/.
 * Preserves all existing 36 products and reviews; stamps explicit non-live provenance labels.
 */
export function loadCatalogStore(): CatalogSnapshot {
  try {
    if (fs.existsSync(PRODUCTS_FILE) && fs.existsSync(REVIEWS_FILE)) {
      const rawProducts = JSON.parse(fs.readFileSync(PRODUCTS_FILE, 'utf8')) as Product[];
      const reviewsByProduct = JSON.parse(fs.readFileSync(REVIEWS_FILE, 'utf8')) as Record<string, ReviewItem[]>;
      if (Array.isArray(rawProducts) && rawProducts.length > 0 && reviewsByProduct && typeof reviewsByProduct === 'object') {
        return {
          products: rawProducts.map(withProvenance),
          reviewsByProduct,
        };
      }
    }
  } catch (err) {
    console.warn('Could not read existing JSON catalog store; re-seeding from curated defaults:', err);
  }

  const seed = buildSeedCatalog();
  saveCatalogStore(seed.products, seed.reviewsByProduct);
  return seed;
}

export function saveCatalogStore(products: Product[], reviewsByProduct: Record<string, ReviewItem[]>) {
  writeJsonAtomic(PRODUCTS_FILE, products.map(withProvenance));
  writeJsonAtomic(REVIEWS_FILE, reviewsByProduct);
}
