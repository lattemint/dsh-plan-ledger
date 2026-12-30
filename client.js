window.__ModuleLoader__.load({
  id: 'dsh-plan-ledger',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    const PROJECTION = 'planLedger';
    const LOCALE_NS = 'planLedger';
    const SECTION_ID = 'plan-ledger';
    const FOLD_STORAGE_PREFIX = 'dsh.plan-ledger.folds.v1.';
    const LEGACY_AUTO_OPEN_PREFIX = 'dsh.plan-ledger.auto-open.v1.';
    const LEGACY_SIDEBAR_PREFIX = 'dsh.sidebar-right.v1.';
    const LEGACY_CLEANUP_MARKER = 'dsh.plan-ledger.legacy-cleaned.v1';

    const zh = {
      'section.title': '计划账本',
      'summary.open': '{n} 项未完成',
      'summary.clear': '暂无未完成项',
      'summary.none': '本轮暂无变化',
      'summary.changes': '本轮新增 {added} · 本轮结项 {closed}',
      'list.aria': '计划账本条目',
      'item.new': '本轮新增',
      'status.open': '未完成',
      'status.done': '已完成',
      'status.cancelled': '已取消',
      'detail.criterion': '完成条件',
      'detail.progress': '当前进展',
      'detail.nextStep': '下一步',
      'detail.check': '结项依据',
      'detail.reason': '取消原因',
      'group.today': '今天',
      'group.yesterday': '昨天',
      'group.unknown': '更早',
      'group.summaryOpen': '{open} 未完成 · 共 {total} 项',
      'group.summaryClosed': '共 {total} 项',
      'fold.collapseLedger': '收起计划账本',
      'fold.expandLedger': '展开计划账本',
      'fold.collapseItem': '收起条目详情',
      'fold.expandItem': '展开条目详情',
    };

    const en = {
      'section.title': 'Plan ledger',
      'summary.open': '{n} open',
      'summary.clear': 'No open items',
      'summary.none': 'No changes this turn',
      'summary.changes': '{added} added · {closed} closed this turn',
      'list.aria': 'Plan ledger items',
      'item.new': 'New this turn',
      'status.open': 'Open',
      'status.done': 'Done',
      'status.cancelled': 'Cancelled',
      'detail.criterion': 'Done when',
      'detail.progress': 'Progress',
      'detail.nextStep': 'Next step',
      'detail.check': 'Verified',
      'detail.reason': 'Cancelled because',
      'group.today': 'Today',
      'group.yesterday': 'Yesterday',
      'group.unknown': 'Earlier',
      'group.summaryOpen': '{open} open · {total} total',
      'group.summaryClosed': '{total} items',
      'fold.collapseLedger': 'Collapse plan ledger',
      'fold.expandLedger': 'Expand plan ledger',
      'fold.collapseItem': 'Hide item details',
      'fold.expandItem': 'Show item details',
    };

    // The Session panel supplies the section title, drag handle, surface,
    // elevation and outer scrolling. This body adds only its own content folds:
    // a persistent ledger fold, date-group folds, and per-item detail folds.
    const CSS = `
.dshpl-section {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 2px 6px 6px;
  color: var(--dsw-alias-label-primary);
  font-family: inherit;
  font-size: 13px;
  line-height: 1.5;
}
.dshpl-section *, .dshpl-section *::before, .dshpl-section *::after { box-sizing: border-box; }
.dshpl-ledger-toggle,
.dshpl-group-toggle,
.dshpl-item-toggle {
  appearance: none;
  margin: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: start;
  cursor: pointer;
}
.dshpl-ledger-toggle:focus-visible,
.dshpl-group-toggle:focus-visible,
.dshpl-item-toggle:focus-visible {
  outline: 2px solid var(--dsw-alias-state-business-primary);
  outline-offset: -2px;
}
.dshpl-chevron {
  flex: none;
  color: var(--dshpl-note, var(--dsw-alias-label-secondary));
}
.dshpl-chevron--open { transform: rotate(90deg); }
.dshpl-ledger-toggle {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  width: 100%;
  padding: 3px 4px 4px;
  border-radius: 4px;
}
.dshpl-ledger-toggle:hover,
.dshpl-group-toggle:hover { background: var(--dsw-alias-interactive-bg-hover); }
.dshpl-ledger-toggle .dshpl-chevron { margin-top: 3px; }
.dshpl-summary {
  display: flex;
  flex: 1 1 auto;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 2px 8px;
  min-width: 0;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 18px;
  font-variant-numeric: tabular-nums;
}
.dshpl-summary-count { font-weight: 500; }
.dshpl-summary-count--open { color: var(--dsw-alias-label-primary); }
.dshpl-summary-delta { color: var(--dsw-alias-label-secondary); }
.dshpl-groups {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 0 0 2px;
}
.dshpl-group {
  display: flex;
  flex-direction: column;
  gap: 1px;
}
.dshpl-group-toggle {
  display: flex;
  align-items: center;
  gap: 5px;
  width: 100%;
  padding: 2px 4px;
  border-radius: 4px;
}
.dshpl-group-toggle .dshpl-chevron { width: 12px; height: 12px; }
.dshpl-group-label {
  flex: none;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 17px;
  font-weight: 500;
  white-space: nowrap;
}
.dshpl-group-count {
  min-width: 0;
  margin-left: auto;
  overflow: hidden;
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  line-height: 17px;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.dshpl-group-items {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
}
.dshpl-item {
  --dshpl-ink: var(--dsw-alias-label-primary);
  --dshpl-note: var(--dsw-alias-label-secondary);
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 3px 0;
  color: var(--dshpl-ink);
}
.dshpl-item--closed.dshpl-item--mid {
  --dshpl-ink: color-mix(in srgb, var(--dsw-alias-label-primary) 80%, var(--dsw-alias-bg-layer-1));
  --dshpl-note: color-mix(in srgb, var(--dsw-alias-label-secondary) 95%, var(--dsw-alias-bg-layer-1));
}
.dshpl-item--closed.dshpl-item--old {
  --dshpl-ink: color-mix(in srgb, var(--dsw-alias-label-primary) 60%, var(--dsw-alias-bg-layer-1));
  --dshpl-note: color-mix(in srgb, var(--dsw-alias-label-secondary) 90%, var(--dsw-alias-bg-layer-1));
}
.dshpl-item-row {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  min-width: 0;
  padding: 0 4px;
}
.dshpl-status {
  display: grid;
  place-items: center;
  flex: none;
  width: 16px;
  height: 16px;
  margin-top: 2px;
  color: var(--dshpl-ink);
}
.dshpl-item-toggle {
  display: flex;
  flex: 1 1 auto;
  align-items: flex-start;
  gap: 6px;
  min-width: 0;
  padding: 0;
  border-radius: 3px;
}
.dshpl-title {
  flex: 1 1 auto;
  min-width: 0;
  margin: 0;
  color: var(--dshpl-ink);
  font-size: 13px;
  line-height: 1.5;
  font-weight: 520;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}
.dshpl-item--done .dshpl-title,
.dshpl-item--cancelled .dshpl-title {
  text-decoration-line: line-through;
  text-decoration-thickness: 1.5px;
  text-decoration-skip-ink: none;
  text-decoration-color: currentColor;
}
.dshpl-item-tail {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 2px;
  margin-top: 2px;
  color: var(--dshpl-note);
  font-size: 11px;
  line-height: 16px;
  white-space: nowrap;
}
.dshpl-item-state { color: var(--dshpl-note); font-weight: 500; }
.dshpl-item--open .dshpl-item-state { color: var(--dshpl-ink); }
.dshpl-item-details {
  margin: 2px 4px 0 28px;
}
.dshpl-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 2px 6px;
  color: var(--dshpl-note);
  font-size: 11px;
  line-height: 16px;
  font-variant-numeric: tabular-nums;
}
.dshpl-id {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  letter-spacing: .02em;
}
.dshpl-new {
  color: var(--dsw-alias-brand-primary);
  font-weight: 500;
}
.dshpl-new::before {
  margin-right: 6px;
  color: var(--dshpl-note);
  font-weight: 400;
  content: '·';
}
.dshpl-detail {
  margin: 3px 0 0;
  color: var(--dshpl-note);
  font-size: 11.5px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}
.dshpl-detail-label {
  margin-right: 4px;
  color: var(--dshpl-ink);
  font-weight: 500;
}
@media (prefers-reduced-motion: reduce) {
  .dshpl-chevron { transition: none; }
}
`;

    function iconBase(size, children, extra) {
      return h('svg', {
        viewBox: '0 0 16 16',
        width: size,
        height: size,
        fill: 'none',
        'aria-hidden': 'true',
        focusable: 'false',
        ...extra,
      }, children);
    }

    function Chevron({ open }) {
      return iconBase(12, h('path', {
        d: 'm6 3.5 4.5 4.5L6 12.5',
        stroke: 'currentColor',
        strokeWidth: 1.55,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
      }), { className: `dshpl-chevron${open ? ' dshpl-chevron--open' : ''}` });
    }

    function StatusIcon({ status }) {
      if (status === 'done') {
        return iconBase(15, h('path', {
          d: 'm3.4 8.2 2.9 2.9 6.3-6.2',
          stroke: 'currentColor',
          strokeWidth: 1.75,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        }));
      }
      if (status === 'cancelled') {
        return iconBase(15, h('path', {
          d: 'M4.2 8h7.6',
          stroke: 'currentColor',
          strokeWidth: 1.75,
          strokeLinecap: 'round',
        }));
      }
      return iconBase(15, [
        h('circle', { key: 'c', cx: 8, cy: 8, r: 5.1, stroke: 'currentColor', strokeWidth: 1.45 }),
        h('circle', { key: 'd', cx: 8, cy: 8, r: 1.45, fill: 'currentColor' }),
      ]);
    }

    function format(t, key, vars) {
      let text = t(key);
      if (vars) {
        for (const [name, value] of Object.entries(vars)) {
          text = text.replaceAll(`{${name}}`, String(value));
        }
      }
      return text;
    }

    function fadeTier(item, currentTurn) {
      // Keep in sync with fadeTier in lib/core.js; the client bundle cannot import it.
      if (item.status === 'open') return 'open';
      const delta = currentTurn - (item.closedTurn ?? currentTurn);
      if (delta <= 0) return 'current';
      if (delta === 1) return 'mid';
      return 'old';
    }

    function pad2(value) {
      return String(value).padStart(2, '0');
    }

    function localDateKey(timestamp) {
      const date = new Date(timestamp);
      return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
    }

    function groupKeyOf(item) {
      return typeof item.createdAt === 'number' && Number.isFinite(item.createdAt)
        ? localDateKey(item.createdAt)
        : 'unknown';
    }

    const DATE_FORMATS = {};

    function englishDateFormatter(includeYear) {
      const key = includeYear ? 'year' : 'short';
      if (!DATE_FORMATS[key]) {
        DATE_FORMATS[key] = new Intl.DateTimeFormat('en-US', {
          month: 'short',
          day: 'numeric',
          ...(includeYear ? { year: 'numeric' } : {}),
        });
      }
      return DATE_FORMATS[key];
    }

    function dateLabel(key, t, locale) {
      if (key === 'unknown') return t('group.unknown');
      const now = new Date();
      const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
      if (key === localDateKey(today.getTime())) return t('group.today');
      if (key === localDateKey(yesterday.getTime())) return t('group.yesterday');
      const [year, month, day] = key.split('-').map(Number);
      const date = new Date(year, month - 1, day);
      const sameYear = year === now.getFullYear();
      if (String(locale).toLowerCase().startsWith('zh')) {
        return sameYear ? `${month}月${day}日` : `${year}年${month}月${day}日`;
      }
      return englishDateFormatter(!sameYear).format(date);
    }

    function groupItems(items) {
      const groups = [];
      const byKey = new Map();
      for (const item of items) {
        const key = groupKeyOf(item);
        let group = byKey.get(key);
        if (!group) {
          group = { key, items: [] };
          byKey.set(key, group);
          groups.push(group);
        }
        group.items.push(item);
      }
      return groups;
    }

    function defaultGroupCollapsed(group, currentTurn) {
      return group.items.every(item =>
        item.status !== 'open' && item.createdTurn !== currentTurn && item.changedTurn !== currentTurn,
      );
    }

    function defaultItemCollapsed(item, currentTurn) {
      return item.status !== 'open' && item.createdTurn !== currentTurn && item.changedTurn !== currentTurn;
    }

    function emptyFoldState() {
      return { ledger: false, groups: {}, items: {} };
    }

    function normalizeFoldState(raw) {
      const next = emptyFoldState();
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return next;
      next.ledger = raw.ledger === true;
      if (raw.groups && typeof raw.groups === 'object' && !Array.isArray(raw.groups)) {
        for (const [key, value] of Object.entries(raw.groups)) {
          if (typeof value === 'boolean') next.groups[key] = value;
        }
      }
      if (raw.items && typeof raw.items === 'object' && !Array.isArray(raw.items)) {
        for (const [key, value] of Object.entries(raw.items)) {
          if (typeof value === 'boolean') next.items[key] = value;
        }
      }
      return next;
    }

    function readFoldState(sessionId) {
      try {
        const raw = window.localStorage.getItem(`${FOLD_STORAGE_PREFIX}${sessionId}`);
        return raw ? normalizeFoldState(JSON.parse(raw)) : emptyFoldState();
      } catch {
        return emptyFoldState();
      }
    }

    function writeFoldState(sessionId, state) {
      try {
        window.localStorage.setItem(`${FOLD_STORAGE_PREFIX}${sessionId}`, JSON.stringify(state));
      } catch {
        // Folding still works for this mount when storage is unavailable.
      }
    }

    function sameBoolean(map, key, fallback) {
      return typeof map[key] === 'boolean' ? map[key] : fallback;
    }

    const PlanItem = React.memo(function PlanItem({
      item, currentTurn, t, collapsed, fallback, onToggle, domBase,
    }) {
      const tier = fadeTier(item, currentTurn);
      const closed = item.status !== 'open';
      const statusText = t(`status.${item.status}`);
      const detailsId = `${domBase}-item-${item.id}`;
      const details = [];
      if (item.status === 'open') {
        if (item.doneWhen) {
          details.push({ key: 'criterion', label: t('detail.criterion'), value: item.doneWhen });
        }
        if (item.progress) {
          details.push({ key: 'progress', label: t('detail.progress'), value: item.progress });
        }
        if (item.nextStep) {
          details.push({ key: 'nextStep', label: t('detail.nextStep'), value: item.nextStep });
        }
      } else if (item.status === 'done' && item.check) {
        details.push({ key: 'check', label: t('detail.check'), value: item.check });
      } else if (item.status === 'cancelled' && item.cancelReason) {
        details.push({ key: 'reason', label: t('detail.reason'), value: item.cancelReason });
      }
      return h('li', {
        className: `dshpl-item dshpl-item--${item.status} dshpl-item--${closed ? 'closed' : 'open'} dshpl-item--${tier}`,
        'data-item-id': item.id,
      },
        h('div', { className: 'dshpl-item-row' },
          h('span', { className: 'dshpl-status', 'aria-hidden': 'true' }, h(StatusIcon, { status: item.status })),
          h('button', {
            type: 'button',
            className: 'dshpl-item-toggle',
            'aria-expanded': !collapsed,
            'aria-controls': detailsId,
            title: collapsed ? t('fold.expandItem') : t('fold.collapseItem'),
            onClick: () => onToggle(item.id, fallback),
          },
            h('span', { className: 'dshpl-title' }, item.title),
            h('span', { className: 'dshpl-item-tail' },
              h('span', { className: 'dshpl-item-state' }, statusText),
              h(Chevron, { open: !collapsed }),
            ),
          ),
        ),
        collapsed ? null : h('div', { className: 'dshpl-item-details', id: detailsId },
          h('div', { className: 'dshpl-meta' },
            h('span', { className: 'dshpl-id' }, item.id),
            item.createdTurn === currentTurn ? h('span', { className: 'dshpl-new' }, t('item.new')) : null,
          ),
          details.map(detail => h('p', {
            key: detail.key,
            className: `dshpl-detail dshpl-detail--${detail.key}`,
          },
            h('span', { className: 'dshpl-detail-label' }, detail.label),
            detail.value,
          )),
        ),
      );
    });

    function PlanSectionBody({ board, t, sessionId, locale }) {
      const items = board.items;
      const counts = board.counts;
      const currentTurn = board.currentTurn;
      const [fold, setFold] = React.useState(() => readFoldState(sessionId));
      const foldRef = React.useRef(fold);
      const domBase = `dshpl-${String(sessionId).replace(/[^a-zA-Z0-9_-]/g, '_')}`;
      const derived = React.useMemo(() => {
        let added = 0;
        let closed = 0;
        for (const item of items) {
          if (item.createdTurn === currentTurn) added += 1;
          if (item.closedTurn === currentTurn) closed += 1;
        }
        const groups = groupItems(items).map(group => ({
          ...group,
          fallback: defaultGroupCollapsed(group, currentTurn),
          openCount: group.items.filter(item => item.status === 'open').length,
        }));
        return { added, closed, groups };
      }, [items, currentTurn]);
      const { added, closed, groups } = derived;
      const summary = added === 0 && closed === 0
        ? t('summary.none')
        : format(t, 'summary.changes', { added, closed });
      const countText = counts.open === 0
        ? t('summary.clear')
        : format(t, 'summary.open', { n: counts.open });
      const ledgerCollapsed = fold.ledger === true;

      const updateFold = React.useCallback(recipe => {
        const next = recipe(foldRef.current);
        foldRef.current = next;
        writeFoldState(sessionId, next);
        setFold(next);
      }, [sessionId]);

      const toggleLedger = React.useCallback(() => {
        updateFold(previous => ({ ...previous, ledger: !previous.ledger }));
      }, [updateFold]);

      const toggleGroup = React.useCallback((key, fallback) => {
        updateFold(previous => ({
          ...previous,
          groups: {
            ...previous.groups,
            [key]: !sameBoolean(previous.groups, key, fallback),
          },
        }));
      }, [updateFold]);

      const toggleItem = React.useCallback((id, fallback) => {
        updateFold(previous => ({
          ...previous,
          items: {
            ...previous.items,
            [id]: !sameBoolean(previous.items, id, fallback),
          },
        }));
      }, [updateFold]);

      return h('div', { className: 'dshpl-section' },
        h('style', null, CSS),
        h('button', {
          type: 'button',
          className: 'dshpl-ledger-toggle',
          'aria-expanded': !ledgerCollapsed,
          'aria-controls': `${domBase}-body`,
          title: ledgerCollapsed ? t('fold.expandLedger') : t('fold.collapseLedger'),
          onClick: toggleLedger,
        },
          h(Chevron, { open: !ledgerCollapsed }),
          h('span', { className: 'dshpl-summary' },
            h('span', { className: `dshpl-summary-count${counts.open > 0 ? ' dshpl-summary-count--open' : ''}` }, countText),
            h('span', { className: 'dshpl-summary-delta' }, summary),
          ),
        ),
        ledgerCollapsed ? null : h('div', { className: 'dshpl-groups', id: `${domBase}-body` },
          groups.map(group => {
            const groupCollapsed = sameBoolean(fold.groups, group.key, group.fallback);
            const label = dateLabel(group.key, t, locale);
            const groupSummary = group.openCount > 0
              ? format(t, 'group.summaryOpen', { open: group.openCount, total: group.items.length })
              : format(t, 'group.summaryClosed', { total: group.items.length });
            const groupButtonId = `${domBase}-group-${group.key}`;
            const groupListId = `${domBase}-group-list-${group.key}`;
            return h('div', { className: 'dshpl-group', key: group.key, 'data-group-key': group.key },
              h('button', {
                type: 'button',
                className: 'dshpl-group-toggle',
                id: groupButtonId,
                'aria-expanded': !groupCollapsed,
                'aria-controls': groupListId,
                onClick: () => toggleGroup(group.key, group.fallback),
              },
                h(Chevron, { open: !groupCollapsed }),
                h('span', { className: 'dshpl-group-label' }, label),
                h('span', { className: 'dshpl-group-count' }, groupSummary),
              ),
              groupCollapsed ? null : h('ol', {
                className: 'dshpl-group-items',
                id: groupListId,
                'aria-labelledby': groupButtonId,
              }, group.items.map(item => {
                const itemFallback = defaultItemCollapsed(item, currentTurn);
                const itemCollapsed = sameBoolean(fold.items, item.id, itemFallback);
                return h(PlanItem, {
                  key: item.id,
                  item,
                  currentTurn,
                  t,
                  // t() is stable and reads the locale at call time; pass it so memo refreshes labels.
                  locale,
                  collapsed: itemCollapsed,
                  fallback: itemFallback,
                  onToggle: toggleItem,
                  domBase,
                });
              })),
            );
          }),
        ),
      );
    }

    // The former sidebar prototype stored a per-session layout and an auto-open
    // marker. Clear only layouts that contain nothing but that old Plan tab, and
    // the marker itself, once; later loads skip this migration entirely.
    function cleanupLegacySidebarState() {
      try {
        const storage = window.localStorage;
        if (!storage || typeof storage.key !== 'function') return;
        if (storage.getItem(LEGACY_CLEANUP_MARKER) === '1') return;
        const remove = [];
        for (let index = 0; index < storage.length; index += 1) {
          const key = storage.key(index);
          if (!key) continue;
          if (key.startsWith(LEGACY_AUTO_OPEN_PREFIX)) {
            remove.push(key);
            continue;
          }
          if (!key.startsWith(LEGACY_SIDEBAR_PREFIX)) continue;
          try {
            const value = JSON.parse(storage.getItem(key) || 'null');
            const surfaces = Object.values(value && value.bySession ? value.bySession : {});
            const tabs = surfaces.flatMap(surface => Object.values(surface && surface.layout && surface.layout.tabs ? surface.layout.tabs : {}));
            if (tabs.length > 0 && tabs.every(tab => tab && tab.kind === 'plan-ledger')) remove.push(key);
          } catch {
            // Leave an unrelated or malformed layout untouched.
          }
        }
        for (const key of remove) storage.removeItem(key);
        storage.setItem(LEGACY_CLEANUP_MARKER, '1');
      } catch {
        // Storage can be unavailable in restricted renderers; the section still works.
      }
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        cleanupLegacySidebarState();
        ctx.effect(() => ctx.locale.register(LOCALE_NS, { zh, en }), 'plan-ledger: locale');
        const t = ctx.locale.bind(LOCALE_NS);

        function useLocaleRefresh() {
          const [, refreshLocale] = React.useReducer(count => count + 1, 0);
          React.useEffect(() => ctx.locale.subscribe(() => refreshLocale()), []);
        }

        function PlanSection(props) {
          useLocaleRefresh();
          const board = props.useProjection(PROJECTION);
          if (!board || !Array.isArray(board.items) || board.items.length === 0) return null;
          const sessionId = props.sessionId || 'session';
          const locale = ctx.locale.getLocale().active;
          return h(PlanSectionBody, { key: sessionId, board, t, sessionId, locale });
        }

        ctx.slots.inject('conversation.session.panel.section', () => ctx.slots.register({
          name: 'conversation.session.panel.section',
          id: SECTION_ID,
          order: 150,
          label: () => t('section.title'),
        }, PlanSection));
      },
    };
  },
});
