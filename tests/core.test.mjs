import assert from 'node:assert/strict';
import test from 'node:test';
import {
  META_KIND,
  describeBoard,
  fadeTier,
  foldPlanState,
  initialPlanState,
  isPlanBoard,
  isPlanState,
  openItemDetailText,
  planBoardSchema,
  planStateSchema,
  reducePlan,
  resultMeta,
} from '../lib/core.js';

function reduce(state, args, turn = state.board.currentTurn) {
  return reducePlan(state.board, state.nextId, args, turn);
}

function applyResult(state, board) {
  return foldPlanState(state, {
    type: 'tool/result',
    data: {
      turn: board.currentTurn,
      meta: { kind: META_KIND, ...resultMeta(board) },
      message: { isError: false },
    },
  });
}

test('add keeps fixed ids and order; todo1 and todo2 are appended', () => {
  let state = initialPlanState();
  state = foldPlanState(state, { type: 'turn/start', data: { turn: 1 } });
  let next = reduce(state, {
    action: 'add',
    items: [
      { title: 'todo1', doneWhen: '第一条测试计划写入账本' },
      { title: 'todo2' },
    ],
  });
  state = applyResult(state, next.board);
  assert.deepEqual(state.board.items.map(item => item.id), ['P-1', 'P-2']);
  assert.deepEqual(state.board.items.map(item => item.title), ['todo1', 'todo2']);
  assert.deepEqual(state.board.counts, { open: 2, done: 0, cancelled: 0, total: 2 });
  assert.equal(state.board.revision, 1);
  assert.equal(isPlanState(state), true);
  assert.equal(isPlanBoard(state.board), true);
  assert.equal(planStateSchema.parse(state), state);
  assert.equal(planBoardSchema.parse(state.board), state.board);
});

test('complete strikes in place and records the closing turn and self-check', () => {
  let state = initialPlanState();
  state = foldPlanState(state, { type: 'turn/start', data: { turn: 1 } });
  let next = reduce(state, { action: 'add', items: [{ title: 'todo1' }, { title: 'todo2' }] });
  state = applyResult(state, next.board);
  next = reduce(state, { action: 'complete', id: 'P-1', check: 'todo1 已完成并通过检查' });
  state = applyResult(state, next.board);
  assert.equal(state.board.items[0].title, 'todo1');
  assert.equal(state.board.items[0].status, 'done');
  assert.equal(state.board.items[0].closedTurn, 1);
  assert.equal(state.board.items[0].check, 'todo1 已完成并通过检查');
  assert.equal(state.board.items[1].status, 'open');
  assert.equal(fadeTier(state.board.items[0], state.board.currentTurn), 'current');
  assert.equal(fadeTier(state.board.items[1], state.board.currentTurn), 'open');
});

test('later turns move closed items through mid and old tiers without removing them', () => {
  let state = initialPlanState();
  state = foldPlanState(state, { type: 'turn/start', data: { turn: 1 } });
  let next = reduce(state, { action: 'add', items: [{ title: 'todo1' }, { title: 'todo2' }] });
  state = applyResult(state, next.board);
  next = reduce(state, { action: 'complete', id: 'P-1', check: '核验通过' });
  state = applyResult(state, next.board);

  state = foldPlanState(state, { type: 'turn/start', data: { turn: 2 } });
  assert.equal(state.board.items.length, 2);
  assert.equal(fadeTier(state.board.items[0], state.board.currentTurn), 'mid');
  assert.equal(fadeTier(state.board.items[1], state.board.currentTurn), 'open');

  next = reduce(state, { action: 'complete', id: 'P-2', check: '第二轮核验通过' });
  state = applyResult(state, next.board);
  assert.equal(fadeTier(state.board.items[0], state.board.currentTurn), 'mid');
  assert.equal(fadeTier(state.board.items[1], state.board.currentTurn), 'current');

  state = foldPlanState(state, { type: 'turn/start', data: { turn: 3 } });
  assert.equal(fadeTier(state.board.items[0], state.board.currentTurn), 'old');
  assert.equal(fadeTier(state.board.items[1], state.board.currentTurn), 'mid');
  assert.deepEqual(state.board.items.map(item => item.id), ['P-1', 'P-2']);

  state = foldPlanState(state, { type: 'turn/start', data: { turn: 4 } });
  assert.equal(fadeTier(state.board.items[0], state.board.currentTurn), 'old');
  assert.equal(fadeTier(state.board.items[1], state.board.currentTurn), 'old');
  assert.equal(state.board.items.length, 2);
  assert.equal(state.board.revision, 3);
});

