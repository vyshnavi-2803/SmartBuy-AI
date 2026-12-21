import { useState } from 'react';
import { Laptop, Smartphone } from 'lucide-react';
import type { Product } from '../types.ts';
import { getProductImageSrc } from '../lib/format.ts';

interface ProductVisualProps {
  product: Product;
  className?: string;
}

export function ProductVisual({ product, className = 'aspect-[4/3]' }: ProductVisualProps) {
  const src = getProductImageSrc(product);
  const [imgFailed, setImgFailed] = useState(false);

  if (src && !imgFailed) {
    return (
      <div className={`relative w-full overflow-hidden bg-[#F1F5F9] ${className}`}>
        <img
          src={src}
          alt={`${product.brand} ${product.name}`}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
        />
      </div>
    );
  }

  const isLaptop = product.category === 'laptop';
  return (
    <div
      className={`relative w-full overflow-hidden bg-gradient-to-br from-[#F1F5F9] via-[#F8FAFC] to-[#E2E8F0] flex flex-col items-center justify-center p-6 ${className}`}
    >
      <div className="w-16 h-16 rounded-2xl bg-white border border-[#E2E8F0] flex items-center justify-center mb-3">
        {isLaptop ? (
          <Laptop className="w-8 h-8 text-[#0F766E]" strokeWidth={1.5} />
        ) : (
          <Smartphone className="w-8 h-8 text-[#0F766E]" strokeWidth={1.5} />
        )}
      </div>
      <p className="font-mono text-xs text-[#475569] tabular-nums text-center">
        {product.specs.ramGb}GB · {product.specs.storageGb >= 1024 ? `${product.specs.storageGb / 1024}TB` : `${product.specs.storageGb}GB`}
      </p>
      <p className="text-[11px] text-[#64748B] mt-1 text-center truncate max-w-full">
        {product.specs.processor}
      </p>
    </div>
  );
}
