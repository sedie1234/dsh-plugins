window.__ModuleLoader__.load({
  id: '@local/nano-banana',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useState, useEffect, useRef, useCallback } = React;

    const NS = 'nano-banana';
    const SECTION_ID = 'nano-banana';
    const RPC_PATH = 'x/nano-banana/rpc';

    const en = {
      'section.label': 'Nano Banana (Gemini)',
      'section.title': 'Nano Banana (Gemini)',
      'section.intro': "Image generation and editing with Google's Gemini image models. Calls are billed to your Google API key. The key stays on this computer; the agent never sees it.",
      'key.title': 'Google API key',
      'key.set': 'Key stored',
      'key.unset': 'No key yet',
      'key.placeholder': 'Paste a key from Google AI Studio',
      'key.save': 'Save key',
      'key.replace': 'Replace key',
      'key.remove': 'Remove',
      'key.removeConfirm': 'Remove the stored Google API key?',
      'key.test': 'Test',
      'key.testing': 'Testing…',
      'key.hint': 'Get a key at aistudio.google.com/apikey. Some models (Nano Banana 3) need billing enabled on the key.',
      'key.file': 'The key is kept in a private file because the credential store is not available.',
      'model.title': 'Defaults',
      'model.label': 'Model',
      'model.size': 'Size',
      'model.sizeDefault': 'Model default (1K)',
      'model.save': 'Save',
      'model.saved': 'Saved',
      'model.available': 'Available to this key (from the last test)',
      'error.route': 'The Nano Banana plugin on the Host did not answer. Reload the page or check that the plugin is enabled.',
      'error.generic': 'Something went wrong: {message}',
      loading: 'Loading…',
    };
    const ko = {
      'section.label': 'Nano Banana (Gemini)',
      'section.title': 'Nano Banana (Gemini)',
      'section.intro': 'Google Gemini 이미지 모델로 이미지를 만들고 고쳐요. 호출 비용은 내 Google API 키로 청구돼요. 키는 이 컴퓨터에만 저장되고 에이전트에게는 보이지 않아요.',
      'key.title': 'Google API 키',
      'key.set': '키 저장됨',
      'key.unset': '아직 키가 없어요',
      'key.placeholder': 'Google AI Studio에서 받은 키를 붙여 넣으세요',
      'key.save': '키 저장',
      'key.replace': '키 바꾸기',
      'key.remove': '삭제',
      'key.removeConfirm': '저장된 Google API 키를 삭제할까요?',
      'key.test': '확인',
      'key.testing': '확인하는 중…',
      'key.hint': 'aistudio.google.com/apikey에서 키를 받을 수 있어요. 일부 모델(Nano Banana 3)은 키에 결제를 켜야 써요.',
      'key.file': '자격 증명 저장소를 쓸 수 없어서 키를 이 컴퓨터의 비공개 파일에 보관해요.',
      'model.title': '기본값',
      'model.label': '모델',
      'model.size': '크기',
      'model.sizeDefault': '모델 기본값 (1K)',
      'model.save': '저장',
      'model.saved': '저장했어요',
      'model.available': '이 키로 쓸 수 있는 모델 (마지막 확인 기준)',
      'error.route': 'Nano Banana 플러그인이 응답하지 않아요. 페이지를 새로고침하거나 플러그인이 켜져 있는지 확인하세요.',
      'error.generic': '문제가 생겼어요: {message}',
      loading: '불러오는 중…',
    };

    let boundT = null;
    const pickT = (t) => t || boundT || ((key) => key);
    const errText = (e) => (e && e.message ? e.message : String(e));

    let workingBase = null;
    function bases() {
      const list = [];
      if (workingBase) list.push(workingBase);
      for (const b of [new URL('./', document.baseURI).href, new URL('/', window.location.href).href]) if (!list.includes(b)) list.push(b);
      return list;
    }
    async function rpc(method, args) {
      const init = { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', 'x-dsh-nano-banana': '1' }, body: JSON.stringify({ method, args: args || {} }) };
      let lastStatus = 0;
      for (const base of bases()) {
        let response;
        try {
          response = await fetch(new URL(RPC_PATH, base).href, init);
        } catch (_) {
          continue;
        }
        lastStatus = response.status;
        let json = null;
        try {
          json = await response.json();
        } catch (_) {
          json = null;
        }
        if (!json || typeof json.ok !== 'boolean') continue;
        workingBase = base;
        if (json.ok) return json.value;
        const error = new Error(json.error && json.error.message ? json.error.message : 'error');
        error.code = json.error && json.error.code;
        throw error;
      }
      const error = new Error('HTTP ' + lastStatus);
      error.code = 'route';
      throw error;
    }

    const CSS_TEXT = `
.nb-page{display:flex;flex-direction:column;gap:20px;max-width:760px;color:var(--dsw-alias-label-primary);font-size:13px;line-height:1.5}
.nb-title{font-size:16px;font-weight:600;margin:0}
.nb-sub{font-size:13px;font-weight:600;margin:0}
.nb-muted{color:var(--dsw-alias-label-secondary)}
.nb-card{display:flex;flex-direction:column;gap:10px;padding:12px 16px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1)}
.nb-line{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.nb-grow{flex:1}
.nb-btn{flex:none;height:28px;padding:0 12px;border:none;border-radius:var(--dsw-radius-sm,6px);background:transparent;box-shadow:inset 0 0 0 .5px var(--dsw-alias-border-l3,var(--dsw-alias-border-l2));color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;cursor:pointer;white-space:nowrap}
.nb-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,var(--dsw-alias-bg-layer-2))}
.nb-btn:disabled{opacity:.4;cursor:not-allowed}
.nb-primary{box-shadow:none;background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-foreground)}
.nb-primary:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover,var(--dsw-alias-button-primary-fill))}
.nb-danger{color:var(--dsw-alias-state-error-primary)}
.nb-input,.nb-select{flex:1;min-width:180px;height:32px;box-sizing:border-box;padding:0 8px;border:.5px solid var(--dsw-alias-border-l4,var(--dsw-alias-border-l2));border-radius:var(--dsw-radius-md,6px);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit}
.nb-input:focus,.nb-select:focus{outline:none;border-color:var(--dsw-alias-state-business-primary)}
.nb-chip{padding:1px 8px;border-radius:999px;background:var(--dsw-alias-bg-layer-2);font-size:12px}
.nb-ok{color:var(--dsw-alias-state-success-primary)}
.nb-warn{color:var(--dsw-alias-state-warn-primary)}
.nb-error{border:1px solid var(--dsw-alias-state-error-primary);border-radius:8px;padding:8px 10px;color:var(--dsw-alias-state-error-primary);white-space:pre-wrap;overflow-wrap:anywhere}
.nb-result{border-radius:8px;padding:8px 10px;background:var(--dsw-alias-bg-layer-2);white-space:pre-wrap;overflow-wrap:anywhere}
`;

    function Glyph({ size }) {
      const s = size || 16;
      return h(
        'svg',
        { width: s, height: s, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
        h('rect', { x: 3, y: 4, width: 18, height: 16, rx: 3 }),
        h('path', { d: 'M3 16l5-5 4 4 3-3 6 6' }),
        h('path', { d: 'M15.5 7.5c1.2 0 2 .8 2 2' }),
      );
    }

    function Section({ t }) {
      const tr = pickT(t);
      const trRef = useRef(tr);
      trRef.current = tr;
      const [state, setState] = useState(null);
      const [error, setError] = useState(null);
      const [busy, setBusy] = useState(false);
      const [key, setKey] = useState('');
      const [model, setModel] = useState('');
      const [size, setSize] = useState('');
      const [saved, setSaved] = useState(false);
      const [test, setTest] = useState(null);
      const alive = useRef(true);
      const accept = (next) => {
        if (!alive.current || !next) return;
        setState(next);
        setModel(next.defaultModel);
        setSize(next.defaultSize || '');
      };
      const run = useCallback(async (fn) => {
        setBusy(true);
        setError(null);
        try {
          accept(await fn());
          return true;
        } catch (e) {
          if (alive.current) setError(e && e.code === 'route' ? trRef.current('error.route') : trRef.current('error.generic', { message: errText(e) }));
          return false;
        } finally {
          if (alive.current) setBusy(false);
        }
      }, []);
      useEffect(() => {
        alive.current = true;
        run(() => rpc('state.get'));
        return () => {
          alive.current = false;
        };
      }, [run]);

      const saveKey = async (e) => {
        e.preventDefault();
        const ok = await run(() => rpc('key.set', { key }));
        if (ok) {
          setKey('');
          setTest(null);
        }
      };
      const doTest = async () => {
        setTest({ pending: true });
        try {
          const r = await rpc('key.test');
          if (!alive.current) return;
          setTest({ ok: r.ok, text: r.text });
          accept(r.state);
        } catch (e) {
          if (alive.current) setTest({ ok: false, text: errText(e) });
        }
      };
      const saveDefaults = async (e) => {
        e.preventDefault();
        const ok = await run(() => rpc('settings.update', { defaultModel: model, defaultSize: size }));
        if (ok) {
          setSaved(true);
          window.setTimeout(() => alive.current && setSaved(false), 1500);
        }
      };

      const offered = state ? state.offered : [];
      const label = (id) => {
        const m = state && state.models.find((x) => x.id === id);
        return m ? `${m.label} — ${id}` : id;
      };
      return h(
        'div',
        { className: 'nb-page' },
        h('style', null, CSS_TEXT),
        h('div', null, h('h2', { className: 'nb-title' }, tr('section.title')), h('div', { className: 'nb-muted', style: { marginTop: 4 } }, tr('section.intro'))),
        error ? h('div', { className: 'nb-error', role: 'alert' }, error) : null,
        !state
          ? h('div', { className: 'nb-muted', role: 'status' }, tr('loading'))
          : h(
              React.Fragment,
              null,
              h(
                'form',
                { className: 'nb-card', onSubmit: saveKey },
                h('div', { className: 'nb-line' }, h('span', { className: 'nb-sub nb-grow' }, tr('key.title')), h('span', { className: 'nb-chip ' + (state.hasKey ? 'nb-ok' : 'nb-warn') }, state.hasKey ? tr('key.set') : tr('key.unset'))),
                h(
                  'div',
                  { className: 'nb-line' },
                  h('input', { className: 'nb-input', type: 'password', autoComplete: 'new-password', spellCheck: false, 'aria-label': tr('key.title'), placeholder: tr('key.placeholder'), value: key, onChange: (e) => setKey(e.target.value) }),
                  h('button', { type: 'submit', className: 'nb-btn nb-primary', disabled: busy || !key.trim() }, state.hasKey ? tr('key.replace') : tr('key.save')),
                  h('button', { type: 'button', className: 'nb-btn', disabled: busy || !state.hasKey || (test && test.pending), onClick: doTest }, test && test.pending ? tr('key.testing') : tr('key.test')),
                  state.hasKey ? h('button', { type: 'button', className: 'nb-btn nb-danger', disabled: busy, onClick: () => window.confirm(tr('key.removeConfirm')) && run(() => rpc('key.remove')) }, tr('key.remove')) : null,
                ),
                h('div', { className: 'nb-muted' }, tr('key.hint')),
                state.backend === 'file' ? h('div', { className: 'nb-muted' }, tr('key.file')) : null,
                test && !test.pending ? h('div', { className: test.ok ? 'nb-result' : 'nb-error', role: 'status' }, test.text) : null,
              ),
              h(
                'form',
                { className: 'nb-card', onSubmit: saveDefaults },
                h('div', { className: 'nb-sub' }, tr('model.title')),
                h(
                  'div',
                  { className: 'nb-line' },
                  h('label', { className: 'nb-muted', htmlFor: 'nb-model' }, tr('model.label')),
                  h('select', { id: 'nb-model', className: 'nb-select', value: model, onChange: (e) => setModel(e.target.value) }, offered.map((id) => h('option', { key: id, value: id }, label(id)))),
                ),
                h(
                  'div',
                  { className: 'nb-line' },
                  h('label', { className: 'nb-muted', htmlFor: 'nb-size' }, tr('model.size')),
                  h('select', { id: 'nb-size', className: 'nb-select', value: size, onChange: (e) => setSize(e.target.value) }, h('option', { value: '' }, tr('model.sizeDefault')), ['1K', '2K', '4K', '8K'].map((s) => h('option', { key: s, value: s }, s))),
                  h('button', { type: 'submit', className: 'nb-btn', disabled: busy || (model === state.defaultModel && size === (state.defaultSize || '')) }, saved ? tr('model.saved') : tr('model.save')),
                ),
                state.knownModels && state.knownModels.length ? h('div', { className: 'nb-muted' }, tr('model.available') + ': ' + state.knownModels.join(', ')) : null,
              ),
            ),
      );
    }

    function SectionIcon({ size }) {
      return h(Glyph, { size: size || 16 });
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => {
          const disposers = Object.entries({ en, ko }).map(([id, dict]) => ctx.locale.register(NS, id, dict));
          return () => disposers.forEach((dispose) => dispose());
        }, 'nano-banana: dictionaries');
        boundT = ctx.locale.bind(NS);
        ctx.effect(() => () => {
          boundT = null;
        }, 'nano-banana: bound locale');
        ctx.slots.inject('settings.section', () =>
          ctx.slots.register({ name: 'settings.section', id: SECTION_ID, order: 48, label: () => (boundT ? boundT('section.label') : 'Nano Banana (Gemini)'), locale: NS }, Section),
        );
        ctx.slots.inject('settings.section.icon', () => ctx.slots.register({ name: 'settings.section.icon', id: SECTION_ID }, SectionIcon));
      },
    };
  },
});