test('read never changes the board or its revision', () => {
  let state = initialPlanState();
  state = foldPlanState(state, { type: 'turn/start', data: { turn: 1 } });
  const next = reduce(state, { action: 'read' });
  assert.equal(next.board, state.board);
  const after = applyResult(state, next.board);
  assert.equal(after, state);
  assert.equal(next.board.revision, 0);
});

test('failed tool results and unrelated tool metadata are ignored', () => {
  const state = initialPlanState();
  const failed = foldPlanState(state, {
    type: 'tool/result',
    data: {
      turn: 1,
      message: { isError: true },
      meta: { kind: META_KIND, revision: 1, items: [] },
    },
  });
  assert.equal(failed, state);
  const unrelated = foldPlanState(state, {
    type: 'tool/result',
    data: { turn: 1, message: { isError: false }, meta: { kind: 'other', revision: 1 } },
  });
  assert.equal(unrelated, state);
});

test('there is no delete or whole-list replace action', () => {
  let state = initialPlanState();
  state = foldPlanState(state, { type: 'turn/start', data: { turn: 1 } });
  let next = reduce(state, { action: 'add', items: [{ title: 'todo1' }, { title: 'todo2' }] });
  state = applyResult(state, next.board);
  assert.throws(() => reduce(state, { action: 'delete', id: 'P-1' }), /action must be one of/);
  assert.throws(() => reduce(state, { action: 'replace', items: [{ title: 'only' }] }), /action must be one of/);
  assert.throws(() => reduce(state, { action: 'add', items: [{ title: 'todo1' }] }), /already has the title/);
  assert.equal(state.board.items.length, 2);
});

test('title duplicate detection is case-insensitive within one add batch and across revisions', () => {
  let state = initialPlanState();
  state = foldPlanState(state, { type: 'turn/start', data: { turn: 1 } });
  let next = reduce(state, { action: 'add', items: [{ title: 'todo1' }, { title: 'todo2' }] });
  state = applyResult(state, next.board);

  assert.throws(
    () => reduce(state, { action: 'add', items: [{ title: 'Same' }, { title: 'same' }] }),
    /already has the title/,
  );
  assert.throws(
    () => reduce(state, { action: 'revise', id: 'P-2', title: 'TODO1' }),
    /already has the title/,
  );
  next = reduce(state, { action: 'revise', id: 'P-1', title: 'TODO1' });
  assert.equal(next.board.items[0].title, 'TODO1');
  assert.equal(state.board.items.length, 2);
});

test('completion and cancellation require a written check or reason', () => {
  let state = initialPlanState();
  state = foldPlanState(state, { type: 'turn/start', data: { turn: 1 } });
  let next = reduce(state, { action: 'add', items: [{ title: 'todo1' }, { title: 'todo2' }] });
  state = applyResult(state, next.board);
  assert.throws(() => reduce(state, { action: 'complete', id: 'P-1', check: '  ' }), /check must not be empty/);
  assert.throws(() => reduce(state, { action: 'cancel', id: 'P-2', reason: '' }), /reason must not be empty/);
  assert.equal(state.board.counts.open, 2);
});

