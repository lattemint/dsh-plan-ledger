import assert from 'node:assert/strict';
import test from 'node:test';
import { renderOpenItems } from '../index.js';
import { initialPlanState, reducePlan } from '../lib/core.js';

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
    items: [{ title: 'todo1' }, { title: 'todo2', doneWhen: '下轮完成' }],
  }, 6);
  next = reducePlan(next.board, next.nextId, { action: 'complete', id: 'P-1', check: '已核验' }, 6);
  const text = renderOpenItems(next.board);
  assert.match(text, /计划账本 · 本轮开始时的未完成事项（仅本对话）/);
  assert.match(text, /P-2「todo2」（完成条件：下轮完成）/);
  assert.doesNotMatch(text, /P-1/);
  assert.doesNotMatch(text, /todo1/);
  assert.doesNotMatch(text, /system-reminder/);
  assert.match(text, /只有实际达标并核验过/);
  assert.match(text, /plan_board/);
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
