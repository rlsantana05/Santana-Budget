import { getBudgetState, getOwnerId } from './db.mjs';
import { validateAndSanitizeBlock } from '../src/engine/sduiContract.ts';
import {
  executeSduiTool,
  routePromptDeterministically,
} from '../src/engine/sduiTools.ts';

const OPENAI_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'get_monthly_summary',
      description: 'Compute verified total spending vs 3-month average, 4-month trend, and top flex envelope for the selected month.',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'check_category',
      description: 'Compute verified envelope progress, 4-month trend, and recent transactions for a budget category.',
      parameters: {
        type: 'object',
        properties: {
          categoryQuery: {
            type: 'string',
            description: 'Category name or keyword such as "Dining", "Groceries", "Electric", or "Gas".',
          },
        },
        required: ['categoryQuery'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'flag_subscriptions',
      description: 'Detect recurring charges, subscription price creep, and unscheduled monthly bills.',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'suggest_rebalance',
      description: 'Compute a safe envelope transfer proposal respecting protected categories.',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_morning_pulse',
      description: 'Compute proactive daily briefing with checking runway low point, urgent envelope, and optional rebalance or trend.',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'simulate_what_if',
      description: 'Simulate the paycheck runway and category impact of an extra one-time spend amount in integer cents.',
      parameters: {
        type: 'object',
        properties: {
          amountCents: {
            type: 'integer',
            description: 'Planned extra spend in integer cents (e.g. 40000 for $400).',
          },
          scenarioLabel: {
            type: 'string',
            description: 'Short label for the scenario, e.g. "Weekend trip" or "Car repair".',
          },
          categoryQuery: {
            type: 'string',
            description: 'Optional budget category name such as "Dining" or "Vacation".',
          },
        },
        required: ['amountCents'],
      },
    },
  },
];

const SYSTEM_PROMPT = [
  'You are the Santana Budget SDUI Intent & Data Router.',
  'Never calculate totals, balances, or percentages yourself. Always call one of the provided tools first to get verified data and pre-validated suggestedBlocks.',
  'Respond with ONLY a valid JSON object of the form {"blocks": [...]} containing 1 short narrative text block ({type:"text",content:"..."}) and 1-2 UI blocks copied from the tool output (never alter any numeric props).',
  'Allowed UI block components (version: 1): kpi_delta, envelope_bar, mini_trend, tx_slice, rebalance_action, what_if_sim.',
].join('\n');

export function getBotConfig() {
  getOwnerId();
  const baseUrl = (process.env.LLM_BASE_URL || '').trim();
  const apiKey = (process.env.LLM_API_KEY || '').trim();
  const model = (process.env.LLM_MODEL || '').trim() || 'gemini-2.5-flash';
  return {
    llmConfigured: Boolean(baseUrl && apiKey),
    baseUrl,
    apiKey,
    model,
  };
}

function extractJsonBlocks(rawContent) {
  if (typeof rawContent !== 'string' || !rawContent.trim()) return null;
  const cleaned = rawContent
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '');
  try {
    const parsed = JSON.parse(cleaned);
    if (Array.isArray(parsed?.blocks)) {
      return parsed.blocks.map(validateAndSanitizeBlock);
    }
  } catch {
    return [{ type: 'text', content: rawContent.trim() }];
  }
  return null;
}

export async function handleBotChatRequest(body) {
  const startedAt = Date.now();
  const message = typeof body?.message === 'string' ? body.message.trim() : '';
  if (!message) {
    return {
      blocks: [{ type: 'text', content: 'Ask a question about your spending, envelopes, or subscriptions.' }],
      source: 'deterministic',
      latencyMs: 1,
    };
  }

  const todayISO = new Date().toISOString().slice(0, 10);
  const selectedMonth = typeof body?.selectedMonth === 'string' && /^\d{4}-\d{2}$/.test(body.selectedMonth)
    ? body.selectedMonth
    : todayISO.slice(0, 7);
  const asOfDate = typeof body?.asOfDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.asOfDate)
    ? body.asOfDate
    : todayISO;

  let state = null;
  try {
    state = await getBudgetState();
  } catch {
    state = null;
  }
  if (!state && body?.fallbackState && Array.isArray(body.fallbackState.accounts)) {
    state = body.fallbackState;
  }
  if (!state) {
    return {
      blocks: [{ type: 'text', content: 'No budget state is available yet.' }],
      source: 'deterministic',
      latencyMs: Math.max(1, Date.now() - startedAt),
    };
  }

  const cfg = getBotConfig();
  if (!cfg.llmConfigured) {
    const routed = routePromptDeterministically(message, state, selectedMonth, asOfDate);
    return {
      ...routed,
      latencyMs: Math.max(1, Date.now() - startedAt),
    };
  }

  const endpoint = `${cfg.baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const messages = [
    { role: 'system', content: SYSTEM_PROMPT },
    ...(Array.isArray(body?.history)
      ? body.history
        .filter((h) => h && (h.role === 'user' || h.role === 'assistant') && typeof h.content === 'string')
        .slice(-6)
      : []),
    { role: 'user', content: message },
  ];

  try {
    let latestFollowUps;
    for (let round = 0; round < 3; round += 1) {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${cfg.apiKey}`,
        },
        body: JSON.stringify({
          model: cfg.model,
          messages,
          tools: OPENAI_TOOLS,
          tool_choice: round === 0 ? 'auto' : undefined,
          temperature: 0.2,
        }),
      });

      if (!response.ok) {
        throw new Error(`LLM HTTP ${response.status}`);
      }

      const payload = await response.json();
      const choice = payload?.choices?.[0]?.message;
      if (!choice) throw new Error('Empty LLM choice');

      if (Array.isArray(choice.tool_calls) && choice.tool_calls.length > 0) {
        messages.push({
          role: 'assistant',
          content: choice.content ?? '',
          tool_calls: choice.tool_calls,
        });

        for (const tc of choice.tool_calls) {
          const fnName = tc?.function?.name || '';
          let parsedArgs = {};
          try {
            parsedArgs = tc?.function?.arguments ? JSON.parse(tc.function.arguments) : {};
          } catch {
            parsedArgs = {};
          }
          const toolResult = executeSduiTool(fnName, parsedArgs, state, selectedMonth, asOfDate);
          if (Array.isArray(toolResult?.followUps)) {
            latestFollowUps = toolResult.followUps;
          }
          messages.push({
            role: 'tool',
            tool_call_id: tc.id,
            content: JSON.stringify(toolResult),
          });
        }
        continue;
      }

      const blocks = extractJsonBlocks(choice.content);
      if (blocks && blocks.length > 0) {
        return {
          blocks,
          source: 'llm',
          model: cfg.model,
          latencyMs: Math.max(1, Date.now() - startedAt),
          followUps: latestFollowUps,
        };
      }
      break;
    }
  } catch {
    // Fall back safely to deterministic intent routing if the provider is unreachable or misconfigured
  }

  const fallback = routePromptDeterministically(message, state, selectedMonth, asOfDate);
  return {
    ...fallback,
    latencyMs: Math.max(1, Date.now() - startedAt),
  };
}