test('cancel, revise, reopen and re-complete keep identity and reset the fade clock', () => {
  let state = initialPlanState();
  state = foldPlanState(state, { type: 'turn/start', data: { turn: 1 } });
  let next = reduce(state, { action: 'add', items: [{ title: 'todo1' }] });
  state = applyResult(state, next.board);

  next = reduce(state, {
    action: 'revise',
    id: 'P-1',
    title: 'todo1（修订）',
    doneWhen: '测试通过',
    progress: '已查完资料',
    nextStep: '编写测试',
  });
  state = applyResult(state, next.board);
  assert.equal(state.board.items[0].id, 'P-1');
  assert.equal(state.board.items[0].title, 'todo1（修订）');
  assert.equal(state.board.items[0].doneWhen, '测试通过');
  assert.equal(state.board.items[0].progress, '已查完资料');
  assert.equal(state.board.items[0].nextStep, '编写测试');

  next = reduce(state, { action: 'cancel', id: 'P-1', reason: '被新方向取代' });
  state = applyResult(state, next.board);
  assert.equal(state.board.items[0].status, 'cancelled');
  assert.equal(state.board.items[0].progress, undefined);
  assert.equal(state.board.items[0].nextStep, undefined);
  assert.throws(() => reduce(state, { action: 'revise', id: 'P-1', title: 'x' }), /reopen it before revising/);

  state = foldPlanState(state, { type: 'turn/start', data: { turn: 2 } });
  assert.equal(fadeTier(state.board.items[0], state.board.currentTurn), 'mid');
  next = reduce(state, { action: 'reopen', id: 'P-1' });
  state = applyResult(state, next.board);
  assert.equal(state.board.items[0].status, 'open');
  assert.equal(state.board.items[0].closedTurn, undefined);
  assert.equal(state.board.items[0].cancelReason, undefined);
  assert.equal(state.board.items[0].progress, undefined);
  assert.equal(state.board.items[0].nextStep, undefined);
  assert.equal(fadeTier(state.board.items[0], state.board.currentTurn), 'open');

  next = reduce(state, { action: 'complete', id: 'P-1', check: '重新核验通过' });
  state = applyResult(state, next.board);
  assert.equal(state.board.items[0].closedTurn, 2);
  assert.equal(fadeTier(state.board.items[0], state.board.currentTurn), 'current');
});

test('PTC sub-dispatch metadata also drives the board; failed dispatches do not', () => {
  let state = initialPlanState();
  state = foldPlanState(state, { type: 'turn/start', data: { turn: 1 } });
  const next = reduce(state, { action: 'add', items: [{ title: 'todo1' }] });
  const accepted = foldPlanState(state, {
    type: 'tool/ptc-dispatch',
    data: { isError: false, meta: { kind: META_KIND, ...resultMeta(next.board) } },
  });
  assert.equal(accepted.board.items[0].title, 'todo1');
  const rejected = foldPlanState(state, {
    type: 'tool/ptc-dispatch',
    data: { isError: true, meta: { kind: META_KIND, ...resultMeta(next.board) } },
  });
  assert.equal(rejected, state);
});

test('progress and nextStep are open-item working memory and can be revised or cleared', () => {
  let state = initialPlanState();
  state = foldPlanState(state, { type: 'turn/start', data: { turn: 1 } });
  let next = reduce(state, {
    action: 'add',
    items: [{
      title: '长任务',
      doneWhen: '交付报告',
      progress: '已完成调研',
      nextStep: '整理提纲',
    }],
  });
  state = applyResult(state, next.board);
  assert.equal(state.board.items[0].progress, '已完成调研');
  assert.equal(state.board.items[0].nextStep, '整理提纲');
  assert.match(
    describeBoard(state.board, { action: 'add', items: [{ title: '长任务' }] }),
    /进展：已完成调研；下一步：整理提纲/,
  );
  assert.equal(
    openItemDetailText({ doneWhen: '先做。', progress: '进行中；', nextStep: '继续。' }),
    '完成条件：先做；进展：进行中；下一步：继续。',
  );

  next = reduce(state, { action: 'revise', id: 'P-1', progress: '已写完提纲', nextStep: '补实验数据' });
  state = applyResult(state, next.board);
  assert.equal(state.board.items[0].title, '长任务');
  assert.equal(state.board.items[0].doneWhen, '交付报告');
  assert.equal(state.board.items[0].progress, '已写完提纲');
  assert.equal(state.board.items[0].nextStep, '补实验数据');

  next = reduce(state, { action: 'revise', id: 'P-1', progress: '', nextStep: '' });
  state = applyResult(state, next.board);
  assert.equal(state.board.items[0].progress, undefined);
  assert.equal(state.board.items[0].nextStep, undefined);
  assert.equal(state.board.items[0].title, '长任务');
  assert.equal(state.board.items[0].doneWhen, '交付报告');

  assert.throws(() => reduce(state, { action: 'revise', id: 'P-1' }), /at least one of title, doneWhen, progress, nextStep/);
  assert.throws(
    () => reduce(state, { action: 'revise', id: 'P-1', progress: 'x'.repeat(501) }),
    /progress must be at most 500 characters/,
  );
  assert.throws(
    () => reduce(state, { action: 'revise', id: 'P-1', nextStep: 'x'.repeat(301) }),
    /nextStep must be at most 300 characters/,
  );

  next = reduce(state, { action: 'revise', id: 'P-1', progress: '完成中', nextStep: '收尾' });
  state = applyResult(state, next.board);
  next = reduce(state, { action: 'complete', id: 'P-1', check: '报告已交付' });
  state = applyResult(state, next.board);
  assert.equal(state.board.items[0].status, 'done');
  assert.equal(state.board.items[0].progress, undefined);
  assert.equal(state.board.items[0].nextStep, undefined);
  assert.equal(isPlanBoard({
    ...state.board,
    items: [{ ...state.board.items[0], progress: '不应出现在结项上' }],
  }), false);
});

