/**
 * Pure plan-ledger domain: data shapes, validation, and the fold used by the
 * session projection. No runtime dependencies, so it is also directly testable.
 */

export const PLAN_TOOL_NAME = 'plan_board';
export const META_KIND = 'dsh-plan-ledger/board.v2';
const LEGACY_META_KINDS = new Set(['dsh-plan-ledger/board.v1']);
export const ACTIONS = ['read', 'add', 'complete', 'cancel', 'revise', 'reopen'];
export const STATUSES = ['open', 'done', 'cancelled'];

export const LIMITS = Object.freeze({
  title: 160,
  doneWhen: 300,
  progress: 500,
  nextStep: 300,
  check: 500,
  reason: 300,
  addItems: 20,
  contextChars: 6000,
});

const ITEM_KEYS = new Set([
  'id', 'title', 'doneWhen', 'progress', 'nextStep', 'status',
  'createdTurn', 'changedTurn', 'closedTurn', 'check', 'cancelReason', 'createdAt',
]);

export function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isNonNegativeInt(value) {
  return Number.isInteger(value) && value >= 0;
}

function normalizeLine(value) {
  return String(value).replace(/\s+/g, ' ').trim();
}

function checkedText(value, field, { required = true, max }) {
  if (value === undefined) {
    if (required) throw new Error(`${field} is required`);
    return undefined;
  }
  if (typeof value !== 'string') throw new Error(`${field} must be a string`);
  const text = normalizeLine(value);
  if (text.length === 0) {
    if (required) throw new Error(`${field} must not be empty`);
    return undefined;
  }
  if (max !== undefined && text.length > max) {
    throw new Error(`${field} must be at most ${max} characters`);
  }
  return text;
}

function checkedId(value) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error('id is required for this action');
  }
  return value.trim();
}

function assertOnlyKeys(value, allowed, label) {
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) throw new Error(`unexpected field ${JSON.stringify(key)} for ${label}`);
  }
}

export function countsOf(items) {
  const counts = { open: 0, done: 0, cancelled: 0, total: items.length };
  for (const item of items) {
    if (item.status === 'open') counts.open += 1;
    else if (item.status === 'done') counts.done += 1;
    else if (item.status === 'cancelled') counts.cancelled += 1;
  }
  return counts;
}

function hasUniqueItemIds(items) {
  return new Set(items.map(item => item.id)).size === items.length;
}

export function makeBoard(revision, currentTurn, items) {
  return { revision, currentTurn, counts: countsOf(items), items };
}

export function initialPlanState() {
  return {
    v: 2,
    nextId: 1,
    board: makeBoard(0, 0, []),
  };
}

export function isPlanItem(item) {
  if (!isPlainObject(item)) return false;
  for (const key of Object.keys(item)) if (!ITEM_KEYS.has(key)) return false;
  if (typeof item.id !== 'string' || !/^P-[1-9]\d*$/.test(item.id)) return false;
  if (typeof item.title !== 'string' || item.title.length === 0 || item.title.length > LIMITS.title) return false;
  if (!STATUSES.includes(item.status)) return false;
  if (!isNonNegativeInt(item.createdTurn) || !isNonNegativeInt(item.changedTurn)) return false;
  if (item.createdAt !== undefined && !isNonNegativeInt(item.createdAt)) return false;
  if (item.doneWhen !== undefined && (typeof item.doneWhen !== 'string' || item.doneWhen.length === 0 || item.doneWhen.length > LIMITS.doneWhen)) return false;
  if (item.progress !== undefined && (typeof item.progress !== 'string' || item.progress.length === 0 || item.progress.length > LIMITS.progress)) return false;
  if (item.nextStep !== undefined && (typeof item.nextStep !== 'string' || item.nextStep.length === 0 || item.nextStep.length > LIMITS.nextStep)) return false;
  if (item.closedTurn !== undefined && !isNonNegativeInt(item.closedTurn)) return false;
  if (item.check !== undefined && (typeof item.check !== 'string' || item.check.length === 0 || item.check.length > LIMITS.check)) return false;
  if (item.cancelReason !== undefined && (typeof item.cancelReason !== 'string' || item.cancelReason.length === 0 || item.cancelReason.length > LIMITS.reason)) return false;
  if (item.status === 'open') {
    if (item.closedTurn !== undefined || item.check !== undefined || item.cancelReason !== undefined) return false;
  } else {
    if (item.closedTurn === undefined) return false;
    if (item.progress !== undefined || item.nextStep !== undefined) return false;
  }
  if (item.status === 'done' && item.check === undefined) return false;
  if (item.status === 'cancelled' && item.cancelReason === undefined) return false;
  return true;
}

