// End-to-end check of the Document tab in headless Edge: the real client.js, the real Host routes (RPC and the
// sandboxed frame) and the real tools run here; the DSH services are stand-ins. Mouse input goes through CDP
// so selection, pick and area work as with a user.
// Run: node test/e2e.harness.mjs [output-dir]     Needs Microsoft Edge and internet access (React from unpkg).
import http from 'node:http';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync, copyFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { createFrameHandler, createRpcHandler, createService, createState, registerTools } from '../index.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = process.argv[2] || path.join(os.tmpdir(), 'html-doc-e2e');
mkdirSync(OUT, { recursive: true });
const EDGE = ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].find((p) => existsSync(p));
if (!EDGE) {
  console.error('Microsoft Edge was not found.');
  process.exit(2);
}

// ---- a workspace with one Markdown and one HTML document ----
const WS = mkdtempSync(path.join(os.tmpdir(), 'html-doc-ws-'));
mkdirSync(path.join(WS, 'docs', 'img'), { recursive: true });
const MD = [
  '# 설치 안내',
  '',
  '이 문서는 **DSH 플러그인**을 설치하는 방법을 설명합니다. 처음 쓰는 분은 아래 순서대로 진행하세요.',
  '',
  '## 준비',
  '',
  '- Windows 데스크톱',
  '- 인터넷 연결',
  '',
  '## 설치 순서',
  '',
  '1. 저장소를 받습니다.',
  '2. 의존 패키지를 설치합니다.',
  '3. Plugins 화면에서 폴더를 등록합니다.',
  '',
  ...Array.from({ length: 30 }, (_, i) => `긴 본문 문단 ${i + 1}: 스크롤 위치가 다시 불러온 뒤에도 유지되는지 확인하기 위한 문장입니다.`.concat('\n')),
  '## 마무리',
  '',
  '설치가 끝나면 페이지를 새로고침합니다.',
  '',
].join('\n');
writeFileSync(path.join(WS, 'docs', 'guide.md'), MD);
const HTML = `<!doctype html>
<html><head><meta charset="utf-8"><title>Report</title><link rel="stylesheet" href="style.css">
<script>window.__ran = true;</script></head>
<body>
<h1 id="title">분기 보고서</h1>
<p class="lead">매출은 <b>1,200</b>으로 목표 1,000을 넘었습니다.</p>
<h2>세부 내역</h2>
<table><tr><th>항목</th><th>값</th></tr><tr><td>매출</td><td>1,200</td></tr><tr><td>비용</td><td>800</td></tr></table>
<p><img src="img/chart.svg" alt="chart" width="120" height="60" onerror="window.__ran=1"></p>
<p><a href="guide.md">설치 안내 보기</a> · <a href="https://example.com/">외부 링크</a></p>
</body></html>`;
writeFileSync(path.join(WS, 'docs', 'report.html'), HTML);
writeFileSync(path.join(WS, 'docs', 'style.css'), 'h1{color:rgb(10, 90, 200)} .lead{font-size:16px}');
writeFileSync(path.join(WS, 'docs', 'img', 'chart.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="60"><rect x="5" y="30" width="20" height="25" fill="#3B82C4"/><rect x="35" y="15" width="20" height="40" fill="#3B82C4"/><rect x="65" y="5" width="20" height="50" fill="#D6453D"/></svg>');

// ---- the real Host half ----
const state = createState({ dataDir: path.join(WS, '.data') });
const service = createService({ state, rootOf: async () => WS });
const rpcHandler = createRpcHandler(service);
const frameHandler = createFrameHandler(state);
const tools = new Map();
registerTools({ effect: (fn) => fn(), tools: { register: (d) => (tools.set(d.name, d), () => {}) } }, service, state);
const prompts = [];
const published = [];

const page = () => `<!doctype html><meta charset="utf-8"><title>html-doc e2e</title>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self' 'unsafe-inline' https://unpkg.com; style-src 'unsafe-inline'; connect-src 'self'; frame-src 'self'; img-src 'self' data:">
<style>
:root{--dsw-alias-bg-base:#ffffff;--dsw-alias-bg-layer-1:#f6f7f9;--dsw-alias-bg-layer-2:#eceef2;--dsw-alias-border-l1:#e3e5ea;--dsw-alias-border-l3:#cfd2d9;--dsw-alias-label-primary:#1b1c1f;--dsw-alias-label-secondary:#6b6f78;--dsw-alias-state-error-primary:#e03131;--dsw-alias-button-primary-fill:#1b1c1f;--dsw-alias-button-primary-hover:#33353a;--dsw-alias-label-primary-foreground:#fff;--dsw-alias-interactive-bg-hover:rgba(0,0,0,.05);--dsw-alias-button-ghost-active-fill:rgba(0,0,0,.06);--dsw-alias-button-ghost-active-border:#cfd2d9;--dsw-alias-state-business-primary:#4d6bfe}
html,body{margin:0;height:100%;font-family:system-ui,"Malgun Gothic",sans-serif;background:var(--dsw-alias-bg-layer-2)}
#panel{position:absolute;right:0;top:0;bottom:0;width:900px;border-left:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-base)}
</style>
<div id="panel"></div>
<script src="https://unpkg.com/react@18.3.1/umd/react.production.min.js"></script>
<script src="https://unpkg.com/react-dom@18.3.1/umd/react-dom.production.min.js"></script>
<script>
window.__errors = [];
window.addEventListener('error', (e) => window.__errors.push(String(e.message)));
window.__published = [];
window.__dshPanelContext = { version: 1, publish(sid, panel, entry) { window.__published.push({ sid, panel, entry }); fetch('/published', { method: 'POST', body: JSON.stringify({ sid, panel, entry }) }); } };
window.__ModuleLoader__ = { load(def) { window.__def = def; } };
</script>
<script src="/client.js"></script>
<script>
(function () {
  const params = new URLSearchParams(location.search);
  const lang = params.get('lang') || 'ko';
  const sessionId = 's1';
  const plugin = window.__def.factory((name) => { if (name !== 'react') throw new Error('unexpected require ' + name); return React; });
  const dicts = {};
  const slots = {};
  const listeners = new Set();
  let snapshot = { legacy: { nodes: [] } };
  window.__addResolve = (id) => { snapshot = { legacy: { nodes: snapshot.legacy.nodes.concat({ kind: 'tool-result', name: 'doc_note_resolve', callId: id, isError: false, call: { argsRaw: '{}' } }) } }; listeners.forEach((fn) => fn()); };
  const useChat = (selector) => React.useSyncExternalStore((fn) => { listeners.add(fn); return () => listeners.delete(fn); }, () => selector(snapshot));
  const post = async (url, body) => (await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json();
  window.__opened = [];
  const ctx = {
    effect: (fn) => fn(),
    get: (name) => (name === 'sidebarRight' ? { openTab() {}, openResource(a, o) { window.__opened.push([a, o || null]); } } : null),
    locale: {
      register: (ns, id, dict) => { dicts[id] = dict; return () => {}; },
      bind: () => (key, vars) => String((dicts[lang] || dicts.en)[key] ?? key).replace(/\\{(\\w+)\\}/g, (w, n) => (vars && n in vars ? vars[n] : w)),
    },
    sidebarRightTabs: { register: (d) => { (window.__types ||= []).push(d); return () => {}; } },
    slots: { inject: (name, fn) => fn(), register: (opts, Component) => { slots[opts.key || opts.id] = Component; } },
    remote: {
      session: { prompt: (req) => post('/prompt', req) },
      workspaceFiles: { changes: () => null, search: async () => ({ ok: true, value: { matches: [] } }) },
      $stream(opts) {
        const file = String(opts && opts.name || '').replace(/^html-doc /, '');
        let stopped = false;
        return {
          async *[Symbol.asyncIterator]() {
            yield { value: { kind: 'ready' }, accept() {} };
            let last = (await post('/version', { file })).v;
            while (!stopped) {
              await new Promise((r) => setTimeout(r, 250));
              if (stopped) return;
              const v = (await post('/version', { file })).v;
              if (v !== last) { last = v; yield { value: { kind: 'change', change: {} }, accept() {} }; }
            }
          },
          dispose() { stopped = true; },
        };
      },
    },
  };
  plugin.apply(ctx);
  const t = ctx.locale.bind('html-doc');
  const rel = params.get('file');
  const address = 'dsh-resource://file/session/s1/' + rel.split('/').map(encodeURIComponent).join('/');
  const tab = { contentId: address, actions: {} };
  ReactDOM.createRoot(document.getElementById('panel')).render(React.createElement(slots['@local/html-doc/file'], { sessionId, useChat, t, useTabInfo: () => ({ tab }) }));
  window.__mounted = true;
})();
</script>`;

const readBody = (req) => new Promise((resolve) => { let s = ''; req.on('data', (c) => (s += c)); req.on('end', () => resolve(s)); });
const OWNER = { principal: { kind: 'owner' } };
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const json = (v) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(v)); };
  if (url.pathname === '/client.js') {
    res.setHeader('content-type', 'text/javascript; charset=utf-8');
    res.end(readFileSync(path.join(HERE, '..', 'client.js')));
  } else if (url.pathname === '/x/html-doc/rpc') {
    await rpcHandler(req, res, OWNER);
  } else if (url.pathname.startsWith('/x/html-doc/f/')) {
    await frameHandler(req, res);
  } else if (url.pathname === '/prompt') {
    prompts.push(JSON.parse(await readBody(req)));
    json({ ok: true, value: {} });
  } else if (url.pathname === '/published') {
    published.push(JSON.parse(await readBody(req)));
    json({ ok: true });
  } else if (url.pathname === '/version') {
    const { file } = JSON.parse(await readBody(req));
    const abs = path.join(WS, file);
    json({ v: existsSync(abs) ? statSync(abs).mtimeMs + ':' + statSync(abs).size : '' });
  } else {
    res.setHeader('content-type', 'text/html; charset=utf-8');
    res.end(page());
  }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const profile = mkdtempSync(path.join(os.tmpdir(), 'hd-e2e-'));