test('change results echo only affected items while read returns the full ledger', () => {
  let state = initialPlanState();
  state = foldPlanState(state, { type: 'turn/start', data: { turn: 1 } });
  let next = reduce(state, { action: 'add', items: [{ title: 'alpha' }, { title: 'beta' }] });
  state = applyResult(state, next.board);

  next = reduce(state, { action: 'complete', id: 'P-1', check: '核验一号' });
  state = applyResult(state, next.board);
  let text = describeBoard(state.board, { action: 'complete', id: 'P-1' });
  assert.equal(text.split('\n').length, 2);
  assert.match(text, /P-1 alpha/);
  assert.doesNotMatch(text, /P-2/);

  next = reduce(state, { action: 'revise', id: 'P-2', progress: '进行中' });
  state = applyResult(state, next.board);
  text = describeBoard(state.board, { action: 'revise', id: 'P-2' });
  assert.equal(text.split('\n').length, 2);
  assert.match(text, /P-2 beta/);
  assert.match(text, /进展：进行中/);
  assert.doesNotMatch(text, /P-1/);

  next = reduce(state, { action: 'cancel', id: 'P-2', reason: '改方向' });
  state = applyResult(state, next.board);
  text = describeBoard(state.board, { action: 'cancel', id: 'P-2' });
  assert.equal(text.split('\n').length, 2);
  assert.match(text, /取消原因：改方向/);
  assert.doesNotMatch(text, /P-1/);

  next = reduce(state, { action: 'reopen', id: 'P-1' });
  state = applyResult(state, next.board);
  text = describeBoard(state.board, { action: 'reopen', id: 'P-1' });
  assert.equal(text.split('\n').length, 2);
  assert.match(text, /P-1 alpha/);
  assert.doesNotMatch(text, /P-2/);

  next = reduce(state, { action: 'add', items: [{ title: 'gamma' }] });
  state = applyResult(state, next.board);
  text = describeBoard(state.board, { action: 'add', items: [{ title: 'gamma' }] });
  assert.equal(text.split('\n').length, 2);
  assert.match(text, /P-3 gamma/);
  assert.doesNotMatch(text, /P-1|P-2/);

  next = reduce(state, { action: 'revise', id: ' P-1 ', progress: '带空格的 id' });
  state = applyResult(state, next.board);
  text = describeBoard(state.board, { action: 'revise', id: ' P-1 ' });
  assert.equal(text.split('\n').length, 2);
  assert.match(text, /P-1 alpha/);
  assert.match(text, /进展：带空格的 id/);

  text = describeBoard(state.board, { action: 'read' });
  assert.equal(text.split('\n').length, 4);
  assert.match(text, /P-1 alpha[\s\S]*P-2 beta[\s\S]*P-3 gamma/);
});

