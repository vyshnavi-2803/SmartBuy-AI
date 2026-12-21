import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import type {
  AppRoute,
  ChatSessionRecord,
  ChatTurnMessage,
  ExtractedContext,
  Product,
  WishlistRecord,
} from './types.ts';
import { auth, logOut, signInWithGoogle } from './lib/firebase.ts';
import {
  addToWishlist,
  deleteChatSession,
  listChatSessions,
  listWishlistItems,
  loadSessionMessages,
  removeFromWishlist,
  saveChatExchange,
  syncUserProfile,
} from './lib/firestoreService.ts';
import { fetchCatalog } from './lib/api.ts';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { Navbar } from './components/Navbar.tsx';
import { CompareTray } from './components/CompareTray.tsx';
import { ProductDetailModal } from './components/ProductDetailModal.tsx';
import { CatalogManagerModal, type ManagerTab } from './components/CatalogManagerModal.tsx';
import { HomePage } from './pages/HomePage.tsx';
import { AdvisorPage } from './pages/AdvisorPage.tsx';
import { CatalogPage } from './pages/CatalogPage.tsx';
import { ComparePage } from './pages/ComparePage.tsx';
import { ReviewsPage } from './pages/ReviewsPage.tsx';
import { WishlistPage } from './pages/WishlistPage.tsx';
import { HistoryPage } from './pages/HistoryPage.tsx';

const EMPTY_CONTEXT: ExtractedContext = {
  category: 'all',
  budgetMin: null,
  budgetMax: null,
  useCases: [],
  brands: [],
  priorities: [],
  minRamGb: null,
  searchQuery: '',
};

