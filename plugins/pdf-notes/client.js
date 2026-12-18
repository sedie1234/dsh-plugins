window.__ModuleLoader__.load({
  id: '@local/pdf-notes',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useState, useEffect, useLayoutEffect, useMemo, useRef, useCallback } = React;

    const NS = 'pdf-notes';
    const TAB_ID = '@local/pdf-notes';
    const TAB_KIND = 'pdfnotes';
    const FILE_ID = '@local/pdf-notes/file';
    const FILE_KIND = 'pdfnotes-file';
    const PDFJS_VERSION = '4.10.38';
    const PDFJS_BASE = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@' + PDFJS_VERSION + '/';
    const MAX_IMAGES = 6;

    // ------------------------------------------------------------------ text
    const en = {
      'tab.title': 'PDF notes',
      'button.label': 'PDF notes',
      'empty.title': 'Open a PDF',
      'empty.hint': 'Pick a PDF from the workspace, or ask the agent to open one.',
      'path.placeholder': 'Path to a .pdf (workspace-relative or absolute)',
      'path.open': 'Open',
      'list.title': 'PDFs in this workspace',
      'list.loading': 'Searching…',
      'list.none': 'No PDF found in the workspace.',
      'loading.lib': 'Loading the PDF engine…',
      'loading.read': 'Reading the file…',
      'loading.parse': 'Opening the PDF…',
      'error.lib': 'Could not load the PDF engine (pdf.js) from cdn.jsdelivr.net. Check the internet connection and the app security policy.',
      'error.read': 'Could not read the file: {message}',
      'error.parse': 'Could not open the PDF: {message}',
      'toolbar.change': 'Change file',
      'toolbar.default': 'Default viewer',
      'toolbar.reload': 'Reload',
      'status.reloaded': 'The file changed and was reloaded.',
      'toolbar.page': 'Page {n} / {total}',
      'toolbar.zoomIn': 'Zoom in',
      'toolbar.zoomOut': 'Zoom out',
      'toolbar.fit': 'Fit width',
      'toolbar.mark': 'Mark area',
      'toolbar.markHint': 'Drag on a page to mark an area',
      'toolbar.text': 'Select text',
      'toolbar.textHint': 'Drag over text to select it, then press Add note',
      'select.add': 'Add note',
      'draft.text': 'Selected text on page {n}',
      'notes.title': 'Notes',
      'notes.count': '{n}',
      'notes.empty': 'Drag on a page to mark an area, then write a memo or ask the agent about it.',
      'notes.pageNote': 'Page note',
      'draft.region': 'Marked area on page {n}',
      'draft.page': 'Note for page {n}',
      'draft.noText': 'No text found in the area. The agent will see the image.',
      'draft.placeholder': 'Write a memo or a question',
      'draft.save': 'Save memo',
      'draft.ask': 'Ask agent',
      'draft.cancel': 'Cancel',
      'note.memo': 'Memo',
      'note.question': 'Question',
      'note.sent': 'Sent',
      'note.resolved': 'Done',
      'note.edit': 'Edit',
      'note.delete': 'Delete',
      'note.save': 'Save',
      'note.send': 'Send',
      'note.codex': 'To Codex',
      'note.reply': 'Agent: {text}',
      'send.memos': 'Send memos ({n})',
      'send.share': 'Share notes',
      'status.shared': 'Shared {n} notes. Tell the agent to read them.',
      'status.sent': 'Sent to the agent.',
      'status.sentMemos': 'Sent {n} memos to the agent.',
      'status.failed': 'Failed: {message}',
      'status.unavailable': 'The connection to the app is not ready.',
    };
    const zh = {
      'tab.title': 'PDF 批注',
      'button.label': 'PDF 批注',
      'empty.title': '打开 PDF',
      'empty.hint': '从工作区选择一个 PDF，或让智能体帮你打开。',
      'path.placeholder': 'PDF 路径（工作区相对路径或绝对路径）',
      'path.open': '打开',
      'list.title': '工作区中的 PDF',
      'list.loading': '正在搜索…',
      'list.none': '工作区中没有找到 PDF。',
      'loading.lib': '正在加载 PDF 引擎…',
      'loading.read': '正在读取文件…',
      'loading.parse': '正在打开 PDF…',
      'error.lib': '无法从 cdn.jsdelivr.net 加载 PDF 引擎（pdf.js）。请检查网络连接和应用安全策略。',
      'error.read': '无法读取文件：{message}',
      'error.parse': '无法打开 PDF：{message}',
      'toolbar.change': '更换文件',
      'toolbar.default': '默认查看器',
      'toolbar.reload': '重新加载',
      'status.reloaded': '文件已更改，已重新加载。',
      'toolbar.page': '第 {n} / {total} 页',
      'toolbar.zoomIn': '放大',
      'toolbar.zoomOut': '缩小',
      'toolbar.fit': '适合宽度',
      'toolbar.mark': '框选区域',
      'toolbar.markHint': '在页面上拖动以框选区域',
      'toolbar.text': '选择文字',
      'toolbar.textHint': '拖动选择文字，然后点击“添加批注”',
      'select.add': '添加批注',
      'draft.text': '第 {n} 页选中的文字',
      'notes.title': '批注',
      'notes.count': '{n}',
      'notes.empty': '在页面上拖动框选区域，然后写备忘或向智能体提问。',
      'notes.pageNote': '页面批注',
      'draft.region': '第 {n} 页的选中区域',
      'draft.page': '第 {n} 页的批注',
      'draft.noText': '该区域没有文字，智能体会看到图片。',
      'draft.placeholder': '写备忘或提问',
      'draft.save': '保存备忘',
      'draft.ask': '询问智能体',
      'draft.cancel': '取消',
      'note.memo': '备忘',
      'note.question': '提问',
      'note.sent': '已发送',
      'note.resolved': '已处理',
      'note.edit': '编辑',
      'note.delete': '删除',
      'note.save': '保存',
      'note.send': '发送',
      'note.codex': '发送到 Codex',
      'note.reply': '智能体：{text}',
      'send.memos': '发送备忘（{n}）',
      'send.share': '分享批注',
      'status.shared': '已分享 {n} 条批注。请让智能体读取。',
      'status.sent': '已发送给智能体。',
      'status.sentMemos': '已向智能体发送 {n} 条备忘。',
      'status.failed': '失败：{message}',
      'status.unavailable': '与应用的连接尚未就绪。',
    };
    const ja = {
      'tab.title': 'PDF メモ',
      'button.label': 'PDF メモ',
      'empty.title': 'PDF を開く',
      'empty.hint': 'ワークスペースの PDF を選ぶか、エージェントに開いてもらいます。',
      'path.placeholder': 'PDF のパス（ワークスペース相対または絶対）',
      'path.open': '開く',
      'list.title': 'ワークスペース内の PDF',
      'list.loading': '検索中…',
      'list.none': 'ワークスペースに PDF が見つかりません。',
      'loading.lib': 'PDF エンジンを読み込み中…',
      'loading.read': 'ファイルを読み込み中…',
      'loading.parse': 'PDF を開いています…',
      'error.lib': 'cdn.jsdelivr.net から PDF エンジン（pdf.js）を読み込めません。インターネット接続とアプリのセキュリティポリシーを確認してください。',
      'error.read': 'ファイルを読み込めません: {message}',
      'error.parse': 'PDF を開けません: {message}',
      'toolbar.change': 'ファイルを変更',
      'toolbar.default': '標準ビューアー',
      'toolbar.reload': '再読み込み',
      'status.reloaded': 'ファイルが変更されたため再読み込みしました。',
      'toolbar.page': '{n} / {total} ページ',
      'toolbar.zoomIn': '拡大',
      'toolbar.zoomOut': '縮小',
      'toolbar.fit': '幅に合わせる',
      'toolbar.mark': '範囲を囲む',
      'toolbar.markHint': 'ページ上をドラッグして範囲を囲みます',
      'toolbar.text': '文字を選択',
      'toolbar.textHint': '文字をドラッグで選択し、「メモを追加」を押します',
      'select.add': 'メモを追加',
      'draft.text': '{n} ページで選択した文字',
      'notes.title': 'メモ',
      'notes.count': '{n}',
      'notes.empty': 'ページ上をドラッグして範囲を囲み、メモを書くかエージェントに質問します。',
      'notes.pageNote': 'ページメモ',
      'draft.region': '{n} ページの囲んだ範囲',
      'draft.page': '{n} ページのメモ',
      'draft.noText': '範囲に文字がありません。エージェントは画像を見ます。',
      'draft.placeholder': 'メモまたは質問を書く',
      'draft.save': 'メモを保存',
      'draft.ask': 'エージェントに質問',
      'draft.cancel': 'キャンセル',
      'note.memo': 'メモ',
      'note.question': '質問',
      'note.sent': '送信済み',
      'note.resolved': '完了',
      'note.edit': '編集',
      'note.delete': '削除',
      'note.save': '保存',
      'note.send': '送信',
      'note.codex': 'Codex に送る',
      'note.reply': 'エージェント: {text}',
      'send.memos': 'メモを送信（{n}）',
      'send.share': 'メモを共有',
      'status.shared': '{n} 件のメモを共有しました。エージェントに読むよう伝えてください。',
      'status.sent': 'エージェントに送信しました。',
      'status.sentMemos': '{n} 件のメモを送信しました。',
      'status.failed': '失敗: {message}',
      'status.unavailable': 'アプリとの接続の準備ができていません。',
    };
    const DICTS = { en, zh, ja };

    // ------------------------------------------------------------ app handles
    let appCtx = null;
    let boundT = null;
    const getRemote = () => (appCtx ? appCtx.remote : undefined);
    const pickT = (t) => t || boundT || ((key) => key);
    const errText = (error) => (error && error.message ? error.message : String(error));

    // --------------------------------------------------------------- pdf.js
    let pdfjsPromise = null;
    function loadPdfjs() {
      if (!pdfjsPromise) {
        pdfjsPromise = (async () => {
          const lib = await import(PDFJS_BASE + 'build/pdf.min.mjs');
          const response = await fetch(PDFJS_BASE + 'build/pdf.worker.min.mjs');
          if (!response.ok) throw new Error('worker ' + response.status);
          const blob = new Blob([await response.text()], { type: 'text/javascript' });
          lib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(blob);
          return lib;
        })();
        pdfjsPromise.catch(() => {
          pdfjsPromise = null;
        });
      }
      return pdfjsPromise;
    }

    function toBytes(data) {
      if (data instanceof Uint8Array) return data;
      if (data instanceof ArrayBuffer) return new Uint8Array(data);
      if (data && data.buffer instanceof ArrayBuffer) return new Uint8Array(data.buffer, data.byteOffset || 0, data.byteLength);
      if (typeof data === 'string') return Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
      if (Array.isArray(data)) return Uint8Array.from(data);
      throw new Error('unsupported file data');
    }

    async function readFile(sessionId, path, signal) {
      const remote = getRemote();
      const files = remote && remote.workspaceFiles;
      if (!files) throw new Error('workspace files are unavailable');
      const first = await files.readBytes(sessionId, path, {}, signal);
      if (first.ok) return toBytes(first.value.data);
      if (/not-found|ENOENT|no such/i.test(JSON.stringify(first.error))) throw new Error(errText(first.error));
      const chunks = [];
      let offset = 0;
      for (;;) {
        const next = await files.readBytes(sessionId, path, { range: { offset, length: 1048576 } }, signal);
        if (!next.ok) throw new Error(errText(next.error));
        const data = toBytes(next.value.data);
        if (data.length > 0) chunks.push(data);
        offset += data.length;
        if (next.value.eof || data.length === 0) break;
      }
      const out = new Uint8Array(offset);
      let at = 0;
      for (const chunk of chunks) {
        out.set(chunk, at);
        at += chunk.length;
      }
      return out;
    }

    // -------------------------------------------------------------- geometry
    const clamp01 = (v) => Math.min(1, Math.max(0, v));
    function mul(a, b) {
      return [
        a[0] * b[0] + a[2] * b[1],
        a[1] * b[0] + a[3] * b[1],
        a[0] * b[2] + a[2] * b[3],
        a[1] * b[2] + a[3] * b[3],
        a[0] * b[4] + a[2] * b[5] + a[4],
        a[1] * b[4] + a[3] * b[5] + a[5],
      ];
    }
    /** Text runs of a page as boxes in scale-1 viewport pixels. */
    function boxesFrom(content, viewport) {
      const boxes = [];
      for (const item of content.items) {
        if (typeof item.str !== 'string' || item.str.trim() === '') continue;
        const tx = mul(viewport.transform, item.transform);
        const height = Math.hypot(tx[2], tx[3]) || 1;
        const width = (item.width || 0) * viewport.scale;
        boxes.push({ str: item.str, x: tx[4], y: tx[5] - height, w: width, h: height, cx: tx[4] + width / 2, cy: tx[5] - height / 2 });
      }
      return boxes;
    }
    /** Text of the runs whose centre lies inside a normalised rectangle, in reading order. */
    function quoteFor(boxes, pageW, pageH, rect) {
      const x0 = rect.x * pageW - 2;
      const x1 = (rect.x + rect.w) * pageW + 2;
      const y0 = rect.y * pageH - 2;
      const y1 = (rect.y + rect.h) * pageH + 2;
      const inside = boxes.filter((b) => b.cx >= x0 && b.cx <= x1 && b.cy >= y0 && b.cy <= y1);
      inside.sort((a, b) => a.cy - b.cy || a.x - b.x);
      const lines = [];
      for (const box of inside) {
        const last = lines[lines.length - 1];
        if (last && Math.abs(box.cy - last.cy) < Math.max(box.h, last.h) * 0.6) last.items.push(box);
        else lines.push({ cy: box.cy, h: box.h, items: [box] });
      }
      return lines
        .map((line) => {
          line.items.sort((a, b) => a.x - b.x);
          let text = '';
          let prev = null;
          for (const box of line.items) {
            if (prev && box.x - (prev.x + prev.w) > prev.h * 0.15 && !/\s$/.test(text) && !/^\s/.test(box.str)) text += ' ';
            text += box.str;
            prev = box;
          }
          return text.trim();
        })
        .join('\n')
        .trim();
    }
    function normRect(d) {
      const x = Math.min(d.x0, d.x1);
      const y = Math.min(d.y0, d.y1);
      return { x, y, w: Math.abs(d.x1 - d.x0), h: Math.abs(d.y1 - d.y0) };
    }
    const pct = (v) => Math.round(v * 100) + '%';

    const MODE_KEY = 'pdf-notes.mode.v1';
    /**
     * The current text selection inside `area`, clipped to the page where it starts:
     * the exact selected text, one box per line and their padded bounding box,
     * all as fractions of the page from its top-left corner.
     */
    function selectionOnPage(area) {
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return null;
      const range = sel.getRangeAt(0);
      const startNode = range.startContainer;
      const startEl = startNode && startNode.nodeType === 1 ? startNode : startNode && startNode.parentElement;
      const pageEl = startEl && startEl.closest ? startEl.closest('[data-pdf-page]') : null;
      if (!pageEl || !area.contains(pageEl)) return null;
      const layer = pageEl.querySelector('.textLayer');
      const clipped = range.cloneRange();
      if (layer && !layer.contains(range.endContainer)) clipped.setEnd(layer, layer.childNodes.length);
      const quote = clipped.toString().replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
      if (!quote) return null;
      const pr = pageEl.getBoundingClientRect();
      if (!(pr.width > 0 && pr.height > 0)) return null;
      const raw = Array.from(clipped.getClientRects()).filter(
        (r) => r.width > 0.5 && r.height > 0.5 && r.right > pr.left && r.left < pr.right && r.bottom > pr.top && r.top < pr.bottom,
      );
      if (raw.length === 0) return null;
      raw.sort((a, b) => a.top - b.top || a.left - b.left);
      const lines = [];
      for (const r of raw) {
        const cy = (r.top + r.bottom) / 2;
        const line = lines.find((l) => Math.abs(l.cy - cy) < Math.max(l.bottom - l.top, r.height) * 0.5);
        if (line) {
          line.left = Math.min(line.left, r.left);
          line.right = Math.max(line.right, r.right);
          line.top = Math.min(line.top, r.top);
          line.bottom = Math.max(line.bottom, r.bottom);
        } else {
          lines.push({ cy, left: r.left, right: r.right, top: r.top, bottom: r.bottom });
        }
      }
      const toNorm = (l) => {
        const left = Math.max(l.left, pr.left);
        const top = Math.max(l.top, pr.top);
        const right = Math.min(l.right, pr.right);
        const bottom = Math.min(l.bottom, pr.bottom);
        return { x: (left - pr.left) / pr.width, y: (top - pr.top) / pr.height, w: (right - left) / pr.width, h: (bottom - top) / pr.height };
      };
      const rects = lines.slice(0, 80).map(toNorm).filter((r) => r.w > 0 && r.h > 0);
      if (rects.length === 0) return null;
      const pad = 0.006;
      const x0 = Math.max(0, Math.min(...rects.map((r) => r.x)) - pad);
      const y0 = Math.max(0, Math.min(...rects.map((r) => r.y)) - pad);
      const x1 = Math.min(1, Math.max(...rects.map((r) => r.x + r.w)) + pad);
      const y1 = Math.min(1, Math.max(...rects.map((r) => r.y + r.h)) + pad);
      const last = lines[Math.min(lines.length, 80) - 1];
      return {
        page: Number(pageEl.dataset.pdfPage),
        quote,
        rects,
        rect: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 },
        endRight: Math.min(last.right, pr.right),
        endBottom: Math.min(last.bottom, pr.bottom),
      };
    }

    // ---------------------------------------------------------------- storage
    const noteKey = (sessionId, path) => 'pdf-notes.v1.' + sessionId + '|' + path;
    function loadNotes(sessionId, path) {
      try {
        const raw = window.localStorage.getItem(noteKey(sessionId, path));
        const list = raw ? JSON.parse(raw) : [];
        return Array.isArray(list) ? list : [];
      } catch (_) {
        return [];
      }
    }
    function saveNotes(sessionId, path, notes) {
      try {
        window.localStorage.setItem(noteKey(sessionId, path), JSON.stringify(notes));
      } catch (_) {
        /* storage unavailable: notes stay in memory */
      }
    }

    // ---------------------------------------------------------- file addresses
    const FILE_PREFIX = 'dsh-resource://file/';
    const encSeg = (segment) => encodeURIComponent(segment).replace(/%3A/gi, ':');
    /** Address of a workspace file (relative, or absolute) as the chat and file tree spell it. */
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
    /** Open a workspace PDF in this viewer as a resource tab (replacing the picker tab when given). */
    function openFile(sessionId, path, tab) {
      const address = fileAddress(sessionId, path);
      if (tab && tab.actions && tab.actions.openResource) {
        tab.actions.openResource(address, { replaceTab: true });
        return;
      }
      const sidebar = appCtx && appCtx.get('sidebarRight');
      if (sidebar) sidebar.openResource(address);
    }

    // ---------------------------------------- reading the agent's tool results
    const EMPTY_MAP = new Map();
    const resolveCache = { nodes: null, value: EMPTY_MAP };
    function selectResolved(snapshot) {
      const nodes = snapshot && snapshot.legacy ? snapshot.legacy.nodes : null;
      if (!nodes) return EMPTY_MAP;
      if (resolveCache.nodes === nodes) return resolveCache.value;
      const map = new Map();
      for (const node of nodes) {
        if (node.kind !== 'tool-result' || node.name !== 'pdf_note_resolve' || node.isError) continue;
        try {
          const args = JSON.parse(node.call ? node.call.argsRaw : '');
          if (args && typeof args.file === 'string' && Array.isArray(args.ids)) {
            for (const id of args.ids) map.set(args.file + '#' + id, { reply: typeof args.reply === 'string' ? args.reply : '' });
          }
        } catch (_) {
          /* ignore malformed calls */
        }
      }
      resolveCache.nodes = nodes;
      resolveCache.value = map;
      return map;
    }
    const openCache = { nodes: null, value: '' };
    function selectLatestOpen(snapshot) {
      const nodes = snapshot && snapshot.legacy ? snapshot.legacy.nodes : null;
      if (!nodes) return '';
      if (openCache.nodes === nodes) return openCache.value;
      let value = '';
      for (let i = nodes.length - 1; i >= 0; i--) {
        const node = nodes[i];
        if (node.kind !== 'tool-result' || node.name !== 'pdf_open' || node.isError) continue;
        try {
          const args = JSON.parse(node.call ? node.call.argsRaw : '');
          if (args && typeof args.path === 'string') {
            value = node.callId + '|' + args.path.trim();
            break;
          }
        } catch (_) {
          /* ignore */
        }
      }
      openCache.nodes = nodes;
      openCache.value = value;
      return value;
    }

    // ------------------------------------------------------------------ styles
    const CSS_TEXT = `
.pn-root{display:flex;flex-direction:column;height:100%;min-height:260px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-size:12px;line-height:18px}
.pn-bar{display:flex;align-items:center;gap:6px;padding:6px 10px;border-bottom:1px solid var(--dsw-alias-border-l1);flex:none;flex-wrap:wrap}
.pn-file{flex:1 1 120px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:500}
.pn-sep{width:1px;height:16px;background:var(--dsw-alias-border-l1);flex:none}
.pn-muted{color:var(--dsw-alias-label-secondary)}
.pn-btn{flex:none;box-sizing:border-box;height:28px;padding:0 10px;border:0;border-radius:var(--dsw-radius-sm,8px);background:transparent;box-shadow:inset 0 0 0 var(--dsh-hairline-width,.5px) var(--dsw-alias-border-l3);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;line-height:18px;cursor:pointer;white-space:nowrap}
.pn-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}
.pn-btn:active:not(:disabled){background:var(--dsw-alias-interactive-bg-active)}
.pn-btn:disabled{opacity:.4;cursor:not-allowed}
.pn-btn:focus-visible,.pn-open:focus-visible,.pn-link:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px}
.pn-btn-icon{width:28px;padding:0}
.pn-btn-on,.pn-btn-on:hover:not(:disabled){color:var(--dsw-alias-label-primary);background:var(--dsw-alias-button-ghost-active-fill);box-shadow:inset 0 0 0 1px var(--dsw-alias-button-ghost-active-border)}
.pn-btn-primary{background:var(--dsw-alias-button-primary-fill);box-shadow:none;color:var(--dsw-alias-label-primary-foreground)}
.pn-btn-primary:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover)}
.pn-btn-danger{color:var(--dsw-alias-state-error-primary)}
.pn-body{display:flex;flex:1 1 auto;min-height:0}
.pn-narrow .pn-body{flex-direction:column}
.pn-pages{position:relative;flex:1 1 auto;min-width:0;min-height:0;overflow:auto;padding:12px 0;background:var(--dsw-alias-bg-layer-2)}
.pn-page{position:relative;margin:0 auto 12px;background:#fff;box-shadow:0 1px 4px rgba(0,0,0,.25)}
.pn-canvas{display:block;width:100%;height:100%}
.pn-page .textLayer{position:absolute;text-align:initial;inset:0;overflow:clip;opacity:1;line-height:1;-webkit-text-size-adjust:none;text-size-adjust:none;forced-color-adjust:none;transform-origin:0 0;caret-color:CanvasText;z-index:1;-webkit-user-select:text;user-select:text;pointer-events:auto}
.pn-page .textLayer :is(span,br){color:transparent;position:absolute;white-space:pre;cursor:text;transform-origin:0% 0%;-webkit-user-select:text;user-select:text}
.pn-page .textLayer > :not(.markedContent),.pn-page .textLayer .markedContent span:not(.markedContent){z-index:1}
.pn-page .textLayer span.markedContent{top:0;height:0}
.pn-page .textLayer ::selection{background:rgba(0,0,255,.25);background:color-mix(in srgb,AccentColor,transparent 75%)}
.pn-page .textLayer br::selection{background:transparent}
.pn-page .textLayer .endOfContent{display:block;position:absolute;inset:100% 0 0;z-index:0;cursor:default;-webkit-user-select:none;user-select:none}
.pn-page .textLayer.selecting .endOfContent{top:0}
.pn-hl{position:absolute;background:rgba(242,182,50,.38);mix-blend-mode:multiply;pointer-events:none;border-radius:2px}
.pn-hl-sel{background:rgba(214,69,61,.32)}
.pn-hl-draft{background:rgba(47,125,225,.28)}
.pn-badge-text{transform:translate(-6px,-14px)}
.pn-badge-sel{background:#d6453d}
.pn-pill{position:absolute;z-index:5;transform:translateX(-100%);display:flex;gap:4px;padding:4px;border:0;--dsw-elevation-stroke-color:var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-md,12px);background:var(--dsw-specific-menu,var(--dsw-menu-surface-fill,var(--dsw-alias-bg-layer-2)));backdrop-filter:var(--dsw-menu-backdrop-filter,blur(40px) saturate(150%));box-shadow:var(--dsw-elevation-prominent,0 4px 14px rgba(0,0,0,.18))}
.pn-seg{display:inline-flex;flex:none;gap:2px;padding:2px;border-radius:var(--dsw-radius-sm,8px);background:var(--dsw-alias-interactive-bg-hover)}
.pn-seg .pn-btn{height:24px;box-shadow:none;border-radius:6px;color:var(--dsw-alias-label-secondary)}
.pn-seg .pn-btn:hover:not(:disabled){background:transparent;color:var(--dsw-alias-label-primary)}
.pn-seg .pn-btn.pn-btn-on,.pn-seg .pn-btn.pn-btn-on:hover:not(:disabled){background:var(--dsw-alias-bg-layer-1);box-shadow:var(--dsw-elevation-soft,0 1px 3px rgba(0,0,0,.12));color:var(--dsw-alias-label-primary)}
.pn-overlay{position:absolute;inset:0;z-index:2}
.pn-overlay-text{pointer-events:none}
.pn-overlay-mark{cursor:crosshair;touch-action:none}
.pn-rect{position:absolute;box-sizing:border-box;border:2px solid #e8a317;background:rgba(242,182,50,.22);pointer-events:none;border-radius:2px}
.pn-rect-sel{border-color:#d6453d;background:rgba(214,69,61,.2)}
.pn-rect-draft{border-style:dashed;border-color:#2f7de1;background:rgba(47,125,225,.18)}
.pn-badge{position:absolute;top:-10px;left:-2px;min-width:18px;height:18px;padding:0 4px;box-sizing:border-box;border:0;border-radius:9px;background:#e8a317;color:#fff;font:600 11px/18px system-ui,sans-serif;text-align:center;cursor:pointer;pointer-events:auto}
.pn-rect-sel .pn-badge{background:#d6453d}
.pn-side{flex:none;width:272px;display:flex;flex-direction:column;min-height:0;border-left:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-base)}
.pn-narrow .pn-side{width:auto;height:44%;border-left:0;border-top:1px solid var(--dsw-alias-border-l1)}
.pn-side-head{display:flex;align-items:center;gap:6px;padding:8px 10px;flex:none;flex-wrap:wrap}
.pn-side-title{font-weight:500;font-size:13px;margin-right:auto}
.pn-status{padding:0 10px 6px;flex:none}
.pn-status-ok{color:var(--dsw-alias-state-success-primary)}
.pn-status-error{color:var(--dsw-alias-state-error-primary)}
.pn-list{flex:1 1 auto;min-height:0;overflow:auto;padding:0 8px 8px;display:flex;flex-direction:column;gap:8px}
.pn-card{border:.5px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-md,12px);background:var(--dsw-alias-card-fill,var(--dsw-alias-bg-layer-1));padding:10px;display:flex;flex-direction:column;gap:6px}
.pn-card-sel{border-color:var(--dsw-alias-state-business-primary);box-shadow:inset 0 0 0 .5px var(--dsw-alias-state-business-primary)}
.pn-card-draft{border-color:#2f7de1}
.pn-card-head{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.pn-tag{padding:0 8px;border-radius:999px;background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary);font-size:11px;line-height:18px}
.pn-tag-done{color:var(--dsw-alias-state-success-primary)}
.pn-tag-sent{color:var(--dsw-alias-state-business-primary)}
.pn-spacer{margin-left:auto}
.pn-quote{margin:0;padding-left:8px;border-left:2px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-secondary);display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;line-clamp:3;overflow:hidden;overflow-wrap:anywhere;white-space:pre-line}
.pn-text{margin:0;white-space:pre-wrap;overflow-wrap:anywhere}
.pn-reply{margin:0;color:var(--dsw-alias-state-success-primary);overflow-wrap:anywhere}
.pn-thumb{display:block;max-width:100%;max-height:120px;border:1px solid var(--dsw-alias-border-l1);border-radius:4px;background:#fff;object-fit:contain;align-self:flex-start}
.pn-area{width:100%;box-sizing:border-box;min-height:64px;resize:vertical;padding:6px 8px;border:.5px solid var(--dsw-alias-border-l4);border-radius:var(--dsw-radius-sm,8px);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit}
.pn-area::placeholder,.pn-input::placeholder{color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary))}
.pn-area:focus{outline:none;border-color:var(--dsw-alias-state-business-primary)}
.pn-actions{display:flex;gap:6px;flex-wrap:wrap}
.pn-center{flex:1 1 auto;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:24px;text-align:center;overflow:auto}
.pn-input{width:100%;max-width:420px;box-sizing:border-box;height:32px;padding:0 10px;border:.5px solid var(--dsw-alias-border-l4);border-radius:var(--dsw-radius-md,12px);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit}
.pn-input:focus{outline:none;border-color:var(--dsw-alias-state-business-primary)}
.pn-files{width:100%;max-width:420px;display:flex;flex-direction:column;gap:2px;text-align:left}
.pn-link{display:block;width:100%;box-sizing:border-box;padding:5px 8px;border:0;border-radius:var(--dsw-radius-sm,8px);background:transparent;color:var(--dsw-alias-label-primary);font:inherit;text-align:left;cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pn-link:hover{background:var(--dsw-alias-interactive-bg-hover)}
.pn-error{color:var(--dsw-alias-state-error-primary);max-width:420px;overflow-wrap:anywhere}
.pn-open{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;padding:0;border:0;border-radius:var(--dsw-radius-sm,8px);background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;flex:none}
.pn-open:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
`;

    function PdfIcon() {
      return h(
        'svg',
        { viewBox: '0 0 16 16', width: 16, height: 16, fill: 'none', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, focusable: false },
        h('path', { d: 'M4 1.5h5l3.5 3.5v8.5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-11a1 1 0 0 1 1-1z' }),
        h('path', { d: 'M9 1.5V5h3.5' }),
        h('path', { d: 'M5.5 8.5h5M5.5 11h3' }),
      );
    }

    // -------------------------------------------------------------- page view
    function PageView({ pdf, pageNum, scale, baseSize, mode, notes, selectedId, draft, pending, onAddPending, pageEls, onMark, onSelect, tr }) {
      const markMode = mode === 'area';
      const textMode = mode === 'text';
      const [size, setSize] = useState(null);
      const [visible, setVisible] = useState(pageNum <= 2);
      const [drag, setDrag] = useState(null);
      const wrapRef = useRef(null);
      const canvasRef = useRef(null);
      const overlayRef = useRef(null);
      const textRef = useRef(null);
      const dims = size || baseSize;
      const width = dims.w * scale;
      const height = dims.h * scale;

      useEffect(() => {
        pageEls.current.set(pageNum, wrapRef.current);
        return () => pageEls.current.delete(pageNum);
      }, [pageNum, pageEls]);

      useEffect(() => {
        const el = wrapRef.current;
        if (!el || typeof IntersectionObserver === 'undefined') return undefined;
        const io = new IntersectionObserver(
          (entries) => {
            for (const entry of entries) setVisible(entry.isIntersecting);
          },
          { rootMargin: '1500px 0px' },
        );
        io.observe(el);
        return () => io.disconnect();
      }, []);

      useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return undefined;
        if (!visible) {
          canvas.width = 0;
          canvas.height = 0;
          return undefined;
        }
        let dead = false;
        let task = null;
        (async () => {
          try {
            const page = await pdf.getPage(pageNum);
            if (dead) return;
            const base = page.getViewport({ scale: 1 });
            setSize((prev) => (prev && prev.w === base.width && prev.h === base.height ? prev : { w: base.width, h: base.height }));
            const viewport = page.getViewport({ scale });
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            canvas.width = Math.max(1, Math.floor(viewport.width * dpr));
            canvas.height = Math.max(1, Math.floor(viewport.height * dpr));
            task = page.render({ canvasContext: canvas.getContext('2d'), viewport, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null });
            await task.promise;
          } catch (_) {
            /* cancelled or page failed: the page stays blank */
          }
        })();
        return () => {
          dead = true;
          if (task) {
            try {
              task.cancel();
            } catch (_) {
              /* ignore */
            }
          }
        };
      }, [pdf, pageNum, scale, visible]);

      // Selectable text: pdf.js lays transparent text over the canvas, only in text mode.
      useEffect(() => {
        const box = textRef.current;
        if (!box) return undefined;
        box.replaceChildren();
        if (!textMode || !visible) return undefined;
        let dead = false;
        let layer = null;
        (async () => {
          try {
            const lib = await loadPdfjs();
            const page = await pdf.getPage(pageNum);
            if (dead) return;
            const viewport = page.getViewport({ scale });
            layer = new lib.TextLayer({
              textContentSource: page.streamTextContent({ includeMarkedContent: true, disableNormalization: true }),
              container: box,
              viewport,
            });
            await layer.render();
            if (dead) return;
            const end = document.createElement('div');
            end.className = 'endOfContent';
            box.append(end);
          } catch (_) {
            /* cancelled, or the page has no text */
          }
        })();
        return () => {
          dead = true;
          if (layer) {
            try {
              layer.cancel();
            } catch (_) {
              /* already finished */
            }
          }
          box.replaceChildren();
        };
      }, [pdf, pageNum, scale, visible, textMode]);

      const point = (event) => {
        const r = overlayRef.current.getBoundingClientRect();
        return { x: clamp01((event.clientX - r.left) / r.width), y: clamp01((event.clientY - r.top) / r.height), r };
      };
      const onDown = (event) => {
        if (!markMode || event.button !== 0) return;
        const p = point(event);
        event.currentTarget.setPointerCapture(event.pointerId);
        setDrag({ x0: p.x, y0: p.y, x1: p.x, y1: p.y });
        event.preventDefault();
      };
      const onMove = (event) => {
        if (!drag) return;
        const p = point(event);
        setDrag({ x0: drag.x0, y0: drag.y0, x1: p.x, y1: p.y });
      };
      const onUp = (event) => {
        if (!drag) return;
        const p = point(event);
        const rect = normRect({ x0: drag.x0, y0: drag.y0, x1: p.x, y1: p.y });
        setDrag(null);
        if (rect.w * p.r.width >= 10 && rect.h * p.r.height >= 10) onMark(pageNum, rect);
      };

      const boxStyle = (rect) => ({ left: pct(rect.x), top: pct(rect.y), width: pct(rect.w), height: pct(rect.h) });
      const stop = (e) => e.stopPropagation();
      const marks = notes
        .filter((note) => note.rect)
        .map((note) => {
          const selected = note.id === selectedId;
          if (Array.isArray(note.rects) && note.rects.length > 0) {
            const first = note.rects[0];
            return h(
              React.Fragment,
              { key: note.id },
              note.rects.map((r, i) => h('div', { key: i, className: selected ? 'pn-hl pn-hl-sel' : 'pn-hl', style: boxStyle(r) })),
              h(
                'button',
                { type: 'button', className: 'pn-badge pn-badge-text' + (selected ? ' pn-badge-sel' : ''), style: { left: pct(first.x), top: pct(first.y) }, onClick: () => onSelect(note.id), onPointerDown: stop, onMouseDown: stop, title: '#' + note.id },
                '#' + note.id,
              ),
            );
          }
          return h(
            'div',
            { key: note.id, className: selected ? 'pn-rect pn-rect-sel' : 'pn-rect', style: boxStyle(note.rect) },
            h('button', { type: 'button', className: 'pn-badge', onClick: () => onSelect(note.id), onPointerDown: stop, onMouseDown: stop, title: '#' + note.id }, '#' + note.id),
          );
        });
      let draftMarks = null;
      if (draft && draft.rect) {
        draftMarks = Array.isArray(draft.rects) && draft.rects.length > 0
          ? draft.rects.map((r, i) => h('div', { key: 'd' + i, className: 'pn-hl pn-hl-draft', style: boxStyle(r) }))
          : h('div', { className: 'pn-rect pn-rect-draft', style: boxStyle(draft.rect) });
      }
      // A text selection waiting for "Add note": drawn from its page fractions, so it stays on the
      // same words after zooming re-renders the text layer and the browser's own selection is gone.
      const pendingMarks =
        pending && Array.isArray(pending.rects)
          ? pending.rects.map((r, i) => h('div', { key: 'p' + i, className: 'pn-hl pn-hl-draft pn-hl-pending', style: boxStyle(r) }))
          : null;
      // Its "Add note" pill sits under the end of the selection, in page fractions too.
      const pendingEnd = pending ? (Array.isArray(pending.rects) && pending.rects.length ? pending.rects[pending.rects.length - 1] : pending.rect) : null;
      const pendingPill = pendingEnd
        ? h(
            'div',
            {
              className: 'pn-pill',
              style: { left: 'max(110px, ' + pct(pendingEnd.x + pendingEnd.w) + ')', top: 'calc(' + pct(pendingEnd.y + pendingEnd.h) + ' + 4px)' },
              onMouseDown: (e) => e.preventDefault(),
              onPointerDown: (e) => e.stopPropagation(),
            },
            h('button', { type: 'button', className: 'pn-btn pn-btn-primary', onClick: onAddPending }, tr('select.add')),
          )
        : null;
      return h(
        'div',
        { ref: wrapRef, className: 'pn-page', style: { width, height, '--scale-factor': scale }, 'data-pdf-page': pageNum },
        h('canvas', { ref: canvasRef, className: 'pn-canvas' }),
        h('div', { ref: textRef, className: 'textLayer', style: textMode ? undefined : { display: 'none' } }),
        h(
          'div',
          {
            ref: overlayRef,
            className: markMode ? 'pn-overlay pn-overlay-mark' : 'pn-overlay pn-overlay-text',
            onPointerDown: onDown,
            onPointerMove: onMove,
            onPointerUp: onUp,
            onPointerCancel: () => setDrag(null),
          },
          marks,
          draftMarks,
          pendingMarks,
          drag ? h('div', { className: 'pn-rect pn-rect-draft', style: boxStyle(normRect(drag)) }) : null,
        ),
        pendingPill,
      );
    }

    // ------------------------------------------------------------- note cards
    function NoteCard({ note, selected, resolved, tr, onSelect, onChange, onDelete, onSend, onCodex, busy }) {
      const [editing, setEditing] = useState(false);
      const [value, setValue] = useState(note.text);
      const done = resolved !== undefined;
      return h(
        'div',
        { className: 'pn-card' + (selected ? ' pn-card-sel' : ''), 'data-pn-note': note.id, onClick: () => onSelect(note.id) },
        h(
          'div',
          { className: 'pn-card-head' },
          h('strong', null, '#' + note.id),
          h('span', { className: 'pn-tag' }, 'p.' + note.page),
          h('span', { className: 'pn-tag' }, note.kind === 'question' ? tr('note.question') : tr('note.memo')),
          done
            ? h('span', { className: 'pn-tag pn-tag-done' }, tr('note.resolved'))
            : note.status === 'sent'
              ? h('span', { className: 'pn-tag pn-tag-sent' }, tr('note.sent'))
              : null,
        ),
        note.quote ? h('blockquote', { className: 'pn-quote' }, note.quote) : null,
        editing
          ? h('textarea', { className: 'pn-area', value, autoFocus: true, onChange: (e) => setValue(e.target.value), onClick: (e) => e.stopPropagation() })
          : h('p', { className: 'pn-text' }, note.text || ' '),
        done && resolved.reply ? h('p', { className: 'pn-reply' }, tr('note.reply', { text: resolved.reply })) : null,
        h(
          'div',
          { className: 'pn-actions', onClick: (e) => e.stopPropagation() },
          editing
            ? [
                h('button', { key: 's', type: 'button', className: 'pn-btn pn-btn-primary', onClick: () => { onChange(note.id, { text: value.trim() }); setEditing(false); } }, tr('note.save')),
                h('button', { key: 'c', type: 'button', className: 'pn-btn', onClick: () => { setValue(note.text); setEditing(false); } }, tr('draft.cancel')),
              ]
            : [
                h('button', { key: 'e', type: 'button', className: 'pn-btn', onClick: () => { setValue(note.text); setEditing(true); } }, tr('note.edit')),
                note.status !== 'sent' ? h('button', { key: 'n', type: 'button', className: 'pn-btn', disabled: busy, onClick: () => onSend(note) }, tr('note.send')) : null,
                onCodex ? h('button', { key: 'x', type: 'button', className: 'pn-btn', disabled: busy, onClick: () => onCodex(note) }, tr('note.codex')) : null,
                h('button', { key: 'd', type: 'button', className: 'pn-btn pn-btn-danger pn-spacer', onClick: () => onDelete(note.id) }, tr('note.delete')),
              ],
        ),
      );
    }

    // ----------------------------------------------------------------- viewer
    function Viewer({ sessionId, path, useChat, tr, onClose, onFallback }) {
      const [load, setLoad] = useState({ phase: 'lib', message: '' });
      const [pdf, setPdf] = useState(null);
      const [numPages, setNumPages] = useState(0);
      const [baseSize, setBaseSize] = useState({ w: 612, h: 792 });
      const [zoom, setZoom] = useState(1);
      const [areaW, setAreaW] = useState(560);
      const [narrow, setNarrow] = useState(false);
      const [mode, setMode] = useState(() => {
        try {
          return window.localStorage.getItem(MODE_KEY) === 'text' ? 'text' : 'area';
        } catch (_) {
          return 'area';
        }
      });
      const [pick, setPick] = useState(null);
      const [notes, setNotes] = useState(() => loadNotes(sessionId, path));
      const [draft, setDraft] = useState(null);
      const [selectedId, setSelectedId] = useState(null);
      const [status, setStatus] = useState(null);
      const [busy, setBusy] = useState(false);
      const [curPage, setCurPage] = useState(1);
      const rootRef = useRef(null);
      const scrollRef = useRef(null);
      const pageEls = useRef(new Map());
      const textCache = useRef(new Map());
      const draftSeq = useRef(0);
      const resolved = useChat(selectResolved);
      // rev counts reloads: 0 is the first load, later values reload in place when the file changes.
      const [rev, setRev] = useState(0);
      const docRef = useRef(null);

      useEffect(() => {
        return () => {
          if (docRef.current) docRef.current.destroy().catch(() => {});
          docRef.current = null;
        };
      }, []);

      // Follow the file on the Host: any change reloads the PDF in place.
      useEffect(() => {
        const remote = getRemote();
        if (!remote || typeof remote.$stream !== 'function') return undefined;
        let disposed = false;
        let timer = null;
        let stream = null;
        const bump = () => {
          window.clearTimeout(timer);
          timer = window.setTimeout(() => {
            if (!disposed) setRev((value) => value + 1);
          }, 400);
        };
        try {
          stream = remote.$stream({
            name: 'pdf-notes ' + path,
            open: (lifetime) => remote.workspaceFiles.changes(sessionId, path, lifetime),
            ended: () => new Error('pdf-notes watch ended: ' + path),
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
                // A reconnect may have missed changes: reload once to catch up.
                if (readyOnce) bump();
                readyOnce = true;
              } else if (frame.kind === 'change' && frame.change && !frame.change.absent) {
                bump();
              }
            }
          } catch (_) {
            /* watching stopped; the Reload button still works */
          }
        })();
        return () => {
          disposed = true;
          window.clearTimeout(timer);
          try {
            const closing = stream.dispose();
            if (closing && closing.catch) closing.catch(() => {});
          } catch (_) {
            /* already closed */
          }
        };
      }, [sessionId, path]);

      useEffect(() => {
        let dead = false;
        let doc = null;
        const abort = new AbortController();
        const silent = rev > 0 && docRef.current !== null;
        const fail = (message) => {
          if (dead) return;
          if (silent) setStatus({ kind: 'error', text: message });
          else setLoad({ phase: 'error', message });
        };
        (async () => {
          let lib;
          try {
            if (!silent) setLoad({ phase: 'lib', message: '' });
            lib = await loadPdfjs();
          } catch (_) {
            fail(tr('error.lib'));
            return;
          }
          if (dead) return;
          let bytes;
          try {
            if (!silent) setLoad({ phase: 'read', message: '' });
            bytes = await readFile(sessionId, path, abort.signal);
          } catch (error) {
            fail(tr('error.read', { message: errText(error) }));
            return;
          }
          if (dead) return;
          try {
            if (!silent) setLoad({ phase: 'parse', message: '' });
            doc = await lib.getDocument({
              data: bytes,
              cMapUrl: PDFJS_BASE + 'cmaps/',
              cMapPacked: true,
              standardFontDataUrl: PDFJS_BASE + 'standard_fonts/',
            }).promise;
            if (dead) {
              doc.destroy();
              doc = null;
              return;
            }
            const first = await doc.getPage(1);
            if (dead) return;
            const viewport = first.getViewport({ scale: 1 });
            const previous = docRef.current;
            docRef.current = doc;
            const adopted = doc;
            doc = null;
            textCache.current = new Map();
            setBaseSize({ w: viewport.width, h: viewport.height });
            setNumPages(adopted.numPages);
            setPdf(adopted);
            setLoad({ phase: 'ready', message: '' });
            if (silent) setStatus({ kind: 'ok', text: tr('status.reloaded') });
            if (previous) window.setTimeout(() => previous.destroy().catch(() => {}), 2000);
          } catch (error) {
            fail(tr('error.parse', { message: errText(error) }));
          }
        })();
        return () => {
          dead = true;
          abort.abort();
          if (doc) doc.destroy().catch(() => {});
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [sessionId, path, rev]);

      useEffect(() => {
        saveNotes(sessionId, path, notes);
      }, [sessionId, path, notes]);

      useLayoutEffect(() => {
        const root = rootRef.current;
        const area = scrollRef.current;
        if (!root || typeof ResizeObserver === 'undefined') return undefined;
        const ro = new ResizeObserver(() => {
          setNarrow(root.clientWidth < 600);
          if (area) setAreaW(area.clientWidth);
        });
        ro.observe(root);
        if (area) ro.observe(area);
        return () => ro.disconnect();
      }, [load.phase]);

      const scale = Math.max(0.2, ((areaW - 28) / baseSize.w) * zoom);

      const onScroll = useCallback(() => {
        const area = scrollRef.current;
        if (!area) return;
        const top = area.getBoundingClientRect().top + 40;
        for (let n = 1; n <= numPages; n++) {
          const el = pageEls.current.get(n);
          if (el && el.getBoundingClientRect().bottom > top) {
            setCurPage(n);
            return;
          }
        }
      }, [numPages]);

      // -------- text and images of a marked area
      const pageBoxes = useCallback(
        async (pageNum) => {
          if (!pdf) return null;
          if (textCache.current.has(pageNum)) return textCache.current.get(pageNum);
          const page = await pdf.getPage(pageNum);
          const viewport = page.getViewport({ scale: 1 });
          const content = await page.getTextContent();
          const value = { boxes: boxesFrom(content, viewport), w: viewport.width, h: viewport.height };
          textCache.current.set(pageNum, value);
          return value;
        },
        [pdf],
      );

      const renderRegion = useCallback(
        async (pageNum, rect, overview) => {
          if (!pdf) return null;
          const page = await pdf.getPage(pageNum);
          const base = page.getViewport({ scale: 1 });
          const want = overview ? 1000 / base.width : Math.min(4, Math.max(1.5, 900 / Math.max(1, rect.w * base.width)));
          let s = want;
          while (base.width * s * base.height * s > 20e6 && s > 0.5) s *= 0.8;
          const viewport = page.getViewport({ scale: s });
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.floor(viewport.width));
          canvas.height = Math.max(1, Math.floor(viewport.height));
          const c2 = canvas.getContext('2d');
          c2.fillStyle = '#fff';
          c2.fillRect(0, 0, canvas.width, canvas.height);
          await page.render({ canvasContext: c2, viewport }).promise;
          const out = document.createElement('canvas');
          if (overview) {
            c2.strokeStyle = '#d6453d';
            c2.lineWidth = Math.max(3, canvas.width / 250);
            c2.strokeRect(rect.x * canvas.width, rect.y * canvas.height, rect.w * canvas.width, rect.h * canvas.height);
            out.width = canvas.width;
            out.height = canvas.height;
            out.getContext('2d').drawImage(canvas, 0, 0);
          } else {
            const sx = rect.x * canvas.width;
            const sy = rect.y * canvas.height;
            const sw = Math.max(1, rect.w * canvas.width);
            const sh = Math.max(1, rect.h * canvas.height);
            const k = Math.min(1, 1100 / Math.max(sw, sh));
            out.width = Math.max(1, Math.round(sw * k));
            out.height = Math.max(1, Math.round(sh * k));
            const o2 = out.getContext('2d');
            o2.fillStyle = '#fff';
            o2.fillRect(0, 0, out.width, out.height);
            o2.drawImage(canvas, sx, sy, sw, sh, 0, 0, out.width, out.height);
          }
          return out.toDataURL('image/jpeg', overview ? 0.8 : 0.88);
        },
        [pdf],
      );

      const onMark = useCallback(
        (pageNum, rect) => {
          const seq = ++draftSeq.current;
          setDraft({ page: pageNum, rect, quote: '', thumb: null, text: '', ready: false });
          setSelectedId(null);
          (async () => {
            let quote = '';
            let thumb = null;
            try {
              const info = await pageBoxes(pageNum);
              if (info) quote = quoteFor(info.boxes, info.w, info.h, rect);
            } catch (_) {
              quote = '';
            }
            try {
              thumb = await renderRegion(pageNum, rect, false);
            } catch (_) {
              thumb = null;
            }
            if (seq === draftSeq.current) setDraft((d) => (d ? { ...d, quote, thumb, ready: true } : d));
          })();
        },
        [pageBoxes, renderRegion],
      );

      const startPageNote = () => {
        draftSeq.current += 1;
        setDraft({ page: curPage, rect: null, quote: '', thumb: null, text: '', ready: true });
        setSelectedId(null);
      };

      useEffect(() => {
        const panel = 'pdf';
        const publish = entry => {
          const api = window.__dshPanelContext;
          if (api) return api.publish(sessionId, panel, entry);
          const queue = window.__dshPanelContextQueue ||= new Map();
          queue.set(sessionId + '\n' + panel, [sessionId, panel, entry]);
        };
        const item = draft?.rect ? draft : pick;
        if (!item) return void publish(null);
        const context = JSON.stringify({type:'pdf_selection',file:path,page:item.page,rect:item.rect,text:item.quote?.slice(0,8000)});
        const thumb = item.thumb?.match(/^data:(image\/(?:png|jpeg));base64,(.+)$/);
        const images = thumb ? [{mediaType:thumb[1],data:thumb[2],name:'selection.'+thumb[1].split('/')[1]}] : [];
        publish({title:'PDF',chip:'p.'+item.page+' '+(item.quote?.slice(0,32) || 'Selected area'),sig:context,context,images});
      }, [sessionId, path, pick, draft?.rect, draft?.quote, draft?.thumb]);
      useEffect(() => () => {
        const api = window.__dshPanelContext;
        if (api) api.publish(sessionId, 'pdf', null);
      }, [sessionId, path]);

      // -------- text selection (text mode)
      useEffect(() => {
        try {
          window.localStorage.setItem(MODE_KEY, mode);
        } catch (_) {
          /* storage unavailable */
        }
        setPick(null);
      }, [mode]);

      const readSelection = useCallback(() => {
        const area = scrollRef.current;
        const found = area ? selectionOnPage(area) : null;
        if (!found) {
          setPick(null);
          return;
        }
        const ar = area.getBoundingClientRect();
        setPick({
          page: found.page,
          rect: found.rect,
          rects: found.rects,
          quote: found.quote,
          left: Math.max(110, found.endRight - ar.left + area.scrollLeft),
          top: found.endBottom - ar.top + area.scrollTop + 4,
        });
      }, []);

      useEffect(() => {
        const area = scrollRef.current;
        if (!area || mode !== 'text') return undefined;
        const later = () => window.setTimeout(readSelection, 0);
        const onDown = (event) => {
          const layer = event.target && event.target.closest ? event.target.closest('.textLayer') : null;
          if (layer) layer.classList.add('selecting');
        };
        const onUp = event => {
          if (!area.contains(event.target)) return;
          area.querySelectorAll('.textLayer.selecting').forEach((el) => el.classList.remove('selecting'));
          later();
        };
        const onChange = () => {
          const sel = window.getSelection();
          if (area.contains(document.activeElement) && (!sel || sel.isCollapsed)) setPick(null);
        };
        area.addEventListener('pointerdown', onDown);
        window.addEventListener('pointerup', onUp);
        area.addEventListener('keyup', later);
        document.addEventListener('selectionchange', onChange);
        return () => {
          area.removeEventListener('pointerdown', onDown);
          window.removeEventListener('pointerup', onUp);
          area.removeEventListener('keyup', later);
          document.removeEventListener('selectionchange', onChange);
        };
      }, [mode, readSelection, load.phase]);

      const addFromPick = () => {
        if (!pick) return;
        const chosen = pick;
        setPick(null);
        const sel = window.getSelection();
        if (sel) sel.removeAllRanges();
        const seq = ++draftSeq.current;
        setDraft({ page: chosen.page, rect: chosen.rect, rects: chosen.rects, quote: chosen.quote, thumb: null, text: '', ready: false });
        setSelectedId(null);
        (async () => {
          let thumb = null;
          try {
            thumb = await renderRegion(chosen.page, chosen.rect, false);
          } catch (_) {
            thumb = null;
          }
          if (seq === draftSeq.current) setDraft((d) => (d ? { ...d, thumb, ready: true } : d));
        })();
      };

      // -------- notes
      const nextId = () => notes.reduce((max, n) => Math.max(max, n.id), 0) + 1;
      const addNote = (fields) => {
        const note = { id: nextId(), page: fields.page, rect: fields.rect, quote: fields.quote, text: fields.text, kind: fields.kind, status: fields.status, created: Date.now() };
        if (Array.isArray(fields.rects) && fields.rects.length > 0) note.rects = fields.rects;
        setNotes((list) => [...list, note]);
        return note;
      };
      const changeNote = (id, patch) => setNotes((list) => list.map((n) => (n.id === id ? { ...n, ...patch } : n)));
      const deleteNote = (id) => {
        setNotes((list) => list.filter((n) => n.id !== id));
        setSelectedId((cur) => (cur === id ? null : cur));
      };
      const selectNote = useCallback(
        (id) => {
          setSelectedId(id);
          const note = notes.find((n) => n.id === id);
          const area = scrollRef.current;
          const el = note ? pageEls.current.get(note.page) : null;
          if (area && el) {
            const ar = area.getBoundingClientRect();
            const er = el.getBoundingClientRect();
            const offset = note.rect ? note.rect.y * er.height : 0;
            area.scrollTo({ top: area.scrollTop + (er.top - ar.top) + offset - 80, behavior: 'smooth' });
          }
          const card = rootRef.current && rootRef.current.querySelector('[data-pn-note="' + id + '"]');
          if (card && card.scrollIntoView) card.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        },
        [notes],
      );

      // -------- talking to the agent
      const slim = (n) => ({ id: n.id, page: n.page, kind: n.kind, status: n.status, quote: n.quote, text: n.text, rect: n.rect });
      const sync = async (list) => {
        const remote = getRemote();
        if (!remote || !remote.commands) throw new Error(tr('status.unavailable'));
        const line = '/pdf-sync ' + encodeURIComponent(JSON.stringify({ file: path, notes: list.map(slim) }));
        const result = await remote.commands.execute(sessionId, line, []);
        if (!result.ok) throw new Error(errText(result.error));
        if (result.value === undefined) throw new Error('unknown command /pdf-sync');
        if (result.value.result && result.value.result.kind === 'error') throw new Error(result.value.result.text);
      };
      const prompt = async (parts) => {
        const remote = getRemote();
        if (!remote || !remote.session) throw new Error(tr('status.unavailable'));
        const result = await remote.session.prompt({
          requestId: (window.crypto && window.crypto.randomUUID ? window.crypto.randomUUID() : String(Date.now()) + Math.random()),
          sessionId,
          mode: 'queue',
          content: parts,
          clientTimeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        });
        if (!result.ok) throw new Error(errText(result.error));
      };
      const imagePart = (dataUrl, name) => ({ type: 'image', mediaType: 'image/jpeg', data: dataUrl.slice(dataUrl.indexOf(',') + 1), name });
      const regionLine = (rect) => (rect ? `region (from the page's top-left): x ${pct(rect.x)}, y ${pct(rect.y)}, width ${pct(rect.w)}, height ${pct(rect.h)}` : 'no marked region (page-level note)');
      const cut = (text) => (text.length > 600 ? text.slice(0, 600) + '…' : text);

      const run = async (task, okMessage) => {
        setBusy(true);
        setStatus(null);
        try {
          await task();
          setStatus({ kind: 'ok', text: okMessage });
        } catch (error) {
          setStatus({ kind: 'error', text: tr('status.failed', { message: errText(error) }) });
        } finally {
          setBusy(false);
        }
      };

      const askAbout = async (note) => {
        const parts = [];
        let text =
          `[PDF question] File: ${path} — page ${note.page}, note #${note.id}.\n` +
          (note.quote ? `${note.rects ? 'Selected text (exact)' : 'Marked text'}:\n"${cut(note.quote)}"\n` : note.rect ? 'No text was found in the marked area (probably a figure): see the image.\n' : '') +
          `${regionLine(note.rect)}\n` +
          `Question: ${note.text}`;
        if (note.rect) {
          try {
            const crop = await renderRegion(note.page, note.rect, false);
            const page = await renderRegion(note.page, note.rect, true);
            if (crop) parts.push(imagePart(crop, `p${note.page}-note${note.id}-area.jpg`));
            if (page) parts.push(imagePart(page, `p${note.page}-note${note.id}-page.jpg`));
            if (parts.length) text += '\nImages: first the marked area, then the whole page with the area outlined in red.';
          } catch (_) {
            /* send without images */
          }
        }
        try {
          await sync(notes.some((n) => n.id === note.id) ? notes : [...notes, note]);
        } catch (_) {
          /* the prompt carries everything it needs */
        }
        await prompt([{ type: 'text', text }, ...parts]);
      };

      const sendOne = (note) =>
        run(async () => {
          if (note.kind === 'question') await askAbout(note);
          else await sendMemos([note]);
          changeNote(note.id, { status: 'sent' });
        }, tr('status.sent'));

      // Hand one note to the Codex panel's composer (when the Codex session plugin is installed); the user sends it there.
      const codexApi = typeof window !== 'undefined' && window.__dshCodexSession && typeof window.__dshCodexSession.insert === 'function' ? window.__dshCodexSession : null;
      const toCodex = async (note) => {
        if (!codexApi) return;
        const lines = [`PDF ${path} — page ${note.page}, note #${note.id} (${regionLine(note.rect)})`];
        if (note.quote) lines.push(`${note.rects ? 'Selected text (exact)' : 'Marked text'}:`, '"' + cut(note.quote) + '"');
        lines.push(`${note.kind === 'question' ? 'Question' : 'Memo'}: ${note.text}`);
        const images = [];
        if (note.rect) {
          try {
            const crop = await renderRegion(note.page, note.rect, false);
            if (crop) images.push(crop);
          } catch (_) {
            /* text only */
          }
        }
        codexApi.insert(sessionId, { text: lines.join('\n'), images });
      };

      async function sendMemos(list) {
        const parts = [];
        const lines = [`[PDF memos] File: ${path}. Please apply these memos (answer in chat when a memo is a question). The same notes are available through pdf_notes_get; call pdf_note_resolve with the ids once handled.`, ''];
        let images = 0;
        for (const note of list) {
          lines.push(`#${note.id} — page ${note.page} — ${regionLine(note.rect)}`);
          if (note.quote) lines.push(`${note.rects ? 'Selected text (exact)' : 'Marked text'}: "${cut(note.quote)}"`);
          lines.push(`Memo: ${note.text}`);
          if (note.rect && images < MAX_IMAGES) {
            try {
              const crop = await renderRegion(note.page, note.rect, false);
              if (crop) {
                parts.push(imagePart(crop, `p${note.page}-note${note.id}-area.jpg`));
                lines.push(`(image ${images + 1}: the marked area of #${note.id})`);
                images += 1;
              }
            } catch (_) {
              /* text only */
            }
          }
          lines.push('');
        }
        try {
          await sync(notes);
        } catch (_) {
          /* the prompt carries everything it needs */
        }
        await prompt([{ type: 'text', text: lines.join('\n').trim() }, ...parts]);
      }

      const pendingMemos = notes.filter((n) => n.kind === 'memo' && n.status !== 'sent' && n.text.trim());
      const sendAllMemos = () =>
        run(async () => {
          await sendMemos(pendingMemos);
          const ids = new Set(pendingMemos.map((n) => n.id));
          setNotes((list) => list.map((n) => (ids.has(n.id) ? { ...n, status: 'sent' } : n)));
        }, tr('status.sentMemos', { n: pendingMemos.length }));
      const shareNotes = () => run(() => sync(notes), tr('status.shared', { n: notes.length }));

      // -------- draft actions
      const draftText = draft ? draft.text.trim() : '';
      const saveDraft = () => {
        if (!draft || !draftText) return;
        const note = addNote({ page: draft.page, rect: draft.rect, rects: draft.rects, quote: draft.quote, text: draftText, kind: 'memo', status: 'draft' });
        setDraft(null);
        setSelectedId(note.id);
      };
      const askDraft = () => {
        if (!draft || !draftText) return;
        const note = addNote({ page: draft.page, rect: draft.rect, rects: draft.rects, quote: draft.quote, text: draftText, kind: 'question', status: 'sent' });
        setDraft(null);
        setSelectedId(note.id);
        run(() => askAbout(note), tr('status.sent'));
      };

      useEffect(() => {
        if (!draft) return undefined;
        const onKey = (event) => {
          if (event.key === 'Escape') setDraft(null);
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
      }, [draft]);

      const sortedNotes = useMemo(
        () => [...notes].sort((a, b) => a.page - b.page || (a.rect ? a.rect.y : 0) - (b.rect ? b.rect.y : 0) || a.id - b.id),
        [notes],
      );
      const notesByPage = useMemo(() => {
        const map = new Map();
        for (const note of notes) {
          if (!map.has(note.page)) map.set(note.page, []);
          map.get(note.page).push(note);
        }
        return map;
      }, [notes]);

      // -------- render
      const name = path.split(/[\\/]/).pop();
      const ready = load.phase === 'ready';
      const loadingText = load.phase === 'lib' ? tr('loading.lib') : load.phase === 'read' ? tr('loading.read') : tr('loading.parse');

      const pages = [];
      if (ready) {
        for (let n = 1; n <= numPages; n++) {
          pages.push(
            h(PageView, {
              key: n,
              pdf,
              pageNum: n,
              scale,
              baseSize,
              mode,
              notes: notesByPage.get(n) || [],
              selectedId,
              draft: draft && draft.page === n ? draft : null,
              pending: pick && mode === 'text' && pick.page === n ? pick : null,
              onAddPending: addFromPick,
              pageEls,
              onMark,
              onSelect: selectNote,
              tr,
            }),
          );
        }
      }

      return h(
        'div',
        { ref: rootRef, className: 'pn-root' + (narrow ? ' pn-narrow' : ''), 'data-pdf-notes': '' },
        h('style', null, CSS_TEXT),
        h(
          'div',
          { className: 'pn-bar' },
          onClose ? h('button', { type: 'button', className: 'pn-btn', onClick: onClose }, tr('toolbar.change')) : null,
          h('span', { className: 'pn-file', title: path }, name),
          ready ? h('span', { className: 'pn-muted' }, tr('toolbar.page', { n: curPage, total: numPages })) : null,
          h('span', { className: 'pn-sep' }),
          h('button', { type: 'button', className: 'pn-btn pn-btn-icon', title: tr('toolbar.zoomOut'), 'aria-label': tr('toolbar.zoomOut'), disabled: !ready, onClick: () => setZoom((z) => Math.max(0.4, +(z - 0.2).toFixed(2))) }, '−'),
          h('button', { type: 'button', className: 'pn-btn', title: tr('toolbar.fit'), disabled: !ready, onClick: () => setZoom(1) }, Math.round(zoom * 100) + '%'),
          h('button', { type: 'button', className: 'pn-btn pn-btn-icon', title: tr('toolbar.zoomIn'), 'aria-label': tr('toolbar.zoomIn'), disabled: !ready, onClick: () => setZoom((z) => Math.min(3, +(z + 0.2).toFixed(2))) }, '+'),
          h(
            'span',
            { className: 'pn-seg', role: 'group' },
            h('button', { type: 'button', className: 'pn-btn' + (mode === 'area' ? ' pn-btn-on' : ''), title: tr('toolbar.markHint'), 'aria-pressed': mode === 'area', disabled: !ready, onClick: () => setMode('area') }, tr('toolbar.mark')),
            h('button', { type: 'button', className: 'pn-btn' + (mode === 'text' ? ' pn-btn-on' : ''), title: tr('toolbar.textHint'), 'aria-pressed': mode === 'text', disabled: !ready, onClick: () => setMode('text') }, tr('toolbar.text')),
          ),
          h('button', { type: 'button', className: 'pn-btn', onClick: () => setRev((value) => value + 1) }, tr('toolbar.reload')),
          onFallback ? h('button', { type: 'button', className: 'pn-btn', onClick: onFallback }, tr('toolbar.default')) : null,
        ),
        h(
          'div',
          { className: 'pn-body' },
          ready
            ? h(
                'div',
                { ref: scrollRef, className: 'pn-pages', onScroll },
                pages,
              )
            : h(
                'div',
                { className: 'pn-center' },
                load.phase === 'error'
                  ? [
                      h('div', { key: 'message', className: 'pn-error' }, load.message),
                      onFallback ? h('button', { key: 'fallback', type: 'button', className: 'pn-btn', onClick: onFallback }, tr('toolbar.default')) : null,
                    ]
                  : h('div', { className: 'pn-muted', role: 'status' }, loadingText),
              ),
          h(
            'div',
            { className: 'pn-side' },
            h(
              'div',
              { className: 'pn-side-head' },
              h('span', { className: 'pn-side-title' }, tr('notes.title') + ' ' + notes.length),
              h('button', { type: 'button', className: 'pn-btn', disabled: !ready || !!draft, onClick: startPageNote }, tr('notes.pageNote')),
              h('button', { type: 'button', className: 'pn-btn', disabled: busy || notes.length === 0, onClick: shareNotes }, tr('send.share')),
              h('button', { type: 'button', className: 'pn-btn pn-btn-primary', disabled: busy || pendingMemos.length === 0, onClick: sendAllMemos }, tr('send.memos', { n: pendingMemos.length })),
            ),
            status ? h('div', { className: 'pn-status pn-status-' + status.kind, role: 'status' }, status.text) : null,
            h(
              'div',
              { className: 'pn-list' },
              draft
                ? h(
                    'div',
                    { className: 'pn-card pn-card-draft' },
                    h('div', { className: 'pn-card-head' }, h('strong', null, draft.rects ? tr('draft.text', { n: draft.page }) : draft.rect ? tr('draft.region', { n: draft.page }) : tr('draft.page', { n: draft.page }))),
                    draft.thumb ? h('img', { className: 'pn-thumb', src: draft.thumb, alt: '' }) : null,
                    draft.quote ? h('blockquote', { className: 'pn-quote' }, draft.quote) : draft.rect && draft.ready ? h('span', { className: 'pn-muted' }, tr('draft.noText')) : null,
                    h('textarea', {
                      className: 'pn-area',
                      autoFocus: true,
                      value: draft.text,
                      placeholder: tr('draft.placeholder'),
                      onChange: (e) => setDraft((d) => ({ ...d, text: e.target.value })),
                      onKeyDown: (e) => {
                        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                          e.preventDefault();
                          askDraft();
                        }
                      },
                    }),
                    h(
                      'div',
                      { className: 'pn-actions' },
                      h('button', { type: 'button', className: 'pn-btn', disabled: !draftText, onClick: saveDraft }, tr('draft.save')),
                      h('button', { type: 'button', className: 'pn-btn pn-btn-primary', disabled: !draftText || busy, onClick: askDraft }, tr('draft.ask')),
                      h('button', { type: 'button', className: 'pn-btn pn-spacer', onClick: () => setDraft(null) }, tr('draft.cancel')),
                    ),
                  )
                : null,
              sortedNotes.length === 0 && !draft ? h('div', { className: 'pn-muted' }, tr('notes.empty')) : null,
              sortedNotes.map((note) =>
                h(NoteCard, {
                  key: note.id,
                  note,
                  selected: note.id === selectedId,
                  resolved: resolved.get(path + '#' + note.id),
                  tr,
                  onSelect: selectNote,
                  onChange: changeNote,
                  onDelete: deleteNote,
                  onSend: sendOne,
                  onCodex: codexApi ? toCodex : undefined,
                  busy,
                }),
              ),
            ),
          ),
        ),
      );
    }

    // ------------------------------------------------------------ file picker
    function Picker({ sessionId, tr, tab }) {
      const [value, setValue] = useState('');
      const [list, setList] = useState({ loading: true, files: [] });
      useEffect(() => {
        let dead = false;
        const abort = new AbortController();
        (async () => {
          try {
            const remote = getRemote();
            const result = await remote.workspaceFiles.search(
              sessionId,
              { query: '.pdf', excludedPaths: [], includeHidden: false, respectGitignore: true },
              abort.signal,
            );
            const files = result.ok ? result.value.matches.filter((m) => m.type === 'file' && /\.pdf$/i.test(m.path)).map((m) => m.path).slice(0, 40) : [];
            if (!dead) setList({ loading: false, files });
          } catch (_) {
            if (!dead) setList({ loading: false, files: [] });
          }
        })();
        return () => {
          dead = true;
          abort.abort();
        };
      }, [sessionId]);
      const open = (path) => {
        const clean = path.trim();
        if (clean) openFile(sessionId, clean, tab);
      };
      return h(
        'div',
        { className: 'pn-root', 'data-pdf-notes': '' },
        h('style', null, CSS_TEXT),
        h(
          'div',
          { className: 'pn-center' },
          h('strong', { style: { fontSize: 14 } }, tr('empty.title')),
          h('div', { className: 'pn-muted' }, tr('empty.hint')),
          h(
            'form',
            { style: { display: 'flex', gap: 6, width: '100%', maxWidth: 420 }, onSubmit: (e) => { e.preventDefault(); open(value); } },
            h('input', { className: 'pn-input', value, placeholder: tr('path.placeholder'), 'aria-label': tr('path.placeholder'), onChange: (e) => setValue(e.target.value) }),
            h('button', { type: 'submit', className: 'pn-btn pn-btn-primary', disabled: !value.trim() }, tr('path.open')),
          ),
          h('div', { className: 'pn-muted', style: { marginTop: 8 } }, list.loading ? tr('list.loading') : list.files.length ? tr('list.title') : tr('list.none')),
          h(
            'div',
            { className: 'pn-files' },
            list.files.map((file) => h('button', { key: file, type: 'button', className: 'pn-link', title: file, onClick: () => open(file) }, file)),
          ),
        ),
      );
    }

    function PdfTab({ sessionId, t, useTabInfo }) {
      const tr = pickT(t);
      const info = typeof useTabInfo === 'function' ? useTabInfo() : null;
      return h(Picker, { sessionId, tr, tab: info ? info.tab : null });
    }

    /** A PDF opened as a resource: from a chat link, the file tree, a deliverable card, or pdf_open. */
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
      if (!parsed) {
        return h('div', { className: 'pn-root' }, h('style', null, CSS_TEXT), h('div', { className: 'pn-center pn-error' }, tr('error.read', { message: String(address || '?') })));
      }
      return h(Viewer, { key: readSession + '|' + filePath, sessionId: readSession, path: filePath, useChat, tr, onFallback });
    }

    // ------------------------------------------------- session header button
    function OpenButton({ sessionId, useChat, t }) {
      const tr = pickT(t);
      const latest = useChat(selectLatestOpen);
      const seen = useRef(latest);
      const open = useCallback(() => {
        const sidebar = appCtx && appCtx.get('sidebarRight');
        if (sidebar) sidebar.openTab(TAB_KIND);
      }, []);
      useEffect(() => {
        if (latest && latest !== seen.current) {
          const path = latest.slice(latest.indexOf('|') + 1);
          if (path) openFile(sessionId, path, null);
        }
        seen.current = latest;
      }, [latest, sessionId, open]);
      return h(
        React.Fragment,
        null,
        h('style', null, CSS_TEXT),
        h('button', { type: 'button', className: 'pn-open', title: tr('button.label'), 'aria-label': tr('button.label'), onClick: open }, h(PdfIcon)),
      );
    }

    return {
      inject: ['slots', 'locale', 'sidebarRight', 'sidebarRightTabs', 'remote', 'remote.workspaceFiles', 'remote.commands', 'remote.session'],
      apply(ctx) {
        appCtx = ctx;
        ctx.effect(() => () => {
          appCtx = null;
        }, 'pdf-notes: app handle');
        ctx.effect(() => {
          const disposers = Object.entries(DICTS).map(([id, dict]) => ctx.locale.register(NS, id, dict));
          return () => disposers.forEach((dispose) => dispose());
        }, 'pdf-notes: dictionaries');
        boundT = ctx.locale.bind(NS);
        ctx.effect(
          () =>
            ctx.sidebarRightTabs.register({
              id: TAB_ID,
              kind: TAB_KIND,
              title: () => boundT('tab.title'),
              keepMounted: true,
            }),
          'pdf-notes: tab type',
        );
        ctx.slots.inject('sidebar.right.pane.tab', () =>
          ctx.slots.register({ name: 'sidebar.right.pane.tab', key: TAB_ID, locale: NS }, PdfTab),
        );
        ctx.effect(
          () =>
            ctx.sidebarRightTabs.register({
              id: FILE_ID,
              kind: FILE_KIND,
              patterns: ['*.pdf'],
              priority: 'extension',
              canOpen: (address) => parseFileAddress(address) !== undefined,
              title: (address) => baseName(address),
              keepMounted: true,
            }),
          'pdf-notes: pdf file type',
        );
        ctx.slots.inject('sidebar.right.pane.tab', () =>
          ctx.slots.register({ name: 'sidebar.right.pane.tab', key: FILE_ID, locale: NS }, FileTab),
        );
        ctx.slots.inject('conversation.session.header.utilities', () =>
          ctx.slots.register({ name: 'conversation.session.header.utilities', id: 'pdf-notes', order: 2, locale: NS }, OpenButton),
        );
      },
    };
  },
});
