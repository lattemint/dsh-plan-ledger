import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const SOURCE = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8');
const MEMO_TYPE = 'dsh-plan-ledger.test.memo';

function sameProps(left, right) {
  const leftKeys = Object.keys(left);
  const rightKeys = Object.keys(right);
  return leftKeys.length === rightKeys.length
    && leftKeys.every(key => Object.is(left[key], right[key]));
}

function depsChanged(previous, deps) {
  return !deps || !previous || deps.length !== previous.length
    || deps.some((dep, index) => !Object.is(dep, previous[index]));
}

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

function createClient(storage, options = {}) {
  let module;
  const locale = {
    name: 'zh',
    getLocale() { return { active: locale.name }; },
  };
  let dictionaries;
  const registrations = [];
  const effectLabels = [];
  const localeListeners = new Set();
  let runtime = null;

  const fakeReact = {
    createElement(type, props, ...children) {
      const nextProps = { ...(props || {}) };
      if (children.length === 1) nextProps.children = children[0];
      else if (children.length > 1) nextProps.children = children;
      return { type, props: nextProps };
    },
    useState(initial) {
      return runtime.useState(initial);
    },
    useReducer(reducer, initial) {
      return runtime.useReducer(reducer, initial);
    },
    useEffect(effect, deps) {
      runtime.useEffect(effect, deps);
    },
    useMemo(factory, deps) {
      return runtime.useMemo(factory, deps);
    },
    useCallback(callback, deps) {
      return runtime.useCallback(callback, deps);
    },
    useRef(initial) {
      return runtime.useRef(initial);
    },
    memo(component, compare) {
      return { $$typeof: MEMO_TYPE, type: component, compare };
    },
  };

  const ctx = {
    locale: {
      register(_ns, dicts) { dictionaries = dicts; return () => {}; },
      bind(_ns) { return key => dictionaries[locale.name][key] ?? key; },
      subscribe(listener) {
        localeListeners.add(listener);
        return () => localeListeners.delete(listener);
      },
      getLocale() { return { active: locale.name }; },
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
    ...(options.Intl ? { Intl: options.Intl } : {}),
  });
  vm.runInContext(SOURCE, context, { filename: 'client.js' });
  assert.equal(module.id, 'dsh-plan-ledger');
  const plugin = module.factory(name => {
    if (name === 'react') return fakeReact;
    throw new Error(`unexpected require ${name}`);
  });
  assert.deepEqual([...plugin.inject].sort(), ['locale', 'slots']);
  plugin.apply(ctx);

  assert.equal(registrations.length, 1);
  const entry = registrations[0];
  assert.equal(entry.slot, 'conversation.session.panel.section');
  assert.equal(entry.registration.definition.id, 'plan-ledger');
  const Component = entry.registration.component;

  function createHarness(initialProps) {
    let props = initialProps;
    const instances = new Map();
    const renderCounts = {};
    let dirty = false;
    let pendingEffects = [];
    let current = null;

    function schedule() {
      dirty = true;
    }

    function renderNode(node, path) {
      if (Array.isArray(node)) return node.map((child, index) => renderNode(child, `${path}[${index}]`));
      if (node === null || node === undefined || typeof node === 'boolean') return null;
      if (typeof node === 'string' || typeof node === 'number') return node;
      const memo = node.type && typeof node.type === 'object' && node.type.$$typeof === MEMO_TYPE
        ? node.type
        : null;
      const ComponentType = memo ? memo.type : node.type;
      if (typeof ComponentType === 'function') {
        const key = node.props && node.props.key !== undefined ? `:${String(node.props.key)}` : '';
        const name = ComponentType.name || 'Component';
        const componentPath = `${path}/${name}${key}`;
        let instance = instances.get(componentPath);
        if (!instance) {
          instance = { hooks: [] };
          instances.set(componentPath, instance);
        }
        const nextProps = node.props || {};
        if (memo && instance.rendered) {
          const same = memo.compare
            ? memo.compare(instance.previousProps, nextProps)
            : sameProps(instance.previousProps, nextProps);
          if (same) return instance.renderedOutput;
        }
        const previous = current;
        current = { instance, index: 0, path: componentPath };
        const output = ComponentType(nextProps);
        current = previous;
        renderCounts[name] = (renderCounts[name] || 0) + 1;
        const rendered = renderNode(output, componentPath);
        if (memo) {
          instance.rendered = true;
          instance.previousProps = nextProps;
          instance.renderedOutput = rendered;
        }
        return rendered;
      }
      const nextProps = { ...(node.props || {}) };
      const children = nextProps.children;
      delete nextProps.children;
      nextProps.children = children === undefined ? undefined : renderNode(children, `${path}/<${node.type}>`);
      return { type: node.type, props: nextProps };
    }

    runtime = {
      useState(initial) {
        const { instance, index } = current;
        const hookIndex = index;
        current.index += 1;
        if (!(hookIndex in instance.hooks)) {
          instance.hooks[hookIndex] = { value: typeof initial === 'function' ? initial() : initial };
        }
        const hook = instance.hooks[hookIndex];
        const setter = next => {
          const value = typeof next === 'function' ? next(hook.value) : next;
          if (!Object.is(value, hook.value)) {
            hook.value = value;
            schedule();
          }
        };
        return [hook.value, setter];
      },
      useReducer(reducer, initial) {
        const { instance, index } = current;
        const hookIndex = index;
        current.index += 1;
        if (!(hookIndex in instance.hooks)) instance.hooks[hookIndex] = { value: initial };
        const hook = instance.hooks[hookIndex];
        const dispatch = action => {
          const next = reducer(hook.value, action);
          if (!Object.is(next, hook.value)) {
            hook.value = next;
            schedule();
          }
        };
        return [hook.value, dispatch];
      },
      useMemo(factory, deps) {
        const { instance, index } = current;
        const hookIndex = index;
        current.index += 1;
        const previous = instance.hooks[hookIndex];
        if (!previous || depsChanged(previous.deps, deps)) {
          instance.hooks[hookIndex] = { value: factory(), deps };
        }
        return instance.hooks[hookIndex].value;
      },
      useCallback(callback, deps) {
        const { instance, index } = current;
        const hookIndex = index;
        current.index += 1;
        const previous = instance.hooks[hookIndex];
        if (!previous || depsChanged(previous.deps, deps)) {
          instance.hooks[hookIndex] = { value: callback, deps };
        }
        return instance.hooks[hookIndex].value;
      },
      useRef(initial) {
        const { instance, index } = current;
        const hookIndex = index;
        current.index += 1;
        if (!(hookIndex in instance.hooks)) instance.hooks[hookIndex] = { current: initial };
        return instance.hooks[hookIndex];
      },
      useEffect(effect, deps) {
        const { instance, index } = current;
        const hookIndex = index;
        current.index += 1;
        const previous = instance.hooks[hookIndex];
        const changed = !previous || depsChanged(previous.deps, deps);
        if (!changed) return;
        pendingEffects.push(() => {
          if (previous && typeof previous.cleanup === 'function') previous.cleanup();
          const cleanup = effect();
          instance.hooks[hookIndex] = { deps, cleanup };
        });
      },
    };

    function render() {
      let guard = 0;
      while (guard < 10) {
        guard += 1;
        dirty = false;
        pendingEffects = [];
        const tree = renderNode({ type: Component, props }, 'root');
        const effects = pendingEffects;
        pendingEffects = [];
        for (const effect of effects) effect();
        if (!dirty) return tree;
      }
      throw new Error('render loop did not settle');
    }

    return {
      render,
      setProps(next) { props = next; },
      click(tree, predicate) {
        let target;
        nodes(tree, node => {
          if (node && node.type === 'button' && predicate(node)) target = node;
        });
        assert.ok(target, 'button not found');
        target.props.onClick();
        return render();
      },
      renderCounts() { return { ...renderCounts }; },
      fingerprint: () => [...instances.keys()].join('|'),
    };
  }

  return {
    locale,
    setLocale(name) {
      locale.name = name;
      for (const listener of localeListeners) listener();
    },
    effectLabels,
    definition: entry.registration.definition,
    PlanSection: Component,
    createHarness,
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

function allByType(tree, type) {
  const found = [];
  nodes(tree, node => {
    if (node && typeof node === 'object' && node.type === type) found.push(node);
  });
  return found;
}

function buttons(tree) {
  const found = allByType(tree, 'button');
  assert.ok(found.length > 0);
  for (const button of found) {
    assert.equal(typeof button.props.onClick, 'function');
    assert.equal(typeof button.props['aria-expanded'], 'boolean');
    assert.match(button.props.className, /dshpl-(ledger|group|item)-toggle/);
    assert.match(button.props['aria-controls'], /^dshpl-/);
  }
  return found;
}

function localDayStart(daysAgo) {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo, 12, 0, 0, 0).getTime();
}

function sampleBoard(currentTurn = 7) {
  const today = localDayStart(0);
  const yesterday = localDayStart(1);
  return {
    revision: 4,
    currentTurn,
    counts: { open: 1, done: 2, cancelled: 0, total: 3 },
    items: [
      {
        id: 'P-1', title: '昨天完成的旧条目', status: 'done', createdTurn: 5, changedTurn: 5, closedTurn: 5,
        createdAt: yesterday, doneWhen: '旧条件', check: '昨天核验',
      },
      {
        id: 'P-2', title: '今天未完成的条目', status: 'open', createdTurn: 7, changedTurn: 7,
        createdAt: today, doneWhen: '今天做完', progress: '已写完初稿', nextStep: '补测试',
      },
      {
        id: 'P-3', title: '今天完成的条目', status: 'done', createdTurn: 7, changedTurn: 7, closedTurn: 7,
        createdAt: today, doneWhen: '今天条件', check: '今天核验',
      },
    ],
  };
}

function groupButtons(tree) {
  return buttons(tree).filter(button => button.props.className === 'dshpl-group-toggle');
}

function itemButtons(tree) {
  return buttons(tree).filter(button => button.props.className === 'dshpl-item-toggle');
}

function ledgerButton(tree) {
  return buttons(tree).find(button => button.props.className === 'dshpl-ledger-toggle');
}

test('client contributes one static section to the native Session panel', () => {
  const client = createClient(memoryStorage());
  assert.equal(client.definition.order, 150);
  assert.equal(client.definition.label(), '计划账本');
  assert.ok(client.effectLabels.includes('plan-ledger: locale'));
});

test('default fold: old date groups and old items collapse, active work stays open', () => {
  const client = createClient(memoryStorage());
  const harness = client.createHarness({
    sessionId: 'session-a',
    useProjection: () => sampleBoard(),
  });
  const tree = harness.render();
  const text = textOf(tree);

  assert.match(text, /1 项未完成/);
  assert.match(text, /本轮新增 2 · 本轮结项 1/);
  assert.equal(ledgerButton(tree).props['aria-expanded'], true);

  const groups = groupButtons(tree);
  assert.equal(groups.length, 2);
  assert.equal(groups[0].props['aria-expanded'], false);
  assert.match(textOf(groups[0]), /昨天.*共 1 项/);
  assert.equal(groups[1].props['aria-expanded'], true);
  assert.match(textOf(groups[1]), /今天.*1 未完成 · 共 2 项/);

  // Yesterday's group is folded by default, so its old item is not laid out.
  assert.doesNotMatch(text, /昨天完成的旧条目/);
  // Today's open item and today's just-closed item are both shown with details.
  const openItems = itemButtons(tree);
  assert.equal(openItems.length, 2);
  assert.deepEqual(openItems.map(button => button.props['aria-expanded']), [true, true]);
  assert.match(text, /今天未完成的条目/);
  assert.match(text, /完成条件.*今天做完/);
  assert.match(text, /当前进展.*已写完初稿/);
  assert.match(text, /下一步.*补测试/);
  assert.match(text, /今天完成的条目/);
  assert.match(text, /结项依据.*今天核验/);

  const tags = allByType(tree, 'input').length + allByType(tree, 'textarea').length
    + allByType(tree, 'select').length + allByType(tree, 'a').length + allByType(tree, 'form').length;
  assert.equal(tags, 0);
  nodes(tree, node => {
    if (node && typeof node === 'object') assert.equal(node.props.contentEditable, undefined);
  });
});

test('date groups and individual items toggle and remember across remounts', () => {
  const storage = memoryStorage();
  const first = createClient(storage);
  const harness = first.createHarness({
    sessionId: 'session-a',
    useProjection: () => sampleBoard(),
  });
  let tree = harness.render();

  // Expand yesterday's group: its old closed item is still folded by default.
  tree = harness.click(tree, button => button.props.className === 'dshpl-group-toggle' && /昨天/.test(textOf(button)));
  let groups = groupButtons(tree);
  assert.match(textOf(groups[0]), /昨天/);
  assert.equal(groups[0].props['aria-expanded'], true);
  assert.match(textOf(tree), /昨天完成的旧条目/);
  let items = itemButtons(tree);
  assert.equal(items.length, 3);
  const oldItem = items.find(button => /昨天完成的旧条目/.test(textOf(button)));
  assert.equal(oldItem.props['aria-expanded'], false);
  assert.doesNotMatch(textOf(tree), /昨天核验/, 'folded old item should hide its note');

  // Expand that old item to reveal its note.
  tree = harness.click(tree, button => button === oldItem || (button.props.className === 'dshpl-item-toggle' && /昨天完成的旧条目/.test(textOf(button))));
  assert.match(textOf(tree), /昨天核验/);
  const expandedOld = itemButtons(tree).find(button => /昨天完成的旧条目/.test(textOf(button)));
  assert.equal(expandedOld.props['aria-expanded'], true);

  // Collapse today's open item: its details disappear, its row remains.
  tree = harness.click(tree, button => button.props.className === 'dshpl-item-toggle' && /今天未完成的条目/.test(textOf(button)));
  assert.equal(itemButtons(tree).find(button => /今天未完成的条目/.test(textOf(button))).props['aria-expanded'], false);
  assert.doesNotMatch(textOf(tree), /今天做完/);
  assert.doesNotMatch(textOf(tree), /已写完初稿|补测试/);
  assert.match(textOf(tree), /今天未完成的条目/);

  // Collapse the whole ledger.
  tree = harness.click(tree, button => button.props.className === 'dshpl-ledger-toggle');
  assert.equal(ledgerButton(tree).props['aria-expanded'], false);
  assert.equal(groupButtons(tree).length, 0);
  assert.match(textOf(tree), /1 项未完成/);

  const stored = JSON.parse(storage.getItem('dsh.plan-ledger.folds.v1.session-a'));
  assert.equal(stored.ledger, true);
  assert.equal(Object.values(stored.groups).filter(value => value === false).length, 1);
  assert.equal(Object.values(stored.groups).filter(value => value === true).length, 0);
  assert.equal(stored.items['P-1'], false);
  assert.equal(stored.items['P-2'], true);

  // A fresh client mount on the same conversation restores ledger, group and item folds.
  const reopened = createClient(storage);
  let reopenedHarness = reopened.createHarness({
    sessionId: 'session-a',
    useProjection: () => sampleBoard(),
  });
  tree = reopenedHarness.render();
  assert.equal(ledgerButton(tree).props['aria-expanded'], false);
  assert.equal(groupButtons(tree).length, 0);

  tree = reopenedHarness.click(tree, button => button.props.className === 'dshpl-ledger-toggle');
  assert.equal(ledgerButton(tree).props['aria-expanded'], true);
  groups = groupButtons(tree);
  assert.equal(groups[0].props['aria-expanded'], true);
  assert.match(textOf(tree), /昨天核验/);
  items = itemButtons(tree);
  assert.equal(items.find(button => /昨天完成的旧条目/.test(textOf(button))).props['aria-expanded'], true);
  assert.equal(items.find(button => /今天未完成的条目/.test(textOf(button))).props['aria-expanded'], false);

  // Another conversation has its own fold memory and starts with defaults.
  const other = createClient(storage);
  const otherHarness = other.createHarness({
    sessionId: 'session-b',
    useProjection: () => sampleBoard(),
  });
  const otherTree = otherHarness.render();
  assert.equal(ledgerButton(otherTree).props['aria-expanded'], true);
  assert.deepEqual(groupButtons(otherTree).map(button => button.props['aria-expanded']), [false, true]);
  assert.equal(storage.getItem('dsh.plan-ledger.folds.v1.session-b'), null);
});

test('fold toggles reuse derived groups and rerender only the affected item', () => {
  const base = sampleBoard();
  let scans = 0;
  const items = new Proxy(base.items, {
    get(target, property, receiver) {
      if (property === Symbol.iterator) scans += 1;
      return Reflect.get(target, property, receiver);
    },
  });
  const board = { ...base, items };
  const harness = createClient(memoryStorage()).createHarness({
    sessionId: 'session-perf',
    useProjection: () => board,
  });

  let tree = harness.render();
  assert.equal(harness.renderCounts().PlanItem, 2);
  const scansAfterMount = scans;
  assert.ok(scansAfterMount > 0);

  tree = harness.click(tree, button =>
    button.props.className === 'dshpl-item-toggle' && /今天完成的条目/.test(textOf(button)));
  assert.equal(harness.renderCounts().PlanItem, 3);
  assert.equal(scans, scansAfterMount, 'fold changes must not regroup the board');

  harness.click(tree, button =>
    button.props.className === 'dshpl-item-toggle' && /今天完成的条目/.test(textOf(button)));
  assert.equal(harness.renderCounts().PlanItem, 4);
  assert.equal(scans, scansAfterMount, 'fold changes must not recount the board');
});

test('collapsing an active group and reopening the same conversation keeps it folded', () => {
  const storage = memoryStorage();
  const first = createClient(storage);
  let harness = first.createHarness({
    sessionId: 'session-a',
    useProjection: () => sampleBoard(),
  });
  let tree = harness.render();
  tree = harness.click(tree, button => button.props.className === 'dshpl-group-toggle' && /今天/.test(textOf(button)));
  assert.deepEqual(groupButtons(tree).map(button => button.props['aria-expanded']), [false, false]);
  assert.doesNotMatch(textOf(tree), /今天未完成的条目/);
  assert.match(textOf(tree), /今天.*1 未完成 · 共 2 项/);

  const reopened = createClient(storage);
  harness = reopened.createHarness({
    sessionId: 'session-a',
    useProjection: () => sampleBoard(),
  });
  tree = harness.render();
  assert.deepEqual(groupButtons(tree).map(button => button.props['aria-expanded']), [false, false]);
});

test('the section returns null while empty or before its projection arrives', () => {
  const client = createClient(memoryStorage());
  const harness = client.createHarness({ sessionId: 'session-a', useProjection: () => undefined });
  assert.equal(harness.render(), null);
  const empty = { revision: 0, currentTurn: 0, counts: { open: 0, done: 0, cancelled: 0, total: 0 }, items: [] };
  harness.setProps({ sessionId: 'session-a', useProjection: () => empty });
  assert.equal(harness.render(), null);
});

test('closing all items keeps history folded under its dates and says there are no open items', () => {
  const client = createClient(memoryStorage());
  const today = localDayStart(0);
  const board = {
    revision: 3,
    currentTurn: 8,
    counts: { open: 0, done: 1, cancelled: 1, total: 2 },
    items: [
      { id: 'P-1', title: '旧任务', status: 'done', createdTurn: 6, changedTurn: 6, closedTurn: 6, createdAt: localDayStart(1), check: '已核验' },
      { id: 'P-2', title: '新任务', status: 'cancelled', createdTurn: 7, changedTurn: 7, closedTurn: 7, createdAt: today, cancelReason: '不再需要' },
    ],
  };
  const harness = client.createHarness({ sessionId: 'session-a', useProjection: () => board });
  const tree = harness.render();
  const text = textOf(tree);
  assert.match(text, /暂无未完成项/);
  assert.match(text, /本轮暂无变化/);
  assert.equal(groupButtons(tree).length, 2);
  assert.deepEqual(groupButtons(tree).map(button => button.props['aria-expanded']), [false, false]);
  assert.doesNotMatch(text, /旧任务|新任务/);
  assert.match(textOf(groupButtons(tree)[0]), /昨天.*共 1 项/);
});

test('legacy sidebar cleanup runs once and leaves later storage alone', () => {
  const legacyOnly = {
    bySession: { a: { layout: { tabs: { t1: { id: 't1', kind: 'plan-ledger', contentId: 'sidebar://plan-ledger' } } } } },
  };
  const mixed = {
    bySession: { b: { layout: { tabs: {
      t1: { id: 't1', kind: 'plan-ledger', contentId: 'sidebar://plan-ledger' },
      t2: { id: 't2', kind: 'files', contentId: 'dsh-resource://file/x' },
    } } } },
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
  createClient(storage);
  assert.equal(storage.getItem('dsh.plan-ledger.auto-open.v1.session-a'), null);
  assert.equal(storage.getItem('dsh.sidebar-right.v1.session-a'), null);
  assert.equal(storage.getItem('dsh.sidebar-right.v1.session-b'), JSON.stringify(mixed));
  assert.equal(storage.getItem('dsh.sidebar-right.v1.session-c'), JSON.stringify(unrelated));
  assert.equal(storage.getItem('unrelated'), 'stay');
  assert.equal(storage.getItem('dsh.plan-ledger.legacy-cleaned.v1'), '1');

  storage.setItem('dsh.plan-ledger.auto-open.v1.session-new', '1');
  storage.setItem('dsh.sidebar-right.v1.session-new', JSON.stringify(legacyOnly));
  createClient(storage);
  assert.equal(storage.getItem('dsh.plan-ledger.auto-open.v1.session-new'), '1');
  assert.equal(storage.getItem('dsh.sidebar-right.v1.session-new'), JSON.stringify(legacyOnly));
});

test('English copy and fold labels follow the active locale', () => {
  const client = createClient(memoryStorage());
  client.locale.name = 'en';
  assert.equal(client.definition.label(), 'Plan ledger');
  const harness = client.createHarness({ sessionId: 'session-en', useProjection: () => sampleBoard() });
  const tree = harness.render();
  const text = textOf(tree);
  assert.match(text, /1 open/);
  assert.match(text, /2 added · 1 closed this turn/);
  assert.match(text, /Yesterday/);
  assert.match(text, /Today/);
  assert.match(text, /Done/);
  assert.match(text, /Open/);
  assert.match(text, /Done when/);
  assert.match(text, /Progress.*已写完初稿/);
  assert.match(text, /Next step.*补测试/);
  assert.equal(ledgerButton(tree).props.title, 'Collapse plan ledger');
  const firstItem = itemButtons(tree)[0];
  assert.equal(firstItem.props.title, 'Hide item details');
});

test('locale switches refresh memoized item labels', () => {
  const client = createClient(memoryStorage());
  const board = sampleBoard();
  const harness = client.createHarness({
    sessionId: 'session-locale-switch',
    useProjection: () => board,
  });
  let tree = harness.render();
  assert.match(textOf(tree), /今天未完成的条目/);
  const renderedBefore = harness.renderCounts().PlanItem;

  client.setLocale('en');
  tree = harness.render();
  assert.match(textOf(tree), /1 open/);
  assert.match(textOf(tree), /Done when.*今天做完/);
  assert.match(textOf(tree), /Progress.*已写完初稿/);
  assert.equal(ledgerButton(tree).props.title, 'Collapse plan ledger');
  assert.ok(harness.renderCounts().PlanItem > renderedBefore);
});

test('old date labels follow the locale code and reuse cached formatters', () => {
  const year = new Date().getFullYear() - 1;
  const timestamp = new Date(year, 2, 5, 12, 0, 0, 0).getTime();
  const board = {
    revision: 1,
    currentTurn: 1,
    counts: { open: 1, done: 0, cancelled: 0, total: 1 },
    items: [{
      id: 'P-1',
      title: '旧日期条目',
      status: 'open',
      createdTurn: 1,
      changedTurn: 1,
      createdAt: timestamp,
    }],
  };

  const zh = createClient(memoryStorage());
  const zhHarness = zh.createHarness({
    sessionId: 'session-age-zh',
    useProjection: () => board,
  });
  const zhTree = zhHarness.render();
  assert.match(textOf(groupButtons(zhTree)[0]), new RegExp(`${year}年3月5日`));
  assert.doesNotMatch(textOf(groupButtons(zhTree)[0]), /Mar/);

  let constructions = 0;
  class CountingDateTimeFormat extends Intl.DateTimeFormat {
    constructor(...args) {
      super(...args);
      constructions += 1;
    }
  }
  const en = createClient(memoryStorage(), { Intl: { DateTimeFormat: CountingDateTimeFormat } });
  en.locale.name = 'en';
  const harness = en.createHarness({
    sessionId: 'session-age-en',
    useProjection: () => board,
  });
  let tree = harness.render();
  assert.match(textOf(groupButtons(tree)[0]), new RegExp(`Mar 5, ${year}`));
  assert.equal(constructions, 1);

  tree = harness.click(tree, button => button.props.className === 'dshpl-item-toggle');
  assert.match(textOf(tree), new RegExp(`Mar 5, ${year}`));
  assert.equal(constructions, 1, 'the cached formatter should survive fold rerenders');
});

test('CSS keeps the strike-through and accessible fade floor without taking over scrolling', () => {
  const client = createClient(memoryStorage());
  const harness = client.createHarness({ sessionId: 'session-css', useProjection: () => sampleBoard() });
  const tree = harness.render();
  const styleText = allByType(tree, 'style').map(node => textOf(node)).join('\n');
  assert.match(styleText, /text-decoration-line: line-through/);
  assert.match(styleText, /label-primary\) 80%, var\(--dsw-alias-bg-layer-1\)/);
  assert.match(styleText, /label-primary\) 60%, var\(--dsw-alias-bg-layer-1\)/);
  assert.doesNotMatch(styleText, /scrollbar-width|overflow-y:\s*auto/);
  const done = allByType(tree, 'li').find(node => node.props['data-item-id'] === 'P-3');
  assert.ok(done.props.className.includes('dshpl-item--done'));
  assert.ok(done.props.className.includes('dshpl-item--current'));
});
