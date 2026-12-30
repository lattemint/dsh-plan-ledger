/**
 * Host half of the plan ledger: one session-scoped tool, log-derived state,
 * and one bounded dynamic working-memory context for open items.
 */
import {
  LIMITS,
  PLAN_TOOL_NAME,
  describeBoard,
  foldPlanState,
  initialPlanState,
  openItemDetailText,
  planBoardJsonSchema,
  planBoardParameters,
  planBoardSchema,
  planStateSchema,
  reducePlan,
  resultMeta,
} from './lib/core.js';

export const name = 'plan-ledger';
export const inject = ['tools', 'sessionProjections', 'systemPrompt'];

const PLAN_GUIDANCE = [
  '计划账本是本对话的长期计划栏和跨轮工作记忆，只有你能写入，用户只读。需要多步执行、跨轮推进或值得用户记住的工作，要先用本对话专属的 `plan_board` 记录用户能看懂的待办；寒暄、单一简单操作和纯事实问答不建条目。内置 `todo_write` 不是计划账本；向用户列计划时必须写进 `plan_board`。',
  '- 用户一次给出一长串任务或多个阶段目标时，先整理成可核验的条目，可以分批写入；标题短而具体，`doneWhen` 写清达标条件。',
  '- 每轮先核对未完成项（当前的未完成摘要会自动注入；需要完整记录时调用 `plan_board` 的 `read`）。条目有固定编号；不删除、不整表替换、不静默遗漏。变更操作的结果只回显受影响条目。',
  '- 在阶段节点用 `revise` 更新未结项的 `progress`（做到哪里、已验证的事实或阻塞）和 `nextStep`（下一步具体动作）；未完成项可以跨多轮保留，不要求当轮清空。',
  '- 上下文压缩或会话变长后，以自动注入的未完成摘要和 `plan_board` 的 `read` 结果为准，不要因摘要丢失计划细节而重建重复条目。',
  '- 每轮结束前逐项检查：只有实际达到标准并核验过才用 `complete` 结项，并写一句 `check` 依据；没达到就保留未完成。取消不是失败的出口。',
  '- 只有不再需要、被新方向取代或用户要求取消时才用 `cancel`，并写 `reason`。误标用 `reopen` 纠正；状态改变必须在作出决定的那一轮写入。完成或取消后条目仍会保留并逐轮淡化。',
  '- 回复中只简短说明变化，不要重抄整张表。',
].join('\n');

/** Render the current open items as bounded working memory for the model. */
export function renderOpenItems(board) {
  const open = board.items.filter(item => item.status === 'open');
  if (open.length === 0) return null;
  const head = [
    '计划账本 · 当前未完成事项（仅本对话，跨轮工作记忆；不是新的用户请求）',
  ];
  const tail = [
    '请以这些未完成项为当前进度，继续核对并推进。只有实际达标并核验过，才用 `plan_board` 的 `complete` 结项；没达到就保留未完成。上下文压缩或会话变长后，以这份摘要和 `plan_board` 的 `read` 结果为准，不要因摘要丢失计划细节而重建重复条目；完整记录（含已完成／取消项）可调用 `read` 查看。',
  ];
  // Reserve room for the omission notice so the complete reminder stays bounded.
  let remaining = LIMITS.contextChars - head.join('\n').length - tail.join('\n').length - 120;
  const lines = [];
  for (const item of open) {
    const details = openItemDetailText(item);
    const line = `- ${item.id}「${item.title}」${details.length > 0 ? `（${details}）` : ''}`;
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
      '维护本对话专属的长期计划账本（不是只做当前轮进度的内置 todo_write）。add 追加待办（可带 progress、nextStep）；complete 完成（必填自检依据 check）；cancel 取消（必填 reason）；revise 更新未结项的标题、完成条件、progress 或 nextStep（至少一项；可选字段传空字符串可清除）；reopen 纠正误标；read 读取完整账本（含已结项记录）。变更类操作只回显受影响条目和当前计数；未结项的 progress 和 nextStep 用于跨轮及上下文压缩后的工作记忆，结项时清除。条目只追加、保留原位；没有删除或整表替换操作。',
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
    stateVersion: 3,
    stateSchema: planStateSchema,
    init: () => initialPlanState(),
    apply: (state, event) => foldPlanState(state, event),
    wire: {
      viewSchema: planBoardSchema,
      view: state => state.board,
      summary: false,
    },
  });

  // Runtime context is re-evaluated before every model attempt and re-emitted
  // after compaction, including retries that do not revisit agent/pre-step.
  ctx.systemPrompt.context({
    name: 'plan-ledger:board',
    order: ctx.systemPrompt.getContextOrder('PLUGIN_CLIS') + 1,
    required: true,
    interpolate: false,
    text: ({ session }) => {
      if (session === undefined) return '';
      return renderOpenItems(stateHandle.stateOf(session).board) ?? '';
    },
  });

  ctx.tools.register(makeTool(stateHandle));
}
