import assert from 'node:assert/strict';
import test from 'node:test';
import { apply, renderOpenItems } from '../index.js';
import {
  META_KIND,
  foldPlanState,
  initialPlanState,
  reducePlan,
  resultMeta,
} from '../lib/core.js';

function boardWithOpenItems(count) {
  const state = initialPlanState();
  const withTurn = { ...state, board: { ...state.board, currentTurn: 7 } };
  let board = withTurn.board;
  let nextId = withTurn.nextId;
  for (let start = 0; start < count; start += 20) {
    const items = Array.from({ length: Math.min(20, count - start) }, (_, offset) => ({
      title: `任务 ${start + offset + 1}`,
      doneWhen: `核验第 ${start + offset + 1} 项`,
    }));
    ({ board, nextId } = reducePlan(board, nextId, { action: 'add', items }, 7));
  }
  return board;
}

test('turn context contains only open items and tells the model how to close them honestly', () => {
  let state = initialPlanState();
  state = { ...state, board: { ...state.board, currentTurn: 6 } };
  let next = reducePlan(state.board, state.nextId, {
    action: 'add',
    items: [
      { title: 'todo1' },
      { title: 'todo2', doneWhen: '下轮完成', progress: '已完成一半', nextStep: '补完测试' },
    ],
  }, 6);
  next = reducePlan(next.board, next.nextId, { action: 'complete', id: 'P-1', check: '已核验' }, 6);
  const text = renderOpenItems(next.board);
  assert.match(text, /计划账本 · 当前未完成事项（仅本对话，跨轮工作记忆；不是新的用户请求）/);
  assert.match(text, /P-2「todo2」（完成条件：下轮完成；进展：已完成一半；下一步：补完测试）/);
  assert.doesNotMatch(text, /P-1/);
  assert.doesNotMatch(text, /todo1/);
  assert.doesNotMatch(text, /system-reminder/);
  assert.match(text, /只有实际达标并核验过/);
  assert.match(text, /plan_board/);
  assert.match(text, /上下文压缩/);
  assert.equal(renderOpenItems({ ...next.board, items: next.board.items.map(item => ({ ...item, status: 'done', closedTurn: 6, check: 'ok', cancelReason: undefined })).map(item => ({ ...item, check: item.check ?? 'ok' })) }), null);
});

test('long open lists are capped with a pointer to the full read action', () => {
  const board = boardWithOpenItems(400);
  const text = renderOpenItems(board);
  assert.ok(text.length <= 6000);
  assert.match(text, /还有 \d+ 项未在此摘要显示/);
  assert.match(text, /plan_board/);
  assert.match(text, /read/);
});

test('apply registers compact-safe runtime context and no turn-only pre-step notifier', async () => {
  let registration;
  let contextDefinition;
  let toolDefinition;
  let preStepListeners = 0;
  const ctx = {
    sessionProjections: {
      async register(definition) {
        registration = definition;
        return { stateOf(session) { return session.state; } };
      },
    },
    systemPrompt: {
      getContextOrder(name) {
        assert.equal(name, 'PLUGIN_CLIS');
        return 220;
      },
      context(definition) {
        contextDefinition = definition;
        return () => {};
      },
    },
    tools: {
      register(definition) {
        toolDefinition = definition;
        return () => {};
      },
    },
    on() {
      preStepListeners += 1;
    },
  };

  await apply(ctx);
  assert.equal(registration.key, 'planLedger');
  assert.equal(registration.stateVersion, 3);
  assert.equal(preStepListeners, 0);
  assert.equal(contextDefinition.name, 'plan-ledger:board');
  assert.equal(contextDefinition.order, 221);
  assert.equal(contextDefinition.required, true);
  assert.equal(contextDefinition.interpolate, false);
  assert.equal(toolDefinition.parameters.properties.action.description.includes('progress'), true);
  assert.equal(Boolean(toolDefinition.parameters.properties.progress), true);
  assert.equal(Boolean(toolDefinition.parameters.properties.nextStep), true);
  assert.match(toolDefinition.guidance.text, /上下文压缩或会话变长后/);
  assert.match(toolDefinition.guidance.text, /progress/);
  assert.match(toolDefinition.guidance.text, /nextStep/);
  assert.match(toolDefinition.guidance.text, /变更操作的结果只回显受影响条目/);
  assert.match(toolDefinition.description, /变更类操作只回显受影响条目和当前计数/);

  assert.equal(contextDefinition.text({}), '');
  let state = initialPlanState();
  state = foldPlanState(state, { type: 'turn/start', data: { turn: 1 } });
  assert.equal(contextDefinition.text({ session: { state } }), '');
  const next = reducePlan(state.board, state.nextId, {
    action: 'add',
    items: [{ title: '跨轮任务', progress: '正在做', nextStep: '继续做' }],
  }, 1);
  state = foldPlanState(state, {
    type: 'tool/result',
    data: { turn: 1, message: { isError: false }, meta: { kind: META_KIND, ...resultMeta(next.board) } },
  });
  const text = contextDefinition.text({ session: { state } });
  assert.match(text, /P-1「跨轮任务」/);
  assert.match(text, /进展：正在做；下一步：继续做/);
  assert.doesNotMatch(text, /system-reminder/);

  const rendered = toolDefinition.output.render({
    action: 'add',
    items: [{ title: '跨轮任务' }],
  }, next.board);
  assert.equal(rendered[0].type, 'text');
  assert.match(rendered[0].text, /P-1 跨轮任务/);
});