export function isPlanBoard(board) {
  if (!isPlainObject(board)) return false;
  const keys = Object.keys(board);
  if (keys.length !== 4 || !['revision', 'currentTurn', 'counts', 'items'].every(key => keys.includes(key))) return false;
  if (!isNonNegativeInt(board.revision) || !isNonNegativeInt(board.currentTurn)) return false;
  if (!Array.isArray(board.items) || !board.items.every(isPlanItem)) return false;
  if (!hasUniqueItemIds(board.items)) return false;
  if (!isPlainObject(board.counts)) return false;
  const expected = countsOf(board.items);
  return ['open', 'done', 'cancelled', 'total'].every(key => board.counts[key] === expected[key]);
}

export function isPlanState(state) {
  if (!isPlainObject(state)) return false;
  const keys = Object.keys(state);
  if (keys.length !== 3 || !['v', 'nextId', 'board'].every(key => keys.includes(key))) return false;
  if (state.v !== 2 || !Number.isInteger(state.nextId) || state.nextId < 1) return false;
  if (!isPlanBoard(state.board)) return false;
  for (const item of state.board.items) {
    if (Number(item.id.slice(2)) >= state.nextId) return false;
  }
  return true;
}

export const planStateSchema = {
  parse(value) {
    if (!isPlanState(value)) throw new Error('invalid plan ledger state');
    return value;
  },
};

export const planBoardSchema = {
  parse(value) {
    if (!isPlanBoard(value)) throw new Error('invalid plan ledger view');
    return value;
  },
};

function nextRevision(board) {
  return board.revision + 1;
}

function findItem(board, id) {
  const index = board.items.findIndex(item => item.id === id);
  if (index < 0) throw new Error(`no plan item with id ${JSON.stringify(id)}`);
  return { index, item: board.items[index] };
}

function titleKey(title) {
  return title.toLowerCase();
}

function openTitleSet(board, exceptId) {
  const titles = new Set();
  for (const item of board.items) {
    if (item.status === 'open' && item.id !== exceptId) titles.add(titleKey(item.title));
  }
  return titles;
}

function assertTitleAvailable(titles, title) {
  if (titles.has(titleKey(title))) {
    throw new Error(`an open plan item already has the title ${JSON.stringify(title)}`);
  }
}

function cleanItem(item) {
  const next = {
    id: item.id,
    title: item.title,
    status: item.status,
    createdTurn: item.createdTurn,
    changedTurn: item.changedTurn,
  };
  if (item.createdAt !== undefined) next.createdAt = item.createdAt;
  if (item.doneWhen !== undefined) next.doneWhen = item.doneWhen;
  if (item.progress !== undefined) next.progress = item.progress;
  if (item.nextStep !== undefined) next.nextStep = item.nextStep;
  if (item.closedTurn !== undefined) next.closedTurn = item.closedTurn;
  if (item.check !== undefined) next.check = item.check;
  if (item.cancelReason !== undefined) next.cancelReason = item.cancelReason;
  return next;
}

/**
 * Apply one model tool call to a board. Pure and total with respect to its
 * inputs: throws a descriptive Error for invalid requests and never mutates.
 */
