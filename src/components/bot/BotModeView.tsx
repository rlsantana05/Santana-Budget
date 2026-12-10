import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRightLeft,
  ArrowUpRight,
  BarChart2,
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
import {
  formatCents, formatMonthLabel, generateId, getTodayISO,
} from '../../utils/format';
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
    label: 'Subscriptions',
    promptLabel: 'Flag subscriptions and price creep',
    icon: <Repeat className="w-3.5 h-3.5" />,
  },
  {
    id: 'rebalance_plan',
    testId: 'bot-quick-rebalance-plan',
    label: 'Rebalance',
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
      meta: formatMonthLabel(selectedMonth, 'long'),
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
      formatMonthLabel(selectedMonth, 'long'),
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
      formatMonthLabel(targetMonth, 'long'),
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
        title: 'Transfer Complete',
        meta: 'Completed',
        blocks: [
          {
            type: 'text',
            content: `Moved ${formatCents(action.amountCents)} from ${action.fromName} to ${action.toName}.`,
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

      const sourceLabel = payload.source === 'llm' && payload.model
        ? payload.model
        : formatMonthLabel(selectedMonth, 'long');

      pushResponseTurn(payload, sourceLabel);
    } catch {
      const fallback = routePromptDeterministically(trimmed, state, selectedMonth, todayISO);
      pushResponseTurn(fallback, formatMonthLabel(selectedMonth, 'long'));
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
    <div className="flex-1 min-h-0 flex flex-col max-w-[1320px] w-full mx-auto px-4 lg:px-8 pb-[calc(4.5rem+env(safe-area-inset-bottom))] lg:pb-6">
      {/* Header + Quick-Action Strip */}
      <div className="pt-4 pb-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-[10px] bg-[var(--surface)] border border-[var(--border)] text-[var(--text-primary)] flex items-center justify-center">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <div className="font-display font-semibold text-[15px] text-[var(--text-primary)] leading-tight">
              Assistant
            </div>
            <div className="text-[12px] text-[var(--text-tertiary)]">
              {botStatus.llmConfigured && botStatus.model
                ? `${formatMonthLabel(selectedMonth, 'long')} · ${botStatus.model}`
                : `${formatMonthLabel(selectedMonth, 'long')} · Briefings & Scenarios`}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={handleReset}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--border-strong)] apple-transition"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>New session</span>
        </button>
      </div>

      {/* Quick Prompts */}
      <div className="pb-3.5 flex items-center gap-1.5 flex-wrap shrink-0">
        {QUICK_ACTIONS.map((action) => (
          <button
            key={action.id}
            type="button"
            data-testid={action.testId}
            onClick={() => handleQuickAction(action)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] font-medium bg-[var(--surface)] border border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)] active:scale-[0.98] apple-transition"
          >
            <span className="text-[var(--text-tertiary)]">{action.icon}</span>
            <span>{action.label}</span>
          </button>
        ))}
      </div>

      {/* Split Workspace: Left Conversation Rail + Right Frameless Canvas */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-6">
        {/* Left Rail: Conversation Stream, Follow-Up Chips & Prompt Composer */}
        <section className="w-full lg:w-[356px] xl:w-[380px] lg:shrink-0 flex-1 lg:flex-initial min-h-0 flex flex-col rounded-[22px] apple-card p-4">
          <div className="flex-1 min-h-0 overflow-y-auto pr-1 space-y-4 py-1">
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
                    <div className="cta-primary max-w-[88%] rounded-[16px] rounded-br-[5px] px-3.5 py-2 text-[13px] font-medium">
                      {textBlocks[0]?.content ?? ''}
                    </div>
                  ) : (
                    <div className="w-full space-y-2">
                      {(turn.title || uiBlocks.length > 0) && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--text-tertiary)]">
                            {turn.title ?? 'Assistant'}
                          </span>
                          {uiBlocks.length > 0 && (
                            <button
                              type="button"
                              onClick={() => setStageTurnId(turn.id)}
                              className={`hidden lg:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-semibold apple-transition ${
                                isOnStage
                                  ? 'bg-[var(--row-selected)] text-[var(--text-primary)]'
                                  : 'bg-[var(--control-bg)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                              }`}
                            >
                              <LayoutGrid className="w-3 h-3" />
                              <span>{isOnStage ? 'Viewing' : `${uiBlocks.length} cards`}</span>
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

                      {/* Inline Cards on Mobile Viewports (< lg) */}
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

            {turns.length === 1 && !isSending && (
              <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2">
                <p className="font-editorial italic text-[18px] text-[var(--text-secondary)] px-0.5 leading-tight">
                  Explore a question
                </p>
                <div className="space-y-1.5">
                  {[
                    'Can I afford a $400 extra expense?',
                    'Where is my spending creeping up?',
                    'Suggest a smart envelope rebalance',
                  ].map((promptText) => (
                    <button
                      key={promptText}
                      type="button"
                      onClick={() => sendPrompt(promptText)}
                      className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-[12px] text-left text-[12.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-[var(--surface-nested)]/65 hover:bg-[var(--surface-nested)] apple-transition"
                    >
                      <span className="truncate">{promptText}</span>
                      <ArrowUpRight className="w-3.5 h-3.5 text-[var(--text-tertiary)] shrink-0" />
                    </button>
                  ))}
                </div>
              </div>
            )}

            {isSending && (
              <div className="inline-flex items-center gap-2 text-[12px] text-[var(--text-tertiary)]">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--text-primary)]" />
                <span>Checking your numbers...</span>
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
                  className="px-2.5 py-1 rounded-full text-[11px] font-medium bg-[var(--control-bg)] hover:bg-[var(--row-selected)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] apple-transition"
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
              placeholder='Ask anything or test "What if $400?"...'
              aria-label="Ask Assistant"
              className="flex-1 min-w-0 px-3.5 py-2 rounded-full bg-[var(--surface-nested)] border border-[var(--border)] text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-none focus:border-[var(--border-strong)]"
            />
            <button
              type="submit"
              disabled={!input.trim() || isSending}
              aria-label="Send message"
              className="cta-primary inline-flex items-center justify-center w-9 h-9 rounded-full disabled:opacity-35 active:scale-[0.97] apple-transition shrink-0"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </section>

        {/* Right Visual Canvas (Desktop lg+): Frameless Stage */}
        <section
          data-testid="bot-living-stage"
          className="hidden lg:flex flex-1 min-w-0 flex-col overflow-y-auto pr-1"
        >
          <AnimatePresence mode="wait">
            <motion.div
              key={stageTurn?.id ?? 'empty'}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
              className="space-y-4 pb-6"
            >
              <div className="flex items-start justify-between gap-3 px-0.5">
                <div className="min-w-0 space-y-1">
                  <h2 className="font-display font-semibold text-[18px] text-[var(--text-primary)] tracking-[-0.02em]">
                    {stageTurn?.title ?? 'Overview'}
                  </h2>
                  {stageTextBlocks[0] && (
                    <p className="text-[13.5px] text-[var(--text-secondary)] leading-relaxed max-w-2xl">
                      {stageTextBlocks[0].content}
                    </p>
                  )}
                </div>
                {stageTurn?.meta && (
                  <span className="shrink-0 px-2.5 py-1 rounded-full text-[11.5px] font-medium bg-[var(--surface)] border border-[var(--border)] text-[var(--text-tertiary)]">
                    {stageTurn.meta}
                  </span>
                )}
              </div>

              {stageUiBlocks.length > 0 ? (
                <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-start">
                  {stageUiBlocks.map((block, idx) => {
                    const blockKey = `${stageTurn?.id ?? 'stage'}_ui_${block.component}_${JSON.stringify(block.props)}`;
                    return (
                      <motion.div
                        key={blockKey}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.24, delay: idx * 0.045, ease: 'easeOut' }}
                        className={getBlockSpanClass(block)}
                      >
                        <SduiBlockRenderer
                          block={block}
                          context={renderContext}
                        />
                      </motion.div>
                    );
                  })}
                </div>
              ) : (
                <div className="rounded-[20px] apple-card p-8 text-center text-[13px] text-[var(--text-tertiary)]">
                  Choose a quick prompt above or ask a question on the left to inspect your numbers.
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </section>
      </div>
    </div>
  );
};
