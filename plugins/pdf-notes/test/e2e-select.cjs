// Headless-Edge check of Select text mode: real client.js, stand-in DSH services, a real PDF.
// Run: node test/e2e-select.cjs <pdf> [outDir]    Needs Microsoft Edge, internet (React, pdf.js CDN),
// and playwright-core resolvable from NODE_PATH or a nearby node_modules.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright-core');

const PDF = path.resolve(process.argv[2] || 'test.pdf');
const OUT = process.argv[3] || path.join(require('node:os').tmpdir(), 'pdf-notes-e2e');
fs.mkdirSync(OUT, { recursive: true });
const CLIENT = path.join(__dirname, '..', 'client.js');

const page = `<!doctype html><meta charset="utf-8"><title>pdf-notes e2e</title>
<style>
:root{--dsw-alias-bg-base:#fff;--dsw-alias-bg-layer-1:#f6f7f9;--dsw-alias-bg-layer-2:#eceef2;--dsw-alias-border-l1:#e3e5ea;--dsw-alias-label-primary:#1b1c1f;--dsw-alias-label-secondary:#6b6f78}
html,body{margin:0;height:100%;font-family:system-ui,sans-serif}
/* Like DSH's shell: app chrome is not selectable unless a component opts in. */
body.noselect{-webkit-user-select:none;user-select:none}
#panel{position:absolute;right:0;top:0;bottom:0;width:900px}
</style>
<div id="panel"></div>
<script src="https://unpkg.com/react@18.3.1/umd/react.production.min.js"></script>
<script src="https://unpkg.com/react-dom@18.3.1/umd/react-dom.production.min.js"></script>
<script>
window.__errors = [];
addEventListener('error', (e) => __errors.push(String(e.message)));
addEventListener('unhandledrejection', (e) => __errors.push('rejection: ' + String(e.reason && e.reason.message || e.reason)));
window.__published = [];
window.__dshPanelContext = { version: 1, publish: (sid, panel, entry) => __published.push({ sid, panel, entry }), suppress() {}, wantsImages: () => true };
window.__ModuleLoader__ = { load(def) { window.__def = def; } };
if (new URLSearchParams(location.search).get('noselect') === '1') document.body.classList.add('noselect');
</script>
<script src="/client.js"></script>
<script>
(function () {
  const plugin = __def.factory((name) => { if (name !== 'react') throw new Error('require ' + name); return React; });
  const dicts = {}; const slots = {};
  window.__prompts = []; window.__syncs = [];
  const ctx = {
    effect: (fn) => fn(), get: (n) => (n === 'sidebarRight' ? { openTab() {}, openResource() {} } : null),
    locale: { register: (ns, id, d) => { dicts[id] = d; return () => {}; }, bind: () => (k, v) => String((dicts.en || {})[k] ?? k).replace(/\\{(\\w+)\\}/g, (w, n) => (v && n in v ? v[n] : w)) },
    sidebarRightTabs: { register: () => () => {} },
    slots: { inject: (name, fn) => fn(), register: (o, C) => { (slots[o.name] ||= {})[o.key || o.id] = C; } },
    remote: {
      workspaceFiles: { readBytes: async () => { const r = await fetch('/file.pdf'); const b = new Uint8Array(await r.arrayBuffer()); return { ok: true, value: { data: b, eof: true } }; } },
      commands: { execute: async (sid, line) => { __syncs.push(line); return { ok: true, value: { result: { kind: 'success', text: 'ok' } } }; } },
      session: { prompt: async (req) => { __prompts.push(req); return { ok: true, value: {} }; } },
    },
  };
  plugin.apply(ctx);
  const tabs = slots['sidebar.right.pane.tab'];
  const FileTab = Object.entries(tabs).find(([k]) => /file/i.test(k) && !/^@local\\/pdf-notes$/.test(k))[1];
  const address = 'dsh-resource://file/session/s1/report.pdf';
  const useChat = (sel) => sel({ legacy: { nodes: [] } });
  ReactDOM.createRoot(document.getElementById('panel')).render(React.createElement(FileTab, { sessionId: 's1', useChat, useTabInfo: () => ({ tab: { contentId: address } }) }));
})();
</script>`;

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/client.js') { res.setHeader('content-type', 'text/javascript; charset=utf-8'); return res.end(fs.readFileSync(CLIENT)); }
  if (u.pathname === '/file.pdf') { res.setHeader('content-type', 'application/pdf'); return res.end(fs.readFileSync(PDF)); }
  res.setHeader('content-type', 'text/html; charset=utf-8'); res.end(page);
});

