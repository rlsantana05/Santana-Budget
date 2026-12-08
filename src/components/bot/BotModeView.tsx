import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRightLeft,
  BarChart2,
  Bot,
  LayoutGrid,
  Loader2,
  Repeat,
  RotateCcw,
  Send,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Utensils,
} from 'lucide-react';
import { useBudget } from '../../store/BudgetContext';
import type {
  ChatBlock,
  FollowUpChip,
  RebalanceActionProps,
  SduiResponse,
  ValidatedUiBlock,
} from '../../engine/sduiContract';
import {
  type DeterministicScriptId,
  buildMonthDrilldownBlocks,
  emitDeterministicScript,
  routePromptDeterministically,
} from '../../engine/sduiTools';
import { formatCents, generateId, getTodayISO } from '../../utils/format';
import { SduiBlockRenderer } from './componentRegistry';

interface ChatTurn {
  id: string;
  role: 'user' | 'assistant';
  title?: string;
  blocks: ChatBlock[];
  meta?: string;
  followUps?: FollowUpChip[];
}

const QUICK_ACTIONS: Array<{
  id: DeterministicScriptId;
  testId: string;
  label: string;
  promptLabel: string;
  icon: React.ReactNode;
}> = [
  {
    id: 'morning_pulse',
    testId: 'bot-quick-morning-pulse',
    label: 'Morning Pulse',
    promptLabel: 'Show my Morning Pulse briefing',
    icon: <Sun className="w-3.5 h-3.5" />,
  },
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
  {
    id: 'what_if_sim',
    testId: 'bot-quick-what-if-sim',
    label: 'What-If Simulator',
    promptLabel: 'Run a What-If cash runway simulation ($400)',
    icon: <SlidersHorizontal className="w-3.5 h-3.5" />,
  },
];

function getBlockSpanClass(block: ValidatedUiBlock): string {
  if (
    block.component === 'what_if_sim'
    || block.component === 'tx_slice'
    || block.component === 'rebalance_action'
  ) {
    return 'xl:col-span-2';
  }
  return '';
}

function getTurnTextBlocks(turn: ChatTurn): Array<Extract<ChatBlock, { type: 'text' }>> {
  return turn.blocks.filter(
    (b): b is Extract<ChatBlock, { type: 'text' }> => b.type === 'text',
  );
}

function getTurnUiBlocks(turn: ChatTurn): ValidatedUiBlock[] {
  return turn.blocks.filter((b): b is ValidatedUiBlock => b.type === 'ui');
}

