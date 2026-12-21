import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Heart,
  History,
  Plus,
  RotateCcw,
  Scale,
  Send,
  ShieldCheck,
} from 'lucide-react';
import type {
  CategoryRecommendationBucket,
  ChatTurnMessage,
  ExtractedContext,
  MatchBreakdown,
  MatchWeights,
  Product,
} from '../types.ts';
import { fetchAiHealth, sendChatTurn, type AiHealthStatus } from '../lib/api.ts';
import { formatINR } from '../lib/format.ts';

interface AdvisorPageProps {
  allProducts: Product[];
  messages: ChatTurnMessage[];
  context: ExtractedContext;
  sessionTitle: string;
  initialPrompt: string | null;
  isSignedIn: boolean;
  onClearInitialPrompt: () => void;
  onUpdateState: (messages: ChatTurnMessage[], context: ExtractedContext, title?: string) => void;
  onPersistExchange: (
    userMsg: ChatTurnMessage,
    assistantMsg: ChatTurnMessage,
    nextContext: ExtractedContext,
    title: string,
    totalCount: number
  ) => Promise<void>;
  onResetSession: () => void;
  onOpenHistory: () => void;
  onInspect: (product: Product) => void;
  onToggleCompare: (product: Product) => void;
  onComparePair: (ids: string[]) => void;
  onToggleWishlist: (product: Product) => void;
  isCompared: (id: string) => boolean;
  isWishlisted: (id: string) => boolean;
}

const DEFAULT_SUGGESTIONS = [
  'Best laptop under ₹75,000 for B.Tech coding and light gaming',
  'Suggest a camera smartphone under ₹45,000 with long battery life',
  'Best laptop and smartphone under ₹1,00,000 for a student',
  'Compare gaming phones under ₹30,000',
];

const LOADING_STAGES = [
  'Extracting budget, category, and use-case intent...',
  'Scoring within each category using transparent weights...',
  'Checking review sample size and pattern indicators...',
];

function priceStatusLabel(p: Product): string {
  if (p.priceStatus === 'live') return 'Live';
  if (p.priceStatus === 'updated') return 'Updated';
  return 'Curated';
}

function formatWeightsShort(w: MatchWeights): string {
  return `Use-Case ${Math.round(w.useCaseMatch * 100)}% · Spec ${Math.round(w.specFit * 100)}% · Value ${Math.round(w.budgetValue * 100)}% · Trust ${Math.round(w.reviewTrust * 100)}% · Brand ${Math.round(w.brandMatch * 100)}%`;
}

function renderMarkdownParagraphs(text: string) {
  return text.split(/\n{2,}/).map((block, idx) => {
    const lines = block.split('\n');
    const isList = lines.every((l) => /^[-*•]\s+/.test(l.trim()) || /^\s+\*/.test(l));
    if (isList) {
      return (
        <ul key={idx} className="list-disc pl-5 space-y-1.5">
          {lines.map((l, i) => (
            <li key={i} className={/^\s+/.test(l) ? 'list-none text-xs text-[#475569] -mt-0.5' : ''}>
              {renderInlineMarkdown(l.replace(/^\s*[-*•]\s+/, ''))}
            </li>
          ))}
        </ul>
      );
    }
    return (
      <p key={idx} className="leading-relaxed">
        {lines.map((l, i) => (
          <span key={i}>
            {renderInlineMarkdown(l)}
            {i < lines.length - 1 && <br />}
          </span>
        ))}
      </p>
    );
  });
}

function renderInlineMarkdown(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={i} className="font-semibold text-[#0F172A]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('*') && part.endsWith('*')) {
      return <em key={i} className="text-[#475569]">{part.slice(1, -1)}</em>;
    }
    return <span key={i}>{part}</span>;
  });
}

