window.__ModuleLoader__.load({
  id: '@local/html-doc',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useState, useEffect, useMemo, useRef, useCallback } = React;

    const NS = 'html-doc';
    const TAB_ID = '@local/html-doc';
    const TAB_KIND = 'htmldoc';
    const FILE_ID = '@local/html-doc/file';
    const FILE_KIND = 'htmldoc-file';
    const RPC = '/x/html-doc/rpc';
    const PANEL = 'html';
    const MODE_KEY = 'html-doc.mode.v1';
    const DOC_RE = /\.(html?|md|markdown)$/i;

    // ------------------------------------------------------------------ text
    const en = {
      'tab.title': 'Document',
      'button.label': 'Document review',
      'empty.title': 'Review an HTML or Markdown document',
      'empty.hint': 'Click an .html or .md file in the chat or the file tree, ask the agent to open one, or enter a path.',
      'path.placeholder': 'docs/guide.md',
      'path.open': 'Open',
      'list.loading': 'Looking for documents…',
      'list.title': 'Documents in this workspace',
      'list.none': 'No .html or .md files found.',
      'mode.label': 'Mode',
      'mode.read': 'Read',
      'mode.text': 'Select text',
      'mode.pick': 'Pick element',
      'mode.area': 'Area',
      'mode.hint.read': 'Reading. Switch to a selection mode to point at something.',
      'mode.hint.text': 'Drag over text to select it.',
      'mode.hint.pick': 'Hover and click an element.',
      'mode.hint.area': 'Drag a rectangle over the page.',
      'zoom.in': 'Zoom in',
      'zoom.out': 'Zoom out',
      'zoom.reset': 'Reset zoom',
      'reload': 'Reload',
      'fallback': 'Default viewer',
      'notes.title': 'Notes {n}',
      'notes.hide': 'Hide notes',
      'notes.show': 'Show notes',
      'notes.send': 'Send memos ({n})',
      'notes.empty': 'Select something, then add a memo or ask a question about it.',
      'sel.text': 'Text',
      'sel.element': 'Element',
      'sel.area': 'Area',
      'sel.chat': 'Goes with your next chat message.',
      'sel.memo': 'Memo',
      'sel.ask': 'Ask',
      'sel.clear': 'Clear',
      'draft.memo': 'Memo for the agent (applied when you send memos)',
      'draft.question': 'Question about the selection',
      'draft.save': 'Add memo',
      'draft.send': 'Ask agent',
      'draft.cancel': 'Cancel',
      'note.memo': 'Memo',
      'note.question': 'Question',
      'note.sent': 'Sent',
      'note.resolved': 'Done',
      'note.missing': 'Text not found',
      'note.reply': 'Agent: {text}',
      'note.edit': 'Edit',
      'note.save': 'Save',
      'note.send': 'Send',
      'note.delete': 'Delete',
      'status.reloaded': 'Reloaded: the file changed.',
      'status.sent': 'Sent to the agent.',
      'status.sentMemos': '{n} memo(s) sent to the agent.',
      'status.failed': 'Failed: {message}',
      'status.unavailable': 'The session is unavailable.',
      'status.csp': 'The page blocked the document frame (security policy). Use the default viewer.',
      'error.read': 'Cannot open the document: {message}',
      'loading': 'Loading…',
    };
    const ko = {
      'tab.title': '문서',
      'button.label': '문서 검토',
      'empty.title': 'HTML·Markdown 문서 검토',
      'empty.hint': '채팅이나 파일 목록에서 .html·.md 파일을 누르거나, 에이전트에게 열어 달라고 하거나, 경로를 입력하세요.',
      'path.placeholder': 'docs/guide.md',
      'path.open': '열기',
      'list.loading': '문서를 찾는 중…',
      'list.title': '이 워크스페이스의 문서',
      'list.none': '.html이나 .md 파일이 없어요.',
      'mode.label': '모드',
      'mode.read': '읽기',
      'mode.text': '글 선택',
      'mode.pick': '요소 선택',
      'mode.area': '영역',
      'mode.hint.read': '읽기 모드예요. 무언가를 가리키려면 선택 모드로 바꾸세요.',
      'mode.hint.text': '글을 드래그해서 고르세요.',
      'mode.hint.pick': '요소 위에 올리고 클릭하세요.',
      'mode.hint.area': '페이지 위에 사각형을 드래그하세요.',
      'zoom.in': '확대',
      'zoom.out': '축소',
      'zoom.reset': '배율 초기화',
      'reload': '새로고침',
      'fallback': '기본 뷰어',
      'notes.title': '메모 {n}',
      'notes.hide': '메모 숨기기',
      'notes.show': '메모 보기',
      'notes.send': '메모 보내기 ({n})',
      'notes.empty': '무언가를 고른 뒤 메모를 남기거나 질문하세요.',
      'sel.text': '글',
      'sel.element': '요소',
      'sel.area': '영역',
      'sel.chat': '다음 채팅 메시지와 함께 전달돼요.',
      'sel.memo': '메모',
      'sel.ask': '질문',
      'sel.clear': '해제',
      'draft.memo': '에이전트에게 남길 메모 (메모 보내기로 전달)',
      'draft.question': '선택한 부분에 대한 질문',
      'draft.save': '메모 추가',
      'draft.send': '에이전트에게 묻기',
      'draft.cancel': '취소',
      'note.memo': '메모',
      'note.question': '질문',
      'note.sent': '보냄',
      'note.resolved': '완료',
      'note.missing': '글을 찾지 못함',
      'note.reply': '에이전트: {text}',
      'note.edit': '수정',
      'note.save': '저장',
      'note.send': '보내기',
      'note.delete': '삭제',
      'status.reloaded': '파일이 바뀌어서 다시 불러왔어요.',
      'status.sent': '에이전트에게 보냈어요.',
      'status.sentMemos': '메모 {n}개를 에이전트에게 보냈어요.',
      'status.failed': '실패: {message}',
      'status.unavailable': '세션을 사용할 수 없어요.',
      'status.csp': '보안 정책 때문에 문서 창을 열지 못했어요. 기본 뷰어를 쓰세요.',
      'error.read': '문서를 열 수 없어요: {message}',
      'loading': '불러오는 중…',
    };
    const DICTS = { en, ko };

    // ------------------------------------------------------------ app handles
    let appCtx = null;
    let boundT = null;
    const getRemote = () => (appCtx ? appCtx.remote : undefined);
    const pickT = (t) => t || boundT || ((key) => key);
    const errText = (error) => (error && error.message ? error.message : String(error));
    const clip = (text, max) => {
      const s = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
      return s.length > max ? s.slice(0, max - 1) + '…' : s;
    };

    async function rpc(method, args) {
      const response = await fetch(RPC, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json', 'x-dsh-html-doc': '1' },
        body: JSON.stringify({ method, args: args || {} }),
      });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const body = await response.json();
      if (!body.ok) throw new Error(body.error && body.error.message ? body.error.message : 'error');
      return body.value;
    }

    function publish(sessionId, entry) {
      const api = window.__dshPanelContext;
      if (api) return api.publish(sessionId, PANEL, entry);
      const queue = window.__dshPanelContextQueue || (window.__dshPanelContextQueue = new Map());
      queue.set(sessionId + '\n' + PANEL, [sessionId, PANEL, entry]);
    }

    // ---------------------------------------------------------- file addresses
    const FILE_PREFIX = 'dsh-resource://file/';
    const encSeg = (segment) => encodeURIComponent(segment).replace(/%3A/gi, ':');
    function fileAddress(sessionId, path) {
      const normalized = path.replace(/\\/g, '/').replace(/^(?:\.\/)+/, '');
      return FILE_PREFIX + 'session/' + encSeg(sessionId) + '/' + normalized.split('/').map(encSeg).join('/');
    }
    function parseFileAddress(address) {
      try {
        if (typeof address !== 'string' || !address.startsWith(FILE_PREFIX)) return undefined;
        const end = address.search(/[?#]/);
        const [scope, ...rest] = address.slice(FILE_PREFIX.length, end === -1 ? undefined : end).split('/');
        if (scope === 'session') {
          const [id, ...segments] = rest;
          if (!id || segments.length === 0) return undefined;
          return { scope, sessionId: decodeURIComponent(id), path: segments.map(decodeURIComponent).join('/') };
        }
        if (scope === 'absolute') {
          const unc = rest[0] === '' && rest.length > 1;
          const segments = (unc ? rest.slice(1) : rest).map(decodeURIComponent);
          if (segments.length === 0 || segments[0] === '') return undefined;
          if (unc) return { scope, path: '//' + segments.join('/') };
          return { scope, path: /^[A-Za-z]:$/.test(segments[0]) ? segments.join('/') : '/' + segments.join('/') };
        }
      } catch (_) {
        /* malformed address */
      }
      return undefined;
    }
    function baseName(address) {
      const name = String(address).replace(/[?#].*$/, '').split('/').pop() || '';
      try {
        return decodeURIComponent(name);
      } catch (_) {
        return name;
      }
    }
    function openFile(sessionId, path, tab) {
      const address = fileAddress(sessionId, path);
      if (tab && tab.actions && tab.actions.openResource) {
        tab.actions.openResource(address, { replaceTab: true });
        return;
      }
      const sidebar = appCtx && appCtx.get('sidebarRight');
      if (sidebar) sidebar.openResource(address);
    }
    /** Resolve a link of the document against the document's own path (POSIX-style). */
    function joinPath(docPath, href) {
      const clean = href.split(/[?#]/)[0];
      if (/^[A-Za-z]:[\\/]/.test(clean) || clean.startsWith('/')) return clean;
      const parts = docPath.replace(/\\/g, '/').split('/');
      parts.pop();
      for (const seg of decodeURIComponent(clean).split('/')) {
        if (seg === '..') parts.pop();
        else if (seg && seg !== '.') parts.push(seg);
      }
      return parts.join('/');
    }

    // ---------------------------------------- reading the agent's tool results
    function makeSelector(toolName, pick) {
      const cache = { nodes: null, value: '' };
      return (snapshot) => {
        const nodes = snapshot && snapshot.legacy ? snapshot.legacy.nodes : null;
        if (!nodes) return '';
        if (cache.nodes === nodes) return cache.value;
        let value = '';
        for (let i = nodes.length - 1; i >= 0; i--) {
          const node = nodes[i];
          if (node.kind !== 'tool-result' || node.name !== toolName || node.isError) continue;
          value = pick(node);
          if (value) break;
        }
        cache.nodes = nodes;
        cache.value = value;
        return value;
      };
    }
    const selectLatestOpen = makeSelector('doc_open', (node) => {
      try {
        const args = JSON.parse(node.call ? node.call.argsRaw : '');
        return args && typeof args.path === 'string' ? node.callId + '|' + args.path.trim() : '';
      } catch (_) {
        return '';
      }
    });
    const selectLatestResolve = makeSelector('doc_note_resolve', (node) => node.callId || 'x');

    // ------------------------------------------------------------------ styles
    const CSS_TEXT = `
.hd-root{display:flex;flex-direction:column;height:100%;min-height:260px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-size:12px;line-height:18px}
.hd-bar{display:flex;align-items:center;gap:6px;padding:6px 10px;border-bottom:1px solid var(--dsw-alias-border-l1);flex:none;flex-wrap:wrap}
.hd-file{flex:1 1 120px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:500}
.hd-sep{width:1px;height:16px;background:var(--dsw-alias-border-l1);flex:none}
.hd-muted{color:var(--dsw-alias-label-secondary)}
.hd-btn{flex:none;box-sizing:border-box;height:28px;padding:0 10px;border:0;border-radius:var(--dsw-radius-sm,8px);background:transparent;box-shadow:inset 0 0 0 var(--dsh-hairline-width,.5px) var(--dsw-alias-border-l3);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;line-height:18px;cursor:pointer;white-space:nowrap}
.hd-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}
.hd-btn:active:not(:disabled){background:var(--dsw-alias-interactive-bg-active)}
.hd-btn:disabled{opacity:.4;cursor:not-allowed}
.hd-btn:focus-visible,.hd-open:focus-visible,.hd-link:focus-visible,.hd-seg button:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px}
.hd-btn-icon{width:28px;padding:0}
.hd-btn-primary{background:var(--dsw-alias-button-primary-fill);box-shadow:none;color:var(--dsw-alias-label-primary-foreground)}
.hd-btn-primary:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover)}
.hd-btn-danger{color:var(--dsw-alias-state-error-primary)}
.hd-seg{display:inline-flex;flex:none;padding:2px;gap:2px;border-radius:var(--dsw-radius-sm,8px);box-shadow:inset 0 0 0 var(--dsh-hairline-width,.5px) var(--dsw-alias-border-l3)}
.hd-seg button{height:24px;padding:0 8px;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;cursor:pointer;white-space:nowrap}
.hd-seg button:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.hd-seg button[aria-pressed="true"]{background:var(--dsw-alias-button-ghost-active-fill);box-shadow:inset 0 0 0 1px var(--dsw-alias-button-ghost-active-border);color:var(--dsw-alias-label-primary)}
.hd-zoom{min-width:40px;text-align:center;font-variant-numeric:tabular-nums}
.hd-body{display:flex;flex:1 1 auto;min-height:0}
.hd-narrow .hd-body{flex-direction:column}
.hd-stage{position:relative;flex:1 1 auto;min-width:0;min-height:0;display:flex;flex-direction:column;background:var(--dsw-alias-bg-layer-2)}
.hd-frame{flex:1 1 auto;width:100%;min-height:0;border:0;background:#fff;display:block}
.hd-hint{flex:none;padding:4px 10px;border-top:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary);font-size:11px}
.hd-selbar{flex:none;display:flex;flex-direction:column;gap:6px;padding:8px 10px;border-top:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-base)}
.hd-selrow{display:flex;align-items:center;gap:6px;min-width:0}
.hd-pill{display:inline-flex;align-items:center;height:20px;padding:0 8px;border-radius:999px;background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary);font-size:11px;flex:none}
.hd-seltext{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.hd-area{box-sizing:border-box;width:100%;min-height:56px;resize:vertical;padding:6px 8px;border:0;border-radius:var(--dsw-radius-sm,8px);box-shadow:inset 0 0 0 var(--dsh-hairline-width,.5px) var(--dsw-alias-border-l3);background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px}
.hd-area:focus{outline:none;box-shadow:inset 0 0 0 1px var(--dsw-alias-state-business-primary)}
.hd-side{flex:0 0 260px;min-width:0;display:flex;flex-direction:column;border-left:1px solid var(--dsw-alias-border-l1);min-height:0}
.hd-narrow .hd-side{flex:0 0 40%;border-left:0;border-top:1px solid var(--dsw-alias-border-l1)}
.hd-side-head{display:flex;align-items:center;gap:6px;padding:8px 10px;flex:none}
.hd-list{flex:1 1 auto;overflow:auto;padding:0 10px 10px;display:flex;flex-direction:column;gap:8px;min-height:0}
.hd-card{padding:8px;border-radius:var(--dsw-radius-sm,8px);box-shadow:inset 0 0 0 var(--dsh-hairline-width,.5px) var(--dsw-alias-border-l3);cursor:pointer;display:flex;flex-direction:column;gap:6px}
.hd-card:hover{background:var(--dsw-alias-interactive-bg-hover)}
.hd-card-sel{box-shadow:inset 0 0 0 1px var(--dsw-alias-state-business-primary)}
.hd-card-head{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.hd-tag{display:inline-flex;align-items:center;height:18px;padding:0 6px;border-radius:999px;background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary);font-size:11px}
.hd-tag-done{color:var(--dsw-alias-state-success-primary,#2ea043)}
.hd-tag-warn{color:var(--dsw-alias-state-warning-primary,#bf8700)}
.hd-quote{margin:0;padding:2px 0 2px 8px;border-left:2px solid var(--dsw-alias-border-l3);color:var(--dsw-alias-label-secondary);overflow:hidden;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;white-space:pre-wrap}
.hd-text{margin:0;white-space:pre-wrap;overflow-wrap:anywhere}
.hd-reply{margin:0;color:var(--dsw-alias-label-secondary);white-space:pre-wrap}
.hd-actions{display:flex;gap:6px;flex-wrap:wrap}
.hd-spacer{margin-left:auto}
.hd-status{flex:none;padding:4px 10px;font-size:11px;border-top:1px solid var(--dsw-alias-border-l1)}
.hd-status-error{color:var(--dsw-alias-state-error-primary)}
.hd-center{flex:1 1 auto;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;padding:24px;text-align:center}
.hd-error{color:var(--dsw-alias-state-error-primary);max-width:420px;overflow-wrap:anywhere}
.hd-input{flex:1 1 auto;min-width:0;box-sizing:border-box;height:28px;padding:0 8px;border:0;border-radius:var(--dsw-radius-sm,8px);box-shadow:inset 0 0 0 var(--dsh-hairline-width,.5px) var(--dsw-alias-border-l3);background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px}
.hd-input:focus{outline:none;box-shadow:inset 0 0 0 1px var(--dsw-alias-state-business-primary)}
.hd-files{display:flex;flex-direction:column;align-items:stretch;width:100%;max-width:420px;max-height:260px;overflow:auto}
.hd-link{border:0;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;text-align:left;padding:4px 8px;border-radius:6px;cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.hd-link:hover{background:var(--dsw-alias-interactive-bg-hover)}
.hd-open{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;padding:0;border:0;border-radius:var(--dsw-radius-sm,8px);background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;flex:none}
.hd-open:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
`;

    function DocIcon() {
      return h(
        'svg',
        { viewBox: '0 0 16 16', width: 16, height: 16, fill: 'none', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, focusable: false },
        h('path', { d: 'M4 1.5h5l3.5 3.5v8.5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-11a1 1 0 0 1 1-1z' }),
        h('path', { d: 'M9 1.5V5h3.5' }),
        h('path', { d: 'M6.5 8 5 9.5 6.5 11M9.5 8 11 9.5 9.5 11' }),
      );
    }

    // ------------------------------------------------------------------ notes
    function NoteCard({ note, selected, resolved, tr, onSelect, onChange, onDelete, onSend, busy }) {
      const [editing, setEditing] = useState(false);
      const [value, setValue] = useState(note.text);
      const done = resolved !== undefined;
      return h(
        'div',
        { className: 'hd-card' + (selected ? ' hd-card-sel' : ''), 'data-hd-note': note.id, onClick: () => onSelect(note.id) },
        h(
          'div',
          { className: 'hd-card-head' },
          h('strong', null, '#' + note.id),
          h('span', { className: 'hd-tag' }, note.kind === 'question' ? tr('note.question') : tr('note.memo')),
          note.sel !== 'text' ? h('span', { className: 'hd-tag' }, tr('sel.' + note.sel)) : null,
          done ? h('span', { className: 'hd-tag hd-tag-done' }, tr('note.resolved')) : note.status === 'sent' ? h('span', { className: 'hd-tag' }, tr('note.sent')) : null,
          note.missing ? h('span', { className: 'hd-tag hd-tag-warn' }, tr('note.missing')) : null,
        ),
        note.quote ? h('blockquote', { className: 'hd-quote' }, note.quote) : null,
        editing
          ? h('textarea', { className: 'hd-area', value, autoFocus: true, onChange: (e) => setValue(e.target.value), onClick: (e) => e.stopPropagation() })
          : h('p', { className: 'hd-text' }, note.text || ' '),
        done && resolved.reply ? h('p', { className: 'hd-reply' }, tr('note.reply', { text: resolved.reply })) : null,
        h(
          'div',
          { className: 'hd-actions', onClick: (e) => e.stopPropagation() },
          editing
            ? [
                h('button', { key: 's', type: 'button', className: 'hd-btn hd-btn-primary', onClick: () => { onChange(note.id, { text: value.trim() }); setEditing(false); } }, tr('note.save')),
                h('button', { key: 'c', type: 'button', className: 'hd-btn', onClick: () => { setValue(note.text); setEditing(false); } }, tr('draft.cancel')),
              ]
            : [
                h('button', { key: 'e', type: 'button', className: 'hd-btn', onClick: () => { setValue(note.text); setEditing(true); } }, tr('note.edit')),
                note.status !== 'sent' ? h('button', { key: 'n', type: 'button', className: 'hd-btn', disabled: busy, onClick: () => onSend(note) }, tr('note.send')) : null,
                h('button', { key: 'd', type: 'button', className: 'hd-btn hd-btn-danger hd-spacer', onClick: () => onDelete(note.id) }, tr('note.delete')),
              ],
        ),
      );
    }

    // ----------------------------------------------------------------- viewer
    const ZOOMS = [0.5, 0.67, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];
    const loadMode = () => {
      try {
        const v = window.localStorage.getItem(MODE_KEY);
        return v === 'read' || v === 'pick' || v === 'area' ? v : 'text';
      } catch (_) {
        return 'text';
      }
    };

    function Viewer({ sessionId, path, useChat, tr, onFallback }) {
      const [info, setInfo] = useState(null);
      const [error, setError] = useState('');
      const [rev, setRev] = useState(0); // bumps on file change or Reload
      const [frameKey, setFrameKey] = useState(0);
      const [mode, setMode] = useState(loadMode);
      const [zoom, setZoom] = useState(1);
      const [notes, setNotes] = useState([]);
      const [resolved, setResolved] = useState({});
      const [sel, setSel] = useState(null);
      const [draft, setDraft] = useState(null); // { kind: 'memo'|'question', text }
      const [activeId, setActiveId] = useState(0);
      const [status, setStatus] = useState(null);
      const [busy, setBusy] = useState(false);
      const [showNotes, setShowNotes] = useState(true);
      const [narrow, setNarrow] = useState(false);
      const frameRef = useRef(null);
      const rootRef = useRef(null);
      const scrollY = useRef(0);
      const pendingFlash = useRef('');
      const readyRef = useRef(false);
      const notesLoaded = useRef(false);
      const channel = info ? info.frame.split('/').filter(Boolean).pop().slice(0, 12) : '';
      const resolveMarker = useChat(selectLatestResolve);

      // Width: side-by-side notes or stacked.
      useEffect(() => {
        const el = rootRef.current;
        if (!el || typeof ResizeObserver === 'undefined') return undefined;
        const ro = new ResizeObserver(() => setNarrow(el.clientWidth < 640));
        ro.observe(el);
        return () => ro.disconnect();
      }, []);

      // Open (and re-open after a change): get the frame URL, notes and the change to flash.
      useEffect(() => {
        let dead = false;
        (async () => {
          try {
            const value = await rpc('open', { sessionId, path });
            if (dead) return;
            setInfo(value);
            setError('');
            if (!notesLoaded.current || rev === 0) setNotes(value.notes || []);
            notesLoaded.current = true;
            setResolved(value.resolved || {});
            pendingFlash.current = value.flash || '';
            readyRef.current = false;
            setFrameKey((k) => k + 1);
            if (rev > 0) setStatus({ kind: 'ok', text: tr('status.reloaded') });
          } catch (e) {
            if (!dead) setError(errText(e));
          }
        })();
        return () => {
          dead = true;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [sessionId, path, rev]);

      // The agent resolved notes: read them again.
      const firstResolve = useRef(resolveMarker);
      useEffect(() => {
        if (resolveMarker === firstResolve.current) return;
        firstResolve.current = resolveMarker;
        rpc('open', { sessionId, path })
          .then((value) => setResolved(value.resolved || {}))
          .catch(() => {});
      }, [resolveMarker, sessionId, path]);

      // Follow the file on the Host: a change reloads the frame in place.
      useEffect(() => {
        const remote = getRemote();
        if (!remote || typeof remote.$stream !== 'function' || !remote.workspaceFiles) return undefined;
        let disposed = false;
        let timer = null;
        let stream = null;
        const bump = () => {
          window.clearTimeout(timer);
          timer = window.setTimeout(() => {
            if (!disposed) setRev((v) => v + 1);
          }, 350);
        };
        try {
          stream = remote.$stream({
            name: 'html-doc ' + path,
            open: (lifetime) => remote.workspaceFiles.changes(sessionId, path, lifetime),
            ended: () => new Error('html-doc watch ended: ' + path),
          });
        } catch (_) {
          return undefined;
        }
        (async () => {
          let readyOnce = false;
          try {
            for await (const item of stream) {
              if (disposed) return;
              const frame = item.value;
              if (frame.kind === 'ready') {
                item.accept();
                if (readyOnce) bump();
                readyOnce = true;
              } else if (frame.kind === 'change' && frame.change && !frame.change.absent) {
                bump();
              }
            }
          } catch (_) {
            /* watching stopped; Reload still works */
          }
        })();
        return () => {
          disposed = true;
          window.clearTimeout(timer);
          try {
            const closing = stream.dispose();
            if (closing && closing.catch) closing.catch(() => {});
          } catch (_) {
            /* closed */
          }
        };
      }, [sessionId, path]);

      const send = useCallback((msg) => {
        const win = frameRef.current && frameRef.current.contentWindow;
        if (!win) return;
        try {
          win.postMessage(Object.assign({ target: 'dsh-html-doc' }, msg), '*');
        } catch (_) {
          /* frame gone */
        }
      }, []);

      const notesForFrame = useCallback(
        (list) => list.filter((n) => n.quote).map((n) => ({ id: n.id, quote: n.quote, prefix: n.prefix, suffix: n.suffix, start: n.start, done: !!resolved[n.id] })),
        [resolved],
      );

      // Messages from the frame: opaque origin ("null"), our frame's window, our channel.
      useEffect(() => {
        const onMessage = (ev) => {
          const frame = frameRef.current;
          if (!frame || ev.source !== frame.contentWindow) return;
          const msg = ev.data;
          if (!msg || msg.source !== 'dsh-html-doc' || msg.channel !== channel) return;
          if (msg.type === 'ready') {
            readyRef.current = true;
            send({ type: 'mode', mode });
            send({ type: 'zoom', value: zoom });
            send({ type: 'notes', notes: notesForFrame(notes), active: activeId });
            if (pendingFlash.current) {
              send({ type: 'flash', quote: pendingFlash.current });
              pendingFlash.current = '';
            }
          } else if (msg.type === 'selection') {
            setSel(msg.sel || null);
            if (!msg.sel) setDraft(null);
          } else if (msg.type === 'scroll') {
            scrollY.current = Number(msg.y) || 0;
          } else if (msg.type === 'note-click') {
            setActiveId(msg.id);
            setShowNotes(true);
            const card = rootRef.current && rootRef.current.querySelector('[data-hd-note="' + Number(msg.id) + '"]');
            if (card) card.scrollIntoView({ block: 'nearest' });
          } else if (msg.type === 'anchors') {
            const missing = new Set(msg.missing || []);
            const placed = new Map((msg.placed || []).map((p) => [p.id, p]));
            setNotes((list) => {
              let changed = false;
              const next = list.map((n) => {
                const m = missing.has(n.id);
                const p = placed.get(n.id);
                const start = p ? p.start : n.start;
                if (m !== !!n.missing || start !== n.start) {
                  changed = true;
                  return { ...n, missing: m, start };
                }
                return n;
              });
              return changed ? next : list;
            });
          } else if (msg.type === 'link') {
            const href = String(msg.href || '');
            if (/^https?:\/\//i.test(href) || /^mailto:/i.test(href)) {
              window.open(href, '_blank', 'noopener,noreferrer');
            } else if (DOC_RE.test(href.split(/[?#]/)[0])) {
              openFile(sessionId, joinPath(path, href), null);
            }
          }
        };
        window.addEventListener('message', onMessage);
        return () => window.removeEventListener('message', onMessage);
      }, [channel, mode, zoom, notes, activeId, notesForFrame, send, sessionId, path]);

      // Keep the frame in step with mode, zoom and notes.
      useEffect(() => {
        try {
          window.localStorage.setItem(MODE_KEY, mode);
        } catch (_) {
          /* storage unavailable */
        }
        if (readyRef.current) send({ type: 'mode', mode });
        if (mode === 'read') setSel(null);
      }, [mode, send]);
      useEffect(() => {
        if (readyRef.current) send({ type: 'zoom', value: zoom });
      }, [zoom, send]);
      useEffect(() => {
        if (readyRef.current) send({ type: 'notes', notes: notesForFrame(notes), active: activeId });
      }, [notes, activeId, notesForFrame, send]);

      // Persist notes (debounced).
      const saveTimer = useRef(0);
      useEffect(() => {
        if (!notesLoaded.current) return undefined;
        window.clearTimeout(saveTimer.current);
        saveTimer.current = window.setTimeout(() => {
          rpc('notes.save', { sessionId, path, notes }).catch(() => {});
        }, 400);
        return () => window.clearTimeout(saveTimer.current);
      }, [notes, sessionId, path]);

      // Publish the selection to Panel context; the Host describes it with source locations.
      useEffect(() => {
        let dead = false;
        if (!sel) {
          publish(sessionId, null);
          rpc('select', { sessionId, path, sel: null }).catch(() => {});
          return undefined;
        }
        (async () => {
          try {
            const value = await rpc('select', { sessionId, path, sel });
            if (dead || !value) return;
            publish(sessionId, { title: 'Doc', chip: value.chip, sig: JSON.stringify([path, sel.kind, sel.quote || sel.path || '', sel.start || 0, sel.rect || null]), context: value.context, images: [] });
          } catch (_) {
            /* no chip this time */
          }
        })();
        return () => {
          dead = true;
        };
      }, [sel, sessionId, path]);
      useEffect(
        () => () => {
          publish(sessionId, null);
          rpc('select', { sessionId, path, sel: null }).catch(() => {});
        },
        [sessionId, path],
      );

      // CSP of the page may refuse the frame.
      useEffect(() => {
        const onViolation = (e) => {
          if (e.disposition === 'enforce' && (e.effectiveDirective === 'frame-src' || e.effectiveDirective === 'child-src') && String(e.blockedURI || '').includes('/x/html-doc/')) {
            setStatus({ kind: 'error', text: tr('status.csp') });
          }
        };
        window.addEventListener('securitypolicyviolation', onViolation);
        return () => window.removeEventListener('securitypolicyviolation', onViolation);
      }, [tr]);

      // -------- notes and prompts
      const nextId = () => notes.reduce((m, n) => Math.max(m, n.id), 0) + 1;
      const noteFromSel = (s, fields) => ({
        id: nextId(),
        kind: fields.kind,
        status: fields.status,
        sel: s.kind,
        quote: s.kind === 'text' ? s.quote : s.kind === 'element' ? clip(s.text, 400) : clip(s.text, 400),
        prefix: s.kind === 'text' ? s.prefix : '',
        suffix: s.kind === 'text' ? s.suffix : '',
        start: s.start,
        path: s.path || '',
        offset: s.offset,
        line: s.line,
        text: fields.text,
        created: Date.now(),
      });
      const prompt = async (text) => {
        const remote = getRemote();
        if (!remote || !remote.session) throw new Error(tr('status.unavailable'));
        const result = await remote.session.prompt({
          requestId: window.crypto && window.crypto.randomUUID ? window.crypto.randomUUID() : String(Date.now()) + Math.random(),
          sessionId,
          mode: 'queue',
          content: [{ type: 'text', text }],
          clientTimeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        });
        if (!result.ok) throw new Error(errText(result.error));
      };
      const where = (n) => [Number.isInteger(n.line) ? 'source line ' + n.line : '', n.sel !== 'text' && n.path ? 'element ' + n.path : ''].filter(Boolean).join(', ');
      const run = async (task, ok) => {
        setBusy(true);
        setStatus(null);
        try {
          await task();
          setStatus({ kind: 'ok', text: ok });
        } catch (e) {
          setStatus({ kind: 'error', text: tr('status.failed', { message: errText(e) }) });
        } finally {
          setBusy(false);
        }
      };
      const display = info ? info.display : path;
      const askNote = (note) =>
        prompt(
          `[Document question] File: ${display}${info ? ` (revision ${info.revision})` : ''} — note #${note.id}${where(note) ? ` (${where(note)})` : ''}.\n` +
            (note.quote ? `${note.sel === 'text' ? 'Selected text (exact)' : note.sel === 'element' ? 'Selected element text' : 'Text in the selected area'}:\n"${clip(note.quote, 1200)}"\n` : '') +
            `Question: ${note.text}`,
        );
      const sendMemos = (list) => {
        const lines = [`[Document memos] File: ${display}${info ? ` (revision ${info.revision})` : ''}. Please apply these memos with doc_patch (answer in chat when a memo is a question), then call doc_note_resolve with the ids. The same notes are in doc_notes_get.`, ''];
        for (const n of list) {
          lines.push(`#${n.id}${where(n) ? ' — ' + where(n) : ''}`);
          if (n.quote) lines.push(`${n.sel === 'text' ? 'Selected text (exact)' : 'Selected'}: "${clip(n.quote, 800)}"`);
          lines.push(`Memo: ${n.text}`, '');
        }
        return prompt(lines.join('\n').trim());
      };
      const changeNote = (id, patch) => setNotes((list) => list.map((n) => (n.id === id ? { ...n, ...patch } : n)));
      const deleteNote = (id) => setNotes((list) => list.filter((n) => n.id !== id));
      const sendOne = (note) =>
        run(async () => {
          if (note.kind === 'question') await askNote(note);
          else await sendMemos([note]);
          changeNote(note.id, { status: 'sent' });
        }, tr('status.sent'));
      const pending = notes.filter((n) => n.kind === 'memo' && n.status !== 'sent' && n.text.trim());
      const sendAll = () =>
        run(async () => {
          await sendMemos(pending);
          const ids = new Set(pending.map((n) => n.id));
          setNotes((list) => list.map((n) => (ids.has(n.id) ? { ...n, status: 'sent' } : n)));
        }, tr('status.sentMemos', { n: pending.length }));
      const clearSel = () => {
        setSel(null);
        setDraft(null);
        send({ type: 'clear' });
      };
      const saveDraft = () => {
        if (!sel || !draft || !draft.text.trim()) return;
        if (draft.kind === 'memo') {
          const note = noteFromSel(sel, { kind: 'memo', status: 'open', text: draft.text.trim() });
          setNotes((list) => [...list, note]);
          setActiveId(note.id);
          clearSel();
        } else {
          const note = noteFromSel(sel, { kind: 'question', status: 'sent', text: draft.text.trim() });
          run(async () => {
            await askNote(note);
            setNotes((list) => [...list, note]);
            setActiveId(note.id);
            clearSel();
          }, tr('status.sent'));
        }
      };
      const selectNote = (id) => {
        setActiveId(id);
        send({ type: 'reveal', id });
      };
      const reload = () => {
        if (frameRef.current) setRev((v) => v + 1);
      };
      const zoomBy = (dir) => {
        const i = ZOOMS.findIndex((z) => z >= zoom - 0.001);
        const next = ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, (i === -1 ? 4 : i) + dir))];
        setZoom(next);
      };

      if (error && !info) {
        return h('div', { className: 'hd-root', ref: rootRef }, h('style', null, CSS_TEXT), h('div', { className: 'hd-center hd-error' }, tr('error.read', { message: error }), h('button', { type: 'button', className: 'hd-btn', onClick: onFallback }, tr('fallback'))));
      }
      if (!info) return h('div', { className: 'hd-root', ref: rootRef }, h('style', null, CSS_TEXT), h('div', { className: 'hd-center hd-muted' }, tr('loading')));

      const modes = ['read', 'text', 'pick', 'area'];
      const selLabel = sel ? (sel.kind === 'text' ? '"' + clip(sel.quote, 120) + '"' : sel.kind === 'element' ? '<' + sel.tag + '> ' + clip(sel.text, 100) : clip(sel.text, 120) || tr('sel.area')) : '';
      const frameSrc = info.frame + '#y=' + Math.round(scrollY.current);

      return h(
        'div',
        { className: 'hd-root' + (narrow ? ' hd-narrow' : ''), ref: rootRef, 'data-html-doc': '' },
        h('style', null, CSS_TEXT),
        h(
          'div',
          { className: 'hd-bar' },
          h('span', { className: 'hd-file', title: info.file }, display),
          h(
            'div',
            { className: 'hd-seg', role: 'group', 'aria-label': tr('mode.label') },
            modes.map((m) => h('button', { key: m, type: 'button', 'aria-pressed': mode === m ? 'true' : 'false', onClick: () => setMode(m) }, tr('mode.' + m))),
          ),
          h('span', { className: 'hd-sep' }),
          h('button', { type: 'button', className: 'hd-btn hd-btn-icon', title: tr('zoom.out'), 'aria-label': tr('zoom.out'), onClick: () => zoomBy(-1) }, '−'),
          h('button', { type: 'button', className: 'hd-btn hd-zoom', title: tr('zoom.reset'), onClick: () => setZoom(1) }, Math.round(zoom * 100) + '%'),
          h('button', { type: 'button', className: 'hd-btn hd-btn-icon', title: tr('zoom.in'), 'aria-label': tr('zoom.in'), onClick: () => zoomBy(1) }, '+'),
          h('span', { className: 'hd-sep' }),
          h('button', { type: 'button', className: 'hd-btn', onClick: reload }, tr('reload')),
          h('button', { type: 'button', className: 'hd-btn', onClick: onFallback }, tr('fallback')),
          h('button', { type: 'button', className: 'hd-btn', 'aria-pressed': showNotes ? 'true' : 'false', onClick: () => setShowNotes((v) => !v) }, showNotes ? tr('notes.hide') : tr('notes.title', { n: notes.length })),
        ),
        h(
          'div',
          { className: 'hd-body' },
          h(
            'div',
            { className: 'hd-stage' },
            h('iframe', {
              key: frameKey,
              ref: frameRef,
              className: 'hd-frame',
              title: display,
              src: frameSrc,
              sandbox: 'allow-scripts',
              referrerPolicy: 'no-referrer',
            }),
            sel
              ? h(
                  'div',
                  { className: 'hd-selbar' },
                  h(
                    'div',
                    { className: 'hd-selrow' },
                    h('span', { className: 'hd-pill' }, tr('sel.' + sel.kind)),
                    h('span', { className: 'hd-seltext', title: sel.quote || sel.text || '' }, selLabel),
                    draft ? null : h('button', { type: 'button', className: 'hd-btn', onClick: () => setDraft({ kind: 'memo', text: '' }) }, tr('sel.memo')),
                    draft ? null : h('button', { type: 'button', className: 'hd-btn', onClick: () => setDraft({ kind: 'question', text: '' }) }, tr('sel.ask')),
                    h('button', { type: 'button', className: 'hd-btn', onClick: clearSel }, tr('sel.clear')),
                  ),
                  draft
                    ? h(
                        React.Fragment,
                        null,
                        h('textarea', {
                          className: 'hd-area',
                          autoFocus: true,
                          value: draft.text,
                          placeholder: draft.kind === 'memo' ? tr('draft.memo') : tr('draft.question'),
                          'aria-label': draft.kind === 'memo' ? tr('draft.memo') : tr('draft.question'),
                          onChange: (e) => setDraft({ ...draft, text: e.target.value }),
                          onKeyDown: (e) => {
                            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) saveDraft();
                            if (e.key === 'Escape') setDraft(null);
                          },
                        }),
                        h(
                          'div',
                          { className: 'hd-actions' },
                          h('button', { type: 'button', className: 'hd-btn hd-btn-primary', disabled: busy || !draft.text.trim(), onClick: saveDraft }, draft.kind === 'memo' ? tr('draft.save') : tr('draft.send')),
                          h('button', { type: 'button', className: 'hd-btn', onClick: () => setDraft(null) }, tr('draft.cancel')),
                        ),
                      )
                    : h('div', { className: 'hd-muted' }, tr('sel.chat')),
                )
              : h('div', { className: 'hd-hint' }, tr('mode.hint.' + mode)),
          ),
          showNotes
            ? h(
                'div',
                { className: 'hd-side' },
                h(
                  'div',
                  { className: 'hd-side-head' },
                  h('strong', null, tr('notes.title', { n: notes.length })),
                  h('button', { type: 'button', className: 'hd-btn hd-btn-primary hd-spacer', disabled: busy || pending.length === 0, onClick: sendAll }, tr('notes.send', { n: pending.length })),
                ),
                h(
                  'div',
                  { className: 'hd-list' },
                  notes.length === 0
                    ? h('div', { className: 'hd-muted' }, tr('notes.empty'))
                    : notes.map((note) =>
                        h(NoteCard, { key: note.id, note, selected: note.id === activeId, resolved: resolved[note.id], tr, onSelect: selectNote, onChange: changeNote, onDelete: deleteNote, onSend: sendOne, busy }),
                      ),
                ),
              )
            : null,
        ),
        status ? h('div', { className: 'hd-status' + (status.kind === 'error' ? ' hd-status-error' : ' hd-muted') }, status.text) : null,
      );
    }

    // ----------------------------------------------------------------- picker
    function Picker({ sessionId, tr, tab }) {
      const [value, setValue] = useState('');
      const [list, setList] = useState({ loading: true, files: [] });
      useEffect(() => {
        let dead = false;
        const abort = new AbortController();
        (async () => {
          const found = [];
          try {
            const remote = getRemote();
            for (const query of ['.md', '.html']) {
              const result = await remote.workspaceFiles.search(sessionId, { query, excludedPaths: [], includeHidden: false, respectGitignore: true }, abort.signal);
              if (result.ok) for (const m of result.value.matches) if (m.type === 'file' && DOC_RE.test(m.path) && !found.includes(m.path)) found.push(m.path);
            }
          } catch (_) {
            /* list stays empty */
          }
          if (!dead) setList({ loading: false, files: found.slice(0, 60) });
        })();
        return () => {
          dead = true;
          abort.abort();
        };
      }, [sessionId]);
      const open = (p) => {
        const clean = p.trim();
        if (clean) openFile(sessionId, clean, tab);
      };
      return h(
        'div',
        { className: 'hd-root', 'data-html-doc': '' },
        h('style', null, CSS_TEXT),
        h(
          'div',
          { className: 'hd-center' },
          h('strong', { style: { fontSize: 14 } }, tr('empty.title')),
          h('div', { className: 'hd-muted' }, tr('empty.hint')),
          h(
            'form',
            { style: { display: 'flex', gap: 6, width: '100%', maxWidth: 420 }, onSubmit: (e) => { e.preventDefault(); open(value); } },
            h('input', { className: 'hd-input', value, placeholder: tr('path.placeholder'), 'aria-label': tr('path.placeholder'), onChange: (e) => setValue(e.target.value) }),
            h('button', { type: 'submit', className: 'hd-btn hd-btn-primary', disabled: !value.trim() }, tr('path.open')),
          ),
          h('div', { className: 'hd-muted', style: { marginTop: 8 } }, list.loading ? tr('list.loading') : list.files.length ? tr('list.title') : tr('list.none')),
          h('div', { className: 'hd-files' }, list.files.map((file) => h('button', { key: file, type: 'button', className: 'hd-link', title: file, onClick: () => open(file) }, file))),
        ),
      );
    }

    function PickerTab({ sessionId, t, useTabInfo }) {
      const tr = pickT(t);
      const info = typeof useTabInfo === 'function' ? useTabInfo() : null;
      return h(Picker, { sessionId, tr, tab: info ? info.tab : null });
    }

    /** A document opened as a resource: from a chat link, the file tree, or doc_open. */
    function FileTab({ sessionId, useChat, t, useTabInfo }) {
      const tr = pickT(t);
      const info = typeof useTabInfo === 'function' ? useTabInfo() : null;
      const address = info && info.tab ? info.tab.contentId : '';
      const parsed = parseFileAddress(address);
      const readSession = parsed && parsed.scope === 'session' ? parsed.sessionId : sessionId;
      const filePath = parsed ? parsed.path : '';
      const onFallback = useCallback(() => {
        const sidebar = appCtx && appCtx.get('sidebarRight');
        if (sidebar && filePath) sidebar.openResource(fileAddress(readSession, filePath), { kind: 'text' });
      }, [readSession, filePath]);
      if (!parsed) return h('div', { className: 'hd-root' }, h('style', null, CSS_TEXT), h('div', { className: 'hd-center hd-error' }, tr('error.read', { message: String(address || '?') })));
      return h(Viewer, { key: readSession + '|' + filePath, sessionId: readSession, path: filePath, useChat, tr, onFallback });
    }

    // ------------------------------------------------- session header button
    function OpenButton({ sessionId, useChat, t }) {
      const tr = pickT(t);
      const latest = useChat(selectLatestOpen);
      const seen = useRef(latest);
      useEffect(() => {
        if (latest && latest !== seen.current) {
          const p = latest.slice(latest.indexOf('|') + 1);
          if (p) openFile(sessionId, p, null);
        }
        seen.current = latest;
      }, [latest, sessionId]);
      const open = useCallback(() => {
        const sidebar = appCtx && appCtx.get('sidebarRight');
        if (sidebar) sidebar.openTab(TAB_KIND);
      }, []);
      return h(
        React.Fragment,
        null,
        h('style', null, CSS_TEXT),
        h('button', { type: 'button', className: 'hd-open', title: tr('button.label'), 'aria-label': tr('button.label'), onClick: open }, h(DocIcon)),
      );
    }

    return {
      inject: ['slots', 'locale', 'sidebarRight', 'sidebarRightTabs', 'remote', 'remote.workspaceFiles', 'remote.session'],
      apply(ctx) {
        appCtx = ctx;
        ctx.effect(() => () => {
          appCtx = null;
        }, 'html-doc: app handle');
        ctx.effect(() => {
          const disposers = Object.entries(DICTS).map(([id, dict]) => ctx.locale.register(NS, id, dict));
          return () => disposers.forEach((dispose) => dispose());
        }, 'html-doc: dictionaries');
        boundT = ctx.locale.bind(NS);
        ctx.effect(() => ctx.sidebarRightTabs.register({ id: TAB_ID, kind: TAB_KIND, title: () => boundT('tab.title'), keepMounted: true }), 'html-doc: tab type');
        ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({ name: 'sidebar.right.pane.tab', key: TAB_ID, locale: NS }, PickerTab));
        ctx.effect(
          () =>
            ctx.sidebarRightTabs.register({
              id: FILE_ID,
              kind: FILE_KIND,
              patterns: ['*.html', '*.htm', '*.md', '*.markdown', '*.HTML', '*.HTM', '*.MD'],
              priority: 'extension',
              canOpen: (address) => parseFileAddress(address) !== undefined && DOC_RE.test(String(address).replace(/[?#].*$/, '')),
              title: (address) => baseName(address),
              keepMounted: true,
            }),
          'html-doc: document file type',
        );
        ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({ name: 'sidebar.right.pane.tab', key: FILE_ID, locale: NS }, FileTab));
        ctx.slots.inject('conversation.session.header.utilities', () =>
          ctx.slots.register({ name: 'conversation.session.header.utilities', id: 'html-doc', order: 3, locale: NS }, OpenButton),
        );
      },
    };
  },
});