export const BotModeView: React.FC = () => {
  const {
    state,
    selectedMonth,
    moveMoney,
  } = useBudget();

  const buildInitialPulseTurn = (): ChatTurn => {
    const res = emitDeterministicScript('morning_pulse', state, selectedMonth, getTodayISO());
    return {
      id: generateId('pulse'),
      role: 'assistant',
      title: 'Morning Pulse',
      meta: `Morning Pulse · ${res.latencyMs}ms`,
      blocks: res.blocks,
      followUps: res.followUps,
    };
  };

  const [turns, setTurns] = useState<ChatTurn[]>(() => [buildInitialPulseTurn()]);
  const [stageTurnId, setStageTurnId] = useState<string>(() => turns[0]?.id ?? '');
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

  const appendAssistantTurn = (
    userLabel: string,
    title: string,
    meta: string,
    blocks: ChatBlock[],
    followUps?: FollowUpChip[],
  ) => {
    const assistantId = generateId('msg');
    const hasUi = blocks.some((b) => b.type === 'ui');
    setTurns((prev) => [
      ...prev,
      {
        id: generateId('msg'),
        role: 'user',
        blocks: [{ type: 'text', content: userLabel }],
      },
      {
        id: assistantId,
        role: 'assistant',
        title,
        meta,
        blocks,
        followUps,
      },
    ]);
    if (hasUi) {
      setStageTurnId(assistantId);
    }
  };

  const handleQuickAction = (action: (typeof QUICK_ACTIONS)[number]) => {
    const todayISO = getTodayISO();
    const res = emitDeterministicScript(action.id, state, selectedMonth, todayISO);
    appendAssistantTurn(
      action.promptLabel,
      action.label,
      `Instant SDUI · ${res.latencyMs}ms`,
      res.blocks,
      res.followUps,
    );
  };

  const handleSelectMonth = (
    targetMonth: string,
    categoryId?: string,
    categoryName?: string,
  ) => {
    const todayISO = getTodayISO();
    const res = buildMonthDrilldownBlocks(state, targetMonth, todayISO, categoryId);
    const scope = categoryName ? `${categoryName} (${targetMonth})` : targetMonth;
    appendAssistantTurn(
      `Drill into ${scope}`,
      `${scope} Breakdown`,
      `Instant Drilldown · ${res.latencyMs}ms`,
      res.blocks,
      res.followUps,
    );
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
        title: 'Transfer Executed',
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

  const sendPrompt = async (trimmed: string) => {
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
        content: getTurnTextBlocks(t).map((b) => b.content).join('\n'),
      }))
      .filter((h) => h.content.length > 0);

    const pushResponseTurn = (payload: SduiResponse, metaLabel: string) => {
      const assistantId = generateId('msg');
      const hasUi = payload.blocks.some((b) => b.type === 'ui');
      setTurns((prev) => [
        ...prev,
        {
          id: assistantId,
          role: 'assistant',
          title: trimmed,
          meta: metaLabel,
          blocks: payload.blocks,
          followUps: payload.followUps,
        },
      ]);
      if (hasUi) {
        setStageTurnId(assistantId);
      }
    };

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

      pushResponseTurn(payload, sourceLabel);
    } catch {
      const fallback = routePromptDeterministically(trimmed, state, selectedMonth, todayISO);
      pushResponseTurn(fallback, `Local Router · ${fallback.latencyMs}ms`);
    } finally {
      setIsSending(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    sendPrompt(input.trim());
  };

  const handleFollowUpClick = (chip: FollowUpChip) => {
    if (chip.scriptId) {
      const action = QUICK_ACTIONS.find((a) => a.id === chip.scriptId);
      if (action) {
        handleQuickAction(action);
        return;
      }
    }
    sendPrompt(chip.prompt);
  };

  const handleReset = () => {
    const freshPulse = buildInitialPulseTurn();
    setTurns([freshPulse]);
    setStageTurnId(freshPulse.id);
  };

  const stageTurn = turns.find((t) => t.id === stageTurnId && getTurnUiBlocks(t).length > 0)
    ?? [...turns].reverse().find((t) => getTurnUiBlocks(t).length > 0)
    ?? turns[0];

  const stageUiBlocks = stageTurn ? getTurnUiBlocks(stageTurn) : [];
  const stageTextBlocks = stageTurn ? getTurnTextBlocks(stageTurn) : [];
  const activeFollowUps = stageTurn?.followUps
    ?? [...turns].reverse().find((t) => t.followUps && t.followUps.length > 0)?.followUps
    ?? [];

  const renderContext = {
    approvedRebalanceIds: approvedIds,
    onApproveRebalance: handleApproveRebalance,
    onSelectMonth: handleSelectMonth,
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col max-w-[1380px] w-full mx-auto px-4 lg:px-7 pb-[calc(4.5rem+env(safe-area-inset-bottom))] lg:pb-6">
      {/* Header + Quick-Action Strip */}
      <div className="py-3 flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--border-subtle)] shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-[10px] bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center">
            <Bot className="w-4 h-4" />
          </div>
          <div>
            <div className="font-display font-semibold text-[15px] text-[var(--text-primary)] leading-tight">
              Budget Bot · Living Canvas
            </div>
            <div className="text-[11.5px] text-[var(--text-tertiary)]">
              {botStatus.llmConfigured
                ? `Live AI Router (${botStatus.model}) + Instant SDUI Scripts`
                : 'Proactive Pulse · Instant SDUI Scripts · What-If Simulator'}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={handleReset}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-[var(--surface)] border border-[var(--border)] apple-transition"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Reset Pulse</span>
        </button>
      </div>

      {/* Deterministic Quick-Action Bar (<150ms, zero LLM latency) */}
      <div className="py-2.5 flex items-center gap-2 flex-wrap shrink-0">
        {QUICK_ACTIONS.map((action) => (
          <button
            key={action.id}
            type="button"
            data-testid={action.testId}
            onClick={() => handleQuickAction(action)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] font-medium bg-[var(--surface)] border border-[var(--border)] text-[var(--text-primary)] hover:border-[var(--accent)]/60 hover:bg-[var(--accent-soft)]/50 active:scale-[0.98] apple-transition"
            style={{ boxShadow: 'var(--shadow-pill)' }}
          >
            <span className="text-[var(--accent)]">{action.icon}</span>
            <span>{action.label}</span>
          </button>
        ))}
      </div>

      {/* Split-Stage Workspace: Left Conversation Rail + Right Living Canvas */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-4 pt-1">
        {/* Left Rail: Conversation Stream, Follow-Up Chips & Prompt Composer */}
        <section className="w-full lg:w-[370px] xl:w-[400px] lg:shrink-0 flex-1 lg:flex-initial min-h-0 flex flex-col rounded-[20px] apple-card p-3.5">
          <div className="flex-1 min-h-0 overflow-y-auto pr-1 space-y-3.5 py-1">
            {turns.map((turn) => {
              const textBlocks = getTurnTextBlocks(turn);
              const uiBlocks = getTurnUiBlocks(turn);
              const isOnStage = stageTurn?.id === turn.id;
              return (
                <div
                  key={turn.id}
                  className={`flex flex-col ${turn.role === 'user' ? 'items-end' : 'items-start'}`}
                >
                  {turn.role === 'user' ? (
                    <div className="max-w-[88%] rounded-[16px] rounded-br-[5px] px-3.5 py-2 bg-[var(--accent)] text-white text-[13px] font-medium">
                      {textBlocks[0]?.content ?? ''}
                    </div>
                  ) : (
                    <div className="w-full space-y-2">
                      {turn.meta && (
                        <div className="flex items-center justify-between gap-2">
                          <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-tertiary)]">
                            <Sparkles className="w-3 h-3 text-[var(--accent)]" />
                            <span>{turn.meta}</span>
                          </div>
                          {uiBlocks.length > 0 && (
                            <button
                              type="button"
                              onClick={() => setStageTurnId(turn.id)}
                              className={`hidden lg:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-semibold apple-transition ${
                                isOnStage
                                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                                  : 'bg-[var(--control-bg)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                              }`}
                            >
                              <LayoutGrid className="w-3 h-3" />
                              <span>{isOnStage ? 'On stage' : `${uiBlocks.length} cards`}</span>
                            </button>
                          )}
                        </div>
                      )}

                      <div className="space-y-1.5 rounded-[14px] bg-[var(--surface-nested)] p-3">
                        {textBlocks.map((tb) => (
                          <p
                            key={`${turn.id}_txt_${tb.content}`}
                            className="text-[13px] leading-relaxed text-[var(--text-primary)]"
                          >
                            {tb.content}
                          </p>
                        ))}
                      </div>

                      {/* Inline SDUI Cards on Mobile Viewports (< lg) */}
                      {uiBlocks.length > 0 && (
                        <div className="lg:hidden space-y-2.5 pt-1">
                          {uiBlocks.map((block) => {
                            const blockKey = `${turn.id}_mob_${block.component}_${JSON.stringify(block.props)}`;
                            return (
                              <SduiBlockRenderer
                                key={blockKey}
                                block={block}
                                context={renderContext}
                              />
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            {isSending && (
              <div className="inline-flex items-center gap-2 text-[12px] text-[var(--text-tertiary)]">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent)]" />
                <span>Routing intent and verifying numbers...</span>
              </div>
            )}
            <div ref={scrollEndRef} />
          </div>

          {/* Contextual Smart Follow-Up Chips */}
          {activeFollowUps.length > 0 && (
            <div
              data-testid="bot-followups"
              className="pt-2.5 pb-1 flex items-center gap-1.5 flex-wrap border-t border-[var(--border-subtle)] shrink-0"
            >
              {activeFollowUps.map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => handleFollowUpClick(chip)}
                  className="px-2.5 py-1 rounded-full text-[11px] font-medium bg-[var(--control-bg)] hover:bg-[var(--accent-soft)] text-[var(--text-secondary)] hover:text-[var(--accent)] apple-transition"
                >
                  {chip.label}
                </button>
              ))}
            </div>
          )}

          {/* Open-ended Prompt Composer */}
          <form
            onSubmit={handleSubmit}
            className="pt-2.5 mt-1 border-t border-[var(--border-subtle)] flex items-center gap-2 shrink-0"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask anything or test 'What if I spend $400?'..."
              aria-label="Ask Budget Bot"
              className="flex-1 min-w-0 px-3.5 py-2 rounded-full bg-[var(--surface)] border border-[var(--border-strong)] text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/40"
            />
            <button
              type="submit"
              disabled={!input.trim() || isSending}
              aria-label="Send message"
              className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)] disabled:opacity-40 active:scale-[0.97] apple-transition shrink-0"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </section>

        {/* Right Living Stage (Desktop lg+): Spacious Animated SDUI Dashboard Grid */}
        <section
          data-testid="bot-living-stage"
          className="hidden lg:flex flex-1 min-w-0 flex-col rounded-[22px] bg-[var(--surface-nested)]/70 border border-[var(--border-subtle)] p-5 overflow-y-auto"
        >
          <AnimatePresence mode="wait">
            <motion.div
              key={stageTurn?.id ?? 'empty'}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
              className="space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--accent)]">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{stageTurn?.title ?? 'Living Stage'}</span>
                  </div>
                  {stageTextBlocks[0] && (
                    <p className="text-[13.5px] text-[var(--text-secondary)] leading-relaxed">
                      {stageTextBlocks[0].content}
                    </p>
                  )}
                </div>
                {stageTurn?.meta && (
                  <span className="shrink-0 px-2.5 py-1 rounded-full text-[11px] font-medium bg-[var(--surface)] border border-[var(--border-subtle)] text-[var(--text-tertiary)]">
                    {stageTurn.meta}
                  </span>
                )}
              </div>

              {stageUiBlocks.length > 0 ? (
                <div className="grid grid-cols-1 xl:grid-cols-2 gap-3.5 items-start">
                  {stageUiBlocks.map((block) => {
                    const blockKey = `${stageTurn?.id ?? 'stage'}_ui_${block.component}_${JSON.stringify(block.props)}`;
                    return (
                      <div key={blockKey} className={getBlockSpanClass(block)}>
                        <SduiBlockRenderer
                          block={block}
                          context={renderContext}
                        />
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="rounded-[18px] apple-card p-6 text-center text-[13px] text-[var(--text-tertiary)]">
                  Click any Quick Action above or ask a question on the left to populate the Living Stage.
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </section>
      </div>
    </div>
  );
};