test('mutation output stays bounded as closed history grows', () => {
  function boardWithOpenFirst(total) {
    let board = { ...initialPlanState().board, currentTurn: 1 };
    let nextId = 1;
    for (let start = 0; start < total; start += 20) {
      const count = Math.min(20, total - start);
      const items = Array.from({ length: count }, (_, offset) => ({
        title: `历史任务 ${start + offset + 1}`,
        doneWhen: '有明确核验结果',
      }));
      let next = reducePlan(board, nextId, { action: 'add', items }, 1);
      board = next.board;
      nextId = next.nextId;
      for (let offset = 0; offset < count; offset += 1) {
        const id = `P-${start + offset + 1}`;
        if (id === 'P-1') continue;
        next = reducePlan(board, nextId, { action: 'complete', id, check: '已逐项核验并记录依据。' }, 1);
        board = next.board;
      }
    }
    return { board, nextId };
  }

  const smallBase = boardWithOpenFirst(10);
  const largeBase = boardWithOpenFirst(100);
  const args = { action: 'revise', id: 'P-1', progress: '更新后的进展' };
  const small = reducePlan(smallBase.board, smallBase.nextId, args, 1).board;
  const large = reducePlan(largeBase.board, largeBase.nextId, args, 1).board;
  const smallText = describeBoard(small, args);
  const largeText = describeBoard(large, args);
  assert.equal(largeText.split('\n').length, 2);
  assert.match(largeText, /P-1 历史任务 1/);
  assert.match(largeText, /进展：更新后的进展/);
  assert.doesNotMatch(largeText, /历史任务 2/);
  assert.ok(largeText.length <= smallText.length + 10);

  const readText = describeBoard(large, { action: 'read' });
  assert.equal(readText.split('\n').length, 101);
  assert.match(readText, /历史任务 100/);
});

test('duplicate item ids are rejected by validation and log replay', () => {
  let state = initialPlanState();
  state = foldPlanState(state, { type: 'turn/start', data: { turn: 1 } });
  let next = reduce(state, { action: 'add', items: [{ title: '甲' }, { title: '乙' }] });
  state = applyResult(state, next.board);
  const [first, second] = state.board.items;
  const duplicated = [first, { ...second, id: first.id }];
  assert.equal(isPlanBoard({ ...state.board, items: duplicated }), false);
  assert.equal(isPlanState({ ...state, board: { ...state.board, items: duplicated } }), false);

  const before = state;
  state = foldPlanState(state, {
    type: 'tool/result',
    data: {
      turn: 2,
      message: { isError: false },
      meta: { kind: META_KIND, revision: state.board.revision + 1, items: duplicated },
    },
  });
  assert.equal(state, before);
});

test('optional text fields must be non-empty when present', () => {
  let state = initialPlanState();
  state = foldPlanState(state, { type: 'turn/start', data: { turn: 1 } });
  let next = reduce(state, { action: 'add', items: [{ title: '甲' }, { title: '乙' }] });
  state = applyResult(state, next.board);
  const open = state.board.items[0];
  assert.equal(isPlanBoard({
    ...state.board,
    items: [{ ...open, doneWhen: '' }, state.board.items[1]],
  }), false);

  next = reduce(state, { action: 'complete', id: 'P-1', check: '已核验' });
  state = applyResult(state, next.board);
  assert.equal(isPlanBoard({
    ...state.board,
    items: [{ ...state.board.items[0], check: '' }, state.board.items[1]],
  }), false);

  next = reduce(state, { action: 'cancel', id: 'P-2', reason: '改方向' });
  state = applyResult(state, next.board);
  assert.equal(isPlanBoard({
    ...state.board,
    items: [state.board.items[0], { ...state.board.items[1], cancelReason: '' }],
  }), false);
});

