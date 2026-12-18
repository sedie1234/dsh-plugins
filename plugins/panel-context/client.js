window.__ModuleLoader__.load({
  id: '@local/panel-context',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useState, useEffect, useCallback } = React;

    const NS = 'panel-context';
    const RPC_PATH = 'x/panel-context/rpc';
    const SECTION_ID = 'panel-context';
    const PUBLISH_DELAY_MS = 0;

    const en = {
      'row.label': 'Selected',
      'row.remove': 'Do not attach {name} to the next message',
      'row.title': '{title} selection, attached to your next message',
      'row.images': 'with {n} image(s)',
      'section.label': 'Panel context',
      'section.title': 'Panel context',
      'section.body': 'What you select in the right panel (Diagram shapes or an area, Graph nodes, PDF text or an area, a file in the Appended tab) is shown above the message box and sent with your next message, so you can ask "what is this?" without naming it. Remove a chip with × to leave it out of one message.',
      'section.enabled': 'Attach the right-panel selection to messages',
      'section.images': 'Include small images of the selection (costs more tokens)',
      'error.route': 'The Panel context plugin on the Host did not answer. Reload the page.',
    };
    const ko = {
      'row.label': '선택됨',
      'row.remove': '{name}을(를) 다음 메시지에 첨부하지 않기',
      'row.title': '{title} 선택 — 다음 메시지에 함께 보내요',
      'row.images': '이미지 {n}장 포함',
      'section.label': '패널 선택 컨텍스트',
      'section.title': '패널 선택 컨텍스트',
      'section.body': '오른쪽 패널에서 고른 것(Diagram의 도형이나 영역, Graph의 노드, PDF의 글이나 영역, Appended 탭의 파일)이 입력창 위에 표시되고 다음 메시지와 함께 전달돼요. 이름을 적지 않고 "이건 뭐야?"처럼 물어볼 수 있어요. 한 번만 빼고 싶으면 칩의 ×를 누르세요.',
      'section.enabled': '오른쪽 패널 선택을 메시지에 첨부',
      'section.images': '선택 부분의 작은 이미지도 함께 보내기 (토큰을 더 써요)',
      'error.route': 'Host의 패널 컨텍스트 플러그인이 응답하지 않아요. 페이지를 새로고침하세요.',
    };
    const zh = en;
    const ja = en;

    const CSS_TEXT = `
.pc-row{display:flex;align-items:center;gap:6px;flex-wrap:wrap;width:calc(100% - 2 * var(--dsh-composer-side-clearance, 0px));max-width:var(--dsh-composer-card-max-width,912px);margin:0 auto;box-sizing:border-box;padding:0 12px 6px;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}
.pc-label{flex:none;font-weight:600}
.pc-chip{display:inline-flex;align-items:center;max-width:320px;height:24px;border:none;border-radius:999px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);overflow:hidden;box-shadow:inset 0 0 0 1px var(--dsw-alias-state-business-primary)}
.pc-chip-main{display:inline-flex;align-items:center;gap:5px;min-width:0;padding:0 2px 0 9px}
.pc-chip-title{flex:none;color:var(--dsw-alias-label-secondary)}
.pc-chip-name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pc-chip-x{flex:none;display:inline-flex;align-items:center;justify-content:center;width:22px;height:100%;border:0;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;font:inherit}
.pc-chip-x:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.pc-chip-x:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:-2px}
.pc-section{display:flex;flex-direction:column;gap:14px;font-size:13px;line-height:20px;color:var(--dsw-alias-label-primary)}
.pc-section h2{margin:0;font-size:16px;line-height:24px;font-weight:500}
.pc-muted{color:var(--dsw-alias-label-secondary)}
.pc-check{display:flex;gap:8px;align-items:center;cursor:pointer}
.pc-error{color:var(--dsw-alias-state-error-primary)}
`;

    // ------------------------------------------------------------ Host calls
    let workingBase = null;
    function bases() {
      const list = [];
      if (workingBase) list.push(workingBase);
      for (const b of [new URL('./', document.baseURI).href, new URL('/', window.location.href).href]) if (!list.includes(b)) list.push(b);
      return list;
    }
    async function rpc(method, args) {
      const init = { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', 'x-dsh-panel-context': '1' }, body: JSON.stringify({ method, args: args || {} }) };
      for (const base of bases()) {
        let response;
        try {
          response = await fetch(new URL(RPC_PATH, base).href, init);
        } catch (_) {
          continue;
        }
        let json = null;
        try {
          json = await response.json();
        } catch (_) {
          json = null;
        }
        if (!json || typeof json.ok !== 'boolean') continue;
        workingBase = base;
        if (json.ok) return json.value;
        throw new Error(json.error && json.error.message ? json.error.message : 'failed');
      }
      throw new Error('route');
    }

    // ------------------------------------------------------------ the store
    // key `${sessionId}\n${panel}` -> { entry, suppressedSig, timer, sentSig }
    const slots = new Map();
    const listeners = new Set();
    let settings = { enabled: true, images: true };
    const keyOf = (sessionId, panel) => sessionId + '\n' + panel;
    const changed = () => listeners.forEach((fn) => fn());

    function push(sessionId, panel) {
      const slot = slots.get(keyOf(sessionId, panel));
      if (!slot) return;
      window.clearTimeout(slot.timer);
      slot.timer = window.setTimeout(() => {
        const live = slot.entry && slot.entry.sig !== slot.suppressedSig ? slot.entry : null;
        const payload = live && !settings.images ? Object.assign({}, live, { images: [] }) : live;
        rpc('publish', { sessionId, panel, entry: payload }).catch(() => {
          /* the next change publishes again */
        });
      }, PUBLISH_DELAY_MS);
    }

    /**
     * Panels call this with their current selection, or null when nothing is selected.
     * entry: { title, chip, sig, context, images?: [{ mediaType, data (base64), name, caption }] }
     */
    function publish(sessionId, panel, entry) {
      if (!sessionId || !/^[a-z][a-z0-9-]{0,30}$/.test(String(panel || ''))) return;
      const key = keyOf(sessionId, panel);
      let slot = slots.get(key);
      if (!slot) {
        if (!entry) return;
        slot = { entry: null, suppressedSig: null, timer: 0 };
        slots.set(key, slot);
      }
      const prevSig = slot.entry ? slot.entry.sig : null;
      slot.entry = entry || null;
      // A different selection is a new choice: an earlier × no longer applies.
      if (!entry || entry.sig !== prevSig) slot.suppressedSig = null;
      push(sessionId, panel);
      changed();
    }

    function suppress(sessionId, panel) {
      const slot = slots.get(keyOf(sessionId, panel));
      if (!slot || !slot.entry) return;
      slot.suppressedSig = slot.entry.sig;
      push(sessionId, panel);
      changed();
    }

    function visible(sessionId) {
      const out = [];
      for (const [key, slot] of slots) {
        if (!key.startsWith(sessionId + '\n') || !slot.entry || slot.entry.sig === slot.suppressedSig) continue;
        out.push(Object.assign({ panel: key.slice(sessionId.length + 1) }, slot.entry));
      }
      return out;
    }

    function useVisible(sessionId) {
      const [, setTick] = useState(0);
      useEffect(() => {
        const fn = () => setTick((n) => n + 1);
        listeners.add(fn);
        return () => listeners.delete(fn);
      }, []);
      return settings.enabled && sessionId ? visible(sessionId) : [];
    }

    // ------------------------------------------------------------ components
    function Row({ sessionId, t }) {
      const tr = t || ((k) => k);
      const items = useVisible(sessionId);
      if (!items.length) return null;
      return h(
        'div',
        { className: 'pc-row', 'data-panel-context': '' },
        h('style', null, CSS_TEXT),
        h('span', { className: 'pc-label' }, tr('row.label')),
        items.map((it) =>
          h(
            'span',
            {
              key: it.panel,
              className: 'pc-chip',
              'data-panel': it.panel,
              title: tr('row.title', { title: it.title }) + (it.images && it.images.length && settings.images ? ' · ' + tr('row.images', { n: it.images.length }) : ''),
            },
            h('span', { className: 'pc-chip-main' }, h('span', { className: 'pc-chip-title' }, it.title, ' ·'), h('span', { className: 'pc-chip-name' }, it.chip)),
            h(
              'button',
              { type: 'button', className: 'pc-chip-x', 'aria-label': tr('row.remove', { name: it.title + ' · ' + it.chip }), title: tr('row.remove', { name: it.title + ' · ' + it.chip }), onClick: () => suppress(sessionId, it.panel) },
              '×',
            ),
          ),
        ),
      );
    }

    function Section({ t }) {
      const tr = t || ((k) => k);
      const [value, setValue] = useState(settings);
      const [error, setError] = useState('');
      useEffect(() => {
        rpc('settings.get').then(
          (v) => {
            settings = v;
            setValue(v);
            changed();
          },
          () => setError(tr('error.route')),
        );
      }, []);
      const update = useCallback(
        (patch) => {
          rpc('settings.set', patch).then(
            (v) => {
              settings = v;
              setValue(v);
              setError('');
              changed();
              // Republish so the Host has the selection again (or without images).
              for (const key of slots.keys()) {
                const [sid, panel] = key.split('\n');
                push(sid, panel);
              }
            },
            () => setError(tr('error.route')),
          );
        },
        [tr],
      );
      return h(
        'div',
        { className: 'pc-section' },
        h('style', null, CSS_TEXT),
        h('h2', null, tr('section.title')),
        h('div', { className: 'pc-muted' }, tr('section.body')),
        h('label', { className: 'pc-check' }, h('input', { type: 'checkbox', checked: !!value.enabled, onChange: (e) => update({ enabled: e.target.checked }) }), tr('section.enabled')),
        h('label', { className: 'pc-check' }, h('input', { type: 'checkbox', checked: !!value.images, disabled: !value.enabled, onChange: (e) => update({ images: e.target.checked }) }), tr('section.images')),
        error ? h('div', { className: 'pc-error', role: 'alert' }, error) : null,
      );
    }

    function SectionIcon({ size }) {
      const s = size || 16;
      return h(
        'svg',
        { viewBox: '0 0 16 16', width: s, height: s, fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
        h('rect', { x: 1.5, y: 2.5, width: 8, height: 11, rx: 1.5 }),
        h('rect', { x: 11, y: 2.5, width: 3.5, height: 11, rx: 1 }),
        h('path', { d: 'M3.5 6h4M3.5 9h2.5' }),
      );
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => {
          const disposers = Object.entries({ en, ko, zh, ja }).map(([id, dict]) => ctx.locale.register(NS, id, dict));
          return () => disposers.forEach((d) => d());
        }, 'panel-context: dictionaries');
        // Panels may have loaded first and queued their selections.
        ctx.effect(() => {
          const api = { version: 1, publish, suppress, wantsImages: () => settings.enabled && settings.images };
          const queued = window.__dshPanelContextQueue;
          window.__dshPanelContext = api;
          if (queued && typeof queued.forEach === 'function') {
            queued.forEach((args) => publish(args[0], args[1], args[2]));
            queued.clear && queued.clear();
          }
          try {
            window.dispatchEvent(new CustomEvent('dsh:panel-context-ready'));
          } catch (_) {
            /* old browsers */
          }
          rpc('settings.get').then(
            (v) => {
              settings = v;
              changed();
            },
            () => {},
          );
          return () => {
            if (window.__dshPanelContext === api) delete window.__dshPanelContext;
            for (const slot of slots.values()) window.clearTimeout(slot.timer);
          };
        }, 'panel-context: client api');
        ctx.slots.inject('conversation.input.dock', () =>
          ctx.slots.register({ name: 'conversation.input.dock', id: 'panel-context', order: 20, locale: NS }, Row),
        );
        ctx.slots.inject('settings.section', () =>
          ctx.slots.register({ name: 'settings.section', id: SECTION_ID, order: 47, label: () => ctx.locale.bind(NS)('section.label'), locale: NS }, Section),
        );
        ctx.slots.inject('settings.section.icon', () => ctx.slots.register({ name: 'settings.section.icon', id: SECTION_ID }, SectionIcon));
      },
    };
  },
});