export function reducePlan(board, nextId, rawArgs, currentTurn) {
  if (!isPlainObject(rawArgs)) throw new Error('arguments must be an object');
  const { action } = rawArgs;
  if (!ACTIONS.includes(action)) {
    throw new Error(`action must be one of ${ACTIONS.join(', ')}`);
  }

  if (action === 'read') {
    assertOnlyKeys(rawArgs, ['action'], 'read');
    return { board, nextId };
  }

  if (action === 'add') {
    assertOnlyKeys(rawArgs, ['action', 'items'], 'add');
    if (!Array.isArray(rawArgs.items) || rawArgs.items.length === 0) {
      throw new Error('items must be a non-empty array for add');
    }
    if (rawArgs.items.length > LIMITS.addItems) {
      throw new Error(`add accepts at most ${LIMITS.addItems} items per call`);
    }
    const working = board.items.slice();
    const openTitles = openTitleSet(board, undefined);
    let idNumber = nextId;
    for (const [index, raw] of rawArgs.items.entries()) {
      if (!isPlainObject(raw)) throw new Error(`items[${index}] must be an object`);
      assertOnlyKeys(raw, ['title', 'doneWhen', 'progress', 'nextStep'], `items[${index}]`);
      const title = checkedText(raw.title, `items[${index}].title`, { max: LIMITS.title });
      const doneWhen = checkedText(raw.doneWhen, `items[${index}].doneWhen`, { required: false, max: LIMITS.doneWhen });
      const progress = checkedText(raw.progress, `items[${index}].progress`, { required: false, max: LIMITS.progress });
      const nextStep = checkedText(raw.nextStep, `items[${index}].nextStep`, { required: false, max: LIMITS.nextStep });
      assertTitleAvailable(openTitles, title);
      const item = {
        id: `P-${idNumber}`,
        title,
        status: 'open',
        createdTurn: currentTurn,
        changedTurn: currentTurn,
      };
      if (doneWhen !== undefined) item.doneWhen = doneWhen;
      if (progress !== undefined) item.progress = progress;
      if (nextStep !== undefined) item.nextStep = nextStep;
      working.push(item);
      openTitles.add(titleKey(title));
      idNumber += 1;
    }
    return {
      board: makeBoard(nextRevision(board), currentTurn, working),
      nextId: idNumber,
    };
  }

  if (action === 'complete') {
    assertOnlyKeys(rawArgs, ['action', 'id', 'check'], 'complete');
    const id = checkedId(rawArgs.id);
    const { index, item } = findItem(board, id);
    if (item.status !== 'open') throw new Error(`plan item ${id} is already ${item.status}; only open items can be completed`);
    const check = checkedText(rawArgs.check, 'check', { max: LIMITS.check });
    const next = cleanItem({
      ...item,
      status: 'done',
      changedTurn: currentTurn,
      closedTurn: currentTurn,
      check,
      progress: undefined,
      nextStep: undefined,
    });
    const items = board.items.slice();
    items[index] = next;
    return { board: makeBoard(nextRevision(board), currentTurn, items), nextId };
  }

  if (action === 'cancel') {
    assertOnlyKeys(rawArgs, ['action', 'id', 'reason'], 'cancel');
    const id = checkedId(rawArgs.id);
    const { index, item } = findItem(board, id);
    if (item.status !== 'open') throw new Error(`plan item ${id} is already ${item.status}; only open items can be cancelled`);
    const reason = checkedText(rawArgs.reason, 'reason', { max: LIMITS.reason });
    const next = cleanItem({
      ...item,
      status: 'cancelled',
      changedTurn: currentTurn,
      closedTurn: currentTurn,
      cancelReason: reason,
      progress: undefined,
      nextStep: undefined,
    });
    const items = board.items.slice();
    items[index] = next;
    return { board: makeBoard(nextRevision(board), currentTurn, items), nextId };
  }

  if (action === 'revise') {
    assertOnlyKeys(rawArgs, ['action', 'id', 'title', 'doneWhen', 'progress', 'nextStep'], 'revise');
    const id = checkedId(rawArgs.id);
    const { index, item } = findItem(board, id);
    if (item.status !== 'open') throw new Error(`plan item ${id} is ${item.status}; reopen it before revising`);
    const hasTitle = Object.prototype.hasOwnProperty.call(rawArgs, 'title');
    const hasDoneWhen = Object.prototype.hasOwnProperty.call(rawArgs, 'doneWhen');
    const hasProgress = Object.prototype.hasOwnProperty.call(rawArgs, 'progress');
    const hasNextStep = Object.prototype.hasOwnProperty.call(rawArgs, 'nextStep');
    if (!hasTitle && !hasDoneWhen && !hasProgress && !hasNextStep) {
      throw new Error('revise needs at least one of title, doneWhen, progress, nextStep');
    }
    let title = item.title;
    let doneWhen = item.doneWhen;
    let progress = item.progress;
    let nextStep = item.nextStep;
    if (hasTitle) {
      title = checkedText(rawArgs.title, 'title', { max: LIMITS.title });
      assertTitleAvailable(openTitleSet(board, id), title);
    }
    if (hasDoneWhen) {
      doneWhen = checkedText(rawArgs.doneWhen, 'doneWhen', { required: false, max: LIMITS.doneWhen });
    }
    if (hasProgress) {
      progress = checkedText(rawArgs.progress, 'progress', { required: false, max: LIMITS.progress });
    }
    if (hasNextStep) {
      nextStep = checkedText(rawArgs.nextStep, 'nextStep', { required: false, max: LIMITS.nextStep });
    }
    if (title === item.title && doneWhen === item.doneWhen && progress === item.progress && nextStep === item.nextStep) {
      return { board, nextId };
    }
    const changed = cleanItem({
      ...item,
      title,
      doneWhen: undefined,
      progress: undefined,
      nextStep: undefined,
      changedTurn: currentTurn,
    });
    if (doneWhen !== undefined) changed.doneWhen = doneWhen;
    if (progress !== undefined) changed.progress = progress;
    if (nextStep !== undefined) changed.nextStep = nextStep;
    const items = board.items.slice();
    items[index] = changed;
    return { board: makeBoard(nextRevision(board), currentTurn, items), nextId };
  }

  // reopen
  assertOnlyKeys(rawArgs, ['action', 'id'], 'reopen');
  const id = checkedId(rawArgs.id);
  const { index, item } = findItem(board, id);
  if (item.status === 'open') throw new Error(`plan item ${id} is already open`);
  const reopened = {
    id: item.id,
    title: item.title,
    status: 'open',
    createdTurn: item.createdTurn,
    changedTurn: currentTurn,
  };
  if (item.doneWhen !== undefined) reopened.doneWhen = item.doneWhen;
  const items = board.items.slice();
  items[index] = reopened;
  return { board: makeBoard(nextRevision(board), currentTurn, items), nextId };
}

