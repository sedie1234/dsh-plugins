window.__ModuleLoader__.load({
  id: '@local/graph-view',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useState, useEffect, useRef, useCallback, useMemo } = React;

    const NS = 'graph-view';
    const TAB_ID = '@local/graph-view';
    const TAB_KIND = 'graphview';
    const RPC_PATH = 'x/graph-view/rpc';
    const LIB_PATH = 'x/graph-view/assets/graph-lib.js';
    const GRAPH_TOOLS = new Set(['graph_set', 'graph_build', 'graph_update', 'graph_remove']);
    const LAYOUTS = ['force', 'tree-tb', 'tree-lr', 'radial', 'concentric', 'grid'];
    const POLL_MS = 20000;
    const BIG = 600;
    const HUGE = 1500;

    // ------------------------------------------------------------------ text
    const en = {
      'tab.title': 'Graph',
      'guide.title': 'Graph',
      'guide.description': 'Explore graphs of folders, documents, code and topics',
      'button.label': 'Open graph view',
      'status.loading': 'Loading…',
      'status.library': 'Loading the graph engine…',
      'status.layout': 'Arranging {n} nodes…',
      'status.libraryFailed': 'The graph engine could not be loaded: {message}',
      'status.failed': 'Could not load graphs: {message}',
      'status.retry': 'Retry',
      'status.counts': '{nodes} nodes · {edges} edges',
      'status.hiddenCount': '{n} hidden',
      'status.selected': '{n} selected',
      'empty.title': 'No graphs in this workspace yet',
      'empty.body': 'Ask the agent for one, for example by typing /graph src or "draw a graph of how these documents link to each other".',
      'empty.action': 'Graph this workspace\'s folders',
      'empty.sent': 'Asked the agent. The graph appears here when it is ready.',
      'picker.label': 'Graph',
      'picker.rename': 'Rename',
      'picker.delete': 'Delete',
      'picker.save': 'Save',
      'picker.cancel': 'Cancel',
      'picker.deleteConfirm': 'Delete "{title}"?',
      'picker.titlePlaceholder': 'Graph title',
      'search.placeholder': 'Search nodes',
      'search.count': '{n} match(es)',
      'search.none': 'No matches',
      'search.next': 'Next match',
      'layout.label': 'Layout',
      'layout.force': 'Force-directed',
      'layout.tree-tb': 'Hierarchy, top down',
      'layout.tree-lr': 'Hierarchy, left to right',
      'layout.radial': 'Radial',
      'layout.concentric': 'Concentric by importance',
      'layout.grid': 'Grid by category',
      'view.fit': 'Fit',
      'view.zoomIn': 'Zoom in',
      'view.zoomOut': 'Zoom out',
      'view.reset': 'Reset layout',
      'legend.all': 'Show all',
      'legend.toggle': 'Show or hide {name}',
      'legend.none': 'No category',
      'card.close': 'Close',
      'card.category': 'Category',
      'card.importance': 'Importance',
      'card.group': 'Group',
      'card.location': 'Location',
      'card.preview': 'Preview',
      'card.previewLoading': 'Loading preview…',
      'card.previewMissing': 'The file was not found.',
      'card.previewBinary': 'Not a text file ({size}).',
      'card.previewFolder': 'Folder with {n} entries',
      'card.previewMore': '…',
      'card.outgoing': 'Links to ({n})',
      'card.incoming': 'Linked from ({n})',
      'card.more': '+{n} more',
      'card.open': 'Open',
      'card.openLink': 'Open link',
      'card.openGraph': 'Open graph',
      'card.copyPath': 'Copy path',
      'card.copied': 'Copied',
      'card.addToChat': 'Add to chat',
      'card.added': 'Added to the message',
      'card.addedCopied': 'Path copied; paste it into the message',
      'card.ask': 'Ask about this node',
      'card.askMany': 'Ask about {n} nodes',
      'card.askPlaceholder': 'What do you want to know?',
      'card.askSend': 'Ask',
      'card.askSent': 'Sent to the agent',
      'card.failed': 'Failed: {message}',
      'card.noLink': 'This node has no link.',
      'card.multiHint': 'Shift-click nodes to select several.',
      'error.unavailable': 'The session is not available.',
    };
    const ko = {
      'tab.title': '그래프',
      'guide.title': '그래프',
      'guide.description': '폴더, 문서, 코드, 주제의 구조를 그래프로 살펴보기',
      'button.label': '그래프 보기 열기',
      'status.loading': '불러오는 중…',
      'status.library': '그래프 엔진을 불러오는 중…',
      'status.layout': '노드 {n}개를 배치하는 중…',
      'status.libraryFailed': '그래프 엔진을 불러오지 못했습니다: {message}',
      'status.failed': '그래프를 불러오지 못했습니다: {message}',
      'status.retry': '다시 시도',
      'status.counts': '노드 {nodes}개 · 연결 {edges}개',
      'status.hiddenCount': '{n}개 숨김',
      'status.selected': '{n}개 선택',
      'empty.title': '이 워크스페이스에는 아직 그래프가 없습니다',
      'empty.body': '에이전트에게 요청하세요. 예: /graph src 입력, 또는 "이 문서들이 서로 어떻게 연결되는지 그래프로 그려줘".',
      'empty.action': '이 워크스페이스의 폴더 구조 그리기',
      'empty.sent': '에이전트에게 요청했습니다. 준비되면 여기에 그래프가 나타납니다.',
      'picker.label': '그래프',
      'picker.rename': '이름 변경',
      'picker.delete': '삭제',
      'picker.save': '저장',
      'picker.cancel': '취소',
      'picker.deleteConfirm': '"{title}"을(를) 삭제할까요?',
      'picker.titlePlaceholder': '그래프 제목',
      'search.placeholder': '노드 검색',
      'search.count': '{n}개 일치',
      'search.none': '일치 항목 없음',
      'search.next': '다음 일치 항목',
      'layout.label': '배치',
      'layout.force': '힘 기반',
      'layout.tree-tb': '계층 (위에서 아래)',
      'layout.tree-lr': '계층 (왼쪽에서 오른쪽)',
      'layout.radial': '방사형',
      'layout.concentric': '중요도별 동심원',
      'layout.grid': '분류별 격자',
      'view.fit': '화면에 맞춤',
      'view.zoomIn': '확대',
      'view.zoomOut': '축소',
      'view.reset': '배치 초기화',
      'legend.all': '모두 표시',
      'legend.toggle': '{name} 표시/숨김',
      'legend.none': '분류 없음',
      'card.close': '닫기',
      'card.category': '분류',
      'card.importance': '중요도',
      'card.group': '그룹',
      'card.location': '위치',
      'card.preview': '미리보기',
      'card.previewLoading': '미리보기를 불러오는 중…',
      'card.previewMissing': '파일을 찾을 수 없습니다.',
      'card.previewBinary': '텍스트 파일이 아닙니다 ({size}).',
      'card.previewFolder': '항목 {n}개가 있는 폴더',
      'card.previewMore': '…',
      'card.outgoing': '나가는 연결 ({n})',
      'card.incoming': '들어오는 연결 ({n})',
      'card.more': '외 {n}개',
      'card.open': '열기',
      'card.openLink': '링크 열기',
      'card.openGraph': '그래프 열기',
      'card.copyPath': '경로 복사',
      'card.copied': '복사됨',
      'card.addToChat': '대화에 추가',
      'card.added': '메시지에 추가했습니다',
      'card.addedCopied': '경로를 복사했습니다. 메시지에 붙여 넣으세요',
      'card.ask': '이 노드에 대해 질문',
      'card.askMany': '노드 {n}개에 대해 질문',
      'card.askPlaceholder': '무엇이 궁금한가요?',
      'card.askSend': '질문',
      'card.askSent': '에이전트에게 보냈습니다',
      'card.failed': '실패: {message}',
      'card.noLink': '이 노드에는 링크가 없습니다.',
      'card.multiHint': 'Shift를 누른 채 클릭하면 여러 노드를 선택합니다.',
      'error.unavailable': '세션을 사용할 수 없습니다.',
    };

    const CSS_TEXT = `
.gv-root{position:relative;display:flex;flex-direction:column;height:100%;min-height:260px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-size:12px;line-height:18px}
.gv-bar{display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:6px 10px;border-bottom:1px solid var(--dsw-alias-border-l1);flex:none}
.gv-bar-grow{flex:1 1 120px;min-width:0}
.gv-btn{flex:none;box-sizing:border-box;height:28px;padding:0 10px;border:0;border-radius:var(--dsw-radius-sm,8px);background:transparent;box-shadow:inset 0 0 0 var(--dsh-hairline-width,.5px) var(--dsw-alias-border-l3);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;line-height:18px;cursor:pointer;white-space:nowrap}
.gv-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}
.gv-btn:active:not(:disabled){background:var(--dsw-alias-interactive-bg-active)}
.gv-btn:disabled{opacity:.4;cursor:not-allowed}
.gv-btn:focus-visible,.gv-chip:focus-visible,.gv-link:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px}
.gv-input:focus,.gv-select:focus,.gv-textarea:focus{outline:none;border-color:var(--dsw-alias-state-business-primary)}
.gv-btn-primary{background:var(--dsw-alias-button-primary-fill);box-shadow:none;color:var(--dsw-alias-label-primary-foreground)}
.gv-btn-primary:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover)}
.gv-btn-danger{color:var(--dsw-alias-state-error-primary)}
.gv-btn-icon{width:28px;padding:0;display:inline-flex;align-items:center;justify-content:center}
.gv-input,.gv-select{box-sizing:border-box;height:28px;min-width:0;padding:0 8px;border:.5px solid var(--dsw-alias-border-l4);border-radius:var(--dsw-radius-sm,8px);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit}
.gv-input::placeholder,.gv-textarea::placeholder{color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary))}
.gv-select{max-width:220px}
.gv-search{flex:1 1 110px;max-width:220px}
.gv-muted{color:var(--dsw-alias-label-secondary)}
.gv-error{color:var(--dsw-alias-state-error-primary)}
.gv-ok{color:var(--dsw-alias-state-success-primary)}
.gv-legend{display:flex;flex-wrap:wrap;align-items:center;gap:4px 6px;padding:5px 10px;border-bottom:1px solid var(--dsw-alias-border-l1);flex:none;max-height:64px;overflow:auto}
.gv-chip{display:inline-flex;align-items:center;gap:5px;height:24px;padding:0 8px;border:none;border-radius:999px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;cursor:pointer;white-space:nowrap}
.gv-chip:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.gv-chip-off{opacity:.45;text-decoration:line-through}
.gv-dot{width:9px;height:9px;border-radius:50%;flex:none}
.gv-stage{position:relative;flex:1 1 auto;min-height:0;overflow:hidden}
.gv-canvas{position:absolute;inset:0}
.gv-center{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:24px;text-align:center}
.gv-center-title{font-size:14px;font-weight:500}
.gv-center-body{max-width:420px;color:var(--dsw-alias-label-secondary)}
.gv-progress{width:160px;height:3px;border-radius:2px;background:var(--dsw-alias-border-l1);overflow:hidden}
.gv-progress::after{content:"";display:block;width:40%;height:100%;border-radius:2px;background:var(--dsw-alias-brand-primary);animation:gv-slide 1.1s ease-in-out infinite}
@keyframes gv-slide{0%{transform:translateX(-100%)}100%{transform:translateX(250%)}}
@media (prefers-reduced-motion:reduce){.gv-progress::after{animation:none;width:100%}}
.gv-busy{position:absolute;left:10px;bottom:10px;display:flex;align-items:center;gap:8px;padding:4px 10px;border:0;--dsw-elevation-stroke-color:var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-sm,8px);background:var(--dsw-specific-menu,var(--dsw-alias-bg-layer-2));backdrop-filter:var(--dsw-menu-backdrop-filter,none);box-shadow:var(--dsw-elevation-soft,0 1px 3px rgba(0,0,0,.12))}
.gv-foot{display:flex;align-items:center;gap:10px;padding:3px 10px;border-top:1px solid var(--dsw-alias-border-l1);flex:none;color:var(--dsw-alias-label-secondary);white-space:nowrap;overflow:hidden}
.gv-foot-grow{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis}
.gv-card{position:absolute;top:8px;right:8px;bottom:8px;width:min(320px,calc(88% - 8px));display:flex;flex-direction:column;overflow:hidden;border:0;--dsw-elevation-stroke-color:var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-lg,16px);background:var(--dsw-alias-bg-layer-2);box-shadow:var(--dsw-elevation-prominent,-6px 0 16px rgba(0,0,0,.12))}
.gv-card-head{display:flex;align-items:flex-start;gap:8px;padding:12px 12px 8px;border-bottom:.5px solid var(--dsw-alias-border-l1);flex:none}
.gv-card-title{flex:1 1 auto;min-width:0;font-size:14px;font-weight:500;line-height:20px;overflow-wrap:anywhere}
.gv-card-body{flex:1 1 auto;min-height:0;overflow:auto;padding:10px;display:flex;flex-direction:column;gap:10px}
.gv-row{display:flex;gap:8px}
.gv-row-key{flex:none;width:72px;color:var(--dsw-alias-label-secondary)}
.gv-row-val{flex:1 1 auto;min-width:0;overflow-wrap:anywhere}
.gv-section{font-weight:500;margin-bottom:3px;color:var(--dsw-alias-label-secondary)}
.gv-actions{display:flex;flex-wrap:wrap;gap:6px}
.gv-pre{margin:0;padding:6px 0;border:.5px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-sm,8px);background:var(--dsw-alias-card-fill,var(--dsw-alias-bg-base));font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11px;line-height:16px;overflow:auto;max-height:220px}
.gv-line{display:flex;white-space:pre}
.gv-line-no{flex:none;width:38px;padding-right:8px;text-align:right;color:var(--dsw-alias-label-secondary);user-select:none}
.gv-line-hit{background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 18%,transparent)}
.gv-link{display:flex;align-items:center;gap:6px;width:100%;padding:3px 6px;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;text-align:left;cursor:pointer}
.gv-link:hover{background:var(--dsw-alias-interactive-bg-hover)}
.gv-link-text{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gv-ask{display:flex;flex-direction:column;gap:6px}
.gv-textarea{min-height:54px;padding:6px 8px;border:.5px solid var(--dsw-alias-border-l4);border-radius:var(--dsw-radius-sm,8px);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;resize:vertical}
.gv-open{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;padding:0;border:0;border-radius:var(--dsw-radius-sm,8px);background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;flex:none}
.gv-open:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.gv-open:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px}
`;

    // Readable on both light and dark grounds.
    const PALETTE = ['#4c8bf5', '#e5704b', '#3ba776', '#b26bd3', '#d9a441', '#2fa7b8', '#e0609a', '#8bb44a', '#7c8aa5', '#c7683f', '#6d7bea', '#a0764c'];
    const SHAPES = { folder: 'round-rectangle', unresolved: 'diamond', external: 'hexagon' };

    let appCtx = null;
    let boundT = (key) => key;
    const errText = (e) => (e && e.message ? e.message : String(e));
    const pickT = (t) => (typeof t === 'function' ? t : boundT);
    const impOf = (node) => (Number.isFinite(node.importance) ? node.importance : 2);

    // ------------------------------------------------------------------- rpc
    let workingBase = null;
    function bases() {
      const list = [];
      if (workingBase) list.push(workingBase);
      for (const b of [new URL('./', document.baseURI).href, new URL('/', window.location.href).href]) if (!list.includes(b)) list.push(b);
      return list;
    }
    async function rpc(method, args) {
      const init = {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json', 'x-dsh-graph-view': '1' },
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
        throw new Error(json.error && json.error.message ? json.error.message : 'error');
      }
      throw new Error('HTTP ' + lastStatus);
    }

    // ------------------------------------------------------- graph engine load
    let libPromise = null;
    const libNodes = [];
    /** Load cytoscape (and fcose) from this plugin's Host route, once per page. */
    function loadLib() {
      if (!libPromise) {
        libPromise = new Promise((resolve, reject) => {
          const urls = bases().map((b) => new URL(LIB_PATH, b).href);
          let i = 0;
          const next = () => {
            if (i >= urls.length) {
              reject(new Error('HTTP'));
              return;
            }
            const el = document.createElement('script');
            el.src = urls[i++];
            el.async = true;
            el.setAttribute('data-graph-view', 'lib');
            el.onload = () => {
              const lib = window.__dshGraphViewLib;
              try {
                delete window.__dshGraphViewLib;
              } catch (_) {
                window.__dshGraphViewLib = undefined;
              }
              if (lib && typeof lib.cytoscape === 'function') resolve(lib);
              else {
                el.remove();
                next();
              }
            };
            el.onerror = () => {
              el.remove();
              next();
            };
            libNodes.push(el);
            document.head.appendChild(el);
          };
          next();
        });
        libPromise.catch(() => {
          libPromise = null;
        });
      }
      return libPromise;
    }
    function unloadLib() {
      for (const el of libNodes.splice(0)) el.remove();
      libPromise = null;
    }

    // ---------------------------------------------- tool calls in the chat log
    const callCache = { nodes: null, value: '' };
    /** Call id of the newest successful graph tool result in the loaded conversation. */
    function selectLatestCall(snapshot) {
      const nodes = snapshot && snapshot.legacy ? snapshot.legacy.nodes : null;
      if (!nodes) return '';
      if (callCache.nodes === nodes) return callCache.value;
      let value = '';
      for (let i = nodes.length - 1; i >= 0; i--) {
        const node = nodes[i];
        if (node.kind === 'tool-result' && GRAPH_TOOLS.has(node.name) && !node.isError) {
          value = String(node.callId || '');
          break;
        }
      }
      callCache.nodes = nodes;
      callCache.value = value;
      return value;
    }
    /** Lets the header button tell an open tab that a tool changed a graph. */
    const pulses = new Set();
    const pulse = (sessionId) => pulses.forEach((fn) => fn(sessionId));

    // ------------------------------------------------------------ pure helpers
    function categoryColors(graph) {
      const colors = new Map();
      const labels = new Map();
      const declared = Array.isArray(graph.categories) ? graph.categories : [];
      for (const c of declared) {
        labels.set(c.id, c.label || c.id);
        if (c.color) colors.set(c.id, c.color);
      }
      const used = [];
      const counts = new Map();
      for (const n of graph.nodes) {
        const c = n.category || '';
        if (!counts.has(c)) used.push(c);
        counts.set(c, (counts.get(c) || 0) + 1);
      }
      // Declared order first, then by first appearance, so colours stay put when nodes are added.
      const order = [...declared.map((c) => c.id).filter((id) => counts.has(id)), ...used.filter((c) => !declared.some((d) => d.id === c))];
      const taken = new Set(colors.values());
      let next = 0;
      for (const c of order) {
        if (colors.has(c)) continue;
        if (c === '') {
          colors.set(c, '#8a93a6');
          continue;
        }
        let color = PALETTE[next % PALETTE.length];
        for (let tries = 0; tries < PALETTE.length && taken.has(color); tries++) color = PALETTE[++next % PALETTE.length];
        next += 1;
        taken.add(color);
        colors.set(c, color);
      }
      return { colors, labels, order, counts };
    }

    /** Spanning forest used by the hierarchical and radial layouts. */
    function forest(graph) {
      const ids = graph.nodes.map((n) => n.id);
      const index = new Map(ids.map((id, i) => [id, i]));
      const imp = new Map(graph.nodes.map((n) => [n.id, impOf(n)]));
      const out = new Map(ids.map((id) => [id, []]));
      const indeg = new Map(ids.map((id) => [id, 0]));
      const deg = new Map(ids.map((id) => [id, 0]));
      const link = (a, b) => {
        out.get(a).push(b);
        indeg.set(b, indeg.get(b) + 1);
      };
      for (const e of graph.edges) {
        if (e.source === e.target || !out.has(e.source) || !out.has(e.target)) continue;
        link(e.source, e.target);
        deg.set(e.source, deg.get(e.source) + 1);
        deg.set(e.target, deg.get(e.target) + 1);
        if (!graph.directed) link(e.target, e.source);
      }
      if (graph.edges.length === 0) for (const n of graph.nodes) if (n.group && out.has(n.group) && n.group !== n.id) link(n.group, n.id);
      const order = [...ids].sort((a, b) => {
        if (graph.directed || graph.edges.length === 0) {
          const d = indeg.get(a) - indeg.get(b);
          if (d) return d;
        } else {
          const d = deg.get(b) - deg.get(a);
          if (d) return d;
        }
        return imp.get(b) - imp.get(a) || index.get(a) - index.get(b);
      });
      const depth = new Map();
      const children = new Map(ids.map((id) => [id, []]));
      const roots = [];
      for (const start of order) {
        if (depth.has(start)) continue;
        roots.push(start);
        depth.set(start, 0);
        const queue = [start];
        for (let q = 0; q < queue.length; q++) {
          const id = queue[q];
          for (const kid of out.get(id)) {
            if (depth.has(kid)) continue;
            depth.set(kid, depth.get(id) + 1);
            children.get(id).push(kid);
            queue.push(kid);
          }
        }
      }
      return { roots, children, depth };
    }

    /** Leaf slots left to right; a parent sits over the middle of its children. */
    function slots(f) {
      const slot = new Map();
      let next = 0;
      for (const root of f.roots) {
        const stack = [{ id: root, i: 0 }];
        while (stack.length) {
          const top = stack[stack.length - 1];
          const kids = f.children.get(top.id);
          if (top.i < kids.length) stack.push({ id: kids[top.i++], i: 0 });
          else {
            stack.pop();
            slot.set(top.id, kids.length ? (slot.get(kids[0]) + slot.get(kids[kids.length - 1])) / 2 : next++);
          }
        }
        next += 0.6;
      }
      return { slot, span: Math.max(1, next - 0.6) };
    }

    function layoutTree(graph, horizontal) {
      const f = forest(graph);
      const { slot } = slots(f);
      const pos = {};
      for (const n of graph.nodes) {
        const s = slot.get(n.id) || 0;
        const d = f.depth.get(n.id) || 0;
        pos[n.id] = horizontal ? { x: d * 240, y: s * 44 } : { x: s * 120, y: d * 130 };
      }
      return pos;
    }

    function layoutRadial(graph) {
      const f = forest(graph);
      const { slot, span } = slots(f);
      const offset = f.roots.length > 1 ? 1 : 0;
      let maxDepth = 0;
      for (const d of f.depth.values()) if (d > maxDepth) maxDepth = d;
      maxDepth += offset;
      const ring = Math.max(150, (span * 34) / (2 * Math.PI * Math.max(1, maxDepth)));
      const pos = {};
      for (const n of graph.nodes) {
        const d = (f.depth.get(n.id) || 0) + offset;
        const angle = ((slot.get(n.id) || 0) / (span + 1)) * 2 * Math.PI - Math.PI / 2;
        pos[n.id] = d === 0 ? { x: 0, y: 0 } : { x: Math.cos(angle) * d * ring, y: Math.sin(angle) * d * ring };
      }
      return pos;
    }

    function layoutGrid(graph) {
      const groups = new Map();
      for (const n of graph.nodes) {
        const c = n.category || '';
        if (!groups.has(c)) groups.set(c, []);
        groups.get(c).push(n);
      }
      const blocks = [...groups.values()]
        .sort((a, b) => b.length - a.length)
        .map((nodes) => {
          nodes.sort((a, b) => impOf(b) - impOf(a) || String(a.label).localeCompare(String(b.label)));
          const cols = Math.max(1, Math.ceil(Math.sqrt(nodes.length * 1.4)));
          return { nodes, cols, w: cols * 110, h: Math.ceil(nodes.length / cols) * 76 };
        });
      const area = blocks.reduce((sum, b) => sum + (b.w + 140) * (b.h + 140), 0);
      const wrap = Math.max(blocks.length ? blocks[0].w : 0, Math.sqrt(area) * 1.25);
      const pos = {};
      let x = 0;
      let y = 0;
      let rowH = 0;
      for (const b of blocks) {
        if (x > 0 && x + b.w > wrap) {
          x = 0;
          y += rowH + 140;
          rowH = 0;
        }
        b.nodes.forEach((n, i) => {
          pos[n.id] = { x: x + (i % b.cols) * 110, y: y + Math.floor(i / b.cols) * 76 };
        });
        x += b.w + 140;
        rowH = Math.max(rowH, b.h);
      }
      return pos;
    }

    const defaultLayout = (graph) => (graph.kind === 'tree' ? 'tree-lr' : 'force');

    const FILE_PREFIX = 'dsh-resource://file/';
    const encSeg = (segment) => encodeURIComponent(segment).replace(/%3A/gi, ':');
    /** Session file address as the chat and the file tree spell it; the path may be absolute. */
    function fileAddress(sessionId, path) {
      const normalized = String(path).replace(/\\/g, '/').replace(/^(?:\.\/)+/, '');
      return FILE_PREFIX + 'session/' + encSeg(sessionId) + '/' + normalized.split('/').map(encSeg).join('/');
    }
    function mentionFor(path) {
      const p = String(path).replace(/\\/g, '/');
      if (!p || /["\n\r]/.test(p)) return undefined;
      return /\s/.test(p) ? '@"' + p + '"' : '@' + p;
    }
    const baseName = (path) => String(path).replace(/[\\/]+$/, '').split(/[\\/]/).pop() || String(path);
    function linkText(link) {
      if (!link) return '';
      if (link.type === 'file') return (link.abs || link.path) + (link.line ? ':' + link.line : '');
      if (link.type === 'url') return link.url;
      if (link.type === 'appended') return link.source + ':' + (link.path || '') + (link.line ? ':' + link.line : '');
      return link.graph;
    }
    function formatBytes(n) {
      if (!Number.isFinite(n)) return '';
      if (n < 1024) return n + ' B';
      if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
      return (n / 1024 / 1024).toFixed(1) + ' MB';
    }
    function neighbours(graph, id) {
      const out = [];
      const inc = [];
      for (const e of graph.edges) {
        if (e.source === id) out.push({ id: e.target, edge: e });
        if (e.target === id) inc.push({ id: e.source, edge: e });
      }
      return { out, inc };
    }
    /** The message the agent receives for "Ask about this node". */
    function askText(graph, nodes, question) {
      const label = new Map(graph.nodes.map((n) => [n.id, n.label]));
      const lines = [`[Graph question] Graph "${graph.title}" (id ${graph.id}). Selected node${nodes.length > 1 ? 's' : ''}:`];
      for (const n of nodes) {
        const bits = [n.id === n.label ? n.id : `${n.id} — ${n.label}`];
        if (n.category) bits.push(`[${n.category}]`);
        if (n.importance) bits.push(`importance ${n.importance}`);
        const where = linkText(n.link);
        if (where) bits.push('→ ' + where);
        lines.push('- ' + bits.join(' '));
        if (n.description) lines.push('  ' + n.description);
        const near = neighbours(graph, n.id);
        const names = (list) => list.slice(0, 12).map((x) => label.get(x.id) || x.id).join(', ') + (list.length > 12 ? ', …' : '');
        if (near.out.length) lines.push(`  links to: ${names(near.out)}`);
        if (near.inc.length) lines.push(`  linked from: ${names(near.inc)}`);
      }
      lines.push('', 'Question: ' + question.trim(), '', 'Read more of the graph with graph_get when needed.');
      return lines.join('\n');
    }

    /** Resolve theme tokens to concrete colours the canvas can draw. */
    function themeFrom(el) {
      const probe = document.createElement('span');
      probe.style.display = 'none';
      el.appendChild(probe);
      const read = (expr, fallback) => {
        probe.style.color = '';
        probe.style.color = expr;
        const v = getComputedStyle(probe).color;
        return v && v !== 'rgba(0, 0, 0, 0)' ? v : fallback;
      };
      const theme = {
        text: read('var(--dsw-alias-label-primary)', '#1f2328'),
        muted: read('var(--dsw-alias-label-secondary)', '#8a93a6'),
        bg: read('var(--dsw-alias-bg-base)', '#ffffff'),
      accent: read('var(--dsw-alias-state-business-primary)', '#4c8bf5'),
        warn: read('var(--dsw-alias-state-warn-primary)', '#d9a441'),
      };
      probe.remove();
      return theme;
    }

    // ------------------------------------------------------------ canvas view
    function styleFor(theme, graph, big) {
      return [
        {
          selector: 'node',
          style: {
            'background-color': 'data(color)', width: 'data(size)', height: 'data(size)', shape: 'data(shape)',
            label: 'data(label)', color: theme.text, 'font-size': 'data(font)', 'min-zoomed-font-size': 8,
            'text-valign': 'bottom', 'text-margin-y': 3, 'text-wrap': 'ellipsis', 'text-max-width': 150,
            'text-outline-color': theme.bg, 'text-outline-width': 2, 'border-width': 0, 'border-color': theme.accent,
            'overlay-opacity': 0,
          },
        },
        {
          selector: 'edge',
          style: {
            width: 'data(width)', 'line-color': theme.muted, 'target-arrow-color': theme.muted,
            'target-arrow-shape': graph.directed ? 'triangle' : 'none', 'arrow-scale': 0.8,
            'curve-style': big ? 'straight' : 'bezier', opacity: 0.55, 'overlay-opacity': 0,
          },
        },
        {
          selector: 'edge.hl',
          style: {
            'line-color': theme.accent, 'target-arrow-color': theme.accent, opacity: 1, 'z-index': 9,
            label: 'data(label)', 'font-size': 10, color: theme.text, 'text-outline-color': theme.bg, 'text-outline-width': 2, 'text-rotation': 'autorotate',
          },
        },
        { selector: '.dim', style: { opacity: 0.12, 'text-opacity': 0 } },
        { selector: 'node.match', style: { 'border-width': 3, 'border-color': theme.warn } },
        { selector: 'node:selected', style: { 'border-width': 3, 'border-color': theme.accent, 'z-index': 10 } },
        { selector: '.hidden', style: { display: 'none' } },
      ];
    }

    function elementsFor(graph, colors) {
      const nodeIds = new Set(graph.nodes.map((n) => n.id));
      const elements = graph.nodes.map((n) => {
        const imp = impOf(n);
        return {
          group: 'nodes',
          data: { id: n.id, label: n.label, color: colors.get(n.category || '') || '#8a93a6', size: 14 + imp * 8, font: 9.5 + imp * 1.6, shape: SHAPES[n.category] || 'ellipse', category: n.category || '', importance: imp },
        };
      });
      graph.edges.forEach((e, i) => {
        let id = '~e~' + i;
        while (nodeIds.has(id)) id += '~';
        elements.push({ group: 'edges', data: { id, source: e.source, target: e.target, label: e.label || e.kind || '', width: 1.2 + Math.min(3, Math.log2(e.weight || 1)) } });
      });
      return elements;
    }

    /** Wrap one cytoscape instance: layouts, highlights, and saved arrangement. */
    function createView(lib, container, graph, saved, handlers) {
      const n = graph.nodes.length;
      const big = n > BIG;
      const { colors } = categoryColors(graph);
      let theme = themeFrom(container);
      const cy = lib.cytoscape({
        container,
        elements: elementsFor(graph, colors),
        style: styleFor(theme, graph, big),
        layout: { name: 'null' },
        minZoom: 0.02,
        maxZoom: 4,
        boxSelectionEnabled: true,
        textureOnViewport: big,
        hideEdgesOnViewport: graph.edges.length > 3000,
        pixelRatio: n > HUGE ? 1 : 'auto',
      });
      let layoutName = saved && saved.layout && LAYOUTS.includes(saved.layout) ? saved.layout : defaultLayout(graph);
      let hidden = new Set(saved && Array.isArray(saved.hidden) ? saved.hidden : []);
      let destroyed = false;
      let saveTimer = 0;
      let running = null;
      let lastSelected = '';

      const snapshot = () => {
        const positions = {};
        cy.nodes().forEach((node) => {
          const p = node.position();
          positions[node.id()] = [Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10];
        });
        const pan = cy.pan();
        return { layout: layoutName, positions, viewport: { zoom: cy.zoom(), x: pan.x, y: pan.y }, hidden: [...hidden] };
      };
      const scheduleSave = (delay) => {
        if (destroyed) return;
        window.clearTimeout(saveTimer);
        saveTimer = window.setTimeout(() => {
          saveTimer = 0;
          if (!destroyed && !running) handlers.onSave(snapshot());
        }, delay);
      };
      const applyHidden = () => {
        cy.batch(() => {
          cy.nodes().forEach((node) => {
            node.toggleClass('hidden', hidden.has(node.data('category')));
          });
        });
      };
      const preset = (positions, fit) => {
        cy.layout({ name: 'preset', positions: (node) => positions[node.id()] || { x: 0, y: 0 }, fit, padding: 40, animate: false }).run();
      };
      /** A handful of nodes should not fill the pane with giant circles. */
      const fitAll = () => {
        cy.fit(cy.elements().not('.hidden'), 40);
        if (cy.zoom() > 1.6) cy.zoom({ level: 1.6, renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 } });
      };
      /** Run a layout; resolves when the nodes are placed. */
      const runLayout = (name, fit) =>
        new Promise((resolve) => {
          layoutName = name;
          handlers.onBusy(true);
          // Let the busy indicator paint before a long synchronous layout.
          window.setTimeout(() => {
            if (destroyed) return resolve();
            const done = () => {
              running = null;
              if (destroyed) return resolve();
              if (fit) fitAll();
              handlers.onBusy(false);
              scheduleSave(300);
              resolve();
            };
            try {
              if (name === 'tree-tb' || name === 'tree-lr') preset(layoutTree(graph, name === 'tree-lr'), fit);
              else if (name === 'radial') preset(layoutRadial(graph), fit);
              else if (name === 'grid') preset(layoutGrid(graph), fit);
              else {
                const visible = cy.elements().not('.hidden');
                const options =
                  name === 'concentric'
                    ? { name: 'concentric', concentric: (node) => node.data('importance'), levelWidth: () => 1, minNodeSpacing: 34, avoidOverlap: true, spacingFactor: n > 300 ? 0.9 : 1.1 }
                    : lib.fcose
                      ? { name: 'fcose', quality: 'default', randomize: true, nodeSeparation: 90, idealEdgeLength: 100, nodeRepulsion: 7000, packComponents: true, nodeDimensionsIncludeLabels: n <= 300, numIter: n > 1200 ? 500 : 2500 }
                      : { name: 'cose', nodeRepulsion: 9000, idealEdgeLength: 90, numIter: n > 800 ? 300 : 1000, nodeDimensionsIncludeLabels: n <= 300 };
                running = visible.layout({ ...options, animate: false, fit, padding: 40, stop: done });
                running.run();
                return;
              }
            } catch (error) {
              handlers.onError(error);
            }
            done();
          }, 30);
        });

      // First placement: the saved arrangement while it still covers most of the graph, otherwise a fresh layout.
      const savedPositions = (saved && saved.positions) || {};
      let covered = 0;
      for (const node of graph.nodes) if (savedPositions[node.id]) covered += 1;
      applyHidden();
      if (n > 0 && covered >= Math.max(1, n * 0.5)) {
        const positions = {};
        for (const node of graph.nodes) {
          const p = savedPositions[node.id];
          if (p) positions[node.id] = { x: p[0], y: p[1] };
        }
        // Nodes added since start beside a placed neighbour; unconnected ones line up under the rest.
        if (covered < n) {
          const beside = (p, sign) => ({ x: p.x + sign * (50 + Math.random() * 60), y: p.y + 40 + Math.random() * 60 });
          for (let pass = 0, changed = true; changed && pass < 50; pass++) {
            changed = false;
            for (const e of graph.edges) {
              if (!positions[e.target] && positions[e.source]) {
                positions[e.target] = beside(positions[e.source], 1);
                changed = true;
              } else if (!positions[e.source] && positions[e.target]) {
                positions[e.source] = beside(positions[e.target], -1);
                changed = true;
              }
            }
          }
          let minX = Infinity;
          let maxY = -Infinity;
          for (const p of Object.values(positions)) {
            if (p.x < minX) minX = p.x;
            if (p.y > maxY) maxY = p.y;
          }
          let loose = 0;
          for (const node of graph.nodes) if (!positions[node.id]) positions[node.id] = { x: minX + (loose++ % 12) * 110, y: maxY + 110 + Math.floor((loose - 1) / 12) * 76 };
        }
        preset(positions, !(saved && saved.viewport));
        if (saved && saved.viewport) cy.viewport({ zoom: saved.viewport.zoom, pan: { x: saved.viewport.x, y: saved.viewport.y } });
        else fitAll();
      } else if (n > 0) runLayout(layoutName, true);

      const clearHover = () => cy.batch(() => cy.elements().removeClass('dim hl'));
      let query = '';
      const applySearch = () => {
        const q = query.trim().toLowerCase();
        let count = 0;
        cy.batch(() => {
          cy.elements().removeClass('dim hl match');
          if (!q) return;
          cy.nodes().forEach((node) => {
            const hit = String(node.data('label')).toLowerCase().includes(q) || node.id().toLowerCase().includes(q);
            node.toggleClass('match', hit);
            node.toggleClass('dim', !hit);
            if (hit && !node.hasClass('hidden')) count += 1;
          });
          cy.edges().addClass('dim');
        });
        return count;
      };
      const focusOn = (node) => {
        const hood = node.closedNeighborhood();
        cy.batch(() => {
          cy.elements().removeClass('hl').addClass('dim');
          hood.removeClass('dim');
          hood.edges().addClass('hl');
        });
      };

      cy.on('mouseover', 'node', (event) => {
        if (n > HUGE || query.trim() || cy.$('node:selected').length) return;
        focusOn(event.target);
      });
      cy.on('mouseout', 'node', () => {
        if (n > HUGE || query.trim() || cy.$('node:selected').length) return;
        clearHover();
      });
      const selectionChanged = () => {
        if (destroyed) return;
        let ids = cy.$('node:selected').map((node) => node.id());
        // The node touched last leads the card.
        if (ids.includes(lastSelected)) ids = [...ids.filter((id) => id !== lastSelected), lastSelected];
        if (!query.trim()) {
          if (ids.length === 1) focusOn(cy.getElementById(ids[0]));
          else if (ids.length > 1) {
            const chosen = cy.$('node:selected');
            cy.batch(() => {
              cy.elements().removeClass('hl').addClass('dim');
              chosen.removeClass('dim');
              chosen.edgesWith(chosen).removeClass('dim').addClass('hl');
            });
          } else clearHover();
        }
        handlers.onSelect(ids);
      };
      let selectTimer = 0;
      cy.on('select unselect', 'node', (event) => {
        if (event.type === 'select') lastSelected = event.target.id();
        window.clearTimeout(selectTimer);
        selectTimer = window.setTimeout(selectionChanged, 0);
      });
      cy.on('dragfree', 'node', () => scheduleSave(600));
      cy.on('viewport', () => scheduleSave(1500));

      return {
        layoutName: () => layoutName,
        hidden: () => new Set(hidden),
        setLayout: (name) => runLayout(name, true),
        reset: () => runLayout(defaultLayout(graph), true),
        fit: fitAll,
        zoomBy: (factor) => cy.zoom({ level: Math.min(4, Math.max(0.02, cy.zoom() * factor)), renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 } }),
        resize: () => cy.resize(),
        setHidden: (next) => {
          hidden = new Set(next);
          applyHidden();
          scheduleSave(600);
        },
        search: (text) => {
          query = text;
          const count = applySearch();
          if (!text.trim()) selectionChanged();
          return count;
        },
        /** Select one node and bring it into the part of the canvas that `inset` pixels on the right do not cover. */
        select: (id, additive, inset) => {
          const node = cy.getElementById(id);
          if (!node || node.empty()) return;
          cy.batch(() => {
            if (!additive) cy.$('node:selected').unselect();
            node.select();
          });
          const free = Math.max(120, cy.width() - (inset || 0));
          const p = node.renderedPosition();
          if (p.x < 20 || p.x > free - 20 || p.y < 20 || p.y > cy.height() - 20) cy.panBy({ x: free / 2 - p.x, y: cy.height() / 2 - p.y });
        },
        clearSelection: () => cy.$('node:selected').unselect(),
        matches: () => cy.$('node.match').not('.hidden').map((node) => node.id()),
        restyle: () => {
          theme = themeFrom(container);
          cy.style().fromJson(styleFor(theme, graph, big)).update();
        },
        destroy: () => {
          // Keep the arrangement of a view that closes with a save still pending.
          const pending = saveTimer && !running;
          window.clearTimeout(saveTimer);
          window.clearTimeout(selectTimer);
          if (pending) {
            try {
              handlers.onSave(snapshot());
            } catch (_) {
              /* closing anyway */
            }
          }
          destroyed = true;
          if (running) {
            try {
              running.stop();
            } catch (_) {
              /* already finished */
            }
          }
          cy.destroy();
        },
      };
    }

    // -------------------------------------------------------------- actions
    async function promptAgent(sessionId, text, tr) {
      const remote = appCtx && appCtx.remote;
      if (!remote || !remote.session) throw new Error(tr('error.unavailable'));
      const result = await remote.session.prompt({
        requestId: window.crypto && window.crypto.randomUUID ? window.crypto.randomUUID() : String(Date.now()) + Math.random(),
        sessionId,
        mode: 'queue',
        content: [{ type: 'text', text }],
        clientTimeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      });
      if (!result.ok) throw new Error(result.error && result.error.message ? result.error.message : 'failed');
    }
    async function copyText(text) {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        return;
      }
      throw new Error('clipboard');
    }
    /** Insert a file reference into the session's draft; false when the composer offers no way in. */
    function addReference(sessionId, path) {
      try {
        const sessions = appCtx && appCtx.get('sessions');
        const conversation = appCtx && appCtx.get('conversation');
        const mention = mentionFor(path);
        if (!sessions || !conversation || !conversation.input || !mention) return false;
        const binding = sessions.binding(sessionId);
        if (!binding) return false;
        const input = conversation.input.for(binding.ctx);
        if (!input || !input.canInsertReferences || !input.canInsertReferences()) return false;
        if (!input.addReferences([{ source: 'reference', ref: mention, label: baseName(path), appearance: 'file', clipboardText: mention }])) return false;
        if (input.focus) input.focus();
        return true;
      } catch (_) {
        return false;
      }
    }

    // ------------------------------------------------------------- components
    function Icon({ d, size }) {
      return h('svg', { viewBox: '0 0 16 16', width: size || 14, height: size || 14, fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, focusable: false }, h('path', { d }));
    }
    function GraphGlyph({ size }) {
      return h(
        'svg',
        { viewBox: '0 0 16 16', width: size || 16, height: size || 16, fill: 'none', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round', 'aria-hidden': true, focusable: false },
        h('path', { d: 'M8 7.5 4 4M8 7.5l4.2-2.8M8 7.5 5 12M8 7.5l3.6 3.7' }),
        h('circle', { cx: 8, cy: 7.5, r: 2, fill: 'currentColor', stroke: 'none' }),
        h('circle', { cx: 4, cy: 4, r: 1.4 }),
        h('circle', { cx: 12.2, cy: 4.7, r: 1.4 }),
        h('circle', { cx: 5, cy: 12, r: 1.4 }),
        h('circle', { cx: 11.6, cy: 11.2, r: 1.4 }),
      );
    }

    function Preview({ sessionId, graphId, node, tr }) {
      const [state, setState] = useState({ phase: 'loading' });
      const hasFile = !!(node.link && node.link.type === 'file');
      useEffect(() => {
        if (!hasFile) return undefined;
        let dead = false;
        setState({ phase: 'loading' });
        rpc('preview', { sessionId, id: graphId, nodeId: node.id }).then(
          (value) => {
            if (!dead) setState({ phase: 'done', value });
          },
          (error) => {
            if (!dead) setState({ phase: 'error', message: errText(error) });
          },
        );
        return () => {
          dead = true;
        };
      }, [sessionId, graphId, node.id, hasFile]);
      if (!hasFile) return null;
      let body;
      if (state.phase === 'loading') body = h('div', { className: 'gv-muted' }, tr('card.previewLoading'));
      else if (state.phase === 'error') body = h('div', { className: 'gv-error' }, tr('card.failed', { message: state.message }));
      else {
        const p = state.value || {};
        if (p.kind === 'text') {
          body = h(
            'pre',
            { className: 'gv-pre' },
            p.lines.map((line, i) =>
              h('div', { key: i, className: 'gv-line' + (p.line && p.startLine + i === p.line ? ' gv-line-hit' : '') }, h('span', { className: 'gv-line-no' }, p.startLine + i), h('span', null, line || ' ')),
            ),
            p.more ? h('div', { className: 'gv-line gv-muted' }, h('span', { className: 'gv-line-no' }), tr('card.previewMore')) : null,
          );
        } else if (p.kind === 'dir') {
          body = h('div', null, h('div', { className: 'gv-muted' }, tr('card.previewFolder', { n: p.total })), h('pre', { className: 'gv-pre', style: { padding: '6px 8px' } }, (p.entries || []).join('\n') + (p.total > (p.entries || []).length ? '\n…' : '')));
        } else if (p.kind === 'binary') body = h('div', { className: 'gv-muted' }, tr('card.previewBinary', { size: formatBytes(p.bytes) }));
        else if (p.kind === 'missing') body = h('div', { className: 'gv-error' }, tr('card.previewMissing'));
        else return null;
      }
      return h('div', null, h('div', { className: 'gv-section' }, tr('card.preview')), body);
    }

    function NodeCard({ sessionId, graph, node, selected, colors, labels, tab, onPick, onClose, onOpenGraph, tr }) {
      const [note, setNote] = useState(null);
      const [asking, setAsking] = useState(false);
      const [question, setQuestion] = useState('');
      const [busy, setBusy] = useState(false);
      useEffect(() => {
        setNote(null);
      }, [node.id]);
      const byId = useMemo(() => new Map(graph.nodes.map((n) => [n.id, n])), [graph]);
      const near = useMemo(() => neighbours(graph, node.id), [graph, node.id]);
      const link = node.link;
      const filePath = link && link.type === 'file' ? link.abs || link.path : '';
      const say = (kind, text) => setNote({ kind, text });
      const guard = async (task) => {
        try {
          await task();
        } catch (error) {
          say('error', tr('card.failed', { message: errText(error) }));
        }
      };

      const open = () =>
        guard(async () => {
          if (!link) return;
          if (link.type === 'url') {
            window.open(link.url, '_blank', 'noopener,noreferrer');
            return;
          }
          if (link.type === 'graph') {
            onOpenGraph(link.graph);
            return;
          }
          if (link.type === 'appended') {
            const api = window.__dshAppendSources;
            if (api && typeof api.open === 'function') api.open({ source: link.source, path: link.path, line: link.line });
            else {
              await copyText(linkText(link));
              say('ok', tr('card.copied'));
            }
            return;
          }
          const address = fileAddress(sessionId, filePath);
          const options = { preferNewPane: true };
          if (link.line) options.params = { line: link.line };
          if (tab && tab.actions && tab.actions.openResource) tab.actions.openResource(address, options);
          else {
            const sidebar = appCtx && appCtx.get('sidebarRight');
            if (!sidebar) throw new Error(tr('error.unavailable'));
            sidebar.openResource(address, options);
          }
        });
      const copy = () =>
        guard(async () => {
          await copyText(linkText(link));
          say('ok', tr('card.copied'));
        });
      const add = () =>
        guard(async () => {
          if (addReference(sessionId, filePath)) say('ok', tr('card.added'));
          else {
            await copyText(filePath);
            say('ok', tr('card.addedCopied'));
          }
        });
      const ask = () =>
        guard(async () => {
          if (!question.trim()) return;
          setBusy(true);
          try {
            const picked = selected.length > 1 ? selected.map((id) => byId.get(id)).filter(Boolean) : [node];
            await promptAgent(sessionId, askText(graph, picked, question), tr);
            setQuestion('');
            setAsking(false);
            say('ok', tr('card.askSent'));
          } finally {
            setBusy(false);
          }
        });

      const row = (key, value) => (value ? h('div', { className: 'gv-row' }, h('span', { className: 'gv-row-key' }, key), h('span', { className: 'gv-row-val' }, value)) : null);
      const list = (items, title) => {
        if (!items.length) return null;
        const shown = items.slice(0, 30);
        return h(
          'div',
          null,
          h('div', { className: 'gv-section' }, title),
          shown.map((item, i) => {
            const other = byId.get(item.id);
            const text = other ? other.label : item.id;
            const extra = item.edge.label || item.edge.kind || '';
            return h(
              'button',
              { key: item.id + '|' + i, type: 'button', className: 'gv-link', title: text, onClick: () => onPick(item.id) },
              h('span', { className: 'gv-dot', style: { background: colors.get((other && other.category) || '') || '#8a93a6' } }),
              h('span', { className: 'gv-link-text' }, text),
              extra ? h('span', { className: 'gv-muted' }, extra) : null,
            );
          }),
          items.length > shown.length ? h('div', { className: 'gv-muted' }, tr('card.more', { n: items.length - shown.length })) : null,
        );
      };
      const group = node.group ? byId.get(node.group) : null;
      const meta = node.meta && typeof node.meta === 'object' ? Object.entries(node.meta).slice(0, 12) : [];
      const openLabel = !link ? '' : link.type === 'url' ? tr('card.openLink') : link.type === 'graph' ? tr('card.openGraph') : tr('card.open');

      return h(
        'aside',
        { className: 'gv-card', 'aria-label': node.label },
        h(
          'div',
          { className: 'gv-card-head' },
          h('span', { className: 'gv-dot', style: { background: colors.get(node.category || '') || '#8a93a6', marginTop: 5 } }),
          h('div', { className: 'gv-card-title' }, node.label),
          h('button', { type: 'button', className: 'gv-btn gv-btn-icon', title: tr('card.close'), 'aria-label': tr('card.close'), onClick: onClose }, h(Icon, { d: 'M4 4l8 8M12 4l-8 8' })),
        ),
        h(
          'div',
          { className: 'gv-card-body' },
          selected.length > 1 ? h('div', { className: 'gv-muted' }, tr('status.selected', { n: selected.length })) : null,
          node.description ? h('div', { style: { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' } }, node.description) : null,
          h(
            'div',
            null,
            row(tr('card.category'), node.category ? labels.get(node.category) || node.category : ''),
            row(tr('card.importance'), '●'.repeat(impOf(node)) + '○'.repeat(5 - impOf(node))),
            group ? h('div', { className: 'gv-row' }, h('span', { className: 'gv-row-key' }, tr('card.group')), h('button', { type: 'button', className: 'gv-link', style: { width: 'auto', padding: 0 }, onClick: () => onPick(group.id) }, h('span', { className: 'gv-link-text' }, group.label))) : null,
            row(tr('card.location'), link ? linkText(link) : ''),
            meta.map(([key, value]) => h('div', { key, className: 'gv-row' }, h('span', { className: 'gv-row-key' }, key), h('span', { className: 'gv-row-val' }, key === 'bytes' && typeof value === 'number' ? formatBytes(value) : typeof value === 'object' ? JSON.stringify(value) : String(value)))),
          ),
          h(
            'div',
            { className: 'gv-actions' },
            link ? h('button', { type: 'button', className: 'gv-btn gv-btn-primary', onClick: open }, openLabel) : h('span', { className: 'gv-muted' }, tr('card.noLink')),
            link ? h('button', { type: 'button', className: 'gv-btn', onClick: copy }, tr('card.copyPath')) : null,
            filePath ? h('button', { type: 'button', className: 'gv-btn', onClick: add }, tr('card.addToChat')) : null,
            h('button', { type: 'button', className: 'gv-btn', onClick: () => setAsking((v) => !v), 'aria-expanded': asking }, selected.length > 1 ? tr('card.askMany', { n: selected.length }) : tr('card.ask')),
          ),
          asking
            ? h(
                'form',
                {
                  className: 'gv-ask',
                  onSubmit: (event) => {
                    event.preventDefault();
                    ask();
                  },
                },
                h('textarea', {
                  className: 'gv-textarea', value: question, autoFocus: true, placeholder: tr('card.askPlaceholder'), 'aria-label': tr('card.askPlaceholder'),
                  onChange: (event) => setQuestion(event.target.value),
                  onKeyDown: (event) => {
                    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
                      event.preventDefault();
                      ask();
                    }
                  },
                }),
                h('div', { className: 'gv-actions' }, h('button', { type: 'submit', className: 'gv-btn gv-btn-primary', disabled: busy || !question.trim() }, tr('card.askSend')), h('span', { className: 'gv-muted' }, tr('card.multiHint'))),
              )
            : null,
          note ? h('div', { className: note.kind === 'ok' ? 'gv-ok' : 'gv-error', role: 'status' }, note.text) : null,
          h(Preview, { sessionId, graphId: graph.id, node, tr }),
          list(near.out, tr('card.outgoing', { n: near.out.length })),
          list(near.inc, tr('card.incoming', { n: near.inc.length })),
        ),
      );
    }

    function GraphTab({ sessionId, t, useTabInfo }) {
      const tr = pickT(t);
      const info = typeof useTabInfo === 'function' ? useTabInfo() : null;
      const tab = info ? info.tab : null;
      const visible = tab ? tab.visible !== false : true;

      const [list, setList] = useState({ phase: 'loading', graphs: [], message: '' });
      const [currentId, setCurrentId] = useState(null);
      const [loaded, setLoaded] = useState(null); // { graph, view, updatedAt }
      const [graphError, setGraphError] = useState('');
      const [lib, setLib] = useState(null);
      const [libError, setLibError] = useState('');
      const [staged, setStaged] = useState(null); // the loaded graph the canvas draws, once the canvas has a size
      const [busy, setBusy] = useState(false);
      const [selected, setSelected] = useState([]);
      const [cardOpen, setCardOpen] = useState(false);
      const [layout, setLayout] = useState('force');
      const [hidden, setHidden] = useState(() => new Set());
      const [query, setQuery] = useState('');
      const [matchCount, setMatchCount] = useState(0);
      const [mode, setMode] = useState(null); // null | 'rename' | 'delete'
      const [draftTitle, setDraftTitle] = useState('');
      const [notice, setNotice] = useState(null);

      const canvasRef = useRef(null);
      const viewRef = useRef(null);
      const sizedRef = useRef(false);
      const revRef = useRef(-1);
      const loadedRef = useRef(null);
      const currentRef = useRef(null);
      const matchIndex = useRef(0);
      loadedRef.current = loaded;
      currentRef.current = currentId;

      // ---- data
      const loadGraph = useCallback(
        async (id) => {
          setGraphError('');
          try {
            const value = await rpc('graph', { sessionId, id });
            if (currentRef.current !== id) return;
            setLoaded(value);
          } catch (error) {
            if (currentRef.current !== id) return;
            setLoaded(null);
            setGraphError(errText(error));
          }
        },
        [sessionId],
      );
      const pick = useCallback(
        (id) => {
          currentRef.current = id;
          setCurrentId(id);
          setSelected([]);
          setCardOpen(false);
          setQuery('');
          setMode(null);
          setNotice(null);
          if (id) loadGraph(id);
          else setLoaded(null);
        },
        [loadGraph],
      );
      /** Read the workspace's graph list; `follow` switches to the graph a tool just changed. */
      const refresh = useCallback(
        async (follow) => {
          try {
            const state = await rpc('state', { sessionId });
            revRef.current = state.rev;
            setList({ phase: 'ready', graphs: state.graphs, message: '' });
            const ids = new Set(state.graphs.map((g) => g.id));
            const now = currentRef.current;
            let next = now && ids.has(now) ? now : null;
            if ((follow || !next) && state.current && ids.has(state.current)) next = state.current;
            if (!next && state.graphs.length) next = state.graphs[0].id;
            if (next !== now) pick(next);
            else if (next) {
              const entry = state.graphs.find((g) => g.id === next);
              const have = loadedRef.current;
              if (!have || (entry && entry.updatedAt !== have.updatedAt)) loadGraph(next);
            }
          } catch (error) {
            setList((prev) => (prev.phase === 'ready' ? prev : { phase: 'error', graphs: [], message: errText(error) }));
          }
        },
        [sessionId, pick, loadGraph],
      );

      useEffect(() => {
        currentRef.current = null;
        setCurrentId(null);
        setLoaded(null);
        setList({ phase: 'loading', graphs: [], message: '' });
        refresh(true);
      }, [sessionId, refresh]);

      useEffect(() => {
        const onPulse = (sid) => {
          if (sid === sessionId) refresh(true);
        };
        pulses.add(onPulse);
        return () => pulses.delete(onPulse);
      }, [sessionId, refresh]);

      // Another session of this workspace may change graphs: look for a new revision while the tab is on screen.
      useEffect(() => {
        if (!visible) return undefined;
        const timer = window.setInterval(async () => {
          try {
            const state = await rpc('state', { sessionId });
            if (state.rev !== revRef.current) refresh(false);
          } catch (_) {
            /* next tick */
          }
        }, POLL_MS);
        return () => window.clearInterval(timer);
      }, [visible, sessionId, refresh]);

      // ---- engine
      const startLib = useCallback(() => {
        setLibError('');
        loadLib().then(setLib, (error) => setLibError(errText(error)));
      }, []);
      useEffect(startLib, [startLib]);

      // A graph is drawn only while its canvas has a size: a hidden tab keeps its view and takes new graphs when shown.
      const hasCanvas = list.phase === 'ready' && list.graphs.length > 0;
      useEffect(() => {
        const el = canvasRef.current;
        if (!el) return undefined;
        if (typeof ResizeObserver === 'undefined') {
          sizedRef.current = true;
          setStaged(loadedRef.current);
          return undefined;
        }
        const observer = new ResizeObserver(() => {
          const ok = el.clientWidth > 0 && el.clientHeight > 0;
          sizedRef.current = ok;
          if (!ok) return;
          if (viewRef.current) viewRef.current.resize();
          setStaged(loadedRef.current);
        });
        observer.observe(el);
        return () => {
          observer.disconnect();
          sizedRef.current = false;
        };
      }, [hasCanvas]);
      useEffect(() => {
        if (!loaded || sizedRef.current) setStaged(loaded);
      }, [loaded]);

      // One cytoscape instance per loaded graph revision.
      useEffect(() => {
        if (!lib || !staged || !canvasRef.current) return undefined;
        const { graph } = staged;
        const graphId = graph.id;
        let view;
        try {
          view = createView(lib, canvasRef.current, graph, staged.view, {
            onBusy: setBusy,
            onError: (error) => setGraphError(errText(error)),
            onSelect: (ids) => {
              setSelected(ids);
              if (ids.length) setCardOpen(true);
            },
            onSave: (snapshot) => {
              rpc('view.save', { sessionId, id: graphId, view: snapshot }).then(
                (saved) => {
                  const have = loadedRef.current;
                  if (have && have.graph.id === graphId) have.view = saved;
                },
                () => {},
              );
            },
          });
        } catch (error) {
          setGraphError(errText(error));
          return undefined;
        }
        viewRef.current = view;
        setLayout(view.layoutName());
        setHidden(view.hidden());
        setSelected([]);
        return () => {
          viewRef.current = null;
          view.destroy();
          setBusy(false);
        };
      }, [lib, staged, sessionId]);

      // Theme changes redraw labels and edges with the new colours.
      useEffect(() => {
        if (typeof MutationObserver === 'undefined') return undefined;
        let timer = 0;
        const restyle = () => {
          window.clearTimeout(timer);
          timer = window.setTimeout(() => viewRef.current && viewRef.current.restyle(), 80);
        };
        const observer = new MutationObserver(restyle);
        observer.observe(document.documentElement, { attributes: true });
        if (document.body) observer.observe(document.body, { attributes: true });
        const media = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
        if (media && media.addEventListener) media.addEventListener('change', restyle);
        return () => {
          window.clearTimeout(timer);
          observer.disconnect();
          if (media && media.removeEventListener) media.removeEventListener('change', restyle);
        };
      }, []);

      useEffect(() => {
        if (!viewRef.current) return;
        setMatchCount(viewRef.current.search(query));
        matchIndex.current = 0;
      }, [query, staged, lib]);

      // ---- derived
      const graph = loaded ? loaded.graph : null;
      const palette = useMemo(() => (graph ? categoryColors(graph) : null), [graph]);
      const byId = useMemo(() => (graph ? new Map(graph.nodes.map((n) => [n.id, n])) : new Map()), [graph]);
      useEffect(() => {
        const panel = 'graph';
        const publish = entry => {
          const api = window.__dshPanelContext;
          if (api) return api.publish(sessionId, panel, entry);
          const queue = window.__dshPanelContextQueue ||= new Map();
          queue.set(sessionId + '\n' + panel, [sessionId, panel, entry]);
        };
        const nodes = selected.map(id => byId.get(id)).filter(Boolean);
        // Publish null only when nothing is selected: a cleanup null would also undo the user's ×.
        if (!graph || !nodes.length) return void publish(null);
        const ids = new Set(selected);
        const edges = graph.edges.filter(e => ids.has(e.source) || ids.has(e.target));
        edges.sort((a,b) => Number(ids.has(b.source) && ids.has(b.target)) - Number(ids.has(a.source) && ids.has(a.target)));
        const chip = nodes.slice(0,2).map(n => n.label || n.id).join(', ') + (nodes.length > 2 ? ' +' + (nodes.length-2) : '');
        const context = JSON.stringify({type:'graph_selection', graphId:graph.id, title:graph.title, count:nodes.length,
          nodes:nodes.slice(0,40).map(({id,label,description,link}) => ({id,label,description:description?.slice(0,300),link})),
          edgeCount:edges.length, edges:edges.slice(0,80).map(e => ({...e,from:byId.get(e.source)?.label,to:byId.get(e.target)?.label}))});
        publish({title:'Graph', chip, sig:JSON.stringify([graph.id,selected]), context});
      }, [sessionId, graph, selected, byId]);
      useEffect(() => () => {
        const api = window.__dshPanelContext;
        if (api) api.publish(sessionId, 'graph', null);
      }, [sessionId]);

      const focused = selected.length ? byId.get(selected[selected.length - 1]) : null;
      const current = list.graphs.find((g) => g.id === currentId) || null;

      // ---- actions
      const changeLayout = (name) => {
        setLayout(name);
        if (viewRef.current) viewRef.current.setLayout(name);
      };
      const resetLayout = () => {
        if (!viewRef.current || !graph) return;
        setLayout(defaultLayout(graph));
        viewRef.current.reset();
      };
      const toggleCategory = (id) => {
        const next = new Set(hidden);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        setHidden(next);
        if (viewRef.current) viewRef.current.setHidden(next);
      };
      const showAll = () => {
        setHidden(new Set());
        if (viewRef.current) viewRef.current.setHidden([]);
      };
      /** Width the node card covers (or is about to cover) on the right of the canvas. */
      const cardInset = () => {
        const stage = canvasRef.current;
        return stage ? Math.min(320, stage.clientWidth * 0.88) : 0;
      };
      const nextMatch = () => {
        const view = viewRef.current;
        if (!view) return;
        const ids = view.matches();
        if (!ids.length) return;
        const id = ids[matchIndex.current % ids.length];
        matchIndex.current += 1;
        view.select(id, false, cardInset());
      };
      const selectNode = (id) => {
        if (viewRef.current) viewRef.current.select(id, false, cardInset());
      };
      const closeCard = () => {
        setCardOpen(false);
        if (viewRef.current) viewRef.current.clearSelection();
      };
      const rename = async () => {
        const title = draftTitle.trim();
        if (!title || !currentId) return;
        try {
          await rpc('rename', { sessionId, id: currentId, title });
          setMode(null);
          setNotice(null);
          await refresh(false);
        } catch (error) {
          setNotice({ kind: 'error', text: tr('card.failed', { message: errText(error) }) });
        }
      };
      const remove = async () => {
        if (!currentId) return;
        try {
          await rpc('remove', { sessionId, id: currentId });
          setMode(null);
          setNotice(null);
          currentRef.current = null;
          setCurrentId(null);
          setLoaded(null);
          await refresh(false);
        } catch (error) {
          setNotice({ kind: 'error', text: tr('card.failed', { message: errText(error) }) });
        }
      };
      const askForTree = async () => {
        try {
          await promptAgent(sessionId, "Build a graph of this workspace's folder structure and show it in the Graph tab.", tr);
          setNotice({ kind: 'ok', text: tr('empty.sent') });
        } catch (error) {
          setNotice({ kind: 'error', text: tr('card.failed', { message: errText(error) }) });
        }
      };

      // ---- render
      const style = h('style', null, CSS_TEXT);
      if (list.phase === 'loading') return h('div', { className: 'gv-root' }, style, h('div', { className: 'gv-center' }, h('div', { className: 'gv-progress', role: 'progressbar', 'aria-label': tr('status.loading') }), h('div', { className: 'gv-muted' }, tr('status.loading'))));
      if (list.phase === 'error') {
        return h('div', { className: 'gv-root' }, style, h('div', { className: 'gv-center' }, h('div', { className: 'gv-error' }, tr('status.failed', { message: list.message })), h('button', { type: 'button', className: 'gv-btn', onClick: () => refresh(true) }, tr('status.retry'))));
      }
      if (list.graphs.length === 0) {
        return h(
          'div',
          { className: 'gv-root', 'data-graph-view': 'empty' },
          style,
          h(
            'div',
            { className: 'gv-center' },
            h(GraphGlyph, { size: 36 }),
            h('div', { className: 'gv-center-title' }, tr('empty.title')),
            h('div', { className: 'gv-center-body' }, tr('empty.body')),
            h('button', { type: 'button', className: 'gv-btn gv-btn-primary', onClick: askForTree }, tr('empty.action')),
            notice ? h('div', { className: notice.kind === 'ok' ? 'gv-ok' : 'gv-error', role: 'status' }, notice.text) : null,
          ),
        );
      }

      let stageOverlay = null;
      if (graphError) stageOverlay = h('div', { className: 'gv-center' }, h('div', { className: 'gv-error' }, tr('status.failed', { message: graphError })), h('button', { type: 'button', className: 'gv-btn', onClick: () => currentId && loadGraph(currentId) }, tr('status.retry')));
      else if (libError) stageOverlay = h('div', { className: 'gv-center' }, h('div', { className: 'gv-error' }, tr('status.libraryFailed', { message: libError })), h('button', { type: 'button', className: 'gv-btn', onClick: startLib }, tr('status.retry')));
      else if (!lib || !loaded) stageOverlay = h('div', { className: 'gv-center' }, h('div', { className: 'gv-progress', role: 'progressbar', 'aria-label': tr(lib ? 'status.loading' : 'status.library') }), h('div', { className: 'gv-muted' }, tr(lib ? 'status.loading' : 'status.library')));

      const ready = !!(lib && loaded && !graphError);
      const hiddenNodes = graph && hidden.size ? graph.nodes.filter((n) => hidden.has(n.category || '')).length : 0;

      return h(
        'div',
        { className: 'gv-root', 'data-graph-view': currentId || '' },
        style,
        h(
          'div',
          { className: 'gv-bar' },
          mode === 'rename'
            ? h(
                'form',
                {
                  style: { display: 'contents' },
                  onSubmit: (event) => {
                    event.preventDefault();
                    rename();
                  },
                },
                h('input', { className: 'gv-input gv-bar-grow', value: draftTitle, autoFocus: true, maxLength: 200, placeholder: tr('picker.titlePlaceholder'), 'aria-label': tr('picker.titlePlaceholder'), onChange: (event) => setDraftTitle(event.target.value), onKeyDown: (event) => event.key === 'Escape' && setMode(null) }),
                h('button', { type: 'submit', className: 'gv-btn gv-btn-primary', disabled: !draftTitle.trim() }, tr('picker.save')),
                h('button', { type: 'button', className: 'gv-btn', onClick: () => setMode(null) }, tr('picker.cancel')),
              )
            : mode === 'delete'
              ? h(
                  React.Fragment,
                  null,
                  h('span', { className: 'gv-bar-grow' }, tr('picker.deleteConfirm', { title: current ? current.title : '' })),
                  h('button', { type: 'button', className: 'gv-btn gv-btn-danger', autoFocus: true, onClick: remove }, tr('picker.delete')),
                  h('button', { type: 'button', className: 'gv-btn', onClick: () => setMode(null) }, tr('picker.cancel')),
                )
              : h(
                  React.Fragment,
                  null,
                  h(
                    'select',
                    { className: 'gv-select', value: currentId || '', 'aria-label': tr('picker.label'), title: current ? current.title : '', onChange: (event) => pick(event.target.value) },
                    list.graphs.map((g) => h('option', { key: g.id, value: g.id }, g.title)),
                  ),
                  h('button', { type: 'button', className: 'gv-btn gv-btn-icon', title: tr('picker.rename'), 'aria-label': tr('picker.rename'), disabled: !current, onClick: () => { setDraftTitle(current ? current.title : ''); setNotice(null); setMode('rename'); } }, h(Icon, { d: 'M3 13l.6-2.8L11 2.8l2.2 2.2-7.4 7.4L3 13z' })),
                  h('button', { type: 'button', className: 'gv-btn gv-btn-icon', title: tr('picker.delete'), 'aria-label': tr('picker.delete'), disabled: !current, onClick: () => { setNotice(null); setMode('delete'); } }, h(Icon, { d: 'M3.5 4.5h9M6.5 4.5V3h3v1.5M5 4.5l.5 8.5h5l.5-8.5' })),
                  h('input', {
                    className: 'gv-input gv-search', type: 'search', value: query, placeholder: tr('search.placeholder'), 'aria-label': tr('search.placeholder'), disabled: !ready,
                    onChange: (event) => setQuery(event.target.value),
                    onKeyDown: (event) => {
                      if (event.key === 'Enter') nextMatch();
                      if (event.key === 'Escape') setQuery('');
                    },
                  }),
                  query.trim() ? h('button', { type: 'button', className: 'gv-btn', disabled: !matchCount, title: tr('search.next'), onClick: nextMatch }, matchCount ? tr('search.count', { n: matchCount }) : tr('search.none')) : null,
                  h('span', { className: 'gv-bar-grow' }),
                  h(
                    'select',
                    { className: 'gv-select', value: layout, 'aria-label': tr('layout.label'), title: tr('layout.label'), disabled: !ready || busy, onChange: (event) => changeLayout(event.target.value) },
                    LAYOUTS.map((name) => h('option', { key: name, value: name }, tr('layout.' + name))),
                  ),
                  h('button', { type: 'button', className: 'gv-btn gv-btn-icon', title: tr('view.zoomOut'), 'aria-label': tr('view.zoomOut'), disabled: !ready, onClick: () => viewRef.current && viewRef.current.zoomBy(1 / 1.3) }, h(Icon, { d: 'M3.5 8h9' })),
                  h('button', { type: 'button', className: 'gv-btn gv-btn-icon', title: tr('view.zoomIn'), 'aria-label': tr('view.zoomIn'), disabled: !ready, onClick: () => viewRef.current && viewRef.current.zoomBy(1.3) }, h(Icon, { d: 'M3.5 8h9M8 3.5v9' })),
                  h('button', { type: 'button', className: 'gv-btn', disabled: !ready, onClick: () => viewRef.current && viewRef.current.fit() }, tr('view.fit')),
                  h('button', { type: 'button', className: 'gv-btn', disabled: !ready || busy, onClick: resetLayout }, tr('view.reset')),
                ),
        ),
        notice ? h('div', { className: 'gv-legend ' + (notice.kind === 'ok' ? 'gv-ok' : 'gv-error'), role: 'status' }, notice.text) : null,
        palette && palette.order.length > 0
          ? h(
              'div',
              { className: 'gv-legend', role: 'group', 'aria-label': tr('card.category') },
              palette.order.map((id) => {
                const name = id === '' ? tr('legend.none') : palette.labels.get(id) || id;
                const off = hidden.has(id);
                return h(
                  'button',
                  { key: id || '~none', type: 'button', className: 'gv-chip' + (off ? ' gv-chip-off' : ''), 'aria-pressed': !off, title: tr('legend.toggle', { name }), onClick: () => toggleCategory(id) },
                  h('span', { className: 'gv-dot', style: { background: palette.colors.get(id) } }),
                  h('span', null, name),
                  h('span', { className: 'gv-muted' }, palette.counts.get(id)),
                );
              }),
              hidden.size ? h('button', { type: 'button', className: 'gv-chip', onClick: showAll }, tr('legend.all')) : null,
            )
          : null,
        h(
          'div',
          { className: 'gv-stage' },
          h('div', { ref: canvasRef, className: 'gv-canvas', role: 'img', 'aria-label': graph ? graph.title : tr('tab.title') }),
          stageOverlay,
          busy && graph ? h('div', { className: 'gv-busy', role: 'status' }, h('div', { className: 'gv-progress', style: { width: 80 } }), h('span', null, tr('status.layout', { n: graph.nodes.length }))) : null,
          ready && cardOpen && focused
            ? h(NodeCard, {
                sessionId, graph, node: focused, selected, colors: palette.colors, labels: palette.labels, tab, tr,
                onPick: selectNode, onClose: closeCard,
                onOpenGraph: (id) => {
                  if (list.graphs.some((g) => g.id === id)) pick(id);
                  else setNotice({ kind: 'error', text: tr('card.failed', { message: id }) });
                },
              })
            : null,
        ),
        graph
          ? h(
              'div',
              { className: 'gv-foot' },
              h('span', { className: 'gv-foot-grow', title: graph.description || '' }, graph.description || graph.title),
              selected.length > 1 ? h('span', null, tr('status.selected', { n: selected.length })) : null,
              hiddenNodes ? h('span', null, tr('status.hiddenCount', { n: hiddenNodes })) : null,
              h('span', null, tr('status.counts', { nodes: graph.nodes.length, edges: graph.edges.length })),
            )
          : null,
      );
    }

    // Header button: opens the tab, and opens it once when a tool creates or changes a graph.
    function OpenButton({ sessionId, useChat, t }) {
      const tr = pickT(t);
      const latest = useChat(selectLatestCall);
      const seen = useRef(latest);
      const mounted = useRef(Date.now());
      const open = useCallback(() => {
        const sidebar = appCtx && appCtx.get('sidebarRight');
        if (sidebar) sidebar.openTab(TAB_KIND);
      }, []);
      useEffect(() => {
        // The first id of a session whose history is still loading is an old call, not a new graph.
        const history = seen.current === '' && Date.now() - mounted.current < 5000;
        if (latest && latest !== seen.current && !history) {
          open();
          pulse(sessionId);
        }
        seen.current = latest;
      }, [latest, sessionId, open]);
      return h(React.Fragment, null, h('style', null, CSS_TEXT), h('button', { type: 'button', className: 'gv-open', title: tr('button.label'), 'aria-label': tr('button.label'), onClick: open }, h(GraphGlyph)));
    }
    function GuideIcon() {
      return h(GraphGlyph, { size: 24 });
    }

    return {
      inject: ['slots', 'locale', 'sidebarRight', 'sidebarRightTabs', 'remote', 'remote.session'],
      // Exposed for the plugin's own tests.
      internals: { categoryColors, forest, slots, layoutTree, layoutRadial, layoutGrid, defaultLayout, fileAddress, mentionFor, linkText, neighbours, askText, elementsFor, styleFor, createView, selectLatestCall, loadLib, unloadLib, GraphTab, OpenButton, en, ko, CSS_TEXT },
      apply(ctx) {
        appCtx = ctx;
        ctx.effect(
          () => () => {
            appCtx = null;
            unloadLib();
          },
          'graph-view: app handle',
        );
        ctx.effect(() => {
          const disposers = Object.entries({ en, ko }).map(([id, dict]) => ctx.locale.register(NS, id, dict));
          return () => disposers.forEach((dispose) => dispose());
        }, 'graph-view: dictionaries');
        boundT = ctx.locale.bind(NS);
        ctx.effect(
          () =>
            ctx.sidebarRightTabs.register({
              id: TAB_ID,
              kind: TAB_KIND,
              title: () => boundT('tab.title'),
              keepMounted: true,
              guide: [{ id: 'open', order: 45, title: () => boundT('guide.title'), description: () => boundT('guide.description'), icon: GuideIcon }],
            }),
          'graph-view: tab type',
        );
        ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({ name: 'sidebar.right.pane.tab', key: TAB_ID, locale: NS }, GraphTab));
        ctx.slots.inject('conversation.session.header.utilities', () =>
          ctx.slots.register({ name: 'conversation.session.header.utilities', id: 'graph-view', order: 3, locale: NS }, OpenButton),
        );
      },
    };
  },
});
