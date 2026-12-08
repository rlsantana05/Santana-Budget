import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRightLeft,
  BarChart2,
  Bot,
  Loader2,
  Repeat,
  Send,
  Sparkles,
  Trash2,
  Utensils,
} from 'lucide-react';
import { useBudget } from '../../store/BudgetContext';
import type { ChatBlock, RebalanceActionProps, SduiResponse } from '../../engine/sduiContract';
import {
  type DeterministicScriptId,
  emitDeterministicScript,
  routePromptDeterministically,
} from '../../engine/sduiTools';
import { formatCents, generateId, getTodayISO } from '../../utils/format';
import { SduiBlockRenderer } from './componentRegistry';

interface ChatTurn {
  id: string;
  role: 'user' | 'assistant';
  blocks: ChatBlock[];
  meta?: string;
}

const QUICK_ACTIONS: Array<{
  id: DeterministicScriptId;
  testId: string;
  label: string;
  promptLabel: string;
  icon: React.ReactNode;
}> = [
  {
    id: 'monthly_summary',
    testId: 'bot-quick-monthly-summary',
    label: 'Monthly Summary',
    promptLabel: 'Show my monthly summary',
    icon: <BarChart2 className="w-3.5 h-3.5" />,
  },
  {
    id: 'check_dining',
    testId: 'bot-quick-check-dining',
    label: 'Check Dining',
    promptLabel: 'Check my dining envelope',
    icon: <Utensils className="w-3.5 h-3.5" />,
  },
  {
    id: 'flag_subscriptions',
    testId: 'bot-quick-flag-subscriptions',
    label: 'Flag Subscriptions',
    promptLabel: 'Flag subscriptions and price creep',
    icon: <Repeat className="w-3.5 h-3.5" />,
  },
  {
    id: 'rebalance_plan',
    testId: 'bot-quick-rebalance-plan',
    label: 'Rebalance Plan',
    promptLabel: 'Suggest an envelope rebalance',
    icon: <ArrowRightLeft className="w-3.5 h-3.5" />,
  },
];

function createWelcomeTurn(): ChatTurn {
  return {
    id: 'welcome',
    role: 'assistant',
    meta: 'SDUI Registry Ready',
    blocks: [
      {
        type: 'text',
        content:
          'Pick a quick action above for instant (<150ms) verified cards, or ask an open-ended question about your spending, envelopes, or subscriptions.',
      },
    ],
  };
}

