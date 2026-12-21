import { ArrowRight, X } from 'lucide-react';
import type { Product } from '../types.ts';

interface CompareTrayProps {
  products: Product[];
  onRemove: (id: string) => void;
  onClear: () => void;
  onOpenCompare: () => void;
}

export function CompareTray({ products, onRemove, onClear, onOpenCompare }: CompareTrayProps) {
  if (products.length === 0) return null;

  return (
    <div className="fixed bottom-4 inset-x-0 z-30 flex justify-center px-4 pointer-events-none">
      <div className="pointer-events-auto bg-[#0F172A] text-white rounded-xl px-4 py-3 flex flex-wrap items-center gap-3 sm:gap-4 shadow-sm max-w-4xl w-full sm:w-auto">
        <span className="text-xs font-medium text-[#CBD5E1] whitespace-nowrap">
          Compare ({products.length}/4)
        </span>
        <div className="flex flex-wrap items-center gap-2">
          {products.map((p) => (
            <span
              key={p.id}
              className="inline-flex items-center gap-1.5 text-xs bg-white/10 px-2.5 py-1 rounded-md max-w-[160px]"
            >
              <span className="truncate">{p.name}</span>
              <button
                onClick={() => onRemove(p.id)}
                className="text-[#CBD5E1] hover:text-white cursor-pointer"
                aria-label={`Remove ${p.name}`}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </span>
          ))}
        </div>
        <div className="flex items-center gap-2 ml-auto">
          <button
            onClick={onClear}
            className="text-xs text-[#CBD5E1] hover:text-white px-2 py-1.5 cursor-pointer"
          >
            Clear
          </button>
          <button
            onClick={onOpenCompare}
            className="px-3.5 py-1.5 text-xs font-medium bg-[#0F766E] hover:bg-[#115E59] text-white rounded-lg flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            Compare Now
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