function boardFromMeta(meta, currentTurn) {
  if (!isPlainObject(meta) || (meta.kind !== META_KIND && !LEGACY_META_KINDS.has(meta.kind))) return null;
  if (!Number.isInteger(meta.revision) || meta.revision < 1) return null;
  if (!Array.isArray(meta.items) || !meta.items.every(isPlanItem)) return null;
  if (!hasUniqueItemIds(meta.items)) return null;
  return makeBoard(meta.revision, currentTurn, meta.items);
}

function acceptBoardMeta(state, meta, turn, eventTime) {
  const nextTurn = Number.isInteger(turn) && turn >= 0 ? Math.max(state.board.currentTurn, turn) : state.board.currentTurn;
  const nextBoard = boardFromMeta(meta, nextTurn);
  if (nextBoard === null || nextBoard.revision <= state.board.revision) return state;
  // Existing items keep their first-seen time across historical revisions;
  // newly seen items use the committed result's timestamp for date grouping.
  const previous = new Map(state.board.items.map(item => [item.id, item]));
  const fallbackTime = Number.isFinite(eventTime) && eventTime >= 0 ? eventTime : undefined;
  const items = nextBoard.items.map(item => {
    if (item.createdAt !== undefined) return item;
    const createdAt = previous.get(item.id)?.createdAt ?? fallbackTime;
    return createdAt === undefined ? item : { ...item, createdAt };
  });
  const hydratedBoard = makeBoard(nextBoard.revision, nextBoard.currentTurn, items);
  let maxId = 0;
  for (const item of hydratedBoard.items) maxId = Math.max(maxId, Number(item.id.slice(2)));
  return {
    ...state,
    nextId: Math.max(state.nextId, maxId + 1),
    board: hydratedBoard,
  };
}

/**
 * Session projection transition. Unrelated events return the previous object
 * reference. Compaction only changes the model-visible surface, so the board
 * stays untouched and is restored from the append-only log.
 */
export function foldPlanState(state, event) {
  if (event.type === 'turn/start') {
    const turn = event.data?.turn;
    if (!Number.isInteger(turn) || turn < 0 || turn === state.board.currentTurn) return state;
    return {
      ...state,
      board: makeBoard(state.board.revision, turn, state.board.items),
    };
  }

  if (event.type === 'tool/result') {
    const data = event.data;
    if (data?.message?.isError === true || data?.error !== undefined) return state;
    return acceptBoardMeta(state, data?.meta, data?.turn, event.time);
  }

  if (event.type === 'tool/ptc-dispatch') {
    const data = event.data;
    if (data?.isError === true) return state;
    return acceptBoardMeta(state, data?.meta, state.board.currentTurn, event.time);
  }

  return state;
}

export function resultMeta(board) {
  return { kind: META_KIND, revision: board.revision, items: board.items };
}

export function statusLabel(status) {
  if (status === 'done') return '已完成';
  if (status === 'cancelled') return '已取消';
  return '未完成';
}

/** One readable line for an open item's actionable memory fields. */
export function openItemDetailText(item) {
  const parts = [];
  if (item.doneWhen) parts.push(`完成条件：${item.doneWhen}`);
  if (item.progress) parts.push(`进展：${item.progress}`);
  if (item.nextStep) parts.push(`下一步：${item.nextStep}`);
  return parts
    .map((part, index) => index < parts.length - 1 ? part.replace(/[。；;]+$/u, '') : part)
    .join('；');
}