export const BotModeView: React.FC = () => {
  const {
    state,
    selectedMonth,
    moveMoney,
  } = useBudget();

  const [turns, setTurns] = useState<ChatTurn[]>(() => [createWelcomeTurn()]);
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [approvedIds, setApprovedIds] = useState<Set<string>>(() => new Set());
  const [botStatus, setBotStatus] = useState<{ llmConfigured: boolean; model: string | null }>({
    llmConfigured: false,
    model: null,
  });

  const scrollEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/bot/status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { llmConfigured?: boolean; model?: string | null } | null) => {
        if (!cancelled && data) {
          setBotStatus({
            llmConfigured: Boolean(data.llmConfigured),
            model: data.model ?? null,
          });
        }
      })
      .catch(() => {
        // Offline / static mode stays in local deterministic router
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [turns.length]);

  const handleQuickAction = (action: (typeof QUICK_ACTIONS)[number]) => {
    const todayISO = getTodayISO();
    const res = emitDeterministicScript(action.id, state, selectedMonth, todayISO);
    setTurns((prev) => [
      ...prev,
      {
        id: generateId('msg'),
        role: 'user',
        blocks: [{ type: 'text', content: action.promptLabel }],
      },
      {
        id: generateId('msg'),
        role: 'assistant',
        meta: `Instant SDUI · ${res.latencyMs}ms`,
        blocks: res.blocks,
      },
    ]);
  };

  const handleApproveRebalance = (action: RebalanceActionProps) => {
    if (approvedIds.has(action.id)) return;
    moveMoney(action.month, action.fromId, action.toId, action.amountCents);
    setApprovedIds((prev) => {
      const next = new Set(prev);
      next.add(action.id);
      return next;
    });
    setTurns((prev) => [
      ...prev,
      {
        id: generateId('msg'),
        role: 'assistant',
        meta: 'Transfer Executed',
        blocks: [
          {
            type: 'text',
            content: `Approved transfer: moved ${formatCents(action.amountCents)} from ${action.fromName} to ${action.toName}.`,
          },
        ],
      },
    ]);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isSending) return;

    const userMsg: ChatTurn = {
      id: generateId('msg'),
      role: 'user',
      blocks: [{ type: 'text', content: trimmed }],
    };
    setTurns((prev) => [...prev, userMsg]);
    setInput('');
    setIsSending(true);

    const todayISO = getTodayISO();
    const history = turns
      .slice(-6)
      .map((t) => ({
        role: t.role,
        content: t.blocks
          .filter((b): b is Extract<ChatBlock, { type: 'text' }> => b.type === 'text')
          .map((b) => b.content)
          .join('\n'),
      }))
      .filter((h) => h.content.length > 0);

    try {
      const res = await fetch('/api/bot/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: trimmed,
          selectedMonth,
          asOfDate: todayISO,
          history,
          fallbackState: state,
        }),
      });
      let payload: SduiResponse;
      if (res.ok) {
        payload = (await res.json()) as SduiResponse;
      } else {
        payload = routePromptDeterministically(trimmed, state, selectedMonth, todayISO);
      }

      const sourceLabel = payload.source === 'llm'
        ? `AI Router (${payload.model ?? 'LLM'}) · ${payload.latencyMs}ms`
        : `Instant Router · ${payload.latencyMs}ms`;

      setTurns((prev) => [
        ...prev,
        {
          id: generateId('msg'),
          role: 'assistant',
          meta: sourceLabel,
          blocks: payload.blocks,
        },
      ]);
    } catch {
      const fallback = routePromptDeterministically(trimmed, state, selectedMonth, todayISO);
      setTurns((prev) => [
        ...prev,
        {
          id: generateId('msg'),
          role: 'assistant',
          meta: `Local Router · ${fallback.latencyMs}ms`,
          blocks: fallback.blocks,
        },
      ]);
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col max-w-4xl w-full mx-auto px-4 lg:px-7 pb-[calc(4.5rem+env(safe-area-inset-bottom))] lg:pb-6">
      <div className="py-3 flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--border-subtle)] shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-[10px] bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center">
            <Bot className="w-4 h-4" />
          </div>
          <div>
            <div className="font-display font-semibold text-[15px] text-[var(--text-primary)] leading-tight">
              Generative UI Budget Bot
            </div>
            <div className="text-[11.5px] text-[var(--text-tertiary)]">
              {botStatus.llmConfigured
                ? `Live AI Router (${botStatus.model}) + Instant SDUI Scripts`
                : 'Instant SDUI Scripts + Local Deterministic Router'}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setTurns([createWelcomeTurn()])}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-[var(--surface)] border border-[var(--border)] apple-transition"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>Clear</span>
        </button>
      </div>

      {/* Deterministic Quick-Action Bar (<150ms, zero LLM latency) */}
      <div className="py-3 flex items-center gap-2 flex-wrap shrink-0">
        {QUICK_ACTIONS.map((action) => (
          <button
            key={action.id}
            type="button"
            data-testid={action.testId}
            onClick={() => handleQuickAction(action)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[12.5px] font-medium bg-[var(--surface)] border border-[var(--border)] text-[var(--text-primary)] hover:border-[var(--accent)]/60 hover:bg-[var(--accent-soft)]/50 active:scale-[0.98] apple-transition"
            style={{ boxShadow: 'var(--shadow-pill)' }}
          >
            <span className="text-[var(--accent)]">{action.icon}</span>
            <span>{action.label}</span>
          </button>
        ))}
      </div>

      {/* Scrollable SDUI Chat Thread */}
      <div className="flex-1 min-h-0 overflow-y-auto pr-1 space-y-4 py-2">
        {turns.map((turn) => (
          <div
            key={turn.id}
            className={`flex flex-col ${turn.role === 'user' ? 'items-end' : 'items-start'}`}
          >
            {turn.role === 'user' ? (
              <div className="max-w-[85%] rounded-[18px] rounded-br-[6px] px-4 py-2.5 bg-[var(--accent)] text-white text-[13.5px] font-medium">
                {turn.blocks[0]?.type === 'text' ? turn.blocks[0].content : ''}
              </div>
            ) : (
              <div className="w-full max-w-[680px] space-y-2.5">
                {turn.meta && (
                  <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-tertiary)]">
                    <Sparkles className="w-3 h-3 text-[var(--accent)]" />
                    <span>{turn.meta}</span>
                  </div>
                )}
                <div className="space-y-3">
                  {turn.blocks.map((block) => {
                    const blockKey = block.type === 'ui'
                      ? `${turn.id}_ui_${block.component}_${JSON.stringify(block.props)}`
                      : `${turn.id}_txt_${block.content}`;
                    return (
                      <SduiBlockRenderer
                        key={blockKey}
                        block={block}
                        context={{
                          approvedRebalanceIds: approvedIds,
                          onApproveRebalance: handleApproveRebalance,
                        }}
                      />
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        ))}

        {isSending && (
          <div className="inline-flex items-center gap-2 text-[12.5px] text-[var(--text-tertiary)]">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent)]" />
            <span>Routing intent and verifying numbers...</span>
          </div>
        )}
        <div ref={scrollEndRef} />
      </div>

      {/* Open-ended Prompt Composer */}
      <form
        onSubmit={handleSubmit}
        className="pt-3 border-t border-[var(--border-subtle)] flex items-center gap-2 shrink-0"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about spending, dining pace, subscriptions, or moving money..."
          aria-label="Ask Budget Bot"
          className="flex-1 min-w-0 px-4 py-2.5 rounded-full bg-[var(--surface)] border border-[var(--border-strong)] text-[13.5px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/40"
        />
        <button
          type="submit"
          disabled={!input.trim() || isSending}
          aria-label="Send message"
          className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)] disabled:opacity-40 active:scale-[0.97] apple-transition shrink-0"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
};