export function AdvisorPage({
  allProducts,
  messages,
  context,
  sessionTitle,
  initialPrompt,
  isSignedIn,
  onClearInitialPrompt,
  onUpdateState,
  onPersistExchange,
  onResetSession,
  onOpenHistory,
  onInspect,
  onToggleCompare,
  onComparePair,
  onToggleWishlist,
  isCompared,
  isWishlisted,
}: AdvisorPageProps) {
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [loadingStage, setLoadingStage] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedBreakdown, setExpandedBreakdown] = useState<string | null>(null);
  const [aiHealth, setAiHealth] = useState<AiHealthStatus | null>(null);

  const bottomRef = useRef<HTMLDivElement>(null);
  const sentInitialRef = useRef<string | null>(null);

  const fallbackProductMap = new Map(allProducts.map((p) => [p.id, p]));

  useEffect(() => {
    fetchAiHealth().then(setAiHealth).catch(() => {});
  }, []);

  useEffect(() => {
    if (!sending) {
      setLoadingStage(0);
      return;
    }
    const timer = window.setInterval(() => {
      setLoadingStage((prev) => (prev + 1) % LOADING_STAGES.length);
    }, 1100);
    return () => window.clearInterval(timer);
  }, [sending]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, sending]);

  const submitMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    setError(null);
    setLastFailedPrompt(null);
    setInput('');

    const userMsg: ChatTurnMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: trimmed,
      createdAt: new Date().toISOString(),
    };

    const nextMessagesWithUser = [...messages, userMsg];
    const nextTitle = messages.length === 0 ? trimmed.slice(0, 72) : sessionTitle;
    onUpdateState(nextMessagesWithUser, context, nextTitle);
    setSending(true);

    try {
      const historyPayload = messages.slice(-10).map((m) => ({
        role: m.role,
        content: m.content,
      }));
      const res = await sendChatTurn({
        message: trimmed,
        context,
        history: historyPayload,
      });

      const recIds = res.recommendations.topProducts.map((p) => p.id);
      const assistantMsg: ChatTurnMessage = {
        id: `a-${Date.now() + 1}`,
        role: 'assistant',
        content: res.reply,
        engine: res.engine,
        fallbackNotice: res.fallbackNotice,
        recommendedIds: recIds,
        productSnapshots: res.productSnapshots,
        matchBreakdowns: res.matchBreakdowns,
        weights: res.weights,
        pickReasons: res.pickReasons,
        isMixedCategory: res.isMixedCategory,
        byCategory: res.byCategory,
        budgetNotice: res.budgetNotice,
        activeContextSnapshot: res.extractedContext,
        picks: {
          bestOverallId: res.recommendations.bestOverall?.id,
          bestBudgetId: res.recommendations.bestBudget?.id,
          bestPerformanceId: res.recommendations.bestPerformance?.id,
        },
        followUpSuggestions: res.followUpSuggestions,
        createdAt: new Date().toISOString(),
      };

      const finalMessages = [...nextMessagesWithUser, assistantMsg];
      onUpdateState(finalMessages, res.extractedContext, nextTitle);

      if (isSignedIn) {
        await onPersistExchange(userMsg, assistantMsg, res.extractedContext, nextTitle, finalMessages.length);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach SmartBuy AI advisor.');
      setLastFailedPrompt(trimmed);
    } finally {
      setSending(false);
    }
  };

  useEffect(() => {
    if (initialPrompt && sentInitialRef.current !== initialPrompt) {
      sentInitialRef.current = initialPrompt;
      onClearInitialPrompt();
      void submitMessage(initialPrompt);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPrompt]);

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text.replace(/\*\*/g, ''));
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((c) => (c === id ? null : c)), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitMessage(input);
  };

  const latestSuggestions =
    [...messages].reverse().find((m) => m.role === 'assistant' && m.followUpSuggestions?.length)
      ?.followUpSuggestions ?? DEFAULT_SUGGESTIONS;

  const updateContextField = <K extends keyof ExtractedContext>(key: K, value: ExtractedContext[K]) => {
    onUpdateState(messages, { ...context, [key]: value }, sessionTitle);
  };

  const renderProductRow = (
    keyPrefix: string,
    p: Product,
    bd?: MatchBreakdown,
    reason?: string
  ) => {
    const breakdownKey = `${keyPrefix}-${p.id}`;
    const isOpen = expandedBreakdown === breakdownKey;
    const weights = bd?.weights;

    return (
      <div key={breakdownKey} className="px-4 py-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <button
              onClick={() => onInspect(p)}
              className="text-sm font-semibold text-[#0F172A] hover:text-[#0F766E] text-left truncate block cursor-pointer"
            >
              {p.name}
            </button>
            <p className="text-xs text-[#64748B] truncate">
              {formatINR(p.priceInr)} ({priceStatusLabel(p)}) · Value <span className="font-mono text-[#0F172A]">{p.valueScore}</span> · {p.specs.ramGb}GB RAM · {p.specs.processor}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {bd && (
              <button
                onClick={() => setExpandedBreakdown(isOpen ? null : breakdownKey)}
                className="px-2 py-1.5 text-[11px] font-mono tabular-nums rounded-lg border border-[#E2E8F0] text-[#0F766E] hover:bg-[#F0FDFA] flex items-center gap-1 cursor-pointer"
              >
                Match {bd.total}
                {isOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
              </button>
            )}
            <button
              onClick={() => onToggleCompare(p)}
              className={`px-2.5 py-1.5 text-xs rounded-lg border flex items-center gap-1 cursor-pointer ${
                isCompared(p.id)
                  ? 'bg-[#F0FDFA] border-[#0F766E] text-[#0F766E]'
                  : 'border-[#E2E8F0] text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              <Scale className="w-3.5 h-3.5" />
              {isCompared(p.id) ? 'Added' : 'Compare'}
            </button>
            <button
              onClick={() => onToggleWishlist(p)}
              aria-label="Save to wishlist"
              className={`p-1.5 rounded-lg border cursor-pointer ${
                isWishlisted(p.id)
                  ? 'bg-[#F0FDFA] border-[#0F766E] text-[#0F766E]'
                  : 'border-[#E2E8F0] text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              <Heart className={`w-3.5 h-3.5 ${isWishlisted(p.id) ? 'fill-[#0F766E]' : ''}`} />
            </button>
          </div>
        </div>

        {bd?.lowUseCaseNote && (
          <p className="text-[11px] text-[#92400E] flex items-start gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>{bd.lowUseCaseNote}</span>
          </p>
        )}

        {isOpen && bd && weights && (
          <div className="pt-2.5 border-t border-[#F1F5F9] space-y-3">
            {reason && <p className="text-xs text-[#475569]">{reason}</p>}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5">
              {[
                { label: `Use-Case (${Math.round(weights.useCaseMatch * 100)}%)`, value: bd.useCaseMatch, contrib: bd.contributions.useCaseMatch },
                { label: `Spec Fit (${Math.round(weights.specFit * 100)}%)`, value: bd.specFit, contrib: bd.contributions.specFit },
                { label: `Budget Value (${Math.round(weights.budgetValue * 100)}%)`, value: bd.budgetValue, contrib: bd.contributions.budgetValue },
                { label: `Review Trust (${Math.round(weights.reviewTrust * 100)}%)`, value: bd.reviewTrust, contrib: bd.contributions.reviewTrust },
                { label: `Brand Match (${Math.round(weights.brandMatch * 100)}%)`, value: bd.brandMatch, contrib: bd.contributions.brandMatch },
              ].map((row) => (
                <div key={row.label} className="grid grid-cols-[120px_1fr_56px] items-center gap-2 text-[11px]">
                  <span className="text-[#64748B]">{row.label}</span>
                  <div className="h-1.5 bg-[#F1F5F9] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#0F766E] rounded-full"
                      style={{ width: `${row.value}%` }}
                    />
                  </div>
                  <span className="font-mono text-right text-[#0F172A] tabular-nums">
                    {row.value} (+{row.contrib.toFixed(1)})
                  </span>
                </div>
              ))}
            </div>
            <p className="text-[11px] font-mono text-[#475569] tabular-nums">
              Exact total: {bd.contributions.useCaseMatch.toFixed(1)} + {bd.contributions.specFit.toFixed(1)} + {bd.contributions.budgetValue.toFixed(1)} + {bd.contributions.reviewTrust.toFixed(1)} + {bd.contributions.brandMatch.toFixed(1)} = <strong className="text-[#0F766E]">{bd.total} / 100</strong>
            </p>
            {p.prosCons && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11px] pt-1">
                <div>
                  <p className="font-semibold text-[#15803D] mb-0.5">Advantages</p>
                  <ul className="list-disc pl-4 text-[#475569] space-y-0.5">
                    {p.prosCons.pros.map((x, idx) => <li key={idx}>{x}</li>)}
                  </ul>
                </div>
                <div>
                  <p className="font-semibold text-[#B45309] mb-0.5">Trade-offs</p>
                  <ul className="list-disc pl-4 text-[#475569] space-y-0.5">
                    {p.prosCons.cons.map((x, idx) => <li key={idx}>{x}</li>)}
                  </ul>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  const renderBucketSection = (msgId: string, label: string, bucket: CategoryRecommendationBucket) => {
    if (!bucket.bestOverall) return null;
    const verdictCards = [
      { title: 'Best Overall', item: bucket.bestOverall, reason: bucket.pickReasons.bestOverallReason },
      { title: 'Best Budget', item: bucket.bestBudget, reason: bucket.pickReasons.bestBudgetReason },
      { title: 'Best Performance', item: bucket.bestPerformance, reason: bucket.pickReasons.bestPerformanceReason },
    ].filter((x): x is { title: string; item: Product; reason: string | undefined } => Boolean(x.item));

    return (
      <div key={`${msgId}-${bucket.category}`} className="w-full space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-xs font-semibold uppercase tracking-wide text-[#475569]">
            {label}
          </h3>
          {bucket.ranked.length >= 2 && (
            <button
              onClick={() => onComparePair([bucket.ranked[0].id, bucket.ranked[1].id])}
              className="text-xs font-medium text-[#0F766E] hover:text-[#115E59] inline-flex items-center gap-1 cursor-pointer"
            >
              <Scale className="w-3.5 h-3.5" />
              Compare Top 2 {bucket.category === 'laptop' ? 'Laptops' : 'Phones'}
            </button>
          )}
        </div>
        {bucket.budgetNotice && (
          <div className="p-2.5 rounded-lg bg-[#FFFBEB] border border-[#FDE68A] text-[11px] text-[#92400E] flex items-start gap-2">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>{bucket.budgetNotice}</span>
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {verdictCards.map(({ title, item, reason }) => (
            <button
              key={`${msgId}-${bucket.category}-${title}`}
              onClick={() => onInspect(item)}
              className="p-3 bg-white border border-[#E2E8F0] hover:border-[#0F766E] rounded-xl text-left transition-colors cursor-pointer flex flex-col gap-1"
            >
              <p className="text-[11px] font-medium text-[#0F766E]">{title}</p>
              <p className="text-xs font-semibold text-[#0F172A] truncate">{item.name}</p>
              <p className="font-mono text-[11px] text-[#475569] tabular-nums">
                {formatINR(item.priceInr)} ({priceStatusLabel(item)})
              </p>
              <p className="font-mono text-[11px] text-[#0F172A] tabular-nums">
                Value {item.valueScore} · Match {item.matchScore ?? 0}
              </p>
              {reason && <p className="text-[11px] text-[#64748B] line-clamp-2 mt-0.5">{reason}</p>}
            </button>
          ))}
        </div>
        <div className="divide-y divide-[#E2E8F0] border border-[#E2E8F0] rounded-xl bg-white overflow-hidden">
          {bucket.ranked.slice(0, 3).map((p) =>
            renderProductRow(`${msgId}-${bucket.category}`, p, p.matchBreakdown, p.matchReason)
          )}
        </div>
      </div>
    );
  };

  const activeReqSummary = [
    context.category === 'all' ? 'Laptops & Phones (separate)' : context.category === 'laptop' ? 'Laptops' : 'Smartphones',
    context.budgetMax ? `Max ${formatINR(context.budgetMax)}` : 'Any budget',
    context.useCases.length ? context.useCases.join(', ') : 'Balanced use',
    context.brands.length ? `Brands: ${context.brands.join(', ')}` : null,
  ].filter(Boolean).join(' · ');

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0F172A]">
            AI Purchase Advisor
          </h1>
          <p className="text-sm text-[#475569] mt-0.5">
            {aiHealth?.totalProducts ?? allProducts.length} curated INR products · Exact 5-factor scoring
            {aiHealth ? ` · Engine: ${aiHealth.activeEngine === 'gemini' ? 'Gemini Grounded' : 'Local NLP & TF-IDF'}` : ''}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {isSignedIn && (
            <button
              onClick={onOpenHistory}
              className="px-3.5 py-2 text-xs font-medium text-[#475569] bg-white border border-[#E2E8F0] hover:border-[#CBD5E1] hover:text-[#0F172A] rounded-lg flex items-center gap-1.5 cursor-pointer"
            >
              <History className="w-4 h-4" />
              History
            </button>
          )}
          <button
            onClick={onResetSession}
            className="px-3.5 py-2 text-xs font-medium text-[#0F172A] bg-white border border-[#E2E8F0] hover:border-[#CBD5E1] rounded-lg flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            New Chat
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Main Chat Stream */}
        <section className="lg:col-span-8 bg-white border border-[#E2E8F0] rounded-xl flex flex-col min-h-[580px] max-h-[78vh]">
          {/* Always-visible Active Requirements Bar */}
          <div className="px-5 py-2.5 border-b border-[#E2E8F0] bg-[#F8FAFC] rounded-t-xl flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#475569]">
            <span className="truncate">
              <strong className="text-[#0F172A]">Active filters:</strong> {activeReqSummary}
            </span>
            <span className="text-[#64748B] shrink-0">Prices: Curated / Last Updated</span>
          </div>

          <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6">
            {messages.length === 0 && (
              <div className="py-10 max-w-xl mx-auto text-center">
                <h2 className="font-display text-xl font-semibold text-[#0F172A]">
                  What are you shopping for today?
                </h2>
                <p className="text-sm text-[#475569] mt-2 leading-relaxed">
                  Ask for laptops, smartphones, or both — mixed requests are ranked separately so you always get fair, consistent scores.
                </p>
                <div className="mt-7 grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-left">
                  {DEFAULT_SUGGESTIONS.map((s) => (
                    <button
                      key={s}
                      onClick={() => void submitMessage(s)}
                      className="p-3.5 rounded-xl border border-[#E2E8F0] hover:border-[#0F766E] hover:bg-[#F0FDFA]/50 text-xs text-[#0F172A] transition-colors flex items-start justify-between gap-2 cursor-pointer"
                    >
                      <span>{s}</span>
                      <ArrowRight className="w-3.5 h-3.5 text-[#0F766E] shrink-0 mt-0.5" />
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              const snap = (id?: string) =>
                id ? msg.productSnapshots?.[id] ?? fallbackProductMap.get(id) : undefined;

              const bestOverall = snap(msg.picks?.bestOverallId);
              const bestBudget = snap(msg.picks?.bestBudgetId);
              const bestPerf = snap(msg.picks?.bestPerformanceId);
              const recProducts = (msg.recommendedIds ?? [])
                .map((id) => snap(id))
                .filter((p): p is Product => Boolean(p));

              return (
                <div key={msg.id} className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
                  <div className="flex items-center gap-2 mb-1 px-1 text-[11px] text-[#64748B]">
                    <span>
                      {isUser
                        ? 'You'
                        : msg.engine === 'local-nlp'
                          ? 'SmartBuy Advisor · Local NLP & TF-IDF'
                          : 'SmartBuy Advisor · Gemini Grounded'}
                    </span>
                    {!isUser && (
                      <button
                        onClick={() => void handleCopy(msg.id, msg.content)}
                        className="inline-flex items-center gap-1 hover:text-[#0F172A] cursor-pointer"
                        title="Copy reply"
                      >
                        {copiedId === msg.id ? <Check className="w-3 h-3 text-[#0F766E]" /> : <Copy className="w-3 h-3" />}
                      </button>
                    )}
                  </div>

                  <div
                    className={`rounded-2xl px-4 py-3 text-sm max-w-[94%] space-y-2.5 ${
                      isUser
                        ? 'bg-[#0F766E] text-white'
                        : 'bg-[#F8FAFC] text-[#0F172A] border border-[#E2E8F0]'
                    }`}
                  >
                    {isUser ? <p className="leading-relaxed">{msg.content}</p> : renderMarkdownParagraphs(msg.content)}
                    {!isUser && msg.weights && (
                      <p className="text-[11px] font-mono text-[#64748B] pt-1.5 border-t border-[#E2E8F0] tabular-nums">
                        {formatWeightsShort(msg.weights)}
                      </p>
                    )}
                    {!isUser && msg.fallbackNotice && (
                      <p className="text-[11px] text-[#64748B]">
                        {msg.fallbackNotice}
                      </p>
                    )}
                  </div>

                  {!isUser && msg.budgetNotice && !msg.isMixedCategory && (
                    <div className="mt-2.5 w-full p-3 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-xs text-[#92400E] flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{msg.budgetNotice}</span>
                    </div>
                  )}

                  {/* Separated Mixed-Category Output */}
                  {!isUser && msg.isMixedCategory && msg.byCategory ? (
                    <div className="mt-3 w-full space-y-5">
                      {renderBucketSection(msg.id, 'Laptops (Evaluated Against Laptops Only)', msg.byCategory.laptops)}
                      {renderBucketSection(msg.id, 'Smartphones (Evaluated Against Smartphones Only)', msg.byCategory.smartphones)}
                    </div>
                  ) : (
                    <>
                      {/* Single-Category Verdict Strip */}
                      {!isUser && (bestOverall || bestBudget || bestPerf) && (
                        <div className="mt-3 w-full space-y-2">
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                            {[
                              { label: 'Best Overall', item: bestOverall, reason: msg.pickReasons?.bestOverallReason },
                              { label: 'Best Budget', item: bestBudget, reason: msg.pickReasons?.bestBudgetReason },
                              { label: 'Best Performance', item: bestPerf, reason: msg.pickReasons?.bestPerformanceReason },
                            ]
                              .filter((x): x is { label: string; item: Product; reason: string | undefined } => Boolean(x.item))
                              .map(({ label, item, reason }) => {
                                const canonicalMatch = msg.matchBreakdowns?.[item.id]?.total ?? item.matchScore ?? 0;
                                return (
                                  <button
                                    key={`${msg.id}-${label}`}
                                    onClick={() => onInspect(item)}
                                    className="p-3 bg-white border border-[#E2E8F0] hover:border-[#0F766E] rounded-xl text-left transition-colors cursor-pointer flex flex-col gap-1"
                                  >
                                    <p className="text-[11px] font-medium text-[#0F766E]">{label}</p>
                                    <p className="text-xs font-semibold text-[#0F172A] truncate">{item.name}</p>
                                    <p className="font-mono text-[11px] text-[#475569] tabular-nums">
                                      {formatINR(item.priceInr)} ({priceStatusLabel(item)})
                                    </p>
                                    <p className="font-mono text-[11px] text-[#0F172A] tabular-nums">
                                      Value {item.valueScore} · Match {canonicalMatch}
                                    </p>
                                    {reason && <p className="text-[11px] text-[#64748B] line-clamp-2 mt-0.5">{reason}</p>}
                                  </button>
                                );
                              })}
                          </div>
                          {recProducts.length >= 2 && (
                            <button
                              onClick={() => onComparePair([recProducts[0].id, recProducts[1].id])}
                              className="text-xs font-medium text-[#0F766E] hover:text-[#115E59] inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <Scale className="w-3.5 h-3.5" />
                              Compare Top 2 side by side ({recProducts[0].name} vs {recProducts[1].name})
                            </button>
                          )}
                        </div>
                      )}

                      {/* Single-Category Ranked Mini-Cards */}
                      {!isUser && recProducts.length > 0 && (
                        <div className="mt-2.5 w-full divide-y divide-[#E2E8F0] border border-[#E2E8F0] rounded-xl bg-white overflow-hidden">
                          {recProducts.slice(0, 4).map((p) => {
                            const meta = msg.matchBreakdowns?.[p.id];
                            return renderProductRow(msg.id, p, meta?.breakdown ?? p.matchBreakdown, meta?.reason ?? p.matchReason);
                          })}
                        </div>
                      )}
                    </>
                  )}
                </div>
              );
            })}

            {sending && (
              <div className="flex flex-col items-start">
                <span className="text-[11px] text-[#64748B] mb-1 px-1">SmartBuy Advisor</span>
                <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-2xl px-4 py-3 text-sm text-[#475569] animate-pulse">
                  {LOADING_STAGES[loadingStage]}
                </div>
              </div>
            )}

            {error && (
              <div className="p-3.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#B91C1C] flex items-center justify-between gap-3">
                <span>{error}</span>
                {lastFailedPrompt && (
                  <button
                    onClick={() => void submitMessage(lastFailedPrompt)}
                    className="px-3 py-1 bg-white border border-[#FECACA] text-[#B91C1C] hover:bg-[#FEE2E2] rounded-md font-medium shrink-0 cursor-pointer"
                  >
                    Retry
                  </button>
                )}
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {/* Composer & Follow-up Suggestions */}
          <div className="border-t border-[#E2E8F0] p-4 bg-white rounded-b-xl space-y-3">
            {messages.length > 0 && latestSuggestions.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {latestSuggestions.slice(0, 3).map((s) => (
                  <button
                    key={s}
                    disabled={sending}
                    onClick={() => void submitMessage(s)}
                    className="px-3 py-1.5 text-xs text-[#475569] bg-[#F8FAFC] hover:bg-[#F0FDFA] hover:text-[#0F766E] border border-[#E2E8F0] hover:border-[#0F766E]/40 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {s}
                  </button>
                ))}
              </div>
            )}
            <form onSubmit={handleFormSubmit} className="flex items-center gap-2.5">
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask a follow-up (e.g., 'compare top 2', 'stretch by ₹10k', 'laptop and phone under 1L')"
                className="flex-1 px-3.5 py-2.5 text-sm bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg focus:outline-none focus:bg-white focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15"
              />
              <button
                type="submit"
                disabled={sending || !input.trim()}
                className="px-4 py-2.5 text-sm font-medium text-white bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-45 rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
              >
                <Send className="w-4 h-4" />
                Send
              </button>
            </form>
            {!isSignedIn && (
              <p className="text-[11px] text-[#64748B]">
                Sign in with Google to save conversations to your Chat History.
              </p>
            )}
          </div>
        </section>

        {/* Extracted Requirements Memory Panel */}
        <aside className="lg:col-span-4 bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-[#0F172A]">
              Remembered Requirements
            </h2>
            <button
              onClick={() =>
                onUpdateState(
                  messages,
                  {
                    category: 'all',
                    budgetMin: null,
                    budgetMax: null,
                    useCases: [],
                    brands: [],
                    priorities: [],
                    minRamGb: null,
                    searchQuery: '',
                    budgetConflict: null,
                    splitCategories: true,
                  },
                  sessionTitle
                )
              }
              className="text-xs text-[#64748B] hover:text-[#0F172A] flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              Clear
            </button>
          </div>

          <div className="space-y-4 text-sm">
            <div>
              <label className="block text-xs text-[#64748B] mb-1.5">Category</label>
              <div className="grid grid-cols-3 gap-1 p-1 bg-[#F1F5F9] rounded-lg">
                {(['all', 'laptop', 'smartphone'] as const).map((cat) => (
                  <button
                    key={cat}
                    onClick={() => updateContextField('category', cat)}
                    className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      context.category === cat ? 'bg-white text-[#0F172A] shadow-xs' : 'text-[#64748B] hover:text-[#0F172A]'
                    }`}
                  >
                    {cat === 'all' ? 'Both' : cat === 'laptop' ? 'Laptops' : 'Phones'}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <label className="text-[#64748B]">Max Budget (INR)</label>
                <span className="font-mono font-medium text-[#0F172A] tabular-nums">
                  {context.budgetMax ? formatINR(context.budgetMax) : 'Any'}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={160000}
                step={5000}
                value={context.budgetMax ?? 0}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  updateContextField('budgetMax', v > 0 ? v : null);
                }}
                className="w-full accent-[#0F766E] cursor-pointer"
              />
              <div className="flex justify-between text-[11px] text-[#94A3B8] font-mono tabular-nums mt-0.5">
                <span>Any</span>
                <span>₹80k</span>
                <span>₹1.6L</span>
              </div>
            </div>

            <div className="pt-3 border-t border-[#F1F5F9] space-y-2.5 text-xs">
              <div className="flex justify-between gap-3">
                <span className="text-[#64748B]">Intended Usage</span>
                <span className="text-[#0F172A] font-medium text-right">
                  {context.useCases.length ? context.useCases.join(', ') : 'Not specified'}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-[#64748B]">Preferred Brands</span>
                <span className="text-[#0F172A] font-medium text-right">
                  {context.brands.length ? context.brands.join(', ') : 'Open to all'}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-[#64748B]">Minimum RAM</span>
                <span className="text-[#0F172A] font-mono tabular-nums">
                  {context.minRamGb ? `${context.minRamGb} GB` : 'Any'}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-[#64748B]">Key Priorities</span>
                <span className="text-[#0F172A] font-medium text-right">
                  {context.priorities.length ? context.priorities.join(', ') : 'Balanced value'}
                </span>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-[#E2E8F0] text-xs text-[#475569] flex items-start gap-2 leading-relaxed">
            <ShieldCheck className="w-4 h-4 text-[#0F766E] shrink-0 mt-0.5" />
            <span>
              Every Match Score is the exact weighted sum of the 5 visible factors. Laptops and smartphones are always scored separately.
            </span>
          </div>
        </aside>
      </div>
    </div>
  );
}