test('compaction events and legacy plan notices do not disturb the board', () => {
  let state = initialPlanState();
  state = foldPlanState(state, { type: 'turn/start', data: { turn: 1 } });
  const added = reduce(state, { action: 'add', items: [{ title: '压缩后保留', progress: '进行中', nextStep: '下一步' }] });
  state = applyResult(state, added.board);
  const before = state;

  for (const [type, data] of [
    ['compaction/start', { compactionId: 'c1', turn: 1 }],
    ['compaction/summary', { compactionId: 'c1', summary: [] }],
    ['compaction/end', { compactionId: 'c1', turn: 1 }],
    ['compaction/prune', { shadowedSeqs: [1] }],
  ]) {
    assert.equal(foldPlanState(state, { type, data }), before);
  }
  const legacyNotice = {
    type: 'user/message',
    data: { turn: 1, source: { kind: '计划账本', form: 'notice', summary: '1 项未完成' }, content: [] },
  };
  assert.equal(foldPlanState(state, legacyNotice), before);
  assert.equal(state.board.items[0].progress, '进行中');
  assert.equal(state.board.items[0].nextStep, '下一步');
});

test('legacy board.v1 metadata is still readable after the item format extension', () => {
  let state = initialPlanState();
  state = foldPlanState(state, { type: 'turn/start', data: { turn: 1 } });
  state = foldPlanState(state, {
    type: 'tool/result',
    data: {
      turn: 1,
      message: { isError: false },
      meta: {
        kind: 'dsh-plan-ledger/board.v1',
        revision: 1,
        items: [{ id: 'P-1', title: '旧账本条目', status: 'open', createdTurn: 1, changedTurn: 1 }],
      },
    },
  });
  assert.equal(state.board.revision, 1);
  assert.equal(state.board.items[0].title, '旧账本条目');
  assert.equal(state.board.items[0].progress, undefined);
  assert.equal(state.board.items[0].nextStep, undefined);
});

test('accepted results stamp new items with event time and preserve createdAt across later revisions', () => {
  let state = initialPlanState();
  state = foldPlanState(state, { type: 'turn/start', data: { turn: 1 } });
  const added = reduce(state, { action: 'add', items: [{ title: '昨天写的' }, { title: '也写在昨天' }] });
  state = foldPlanState(state, {
    type: 'tool/result',
    time: 1_700_000_000_000,
    data: { turn: 1, message: { isError: false }, meta: { kind: META_KIND, ...resultMeta(added.board) } },
  });
  assert.deepEqual(state.board.items.map(item => item.createdAt), [1_700_000_000_000, 1_700_000_000_000]);
  assert.equal(isPlanState(state), true);

  // A historical revision may omit createdAt; existing items must keep their first-seen time.
  const legacyRevision = {
    kind: META_KIND,
    revision: 2,
    items: [
      { ...state.board.items[0], status: 'done', changedTurn: 2, closedTurn: 2, check: '稍后核验', createdAt: undefined },
      { ...state.board.items[1], createdAt: undefined },
    ],
  };
  delete legacyRevision.items[0].createdAt;
  delete legacyRevision.items[1].createdAt;
  state = foldPlanState(state, {
    type: 'tool/result',
    time: 1_700_000_100_000,
    data: { turn: 2, message: { isError: false }, meta: legacyRevision },
  });
  assert.deepEqual(state.board.items.map(item => item.createdAt), [1_700_000_000_000, 1_700_000_000_000]);

  const addedLater = reduce(state, { action: 'add', items: [{ title: '今天写的' }] });
  state = foldPlanState(state, {
    type: 'tool/result',
    time: 1_700_000_200_000,
    data: { turn: 3, message: { isError: false }, meta: { kind: META_KIND, ...resultMeta(addedLater.board) } },
  });
  assert.deepEqual(state.board.items.map(item => item.createdAt), [1_700_000_000_000, 1_700_000_000_000, 1_700_000_200_000]);
  assert.equal(state.board.items[2].title, '今天写的');

  // Timestamps are part of the persisted item shape and must be valid non-negative integers.
  assert.equal(isPlanBoard({
    ...state.board,
    items: [{ ...state.board.items[0], createdAt: 'yesterday' }],
    counts: { open: 0, done: 1, cancelled: 0, total: 1 },
  }), false);
});
