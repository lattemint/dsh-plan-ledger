import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const SOURCE = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8');

function memoryStorage(seed) {
  const values = new Map(seed ?? []);
  return {
    get length() { return values.size; },
    key(index) { return [...values.keys()][index] ?? null; },
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); },
    removeItem(key) { values.delete(key); },
  };
}

function createClient(storage) {
  let module;
  const locale = { name: 'zh' };
  let dictionaries;
  const registrations = [];
  const unmounted = [];
  const effectLabels = [];

  const fakeReact = {
    createElement(type, props, ...children) {
      const nextProps = { ...(props || {}) };
      if (children.length === 1) nextProps.children = children[0];
      else if (children.length > 1) nextProps.children = children;
      if (typeof type === 'function') return type(nextProps);
      return { type, props: nextProps };
    },
    useReducer(_reducer, initial) { return [initial, () => {}]; },
    useEffect(effect) {
      const cleanup = effect();
      if (typeof cleanup === 'function') unmounted.push(cleanup);
    },
  };

  const ctx = {
    locale: {
      register(_ns, dicts) { dictionaries = dicts; return () => {}; },
      bind(_ns) { return key => dictionaries[locale.name][key] ?? key; },
      subscribe() { return () => {}; },
    },
    effect(fn, label) { effectLabels.push(label); fn(); },
    slots: {
      inject(name, factory) {
        const result = factory();
        registrations.push({ slot: name, registration: result });
        return () => {};
      },
      register(definition, component) {
        return { definition, component };
      },
    },
  };

  const context = vm.createContext({
    window: {
      localStorage: storage,
      __ModuleLoader__: { load(definition) { module = definition; } },
    },
    console,
  });
  vm.runInContext(SOURCE, context, { filename: 'client.js' });
  assert.equal(module.id, 'dsh-plan-ledger');
  const plugin = module.factory(name => {
    if (name === 'react') return fakeReact;
    throw new Error(`unexpected require ${name}`);
  });
  assert.deepEqual([...plugin.inject].sort(), ['locale', 'slots']);
  plugin.apply(ctx);

  let entry;
  assert.equal(registrations.length, 1);
  entry = registrations[0];
  assert.equal(entry.slot, 'conversation.session.panel.section');
  assert.equal(entry.registration.definition.id, 'plan-ledger');

  return {
    locale,
    effectLabels,
    definition: entry.registration.definition,
    PlanSection: entry.registration.component,
    cleanup() { for (const fn of unmounted.splice(0)) fn(); },
  };
}

function nodes(node, visit) {
  if (Array.isArray(node)) {
    for (const child of node) nodes(child, visit);
    return;
  }
  if (node === null || node === undefined || typeof node === 'boolean') return;
  if (typeof node === 'string' || typeof node === 'number') {
    visit(node);
    return;
  }
  if (typeof node === 'object') {
    visit(node);
    if (node.props && node.props.children !== undefined) nodes(node.props.children, visit);
  }
}

function textOf(node) {
  let text = '';
  nodes(node, current => {
    if (typeof current === 'string' || typeof current === 'number') text += String(current);
  });
  return text;
}

function sampleBoard({ currentTurn = 6, mid = false, old = false } = {}) {
  return {
    revision: 2,
    currentTurn,
    counts: { open: 1, done: 1, cancelled: 0, total: 2 },
    items: [
      {
        id: 'P-1', title: 'todo1', status: 'done', createdTurn: 6, changedTurn: 6,
        closedTurn: old ? 4 : mid ? 5 : 6, doneWhen: '验证第一条测试计划', check: '已核验：计划出现在会话面板',
      },
      { id: 'P-2', title: 'todo2', status: 'open', createdTurn: 6, changedTurn: 6, doneWhen: '下轮完成' },
    ],
  };
}

test('client contributes one static section to the native Session panel', () => {
  const client = createClient(memoryStorage());
  assert.equal(client.definition.id, 'plan-ledger');
  assert.equal(client.definition.order, 150);
  assert.equal(client.definition.label(), '计划账本');
  assert.equal(typeof client.PlanSection, 'function');
  assert.ok(client.effectLabels.includes('plan-ledger: locale'));
  client.cleanup();
});

