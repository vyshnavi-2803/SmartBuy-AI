import { useState, useRef, useEffect } from 'react';
import type { User } from 'firebase/auth';
import { ChevronDown, History, LogOut, Menu, X } from 'lucide-react';
import type { AppRoute } from '../types.ts';

interface NavbarProps {
  route: AppRoute;
  onNavigate: (route: AppRoute) => void;
  user: User | null;
  onSignIn: () => void;
  onSignOut: () => void;
  compareCount: number;
  wishlistCount: number;
}

const NAV_ITEMS: Array<{ id: AppRoute; label: string }> = [
  { id: 'advisor', label: 'Advisor' },
  { id: 'catalog', label: 'Catalog' },
  { id: 'compare', label: 'Compare' },
  { id: 'reviews', label: 'Reviews' },
  { id: 'wishlist', label: 'Wishlist' },
];

export function Navbar({
  route,
  onNavigate,
  user,
  onSignIn,
  onSignOut,
  compareCount,
  wishlistCount,
}: NavbarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const navLabel = (item: { id: AppRoute; label: string }) => {
    if (item.id === 'compare' && compareCount > 0) return `Compare (${compareCount})`;
    if (item.id === 'wishlist' && wishlistCount > 0) return `Wishlist (${wishlistCount})`;
    return item.label;
  };

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-[#E2E8F0]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single-line wordmark */}
        <button
          onClick={() => {
            onNavigate('home');
            setMobileOpen(false);
          }}
          className="font-display text-lg font-bold tracking-tight text-[#0F172A] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] rounded"
        >
          SmartBuy AI
        </button>

        {/* Zone 2: 5 concise single-line nav links */}
        <nav className="hidden md:flex items-center gap-7" aria-label="Primary">
          {NAV_ITEMS.map((item) => {
            const active = route === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onNavigate(item.id)}
                className={`relative py-1 text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active ? 'text-[#0F766E]' : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                {navLabel(item)}
                {active && (
                  <span className="absolute inset-x-0 -bottom-[21px] h-[2px] bg-[#0F766E]" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center gap-3 shrink-0">
          {user ? (
            <div className="relative" ref={menuRef}>
              <button
                onClick={() => setMenuOpen((o) => !o)}
                className="flex items-center gap-2 px-3 py-2 text-sm font-medium text-[#0F172A] hover:bg-[#F1F5F9] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span className="max-w-[120px] truncate">{user.displayName?.split(' ')[0] || 'Account'}</span>
                <ChevronDown className="w-4 h-4 text-[#64748B]" />
              </button>
              {menuOpen && (
                <div className="absolute right-0 mt-2 w-52 bg-white border border-[#E2E8F0] rounded-xl shadow-sm py-1.5 z-50">
                  <div className="px-3.5 py-2 border-b border-[#E2E8F0]">
                    <p className="text-xs font-medium text-[#0F172A] truncate">{user.displayName || 'Buyer'}</p>
                    <p className="text-xs text-[#64748B] truncate">{user.email}</p>
                  </div>
                  <button
                    onClick={() => {
                      setMenuOpen(false);
                      onNavigate('history');
                    }}
                    className="w-full px-3.5 py-2 text-left text-sm text-[#0F172A] hover:bg-[#F8FAFC] flex items-center gap-2.5 cursor-pointer"
                  >
                    <History className="w-4 h-4 text-[#64748B]" />
                    Chat History
                  </button>
                  <button
                    onClick={() => {
                      setMenuOpen(false);
                      onSignOut();
                    }}
                    className="w-full px-3.5 py-2 text-left text-sm text-[#B91C1C] hover:bg-[#FEF2F2] flex items-center gap-2.5 cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          ) : (
            <button
              onClick={onSignIn}
              className="px-4 py-2 text-sm font-medium text-white bg-[#0F766E] hover:bg-[#115E59] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Sign In
            </button>
          )}

          <button
            onClick={() => setMobileOpen((o) => !o)}
            className="md:hidden p-2 text-[#475569] hover:text-[#0F172A] rounded-lg cursor-pointer"
            aria-label="Toggle navigation menu"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile navigation drawer */}
      {mobileOpen && (
        <div className="md:hidden border-t border-[#E2E8F0] bg-white px-4 py-3 space-y-1">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              onClick={() => {
                onNavigate(item.id);
                setMobileOpen(false);
              }}
              className={`block w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium ${
                route === item.id ? 'bg-[#F0FDFA] text-[#0F766E]' : 'text-[#475569] hover:bg-[#F8FAFC]'
              }`}
            >
              {navLabel(item)}
            </button>
          ))}
          {user && (
            <button
              onClick={() => {
                onNavigate('history');
                setMobileOpen(false);
              }}
              className={`block w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium ${
                route === 'history' ? 'bg-[#F0FDFA] text-[#0F766E]' : 'text-[#475569] hover:bg-[#F8FAFC]'
              }`}
            >
              Chat History
            </button>
          )}
        </div>
      )}
    </header>
  );
}
