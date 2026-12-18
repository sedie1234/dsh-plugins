// End-to-end check of the Client half against the real embed.diagrams.net editor, in headless Edge.
// It is a harness, not the DSH page: React comes from a CDN, the DSH services are stand-ins, and the
// share command runs the real Host half (index.js) in this process.
// Run: node test/e2e.mjs [output-dir]     Needs internet access and Microsoft Edge.
import http from 'node:http';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { apply } from '../index.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = process.argv[2] || path.join(os.tmpdir(), 'drawio-canvas-e2e');
mkdirSync(OUT, { recursive: true });
const EDGE = ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].find((p) => existsSync(p));
if (!EDGE) {
  console.error('Microsoft Edge was not found.');
  process.exit(2);
}
const PEN = '#D6336C';
const AGENT_XML =
  '<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>' +
  '<mxCell id="a" value="Start" style="rounded=1;whiteSpace=wrap;html=1;" vertex="1" parent="1"><mxGeometry x="40" y="40" width="120" height="60" as="geometry"/></mxCell>' +
  '<mxCell id="b" value="End &amp;amp; done" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#dae8fc;strokeColor=#6c8ebf;" vertex="1" parent="1"><mxGeometry x="300" y="160" width="120" height="60" as="geometry"/></mxCell>' +
  '<mxCell id="g" value="Group" style="swimlane;whiteSpace=wrap;html=1;" vertex="1" parent="1"><mxGeometry x="40" y="260" width="240" height="140" as="geometry"/></mxCell>' +
  '<mxCell id="gc" value="Child" style="ellipse;whiteSpace=wrap;html=1;" vertex="1" parent="g"><mxGeometry x="30" y="50" width="100" height="60" as="geometry"/></mxCell>' +
  '<mxCell id="e1" value="go" style="edgeStyle=orthogonalEdgeStyle;endArrow=classic;html=1;" edge="1" parent="1" source="a" target="b"><mxGeometry relative="1" as="geometry"/></mxCell>' +
  '</root></mxGraphModel>';

// ---- the real Host half behind the stand-in remote ----
const tools = new Map();
const commands = new Map();
apply({ webServer: { register: () => () => {} }, effect: (fn) => fn(), tools: { register: (d) => (tools.set(d.name, d), () => {}) }, commands: { register: (d) => (commands.set(d.name, d), () => {}) } });
const prompts = [];
const syncs = [];
/** Later diagram_set calls of the stand-in conversation, so a reloaded page still has them. */
const laterCalls = [];

