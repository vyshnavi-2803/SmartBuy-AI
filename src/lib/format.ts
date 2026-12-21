import type { Product } from '../types.ts';

export function formatINR(amount: number): string {
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

export function formatRelativeDate(ms?: number): string {
  if (!ms) return 'Just now';
  const diffMin = Math.floor((Date.now() - ms) / 60000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(ms).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

// Verified generated studio product photography paths
export const STUDIO_IMAGES: Record<Exclude<Product['imageKey'], 'vector'>, string> = {
  ultrabook: '/src/assets/images/category_laptop_ultrabook_1797844956020.jpg',
  gaming: '/src/assets/images/spotlight_gaming_laptop_1797844957685.jpg',
  student: '/src/assets/images/spotlight_student_laptop_1797844959782.jpg',
  flagship_phone: '/src/assets/images/category_smartphone_flagship_1797844958202.jpg',
  camera_phone: '/src/assets/images/spotlight_camera_phone_1797844959016.jpg',
};

export function getProductImageSrc(product: Product): string | null {
  if (product.imageKey === 'vector') return null;
  return STUDIO_IMAGES[product.imageKey] ?? null;
}
