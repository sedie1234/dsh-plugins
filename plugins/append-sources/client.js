window.__ModuleLoader__.load({
  id: '@local/append-sources',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useState, useEffect, useCallback, useRef } = React;
    let ReactDOM = null;
    try {
      ReactDOM = require('react-dom');
    } catch (_) {
      ReactDOM = null;
    }

    const NS = 'append-sources';
    const TAB_ID = '@local/append-sources';
    const TAB_KIND = 'appendsources';
    const RPC_PATH = 'x/append-sources/rpc';
    const EVENTS_PATH = 'x/append-sources/events';
    const MAX_LINES = 5000;
    const IMAGE_TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp' };

    // ------------------------------------------------------------------ text
    const en = {
      'tab.title': 'Appended',
      'guide.title': 'Appended sources',
      'guide.description': 'Browse the folders, repositories and SSH paths appended to this session',
      'row.label': 'Appended {n}',
      'row.append': 'Append',
      'row.appendTitle': 'Append a reference source to this session',
      'row.remove': 'Remove {name} from this session',
      'row.open': 'Show {name} in the Appended tab',
      'menu.local': 'Local folder…',
      'menu.git': 'Git repository…',
      'menu.ssh': 'SSH path…',
      'menu.library': 'From library…',
      'kind.local': 'Local folder',
      'kind.git': 'Git repository',
      'kind.ssh': 'SSH path',
      'status.ready': 'Ready',
      'status.connected': 'Connected',
      'status.idle': 'Not connected yet',
      'status.connecting': 'Connecting…',
      'status.cloning': 'Cloning…',
      'status.missing': 'Missing',
      'status.error': 'Error',
      'field.name': 'Name',
      'field.nameHint': 'How you and the AI refer to this source. Leave blank to use the folder name.',
      'field.description': 'Description',
      'field.descriptionHint': 'What it is for, so the AI knows when to read it.',
      'field.default': 'Append to new sessions in this workspace',
      'action.append': 'Append',
      'action.cancel': 'Cancel',
      'action.close': 'Close',
      'action.save': 'Save',
      'action.edit': 'Edit',
      'action.delete': 'Delete',
      'action.retry': 'Retry',
      'action.remove': 'Remove from session',
      'local.title': 'Append a local folder',
      'local.path': 'Folder',
      'local.pathHint': 'Absolute path on this computer.',
      'local.browse': 'Browse…',
      'git.title': 'Append a git repository',
      'git.url': 'Repository address',
      'git.urlHint': 'Paste any address: the page you have open in the browser (a branch, folder or file), a clone URL, git@host:owner/repo, or owner/repo. It is cloned on this computer.',
      'git.ref': 'Branch, tag, or commit',
      'git.refHint': 'Only to override the address. Blank: the one in the address, or the default branch.',
      'git.subpath': 'Folder inside the repository',
      'git.subpathHint': 'Only to override the address. Blank: the folder in the address, or the whole repository.',
      'git.options': 'Options',
      'git.seen.checking': 'Reading the address…',
      'git.seen.server': 'Server',
      'git.seen.repo': 'Repository',
      'git.seen.ref': 'Branch',
      'git.seen.commit': 'commit',
      'git.seen.tag': 'tag',
      'git.seen.default': 'default ({branch})',
      'git.seen.defaultUnknown': 'default branch',
      'git.seen.folder': 'Folder',
      'git.seen.file': 'File',
      'git.seen.access': 'Access',
      'git.seen.profile': 'Gitea profile "{name}"',
      'git.seen.noProfile': 'without a profile (public, or what git already has)',
      'git.refresh': 'Fetch the latest commit',
      'git.fetched': 'Fetched {time}',
      'ssh.title': 'Append an SSH path',
      'ssh.host': 'Host',
      'ssh.noHosts': 'No hosts yet',
      'ssh.newHost': 'New host',
      'ssh.importConfig': 'Import from SSH config',
      'ssh.importTitle': 'Hosts in ~/.ssh/config',
      'ssh.importNone': 'No hosts found in ~/.ssh/config.',
      'ssh.importLegacy': 'Import {n} host(s) saved by the earlier Remote files plugin',
      'ssh.test': 'Test connection',
      'ssh.testOk': 'Connected. Home folder: {home}',
      'ssh.deleteConfirm': 'Delete {name}? Its saved password is removed too.',
      'ssh.root': 'Folder to append',
      'ssh.rootHint': 'The AI can read everything under this folder, and nothing outside it.',
      'ssh.up': 'Up',
      'ssh.go': 'Go',
      'ssh.connecting': 'Connecting to {name}…',
      'ssh.emptyDir': 'No subfolders here.',
      'ssh.pickHost': 'Choose a host to browse its folders.',
      'host.titleNew': 'New SSH host',
      'host.titleEdit': 'Edit {name}',
      'host.name': 'Name',
      'host.nameHint': 'Letters, digits, ".", "_", "-".',
      'host.host': 'Host',
      'host.port': 'Port',
      'host.username': 'User name',
      'host.auth': 'Sign-in',
      'host.password': 'Password',
      'host.key': 'Private key',
      'host.saved': 'Saved. Leave blank to keep it.',
      'host.keyPath': 'Private key file',
      'host.keyPathHint': 'Path on this computer, for example ~/.ssh/id_ed25519',
      'host.passphrase': 'Key passphrase (optional)',
      'host.secretNote': 'Passwords stay in the DeepSeek Harness credential store on this computer. They are never sent back to this page or to the AI.',
      'trust.unknownTitle': 'Confirm the host key of {name}',
      'trust.unknownBody': 'This is the first connection to this host. Check that the fingerprint matches the server (on the server: ssh-keygen -lf /etc/ssh/ssh_host_{alg}_key.pub) before trusting it.',
      'trust.changedTitle': 'The host key of {name} changed',
      'trust.changedBody': 'The server presented a different key than the one you trusted. This happens when a server is reinstalled, but it can also mean someone is intercepting the connection. Trust the new key only if you know why it changed.',
      'trust.expected': 'Trusted before',
      'trust.actual': 'Presented now',
      'trust.accept': 'Trust and connect',
      'trust.acceptChanged': 'Trust the new key',
      'library.title': 'Append from the library',
      'library.empty': 'Every source you have appended before is already in this session.',
      'library.none': 'Nothing has been appended yet. Sources you append are remembered here.',
      'library.forget': 'Forget',
      'library.forgetConfirm': 'Forget {name}? It is removed from every session.',
      'library.forgetGit': ' Its clone on this computer is deleted.',
      'tab.empty': 'Nothing is appended to this session.',
      'tab.emptyHint': 'Append a local folder, a git repository, or a folder on an SSH host. The AI is told where to read it.',
      'tab.loading': 'Loading…',
      'tab.emptyDir': 'Empty folder',
      'tab.truncatedDir': 'Only the first {n} entries are shown.',
      'tab.default': 'Appended to new sessions in this workspace',
      'tab.mention': 'Mention in chat',
      'tab.mentioned': 'Added to the message',
      'tab.copied': 'Copied',
      'tab.copy': 'Copy path',
      'tab.wrap': 'Wrap',
      'tab.binary': 'Binary file ({size}). No preview.',
      'tab.truncated': 'Showing the first {shown} of {size}.',
      'tab.lines': 'Showing the first {n} lines.',
      'tab.closeFile': 'Close preview',
      'error.route': 'The Append plugin on the Host did not answer. Reload the page or check that the plugin is enabled.',
      'error.generic': '{message}',
    };
    const ko = {
      'tab.title': 'Appended',
      'guide.title': '달아둔 자료 (Appended)',
      'guide.description': '이 세션에 달아둔 폴더, 저장소, SSH 경로를 둘러봅니다',
      'row.label': 'Appended {n}',
      'row.append': 'Append',
      'row.appendTitle': '이 세션에 참고 자료 달기',
      'row.remove': '이 세션에서 {name} 떼기',
      'row.open': 'Appended 탭에서 {name} 보기',
      'menu.local': '로컬 폴더…',
      'menu.git': 'Git 저장소…',
      'menu.ssh': 'SSH 경로…',
      'menu.library': '보관함에서…',
      'kind.local': '로컬 폴더',
      'kind.git': 'Git 저장소',
      'kind.ssh': 'SSH 경로',
      'status.ready': '준비됨',
      'status.connected': '연결됨',
      'status.idle': '아직 연결 전',
      'status.connecting': '연결 중…',
      'status.cloning': '받는 중…',
      'status.missing': '없음',
      'status.error': '오류',
      'field.name': '이름',
      'field.nameHint': '사용자와 AI가 이 자료를 부르는 이름입니다. 비우면 폴더 이름을 씁니다.',
      'field.description': '설명',
      'field.descriptionHint': '무엇에 쓰는 자료인지 적으면 AI가 언제 읽을지 판단합니다.',
      'field.default': '이 워크스페이스의 새 세션에도 달기',
      'action.append': 'Append',
      'action.cancel': '취소',
      'action.close': '닫기',
      'action.save': '저장',
      'action.edit': '편집',
      'action.delete': '삭제',
      'action.retry': '다시 시도',
      'action.remove': '세션에서 떼기',
      'local.title': '로컬 폴더 달기',
      'local.path': '폴더',
      'local.pathHint': '이 컴퓨터의 절대 경로입니다.',
      'local.browse': '찾아보기…',
      'git.title': 'Git 저장소 달기',
      'git.url': '저장소 주소',
      'git.urlHint': '어떤 주소든 붙여 넣으세요: 브라우저에 열어 둔 페이지(브랜치·폴더·파일), clone 주소, git@host:owner/repo, owner/repo. 이 컴퓨터에 받아 둡니다.',
      'git.ref': '브랜치, 태그 또는 커밋',
      'git.refHint': '주소와 다르게 할 때만 적으세요. 비우면 주소에 있는 것, 없으면 기본 브랜치를 씁니다.',
      'git.subpath': '저장소 안의 폴더',
      'git.subpathHint': '주소와 다르게 할 때만 적으세요. 비우면 주소에 있는 폴더, 없으면 저장소 전체입니다.',
      'git.options': '옵션',
      'git.seen.checking': '주소를 읽는 중…',
      'git.seen.server': '서버',
      'git.seen.repo': '저장소',
      'git.seen.ref': '브랜치',
      'git.seen.commit': '커밋',
      'git.seen.tag': '태그',
      'git.seen.default': '기본 ({branch})',
      'git.seen.defaultUnknown': '기본 브랜치',
      'git.seen.folder': '폴더',
      'git.seen.file': '파일',
      'git.seen.access': '접근',
      'git.seen.profile': 'Gitea 접속정보 "{name}"',
      'git.seen.noProfile': '접속정보 없이 (공개 저장소, 또는 git에 이미 있는 인증)',
      'git.refresh': '최신 커밋 받기',
      'git.fetched': '{time}에 받음',
      'ssh.title': 'SSH 경로 달기',
      'ssh.host': '호스트',
      'ssh.noHosts': '등록된 호스트 없음',
      'ssh.newHost': '새 호스트',
      'ssh.importConfig': 'SSH config에서 불러오기',
      'ssh.importTitle': '~/.ssh/config의 호스트',
      'ssh.importNone': '~/.ssh/config에서 호스트를 찾지 못했습니다.',
      'ssh.importLegacy': '이전 Remote files 플러그인에 저장된 호스트 {n}개 가져오기',
      'ssh.test': '연결 확인',
      'ssh.testOk': '연결됨. 홈 폴더: {home}',
      'ssh.deleteConfirm': '{name}을(를) 삭제할까요? 저장된 비밀번호도 함께 지워집니다.',
      'ssh.root': '달 폴더',
      'ssh.rootHint': 'AI는 이 폴더 아래만 읽을 수 있고, 밖은 읽지 못합니다.',
      'ssh.up': '위로',
      'ssh.go': '이동',
      'ssh.connecting': '{name}에 연결 중…',
      'ssh.emptyDir': '하위 폴더가 없습니다.',
      'ssh.pickHost': '호스트를 고르면 폴더를 둘러볼 수 있습니다.',
      'host.titleNew': '새 SSH 호스트',
      'host.titleEdit': '{name} 편집',
      'host.name': '이름',
      'host.nameHint': '영문자, 숫자, ".", "_", "-".',
      'host.host': '호스트',
      'host.port': '포트',
      'host.username': '사용자 이름',
      'host.auth': '로그인 방식',
      'host.password': '비밀번호',
      'host.key': '개인 키',
      'host.saved': '저장됨. 비워 두면 그대로 유지합니다.',
      'host.keyPath': '개인 키 파일',
      'host.keyPathHint': '이 컴퓨터의 경로 (예: ~/.ssh/id_ed25519)',
      'host.passphrase': '키 암호 (선택)',
      'host.secretNote': '비밀번호는 이 컴퓨터의 DeepSeek Harness 자격 증명 저장소에만 보관됩니다. 이 페이지나 AI에게 다시 전달되지 않습니다.',
      'trust.unknownTitle': '{name}의 호스트 키 확인',
      'trust.unknownBody': '이 호스트에 처음 연결합니다. 신뢰하기 전에 지문이 서버와 일치하는지 확인하세요 (서버에서: ssh-keygen -lf /etc/ssh/ssh_host_{alg}_key.pub).',
      'trust.changedTitle': '{name}의 호스트 키가 바뀌었습니다',
      'trust.changedBody': '서버가 이전에 신뢰한 키와 다른 키를 제시했습니다. 서버를 다시 설치하면 생기는 일이지만, 누군가 연결을 가로채고 있을 수도 있습니다. 바뀐 이유를 알 때만 새 키를 신뢰하세요.',
      'trust.expected': '이전에 신뢰한 키',
      'trust.actual': '지금 제시된 키',
      'trust.accept': '신뢰하고 연결',
      'trust.acceptChanged': '새 키 신뢰',
      'library.title': '보관함에서 달기',
      'library.empty': '이전에 단 자료가 모두 이 세션에 이미 달려 있습니다.',
      'library.none': '아직 단 자료가 없습니다. 한 번 단 자료는 여기에 기억됩니다.',
      'library.forget': '잊기',
      'library.forgetConfirm': '{name}을(를) 잊을까요? 모든 세션에서 제거됩니다.',
      'library.forgetGit': ' 이 컴퓨터에 받아 둔 복사본도 삭제됩니다.',
      'tab.empty': '이 세션에 달아둔 자료가 없습니다.',
      'tab.emptyHint': '로컬 폴더, Git 저장소, SSH 호스트의 폴더를 달 수 있습니다. AI에게 읽을 위치가 전달됩니다.',
      'tab.loading': '불러오는 중…',
      'tab.emptyDir': '빈 폴더',
      'tab.truncatedDir': '처음 {n}개 항목만 표시합니다.',
      'tab.default': '이 워크스페이스의 새 세션에도 달림',
      'tab.mention': '대화에 언급',
      'tab.mentioned': '메시지에 추가됨',
      'tab.copied': '복사됨',
      'tab.copy': '경로 복사',
      'tab.wrap': '줄바꿈',
      'tab.binary': '바이너리 파일 ({size}). 미리보기 없음.',
      'tab.truncated': '{size} 중 처음 {shown}만 표시합니다.',
      'tab.lines': '처음 {n}줄만 표시합니다.',
      'tab.closeFile': '미리보기 닫기',
      'error.route': 'Host의 Append 플러그인이 응답하지 않습니다. 페이지를 새로고침하거나 플러그인이 켜져 있는지 확인하세요.',
      'error.generic': '{message}',
    };

    let appCtx = null;
    let boundT = null;
    const pickT = (t) => t || boundT || ((key) => key);

    // ------------------------------------------------------------------- rpc
    function bases() {
      const list = [document.baseURI];
      const root = window.location.origin + '/';
      if (!list.includes(root)) list.push(root);
      return list;
    }

    async function rpc(method, args) {
      const init = {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json', 'x-dsh-append-sources': '1' },
        body: JSON.stringify({ method, args: args === undefined ? null : args }),
      };
      let lastStatus = 0;
      for (const base of bases()) {
        const response = await fetch(new URL(RPC_PATH, base).href, init);
        lastStatus = response.status;
        let json = null;
        try {
          json = await response.json();
        } catch (_) {
          json = null;
        }
        if (!json || typeof json.ok !== 'boolean') continue; // not our route: try the next base
        if (json.ok) return json.value;
        const error = new Error(json.error && json.error.message ? json.error.message : 'error');
        error.code = json.error && json.error.code;
        error.details = json.error && json.error.details;
        throw error;
      }
      const error = new Error('HTTP ' + lastStatus);
      error.code = 'route';
      throw error;
    }
    const messageOf = (tr, e) => (e && e.code === 'route' ? tr('error.route') : tr('error.generic', { message: (e && e.message) || String(e) }));

    // --------------------------------------------------------- session store
    // One store per session, shared by the composer row and the tab: state from the Host, kept fresh by its event stream.
    const stores = new Map();
    function storeFor(sessionId) {
      let store = stores.get(sessionId);
      if (store) return store;
      const subs = new Set();
      store = { data: null, error: null, loading: true, subs, users: 0, controller: null, timer: null, linger: null };
      const publish = () => subs.forEach((fn) => fn());
      store.reload = async () => {
        try {
          store.data = await rpc('state.get', { sessionId });
          store.error = null;
        } catch (e) {
          store.error = e;
        }
        store.loading = false;
        publish();
      };
      const schedule = () => {
        clearTimeout(store.timer);
        store.timer = setTimeout(store.reload, 120);
      };
      const listen = async () => {
        let attempt = 0;
        while (store.controller && !store.controller.signal.aborted) {
          const signal = store.controller.signal;
          let opened = false;
          for (const base of bases()) {
            try {
              const response = await fetch(new URL(EVENTS_PATH + '?session=' + encodeURIComponent(sessionId), base).href, { credentials: 'same-origin', headers: { accept: 'text/event-stream' }, signal });
              const type = response.headers.get('content-type') || '';
              if (!response.ok || !type.startsWith('text/event-stream') || !response.body) continue;
              opened = true;
              attempt = 0;
              const reader = response.body.getReader();
              const decoder = new TextDecoder();
              let tail = '';
              for (;;) {
                const { value, done } = await reader.read();
                if (done) break;
                // Keep the end of the previous chunk: a frame can arrive split in two.
                const text = tail + decoder.decode(value, { stream: true });
                if (text.includes('"changed"')) {
                  schedule();
                  tail = '';
                } else tail = text.slice(-16);
              }
              break;
            } catch (_) {
              if (signal.aborted) return;
            }
          }
          if (signal.aborted) return;
          attempt += 1;
          // Without the stream, fall back to a slow poll.
          await new Promise((resolve) => setTimeout(resolve, opened ? 1500 : Math.min(20000, 2000 * attempt)));
          if (!signal.aborted) store.reload();
        }
      };
      store.acquire = () => {
        clearTimeout(store.linger);
        store.users += 1;
        if (!store.controller) {
          store.controller = new AbortController();
          store.reload();
          listen();
        }
      };
      store.release = () => {
        store.users -= 1;
        if (store.users > 0) return;
        store.linger = setTimeout(() => {
          if (store.users > 0) return;
          if (store.controller) store.controller.abort();
          store.controller = null;
          clearTimeout(store.timer);
          stores.delete(sessionId);
        }, 4000);
      };
      stores.set(sessionId, store);
      return store;
    }

    function useAppend(sessionId) {
      const [, bump] = useState(0);
      const store = storeFor(sessionId);
      useEffect(() => {
        const s = storeFor(sessionId);
        const fn = () => bump((n) => n + 1);
        s.subs.add(fn);
        s.acquire();
        return () => {
          s.subs.delete(fn);
          s.release();
        };
      }, [sessionId]);
      return store;
    }

    // What the tab should show next (set by chips and by window.__dshAppendSources.open).
    const focus = { bySession: new Map(), subs: new Set(), seq: 0 };
    let activeSession = null;
    function show(sessionId, target) {
      focus.seq += 1;
      focus.bySession.set(sessionId, { ...target, seq: focus.seq });
      focus.subs.forEach((fn) => fn());
      const sidebar = appCtx && appCtx.get('sidebarRight');
      if (sidebar && typeof sidebar.openTab === 'function') sidebar.openTab(TAB_KIND);
    }

    // --------------------------------------------------------------- helpers
    function formatSize(n) {
      if (!(n >= 0)) return '';
      if (n < 1024) return n + ' B';
      const units = ['KB', 'MB', 'GB', 'TB'];
      let v = n / 1024;
      let i = 0;
      while (v >= 1024 && i < units.length - 1) {
        v /= 1024;
        i += 1;
      }
      return (v >= 100 ? Math.round(v) : v.toFixed(1)) + ' ' + units[i];
    }
    const whereOf = (s) => (s.kind === 'local' ? s.path : s.kind === 'git' ? s.url + (s.ref ? ' @ ' + s.ref : s.branch ? ' @ ' + s.branch : '') + (s.subpath ? ' / ' + s.subpath : '') : s.host + ':' + s.root);
    const toneOf = (state) => (state === 'ready' || state === 'connected' ? 'ok' : state === 'cloning' || state === 'connecting' ? 'busy' : state === 'idle' ? 'idle' : 'bad');
    const statusText = (tr, s) => tr('status.' + s.status.state) + (s.status.message && s.status.state !== 'cloning' ? ': ' + s.status.message : '');
    const algOf = (keyType) => {
      const k = String(keyType || '');
      return k.includes('ed25519') ? 'ed25519' : k.includes('ecdsa') ? 'ecdsa' : k.includes('rsa') ? 'rsa' : '*';
    };
    const parentOf = (p) => {
      if (!p || p === '/') return null;
      const cut = p.replace(/\/+$/, '').lastIndexOf('/');
      return cut <= 0 ? '/' : p.slice(0, cut);
    };
    const joinRemote = (dir, name) => (dir.endsWith('/') ? dir + name : dir + '/' + name);
    const baseName = (p) => String(p || '').replace(/[\\/]+$/, '').split(/[\\/]/).pop() || '';

    // ---------------------------------------------------------------- styles
    const CSS_TEXT = `
.as-row{box-sizing:border-box;display:flex;align-items:center;gap:6px;flex-wrap:wrap;width:calc(100% - var(--dsh-composer-side-clearance,16px) - var(--dsh-composer-side-clearance,16px));max-width:var(--dsh-composer-card-max-width,912px);margin:0 auto;padding:0 12px 6px;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}
.as-row-label{flex:none;font-weight:500;color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary))}
.as-chip{display:inline-flex;align-items:center;max-width:240px;height:24px;border:none;border-radius:999px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);overflow:hidden}
.as-chip-main{display:inline-flex;align-items:center;gap:5px;min-width:0;height:100%;padding:0 4px 0 8px;border:0;background:transparent;color:inherit;font:inherit;cursor:pointer}
.as-chip-main:hover,.as-chip-x:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.as-chip-name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.as-chip-x{flex:none;display:inline-flex;align-items:center;justify-content:center;width:22px;height:100%;border:0;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer}
.as-add{display:inline-flex;align-items:center;gap:4px;height:24px;padding:0 10px 0 7px;border:0;border-radius:999px;background:transparent;box-shadow:inset 0 0 0 var(--dsh-hairline-width,.5px) var(--dsw-alias-border-l3);color:var(--dsw-alias-label-secondary);font:inherit;cursor:pointer}
.as-add:hover{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-interactive-bg-hover)}
.as-add:active{background:var(--dsw-alias-interactive-bg-active)}
.as-ico{flex:none;width:14px;height:14px}
.as-dot{flex:none;width:7px;height:7px;border-radius:50%;background:var(--dsw-alias-label-secondary)}
.as-dot-ok{background:var(--dsw-alias-state-success-primary)}
.as-dot-bad{background:var(--dsw-alias-state-error-primary)}
.as-dot-busy{background:var(--dsw-alias-state-warn-primary);animation:as-pulse 1.1s ease-in-out infinite}
.as-dot-idle{background:transparent;border:1px solid var(--dsw-alias-label-secondary);box-sizing:border-box}
@keyframes as-pulse{50%{opacity:.35}}
.as-backdrop{position:fixed;inset:0;z-index:10000}
.as-shade{background:var(--dsw-alias-bg-mask-1,rgba(0,0,0,.24));backdrop-filter:var(--dsw-mask-blur,none);display:flex;align-items:center;justify-content:center;padding:16px}
.as-menu{position:fixed;z-index:10001;min-width:190px;box-sizing:border-box;padding:4px;border:0;--dsw-elevation-stroke-color:var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-lg,16px);background:var(--dsw-specific-menu,var(--dsw-menu-surface-fill,var(--dsw-alias-bg-layer-2)));backdrop-filter:var(--dsw-menu-backdrop-filter,blur(40px) saturate(150%));color:var(--dsw-alias-label-primary);box-shadow:var(--dsw-elevation-prominent,0 6px 20px rgba(0,0,0,.2));font-size:14px;line-height:22px}
.as-menu-item{display:flex;align-items:center;gap:8px;width:100%;height:34px;box-sizing:border-box;padding:0 10px;border:0;border-radius:var(--dsw-radius-sm,8px);background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer}
.as-menu-item .as-ico{color:var(--dsw-alias-menu-icon,var(--dsw-alias-label-secondary))}
.as-menu-item:hover,.as-menu-item:focus-visible{background:var(--dsw-alias-interactive-bg-hover);outline:none}
.as-menu-item:active{background:var(--dsw-alias-interactive-bg-active)}
.as-dialog{display:flex;flex-direction:column;width:min(520px,100%);max-height:min(680px,100%);border:0;--dsw-elevation-stroke-color:var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-panel,28px);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);box-shadow:var(--dsw-elevation-prominent,0 12px 40px rgba(0,0,0,.28));font-size:13px;line-height:20px;overflow:hidden}
.as-dialog-head{flex:none;padding:22px 24px 12px;font-size:16px;line-height:24px;font-weight:500}
.as-dialog-body{flex:1 1 auto;min-height:0;overflow:auto;padding:0 24px 4px}
.as-dialog-foot{flex:none;display:flex;gap:8px;justify-content:flex-end;padding:12px 24px 24px}
.as-field{display:flex;flex-direction:column;gap:3px;margin-bottom:12px}
.as-label{font-weight:500;font-size:12px}
.as-hint{color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary));font-size:12px;line-height:16px}
.as-input{height:32px;box-sizing:border-box;padding:0 10px;border:.5px solid var(--dsw-alias-border-l4);border-radius:var(--dsw-radius-md,12px);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;min-width:0;width:100%}
.as-input::placeholder{color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary))}
.as-input:focus{border-color:var(--dsw-alias-state-business-primary);outline:none}
.as-mono{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:12px}
.as-inline{display:flex;gap:8px;align-items:flex-end}
.as-inline>.as-field{flex:1 1 0;min-width:0}
.as-check{display:flex;gap:7px;align-items:center;margin-bottom:12px;cursor:pointer}
.as-radio{display:flex;gap:14px;align-items:center}
.as-radio label{display:flex;gap:5px;align-items:center;cursor:pointer}
.as-btn{flex:none;box-sizing:border-box;height:28px;padding:0 10px;border:0;border-radius:var(--dsw-radius-sm,8px);background:transparent;box-shadow:inset 0 0 0 var(--dsh-hairline-width,.5px) var(--dsw-alias-border-l3);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;line-height:18px;cursor:pointer;white-space:nowrap}
.as-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}
.as-btn:active:not(:disabled){background:var(--dsw-alias-interactive-bg-active)}
.as-btn:disabled{opacity:.4;cursor:not-allowed}
.as-btn:focus-visible,.as-chip-main:focus-visible,.as-chip-x:focus-visible,.as-add:focus-visible,.as-node:focus-visible,.as-iconbtn:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px}
.as-primary{background:var(--dsw-alias-button-primary-fill);box-shadow:none;color:var(--dsw-alias-label-primary-foreground)}
.as-primary:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover)}
.as-danger{color:var(--dsw-alias-state-error-primary)}
.as-small{height:24px;padding:0 8px;font-size:12px}
.as-muted{color:var(--dsw-alias-label-secondary)}
.as-ok{color:var(--dsw-alias-state-success-primary)}
.as-warn{color:var(--dsw-alias-state-warn-primary)}
.as-error{border:1px solid var(--dsw-alias-state-error-primary);border-radius:8px;padding:8px 10px;margin-bottom:12px;color:var(--dsw-alias-state-error-primary);overflow-wrap:anywhere;display:flex;flex-direction:column;gap:6px}
.as-trust{border:1px solid var(--dsw-alias-state-warn-primary);border-radius:8px;padding:10px;display:flex;flex-direction:column;gap:8px;margin-bottom:12px}
.as-trust-bad{border-color:var(--dsw-alias-state-error-primary)}
.as-fp{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:11.5px;padding:4px 6px;border-radius:6px;background:var(--dsw-alias-interactive-bg-hover);overflow-wrap:anywhere}
.as-actions{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.as-box{border:.5px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-md,12px);background:var(--dsw-alias-card-fill,var(--dsw-alias-bg-layer-1));margin-bottom:12px;overflow:hidden}
.as-box-scroll{max-height:180px;overflow:auto;padding:4px}
.as-item{display:flex;align-items:center;gap:8px;width:100%;box-sizing:border-box;padding:5px 8px;border:0;border-radius:var(--dsw-radius-sm,8px);background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer}
.as-item:hover{background:var(--dsw-alias-interactive-bg-hover)}
.as-item-text{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.as-lib{display:flex;align-items:center;gap:8px;padding:8px 10px;border-bottom:.5px solid var(--dsw-alias-border-l1)}
.as-lib:last-child{border-bottom:0}
.as-lib-text{flex:1 1 auto;min-width:0}
.as-lib-where{color:var(--dsw-alias-label-secondary);font-size:11.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.as-progress{height:2px;flex:none;background:linear-gradient(90deg,transparent,var(--dsw-alias-brand-primary),transparent);background-size:40% 100%;background-repeat:no-repeat;animation:as-slide 1.1s linear infinite}
@keyframes as-slide{from{background-position:-40% 0}to{background-position:140% 0}}
@media (prefers-reduced-motion: reduce){.as-progress,.as-dot-busy{animation:none}}
.as-tab{display:flex;flex-direction:column;height:100%;min-height:240px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-size:12.5px;line-height:18px}
.as-bar{display:flex;align-items:center;gap:6px;padding:6px 10px;border-bottom:1px solid var(--dsw-alias-border-l1);flex:none;flex-wrap:wrap}
.as-bar-title{font-weight:600;font-size:13px;margin-right:auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.as-tree{flex:1 1 40%;min-height:90px;overflow:auto;padding:6px}
.as-node{display:flex;align-items:center;gap:6px;width:100%;box-sizing:border-box;height:26px;padding:0 6px;border:0;border-radius:var(--dsw-radius-sm,8px);background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer}
.as-node:hover{background:var(--dsw-alias-interactive-bg-hover)}
.as-node-on,.as-node-on:hover{background:var(--dsw-alias-interactive-bg-active)}
.as-node-name{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.as-node-meta{flex:none;color:var(--dsw-alias-label-secondary);font-size:11px;font-variant-numeric:tabular-nums}
.as-src{display:flex;align-items:center;gap:2px;margin-top:2px}
.as-src .as-node{font-weight:600}
.as-iconbtn{flex:none;display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;border:0;border-radius:var(--dsw-radius-sm,8px);background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer}
.as-iconbtn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.as-iconbtn:active:not(:disabled){background:var(--dsw-alias-interactive-bg-active)}
.as-iconbtn:disabled{opacity:.4;cursor:default}
.as-src-info{margin:0 6px 6px 30px;color:var(--dsw-alias-label-secondary);font-size:11.5px;line-height:16px;overflow-wrap:anywhere}
.as-preview{flex:1 1 60%;min-height:120px;display:flex;flex-direction:column;border-top:1px solid var(--dsw-alias-border-l1)}
.as-preview-body{flex:1 1 auto;min-height:0;overflow:auto;padding:8px 10px}
.as-code{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:11.5px;line-height:17px;tab-size:4}
.as-line{display:flex}
.as-ln{flex:none;width:44px;padding-right:10px;text-align:right;color:var(--dsw-alias-label-secondary);user-select:none}
.as-lt{flex:1 1 auto;min-width:0;white-space:pre}
.as-wrap .as-lt{white-space:pre-wrap;overflow-wrap:anywhere}
.as-hit{background:var(--dsw-alias-interactive-bg-hover);box-shadow:inset 2px 0 0 var(--dsw-alias-state-business-primary)}
.as-img{display:block;max-width:100%;border:.5px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-sm,8px)}
.as-empty{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;flex:1 1 auto;padding:24px;text-align:center}
`;

    function Icon({ kind, className }) {
      const common = { viewBox: '0 0 16 16', width: 14, height: 14, fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinejoin: 'round', strokeLinecap: 'round', 'aria-hidden': true, focusable: false, className: 'as-ico' + (className ? ' ' + className : '') };
      switch (kind) {
        case 'local':
        case 'dir':
          return h('svg', common, h('path', { d: 'M1.5 4.5a1 1 0 0 1 1-1h3.2l1.5 1.5h6.3a1 1 0 0 1 1 1v6.5a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1z' }));
        case 'git':
          return h('svg', common, h('circle', { cx: 4.5, cy: 3.5, r: 1.7 }), h('circle', { cx: 4.5, cy: 12.5, r: 1.7 }), h('circle', { cx: 11.5, cy: 6, r: 1.7 }), h('path', { d: 'M4.5 5.2v5.6M11.5 7.7c0 2.2-3 2.3-7 2.6' }));
        case 'ssh':
          return h('svg', common, h('rect', { x: 1.5, y: 2.5, width: 13, height: 4.5, rx: 1 }), h('rect', { x: 1.5, y: 9, width: 13, height: 4.5, rx: 1 }), h('path', { d: 'M4 4.8h.01M4 11.3h.01M7 4.8h5M7 11.3h5' }));
        case 'plus':
          return h('svg', common, h('path', { d: 'M8 3v10M3 8h10' }));
        case 'x':
          return h('svg', common, h('path', { d: 'M4 4l8 8M12 4l-8 8' }));
        case 'refresh':
          return h('svg', common, h('path', { d: 'M13 8a5 5 0 1 1-1.5-3.6M13 2.5v2.6h-2.6' }));
        case 'open':
          return h('svg', common, h('path', { d: 'M6 4l4 4-4 4' }));
        case 'closed':
          return h('svg', common, h('path', { d: 'M6 4l4 4-4 4', transform: 'rotate(0 8 8)' }));
        case 'down':
          return h('svg', common, h('path', { d: 'M4 6l4 4 4-4' }));
        case 'library':
          return h('svg', common, h('path', { d: 'M3 2.5v11M6.5 2.5v11M9.5 3l3.5 10' }));
        default:
          return h('svg', common, h('path', { d: 'M4 1.5h5l3.5 3.5v8.5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-11a1 1 0 0 1 1-1z' }), h('path', { d: 'M9 1.5V5h3.5' }));
      }
    }
    function GuideIcon() {
      return h(
        'svg',
        { viewBox: '0 0 24 24', width: 24, height: 24, fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, focusable: false },
        h('path', { d: 'M3 7.5A1.5 1.5 0 0 1 4.5 6h4l2 2h5A1.5 1.5 0 0 1 17 9.5V11' }),
        h('path', { d: 'M3 7.5v9A1.5 1.5 0 0 0 4.5 18H11' }),
        h('circle', { cx: 17, cy: 17, r: 4.5 }),
        h('path', { d: 'M17 15v4M15 17h4' }),
      );
    }

    // ---------------------------------------------------------------- layers
    /** Content above the page: through the host's document portal when the slot provides one. */
    function Layer({ Portal, onEscape, children }) {
      const onKeyDown = useCallback(
        (event) => {
          if (event.key === 'Escape') {
            event.stopPropagation();
            onEscape();
          }
        },
        [onEscape],
      );
      useEffect(() => {
        if (Portal) return undefined;
        document.addEventListener('keydown', onKeyDown, true);
        return () => document.removeEventListener('keydown', onKeyDown, true);
      }, [Portal, onKeyDown]);
      if (Portal) return h(Portal, { onKeyDownCapture: onKeyDown }, children);
      if (ReactDOM && ReactDOM.createPortal) return ReactDOM.createPortal(children, document.body);
      return children;
    }

    function Dialog({ Portal, title, onClose, busy, footer, children }) {
      const ref = useRef(null);
      useEffect(() => {
        const node = ref.current;
        const previous = document.activeElement;
        const first = node && node.querySelector('input:not([type=radio]):not([type=checkbox]),select,button');
        if (first) first.focus();
        return () => {
          if (previous && previous.focus) previous.focus();
        };
      }, []);
      // Keep Tab inside the dialog.
      const trap = (event) => {
        if (event.key !== 'Tab' || !ref.current) return;
        const items = [...ref.current.querySelectorAll('input,select,textarea,button,[tabindex]')].filter((el) => !el.disabled && el.offsetParent !== null);
        if (items.length === 0) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      };
      return h(
        Layer,
        { Portal, onEscape: onClose },
        h(
          'div',
          { className: 'as-backdrop as-shade' },
          h(
            'div',
            { ref, className: 'as-dialog', role: 'dialog', 'aria-modal': true, 'aria-label': title, onKeyDown: trap },
            h('div', { className: 'as-dialog-head' }, title),
            busy ? h('div', { className: 'as-progress' }) : null,
            h('div', { className: 'as-dialog-body' }, children),
            h('div', { className: 'as-dialog-foot' }, footer),
          ),
        ),
      );
    }

    const Field = ({ label, hint, children }) => h('label', { className: 'as-field' }, h('span', { className: 'as-label' }, label), children, hint ? h('span', { className: 'as-hint' }, hint) : null);
    const TextInput = ({ value, onChange, mono, ...rest }) => h('input', { className: 'as-input' + (mono ? ' as-mono' : ''), value, onChange: (e) => onChange(e.target.value), spellCheck: false, autoCapitalize: 'off', autoComplete: 'off', ...rest });
    const ErrorBox = ({ children }) => (children ? h('div', { className: 'as-error', role: 'alert' }, children) : null);

    function MetaFields({ tr, meta, setMeta, hasWorkspace, namePlaceholder }) {
      return h(
        React.Fragment,
        null,
        h(Field, { label: tr('field.name'), hint: tr('field.nameHint') }, h(TextInput, { value: meta.name, onChange: (name) => setMeta({ ...meta, name }), placeholder: namePlaceholder || '', maxLength: 80 })),
        h(Field, { label: tr('field.description'), hint: tr('field.descriptionHint') }, h(TextInput, { value: meta.description, onChange: (description) => setMeta({ ...meta, description }), maxLength: 300 })),
        hasWorkspace
          ? h('label', { className: 'as-check' }, h('input', { type: 'checkbox', checked: meta.workspaceDefault, onChange: (e) => setMeta({ ...meta, workspaceDefault: e.target.checked }) }), tr('field.default'))
          : null,
      );
    }
    const emptyMeta = () => ({ name: '', description: '', workspaceDefault: false });

    /** Shared submit handling for the append dialogs. */
    function useSubmit(tr, onDone) {
      const [busy, setBusy] = useState(false);
      const [error, setError] = useState(null);
      const run = async (task) => {
        setBusy(true);
        setError(null);
        try {
          await task();
          onDone();
        } catch (e) {
          setError(messageOf(tr, e));
        } finally {
          setBusy(false);
        }
      };
      return { busy, error, run, setError };
    }

    // --------------------------------------------------------------- dialogs
    function LocalDialog({ Portal, tr, sessionId, hasWorkspace, onClose, onDone }) {
      const [folder, setFolder] = useState('');
      const [meta, setMeta] = useState(emptyMeta);
      const { busy, error, run, setError } = useSubmit(tr, onDone);
      const picker = appCtx && appCtx.get('uiWorkspace');
      const browse = async () => {
        try {
          const picked = await picker.pickDirectory();
          if (picked) setFolder(picked);
        } catch (e) {
          setError(messageOf(tr, e));
        }
      };
      const submit = () => run(() => rpc('source.add', { sessionId, kind: 'local', path: folder.trim(), ...meta }));
      return h(
        Dialog,
        {
          Portal,
          title: tr('local.title'),
          onClose,
          busy,
          footer: [
            h('button', { key: 'c', type: 'button', className: 'as-btn', onClick: onClose }, tr('action.cancel')),
            h('button', { key: 'a', type: 'button', className: 'as-btn as-primary', disabled: busy || !folder.trim(), onClick: submit }, tr('action.append')),
          ],
        },
        h(
          'form',
          { onSubmit: (e) => { e.preventDefault(); if (folder.trim() && !busy) submit(); } },
          h(ErrorBox, null, error),
          h(
            'div',
            { className: 'as-inline' },
            h(Field, { label: tr('local.path'), hint: tr('local.pathHint') }, h(TextInput, { value: folder, onChange: setFolder, mono: true, placeholder: 'C:\\docs\\spec' })),
            picker && typeof picker.pickDirectory === 'function' ? h('div', { className: 'as-field' }, h('button', { type: 'button', className: 'as-btn', style: { height: 30 }, onClick: browse }, tr('local.browse')), h('span', { className: 'as-hint' }, '\u00a0')) : null,
          ),
          h(MetaFields, { tr, meta, setMeta, hasWorkspace, namePlaceholder: baseName(folder) }),
          h('button', { type: 'submit', hidden: true }),
        ),
      );
    }

    function GitDialog({ Portal, tr, sessionId, hasWorkspace, onClose, onDone }) {
      const [url, setUrl] = useState('');
      const [ref, setRef] = useState('');
      const [subpath, setSubpath] = useState('');
      const [meta, setMeta] = useState(emptyMeta);
      const [showOptions, setShowOptions] = useState(false);
      const [seen, setSeen] = useState({ state: 'idle' }); // idle | checking | ok | error
      const { busy, error, run } = useSubmit(tr, onDone);
      // Show what the pasted address means (server, repository, branch, folder) shortly after typing stops.
      useEffect(() => {
        const text = url.trim();
        if (!text) {
          setSeen({ state: 'idle' });
          return undefined;
        }
        let dead = false;
        const timer = setTimeout(() => {
          setSeen({ state: 'checking' });
          rpc('git.inspect', { url: text, ref: ref.trim(), subpath: subpath.trim() }).then(
            (info) => { if (!dead) setSeen({ state: 'ok', info }); },
            (e) => { if (!dead) setSeen({ state: 'error', message: messageOf(tr, e) }); },
          );
        }, 600);
        return () => {
          dead = true;
          clearTimeout(timer);
        };
      }, [url, ref, subpath]);
      const info = seen.state === 'ok' ? seen.info : null;
      const submit = () => run(() => rpc('source.add', { sessionId, kind: 'git', url: url.trim(), ref: ref.trim(), subpath: subpath.trim(), ...meta }));
      const understood = info
        ? h(
            'div',
            { className: 'as-box', style: { padding: '8px 10px', display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '2px 10px', fontSize: 12 } },
            h('span', { className: 'as-muted' }, tr('git.seen.server')),
            h('span', { className: 'as-mono' }, info.server || '—'),
            h('span', { className: 'as-muted' }, tr('git.seen.repo')),
            h('span', { className: 'as-mono' }, info.repoPath),
            h('span', { className: 'as-muted' }, tr('git.seen.ref')),
            h('span', { className: 'as-mono' }, info.ref ? info.ref + (info.refKind === 'commit' ? ' (' + tr('git.seen.commit') + ')' : info.refKind === 'tag' ? ' (' + tr('git.seen.tag') + ')' : '') : info.defaultBranch ? tr('git.seen.default', { branch: info.defaultBranch }) : tr('git.seen.defaultUnknown')),
            info.subpath ? h('span', { className: 'as-muted' }, tr(info.fileHint ? 'git.seen.file' : 'git.seen.folder')) : null,
            info.subpath ? h('span', { className: 'as-mono' }, info.subpath) : null,
            h('span', { className: 'as-muted' }, tr('git.seen.access')),
            h('span', null, info.auth ? tr('git.seen.profile', { name: info.auth }) : tr('git.seen.noProfile')),
          )
        : seen.state === 'checking'
          ? h('div', { className: 'as-hint', style: { marginBottom: 12 } }, tr('git.seen.checking'))
          : seen.state === 'error'
            ? h('div', { className: 'as-hint as-danger', style: { marginBottom: 12 } }, seen.message)
            : null;
      return h(
        Dialog,
        {
          Portal,
          title: tr('git.title'),
          onClose,
          busy,
          footer: [
            h('button', { key: 'c', type: 'button', className: 'as-btn', onClick: onClose }, tr('action.cancel')),
            h('button', { key: 'a', type: 'button', className: 'as-btn as-primary', disabled: busy || !url.trim(), onClick: submit }, tr('action.append')),
          ],
        },
        h(
          'form',
          { onSubmit: (e) => { e.preventDefault(); if (url.trim() && !busy) submit(); } },
          h(ErrorBox, null, error),
          h(Field, { label: tr('git.url'), hint: tr('git.urlHint') }, h(TextInput, { value: url, onChange: setUrl, mono: true, placeholder: 'https://…/owner/repo', autoFocus: true })),
          understood,
          h('button', { type: 'button', className: 'as-btn as-small', style: { marginBottom: 12 }, 'aria-expanded': showOptions, onClick: () => setShowOptions(!showOptions) }, (showOptions ? '▾ ' : '▸ ') + tr('git.options')),
          showOptions
            ? h(
                React.Fragment,
                null,
                h(Field, { label: tr('git.ref'), hint: tr('git.refHint') }, h(TextInput, { value: ref, onChange: setRef, mono: true, placeholder: info && info.ref ? info.ref : info && info.defaultBranch ? info.defaultBranch : 'main' })),
                h(Field, { label: tr('git.subpath'), hint: tr('git.subpathHint') }, h(TextInput, { value: subpath, onChange: setSubpath, mono: true, placeholder: info && info.subpath ? info.subpath : '' })),
                h(MetaFields, { tr, meta, setMeta, hasWorkspace, namePlaceholder: info ? info.name + (info.subpath ? '/' + info.subpath.split('/').pop() : '') : '' }),
              )
            : null,
          h('button', { type: 'submit', hidden: true }),
        ),
      );
    }

    function TrustCard({ host, info, onTrust, onCancel, busy, tr }) {
      const changed = !!info.expected;
      return h(
        'div',
        { className: 'as-trust' + (changed ? ' as-trust-bad' : ''), role: 'alert' },
        h('strong', null, tr(changed ? 'trust.changedTitle' : 'trust.unknownTitle', { name: host.name })),
        h('div', null, tr(changed ? 'trust.changedBody' : 'trust.unknownBody', { alg: algOf(info.keyType) })),
        changed ? h('div', null, h('div', { className: 'as-muted' }, tr('trust.expected')), h('div', { className: 'as-fp' }, info.expected)) : null,
        h('div', null, changed ? h('div', { className: 'as-muted' }, tr('trust.actual')) : null, h('div', { className: 'as-fp' }, (info.keyType ? info.keyType + '  ' : '') + info.fingerprint)),
        h(
          'div',
          { className: 'as-actions' },
          h('button', { type: 'button', className: 'as-btn ' + (changed ? 'as-danger' : 'as-primary'), disabled: busy, onClick: onTrust }, tr(changed ? 'trust.acceptChanged' : 'trust.accept')),
          h('button', { type: 'button', className: 'as-btn', onClick: onCancel }, tr('action.cancel')),
        ),
      );
    }

    function HostForm({ tr, host, prefill, onSaved, onCancel }) {
      const base = host || prefill || {};
      const [name, setName] = useState(base.name || '');
      const [address, setAddress] = useState(base.host || '');
      const [port, setPort] = useState(String(base.port || 22));
      const [username, setUsername] = useState(base.username || '');
      const [auth, setAuth] = useState(base.auth || 'password');
      const [password, setPassword] = useState('');
      const [keyPath, setKeyPath] = useState(base.keyPath || '');
      const [passphrase, setPassphrase] = useState('');
      const [busy, setBusy] = useState(false);
      const [error, setError] = useState(null);
      const canSave = name.trim() && address.trim() && username.trim() && (auth === 'key' ? keyPath.trim() : password || (host && host.hasPassword));
      const save = async () => {
        setBusy(true);
        setError(null);
        try {
          const saved = await rpc('hosts.save', { id: host ? host.id : undefined, name: name.trim(), host: address.trim(), port: Number(port) || 22, username: username.trim(), auth, keyPath: keyPath.trim(), password, passphrase });
          setPassword('');
          setPassphrase('');
          onSaved(saved);
        } catch (e) {
          setError(messageOf(tr, e));
        } finally {
          setBusy(false);
        }
      };
      return h(
        'div',
        { className: 'as-box', style: { padding: 12 } },
        h('div', { className: 'as-label', style: { marginBottom: 10, fontSize: 13 } }, host ? tr('host.titleEdit', { name: host.name }) : tr('host.titleNew')),
        busy ? h('div', { className: 'as-progress', style: { marginBottom: 8 } }) : null,
        h(ErrorBox, null, error),
        h(Field, { label: tr('host.name'), hint: tr('host.nameHint') }, h(TextInput, { value: name, onChange: setName, placeholder: 'my-server' })),
        h('div', { className: 'as-inline' }, h(Field, { label: tr('host.host') }, h(TextInput, { value: address, onChange: setAddress, mono: true, placeholder: '192.168.0.10' })), h('div', { style: { flex: '0 0 84px' } }, h(Field, { label: tr('host.port') }, h(TextInput, { value: port, onChange: setPort, inputMode: 'numeric' })))),
        h(Field, { label: tr('host.username') }, h(TextInput, { value: username, onChange: setUsername })),
        h(
          'div',
          { className: 'as-field' },
          h('span', { className: 'as-label' }, tr('host.auth')),
          h(
            'div',
            { className: 'as-radio', role: 'radiogroup' },
            h('label', null, h('input', { type: 'radio', name: 'as-auth', checked: auth === 'password', onChange: () => setAuth('password') }), tr('host.password')),
            h('label', null, h('input', { type: 'radio', name: 'as-auth', checked: auth === 'key', onChange: () => setAuth('key') }), tr('host.key')),
          ),
        ),
        auth === 'password'
          ? h(Field, { label: tr('host.password') }, h(TextInput, { value: password, onChange: setPassword, type: 'password', autoComplete: 'new-password', placeholder: host && host.hasPassword ? tr('host.saved') : '' }))
          : h(
              React.Fragment,
              null,
              h(Field, { label: tr('host.keyPath'), hint: tr('host.keyPathHint') }, h(TextInput, { value: keyPath, onChange: setKeyPath, mono: true, placeholder: '~/.ssh/id_ed25519' })),
              h(Field, { label: tr('host.passphrase') }, h(TextInput, { value: passphrase, onChange: setPassphrase, type: 'password', autoComplete: 'new-password', placeholder: host && host.hasPassphrase ? tr('host.saved') : '' })),
            ),
        h('p', { className: 'as-hint', style: { margin: '0 0 10px' } }, tr('host.secretNote')),
        h('div', { className: 'as-actions' }, h('button', { type: 'button', className: 'as-btn as-primary', disabled: busy || !canSave, onClick: save }, tr('action.save')), h('button', { type: 'button', className: 'as-btn', onClick: onCancel }, tr('action.cancel'))),
      );
    }

    function SshDialog({ Portal, tr, sessionId, data, hasWorkspace, reload, onClose, onDone }) {
      const hosts = data.hosts || [];
      const [hostId, setHostId] = useState(hosts.length === 1 ? hosts[0].id : '');
      const [form, setForm] = useState(null); // { host?, prefill? }
      const [imports, setImports] = useState(null);
      const [confirmDelete, setConfirmDelete] = useState(false);
      const [listing, setListing] = useState(null);
      const [pathInput, setPathInput] = useState('');
      const [loading, setLoading] = useState(false);
      const [problem, setProblem] = useState(null); // { message, auth }
      const [trust, setTrust] = useState(null);
      const [note, setNote] = useState(null);
      const [meta, setMeta] = useState(emptyMeta);
      const { busy, error, run, setError } = useSubmit(tr, onDone);
      const seq = useRef(0);
      const pending = useRef('');
      const host = hosts.find((x) => x.id === hostId) || null;

      const load = useCallback(
        async (id, target) => {
          const mine = ++seq.current;
          pending.current = target;
          setLoading(true);
          setProblem(null);
          setTrust(null);
          setNote(null);
          try {
            const result = await rpc('hosts.browse', { id, path: target });
            if (mine !== seq.current) return;
            setListing(result);
            setPathInput(result.path);
          } catch (e) {
            if (mine !== seq.current) return;
            if (e.code === 'host-key-unknown' || e.code === 'host-key-changed') setTrust(e.details || {});
            else setProblem({ message: messageOf(tr, e), auth: e.code === 'auth-failed' || e.code === 'auth-missing' || e.code === 'key-unreadable' });
          } finally {
            if (mine === seq.current) setLoading(false);
          }
        },
        [tr],
      );
      useEffect(() => {
        setListing(null);
        setPathInput('');
        setConfirmDelete(false);
        if (hostId) load(hostId, '');
      }, [hostId, load]);

      const acceptKey = () =>
        guard(async () => {
          await rpc('hosts.trust', { id: hostId, fingerprint: trust.fingerprint, keyType: trust.keyType });
          await reload();
          await load(hostId, pending.current);
        });
      const guard = async (task) => {
        setError(null);
        try {
          await task();
        } catch (e) {
          setError(messageOf(tr, e));
        }
      };
      const test = () =>
        guard(async () => {
          setNote(null);
          const r = await rpc('hosts.test', { id: hostId });
          setNote(tr('ssh.testOk', { home: r.home }));
        });
      const removeHost = () =>
        guard(async () => {
          await rpc('hosts.remove', { id: hostId });
          setHostId('');
          await reload();
        });
      const loadImports = () =>
        guard(async () => {
          setImports(await rpc('hosts.importConfig'));
        });
      const importLegacy = () =>
        guard(async () => {
          await rpc('hosts.importLegacy');
          await reload();
        });

      const root = listing ? listing.path : '';
      const submit = () => run(() => rpc('source.add', { sessionId, kind: 'ssh', hostId, root, ...meta }));
      const dirs = listing ? listing.entries.filter((e) => e.type === 'dir' || e.target === 'dir') : [];
      const up = parentOf(root);

      return h(
        Dialog,
        {
          Portal,
          title: tr('ssh.title'),
          onClose,
          busy: busy || loading,
          footer: [
            h('button', { key: 'c', type: 'button', className: 'as-btn', onClick: onClose }, tr('action.cancel')),
            h('button', { key: 'a', type: 'button', className: 'as-btn as-primary', disabled: busy || loading || !host || !listing || !!form, onClick: submit }, tr('action.append')),
          ],
        },
        h(ErrorBox, null, error),
        form
          ? h(HostForm, {
              key: form.host ? form.host.id : 'new',
              tr,
              host: form.host,
              prefill: form.prefill,
              onCancel: () => setForm(null),
              onSaved: async (saved) => {
                setForm(null);
                await reload();
                if (saved.id === hostId) load(saved.id, '');
                else setHostId(saved.id);
              },
            })
          : h(
              React.Fragment,
              null,
              h(
                Field,
                { label: tr('ssh.host') },
                h(
                  'select',
                  { className: 'as-input', value: hostId, onChange: (e) => setHostId(e.target.value) },
                  h('option', { value: '' }, hosts.length ? '—' : tr('ssh.noHosts')),
                  hosts.map((x) => h('option', { key: x.id, value: x.id }, x.name + '  (' + x.username + '@' + x.host + (x.port !== 22 ? ':' + x.port : '') + ')')),
                ),
              ),
              h(
                'div',
                { className: 'as-actions', style: { marginBottom: 12 } },
                h('button', { type: 'button', className: 'as-btn as-small', onClick: () => setForm({}) }, '+ ' + tr('ssh.newHost')),
                h('button', { type: 'button', className: 'as-btn as-small', onClick: () => (imports ? setImports(null) : loadImports()) }, tr('ssh.importConfig')),
                host ? h('button', { type: 'button', className: 'as-btn as-small', onClick: () => setForm({ host }) }, tr('action.edit')) : null,
                host ? h('button', { type: 'button', className: 'as-btn as-small', onClick: test }, tr('ssh.test')) : null,
                host && !confirmDelete ? h('button', { type: 'button', className: 'as-btn as-small as-danger', onClick: () => setConfirmDelete(true) }, tr('action.delete')) : null,
              ),
              confirmDelete && host
                ? h(
                    'div',
                    { className: 'as-error' },
                    tr('ssh.deleteConfirm', { name: host.name }),
                    h('div', { className: 'as-actions' }, h('button', { type: 'button', className: 'as-btn as-small as-danger', onClick: removeHost }, tr('action.delete')), h('button', { type: 'button', className: 'as-btn as-small', onClick: () => setConfirmDelete(false) }, tr('action.cancel'))),
                  )
                : null,
              data.legacyHosts > 0 ? h('div', { className: 'as-actions', style: { marginBottom: 12 } }, h('button', { type: 'button', className: 'as-btn as-small', onClick: importLegacy }, tr('ssh.importLegacy', { n: data.legacyHosts }))) : null,
              imports
                ? h(
                    'div',
                    { className: 'as-box' },
                    h('div', { className: 'as-label', style: { padding: '8px 10px 2px' } }, tr('ssh.importTitle')),
                    h(
                      'div',
                      { className: 'as-box-scroll' },
                      imports.length === 0
                        ? h('div', { className: 'as-muted', style: { padding: '4px 8px' } }, tr('ssh.importNone'))
                        : imports.map((item) =>
                            h(
                              'button',
                              {
                                key: item.alias,
                                type: 'button',
                                className: 'as-item',
                                onClick: () => {
                                  setImports(null);
                                  setForm({ prefill: { name: item.alias.replace(/[^A-Za-z0-9._-]/g, '-'), host: item.hostName, port: item.port || 22, username: item.user, auth: item.identityFile ? 'key' : 'password', keyPath: item.identityFile || '' } });
                                },
                              },
                              h('span', { className: 'as-item-text' }, h('strong', null, item.alias), ' ', h('span', { className: 'as-muted' }, (item.user ? item.user + '@' : '') + item.hostName + (item.port && item.port !== 22 ? ':' + item.port : ''))),
                            ),
                          ),
                    ),
                  )
                : null,
              note ? h('div', { className: 'as-ok', style: { marginBottom: 12 } }, note) : null,
              trust && host ? h(TrustCard, { host, info: trust, onTrust: acceptKey, onCancel: () => setTrust(null), busy: loading, tr }) : null,
              problem
                ? h(
                    'div',
                    { className: 'as-error', role: 'alert' },
                    problem.message,
                    h('div', { className: 'as-actions' }, h('button', { type: 'button', className: 'as-btn as-small', onClick: () => load(hostId, pending.current) }, tr('action.retry')), problem.auth && host ? h('button', { type: 'button', className: 'as-btn as-small', onClick: () => setForm({ host }) }, tr('action.edit')) : null),
                  )
                : null,
              !host ? h('div', { className: 'as-muted', style: { marginBottom: 12 } }, tr('ssh.pickHost')) : null,
              host && !listing && loading ? h('div', { className: 'as-muted', style: { marginBottom: 12 } }, tr('ssh.connecting', { name: host.name })) : null,
              host && listing
                ? h(
                    React.Fragment,
                    null,
                    h(
                      'form',
                      { className: 'as-inline', onSubmit: (e) => { e.preventDefault(); load(hostId, pathInput.trim()); } },
                      h(Field, { label: tr('ssh.root'), hint: tr('ssh.rootHint') }, h(TextInput, { value: pathInput, onChange: setPathInput, mono: true })),
                      h('div', { className: 'as-field' }, h('div', { className: 'as-actions' }, h('button', { type: 'submit', className: 'as-btn', style: { height: 30 }, disabled: loading }, tr('ssh.go')), h('button', { type: 'button', className: 'as-btn', style: { height: 30 }, disabled: loading || !up, onClick: () => load(hostId, up) }, tr('ssh.up'))), h('span', { className: 'as-hint' }, '\u00a0')),
                    ),
                    h(
                      'div',
                      { className: 'as-box' },
                      h(
                        'div',
                        { className: 'as-box-scroll' },
                        dirs.length === 0
                          ? h('div', { className: 'as-muted', style: { padding: '4px 8px' } }, tr('ssh.emptyDir'))
                          : dirs.map((entry) => h('button', { key: entry.name, type: 'button', className: 'as-item', disabled: loading, onClick: () => load(hostId, joinRemote(root, entry.name)) }, h(Icon, { kind: 'dir' }), h('span', { className: 'as-item-text as-mono' }, entry.name + '/'))),
                      ),
                    ),
                    h(MetaFields, { tr, meta, setMeta, hasWorkspace, namePlaceholder: host.name + (root === '/' ? '' : ':' + baseName(root)) }),
                  )
                : null,
            ),
      );
    }

    function LibraryDialog({ Portal, tr, sessionId, data, hasWorkspace, reload, onClose }) {
      const [asDefault, setAsDefault] = useState(false);
      const [confirmId, setConfirmId] = useState(null);
      const [busy, setBusy] = useState(false);
      const [error, setError] = useState(null);
      const items = (data.library || []).filter((s) => !s.appended);
      const act = async (task) => {
        setBusy(true);
        setError(null);
        try {
          await task();
          await reload();
        } catch (e) {
          setError(messageOf(tr, e));
        } finally {
          setBusy(false);
        }
      };
      return h(
        Dialog,
        { Portal, title: tr('library.title'), onClose, busy, footer: h('button', { type: 'button', className: 'as-btn', onClick: onClose }, tr('action.close')) },
        h(ErrorBox, null, error),
        items.length === 0
          ? h('div', { className: 'as-muted', style: { marginBottom: 12 } }, (data.library || []).length ? tr('library.empty') : tr('library.none'))
          : h(
              'div',
              { className: 'as-box' },
              items.map((s) =>
                h(
                  'div',
                  { key: s.id, className: 'as-lib' },
                  h(Icon, { kind: s.kind }),
                  h('div', { className: 'as-lib-text' }, h('div', null, h('strong', null, s.name), s.description ? h('span', { className: 'as-muted' }, ' — ' + s.description) : null), h('div', { className: 'as-lib-where', title: whereOf(s) }, whereOf(s))),
                  confirmId === s.id
                    ? h(
                        React.Fragment,
                        null,
                        h('button', { type: 'button', className: 'as-btn as-small as-danger', disabled: busy, title: tr('library.forgetConfirm', { name: s.name }) + (s.kind === 'git' ? tr('library.forgetGit') : ''), onClick: () => act(async () => { await rpc('library.forget', { id: s.id }); setConfirmId(null); }) }, tr('library.forget') + '?'),
                        h('button', { type: 'button', className: 'as-btn as-small', onClick: () => setConfirmId(null) }, tr('action.cancel')),
                      )
                    : h(
                        React.Fragment,
                        null,
                        h('button', { type: 'button', className: 'as-btn as-small as-primary', disabled: busy, onClick: () => act(() => rpc('library.append', { sessionId, id: s.id, workspaceDefault: asDefault })) }, tr('action.append')),
                        h('button', { type: 'button', className: 'as-btn as-small', disabled: busy, onClick: () => setConfirmId(s.id) }, tr('library.forget')),
                      ),
                ),
              ),
            ),
        confirmId ? h('div', { className: 'as-hint', style: { marginBottom: 12 } }, (() => { const s = items.find((x) => x.id === confirmId); return s ? tr('library.forgetConfirm', { name: s.name }) + (s.kind === 'git' ? tr('library.forgetGit') : '') : ''; })()) : null,
        hasWorkspace && items.length ? h('label', { className: 'as-check' }, h('input', { type: 'checkbox', checked: asDefault, onChange: (e) => setAsDefault(e.target.checked) }), tr('field.default')) : null,
      );
    }

    // --------------------------------------------------- the + Append button
    function AppendButton({ sessionId, tr, store, useDocumentPortal }) {
      const Portal = typeof useDocumentPortal === 'function' ? useDocumentPortal() : null;
      const [menu, setMenu] = useState(null); // { left, bottom }
      const [dialog, setDialog] = useState(null);
      const buttonRef = useRef(null);
      const data = store.data || { hosts: [], library: [], sources: [], hasWorkspace: false };
      const openMenu = () => {
        const rect = buttonRef.current.getBoundingClientRect();
        const below = rect.top < 220;
        setMenu({ left: Math.max(8, Math.min(rect.left, window.innerWidth - 210)), ...(below ? { top: rect.bottom + 6 } : { bottom: window.innerHeight - rect.top + 6 }) });
      };
      const pick = (kind) => {
        setMenu(null);
        setDialog(kind);
      };
      const done = () => {
        setDialog(null);
        store.reload();
      };
      const close = () => setDialog(null);
      const common = { Portal, tr, sessionId, hasWorkspace: !!data.hasWorkspace, onClose: close, onDone: done };
      const items = [
        ['local', 'menu.local'],
        ['git', 'menu.git'],
        ['ssh', 'menu.ssh'],
        ['library', 'menu.library'],
      ];
      return h(
        React.Fragment,
        null,
        h('button', { ref: buttonRef, type: 'button', className: 'as-add', title: tr('row.appendTitle'), 'aria-haspopup': 'menu', 'aria-expanded': !!menu, onClick: () => (menu ? setMenu(null) : openMenu()) }, h(Icon, { kind: 'plus' }), tr('row.append')),
        menu
          ? h(
              Layer,
              { Portal, onEscape: () => setMenu(null) },
              h('div', { className: 'as-backdrop', onMouseDown: () => setMenu(null) }),
              h(
                'div',
                { className: 'as-menu', role: 'menu', style: menu, ref: (node) => { if (node && !node.contains(document.activeElement)) { const first = node.querySelector('button'); if (first) first.focus(); } } },
                items.map(([kind, key]) => h('button', { key: kind, type: 'button', role: 'menuitem', className: 'as-menu-item', onClick: () => pick(kind) }, h(Icon, { kind }), tr(key))),
              ),
            )
          : null,
        dialog === 'local' ? h(LocalDialog, common) : null,
        dialog === 'git' ? h(GitDialog, common) : null,
        dialog === 'ssh' ? h(SshDialog, { ...common, data, reload: store.reload }) : null,
        dialog === 'library' ? h(LibraryDialog, { ...common, data, reload: store.reload }) : null,
      );
    }

    // ---------------------------------------------------------- composer row
    function Row({ sessionId, t, useDocumentPortal }) {
      const tr = pickT(t);
      const store = useAppend(sessionId);
      useEffect(() => {
        activeSession = sessionId;
      }, [sessionId]);
      const sources = store.data ? store.data.sources : [];
      const remove = async (source) => {
        try {
          await rpc('source.remove', { sessionId, id: source.id });
        } catch (_) {
          /* the reload shows the truth */
        }
        store.reload();
      };
      return h(
        'div',
        { className: 'as-row', 'data-append-sources': '', onFocus: () => { activeSession = sessionId; }, onMouseEnter: () => { activeSession = sessionId; } },
        sources.length ? h('span', { className: 'as-row-label' }, tr('row.label', { n: sources.length })) : null,
        !store.data && store.error ? h('span', { className: 'as-danger', role: 'status', title: messageOf(tr, store.error) }, '⚠') : null,
        sources.map((s) =>
          h(
            'span',
            { key: s.id, className: 'as-chip', title: tr('kind.' + s.kind) + ': ' + whereOf(s) + (s.description ? '\n' + s.description : '') + '\n' + statusText(tr, s) + (s.isDefault ? '\n' + tr('tab.default') : '') },
            h('button', { type: 'button', className: 'as-chip-main', 'aria-label': tr('row.open', { name: s.name }), onClick: () => show(sessionId, { sourceId: s.id, rel: '' }) }, h(Icon, { kind: s.kind }), h('span', { className: 'as-chip-name' }, s.name), h('span', { className: 'as-dot as-dot-' + toneOf(s.status.state) })),
            h('button', { type: 'button', className: 'as-chip-x', title: tr('row.remove', { name: s.name }), 'aria-label': tr('row.remove', { name: s.name }), onClick: () => remove(s) }, h(Icon, { kind: 'x' })),
          ),
        ),
        h(AppendButton, { sessionId, tr, store, useDocumentPortal }),
      );
    }

    // ------------------------------------------------------------------- tab
    function Preview({ sessionId, source, file, line, tr, inputActions, onClose }) {
      const [wrap, setWrap] = useState(false);
      const [flash, setFlash] = useState(null);
      const bodyRef = useRef(null);
      const ext = (file.rel.split('.').pop() || '').toLowerCase();
      useEffect(() => {
        if (!line || !bodyRef.current || file.loading) return;
        const node = bodyRef.current.querySelector('[data-ln="' + line + '"]');
        if (node && node.scrollIntoView) node.scrollIntoView({ block: 'center' });
      }, [line, file.loading, file.text]);
      const reference = () => {
        const where = source.kind === 'ssh' ? source.name + ':' + (file.absolute || file.rel) : file.absolute || file.rel;
        return where + (line ? ':' + line : '');
      };
      const say = (key) => {
        setFlash(tr(key));
        window.setTimeout(() => setFlash(null), 1600);
      };
      const copy = async () => {
        try {
          await navigator.clipboard.writeText(reference());
          say('tab.copied');
        } catch (_) {
          /* clipboard unavailable */
        }
      };
      const mention = () => {
        try {
          if (inputActions && typeof inputActions.insertText === 'function' && typeof inputActions.captureInsertion === 'function') {
            if (inputActions.insertText(reference() + ' ', inputActions.captureInsertion())) return say('tab.mentioned');
          }
        } catch (_) {
          /* fall back to the clipboard */
        }
        return copy();
      };
      let body;
      if (file.loading) body = h('div', { className: 'as-muted' }, tr('tab.loading'));
      else if (file.error) body = h('div', { className: 'as-error' }, file.error);
      else if (file.binary && IMAGE_TYPES[ext] && file.base64) body = h('img', { className: 'as-img', alt: file.rel, src: 'data:' + IMAGE_TYPES[ext] + ';base64,' + file.base64 });
      else if (file.binary) body = h('div', { className: 'as-muted' }, tr('tab.binary', { size: formatSize(file.size) }));
      else if (ext === 'svg') body = h('img', { className: 'as-img', alt: file.rel, src: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(file.text) });
      else {
        const all = file.text.split(/\r?\n/);
        if (all.length > 1 && all[all.length - 1] === '') all.pop();
        const lines = all.slice(0, MAX_LINES);
        body = h(
          React.Fragment,
          null,
          file.truncated ? h('div', { className: 'as-warn', style: { marginBottom: 6 } }, tr('tab.truncated', { shown: formatSize(1048576), size: formatSize(file.size) })) : null,
          all.length > MAX_LINES ? h('div', { className: 'as-warn', style: { marginBottom: 6 } }, tr('tab.lines', { n: MAX_LINES })) : null,
          h('div', { className: 'as-code' + (wrap ? ' as-wrap' : '') }, lines.map((text, i) => h('div', { key: i, className: 'as-line' + (i + 1 === line ? ' as-hit' : ''), 'data-ln': i + 1 }, h('span', { className: 'as-ln' }, i + 1), h('span', { className: 'as-lt' }, text || ' ')))),
        );
      }
      return h(
        'div',
        { className: 'as-preview' },
        h(
          'div',
          { className: 'as-bar' },
          h('span', { className: 'as-bar-title', title: file.absolute || file.rel }, baseName(file.rel), file.size >= 0 ? h('span', { className: 'as-muted', style: { fontWeight: 400 } }, '  ' + formatSize(file.size)) : null),
          flash ? h('span', { className: 'as-ok' }, flash) : null,
          !file.loading && !file.error && !file.binary ? h('label', { className: 'as-muted', style: { display: 'flex', gap: 4, alignItems: 'center' } }, h('input', { type: 'checkbox', checked: wrap, onChange: (e) => setWrap(e.target.checked) }), tr('tab.wrap')) : null,
          h('button', { type: 'button', className: 'as-btn as-small', onClick: mention, title: reference() }, tr('tab.mention')),
          h('button', { type: 'button', className: 'as-btn as-small', onClick: copy, title: reference() }, tr('tab.copy')),
          h('button', { type: 'button', className: 'as-iconbtn', title: tr('tab.closeFile'), 'aria-label': tr('tab.closeFile'), onClick: onClose }, h(Icon, { kind: 'x' })),
        ),
        h('div', { ref: bodyRef, className: 'as-preview-body' }, body),
      );
    }

    function SourceTree({ sessionId, source, tr, selected, onOpenFile, expandTo }) {
      const [open, setOpen] = useState(() => new Set());
      const [dirs, setDirs] = useState(() => new Map()); // rel -> { loading, entries, truncated, error }
      const loadDir = useCallback(
        async (rel) => {
          setDirs((m) => new Map(m).set(rel, { loading: true, entries: (m.get(rel) || {}).entries || [] }));
          try {
            const r = await rpc('fs.list', { sessionId, id: source.id, rel });
            setDirs((m) => new Map(m).set(rel, { loading: false, entries: r.entries, truncated: r.truncated }));
          } catch (e) {
            setDirs((m) => new Map(m).set(rel, { loading: false, entries: [], error: messageOf(tr, e) }));
          }
        },
        [sessionId, source.id, tr],
      );
      const toggle = (rel) => {
        setOpen((set) => {
          const next = new Set(set);
          if (next.has(rel)) next.delete(rel);
          else {
            next.add(rel);
            if (!dirs.has(rel)) loadDir(rel);
          }
          return next;
        });
      };
      // Open the folders that lead to a requested file.
      const expandSeq = expandTo ? expandTo.seq : 0;
      useEffect(() => {
        if (!expandTo) return;
        const parts = expandTo.rel.split('/').filter(Boolean);
        // A folder target is opened itself; a file target only its parents.
        const depth = expandTo.dir ? parts.length : parts.length - 1;
        const chain = [''];
        for (let i = 0; i < depth; i += 1) chain.push(parts.slice(0, i + 1).join('/'));
        setOpen((set) => new Set([...set, ...chain]));
        chain.forEach((rel) => loadDir(rel));
      }, [expandSeq, loadDir]); // eslint-disable-line react-hooks/exhaustive-deps
      // A finished clone or a new connection makes the root worth reading again.
      const state = source.status.state;
      useEffect(() => {
        if (open.has('') && (state === 'ready' || state === 'connected')) loadDir('');
      }, [state]); // eslint-disable-line react-hooks/exhaustive-deps

      const renderDir = (rel, depth) => {
        const dir = dirs.get(rel);
        if (!dir) return null;
        const pad = { paddingLeft: 6 + depth * 14 };
        const rows = [];
        if (dir.error) rows.push(h('div', { key: 'e', className: 'as-error', style: { margin: '2px 6px 4px ' + (6 + depth * 14) + 'px' } }, dir.error, h('div', null, h('button', { type: 'button', className: 'as-btn as-small', onClick: () => loadDir(rel) }, tr('action.retry')))));
        else if (dir.loading && dir.entries.length === 0) rows.push(h('div', { key: 'l', className: 'as-muted', style: { ...pad, height: 22 } }, tr('tab.loading')));
        else if (dir.entries.length === 0) rows.push(h('div', { key: 'z', className: 'as-muted', style: { ...pad, height: 22 } }, tr('tab.emptyDir')));
        for (const entry of dir.entries) {
          const child = rel ? rel + '/' + entry.name : entry.name;
          const isDir = entry.type === 'dir' || entry.target === 'dir';
          const usable = isDir || entry.type === 'file' || entry.target === 'file';
          rows.push(
            h(
              'button',
              { key: child, type: 'button', className: 'as-node' + (selected === child ? ' as-node-on' : ''), style: pad, disabled: !usable, title: child, onClick: () => (isDir ? toggle(child) : onOpenFile(child)) },
              h(Icon, { kind: isDir ? (open.has(child) ? 'down' : 'open') : 'file' }),
              h('span', { className: 'as-node-name' }, entry.name + (isDir ? '/' : '')),
              !isDir && usable ? h('span', { className: 'as-node-meta' }, formatSize(entry.size)) : null,
            ),
          );
          if (isDir && open.has(child)) rows.push(h(React.Fragment, { key: child + '/' }, renderDir(child, depth + 1)));
        }
        if (dir.truncated) rows.push(h('div', { key: 't', className: 'as-warn', style: pad }, tr('tab.truncatedDir', { n: dir.entries.length })));
        return rows;
      };
      return { open, toggle, body: open.has('') ? renderDir('', 1) : null };
    }

    function SourceBlock({ sessionId, source, tr, store, selected, onOpenFile, expandTo, hasWorkspace }) {
      const tree = SourceTree({ sessionId, source, tr, selected, onOpenFile, expandTo });
      const [busy, setBusy] = useState(false);
      const [error, setError] = useState(null);
      const act = async (task) => {
        setBusy(true);
        setError(null);
        try {
          await task();
        } catch (e) {
          setError(messageOf(tr, e));
        } finally {
          setBusy(false);
          store.reload();
        }
      };
      const expanded = tree.open.has('');
      return h(
        'div',
        { 'data-as-source': source.id },
        h(
          'div',
          { className: 'as-src' },
          h(
            'button',
            { type: 'button', className: 'as-node', 'aria-expanded': expanded, title: whereOf(source), onClick: () => tree.toggle('') },
            h(Icon, { kind: expanded ? 'down' : 'open' }),
            h(Icon, { kind: source.kind }),
            h('span', { className: 'as-node-name' }, source.name),
            h('span', { className: 'as-dot as-dot-' + toneOf(source.status.state), title: statusText(tr, source) }),
          ),
          source.kind === 'git' ? h('button', { type: 'button', className: 'as-iconbtn', disabled: busy || source.status.state === 'cloning', title: tr('git.refresh'), 'aria-label': tr('git.refresh'), onClick: () => act(() => rpc('git.refresh', { id: source.id })) }, h(Icon, { kind: 'refresh' })) : null,
          h('button', { type: 'button', className: 'as-iconbtn', disabled: busy, title: tr('action.remove'), 'aria-label': tr('row.remove', { name: source.name }), onClick: () => act(() => rpc('source.remove', { sessionId, id: source.id })) }, h(Icon, { kind: 'x' })),
        ),
        expanded
          ? h(
              'div',
              { className: 'as-src-info' },
              h('div', { className: 'as-mono' }, whereOf(source)),
              source.kind === 'git' ? h('div', { className: 'as-mono' }, (source.ref || source.branch ? (source.ref || source.branch) + '  ·  ' : '') + source.path + (source.head ? '  ·  ' + source.head.slice(0, 10) : '') + (source.auth ? '  ·  ' + source.auth : '')) : null,
              source.description ? h('div', null, source.description) : null,
              h('div', { className: source.status.state === 'error' || source.status.state === 'missing' ? 'as-danger' : '' }, statusText(tr, source), source.kind === 'git' && source.fetchedAt ? '  ·  ' + tr('git.fetched', { time: new Date(source.fetchedAt).toLocaleString() }) : ''),
              hasWorkspace
                ? h('label', { style: { display: 'flex', gap: 6, alignItems: 'center', cursor: 'pointer' } }, h('input', { type: 'checkbox', checked: !!source.isDefault, disabled: busy, onChange: (e) => act(() => rpc('source.setDefault', { sessionId, id: source.id, value: e.target.checked })) }), tr('field.default'))
                : null,
              error ? h('div', { className: 'as-danger' }, error) : null,
            )
          : null,
        tree.body,
      );
    }

    function AppendedTab({ sessionId, t, useDocumentPortal, inputActions }) {
      const tr = pickT(t);
      const store = useAppend(sessionId);
      const [file, setFile] = useState(null); // { sourceId, rel, line, loading, ... }
      const [expand, setExpand] = useState({ sourceId: null, rel: null, seq: 0 });
      const seq = useRef(0);
      const seen = useRef(0);
      const [, bump] = useState(0);

      const openFile = useCallback(
        async (sourceId, rel, line) => {
          const mine = ++seq.current;
          setFile({ sourceId, rel, line: line || 0, loading: true, size: -1 });
          try {
            const r = await rpc('fs.read', { sessionId, id: sourceId, rel });
            if (mine === seq.current) setFile({ sourceId, line: line || 0, ...r });
          } catch (e) {
            if (mine !== seq.current) return;
            if (e && e.code === 'is-directory') {
              // The target is a folder: open it in the tree instead of previewing it.
              setFile(null);
              focus.seq += 1;
              setExpand({ sourceId, rel, dir: true, seq: focus.seq });
            } else setFile({ sourceId, rel, line: 0, size: -1, error: messageOf(tr, e) });
          }
        },
        [sessionId, tr],
      );

      useEffect(() => {
        const fn = () => bump((n) => n + 1);
        focus.subs.add(fn);
        return () => focus.subs.delete(fn);
      }, []);
      const target = focus.bySession.get(sessionId);
      useEffect(() => {
        if (!target || target.seq === seen.current) return;
        seen.current = target.seq;
        setExpand({ sourceId: target.sourceId, rel: target.rel || '', dir: false, seq: target.seq });
        if (target.rel) openFile(target.sourceId, target.rel, target.line);
        const node = document.querySelector('[data-as-source="' + target.sourceId + '"]');
        if (node && node.scrollIntoView) node.scrollIntoView({ block: 'nearest' });
      }, [target, openFile]);

      const data = store.data;
      const sources = data ? data.sources : [];
      const current = file ? sources.find((s) => s.id === file.sourceId) : null;
      useEffect(() => {
        const panel = 'appended';
        const publish = entry => {
          const api = window.__dshPanelContext;
          if (api) return api.publish(sessionId, panel, entry);
          const queue = window.__dshPanelContextQueue ||= new Map();
          queue.set(sessionId + '\n' + panel, [sessionId, panel, entry]);
        };
        if (!current || !file?.rel || file.loading || file.error) return void publish(null);
        const context = JSON.stringify({type:'appended_file', source:current.name, sourceId:current.id, path:file.rel, line:file.line || undefined});
        publish({title:'Appended',chip:file.rel.split('/').pop(),sig:context,context});
      }, [sessionId, current, file]);
      useEffect(() => () => {
        const api = window.__dshPanelContext;
        if (api) api.publish(sessionId, 'appended', null);
      }, [sessionId]);

      let content;
      if (!data && store.error) content = h('div', { className: 'as-empty' }, h('div', { className: 'as-error' }, messageOf(tr, store.error)), h('button', { type: 'button', className: 'as-btn', onClick: store.reload }, tr('action.retry')));
      else if (!data) content = h('div', { className: 'as-empty as-muted' }, tr('tab.loading'));
      else if (sources.length === 0) content = h('div', { className: 'as-empty' }, h('strong', null, tr('tab.empty')), h('span', { className: 'as-muted' }, tr('tab.emptyHint')), h(AppendButton, { sessionId, tr, store, useDocumentPortal }));
      else {
        content = h(
          React.Fragment,
          null,
          h(
            'div',
            { className: 'as-tree' },
            sources.map((source) =>
              h(SourceBlock, {
                key: source.id,
                sessionId,
                source,
                tr,
                store,
                hasWorkspace: !!data.hasWorkspace,
                selected: file && file.sourceId === source.id ? file.rel : null,
                onOpenFile: (rel) => openFile(source.id, rel, 0),
                expandTo: expand.sourceId === source.id ? expand : null,
              }),
            ),
          ),
          file && current ? h(Preview, { key: file.sourceId + '|' + file.rel, sessionId, source: current, file, line: file.line, tr, inputActions, onClose: () => setFile(null) }) : null,
        );
      }
      return h(
        'div',
        { className: 'as-tab', 'data-append-sources': '' },
        h('div', { className: 'as-bar' }, h('span', { className: 'as-bar-title' }, sources.length ? tr('row.label', { n: sources.length }) : tr('tab.title')), sources.length ? h(AppendButton, { sessionId, tr, store, useDocumentPortal }) : null),
        content,
      );
    }

    return {
      inject: ['slots', 'locale', 'sidebarRight', 'sidebarRightTabs'],
      apply(ctx) {
        appCtx = ctx;
        ctx.effect(() => () => {
          appCtx = null;
        }, 'append-sources: app handle');
        ctx.effect(() => {
          const style = document.createElement('style');
          style.setAttribute('data-append-sources', '');
          style.textContent = CSS_TEXT;
          document.head.appendChild(style);
          return () => style.remove();
        }, 'append-sources: styles');
        ctx.effect(() => {
          const disposers = Object.entries({ en, ko }).map(([id, dict]) => ctx.locale.register(NS, id, dict));
          return () => disposers.forEach((dispose) => dispose());
        }, 'append-sources: dictionaries');
        boundT = ctx.locale.bind(NS);
        ctx.effect(
          () =>
            ctx.sidebarRightTabs.register({
              id: TAB_ID,
              kind: TAB_KIND,
              title: () => boundT('tab.title'),
              keepMounted: true,
              guide: [{ id: 'open', order: 72, title: () => boundT('guide.title'), description: () => boundT('guide.description'), icon: GuideIcon }],
            }),
          'append-sources: tab type',
        );
        ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({ name: 'sidebar.right.pane.tab', key: TAB_ID, locale: NS }, AppendedTab));
        ctx.slots.inject('conversation.input.dock', () => ctx.slots.register({ name: 'conversation.input.dock', id: 'append-sources', order: 30, locale: NS, label: () => boundT('tab.title') }, Row));
        // Other plugins point at a file of an appended source: { source: id or name, path, line?, sessionId? }.
        ctx.effect(() => {
          const api = {
            async open(request) {
              const input = request || {};
              const sessionId = input.sessionId || activeSession;
              if (!sessionId) return false;
              try {
                const located = await rpc('fs.locate', { sessionId, source: String(input.source || ''), path: String(input.path || '') });
                show(sessionId, { sourceId: located.source.id, rel: located.rel, line: Number(input.line) > 0 ? Math.floor(Number(input.line)) : 0 });
                return true;
              } catch (error) {
                console.error('[append-sources] open failed:', error && error.message ? error.message : error);
                return false;
              }
            },
          };
          window.__dshAppendSources = api;
          return () => {
            if (window.__dshAppendSources === api) delete window.__dshAppendSources;
          };
        }, 'append-sources: open handle');
        ctx.effect(
          () => () => {
            stores.forEach((store) => {
              if (store.controller) store.controller.abort();
              clearTimeout(store.timer);
              clearTimeout(store.linger);
            });
            stores.clear();
            focus.bySession.clear();
            focus.subs.clear();
          },
          'append-sources: streams',
        );
      },
    };
  },
});
