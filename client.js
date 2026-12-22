window.__ModuleLoader__.load({
  id: 'dsh-plan-ledger',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    const PROJECTION = 'planLedger';
    const LOCALE_NS = 'planLedger';
    const SECTION_ID = 'plan-ledger';
    const LEGACY_AUTO_OPEN_PREFIX = 'dsh.plan-ledger.auto-open.v1.';
    const LEGACY_SIDEBAR_PREFIX = 'dsh.sidebar-right.v1.';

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
      'detail.check': '结项依据',
      'detail.reason': '取消原因',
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
      'detail.check': 'Verified',
      'detail.reason': 'Cancelled because',
    };

    // The Session panel already provides the section title, fold button, drag
    // handle, surface, elevation and outer scrolling. This body is intentionally
    // quiet and compact so it sits beside Environment and live activities.
    const CSS = `
.dshpl-section {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 2px 6px 4px;
  color: var(--dsw-alias-label-primary);
  font-family: inherit;
  font-size: 13px;
  line-height: 1.5;
}
.dshpl-section *, .dshpl-section *::before, .dshpl-section *::after { box-sizing: border-box; }
.dshpl-summary {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 2px 8px;
  margin: 0;
  padding: 0 0 2px;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 17px;
  font-variant-numeric: tabular-nums;
}
.dshpl-summary-count { font-weight: 500; }
.dshpl-summary-count--open { color: var(--dsw-alias-label-primary); }
.dshpl-summary-delta { color: var(--dsw-alias-label-secondary); }
.dshpl-list {
  display: flex;
  flex-direction: column;
  gap: 1px;
  margin: 0;
  padding: 0;
  list-style: none;
  border-radius: 4px;
}
.dshpl-list:focus-visible {
  outline: 2px solid var(--dsw-alias-state-business-primary);
  outline-offset: 2px;
}
.dshpl-item {
  --dshpl-ink: var(--dsw-alias-label-primary);
  --dshpl-note: var(--dsw-alias-label-secondary);
  position: relative;
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 0;
  padding: 4px 0;
  border-radius: 4px;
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
.dshpl-status {
  display: grid;
  place-items: center;
  flex: none;
  width: 16px;
  height: 16px;
  margin-top: 2px;
  color: var(--dshpl-ink);
}
.dshpl-body {
  flex: 1 1 auto;
  min-width: 0;
}
.dshpl-title {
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
.dshpl-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 2px 6px;
  margin-top: 1px;
  color: var(--dshpl-note);
  font-size: 11px;
  line-height: 16px;
  font-variant-numeric: tabular-nums;
}
.dshpl-id {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  letter-spacing: .02em;
}
.dshpl-state {
  color: var(--dshpl-ink);
  font-weight: 500;
}
.dshpl-state::before {
  margin-right: 6px;
  color: var(--dshpl-note);
  font-weight: 400;
  content: '·';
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
`;

    function iconBase(size, children) {
      return h('svg', {
        viewBox: '0 0 16 16',
        width: size,
        height: size,
        fill: 'none',
        'aria-hidden': 'true',
        focusable: 'false',
      }, children);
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
      if (item.status === 'open') return 'open';
      const delta = currentTurn - (item.closedTurn ?? currentTurn);
      if (delta <= 0) return 'current';
      if (delta === 1) return 'mid';
      return 'old';
    }

    function PlanItem({ item, currentTurn, t }) {
      const tier = fadeTier(item, currentTurn);
      const closed = item.status !== 'open';
      const statusText = t(`status.${item.status}`);
      let detail = null;
      if (item.status === 'open' && item.doneWhen) {
        detail = h('p', { className: 'dshpl-detail' },
          h('span', { className: 'dshpl-detail-label' }, t('detail.criterion')),
          item.doneWhen,
        );
      } else if (item.status === 'done' && item.check) {
        detail = h('p', { className: 'dshpl-detail' },
          h('span', { className: 'dshpl-detail-label' }, t('detail.check')),
          item.check,
        );
      } else if (item.status === 'cancelled' && item.cancelReason) {
        detail = h('p', { className: 'dshpl-detail' },
          h('span', { className: 'dshpl-detail-label' }, t('detail.reason')),
          item.cancelReason,
        );
      }
      return h('li', {
        className: `dshpl-item dshpl-item--${item.status} dshpl-item--${closed ? 'closed' : 'open'} dshpl-item--${tier}`,
      },
        h('span', { className: 'dshpl-status', 'aria-hidden': 'true' }, h(StatusIcon, { status: item.status })),
        h('div', { className: 'dshpl-body' },
          h('p', { className: 'dshpl-title' }, item.title),
          h('div', { className: 'dshpl-meta' },
            h('span', { className: 'dshpl-id' }, item.id),
            h('span', { className: 'dshpl-state' }, statusText),
            item.createdTurn === currentTurn ? h('span', { className: 'dshpl-new' }, t('item.new')) : null,
          ),
          detail,
        ),
      );
    }

    function PlanSectionBody({ board, t }) {
      const items = board.items;
      const counts = board.counts;
      const currentTurn = board.currentTurn;
      const added = items.filter(item => item.createdTurn === currentTurn).length;
      const closed = items.filter(item => item.closedTurn === currentTurn).length;
      const summary = added === 0 && closed === 0
        ? t('summary.none')
        : format(t, 'summary.changes', { added, closed });
      const countText = counts.open === 0
        ? t('summary.clear')
        : format(t, 'summary.open', { n: counts.open });

      return h('div', { className: 'dshpl-section' },
        h('style', null, CSS),
        h('p', { className: 'dshpl-summary' },
          h('span', { className: `dshpl-summary-count${counts.open > 0 ? ' dshpl-summary-count--open' : ''}` }, countText),
          h('span', { className: 'dshpl-summary-delta' }, summary),
        ),
        h('ol', {
          className: 'dshpl-list',
          'aria-label': t('list.aria'),
          tabIndex: 0,
        }, items.map(item => h(PlanItem, { key: item.id, item, currentTurn, t }))),
      );
    }

    // The former sidebar prototype stored a per-session layout and an auto-open
    // marker. Clear only layouts that contain nothing but that old Plan tab, and
    // the marker itself, so the native sidebar is left exactly as it was before.
    function cleanupLegacySidebarState() {
      try {
        const storage = window.localStorage;
        if (!storage || typeof storage.key !== 'function') return;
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
          return h(PlanSectionBody, { board, t });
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
