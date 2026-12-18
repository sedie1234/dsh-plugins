window.__ModuleLoader__.load({
  id: '@local/gitea-git',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useState, useEffect, useRef, useCallback } = React;

    const NS = 'gitea-git';
    const SECTION_ID = 'gitea-git';
    const RPC_PATH = 'x/gitea-git/rpc';

    const en = {
      'section.label': 'Git server (Gitea)',
      'section.title': 'Git server (Gitea)',
      'section.intro': 'Connection profiles the agent uses to create, clone, pull and push repositories on your Gitea server. Tokens and passwords stay on this computer; the agent never sees them.',
      'server.title': 'Default server',
      'server.hint': 'Server URL that new profiles start with.',
      'server.save': 'Save',
      'server.saved': 'Saved',
      'profiles.title': 'Profiles',
      'profiles.empty': 'No profiles yet.',
      'profiles.add': 'Add profile',
      'profile.default': 'Default',
      'profile.makeDefault': 'Make default',
      'profile.edit': 'Edit',
      'profile.delete': 'Delete',
      'profile.deleteConfirm': 'Delete the profile "{name}" and its stored secret?',
      'profile.test': 'Test connection',
      'profile.testing': 'Testing…',
      'profile.noSecret': 'No secret stored',
      'profile.secretStored': 'Secret stored',
      'profile.user': 'User {name}',
      'profile.author': 'Author {name}',
      'form.name': 'Name',
      'form.url': 'Server URL',
      'form.apiUrl': 'API URL',
      'form.apiUrlHint': 'Leave empty to use {url}/api/v1.',
      'form.username': 'User name',
      'form.authorName': 'Commit author name',
      'form.authorEmail': 'Commit author e-mail',
      'form.auth': 'Sign-in',
      'form.auth.token': 'Access token',
      'form.auth.basic': 'Password',
      'form.secret.token': 'Access token',
      'form.secret.basic': 'Password',
      'form.secretKeep': 'Leave empty to keep the stored one',
      'form.secretClear': 'Remove the stored secret',
      'form.note': 'Note',
      'form.default': 'Use as the default profile',
      'form.save': 'Save',
      'form.cancel': 'Cancel',
      'form.addTitle': 'New profile',
      'form.editTitle': 'Edit {name}',
      'error.route': 'The Git server plugin on the Host did not answer. Reload the page or check that the plugin is enabled.',
      'error.generic': 'Something went wrong: {message}',
      'loading': 'Loading…',
      'backend.file': 'Secrets are kept in a private file because the credential store is not available.',
    };
    const ko = {
      'section.label': 'Git 서버 (Gitea)',
      'section.title': 'Git 서버 (Gitea)',
      'section.intro': '에이전트가 Gitea 서버에서 저장소를 만들고, clone·pull·push할 때 쓰는 접속 정보예요. 토큰과 비밀번호는 이 컴퓨터에만 저장되고 에이전트에게는 보이지 않아요.',
      'server.title': '기본 서버',
      'server.hint': '새 접속 정보를 만들 때 처음 채워지는 서버 주소예요.',
      'server.save': '저장',
      'server.saved': '저장했어요',
      'profiles.title': '접속 정보',
      'profiles.empty': '아직 접속 정보가 없어요.',
      'profiles.add': '접속 정보 추가',
      'profile.default': '기본',
      'profile.makeDefault': '기본으로 사용',
      'profile.edit': '편집',
      'profile.delete': '삭제',
      'profile.deleteConfirm': '"{name}" 접속 정보와 저장된 비밀 값을 삭제할까요?',
      'profile.test': '연결 확인',
      'profile.testing': '확인하는 중…',
      'profile.noSecret': '비밀 값 없음',
      'profile.secretStored': '비밀 값 저장됨',
      'profile.user': '사용자 {name}',
      'profile.author': '작성자 {name}',
      'form.name': '이름',
      'form.url': '서버 주소',
      'form.apiUrl': 'API 주소',
      'form.apiUrlHint': '비워 두면 {url}/api/v1을 써요.',
      'form.username': '사용자 이름',
      'form.authorName': '커밋 작성자 이름',
      'form.authorEmail': '커밋 작성자 이메일',
      'form.auth': '로그인 방식',
      'form.auth.token': '액세스 토큰',
      'form.auth.basic': '비밀번호',
      'form.secret.token': '액세스 토큰',
      'form.secret.basic': '비밀번호',
      'form.secretKeep': '비워 두면 저장된 값을 그대로 써요',
      'form.secretClear': '저장된 비밀 값 지우기',
      'form.note': '메모',
      'form.default': '기본 접속 정보로 사용',
      'form.save': '저장',
      'form.cancel': '취소',
      'form.addTitle': '새 접속 정보',
      'form.editTitle': '{name} 편집',
      'error.route': 'Host의 Git 서버 플러그인이 응답하지 않아요. 페이지를 새로고침하거나 플러그인이 켜져 있는지 확인하세요.',
      'error.generic': '문제가 생겼어요: {message}',
      'loading': '불러오는 중…',
      'backend.file': '자격 증명 저장소를 쓸 수 없어서 비밀 값을 비공개 파일에 보관해요.',
    };

    let boundT = null;
    const pickT = (t) => t || boundT || ((key) => key);
    const errText = (e) => (e && e.message ? e.message : String(e));

    let workingBase = null;
    function bases() {
      const list = [];
      if (workingBase) list.push(workingBase);
      const rel = new URL('./', document.baseURI).href;
      const root = new URL('/', window.location.href).href;
      for (const b of [rel, root]) if (!list.includes(b)) list.push(b);
      return list;
    }
    async function rpc(method, args) {
      const init = { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', 'x-dsh-gitea-git': '1' }, body: JSON.stringify({ method, args: args || {} }) };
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
.gg-page{display:flex;flex-direction:column;gap:20px;max-width:760px;color:var(--dsw-alias-label-primary);font-size:13px;line-height:1.5}
.gg-title{font-size:16px;font-weight:600;margin:0}
.gg-sub{font-size:13px;font-weight:600;margin:0}
.gg-muted{color:var(--dsw-alias-label-secondary)}
.gg-card{border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1)}
.gg-item{display:flex;flex-direction:column;gap:6px;padding:12px 16px}
.gg-item + .gg-item{border-top:1px solid var(--dsw-alias-border-l1)}
.gg-line{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.gg-grow{flex:1;min-width:0;overflow-wrap:anywhere}
.gg-name{font-weight:600}
.gg-btn{flex:none;height:28px;padding:0 12px;border:1px solid var(--dsw-alias-border-l2);border-radius:6px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;cursor:pointer;white-space:nowrap}
.gg-btn:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2)}
.gg-btn:disabled{opacity:.5;cursor:default}
.gg-btn-accent{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary)}
.gg-btn-danger{color:var(--dsw-alias-state-error-primary)}
.gg-btn:focus-visible,.gg-input:focus-visible,.gg-select:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.gg-input,.gg-select{flex:1;min-width:160px;height:28px;box-sizing:border-box;padding:0 8px;border:1px solid var(--dsw-alias-border-l2);border-radius:6px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font:inherit}
.gg-chip{padding:1px 8px;border-radius:999px;background:var(--dsw-alias-bg-layer-2);font-size:12px}
.gg-chip-ok{color:var(--dsw-alias-state-success-primary)}
.gg-chip-warn{color:var(--dsw-alias-state-warn-primary)}
.gg-error{border:1px solid var(--dsw-alias-state-error-primary);border-radius:8px;padding:8px 10px;color:var(--dsw-alias-state-error-primary);overflow-wrap:anywhere;white-space:pre-wrap}
.gg-result{border-radius:8px;padding:8px 10px;background:var(--dsw-alias-bg-layer-2);white-space:pre-wrap;overflow-wrap:anywhere}
.gg-form{display:grid;grid-template-columns:150px 1fr;gap:8px 12px;align-items:center;padding:14px 16px}
.gg-form label{color:var(--dsw-alias-label-secondary)}
.gg-form .gg-span{grid-column:1 / -1}
.gg-check{display:flex;gap:6px;align-items:center}
@media (max-width:560px){.gg-form{grid-template-columns:1fr}}
`;

    function Glyph({ size }) {
      const s = size || 16;
      return h(
        'svg',
        { width: s, height: s, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
        h('circle', { cx: 6, cy: 5.5, r: 2 }),
        h('circle', { cx: 6, cy: 18.5, r: 2 }),
        h('circle', { cx: 18, cy: 9, r: 2 }),
        h('path', { d: 'M6 7.5v9' }),
        h('path', { d: 'M18 11c0 3-3 4-7 4.5L6 16.5' }),
      );
    }

    const blank = (url) => ({ id: '', name: '', url: url || '', apiUrl: '', username: '', authorName: '', authorEmail: '', auth: 'token', note: '', secret: '', clearSecret: false, isDefault: false });

    function ProfileForm({ tr, initial, busy, onSave, onCancel }) {
      const [f, setF] = useState(initial);
      const set = (k) => (e) => setF((cur) => ({ ...cur, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
      const editing = !!initial.id;
      const field = (key, label, props) =>
        h(React.Fragment, { key }, h('label', { htmlFor: 'gg-' + key }, label), h('input', { id: 'gg-' + key, className: 'gg-input', value: f[key] || '', onChange: set(key), autoComplete: 'off', ...(props || {}) }));
      const submit = (e) => {
        e.preventDefault();
        const payload = { ...f };
        if (!payload.secret) delete payload.secret;
        if (!editing) delete payload.clearSecret;
        onSave(payload);
      };
      return h(
        'form',
        { className: 'gg-card gg-form', onSubmit: submit },
        h('div', { className: 'gg-span gg-sub' }, editing ? tr('form.editTitle', { name: initial.name }) : tr('form.addTitle')),
        field('name', tr('form.name'), { required: true }),
        field('url', tr('form.url'), { required: true, placeholder: 'http://host:3000' }),
        field('apiUrl', tr('form.apiUrl'), { placeholder: tr('form.apiUrlHint', { url: f.url || '…' }) }),
        field('username', tr('form.username')),
        field('authorName', tr('form.authorName')),
        field('authorEmail', tr('form.authorEmail'), { type: 'email' }),
        h('label', { htmlFor: 'gg-auth' }, tr('form.auth')),
        h(
          'select',
          { id: 'gg-auth', className: 'gg-select', value: f.auth, onChange: set('auth') },
          h('option', { value: 'token' }, tr('form.auth.token')),
          h('option', { value: 'basic' }, tr('form.auth.basic')),
        ),
        field('secret', tr(f.auth === 'basic' ? 'form.secret.basic' : 'form.secret.token'), { type: 'password', placeholder: editing ? tr('form.secretKeep') : '', autoComplete: 'new-password' }),
        editing ? h('label', { className: 'gg-span gg-check' }, h('input', { type: 'checkbox', checked: !!f.clearSecret, onChange: set('clearSecret') }), tr('form.secretClear')) : null,
        field('note', tr('form.note')),
        editing ? null : h('label', { className: 'gg-span gg-check' }, h('input', { type: 'checkbox', checked: !!f.isDefault, onChange: set('isDefault') }), tr('form.default')),
        h(
          'div',
          { className: 'gg-span gg-line' },
          h('button', { type: 'submit', className: 'gg-btn gg-btn-accent', disabled: busy || !f.name.trim() || !f.url.trim() }, tr('form.save')),
          h('button', { type: 'button', className: 'gg-btn', disabled: busy, onClick: onCancel }, tr('form.cancel')),
        ),
      );
    }

    function Section({ t }) {
      const tr = pickT(t);
      const trRef = useRef(tr);
      trRef.current = tr;
      const [state, setState] = useState(null);
      const [error, setError] = useState(null);
      const [busy, setBusy] = useState(false);
      const [form, setForm] = useState(null);
      const [serverUrl, setServerUrl] = useState('');
      const [savedUrl, setSavedUrl] = useState(false);
      const [tests, setTests] = useState({});
      const alive = useRef(true);
      const explain = (e) => (e && e.code === 'route' ? trRef.current('error.route') : trRef.current('error.generic', { message: errText(e) }));
      const accept = (next) => {
        if (!alive.current || !next) return;
        setState(next);
        if (next.settings) setServerUrl(next.settings.defaultServerUrl);
      };
      const run = useCallback(async (fn) => {
        setBusy(true);
        setError(null);
        try {
          const next = await fn();
          accept(next);
          return true;
        } catch (e) {
          if (alive.current) setError(explain(e));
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

      const save = async (payload) => {
        const ok = await run(() => (payload.id ? rpc('profiles.update', payload) : rpc('profiles.add', payload)));
        if (ok) setForm(null);
      };
      const remove = (p) => {
        if (window.confirm(tr('profile.deleteConfirm', { name: p.name }))) run(() => rpc('profiles.remove', { id: p.id }));
      };
      const test = async (p) => {
        setTests((cur) => ({ ...cur, [p.id]: { pending: true } }));
        try {
          const r = await rpc('profiles.test', { id: p.id });
          if (alive.current) setTests((cur) => ({ ...cur, [p.id]: { ok: r.ok, text: r.text } }));
        } catch (e) {
          if (alive.current) setTests((cur) => ({ ...cur, [p.id]: { ok: false, text: errText(e) } }));
        }
      };
      const saveUrl = async (e) => {
        e.preventDefault();
        const ok = await run(() => rpc('settings.setDefaultUrl', { url: serverUrl }));
        if (ok) {
          setSavedUrl(true);
          window.setTimeout(() => alive.current && setSavedUrl(false), 1500);
        }
      };

      const profiles = (state && state.profiles) || [];
      const defaultUrl = state && state.settings ? state.settings.defaultServerUrl : '';
      return h(
        'div',
        { className: 'gg-page' },
        h('style', null, CSS_TEXT),
        h('div', null, h('h2', { className: 'gg-title' }, tr('section.title')), h('div', { className: 'gg-muted', style: { marginTop: 4 } }, tr('section.intro'))),
        error ? h('div', { className: 'gg-error', role: 'alert' }, error) : null,
        !state
          ? h('div', { className: 'gg-muted', role: 'status' }, tr('loading'))
          : h(
              React.Fragment,
              null,
              h(
                'form',
                { className: 'gg-card gg-item', onSubmit: saveUrl },
                h('div', { className: 'gg-sub' }, tr('server.title')),
                h(
                  'div',
                  { className: 'gg-line' },
                  h('input', { className: 'gg-input', 'aria-label': tr('server.title'), value: serverUrl, onChange: (e) => setServerUrl(e.target.value) }),
                  h('button', { type: 'submit', className: 'gg-btn', disabled: busy || !serverUrl.trim() || serverUrl.trim() === defaultUrl }, savedUrl ? tr('server.saved') : tr('server.save')),
                ),
                h('div', { className: 'gg-muted' }, tr('server.hint')),
              ),
              state.settings && state.settings.secretBackend === 'file' ? h('div', { className: 'gg-muted' }, tr('backend.file')) : null,
              h(
                'div',
                { className: 'gg-line' },
                h('h3', { className: 'gg-sub gg-grow' }, tr('profiles.title')),
                form ? null : h('button', { type: 'button', className: 'gg-btn gg-btn-accent', disabled: busy, onClick: () => setForm(blank(defaultUrl)) }, tr('profiles.add')),
              ),
              form && !form.id ? h(ProfileForm, { tr, initial: form, busy, onSave: save, onCancel: () => setForm(null) }) : null,
              profiles.length === 0 && !form
                ? h('div', { className: 'gg-muted' }, tr('profiles.empty'))
                : h(
                    'div',
                    { className: 'gg-card' },
                    profiles.map((p) =>
                      form && form.id === p.id
                        ? h('div', { key: p.id, className: 'gg-item' }, h(ProfileForm, { tr, initial: { ...blank(''), ...p, apiUrl: p.apiUrlOverride ? p.apiUrl : '', secret: '', clearSecret: false }, busy, onSave: save, onCancel: () => setForm(null) }))
                        : h(
                            'div',
                            { key: p.id, className: 'gg-item' },
                            h(
                              'div',
                              { className: 'gg-line' },
                              h('span', { className: 'gg-name' }, p.name),
                              p.isDefault ? h('span', { className: 'gg-chip' }, tr('profile.default')) : null,
                              h('span', { className: 'gg-chip ' + (p.hasSecret ? 'gg-chip-ok' : 'gg-chip-warn') }, p.hasSecret ? tr('profile.secretStored') : tr('profile.noSecret')),
                              h('span', { className: 'gg-grow' }),
                              h('button', { type: 'button', className: 'gg-btn', disabled: busy || (tests[p.id] && tests[p.id].pending), onClick: () => test(p) }, tests[p.id] && tests[p.id].pending ? tr('profile.testing') : tr('profile.test')),
                              p.isDefault ? null : h('button', { type: 'button', className: 'gg-btn', disabled: busy, onClick: () => run(() => rpc('profiles.setDefault', { id: p.id })) }, tr('profile.makeDefault')),
                              h('button', { type: 'button', className: 'gg-btn', disabled: busy || !!form, onClick: () => setForm({ ...blank(''), ...p, apiUrl: p.apiUrlOverride ? p.apiUrl : '' }) }, tr('profile.edit')),
                              h('button', { type: 'button', className: 'gg-btn gg-btn-danger', disabled: busy, onClick: () => remove(p) }, tr('profile.delete')),
                            ),
                            h('div', { className: 'gg-muted' }, [p.url, p.username ? tr('profile.user', { name: p.username }) : '', p.authorName || p.authorEmail ? tr('profile.author', { name: `${p.authorName || ''} <${p.authorEmail || ''}>` }) : ''].filter(Boolean).join(' · ')),
                            p.note ? h('div', { className: 'gg-muted' }, p.note) : null,
                            tests[p.id] && !tests[p.id].pending ? h('div', { className: tests[p.id].ok ? 'gg-result' : 'gg-error', role: 'status' }, tests[p.id].text) : null,
                          ),
                    ),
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
        }, 'gitea-git: dictionaries');
        boundT = ctx.locale.bind(NS);
        ctx.effect(() => () => {
          boundT = null;
        }, 'gitea-git: bound locale');
        ctx.slots.inject('settings.section', () =>
          ctx.slots.register({ name: 'settings.section', id: SECTION_ID, order: 46, label: () => (boundT ? boundT('section.label') : 'Git server (Gitea)'), locale: NS }, Section),
        );
        ctx.slots.inject('settings.section.icon', () => ctx.slots.register({ name: 'settings.section.icon', id: SECTION_ID }, SectionIcon));
      },
    };
  },
});