const results = [];
const check = (name, cond, detail) => { results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`); console.log(cond ? 'PASS' : 'FAIL', name, detail || ''); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch({ channel: 'msedge' });
  const noselect = process.env.NOSELECT === '1';
  const pg = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
  pg.on('pageerror', (e) => console.log('pageerror', e.message.slice(0, 300)));
  await pg.goto(base + (noselect ? '?noselect=1' : ''));
  await pg.waitForSelector('[data-pdf-page="1"] canvas', { timeout: 30000 });
  await sleep(1500);
  // Select text mode
  await pg.getByRole('button', { name: 'Select text' }).click();
  await pg.waitForSelector('[data-pdf-page="1"] .textLayer span', { state: 'attached', timeout: 20000 });
  await sleep(500);

  // ---- 1. text layer
  const layer = await pg.evaluate(() => {
    const l = document.querySelector('[data-pdf-page="1"] .textLayer');
    const spans = [...l.querySelectorAll('span:not(.markedContent)')].filter((s) => s.textContent.trim());
    const cs = getComputedStyle(l); const sp = spans[0] ? getComputedStyle(spans[0]) : {};
    const r = spans[0] ? spans[0].getBoundingClientRect() : {};
    return { n: spans.length, texts: spans.slice(0, 6).map((s) => s.textContent), display: cs.display, z: cs.zIndex, layerUS: cs.userSelect, spanUS: sp.userSelect, spanFont: sp.fontSize, spanPE: sp.pointerEvents, w: r.width, h: r.height };
  });
  check('1 textLayer rendered with spans', layer.n > 0, JSON.stringify(layer));
  // ---- 2/3. styles and hit-test at the first Korean span
  const target = await pg.evaluate(() => {
    const spans = [...document.querySelectorAll('[data-pdf-page="1"] .textLayer span:not(.markedContent)')].filter((s) => /[가-힣]/.test(s.textContent));
    const pick = spans.find((s) => /매출/.test(s.textContent)) || spans[0];
    const r = pick.getBoundingClientRect();
    const hitStart = document.elementFromPoint(r.left + 2, r.top + r.height / 2);
    const ov = document.querySelector('[data-pdf-page="1"] .pn-overlay'); const ocs = getComputedStyle(ov);
    return { text: pick.textContent, x0: r.left + 1, x1: r.right - 1, y: r.top + r.height / 2, hit: hitStart ? hitStart.className + '|' + hitStart.tagName : null, overlayPE: ocs.pointerEvents, overlayZ: ocs.zIndex, bodyUS: getComputedStyle(document.body).userSelect };
  });
  check('2 user-select on text spans allows selection', layer.spanUS !== 'none', 'span user-select=' + layer.spanUS + ', body=' + target.bodyUS);
  check('3 overlay does not intercept (elementFromPoint hits text)', /SPAN/.test(String(target.hit)), JSON.stringify({ hit: target.hit, overlayPE: target.overlayPE, overlayZ: target.overlayZ }));
  // ---- 4/5. real mouse drag
  await pg.mouse.move(target.x0, target.y);
  await pg.mouse.down();
  await pg.mouse.move((target.x0 + target.x1) / 2, target.y, { steps: 6 });
  await pg.mouse.move(target.x1, target.y, { steps: 6 });
  await pg.mouse.up();
  await sleep(400);
  const sel = await pg.evaluate(() => String(getSelection()));
  check('4 drag selects text (window.getSelection)', sel.length > 0, JSON.stringify(sel));
  check('5 Korean text extracted', /[가-힣]/.test(sel) && target.text.includes(sel.trim().slice(0, 2)), JSON.stringify({ sel, span: target.text }));
  const pill = await pg.locator('.pn-pill').count();
  check('4b selection pill appears', pill === 1);
  const pub = await pg.evaluate(() => __published.filter((p) => p.entry).slice(-1)[0]);
  const ctxObj = pub ? JSON.parse(pub.entry.context) : null;
  check('6a Panel context publish has page, rect, Korean quote', !!(ctxObj && ctxObj.page === 1 && ctxObj.rect && /[가-힣]/.test(ctxObj.text || '')), pub ? pub.entry.chip + ' | ' + pub.entry.context.slice(0, 220) : 'none');
  await pg.screenshot({ path: path.join(OUT, '1-selected-100.png') });

  // ---- 7a. a pending selection (not yet a note) survives zoom: highlight and pill follow the words
  const pendingAt = async () => pg.evaluate(() => {
    const hl = document.querySelector('[data-pdf-page="1"] .pn-hl-pending');
    const s = [...document.querySelectorAll('[data-pdf-page="1"] .textLayer span:not(.markedContent)')].find((x) => /매출/.test(x.textContent));
    const pill = document.querySelector('.pn-pill');
    if (!hl || !s || !pill) return { hl: !!hl, span: !!s, pill: !!pill };
    const h = hl.getBoundingClientRect(); const r = s.getBoundingClientRect(); const p = pill.getBoundingClientRect();
    return { dy: +((h.top + h.bottom) / 2 - (r.top + r.bottom) / 2).toFixed(1), pillBelow: +(p.top - r.bottom).toFixed(1), pillRightGap: +(r.right - p.right).toFixed(1) };
  });
  const zin = pg.getByRole('button', { name: 'Zoom in' });
  await zin.click(); await zin.click();
  await sleep(1800);
  const pend = await pendingAt();
  const pubAfterZoom = await pg.evaluate(() => __published.filter((p) => p.panel === 'pdf').slice(-1)[0]);
  check('7a pending selection follows zoom (highlight on the words, pill under them, chip kept)',
    pend.dy !== undefined && Math.abs(pend.dy) < 6 && pend.pillBelow > -2 && pend.pillBelow < 30 && Math.abs(pend.pillRightGap) < 40 && !!(pubAfterZoom && pubAfterZoom.entry),
    JSON.stringify(pend));
  await pg.getByRole('button', { name: /^\d+%$/ }).click(); // back to 100%
  await sleep(1500);

  // ---- add note and ask agent
  await pg.locator('.pn-pill button').click();
  await sleep(600);
  const draftRects = await pg.evaluate(() => [...document.querySelectorAll('[data-pdf-page="1"] .pn-hl-draft')].map((e) => e.getAttribute('style')));
  check('6b draft highlight drawn for the selection', draftRects.length > 0, draftRects[0]);
  await pg.locator('.pn-card-draft textarea').fill('이 문장에서 목표 대비 달성률은?');
  await pg.getByRole('button', { name: 'Ask agent' }).click();
  await sleep(1500);
  const prompt = await pg.evaluate(() => __prompts.slice(-1)[0]);
  const ptext = prompt ? prompt.content.find((p) => p.type === 'text').text : '';
  check('6c Ask agent prompt carries the exact Korean quote', ptext.includes(sel.trim()), ptext.slice(0, 260).replace(/\n/g, ' / '));

  // ---- 7. zoom: the saved highlight stays on the same words
  const overlap = async () => pg.evaluate(() => {
    const hl = document.querySelector('[data-pdf-page="1"] .pn-hl'); if (!hl) return null;
    const h = hl.getBoundingClientRect();
    const spans = [...document.querySelectorAll('[data-pdf-page="1"] .textLayer span:not(.markedContent)')].filter((s) => /매출/.test(s.textContent));
    const s = spans[0] && spans[0].getBoundingClientRect();
    const pr = document.querySelector('[data-pdf-page="1"]').getBoundingClientRect();
    const rel = { x: (h.left - pr.left) / pr.width, y: (h.top - pr.top) / pr.height };
    if (!s) return { rel, span: null };
    const ix = Math.max(0, Math.min(h.right, s.right) - Math.max(h.left, s.left)); const iy = Math.max(0, Math.min(h.bottom, s.bottom) - Math.max(h.top, s.top));
    return { rel, cover: +((ix * iy) / (h.width * h.height)).toFixed(2), dy: +((h.top + h.bottom) / 2 - (s.top + s.bottom) / 2).toFixed(1) };
  });
  const z100 = await overlap();
  const zoomIn = pg.getByRole('button', { name: 'Zoom in' });
  for (let i = 0; i < 3; i++) await zoomIn.click(); // 160%
  await sleep(1800);
  const z160 = await overlap();
  await pg.screenshot({ path: path.join(OUT, '2-zoom-160.png') });
  const zoomOut = pg.getByRole('button', { name: 'Zoom out' });
  for (let i = 0; i < 6; i++) await zoomOut.click(); // 40%..? clamp at 0.4
  await sleep(1800);
  const z40 = await overlap();
  await pg.screenshot({ path: path.join(OUT, '3-zoom-small.png') });
  const okZoom = (o) => o && o.cover >= 0.5 && Math.abs(o.dy) < 6;
  check('7 highlight stays on the selected words after zoom', okZoom(z100) && okZoom(z160) && okZoom(z40) && Math.abs(z100.rel.x - z160.rel.x) < 0.01 && Math.abs(z100.rel.y - z40.rel.y) < 0.01, JSON.stringify({ z100, z160, z40 }));

  // ---- select again at another zoom level (drag still works after re-render)
  await pg.getByRole('button', { name: /^\d+%$/ }).click(); // back to 100%
  for (let i = 0; i < 2; i++) await zoomIn.click(); // 140%
  await sleep(1800);
  const t2 = await pg.evaluate(() => {
    const s = [...document.querySelectorAll('[data-pdf-page="1"] .textLayer span:not(.markedContent)')].find((x) => /영업이익률/.test(x.textContent));
    s.scrollIntoView({ block: 'center' }); const r = s.getBoundingClientRect(); return { x0: r.left + 1, x1: r.right - 1, y: r.top + r.height / 2, text: s.textContent };
  });
  await sleep(300);
  await pg.mouse.move(t2.x0, t2.y); await pg.mouse.down(); await pg.mouse.move(t2.x1, t2.y, { steps: 10 }); await pg.mouse.up();
  await sleep(400);
  const sel2 = await pg.evaluate(() => String(getSelection()));
  const pub2 = await pg.evaluate(() => __published.filter((p) => p.entry).slice(-1)[0]);
  check('7b drag selection works after zoom (140%)', /영업이익률/.test(sel2) && pub2 && /영업이익률/.test(pub2.entry.context), JSON.stringify(sel2));

  // ---- Mark area still works
  await pg.getByRole('button', { name: 'Mark area' }).click();
  await sleep(500);
  const box = await pg.evaluate(() => { const r = document.querySelector('[data-pdf-page="1"]').getBoundingClientRect(); return { x: r.left + r.width * 0.1, y: r.top + r.height * 0.1, w: r.width * 0.5, h: r.height * 0.15 }; });
  await pg.mouse.move(box.x, box.y); await pg.mouse.down(); await pg.mouse.move(box.x + box.w, box.y + box.h, { steps: 8 }); await pg.mouse.up();
  await sleep(800);
  const areaDraft = await pg.locator('.pn-card-draft').count();
  check('regression: Mark area drag still creates a draft', areaDraft === 1);
  const notesRendered = await pg.locator('[data-pdf-page="1"] .pn-hl, [data-pdf-page="1"] .pn-rect').count();
  check('regression: existing notes still render', notesRendered > 0, String(notesRendered));

  const errs = await pg.evaluate(() => __errors);
  check('no page errors', errs.length === 0, JSON.stringify(errs).slice(0, 300));
  fs.writeFileSync(path.join(OUT, 'results.txt'), results.join('\n'));
  await browser.close();
  server.close();
  process.exit(results.some((r) => r.startsWith('FAIL')) ? 1 : 0);
})().catch(async (e) => { console.error(e); process.exit(2); });
