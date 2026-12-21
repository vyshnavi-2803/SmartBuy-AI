import { ArrowRight, History, Trash2 } from 'lucide-react';
import type { ChatSessionRecord } from '../types.ts';
import { formatRelativeDate } from '../lib/format.ts';

interface HistoryPageProps {
  isSignedIn: boolean;
  sessions: ChatSessionRecord[];
  loading: boolean;
  onSignIn: () => void;
  onResume: (session: ChatSessionRecord) => void;
  onDelete: (sessionId: string) => void;
  onStartNew: () => void;
}

export function HistoryPage({
  isSignedIn,
  sessions,
  loading,
  onSignIn,
  onResume,
  onDelete,
  onStartNew,
}: HistoryPageProps) {
  if (!isSignedIn) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-20 text-center">
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-10 space-y-4">
          <History className="w-8 h-8 text-[#0F766E] mx-auto" strokeWidth={1.6} />
          <h1 className="font-display text-2xl font-bold text-[#0F172A]">Your saved advisor chats</h1>
          <p className="text-sm text-[#475569] max-w-md mx-auto">
            Sign in with Google to save and resume your SmartBuy AI shopping conversations with remembered budgets and preferences.
          </p>
          <button
            onClick={onSignIn}
            className="px-5 py-2.5 text-sm font-medium text-white bg-[#0F766E] hover:bg-[#115E59] rounded-lg cursor-pointer"
          >
            Sign in with Google
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 pb-20 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0F172A]">
            Chat History
          </h1>
          <p className="text-sm text-[#475569] mt-0.5">
            Resume any saved purchase consultation with its extracted requirements intact.
          </p>
        </div>
        <button
          onClick={onStartNew}
          className="px-4 py-2 text-sm font-medium text-white bg-[#0F766E] hover:bg-[#115E59] rounded-lg cursor-pointer"
        >
          New Advisor Chat
        </button>
      </div>

      {loading ? (
        <div className="space-y-3 animate-pulse">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-20 bg-white border border-[#E2E8F0] rounded-xl" />
          ))}
        </div>
      ) : sessions.length === 0 ? (
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-12 text-center space-y-3">
          <h2 className="font-display text-lg font-semibold text-[#0F172A]">No saved conversations yet</h2>
          <p className="text-sm text-[#475569]">
            Ask SmartBuy AI about laptops or smartphones and your sessions will appear here automatically.
          </p>
          <button
            onClick={onStartNew}
            className="px-4 py-2 text-sm font-medium text-white bg-[#0F766E] hover:bg-[#115E59] rounded-lg cursor-pointer mt-2"
          >
            Start a Conversation
          </button>
        </div>
      ) : (
        <div className="bg-white border border-[#E2E8F0] rounded-xl divide-y divide-[#F1F5F9]">
          {sessions.map((session) => (
            <div key={session.id} className="p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="min-w-0 flex-1">
                <p className="text-xs text-[#64748B]">
                  {session.contextSummary || 'General shopping query'}
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{session.messageCount} messages</span>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span>{formatRelativeDate(session.updatedAtMs)}</span>
                </p>
                <h2 className="font-display text-base font-semibold text-[#0F172A] mt-0.5 truncate">
                  {session.title}
                </h2>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={() => onResume(session)}
                  className="px-3.5 py-2 text-xs font-medium text-[#0F766E] bg-[#F0FDFA] border border-[#99F6E4] hover:bg-[#CCFBF1] rounded-lg flex items-center gap-1.5 cursor-pointer"
                >
                  Resume
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => onDelete(session.id)}
                  aria-label={`Delete ${session.title}`}
                  className="p-2 text-[#64748B] hover:text-[#B91C1C] hover:bg-[#FEF2F2] rounded-lg transition-colors cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