const dbg = 9300 + Math.floor(Math.random() * 400);
const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${dbg}`, `--user-data-dir=${profile}`, '--no-first-run', '--disable-extensions', '--lang=ko-KR', '--window-size=1400,950', 'about:blank'], { stdio: 'ignore' });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const ok = (name, detail) => { results.push('PASS ' + name + (detail ? ' — ' + detail : '')); console.log('PASS', name, detail || ''); };
const targets = async () => (await fetch(`http://127.0.0.1:${dbg}/json`)).json();
let exitCode = 0;
let ws;
try {
  let first;
  for (let i = 0; i < 60 && !first; i++) { await sleep(400); try { first = (await targets()).find((t) => t.type === 'page'); } catch (_) { /* starting */ } }
  ws = new WebSocket(first.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let seq = 0;
  const pending = new Map();
  const contexts = new Map(); // frameId -> [contextId]
  const frames = new Map(); // targetId -> { sessionId, url }
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result); }
    if (m.method === 'Target.attachedToTarget') frames.set(m.params.targetInfo.targetId, { sessionId: m.params.sessionId, url: m.params.targetInfo.url, at: Date.now() });
    if (m.method === 'Target.detachedFromTarget') for (const [k, v] of frames) if (v.sessionId === m.params.sessionId) frames.delete(k);
    if (m.method === 'Target.targetInfoChanged') { const f = frames.get(m.params.targetInfo.targetId); if (f) f.url = m.params.targetInfo.url; }
    if (m.method === 'Runtime.executionContextCreated') {
      const c = m.params.context;
      if (c.auxData && c.auxData.isDefault) contexts.set(c.auxData.frameId, c.id);
    }
  };
  const cdp = (method, params = {}, sessionId) => new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })); });
  const evalIn = async (expr, where) => {
    const r = where && where.sessionId
      ? await cdp('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }, where.sessionId)
      : await cdp('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true, ...(where ? { contextId: where } : {}) });
    if (r.exceptionDetails) throw new Error('eval: ' + JSON.stringify(r.exceptionDetails).slice(0, 600));
    return r.result.value;
  };
  const evalJs = (expr) => evalIn(expr);
  await cdp('Page.enable');
  await cdp('Runtime.enable');
  await cdp('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });
  const shot = async (name) => writeFileSync(path.join(OUT, name), Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  const waitFor = async (fn, what, ms = 30000) => { const end = Date.now() + ms; let last; while (Date.now() < end) { last = await fn(); if (last) return last; await sleep(200); } throw new Error('timeout waiting for ' + what + ' | errors: ' + (await evalJs('JSON.stringify(window.__errors||[])'))); };
  /** Mouse input at page coordinates; inside the out-of-process document frame it goes to the frame's session. */
  let frameBox = null;
  const mouse = async (type, x, y, extra = {}) => {
    const params = { type, x, y, button: type === 'mouseMoved' && !extra.buttons ? 'none' : 'left', buttons: type === 'mousePressed' ? 1 : extra.buttons || 0, clickCount: type === 'mouseMoved' ? 0 : 1, pointerType: 'mouse', ...extra };
    return cdp('Input.dispatchMouseEvent', params);
  };
  const updateFrameBox = async () => {
    frameBox = JSON.parse(await evalJs('JSON.stringify(document.querySelector("iframe.hd-frame") ? document.querySelector("iframe.hd-frame").getBoundingClientRect() : null)'));
  };
  const click = async (x, y) => { await mouse('mouseMoved', x, y); await mouse('mousePressed', x, y); await sleep(40); await mouse('mouseReleased', x, y); await sleep(120); };
  // Drag along a text line, not between lines: hit-testing in the gap between two lines keeps the caret in place.
  const drag = async (x0, y0, x1, y1, { focus = false } = {}) => {
    if (focus) { await click(x0, y0); await sleep(150); }
    await mouse('mouseMoved', x0, y0); await mouse('mousePressed', x0, y0); for (let i = 1; i <= 8; i++) { await mouse('mouseMoved', x0 + ((x1 - x0) * i) / 8, y0 + ((y1 - y0) * i) / 8, { buttons: 1 }); await sleep(25); } await mouse('mouseReleased', x1, y1); await sleep(400);
  };
  const rectOf = async (selector, text) => JSON.parse(await evalJs(`(function(){ var list = Array.from(document.querySelectorAll(${JSON.stringify(selector)})); var el = ${text ? `list.find(function(e){ return e.textContent.trim() === ${JSON.stringify(text)}; })` : 'list[0]'}; if (!el) return 'null'; var r = el.getBoundingClientRect(); return JSON.stringify({ x: r.left + r.width / 2, y: r.top + r.height / 2, left: r.left, top: r.top, w: r.width, h: r.height, disabled: !!el.disabled }); })()`));
  const press = async (selector, text) => { const r = await rectOf(selector, text); assert.ok(r, 'element ' + selector + ' ' + (text || '')); assert.ok(!r.disabled, (text || selector) + ' is disabled'); await click(r.x, r.y); await sleep(250); };
  /** Where to evaluate in the document frame: its own target when out of process, else a world in the frame. */
  const frameCtx = async () => {
    const oop = [...frames.values()].filter((f) => f.url.includes('/x/html-doc/f/')).sort((a, b) => b.at - a.at)[0];
    if (oop) return { sessionId: oop.sessionId };
    const tree = await cdp('Page.getFrameTree');
    const child = (tree.frameTree.childFrames || [])[0];
    if (!child) return null;
    if (contexts.has(child.frame.id)) return contexts.get(child.frame.id);
    const world = await cdp('Page.createIsolatedWorld', { frameId: child.frame.id, worldName: 'e2e' });
    return world.executionContextId;
  };
  const inFrame = async (expr) => evalIn(expr, await frameCtx());
  /** Rect of an element in the frame, in page coordinates. */
  const frameRect = async (selector, nth = 0) => {
    const off = JSON.parse(await evalJs(`(function(){ var r = document.querySelector('iframe.hd-frame').getBoundingClientRect(); return JSON.stringify({ x: r.left, y: r.top }); })()`));
    const r = JSON.parse(await inFrame(`(function(){ var el = document.querySelectorAll(${JSON.stringify(selector)})[${nth}]; if (!el) return 'null'; var r = el.getBoundingClientRect(); return JSON.stringify({ left: r.left, top: r.top, w: r.width, h: r.height }); })()`));
    if (!r) return null;
    return { left: off.x + r.left, top: off.y + r.top, w: r.w, h: r.h, cx: off.x + r.left + r.w / 2, cy: off.y + r.top + r.h / 2 };
  };
  const lastPublished = () => evalJs('JSON.stringify(window.__published[window.__published.length-1] || null)').then(JSON.parse);
  const open = async (file) => {
    contexts.clear();
    await cdp('Page.navigate', { url: `http://127.0.0.1:${port}/?file=${encodeURIComponent(file)}` });
    await waitFor(() => evalJs('window.__mounted === true'), 'mount');
    try {
      await waitFor(async () => { try { return await inFrame('!!document.querySelector("script[data-channel]") && document.readyState === "complete"'); } catch (_) { return false; } }, 'frame ready', 12000);
    } catch (error) {
      await shot('fail-open.png');
      const tree = await cdp('Page.getFrameTree');
      console.error('frames:', JSON.stringify(tree.frameTree.childFrames || []).slice(0, 800));
      console.error('panel:', await evalJs('document.getElementById("panel").innerText.slice(0, 300)'));
      console.error('iframe:', await evalJs('(document.querySelector("iframe")||{}).outerHTML'));
      try { console.error('frame html:', String(await inFrame('document.documentElement.outerHTML')).slice(0, 600)); } catch (e) { console.error('frame eval', e.message); }
      throw error;
    }
    await sleep(600);
    await updateFrameBox();
  };
  const setMode = async (label) => { await press('.hd-seg button', label); await sleep(200); };

  // ================= Markdown =================
  await open('docs/guide.md');
  assert.equal(await evalJs('document.querySelector("iframe.hd-frame").getAttribute("sandbox")'), 'allow-scripts');
  assert.equal(await inFrame('(function(){ try { return String(parent.document.title); } catch (e) { return "blocked"; } })()'), 'blocked');
  ok('frame is sandboxed', 'sandbox="allow-scripts", parent DOM is unreachable from the document');
  assert.equal(await inFrame('document.querySelector("h1").getAttribute("data-dsh-line")'), '1');
  ok('markdown rendered with source lines');

  // 1. text selection by mouse drag
  await setMode('글 선택');
  const p = await frameRect('p');
  await drag(p.left + 4, p.top + 12, p.left + Math.min(220, p.w - 4), p.top + 12);
  await waitFor(async () => { const e = await lastPublished(); return e && e.entry && e.entry.context.includes('"selection": "text"'); }, 'text selection published');
  let pub = await lastPublished();
  assert.equal(pub.panel, 'html');
  assert.equal(pub.entry.title, 'Doc');
  const textCtx = JSON.parse(pub.entry.context);
  assert.ok(textCtx.quote.length > 3, 'quote');
  assert.equal(textCtx.where, 'source line 3');
  assert.equal(textCtx.found_in_source, true);
  assert.ok(/[가-힣]/.test(textCtx.quote), 'Korean quote');
  ok('text drag publishes a chip', `chip ${pub.entry.chip}, quote "${textCtx.quote}", ${textCtx.where}`);
  await shot('01-md-text-selection.png');

  // 2. memo on the selection, highlight in the frame
  await press('.hd-selbar button', '메모');
  await evalJs(`(function(){ var t = document.querySelector('.hd-selbar textarea'); var set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set; set.call(t, '이 문장을 더 짧게 줄여 주세요'); t.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await press('.hd-selbar button', '메모 추가');
  await waitFor(() => inFrame('document.querySelectorAll("mark.dsh-hl").length > 0'), 'note highlight');
  const markText = await inFrame('Array.from(document.querySelectorAll("mark.dsh-hl")).map(function(m){return m.textContent}).join("")');
  assert.equal(markText.replace(/\s+/g, ' '), textCtx.quote.replace(/\s+/g, ' '));
  ok('memo highlights exactly the selected text', `"${markText}"`);

  // 3. zoom keeps the highlight on the same text
  for (let i = 0; i < 3; i++) await press('.hd-btn', '+');
  await sleep(400);
  assert.equal(await evalJs('document.querySelector(".hd-zoom").textContent'), '150%');
  assert.equal(await inFrame('document.documentElement.style.zoom'), '1.5');
  assert.equal((await inFrame('Array.from(document.querySelectorAll("mark.dsh-hl")).map(function(m){return m.textContent}).join("")')).replace(/\s+/g, ' '), textCtx.quote.replace(/\s+/g, ' '));
  // A new selection after zoom maps to the right text.
  const h2z = await frameRect('h2');
  await drag(h2z.left + 2, h2z.cy, h2z.left + h2z.w - 2, h2z.cy);
  await waitFor(async () => { const e = await lastPublished(); return e && e.entry && JSON.parse(e.entry.context).quote === '준비'; }, 'selection after zoom');
  ok('zoom 150%: highlight stays, new selection maps correctly', 'quote "준비", source line 5');
  await shot('02-md-note-zoom.png');
  await press('.hd-zoom');
  assert.equal(await inFrame('document.documentElement.style.zoom'), '1');

  // 4. pick element
  await setMode('요소 선택');
  const h2 = await frameRect('h2', 1);
  await mouse('mouseMoved', h2.cx, h2.cy);
  await sleep(150);
  assert.equal(await inFrame('getComputedStyle(document.querySelector(".dsh-hover")).display'), 'block');
  await click(h2.cx, h2.cy);
  await waitFor(async () => { const e = await lastPublished(); return e && e.entry && e.entry.context.includes('"selection": "element"'); }, 'element published');
  pub = await lastPublished();
  const elCtx = JSON.parse(pub.entry.context);
  assert.equal(elCtx.element.tag, 'h2');
  assert.equal(elCtx.element.text, '설치 순서');
  assert.equal(elCtx.where, 'source line 10');
  ok('pick element publishes tag, selector and source line', `${pub.entry.chip} · ${elCtx.element.selector}`);
  await shot('03-md-pick.png');

  // 5. area
  await setMode('영역');
  const ol = await frameRect('ol');
  await drag(ol.left - 6, ol.top - 6, ol.left + ol.w * 0.8, ol.top + ol.h + 4);
  await waitFor(async () => { const e = await lastPublished(); return e && e.entry && e.entry.context.includes('"selection": "area"'); }, 'area published');
  const areaCtx = JSON.parse((await lastPublished()).entry.context);
  assert.ok(areaCtx.elements.some((e) => e.tag === 'ol' || e.tag === 'li'), 'list under the area');
  ok('area drag lists the elements under it', areaCtx.elements.map((e) => `<${e.tag}> ${e.where || ''}`).join('; '));
  await shot('04-md-area.png');

  // 6. clear -> null published
  await press('.hd-selbar button', '해제');
  await waitFor(async () => { const e = await lastPublished(); return e && e.entry === null; }, 'clear');
  ok('clearing the selection publishes null');

  // 7. ask a question from a selection -> prompt
  await setMode('글 선택');
  const li = await frameRect('li', 4);
  await drag(li.left + 2, li.cy, li.left + li.w - 2, li.cy);
  await waitFor(async () => { const e = await lastPublished(); return e && e.entry && e.entry.context.includes('"quote": "Plugins'); }, 'li selection');
  await press('.hd-selbar button', '질문');
  await evalJs(`(function(){ var t = document.querySelector('.hd-selbar textarea'); var set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set; set.call(t, '어느 메뉴에 있나요?'); t.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await press('.hd-selbar button', '에이전트에게 묻기');
  await waitFor(async () => prompts.length > 0, 'prompt');
  const qtext = prompts[0].content[0].text;
  assert.match(qtext, /^\[Document question\] File: docs\/guide\.md \(revision [0-9a-f]+\) — note #2 \(source line 14\)\./);
  assert.match(qtext, /Question: 어느 메뉴에 있나요\?/);
  ok('Ask agent sends a [Document question] prompt', qtext.split('\n')[0]);

  // 8. scroll, then the agent patches the file -> live reload keeps scroll and flashes the change
  await inFrame('window.scrollTo(0, 700)');
  await sleep(600);
  const before = await inFrame('window.scrollY');
  const exec = { agent: { id: 's1' } };
  const rev = (await tools.get('doc_get').execute({}, exec)).revision;
  await assert.rejects(tools.get('doc_patch').execute({ base_revision: 'stale', edits: [{ find: 'x', replace: 'y' }] }, exec), /changed since revision/);
  const patched = await tools.get('doc_patch').execute({ base_revision: rev, edits: [{ find: '긴 본문 문단 12: 스크롤 위치가', replace: '긴 본문 문단 12 (수정됨): 스크롤 위치가' }] }, exec);
  assert.match(patched.text, /Applied 1 edit/);
  await waitFor(() => evalJs('(document.querySelector(".hd-status")||{}).textContent === "파일이 바뀌어서 다시 불러왔어요."'), 'reload status');
  await waitFor(async () => { try { return await inFrame('document.querySelectorAll("mark.dsh-flash").length > 0'); } catch (_) { return false; } }, 'flash');
  const flashText = await inFrame('Array.from(document.querySelectorAll("mark.dsh-flash")).map(function(m){return m.textContent}).join("")');
  assert.ok(flashText.includes('수정됨'), 'flash covers the change');
  await sleep(200);
  const after = await inFrame('window.scrollY');
  assert.ok(Math.abs(after - before) < 400, `scroll kept near ${before} (now ${after}; flash scrolls the change into view)`);
  assert.equal(await inFrame('document.querySelectorAll("mark.dsh-hl").length > 0'), true, 'notes re-anchored after reload');
  ok('doc_patch: stale revision refused; tab reloads, keeps scroll, flashes the change, re-anchors notes', `flash "${flashText.slice(0, 40)}", scroll ${before} → ${after}`);
  await shot('05-md-patched.png');

  // 9. a note whose text is removed is marked as not found
  const rev2 = (await tools.get('doc_get').execute({}, exec)).revision;
  await tools.get('doc_patch').execute({ base_revision: rev2, edits: [{ lines: [3, 3], replace: '이 문서는 설치 방법을 설명합니다.' }] }, exec);
  await waitFor(() => evalJs('!!Array.from(document.querySelectorAll(".hd-tag")).find(function(t){return t.textContent === "글을 찾지 못함"})'), 'missing tag');
  ok('a note whose quote disappeared is flagged "글을 찾지 못함"');

  // 10. resolve shows the reply
  await tools.get('doc_note_resolve').execute({ ids: [1], reply: '문장을 줄였어요' }, exec);
  await evalJs('window.__addResolve("r1")');
  await waitFor(() => evalJs('!!Array.from(document.querySelectorAll(".hd-reply")).find(function(t){return t.textContent.includes("문장을 줄였어요")})'), 'reply');
  ok('doc_note_resolve reply appears under the note');

  // ================= HTML =================
  await open('docs/report.html');
  assert.equal(await inFrame('window.__ran === undefined'), true, 'document script did not run');
  assert.equal(await inFrame('getComputedStyle(document.querySelector("h1")).color'), 'rgb(10, 90, 200)');
  assert.ok((await inFrame('document.querySelector("img").naturalWidth')) > 0, 'relative image loaded');
  ok('HTML: own scripts blocked, relative CSS and image load from the document folder');
  await setMode('요소 선택');
  const lead = await frameRect('p.lead');
  await click(lead.cx, lead.cy);
  await waitFor(async () => { const e = await lastPublished(); return e && e.entry && e.entry.context.includes('"tag": "p"'); }, 'p picked');
  const pc = JSON.parse((await lastPublished()).entry.context);
  assert.match(pc.where, /^source line 6 \(element offset \d+\)$/);
  assert.equal(pc.element.outer_html, '<p class="lead">매출은 <b>1,200</b>으로 목표 1,000을 넘었습니다.</p>');
  ok('HTML pick gives the exact source of the element', pc.where);
  await shot('06-html-pick.png');
  const offset = Number(/offset (\d+)/.exec(pc.where)[1]);
  const r1 = (await tools.get('doc_get_selection').execute({}, exec)).revision;
  await tools.get('doc_patch').execute({ base_revision: r1, edits: [{ offset, inner_html: '매출은 <b>1,250</b>으로 목표를 넘었습니다.' }] }, exec);
  await waitFor(async () => { try { return (await inFrame('document.querySelector("p.lead").textContent')).includes('1,250'); } catch (_) { return false; } }, 'html patched');
  ok('doc_patch by element offset updates the HTML and the tab');
  // Links: a .md link opens in the Document tab; an external link opens a new window.
  await setMode('읽기');
  const link = await frameRect('a', 0);
  await click(link.cx, link.cy);
  await waitFor(() => evalJs('window.__opened.length > 0'), 'link opened');
  const opened = await evalJs('JSON.stringify(window.__opened[0])');
  assert.ok(opened.includes('docs/guide.md'));
  ok('a link to another document opens it in the Document tab', opened);

  const errors = await evalJs('JSON.stringify(window.__errors)');
  assert.equal(errors, '[]', 'no page errors');
  ok('no page errors');
} catch (error) {
  exitCode = 1;
  console.error('FAIL', error && error.stack ? error.stack : error);
} finally {
  try { ws && ws.close(); } catch (_) { /* closed */ }
  edge.kill();
  server.close();
  await sleep(500);
  try { rmSync(profile, { recursive: true, force: true }); } catch (_) { /* busy */ }
  try { rmSync(WS, { recursive: true, force: true }); } catch (_) { /* busy */ }
  writeFileSync(path.join(OUT, 'results.txt'), results.join('\n') + '\n');
  console.log(`\n${results.length} checks passed${exitCode ? ', then a failure' : ''}. Screenshots: ${OUT}`);
  process.exit(exitCode);
}
void copyFileSync;