const page = (theme) => `<!doctype html><meta charset="utf-8"><title>drawio-canvas e2e</title>
<style>
:root{${
  theme === 'dark'
    ? '--dsw-alias-bg-base:#1b1c1f;--dsw-alias-bg-layer-1:#25262b;--dsw-alias-bg-layer-2:#303238;--dsw-alias-border-l1:#34363c;--dsw-alias-border-l2:#484a52;--dsw-alias-brand-primary:#4d6bfe;--dsw-alias-label-primary:#f1f2f4;--dsw-alias-label-secondary:#a4a7ae;--dsw-alias-state-error-primary:#ff6b6b;--dsw-alias-state-success-primary:#40c057;--dsw-alias-state-warn-primary:#fab005;'
    : '--dsw-alias-bg-base:#ffffff;--dsw-alias-bg-layer-1:#f6f7f9;--dsw-alias-bg-layer-2:#eceef2;--dsw-alias-border-l1:#e3e5ea;--dsw-alias-border-l2:#cfd2d9;--dsw-alias-brand-primary:#4d6bfe;--dsw-alias-label-primary:#1b1c1f;--dsw-alias-label-secondary:#6b6f78;--dsw-alias-state-error-primary:#e03131;--dsw-alias-state-success-primary:#2f9e44;--dsw-alias-state-warn-primary:#e67700;'
}}
html,body{margin:0;height:100%;font-family:system-ui,sans-serif;background:var(--dsw-alias-bg-layer-2);color-scheme:${theme}}
#panel{position:absolute;right:0;top:0;bottom:0;width:760px;border-left:1px solid var(--dsw-alias-border-l1)}
</style>
<div id="panel"></div>
<script src="https://unpkg.com/react@18.3.1/umd/react.production.min.js"></script>
<script src="https://unpkg.com/react-dom@18.3.1/umd/react-dom.production.min.js"></script>
<script>
window.__errors = [];
window.addEventListener('error', (e) => window.__errors.push(String(e.message)));
window.addEventListener('unhandledrejection', (e) => window.__errors.push('rejection: ' + String(e.reason && e.reason.message || e.reason)));
window.__DRAWIO_CANVAS_TEST__ = {};
window.__frameMsgs = [];
window.addEventListener('message', (e) => { if (e.origin === 'https://embed.diagrams.net') { try { const m = JSON.parse(e.data); window.__frameMsgs.push({ event: m.event, format: m.format, xml: m.event === 'autosave' ? m.xml : undefined }); } catch (_) {} } });
window.__ModuleLoader__ = { load(def) { window.__def = def; } };
</script>
<script src="/client.js"></script>
<script>
(function () {
  const params = new URLSearchParams(location.search);
  const lang = params.get('lang') || 'en';
  const sessionId = params.get('session') || 's1';
  const plugin = window.__def.factory((name) => { if (name !== 'react') throw new Error('unexpected require ' + name); return React; });
  const dicts = {};
  const slots = {};
  const listeners = new Set();
  let snapshot = params.get('agent') === '0' ? { legacy: { nodes: [] } } : { legacy: { nodes: [{ kind: 'tool-result', name: 'diagram_set', callId: 'c1', isError: false, call: { argsRaw: JSON.stringify({ xml: ${JSON.stringify(AGENT_XML)} }) } }].concat(${JSON.stringify(laterCalls)}.map(function (c) { return { kind: 'tool-result', name: 'diagram_set', callId: c.callId, isError: false, call: { argsRaw: JSON.stringify({ xml: c.xml }) } }; })) } };
  window.__setAgentDiagram = (callId, xml) => { snapshot = { legacy: { nodes: snapshot.legacy.nodes.concat({ kind: 'tool-result', name: 'diagram_set', callId, isError: false, call: { argsRaw: JSON.stringify({ xml }) } }) } }; listeners.forEach((fn) => fn()); };
  const useChat = (selector) => React.useSyncExternalStore((fn) => { listeners.add(fn); return () => listeners.delete(fn); }, () => selector(snapshot));
  const post = async (url, body) => (await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json();
  const ctx = {
    webServer: { register: () => () => {} }, effect: (fn) => fn(),
    get: (name) => (name === 'sidebarRight' ? { openTab() {} } : null),
    locale: {
      register: (ns, id, dict) => { dicts[id] = dict; return () => {}; },
      bind: () => (key, vars) => String((dicts[lang] || dicts.en)[key] ?? key).replace(/\\{(\\w+)\\}/g, (w, n) => (vars && n in vars ? vars[n] : w)),
    },
    sidebarRightTabs: { register: () => () => {} },
    slots: { inject: (name, fn) => fn(), register: (opts, Component) => { slots[opts.name] = Component; } },
    remote: {
      commands: { execute: (sid, line) => post('/sync', { sessionId: sid, line }) },
      session: { prompt: (req) => post('/prompt', req) },
    },
  };
  plugin.apply(ctx);
  const t = ctx.locale.bind('drawio-canvas');
  ReactDOM.createRoot(document.getElementById('panel')).render(React.createElement(slots['sidebar.right.pane.tab'], { sessionId, useChat, t }));
  window.__mounted = true;
})();
</script>`;