test('the section is compact, read-only and renders summary, statuses and fade states', () => {
  const client = createClient(memoryStorage());
  const tree = client.PlanSection({ useProjection: () => sampleBoard({}), sessionId: 'session-a' });
  const text = textOf(tree);
  assert.match(text, /1 项未完成/);
  assert.match(text, /本轮新增 2 · 本轮结项 1/);
  assert.match(text, /todo1/);
  assert.match(text, /todo2/);
  assert.match(text, /已完成/);
  assert.match(text, /未完成/);
  assert.match(text, /完成条件.*下轮完成/);
  assert.match(text, /结项依据.*计划出现在会话面板/);
  // Session panel chrome supplies the title and fold control; no nested title here.
  assert.doesNotMatch(text, /计划账本/);
  assert.doesNotMatch(text, /仅本对话可见/);

  const tags = [];
  const classes = [];
  const styleText = [];
  let listTabIndex;
  nodes(tree, node => {
    if (typeof node.type === 'string') {
      tags.push(node.type);
      if (node.type === 'li') {
        classes.push(node.props.className);
        assert.equal(node.props['aria-label'], undefined);
      }
      if (node.type === 'ol') listTabIndex = node.props.tabIndex;
      if (node.type === 'style') styleText.push(node.props.children);
      assert.equal(node.props.onClick, undefined);
      assert.equal(node.props.contentEditable, undefined);
    }
  });
  for (const interactive of ['button', 'input', 'textarea', 'select', 'a', 'form']) {
    assert.equal(tags.includes(interactive), false);
  }
  assert.equal(listTabIndex, 0);
  assert.ok(classes[0].includes('dshpl-item--done'));
  assert.ok(classes[0].includes('dshpl-item--current'));
  assert.ok(classes[1].includes('dshpl-item--open'));
  assert.match(styleText.join(''), /text-decoration-line: line-through/);
  assert.doesNotMatch(styleText.join(''), /scrollbar-width/);
  assert.match(styleText.join(''), /label-primary\) 80%, var\(--dsw-alias-bg-layer-1\)/);
  assert.match(styleText.join(''), /label-primary\) 60%, var\(--dsw-alias-bg-layer-1\)/);
  assert.doesNotMatch(styleText.join(''), /height: 100%/);

  const midTree = client.PlanSection({ useProjection: () => sampleBoard({ mid: true }), sessionId: 'session-a' });
  const midClasses = [];
  nodes(midTree, node => { if (node.type === 'li') midClasses.push(node.props.className); });
  assert.ok(midClasses[0].includes('dshpl-item--mid'));
  assert.match(textOf(midTree), /todo1/);

  const oldTree = client.PlanSection({ useProjection: () => sampleBoard({ old: true }), sessionId: 'session-a' });
  const oldClasses = [];
  nodes(oldTree, node => { if (node.type === 'li') oldClasses.push(node.props.className); });
  assert.ok(oldClasses[0].includes('dshpl-item--old'));
  assert.match(textOf(oldTree), /todo1/);
  client.cleanup();
});

test('the section returns null while empty or before its projection arrives', () => {
  const client = createClient(memoryStorage());
  const empty = { revision: 0, currentTurn: 0, counts: { open: 0, done: 0, cancelled: 0, total: 0 }, items: [] };
  assert.equal(client.PlanSection({ useProjection: () => empty, sessionId: 'session-a' }), null);
  assert.equal(client.PlanSection({ useProjection: () => undefined, sessionId: 'session-a' }), null);
  client.cleanup();
});

test('all-closed history stays present and says there are no open items', () => {
  const client = createClient(memoryStorage());
  const board = {
    revision: 2,
    currentTurn: 7,
    counts: { open: 0, done: 1, cancelled: 1, total: 2 },
    items: [
      { id: 'P-1', title: 'todo1', status: 'done', createdTurn: 6, changedTurn: 6, closedTurn: 6, check: '已核验' },
      { id: 'P-2', title: 'todo2', status: 'cancelled', createdTurn: 6, changedTurn: 7, closedTurn: 7, cancelReason: '不再需要' },
    ],
  };
  const tree = client.PlanSection({ useProjection: () => board, sessionId: 'session-a' });
  const text = textOf(tree);
  assert.match(text, /暂无未完成项/);
  assert.match(text, /本轮新增 0 · 本轮结项 1/);
  assert.match(text, /todo1/);
  assert.match(text, /todo2/);
  assert.match(text, /已取消/);
  assert.match(text, /取消原因.*不再需要/);
  client.cleanup();
});

test('legacy sidebar artifacts are removed only when they contain nothing else', () => {
  const legacyOnly = {
    bySession: {
      a: { layout: { tabs: { t1: { id: 't1', kind: 'plan-ledger', contentId: 'sidebar://plan-ledger' } } } },
    },
  };
  const mixed = {
    bySession: {
      b: { layout: { tabs: {
        t1: { id: 't1', kind: 'plan-ledger', contentId: 'sidebar://plan-ledger' },
        t2: { id: 't2', kind: 'files', contentId: 'dsh-resource://file/x' },
      } } },
    },
  };
  const unrelated = {
    bySession: { c: { layout: { tabs: { t3: { id: 't3', kind: 'files', contentId: 'dsh-resource://file/y' } } } } },
  };
  const storage = memoryStorage([
    ['dsh.plan-ledger.auto-open.v1.session-a', '1'],
    ['dsh.sidebar-right.v1.session-a', JSON.stringify(legacyOnly)],
    ['dsh.sidebar-right.v1.session-b', JSON.stringify(mixed)],
    ['dsh.sidebar-right.v1.session-c', JSON.stringify(unrelated)],
    ['unrelated', 'stay'],
  ]);
  const client = createClient(storage);
  assert.equal(storage.getItem('dsh.plan-ledger.auto-open.v1.session-a'), null);
  assert.equal(storage.getItem('dsh.sidebar-right.v1.session-a'), null);
  assert.equal(storage.getItem('dsh.sidebar-right.v1.session-b'), JSON.stringify(mixed));
  assert.equal(storage.getItem('dsh.sidebar-right.v1.session-c'), JSON.stringify(unrelated));
  assert.equal(storage.getItem('unrelated'), 'stay');
  client.cleanup();
});

test('English copy updates through the locale subscription path', () => {
  const client = createClient(memoryStorage());
  client.locale.name = 'en';
  assert.equal(client.definition.label(), 'Plan ledger');
  const tree = client.PlanSection({ useProjection: () => sampleBoard(), sessionId: 'session-a' });
  const text = textOf(tree);
  assert.match(text, /1 open/);
  assert.match(text, /2 added · 1 closed this turn/);
  assert.match(text, /Done/);
  assert.match(text, /New this turn/);
  assert.match(text, /Done when/);
  client.cleanup();
});