export function describeBoard(board, args) {
  const targetId = typeof args?.id === 'string' ? args.id.trim() : args?.id;
  const summary = {
    read: '读取计划账本',
    add: `已添加 ${Array.isArray(args?.items) ? args.items.length : 0} 项`,
    complete: `已标记 ${targetId ?? '条目'} 完成`,
    cancel: `已取消 ${targetId ?? '条目'}`,
    revise: `已修订 ${targetId ?? '条目'}`,
    reopen: `已重新打开 ${targetId ?? '条目'}`,
  }[args?.action] ?? '计划账本已更新';
  const lines = [
    `${summary}。当前 ${board.counts.open} 项未完成，${board.counts.done} 项完成，${board.counts.cancelled} 项取消。`,
  ];
  let shown = [];
  if (args?.action === 'read') {
    shown = board.items;
  } else if (args?.action === 'add') {
    const count = Array.isArray(args.items) ? args.items.length : 0;
    shown = count > 0 ? board.items.slice(-count) : [];
  } else if (args?.action === 'complete' || args?.action === 'cancel'
    || args?.action === 'revise' || args?.action === 'reopen') {
    shown = board.items.filter(item => item.id === targetId);
  }
  for (const item of shown) {
    let line = `- [${statusLabel(item.status)}] ${item.id} ${item.title}`;
    if (item.status === 'open') {
      const details = openItemDetailText(item);
      if (details.length > 0) line += `（${details}）`;
    }
    if (item.status === 'done') line += `；结项依据：${item.check}`;
    if (item.status === 'cancelled') line += `；取消原因：${item.cancelReason}`;
    lines.push(line);
  }
  return lines.join('\n');
}

export function fadeTier(item, currentTurn) {
  // Keep in sync with fadeTier in client.js; the client cannot import this module.
  if (item.status === 'open') return 'open';
  const delta = currentTurn - (item.closedTurn ?? currentTurn);
  if (delta <= 0) return 'current';
  if (delta === 1) return 'mid';
  return 'old';
}

const ITEM_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    id: { type: 'string' },
    title: { type: 'string' },
    doneWhen: { type: 'string' },
    progress: { type: 'string' },
    nextStep: { type: 'string' },
    status: { type: 'string', enum: STATUSES },
    createdTurn: { type: 'integer' },
    createdAt: { type: 'integer' },
    changedTurn: { type: 'integer' },
    closedTurn: { type: 'integer' },
    check: { type: 'string' },
    cancelReason: { type: 'string' },
  },
  required: ['id', 'title', 'status', 'createdTurn', 'changedTurn'],
};

export const planBoardJsonSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    revision: { type: 'integer' },
    currentTurn: { type: 'integer' },
    counts: {
      type: 'object',
      additionalProperties: false,
      properties: {
        open: { type: 'integer' },
        done: { type: 'integer' },
        cancelled: { type: 'integer' },
        total: { type: 'integer' },
      },
      required: ['open', 'done', 'cancelled', 'total'],
    },
    items: { type: 'array', items: ITEM_SCHEMA },
  },
  required: ['revision', 'currentTurn', 'counts', 'items'],
};

export const planBoardParameters = {
  type: 'object',
  additionalProperties: false,
  properties: {
    action: {
      type: 'string',
      enum: ACTIONS,
      description: 'read 读取；add 追加（用 items）；complete 完成（用 id、check）；cancel 取消（用 id、reason）；revise 修订未结项（用 id，以及 title、doneWhen、progress、nextStep，至少一项；可选字段传空字符串可清除）；reopen 纠正误标（用 id）。',
    },
    items: {
      type: 'array',
      description: '仅 add 使用：要追加的条目，1–20 项；可带完成条件、当前进展和下一步。',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          title: { type: 'string', description: '简短、具体、用户能看懂的待办标题。' },
          doneWhen: { type: 'string', description: '可选：可判断是否达标的完成条件。' },
          progress: { type: 'string', description: '可选：当前已做到哪里、已验证的事实或阻塞点。' },
          nextStep: { type: 'string', description: '可选：下一次继续时的具体动作。' },
        },
        required: ['title'],
      },
    },
    id: { type: 'string', description: '目标条目的固定编号，例如 P-1；complete、cancel、revise、reopen 必填。' },
    check: { type: 'string', description: '仅 complete 使用，必填：实际核验了什么、为何达到完成标准的一句自检依据。' },
    reason: { type: 'string', description: '仅 cancel 使用，必填：为什么不再需要或不再推进。' },
    title: { type: 'string', description: '仅 revise 使用：新的待办标题。' },
    doneWhen: { type: 'string', description: '仅 revise 使用：新的完成条件；传空字符串可清除。' },
    progress: { type: 'string', description: '仅 revise 使用：当前做到哪里、已验证的事实或阻塞点；传空字符串可清除。' },
    nextStep: { type: 'string', description: '仅 revise 使用：下一步的具体动作；传空字符串可清除。' },
  },
  required: ['action'],
};
