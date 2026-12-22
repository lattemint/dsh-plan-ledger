/**
 * Host half of the plan ledger: one session-scoped tool, log-derived state,
 * and one bounded model-facing context reminder at the first step of each turn.
 */
import { randomUUID } from 'node:crypto';
import {
  CONTEXT_SOURCE,
  LIMITS,
  META_KIND,
  PLAN_TOOL_NAME,
  describeBoard,
  foldPlanState,
  initialPlanState,
  planBoardJsonSchema,
  planBoardParameters,
  planBoardSchema,
  planStateSchema,
  reducePlan,
  resultMeta,
} from './lib/core.js';

export const name = 'plan-ledger';
export const inject = ['tools', 'sessionProjections'];

const PLAN_GUIDANCE = [
  '计划账本是本对话的长期计划栏，只有你能写入，用户只读。需要多步执行、跨轮推进或值得用户记住的工作，要先用本对话专属的 `plan_board` 记录用户能看懂的待办；寒暄、单一简单操作和纯事实问答不建条目。内置 `todo_write` 不是计划账本；向用户列计划时必须写进 `plan_board`。',
  '- 开始前列出可交付的结果，标题短而具体；必要时在 `doneWhen` 写清可核验的完成标准。',
  '- 每轮先核对未完成项（未完成摘要会自动提供；需要完整记录时调用 `plan_board` 的 `read`）。条目有固定编号；不删除、不整表替换、不静默遗漏。',
  '- 每轮结束前逐项检查：只有实际达到标准并核验过才用 `complete` 结项，并写一句 `check` 依据；没达到就保留未完成。取消不是失败的出口。',
  '- 只有不再需要、被新方向取代或用户要求取消时才用 `cancel`，并写 `reason`。措辞只可修订未结项；误标用 `reopen` 纠正。',
  '- 状态改变必须在作出决定的那一轮写入。完成或取消后条目仍会保留并逐轮淡化。回复中只简短说明变化，不要重抄整张表。',
].join('\n');

function deepFreeze(value) {
  if (value !== null && typeof value === 'object') {
    for (const key of Object.keys(value)) deepFreeze(value[key]);
    Object.freeze(value);
  }
  return value;
}

function contextMessage(text, openCount) {
  return deepFreeze({
    id: randomUUID(),
    role: 'user',
    content: [{ type: 'text', text }],
    source: {
      kind: CONTEXT_SOURCE,
      form: 'notice',
      summary: `${openCount} 项未完成`,
    },
  });
}

/** Render the open items delivered at the start of a turn, bounded for long sessions. */
export function renderOpenItems(board) {
  const open = board.items.filter(item => item.status === 'open');
  if (open.length === 0) return null;
  const head = [
    '计划账本 · 本轮开始时的未完成事项（仅本对话）',
  ];
  const tail = [
    '请继续核对并推进这些事项。只有实际达标并核验过，才用 `plan_board` 的 `complete` 结项；没达到就保留未完成。完整记录（含已完成／取消项）可调用 `plan_board` 的 `read`。',
  ];
  // Reserve room for the omission notice so the complete reminder stays bounded.
  let remaining = LIMITS.contextChars - head.join('\n').length - tail.join('\n').length - 120;
  const lines = [];
  for (const item of open) {
    const line = `- ${item.id}「${item.title}」${item.doneWhen ? `（完成条件：${item.doneWhen}）` : ''}`;
    if (lines.length > 0 && line.length + 1 > remaining) break;
    lines.push(line);
    remaining -= line.length + 1;
  }
  if (lines.length < open.length) {
    lines.push(`… 还有 ${open.length - lines.length} 项未在此摘要显示，请调用 \`plan_board\` 的 \`read\` 查看。`);
  }
  return [...head, ...lines, ...tail].join('\n');
}

function makeTool(stateHandle) {
  return {
    name: PLAN_TOOL_NAME,
    host: 'independent',
    description:
      '维护本对话专属的长期计划账本（不是只做当前轮进度的内置 todo_write）。add 追加待办；complete 完成（必填自检依据 check）；cancel 取消（必填 reason）；revise 只修订未结项；reopen 纠正误标；read 读取完整账本。条目只追加、保留在原位；没有删除、清空或整表替换操作。',
    parameters: planBoardParameters,
    guidance: {
      section: 'plan-ledger',
      order: 'PLAN_POLICY',
      text: PLAN_GUIDANCE,
    },
    output: {
      schema: planBoardJsonSchema,
      render(args, value) {
        try {
          return [{ type: 'text', text: describeBoard(value, args) }];
        } catch {
          return [{ type: 'text', text: '计划账本已更新。' }];
        }
      },
      presentationMeta(_args, value) {
        return resultMeta(value);
      },
    },
    async execute(args, exec) {
      if (!exec.agent) throw new Error('plan_board requires an owning conversation');
      const state = stateHandle.stateOf(exec.agent.session);
      const next = reducePlan(state.board, state.nextId, args, state.board.currentTurn);
      return next.board;
    },
  };
}

export async function apply(ctx) {
  const stateHandle = await ctx.sessionProjections.register({
    key: 'planLedger',
    stateVersion: 1,
    stateSchema: planStateSchema,
    init: () => initialPlanState(),
    apply: (state, event) => foldPlanState(state, event),
    wire: {
      viewSchema: planBoardSchema,
      view: state => state.board,
      summary: false,
    },
  });

  ctx.on('agent/pre-step', async ({ agent, turn, step, signal }, next) => {
    const decision = await next();
    if (decision.kind !== 'enter' || signal.aborted || step !== 1) return decision;
    if (ctx.tools.get(PLAN_TOOL_NAME, agent) === undefined) return decision;
    const state = stateHandle.stateOf(agent.session);
    if (state.injectedTurn === turn) return decision;
    if (decision.messages.some(message => message.source?.kind === CONTEXT_SOURCE)) return decision;
    const text = renderOpenItems(state.board);
    if (text === null) return decision;
    return { ...decision, messages: [...decision.messages, contextMessage(text, state.board.counts.open)] };
  }, { prepend: true });

  ctx.tools.register(makeTool(stateHandle));
}