function AppContent() {
  const [route, setRoute] = useState<AppRoute>('home');
  const [catalog, setCatalog] = useState<Product[]>([]);
  const [catalogVersion, setCatalogVersion] = useState(0);
  const [reviewsVersion, setReviewsVersion] = useState(0);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  // Catalog Manager Modal state
  const [managerOpen, setManagerOpen] = useState(false);
  const [managerTab, setManagerTab] = useState<ManagerTab>('product');
  const [managerProductId, setManagerProductId] = useState<string | null>(null);

  // Auth & Firestore state
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [wishlist, setWishlist] = useState<WishlistRecord[]>([]);
  const [wishlistLoading, setWishlistLoading] = useState(false);
  const [sessions, setSessions] = useState<ChatSessionRecord[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);

  // Cross-page interactive state
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [detailProductId, setDetailProductId] = useState<string | null>(null);
  const [reviewProductId, setReviewProductId] = useState<string | null>(null);
  const [catalogPresetCategory, setCatalogPresetCategory] = useState<'all' | 'laptop' | 'smartphone'>('all');
  const [catalogPresetBudget, setCatalogPresetBudget] = useState<number | null>(null);
  const [advisorInitialPrompt, setAdvisorInitialPrompt] = useState<string | null>(null);

  // Active Advisor session state
  const [activeSessionId, setActiveSessionId] = useState<string>(() => `sess-${Date.now()}`);
  const [sessionIsNew, setSessionIsNew] = useState(true);
  const [sessionTitle, setSessionTitle] = useState('Purchase Advisory Chat');
  const [chatMessages, setChatMessages] = useState<ChatTurnMessage[]>([]);
  const [chatContext, setChatContext] = useState<ExtractedContext>(EMPTY_CONTEXT);

  // Toast feedback
  const [toast, setToast] = useState<string | null>(null);
  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((curr) => (curr === msg ? null : curr)), 2800);
  };

  const refreshCatalog = useCallback(() => {
    fetchCatalog({ sort: 'value' })
      .then((res) => {
        setCatalog(res.products);
        setCatalogError(null);
      })
      .catch((err) => setCatalogError(err instanceof Error ? err.message : 'Unable to load product catalog.'));
  }, []);

  useEffect(() => {
    refreshCatalog();
  }, [refreshCatalog, catalogVersion]);

  // Firebase Auth listener & readiness gate
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        try {
          await syncUserProfile(nextUser.uid, nextUser.displayName || 'SmartBuy Buyer');
          setWishlistLoading(true);
          setSessionsLoading(true);
          const [wl, ch] = await Promise.all([
            listWishlistItems(nextUser.uid),
            listChatSessions(nextUser.uid),
          ]);
          setWishlist(wl);
          setSessions(ch);
        } catch (err) {
          console.error('Failed syncing signed-in state:', err);
        } finally {
          setWishlistLoading(false);
          setSessionsLoading(false);
        }
      } else {
        setWishlist([]);
        setSessions([]);
      }
    });
    return unsub;
  }, []);

  const handleSignIn = async () => {
    try {
      await signInWithGoogle();
      showToast('Signed in with Google');
    } catch (err) {
      console.error('Sign in failed:', err);
      showToast('Sign-in was cancelled or blocked by popup settings.');
    }
  };

  const handleSignOut = async () => {
    await logOut();
    showToast('Signed out');
  };

  const openManager = (tab: ManagerTab = 'product', productId: string | null = null) => {
    setManagerTab(tab);
    setManagerProductId(productId);
    setManagerOpen(true);
  };

  const isCompared = (id: string) => compareIds.includes(id);
  const isWishlisted = (id: string) => wishlist.some((w) => w.productId === id);

  const handleToggleCompare = (product: Product) => {
    setCompareIds((prev) => {
      if (prev.includes(product.id)) {
        showToast(`Removed ${product.name} from compare`);
        return prev.filter((id) => id !== product.id);
      }
      if (prev.length >= 4) {
        showToast('You can compare up to 4 products at once');
        return prev;
      }
      showToast(`Added ${product.name} to compare`);
      return [...prev, product.id];
    });
  };

  const handleToggleWishlist = async (product: Product) => {
    if (!user) {
      showToast('Sign in with Google to save items to your wishlist');
      await handleSignIn();
      return;
    }
    try {
      if (isWishlisted(product.id)) {
        await removeFromWishlist(user.uid, product.id);
        setWishlist((prev) => prev.filter((w) => w.productId !== product.id));
        showToast(`Removed ${product.name} from wishlist`);
      } else {
        await addToWishlist(user.uid, product);
        setWishlist((prev) => [
          {
            userId: user.uid,
            productId: product.id,
            productName: product.name,
            brand: product.brand,
            category: product.category,
            priceInr: product.priceInr,
            valueScore: product.valueScore,
          },
          ...prev,
        ]);
        showToast(`Saved ${product.name} to wishlist`);
      }
    } catch (err) {
      console.error('Wishlist update error:', err);
      showToast('Could not update wishlist. Please try again.');
    }
  };

  const handleNavigate = (
    nextRoute: AppRoute,
    presetCategory?: 'all' | 'laptop' | 'smartphone',
    presetBudget?: number | null
  ) => {
    if (presetCategory !== undefined) setCatalogPresetCategory(presetCategory);
    if (presetBudget !== undefined) setCatalogPresetBudget(presetBudget);
    setRoute(nextRoute);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleStartAdvisor = (query: string) => {
    setAdvisorInitialPrompt(query);
    setRoute('advisor');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleResetSession = () => {
    setActiveSessionId(`sess-${Date.now()}`);
    setSessionIsNew(true);
    setSessionTitle('Purchase Advisory Chat');
    setChatMessages([]);
    setChatContext(EMPTY_CONTEXT);
  };

  const handlePersistExchange = async (
    userMsg: ChatTurnMessage,
    assistantMsg: ChatTurnMessage,
    nextContext: ExtractedContext,
    title: string,
    totalCount: number
  ) => {
    if (!user) return;
    await saveChatExchange({
      uid: user.uid,
      sessionId: activeSessionId,
      isNewSession: sessionIsNew,
      title,
      context: nextContext,
      userMessage: userMsg,
      assistantMessage: assistantMsg,
      totalMessages: totalCount,
    });
    setSessionIsNew(false);
    const refreshed = await listChatSessions(user.uid);
    setSessions(refreshed);
  };

  const handleResumeSession = async (session: ChatSessionRecord) => {
    if (!user) return;
    try {
      const msgs = await loadSessionMessages(user.uid, session.id);
      setActiveSessionId(session.id);
      setSessionIsNew(false);
      setSessionTitle(session.title);
      setChatMessages(msgs);
      setChatContext({
        ...EMPTY_CONTEXT,
        category: session.category,
        budgetMax: session.budgetMax > 0 ? session.budgetMax : null,
      });
      setRoute('advisor');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      console.error('Resume session error:', err);
      showToast('Unable to load that conversation.');
    }
  };

  const handleDeleteSession = async (sessionId: string) => {
    if (!user) return;
    try {
      await deleteChatSession(user.uid, sessionId);
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
      if (activeSessionId === sessionId) handleResetSession();
      showToast('Conversation deleted');
    } catch (err) {
      console.error('Delete session error:', err);
      showToast('Unable to delete conversation.');
    }
  };

  const comparedProducts = compareIds
    .map((id) => catalog.find((p) => p.id === id))
    .filter((p): p is Product => Boolean(p));

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#0F172A]">
      <Navbar
        route={route}
        onNavigate={(r) => handleNavigate(r)}
        user={authReady ? user : null}
        onSignIn={() => void handleSignIn()}
        onSignOut={() => void handleSignOut()}
        compareCount={compareIds.length}
        wishlistCount={wishlist.length}
      />

      {catalogError && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-4 w-full">
          <div className="p-3.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-sm text-[#B91C1C]">
            {catalogError}
          </div>
        </div>
      )}

      <main className="flex-1">
        {route === 'home' && (
          <HomePage
            featuredProducts={catalog}
            onStartAdvisor={handleStartAdvisor}
            onNavigate={handleNavigate}
            isCompared={isCompared}
            isWishlisted={isWishlisted}
            onInspect={(p) => setDetailProductId(p.id)}
            onToggleCompare={handleToggleCompare}
            onToggleWishlist={(p) => void handleToggleWishlist(p)}
          />
        )}

        {route === 'advisor' && (
          <AdvisorPage
            allProducts={catalog}
            messages={chatMessages}
            context={chatContext}
            sessionTitle={sessionTitle}
            initialPrompt={advisorInitialPrompt}
            isSignedIn={Boolean(user)}
            onClearInitialPrompt={() => setAdvisorInitialPrompt(null)}
            onUpdateState={(msgs, ctx, title) => {
              setChatMessages(msgs);
              setChatContext(ctx);
              if (title) setSessionTitle(title);
            }}
            onPersistExchange={handlePersistExchange}
            onResetSession={handleResetSession}
            onOpenHistory={() => handleNavigate('history')}
            onInspect={(p) => setDetailProductId(p.id)}
            onToggleCompare={handleToggleCompare}
            onComparePair={(ids) => {
              setCompareIds(ids);
              handleNavigate('compare');
            }}
            onToggleWishlist={(p) => void handleToggleWishlist(p)}
            isCompared={isCompared}
            isWishlisted={isWishlisted}
          />
        )}

        {route === 'catalog' && (
          <CatalogPage
            initialCategory={catalogPresetCategory}
            initialBudgetMax={catalogPresetBudget}
            catalogVersion={catalogVersion}
            totalCatalogCount={catalog.length}
            isCompared={isCompared}
            isWishlisted={isWishlisted}
            onInspect={(p) => setDetailProductId(p.id)}
            onToggleCompare={handleToggleCompare}
            onToggleWishlist={(p) => void handleToggleWishlist(p)}
            onOpenManager={() => openManager('product', null)}
          />
        )}

        {route === 'compare' && (
          <ComparePage
            allProducts={catalog}
            selectedIds={compareIds}
            onAddProduct={handleToggleCompare}
            onRemoveProduct={(id) => setCompareIds((prev) => prev.filter((x) => x !== id))}
            onInspect={(p) => setDetailProductId(p.id)}
          />
        )}

        {route === 'reviews' && (
          <ReviewsPage
            allProducts={catalog}
            initialProductId={reviewProductId}
            reviewsVersion={reviewsVersion}
            onInspectProduct={(p) => setDetailProductId(p.id)}
            onOpenAddReview={(pid) => openManager('review', pid)}
          />
        )}

        {route === 'wishlist' && (
          <WishlistPage
            isSignedIn={Boolean(user)}
            items={wishlist}
            allProducts={catalog}
            loading={wishlistLoading}
            onSignIn={() => void handleSignIn()}
            onRemove={(productId) => {
              const found = catalog.find((p) => p.id === productId);
              if (found) void handleToggleWishlist(found);
            }}
            onInspect={(p) => setDetailProductId(p.id)}
            onCompareAll={(prods) => {
              setCompareIds(prods.map((p) => p.id));
              handleNavigate('compare');
            }}
            onBrowseCatalog={() => handleNavigate('catalog', 'all', null)}
          />
        )}

        {route === 'history' && (
          <HistoryPage
            isSignedIn={Boolean(user)}
            sessions={sessions}
            loading={sessionsLoading}
            onSignIn={() => void handleSignIn()}
            onResume={(sess) => void handleResumeSession(sess)}
            onDelete={(id) => void handleDeleteSession(id)}
            onStartNew={() => {
              handleResetSession();
              handleNavigate('advisor');
            }}
          />
        )}
      </main>

      <footer className="border-t border-[#E2E8F0] bg-white mt-auto">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-wrap items-center justify-between gap-4 text-xs text-[#64748B]">
          <span>SmartBuy AI — Grounded laptop &amp; smartphone purchase advisor (INR)</span>
          <div className="flex items-center gap-5">
            <button onClick={() => handleNavigate('advisor')} className="hover:text-[#0F172A] cursor-pointer">Advisor</button>
            <button onClick={() => handleNavigate('catalog')} className="hover:text-[#0F172A] cursor-pointer">Catalog</button>
            <button onClick={() => handleNavigate('compare')} className="hover:text-[#0F172A] cursor-pointer">Compare</button>
            <button onClick={() => handleNavigate('reviews')} className="hover:text-[#0F172A] cursor-pointer">Reviews</button>
          </div>
        </div>
      </footer>

      {/* Floating Compare Tray (hidden while already on Compare page) */}
      {route !== 'compare' && (
        <CompareTray
          products={comparedProducts}
          onRemove={(id) => setCompareIds((prev) => prev.filter((x) => x !== id))}
          onClear={() => setCompareIds([])}
          onOpenCompare={() => handleNavigate('compare')}
        />
      )}

      {/* Product Detail Slide-Over */}
      <ProductDetailModal
        productId={detailProductId}
        onClose={() => setDetailProductId(null)}
        isCompared={isCompared}
        isWishlisted={isWishlisted}
        onToggleCompare={handleToggleCompare}
        onToggleWishlist={(p) => void handleToggleWishlist(p)}
        onOpenReviews={(pid) => {
          setReviewProductId(pid);
          handleNavigate('reviews');
        }}
        onSelectProduct={(pid) => setDetailProductId(pid)}
        onEditProduct={(pid) => openManager('product', pid)}
      />

      {/* Editable JSON Catalog Manager Modal */}
      <CatalogManagerModal
        open={managerOpen}
        initialTab={managerTab}
        initialProductId={managerProductId}
        allProducts={catalog}
        onClose={() => setManagerOpen(false)}
        onCatalogChanged={(msg, updatedAnalysis) => {
          showToast(msg);
          setCatalogVersion((v) => v + 1);
          if (updatedAnalysis) {
            setReviewProductId(updatedAnalysis.productId);
            setReviewsVersion((v) => v + 1);
          }
        }}
      />

      {/* Transient Toast */}
      {toast && (
        <div
          role="status"
          className="fixed top-20 right-4 z-50 bg-[#0F172A] text-white text-xs font-medium px-4 py-2.5 rounded-lg shadow-sm"
        >
          {toast}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}
