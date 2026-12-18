window.__ModuleLoader__.load({
  id: '@local/codex-harness',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useState, useEffect, useRef, useCallback } = React;

    const NS = 'codex-harness';
    const SECTION_ID = 'codex-harness';
    const RPC_PATH = 'x/codex-harness/rpc';

    const en = {
      'section.label': 'Codex harness',
      'section.title': 'Codex harness',
      'section.intro': 'Run a conversation on the genuine Codex harness: choose a model under "Codex harness" in the model picker. Codex uses its own account, separate from other providers.',
      'account.title': 'Account',
      'account.loading': 'Checking the Codex account…',
      'account.signedOut': 'Not signed in',
      'account.signedIn': 'Signed in as {who}',
      'account.signedInPlain': 'Signed in',
      'account.plan': '{plan} plan',
      'account.apiKey': 'API key',
      'account.shared': 'The sign-in is shared with the Codex CLI on this computer.',
      'account.logout': 'Sign out',
      'account.logoutConfirm': 'Sign out of Codex? The Codex CLI on this computer is signed out too.',
      'login.chatgpt': 'Sign in with ChatGPT',
      'login.device': 'Use a device code',
      'login.apiKey': 'Use an API key',
      'login.apiKeyPlaceholder': 'sk-…',
      'login.apiKeySave': 'Sign in',
      'login.open': 'A sign-in page opened in your browser. If it did not, open this link:',
      'login.copy': 'Copy',
      'login.copied': 'Copied',
      'login.deviceStep': 'Open this page and enter the code:',
      'login.waiting': 'Waiting for the sign-in to finish…',
      'login.cancel': 'Cancel',
      'login.failed': 'Sign-in failed: {message}',
      'cli.title': 'Codex CLI',
      'cli.version': 'Version {version}',
      'cli.state.ready': 'Running',
      'cli.state.starting': 'Starting…',
      'cli.state.stopped': 'Stopped',
      'cli.state.error': 'Not running: {message}',
      'cli.restart': 'Restart',
      'cli.restarting': 'Restarting…',
      'models.title': 'Models',
      'models.none': 'Sign in to see the models of your Codex plan.',
      'error.route': 'The Codex harness plugin on the Host did not answer. Reload the page or check that the plugin is enabled.',
      'error.generic': 'Something went wrong: {message}',
    };
    const ko = {
      'section.label': 'Codex 하네스',
      'section.title': 'Codex 하네스',
      'section.intro': '대화를 진짜 Codex 하네스로 진행해요. 모델 선택에서 "Codex harness" 아래의 모델을 고르면 돼요. Codex는 다른 제공자와 별개인 자체 계정을 써요.',
      'account.title': '계정',
      'account.loading': 'Codex 계정을 확인하는 중…',
      'account.signedOut': '로그인하지 않았어요',
      'account.signedIn': '{who} 계정으로 로그인했어요',
      'account.signedInPlain': '로그인했어요',
      'account.plan': '{plan} 플랜',
      'account.apiKey': 'API 키',
      'account.shared': '이 로그인은 이 컴퓨터의 Codex CLI와 함께 써요.',
      'account.logout': '로그아웃',
      'account.logoutConfirm': 'Codex에서 로그아웃할까요? 이 컴퓨터의 Codex CLI도 함께 로그아웃돼요.',
      'login.chatgpt': 'ChatGPT로 로그인',
      'login.device': '기기 코드 사용',
      'login.apiKey': 'API 키 사용',
      'login.apiKeyPlaceholder': 'sk-…',
      'login.apiKeySave': '로그인',
      'login.open': '브라우저에 로그인 페이지가 열렸어요. 열리지 않았으면 이 링크를 여세요:',
      'login.copy': '복사',
      'login.copied': '복사했어요',
      'login.deviceStep': '이 페이지를 열고 코드를 입력하세요:',
      'login.waiting': '로그인이 끝나기를 기다리는 중…',
      'login.cancel': '취소',
      'login.failed': '로그인하지 못했어요: {message}',
      'cli.title': 'Codex CLI',
      'cli.version': '버전 {version}',
      'cli.state.ready': '실행 중',
      'cli.state.starting': '시작하는 중…',
      'cli.state.stopped': '중지됨',
      'cli.state.error': '실행되지 않아요: {message}',
      'cli.restart': '다시 시작',
      'cli.restarting': '다시 시작하는 중…',
      'models.title': '모델',
      'models.none': '로그인하면 Codex 플랜의 모델이 보여요.',
      'error.route': 'Host의 Codex 하네스 플러그인이 응답하지 않아요. 페이지를 새로고침하거나 플러그인이 켜져 있는지 확인하세요.',
      'error.generic': '문제가 생겼어요: {message}',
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
      const init = {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json', 'x-dsh-codex-harness': '1' },
        body: JSON.stringify({ method, args: args || {} }),
      };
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
.chx-page{display:flex;flex-direction:column;gap:20px;max-width:720px;color:var(--dsw-alias-label-primary);font-size:13px;line-height:1.5}
.chx-title{font-size:16px;font-weight:600;margin:0}
.chx-muted{color:var(--dsw-alias-label-secondary)}
.chx-card{border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1)}
.chx-row{display:flex;gap:16px;align-items:flex-start;padding:14px 16px}
.chx-row + .chx-row{border-top:1px solid var(--dsw-alias-border-l1)}
.chx-row-label{flex:none;width:112px;font-weight:600}
.chx-row-body{flex:1;min-width:0;display:flex;flex-direction:column;gap:8px}
.chx-line{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.chx-grow{flex:1;min-width:0;overflow-wrap:anywhere}
.chx-btn{flex:none;height:28px;padding:0 12px;border:1px solid var(--dsw-alias-border-l2);border-radius:6px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;cursor:pointer;white-space:nowrap}
.chx-btn:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2)}
.chx-btn:disabled{opacity:.5;cursor:default}
.chx-btn-accent{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary)}
.chx-btn:focus-visible,.chx-link:focus-visible,.chx-input:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.chx-link{color:var(--dsw-alias-brand-primary);overflow-wrap:anywhere;text-decoration:none}
.chx-link:hover{text-decoration:underline}
.chx-input{flex:1;min-width:140px;height:28px;box-sizing:border-box;padding:0 8px;border:1px solid var(--dsw-alias-border-l2);border-radius:6px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font:inherit}
.chx-code{align-self:flex-start;font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:18px;letter-spacing:2px;padding:4px 12px;border-radius:6px;background:var(--dsw-alias-bg-layer-2)}
.chx-error{border:1px solid var(--dsw-alias-state-error-primary);border-radius:8px;padding:8px 10px;color:var(--dsw-alias-state-error-primary);overflow-wrap:anywhere}
.chx-dot{flex:none;width:8px;height:8px;border-radius:50%;background:var(--dsw-alias-state-idle-primary)}
.chx-dot-ok{background:var(--dsw-alias-state-success-primary)}
.chx-dot-warn{background:var(--dsw-alias-state-warn-primary)}
.chx-dot-bad{background:var(--dsw-alias-state-error-primary)}
.chx-chip{padding:2px 8px;border-radius:999px;background:var(--dsw-alias-bg-layer-2);font-size:12px;font-family:ui-monospace,SFMono-Regular,Consolas,monospace}
.chx-bar{height:2px;border-radius:2px;overflow:hidden;background:var(--dsw-alias-bg-layer-2)}
.chx-bar::after{content:'';display:block;height:100%;width:35%;background:var(--dsw-alias-brand-primary);animation:chx-slide 1.2s ease-in-out infinite}
@keyframes chx-slide{0%{transform:translateX(-100%)}100%{transform:translateX(300%)}}
@media (prefers-reduced-motion:reduce){.chx-bar::after{animation:none;width:100%;opacity:.5}}
@media (max-width:560px){.chx-row{flex-direction:column;gap:6px}.chx-row-label{width:auto}}
`;

    function Glyph({ size }) {
      const s = size || 16;
      return h(
        'svg',
        { width: s, height: s, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
        h('rect', { x: 3, y: 4, width: 18, height: 16, rx: 3 }),
        h('path', { d: 'M7.5 9.5l3 2.5-3 2.5' }),
        h('path', { d: 'M12.5 15h4' }),
      );
    }

    function Login({ status, tr, busy, run }) {
      const [showKey, setShowKey] = useState(false);
      const [apiKey, setApiKey] = useState('');
      const [copied, setCopied] = useState(false);
      const login = status.login;
      const copy = async (text) => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1500);
        } catch (_) {
          /* clipboard unavailable */
        }
      };
      const start = (mode) =>
        run(async () => {
          const next = await rpc('login', { mode, apiKey: mode === 'apiKey' ? apiKey : undefined });
          if (mode === 'apiKey') setApiKey('');
          if (next && next.login && next.login.authUrl) {
            try {
              window.open(next.login.authUrl, '_blank', 'noopener');
            } catch (_) {
              /* the link below still works */
            }
          }
          return next;
        });
      const cancel = () => run(() => rpc('cancelLogin'));
      if (login && (login.authUrl || login.userCode)) {
        return h(
          React.Fragment,
          null,
          login.error ? h('div', { className: 'chx-error', role: 'alert' }, tr('login.failed', { message: login.error })) : null,
          login.authUrl
            ? h(React.Fragment, null, h('div', null, tr('login.open')), h('a', { className: 'chx-link', href: login.authUrl, target: '_blank', rel: 'noopener noreferrer' }, login.authUrl.slice(0, 96) + (login.authUrl.length > 96 ? '…' : '')))
            : h(React.Fragment, null, h('div', null, tr('login.deviceStep')), h('a', { className: 'chx-link', href: login.verificationUrl, target: '_blank', rel: 'noopener noreferrer' }, login.verificationUrl), h('div', { className: 'chx-code' }, login.userCode)),
          h(
            'div',
            { className: 'chx-line' },
            h('button', { type: 'button', className: 'chx-btn', onClick: () => copy(login.authUrl || login.userCode) }, copied ? tr('login.copied') : tr('login.copy')),
            h('button', { type: 'button', className: 'chx-btn', disabled: busy, onClick: cancel }, tr('login.cancel')),
          ),
          h('div', { className: 'chx-muted', role: 'status' }, tr('login.waiting')),
          h('div', { className: 'chx-bar', 'aria-hidden': true }),
        );
      }
      return h(
        React.Fragment,
        null,
        login && login.error ? h('div', { className: 'chx-error', role: 'alert' }, tr('login.failed', { message: login.error })) : null,
        h(
          'div',
          { className: 'chx-line' },
          h('button', { type: 'button', className: 'chx-btn chx-btn-accent', disabled: busy, onClick: () => start('chatgpt') }, tr('login.chatgpt')),
          h('button', { type: 'button', className: 'chx-btn', disabled: busy, onClick: () => start('device') }, tr('login.device')),
          showKey ? null : h('button', { type: 'button', className: 'chx-btn', disabled: busy, onClick: () => setShowKey(true) }, tr('login.apiKey')),
        ),
        showKey
          ? h(
              'form',
              { className: 'chx-line', onSubmit: (e) => { e.preventDefault(); if (apiKey.trim()) start('apiKey'); } },
              h('input', { className: 'chx-input', type: 'password', autoComplete: 'off', 'aria-label': tr('login.apiKey'), placeholder: tr('login.apiKeyPlaceholder'), value: apiKey, onChange: (e) => setApiKey(e.target.value) }),
              h('button', { type: 'submit', className: 'chx-btn', disabled: busy || !apiKey.trim() }, tr('login.apiKeySave')),
            )
          : null,
      );
    }

    function Section({ t }) {
      const tr = pickT(t);
      // The translator's identity may change between renders; callbacks read it through a ref so effects stay stable.
      const trRef = useRef(tr);
      trRef.current = tr;
      const [status, setStatus] = useState(null);
      const [error, setError] = useState(null);
      const [busy, setBusy] = useState(false);
      const [restarting, setRestarting] = useState(false);
      const alive = useRef(true);
      const explain = (e) => (e && e.code === 'route' ? trRef.current('error.route') : trRef.current('error.generic', { message: errText(e) }));
      const load = useCallback(async (refresh) => {
        try {
          const next = await rpc('status', { refresh: !!refresh });
          if (!alive.current) return;
          setStatus(next);
          setError(null);
        } catch (e) {
          if (alive.current) setError(explain(e));
        }
      }, []);
      const run = useCallback(async (fn) => {
        setBusy(true);
        setError(null);
        try {
          const next = await fn();
          if (alive.current && next && next.server) setStatus(next);
        } catch (e) {
          if (alive.current) setError(explain(e));
        } finally {
          if (alive.current) setBusy(false);
        }
      }, []);
      useEffect(() => {
        alive.current = true;
        load(true);
        return () => {
          alive.current = false;
        };
      }, [load]);
      const pending = !!(status && status.login && (status.login.authUrl || status.login.userCode));
      const starting = !!(status && status.server && status.server.state === 'starting');
      useEffect(() => {
        const timer = window.setInterval(() => load(pending), pending || starting ? 2000 : 20000);
        return () => window.clearInterval(timer);
      }, [load, pending, starting]);

      const server = (status && status.server) || { state: 'stopped', error: null };
      const account = status && status.account;
      const who = account && account.email ? account.email : null;
      const stateText = server.state === 'ready' ? tr('cli.state.ready') : server.state === 'starting' ? tr('cli.state.starting') : server.state === 'error' ? tr('cli.state.error', { message: server.error || '' }) : tr('cli.state.stopped');
      const dot = server.state === 'ready' ? 'chx-dot chx-dot-ok' : server.state === 'starting' ? 'chx-dot chx-dot-warn' : server.state === 'error' ? 'chx-dot chx-dot-bad' : 'chx-dot';
      const restart = async () => {
        setRestarting(true);
        await run(() => rpc('restart'));
        if (alive.current) setRestarting(false);
      };
      const logout = () => {
        if (window.confirm(tr('account.logoutConfirm'))) run(() => rpc('logout'));
      };

      return h(
        'div',
        { className: 'chx-page' },
        h('style', null, CSS_TEXT),
        h('div', null, h('h2', { className: 'chx-title' }, tr('section.title')), h('div', { className: 'chx-muted', style: { marginTop: 4 } }, tr('section.intro'))),
        error ? h('div', { className: 'chx-error', role: 'alert' }, error) : null,
        h(
          'div',
          { className: 'chx-card' },
          h(
            'div',
            { className: 'chx-row' },
            h('div', { className: 'chx-row-label' }, tr('account.title')),
            h(
              'div',
              { className: 'chx-row-body' },
              !status
                ? h(React.Fragment, null, h('div', { className: 'chx-muted', role: 'status' }, tr('account.loading')), h('div', { className: 'chx-bar', 'aria-hidden': true }))
                : account
                  ? h(
                      React.Fragment,
                      null,
                      h(
                        'div',
                        { className: 'chx-line' },
                        h('span', { className: 'chx-dot chx-dot-ok', 'aria-hidden': true }),
                        h('span', { className: 'chx-grow' }, who ? tr('account.signedIn', { who }) : tr('account.signedInPlain')),
                        account.type === 'apiKey' ? h('span', { className: 'chx-chip' }, tr('account.apiKey')) : account.plan ? h('span', { className: 'chx-chip' }, tr('account.plan', { plan: account.plan })) : null,
                        h('button', { type: 'button', className: 'chx-btn', disabled: busy, onClick: logout }, tr('account.logout')),
                      ),
                      h('div', { className: 'chx-muted' }, tr('account.shared')),
                    )
                  : h(
                      React.Fragment,
                      null,
                      h('div', { className: 'chx-line' }, h('span', { className: 'chx-dot', 'aria-hidden': true }), h('span', { className: 'chx-grow' }, tr('account.signedOut'))),
                      status.error ? h('div', { className: 'chx-error', role: 'alert' }, status.error) : null,
                      h(Login, { status, tr, busy, run }),
                      h('div', { className: 'chx-muted' }, tr('account.shared')),
                    ),
            ),
          ),
          h(
            'div',
            { className: 'chx-row' },
            h('div', { className: 'chx-row-label' }, tr('cli.title')),
            h(
              'div',
              { className: 'chx-row-body' },
              h(
                'div',
                { className: 'chx-line' },
                h('span', { className: dot, 'aria-hidden': true }),
                h('span', { className: 'chx-grow', role: 'status' }, restarting ? tr('cli.restarting') : stateText),
                status && status.version ? h('span', { className: 'chx-chip' }, tr('cli.version', { version: status.version })) : null,
                h('button', { type: 'button', className: 'chx-btn', disabled: busy || !status, onClick: restart }, tr('cli.restart')),
              ),
              restarting || starting ? h('div', { className: 'chx-bar', 'aria-hidden': true }) : null,
            ),
          ),
          h(
            'div',
            { className: 'chx-row' },
            h('div', { className: 'chx-row-label' }, tr('models.title')),
            h(
              'div',
              { className: 'chx-row-body' },
              status && status.models && status.models.length
                ? h('div', { className: 'chx-line' }, status.models.map((id) => h('span', { key: id, className: 'chx-chip' }, id)))
                : h('div', { className: 'chx-muted' }, tr('models.none')),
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
        }, 'codex-harness: dictionaries');
        boundT = ctx.locale.bind(NS);
        ctx.effect(() => () => {
          boundT = null;
        }, 'codex-harness: bound locale');
        ctx.slots.inject('settings.section', () =>
          ctx.slots.register({ name: 'settings.section', id: SECTION_ID, order: 45, label: () => (boundT ? boundT('section.label') : 'Codex harness'), locale: NS }, Section),
        );
        ctx.slots.inject('settings.section.icon', () => ctx.slots.register({ name: 'settings.section.icon', id: SECTION_ID }, SectionIcon));
      },
    };
  },
});