const readJson = (req) => new Promise((resolve) => { let s = ''; req.on('data', (c) => (s += c)); req.on('end', () => resolve(JSON.parse(s || '{}'))); });
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const json = (v) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(v)); };
  if (url.pathname === '/client.js') {
    res.setHeader('content-type', 'text/javascript; charset=utf-8');
    res.end(readFileSync(path.join(HERE, '..', 'client.js')));
  } else if (url.pathname === '/sync') {
    const body = await readJson(req);
    syncs.push(body);
    const name = String(body.line).replace(/^\//, '').split(/\s/)[0];
    const def = commands.get(name);
    json(def ? { ok: true, value: { result: def.handler({ rawInput: body.line, agent: { id: body.sessionId } }) } } : { ok: true });
  } else if (url.pathname === '/prompt') {
    prompts.push(await readJson(req));
    json({ ok: true, value: {} });
  } else {
    res.setHeader('content-type', 'text/html; charset=utf-8');
    res.end(page(url.searchParams.get('theme') === 'dark' ? 'dark' : 'light'));
  }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const profile = mkdtempSync(path.join(os.tmpdir(), 'dc-e2e-'));
const dbg = 9300 + Math.floor(Math.random() * 400);
const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${dbg}`, `--user-data-dir=${profile}`, '--no-first-run', '--disable-extensions', '--lang=en-US',
  '--user-agent=Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
  '--window-size=1400,950', 'about:blank'], { stdio: 'ignore' });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const ok = (name, detail) => { results.push('PASS ' + name + (detail ? ' — ' + detail : '')); console.log('PASS', name, detail || ''); };
async function attach(target) {
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let seq = 0;
  const pending = new Map();
  ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result); } };
  const cdp = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params })); });
  const evalJs = async (expr) => { const r = await cdp('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error('eval: ' + JSON.stringify(r.exceptionDetails).slice(0, 700)); return r.result.value; };
  return { ws, cdp, evalJs };
}
const targets = async () => (await fetch(`http://127.0.0.1:${dbg}/json`)).json();
const socks = [];
let exitCode = 0;

try {
  let first;
  for (let i = 0; i < 60 && !first; i++) { await sleep(400); try { first = (await targets()).find((t) => t.type === 'page'); } catch (_) { /* starting */ } }
  const P = await attach(first);
  socks.push(P.ws);
  await P.cdp('Page.enable');
  const shot = async (name) => writeFileSync(path.join(OUT, name), Buffer.from((await P.cdp('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  const waitFor = async (expr, what, ms = 45000) => { const end = Date.now() + ms; let last; while (Date.now() < end) { last = await P.evalJs(expr); if (last) return last; await sleep(250); } throw new Error('timeout waiting for ' + what + ' | errors: ' + (await P.evalJs('JSON.stringify(window.__errors||[])')) + ' | status: ' + (await P.evalJs(`(document.querySelector('.dc-status')||{}).textContent`))); };
  const mouse = (type, x, y, extra = {}) => P.cdp('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' && !extra.buttons ? 'none' : 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: type === 'mouseMoved' ? 0 : 1, pointerType: 'mouse', ...extra });
  const click = async (x, y, count = 1) => { await mouse('mouseMoved', x, y); for (let c = 1; c <= count; c++) { await mouse('mousePressed', x, y, { clickCount: c }); await sleep(40); await mouse('mouseReleased', x, y, { clickCount: c }); await sleep(70); } };
  const dragTo = async (x0, y0, x1, y1) => { await mouse('mouseMoved', x0, y0); await mouse('mousePressed', x0, y0); for (let i = 1; i <= 6; i++) { await mouse('mouseMoved', x0 + ((x1 - x0) * i) / 6, y0 + ((y1 - y0) * i) / 6, { buttons: 1 }); await sleep(30); } await mouse('mouseReleased', x1, y1); await sleep(150); };
  const rectOf = async (selector, text) => JSON.parse(await P.evalJs(`(function(){ var list = Array.from(document.querySelectorAll(${JSON.stringify(selector)})); var el = ${text ? `list.find(function(e){ return e.textContent.trim() === ${JSON.stringify(text)}; })` : 'list[0]'}; if (!el) return 'null'; var r = el.getBoundingClientRect(); return JSON.stringify({ x: r.left + r.width / 2, y: r.top + r.height / 2, left: r.left, top: r.top, w: r.width, h: r.height, disabled: !!el.disabled }); })()`));
  const press = async (selector, text) => { const r = await rectOf(selector, text); assert.ok(r, 'element ' + selector + ' ' + (text || '')); assert.ok(!r.disabled, (text || selector) + ' is disabled'); await click(r.x, r.y); await sleep(200); };
  const status = () => P.evalJs(`(document.querySelector('.dc-status')||{}).textContent || ''`);
  const open = async (query) => { await P.cdp('Page.navigate', { url: `http://127.0.0.1:${port}/?${query}` }); await waitFor('window.__mounted === true', 'mount'); };
  const frameTarget = async () => { for (let i = 0; i < 40; i++) { const t = (await targets()).find((x) => x.type === 'iframe' && x.url.includes('embed.diagrams.net')); if (t) return t; await sleep(300); } throw new Error('no iframe target'); };

  // ---------------------------------------------------------------- 1. handshake and load
  await open('session=s1');
  await waitFor(`window.__frameMsgs.some(function(m){ return m.event === 'load'; })`, 'editor load');
  const events = JSON.parse(await P.evalJs('JSON.stringify(window.__frameMsgs.map(function(m){ return m.event; }))'));
  assert.equal(events[0], 'configure');
  assert.ok(events.indexOf('init') > 0 && events.indexOf('load') > events.indexOf('init'));
  assert.equal(await status(), 'Updated by the agent');
  ok('configure → init → load handshake', events.join(','));
  await sleep(1200);

  // editor state, read-only, through the iframe's own target
  const F = await attach(await frameTarget());
  socks.push(F.ws);
  await F.evalJs(`(function(){ if (window.Draw && Draw.loadPlugin) Draw.loadPlugin(function(ui){ window.__ui = ui; }); return !!window.__ui; })()`);
  const cellsNow = async () => JSON.parse(await F.evalJs(`JSON.stringify(Object.values(window.__ui.editor.graph.model.cells).filter(function(c){ return c.vertex || c.edge; }).map(function(c){ return { id: c.id, style: c.style, edge: !!c.edge }; }))`));
  const loaded = await cellsNow();
  assert.deepEqual(loaded.map((c) => c.id).sort(), ['a', 'b', 'e1', 'g', 'gc']);
  assert.ok(loaded.every((c) => !String(c.style).includes(PEN)), 'loaded agent shapes are not restyled');
  ok('agent shapes keep their own style after load', loaded.find((c) => c.id === 'a').style);

  // ---------------------------------------------------------------- 2. the user draws
  const frame = await rectOf('.dc-frame');
  const toScreen = async (dx, dy) => { const p = JSON.parse(await F.evalJs(`(function(){ var g = window.__ui.editor.graph; var r = g.container.getBoundingClientRect(); var s = g.view.scale, t = g.view.translate; return JSON.stringify([r.left + (${dx} + t.x) * s - g.container.scrollLeft, r.top + (${dy} + t.y) * s - g.container.scrollTop]); })()`)); return [frame.left + p[0], frame.top + p[1]]; };
  const insert = async (dx, dy, col, row) => { const p = await toScreen(dx, dy); await click(p[0], p[1], 2); await sleep(900); await click(p[0] + 3 + col * 32, p[1] + 34 + row * 32); await sleep(900); const away = await toScreen(520, 470); await click(away[0], away[1]); await sleep(400); };
  await insert(460, 60, 2, 0); // ellipse from the shape picker
  await insert(420, 330, 0, 4); // arrow from the shape picker
  const drawn = (await cellsNow()).filter((c) => !['a', 'b', 'e1', 'g', 'gc'].includes(c.id));
  await shot('01-editor-after-drawing.png');
  assert.equal(drawn.length, 2, 'two new cells: ' + JSON.stringify(drawn));
  for (const c of drawn) assert.ok(c.style.includes('strokeColor=' + PEN), 'pen colour on ' + c.style);
  assert.ok(drawn.some((c) => c.edge) && drawn.some((c) => !c.edge));
  assert.ok((await cellsNow()).filter((c) => ['a', 'b', 'e1', 'g', 'gc'].includes(c.id)).every((c) => !c.style.includes(PEN)));
  ok('shapes the user inserts get the pen style; agent shapes stay', drawn.map((c) => (c.edge ? 'edge: ' : 'shape: ') + c.style).join(' | '));
  await waitFor(`(document.querySelector('.dc-status')||{}).textContent === 'You have unshared changes'`, 'dirty status');
  const userShape = drawn.find((c) => !c.edge).id;
  const userEdge = drawn.find((c) => c.edge).id;

  // ---------------------------------------------------------------- 3. Share with agent
  await press('.dc-btn', 'Share with agent');
  await waitFor(`(document.querySelector('.dc-status')||{}).textContent.indexOf('Shared with the agent') === 0`, 'shared status');
  const getText = async (sid) => tools.get('diagram_get').output.render({}, await tools.get('diagram_get').execute({}, { agent: { id: sid } }))[0].text;
  let got = await getText('s1');
  writeFileSync(path.join(OUT, 'diagram_get-after-share.txt'), got);
  assert.match(got, /edited by the user/);
  assert.match(got, /User-drawn shapes \(2\)/);
  assert.match(got, new RegExp(`- ${userShape} \\[ellipse\\]`));
  assert.match(got, new RegExp(`- ${userEdge} \\[arrow\\] from `));
  assert.doesNotMatch(got, /Your shapes the user changed/);
  assert.equal((got.match(/byUser=1/g) || []).length, 2, 'the mark is written into the shared XML');
  const lastSync = JSON.parse(decodeURIComponent(syncs.at(-1).line.replace(/^\/diagram-sync /, '')));
  assert.deepEqual(lastSync.userIds.slice().sort(), [userShape, userEdge].sort());
  assert.ok(lastSync.base && lastSync.base.includes('id="gc"'));
  ok('Share with agent → real Host half → diagram_get lists the user-drawn shapes', got.split('\n').slice(0, 4).join(' / '));

  // ---------------------------------------------------------------- 4. Ask view
  await press('.dc-btn', 'Ask about shapes');
  await waitFor(`!!document.querySelector('.dc-stage img') && document.querySelector('.dc-stage img').naturalWidth > 0`, 'snapshot image');
  const geo = async () => JSON.parse(await P.evalJs(`(function(){ var T = window.__DRAWIO_CANVAS_TEST__; var img = document.querySelector('.dc-stage img'); var src = img.getAttribute('src'); var svg = decodeURIComponent(src.slice(src.indexOf(',') + 1)); var ix = T.indexSvg(svg); var r = document.querySelector('.dc-stage').getBoundingClientRect(); var boxes = {}; ix.boxes.forEach(function(b, id){ boxes[id] = b; }); var lines = {}; ix.lines.forEach(function(l, id){ lines[id] = l; }); return JSON.stringify({ hasIds: ix.hasIds, vb: ix.vb, stage: { left: r.left, top: r.top, w: r.width, h: r.height }, boxes: boxes, lines: lines, src: src.slice(0, 30), inline: document.querySelectorAll('.dc-ask foreignObject, .dc-ask [data-cell-id]').length, natural: [img.naturalWidth, img.naturalHeight] }); })()`));
  let g = await geo();
  assert.equal(g.hasIds, true, 'export has data-cell-id');
  assert.equal(g.inline, 0, 'the exported SVG is not inlined into the page');
  assert.ok(g.src.startsWith('data:image/svg+xml'));
  const scr = (x, y) => [g.stage.left + ((x - g.vb.x) * g.stage.w) / g.vb.w, g.stage.top + ((y - g.vb.y) * g.stage.h) / g.vb.h];
  const centre = (id) => scr(g.boxes[id].x + g.boxes[id].w / 2, g.boxes[id].y + g.boxes[id].h / 2);
  ok('Ask view shows the SVG snapshot as an image, with cell ids for hit-testing', `viewBox ${g.vb.w}x${g.vb.h}, stage ${Math.round(g.stage.w)}x${Math.round(g.stage.h)}`);
  const chips = async () => JSON.parse(await P.evalJs(`JSON.stringify(Array.from(document.querySelectorAll('.dc-chip')).map(function(c){ return { area: c.classList.contains('dc-chip-area'), owner: c.querySelector('.dc-chip-owner').textContent, text: c.querySelector('.dc-chip-text').textContent }; }))`));
  await click(...centre('a'));
  await click(...centre(userShape));
  await click(...centre('gc'));
  await click(...centre('gc')); // toggles off again
  const mid = g.lines.e1[0];
  await click(...scr((mid[0][0] + mid[1][0]) / 2, (mid[0][1] + mid[1][1]) / 2 + 3));
  let c = await chips();
  assert.deepEqual(c, [{ area: false, owner: 'AI', text: 'Start' }, { area: false, owner: 'You', text: 'Ellipse, no label' }, { area: false, owner: 'AI', text: 'go' }]);
  ok('Select shapes: click toggles; chips show label and owner', JSON.stringify(c));
  await shot('02-ask-shapes.png');
  // area tool
  await press('.dc-seg button', 'Select area');
  const gb = g.boxes.g;
  await dragTo(...scr(gb.x - 8, gb.y - 8), ...scr(gb.x + gb.w + 8, gb.y + gb.h + 8));
  c = await chips();
  assert.deepEqual(c.filter((x) => x.area).map((x) => x.text).sort(), ['Child', 'Group']);
  assert.ok(await P.evalJs(`!!document.querySelector('.dc-hl-area')`));
  ok('Select area: drag marks a rectangle; shapes touching it are listed', JSON.stringify(c.filter((x) => x.area)));
  // zoom keeps the selection usable
  await press('.dc-btn-icon', '+');
  const zoomed = await geo();
  assert.ok(zoomed.stage.w > g.stage.w * 1.2);
  await press('.dc-btn', 'Fit');
  g = await geo();
  // the form
  assert.equal((await rectOf('.dc-btn-primary', 'Send')).disabled, true, 'Send is disabled without text');
  await press('.dc-seg button', 'Request');
  const ta = await rectOf('.dc-text');
  await click(ta.x, ta.y);
  await P.cdp('Input.insertText', { text: 'Merge the group into Start, and tell me what my circle is around.' });
  await sleep(200);
  await shot('03-ask-area-and-form.png');
  await press('.dc-btn-primary', 'Send');
  await waitFor(`!document.querySelector('.dc-ask')`, 'Ask view closes');
  assert.equal(await status(), 'Sent to the agent.');
  assert.equal(prompts.length, 1);
  const prompt = prompts[0];
  assert.equal(prompt.sessionId, 's1');
  assert.equal(prompt.mode, 'queue');
  assert.ok(prompt.requestId && prompt.clientTimeZone);
  const text = prompt.content[0].text;
  writeFileSync(path.join(OUT, 'prompt-text.txt'), text);
  assert.match(text, /^\[Diagram request\]\nMerge the group into Start, and tell me what my circle is around\.\n\nSelected shapes \(3\):\n- a — "Start" \(rectangle, drawn by you\)\n/);
  assert.match(text, new RegExp(`- ${userShape} — no label \\(ellipse, drawn by the user\\)`));
  assert.match(text, /- e1 — "go" \(arrow, drawn by you\)/);
  const area = /Marked area in diagram coordinates: x=(-?\d+), y=(-?\d+), width=(\d+), height=(\d+)\./.exec(text);
  assert.ok(area, 'area line');
  const [ax, ay, aw, ah] = area.slice(1).map(Number);
  // the group is at (40,260) 240x140 in diagram coordinates; the drag was 8 units wider on each side
  for (const [value, want] of [[ax, 32], [ay, 252], [aw, 256], [ah, 156]]) assert.ok(Math.abs(value - want) <= 3, `area ${[ax, ay, aw, ah]} vs 32,252,256,156`);
  assert.match(text, /Shapes in the area \(2\):\n- g — "Group" \(container, drawn by you\)\n- gc — "Child" \(ellipse, drawn by you\)/);
  assert.match(text, /The diagram was shared just now/);
  assert.match(text, /Images: first the marked part, then the whole diagram with the marks in red \(selected shapes outlined, the area dashed\)\./);
  const images = prompt.content.slice(1);
  assert.equal(images.length, 2);
  images.forEach((img, i) => { assert.equal(img.type, 'image'); assert.equal(img.mediaType, 'image/jpeg'); const buf = Buffer.from(img.data, 'base64'); assert.ok(buf[0] === 0xff && buf[1] === 0xd8, 'JPEG magic'); assert.ok(buf.length > 3000, 'image has content'); writeFileSync(path.join(OUT, `prompt-image-${i + 1}-${img.name}`), buf); });
  ok('Send: prompt text names shapes, owners and the area in diagram coordinates', `area x=${ax} y=${ay} w=${aw} h=${ah}`);
  ok('Send: two JPEG images attached (marked part, whole diagram with outlines)', images.map((i) => i.name + ' ' + Buffer.from(i.data, 'base64').length + 'B').join(', '));
  got = await getText('s1');
  writeFileSync(path.join(OUT, 'diagram_get-after-ask.txt'), got);
  assert.match(got, /Last marked selection \(request\): shapes a "Start", .*; area x=\d+ y=\d+ width=\d+ height=\d+ containing g "Group", gc "Child"\./);
  ok('the Host half knows the marked selection (diagram_get)', got.split('\n').find((l) => l.startsWith('Last marked')));

  // ---------------------------------------------------------------- 5. nothing marked, Escape, Korean, dark
  await press('.dc-btn', 'Ask about shapes');
  await waitFor(`!!document.querySelector('.dc-stage img')`, 'snapshot again');
  assert.match(await P.evalJs(`document.querySelector('.dc-hint').textContent`), /Nothing is selected/);
  await P.cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await P.cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await waitFor(`!document.querySelector('.dc-ask')`, 'Escape closes the Ask view');
  ok('Escape closes the Ask view');

  // ---------------------------------------------------------------- 6. the agent redraws and keeps one user shape
  const REDRAW = AGENT_XML.replace('</root>', `<mxCell id="${userShape}" value="" style="ellipse;whiteSpace=wrap;html=1;byUser=1;" vertex="1" parent="1"><mxGeometry x="420" y="20" width="80" height="80" as="geometry"/></mxCell><mxCell id="n1" value="New" style="rounded=1;whiteSpace=wrap;html=1;" vertex="1" parent="1"><mxGeometry x="460" y="300" width="120" height="60" as="geometry"/></mxCell></root>`);
  await tools.get('diagram_set').execute({ xml: REDRAW }, { agent: { id: 's1' } });
  laterCalls.push({ callId: 'c2', xml: REDRAW });
  await P.evalJs(`window.__setAgentDiagram('c2', ${JSON.stringify(REDRAW)})`);
  await waitFor(`(document.querySelector('.dc-status')||{}).textContent === 'Updated by the agent'`, 'agent update status');
  await sleep(1500);
  assert.deepEqual((await cellsNow()).map((x) => x.id).sort(), ['a', 'b', 'e1', 'g', 'gc', 'n1', userShape].sort());
  await press('.dc-btn', 'Ask about shapes');
  await waitFor(`!!document.querySelector('.dc-stage img') && document.querySelector('.dc-stage img').naturalWidth > 0`, 'snapshot after redraw');
  g = await geo();
  await click(...centre(userShape));
  await click(...centre('n1'));
  c = await chips();
  assert.deepEqual(c.map((x) => [x.owner, x.text]), [['You', 'Ellipse, no label'], ['AI', 'New']]);
  ok('after the agent redraws, a kept user shape is still "You" and new agent shapes are "AI"', JSON.stringify(c));
  await press('.dc-btn', 'Cancel');

  // ---------------------------------------------------------------- 7. reload: owners survive in the saved state
  await open('session=s1&lang=ko&theme=dark');
  await waitFor(`window.__frameMsgs.some(function(m){ return m.event === 'load'; })`, 'editor load after reload');
  await sleep(1200);
  // the conversation still ends with the agent's c2, which was already applied: the saved diagram is shown
  const stored = JSON.parse(await P.evalJs(`localStorage.getItem('drawio-canvas.v1.s1')`));
  assert.ok(Array.isArray(stored.agentIds) && stored.agentIds.includes('n1') && !stored.agentIds.includes(userShape));
  await press('.dc-btn', '도형에 대해 묻기');
  await waitFor(`!!document.querySelector('.dc-stage img') && document.querySelector('.dc-stage img').naturalWidth > 0`, 'snapshot (ko)');
  g = await geo();
  await click(...centre(userShape));
  await click(...centre('b'));
  c = await chips();
  assert.deepEqual(c.map((x) => [x.owner, x.text]), [['나', '타원, 라벨 없음'], ['AI', 'End & done']]);
  await shot('04-ask-korean-dark.png');
  ok('owners survive a page reload (saved id list); Korean strings render', JSON.stringify(c));
  await press('.dc-btn', '취소');

  // ---------------------------------------------------------------- 8. empty diagram
  await open('session=s2&agent=0');
  await waitFor(`window.__frameMsgs.some(function(m){ return m.event === 'load'; })`, 'blank editor load');
  await sleep(800);
  await press('.dc-btn', 'Ask about shapes');
  await waitFor(`!!document.querySelector('.dc-ask-msg .dc-error')`, 'empty message');
  assert.equal(await P.evalJs(`document.querySelector('.dc-ask-msg .dc-error').textContent`), 'The diagram is empty. Draw something first.');
  ok('empty diagram shows a clear message');
  await press('.dc-btn', 'Close');

  const errors = JSON.parse(await P.evalJs('JSON.stringify(window.__errors)'));
  assert.deepEqual(errors, [], 'no page errors');
  ok('no uncaught page errors');
} catch (error) {
  exitCode = 1;
  console.error('E2E FAILED:', error && error.stack ? error.stack : error);
  try { const t = (await targets()).find((x) => x.type === 'page'); if (t) { const P2 = await attach(t); socks.push(P2.ws); writeFileSync(path.join(OUT, 'failure.png'), Buffer.from((await P2.cdp('Page.captureScreenshot', { format: 'png' })).data, 'base64')); console.error('page errors:', await P2.evalJs('JSON.stringify(window.__errors||[])')); } } catch (_) { /* best effort */ }
} finally {
  for (const s of socks) { try { s.close(); } catch (_) { /* closed */ } }
  edge.kill();
  server.close();
  await sleep(1500);
  try { rmSync(profile, { recursive: true, force: true }); } catch (_) { /* Edge may still hold files */ }
}
writeFileSync(path.join(OUT, 'results.txt'), results.join('\n') + '\n' + (exitCode ? 'FAILED' : 'ALL PASSED') + '\n');
console.log(exitCode ? 'FAILED' : `ALL PASSED (${results.length} checks). Output: ${OUT}`);
process.exit(exitCode);
