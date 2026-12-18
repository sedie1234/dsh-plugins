import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { contextAround, findQuote, normalizeWithMap } from '../lib/anchor.js';
import { htmlOutline, parseHtml, querySelectorAll, renderHtml } from '../lib/html.js';
import { applyEdits, describeSelection, renderForFrame, resolveAsset, resolveDocPath, revisionOf } from '../lib/doc.js';
import { FRAME_ROUTE, bridgeSource, createFrameHandler, createRpcHandler, createService, createState, frameCsp, registerTools } from '../index.js';

const tmp = () => mkdtempSync(path.join(os.tmpdir(), 'html-doc-'));

// ------------------------------------------------------------------ anchoring
test('findQuote picks the occurrence whose context matches, and survives re-wrapped whitespace', () => {
  const text = '설치 방법은 아래와 같다. 다음 설치 방법은 고급 사용자용이다. 마지막 설치 방법은 생략한다.';
  const second = text.indexOf('설치 방법', 10);
  const ctx = contextAround(text, second, second + 5, 10);
  const hit = findQuote(text, { quote: '설치 방법', ...ctx });
  assert.equal(hit.start, second);
  assert.equal(hit.exact, true);
  // The document is edited: text inserted before, the quote re-wrapped across a line break.
  const edited = '머리말 추가.\n' + text.replace('다음 설치 방법은', '다음 설치\n   방법은');
  const again = findQuote(edited, { quote: '설치 방법은 고급', prefix: ctx.prefix });
  assert.ok(again, 'found after re-wrap');
  assert.equal(again.exact, false);
  assert.equal(edited.slice(again.start, again.end).replace(/\s+/g, ' '), '설치 방법은 고급');
  assert.equal(findQuote(edited, { quote: '없는 문장' }), null);
});

test('normalizeWithMap maps every kept character back to the original', () => {
  const { text, map } = normalizeWithMap('  a \n\t b  c ');
  assert.equal(text, 'a b c');
  assert.deepEqual(map, [2, 3, 7, 8, 10]);
});

// ------------------------------------------------------------------ parsing
const SAMPLE = `<!doctype html>
<html><head><title>T</title><script>alert(1)</script><base href="http://evil/"></head>
<body>
<h1 id="top">제목</h1>
<p class="lead intro">첫 문단 <b>굵게</b> 끝<p>둘째 문단
<ul><li>하나<li>둘</ul>
<img src="img/a.png" onerror="steal()"><a href="javascript:alert(1)">x</a><a href="other.md">doc</a>
<iframe src="https://example.com"></iframe>
<table><tr><td>a<td>b</table>
</body></html>`;

test('parser: implied end tags, void elements, offsets', () => {
  const doc = parseHtml(SAMPLE);
  const ps = doc.elements.filter((e) => e.tag === 'p');
  assert.equal(ps.length, 2);
  assert.equal(SAMPLE.slice(ps[0].contentStart, ps[0].contentEnd), '첫 문단 <b>굵게</b> 끝');
  const lis = doc.elements.filter((e) => e.tag === 'li');
  assert.deepEqual(lis.map((l) => SAMPLE.slice(l.contentStart, l.contentEnd)), ['하나', '둘']);
  const tds = doc.elements.filter((e) => e.tag === 'td');
  assert.deepEqual(tds.map((l) => SAMPLE.slice(l.contentStart, l.contentEnd)), ['a', 'b']);
  assert.equal(doc.elements.find((e) => e.tag === 'img').end, doc.elements.find((e) => e.tag === 'img').openEnd);
});

test('selectors: id, class, nth-of-type, child and descendant', () => {
  const doc = parseHtml(SAMPLE);
  assert.equal(querySelectorAll(doc, '#top')[0].tag, 'h1');
  assert.equal(querySelectorAll(doc, 'p.lead.intro').length, 1);
  assert.equal(querySelectorAll(doc, 'body > p:nth-of-type(2)').length, 1);
  assert.equal(querySelectorAll(doc, 'ul li').length, 2);
  assert.equal(querySelectorAll(doc, 'html > body > ul > li:nth-of-type(2)').length, 1);
  assert.throws(() => querySelectorAll(doc, 'p, h1'), /not supported/);
  assert.deepEqual(htmlOutline(SAMPLE).map((h) => [h.level, h.text, h.line]), [[1, '제목', 4]]);
});

// ------------------------------------------------------------------ sanitizer
test('render removes scripts, frames, base, handlers and script URLs; tags body elements with offsets', () => {
  const out = renderHtml(SAMPLE, { offsets: true, inject: '<!--BRIDGE-->' });
  assert.ok(!/<script/i.test(out.replace('<!--BRIDGE-->', '')), 'script removed');
  assert.ok(!/<iframe/i.test(out));
  assert.ok(!/<base/i.test(out));
  assert.ok(!/onerror/i.test(out));
  assert.ok(!/javascript:/i.test(out));
  assert.ok(out.includes('href="other.md"'));
  assert.ok(out.includes('src="img/a.png"'));
  const h1 = SAMPLE.indexOf('<h1');
  assert.ok(out.includes(`<h1 id="top" data-dsh-o="${h1}">`));
  assert.ok(out.indexOf('<!--BRIDGE-->') < out.indexOf('</body>'));
  // Markup the author wrote with data-dsh-* cannot spoof offsets.
  assert.ok(!renderHtml('<p data-dsh-o="5">x</p>').includes('data-dsh-o="5"'));
});

test('markdown renders with source lines and raw HTML sanitized; frame page carries base and bridge', () => {
  const page = renderForFrame({ kind: 'markdown', text: '# 제목\n\n본문 <img src=x onerror=alert(1)>\n\n<script>bad()</script>\n', bridge: '<!--B-->', base: '/x/html-doc/f/T/' });
  assert.match(page, /<h1 data-dsh-line="1">제목<\/h1>/);
  assert.match(page, /<p data-dsh-line="3">/);
  assert.ok(!/onerror|bad\(\)/.test(page));
  assert.ok(page.includes('<base href="/x/html-doc/f/T/">'));
  assert.ok(page.includes('<!--B-->'));
  const html = renderForFrame({ kind: 'html', text: SAMPLE, bridge: '<!--B-->', base: '/x/html-doc/f/T/' });
  assert.ok(html.indexOf('<base href="/x/html-doc/f/T/">') < html.indexOf('<title>'));
});

test('bridge source inlines the anchor helpers and parses', () => {
  const src = bridgeSource();
  assert.ok(!src.includes('/*ANCHOR*/'));
  assert.ok(!/^export /m.test(src));
  assert.doesNotThrow(() => new Function(src));
});

// ------------------------------------------------------------------ patches
test('patches: find/replace, lines, element inner/outer/insert/remove, ambiguity', () => {
  const md = '# A\n\n설치는 쉽다.\n\n## B\n설치는 쉽다.\n';
  assert.throws(() => applyEdits('markdown', md, [{ find: '설치는 쉽다.', replace: 'x' }]), /occurs 2 times/);
  let r = applyEdits('markdown', md, [{ find: '설치는 쉽다.', replace: '설치는 어렵다.', occurrence: 2 }]);
  assert.equal(r.text, '# A\n\n설치는 쉽다.\n\n## B\n설치는 어렵다.\n');
  r = applyEdits('markdown', md, [{ lines: [5, 5], replace: '## 바뀐 B' }]);
  assert.equal(r.text.split('\n')[4], '## 바뀐 B');
  assert.throws(() => applyEdits('markdown', md, [{ selector: 'h1', inner_html: 'x' }]), /Markdown/);

  const html = '<body><h2 id="s">설치</h2><p>하나</p><p>둘</p></body>';
  r = applyEdits('html', html, [{ selector: '#s', inner_html: '설치 방법' }]);
  assert.equal(r.text, '<body><h2 id="s">설치 방법</h2><p>하나</p><p>둘</p></body>');
  assert.throws(() => applyEdits('html', html, [{ selector: 'p', inner_html: 'x' }]), /matches 2 elements/);
  r = applyEdits('html', html, [
    { selector: 'p', occurrence: 2, outer_html: '<p>셋</p>' },
    { selector: '#s', insert: 'after', html: '<p>추가</p>' },
    { selector: 'p:nth-of-type(1)', remove: true },
  ]);
  assert.equal(r.text, '<body><h2 id="s">설치</h2><p>하나</p><p>셋</p></body>');
  const off = html.indexOf('<p>둘');
  r = applyEdits('html', html, [{ offset: off, inner_html: '2' }]);
  assert.ok(r.text.endsWith('<p>2</p></body>'));
  assert.throws(() => applyEdits('html', html, [{ offset: 3, inner_html: '2' }]), /No element starts/);
});

// ------------------------------------------------------------------ paths
test('document paths: only html/md files; assets confined to the document folder', async () => {
  const dir = tmp();
  try {
    mkdirSync(path.join(dir, 'docs', 'img'), { recursive: true });
    writeFileSync(path.join(dir, 'docs', 'a.md'), '# a');
    writeFileSync(path.join(dir, 'docs', 'img', 'p.png'), 'png');
    writeFileSync(path.join(dir, 'secret.txt'), 'secret');
    writeFileSync(path.join(dir, 'notes.txt'), 'x');
    const file = await resolveDocPath(dir, 'docs/a.md');
    assert.ok(file.endsWith(path.join('docs', 'a.md')));
    await assert.rejects(resolveDocPath(dir, 'notes.txt'), /Only \.html/);
    await assert.rejects(resolveDocPath(dir, 'docs/none.md'), /not found/);
    assert.ok(await resolveAsset(file, 'img/p.png'));
    assert.equal(await resolveAsset(file, '../secret.txt'), null);
    assert.equal(await resolveAsset(file, '%2e%2e/secret.txt'), null);
    assert.equal(await resolveAsset(file, '/../../secret.txt'), null);
    let linked = false;
    try {
      symlinkSync(path.join(dir, 'secret.txt'), path.join(dir, 'docs', 'link.png'));
      linked = true;
    } catch {
      /* symlinks need privileges on Windows */
    }
    if (linked) assert.equal(await resolveAsset(file, 'link.png'), null, 'a symlink out of the folder is refused');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// ------------------------------------------------------------------ routes
function fakeRes() {
  const res = { statusCode: 0, headers: {}, body: null, headersSent: false };
  res.setHeader = (k, v) => (res.headers[k.toLowerCase()] = v);
  res.end = (b) => {
    res.body = b === undefined ? null : Buffer.isBuffer(b) ? b : Buffer.from(String(b));
    res.headersSent = true;
  };
  return res;
}
function fakeReq(method, url, body, headers = {}) {
  const listeners = {};
  const req = { method, url, headers: { host: '127.0.0.1:9', ...headers }, socket: {}, on: (ev, fn) => ((listeners[ev] = fn), req) };
  setTimeout(() => {
    if (body !== undefined) listeners.data?.(Buffer.from(body));
    listeners.end?.();
  }, 0);
  return req;
}

test('frame route: token required, document sanitized with CSP nonce, assets confined, docs not served raw', async () => {
  const dir = tmp();
  try {
    writeFileSync(path.join(dir, 'page.html'), '<html><head></head><body><p onclick="x()">안녕</p><script>evil()</script></body></html>');
    writeFileSync(path.join(dir, 'style.css'), 'p{color:red}');
    writeFileSync(path.join(dir, 'other.html'), '<p>raw</p>');
    const state = createState({ dataDir: path.join(dir, 'data') });
    const service = createService({ state, rootOf: async () => dir });
    const opened = await service.open('s1', 'page.html');
    assert.match(opened.frame, new RegExp('^' + FRAME_ROUTE + '/[A-Za-z0-9_-]{20,}/$'));
    const handler = createFrameHandler(state);

    let res = fakeRes();
    await handler(fakeReq('GET', opened.frame), res);
    assert.equal(res.statusCode, 200);
    const page = res.body.toString('utf8');
    const csp = res.headers['content-security-policy'];
    const nonce = /'nonce-([^']+)'/.exec(csp)[1];
    assert.ok(page.includes(`<script nonce="${nonce}"`));
    assert.equal((page.match(/<script/g) || []).length, 1, 'only the bridge script');
    assert.ok(!page.includes('onclick') && !page.includes('evil()'));
    assert.match(csp, /connect-src 'none'/);
    assert.match(csp, /form-action 'none'/);

    res = fakeRes();
    await handler(fakeReq('GET', opened.frame + 'style.css'), res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.headers['content-type'], 'text/css; charset=utf-8');

    for (const bad of ['../' + path.basename(dir) + '/style.css', 'other.html', '..%2Fx.css']) {
      res = fakeRes();
      await handler(fakeReq('GET', opened.frame + bad), res);
      assert.ok([403, 404].includes(res.statusCode), `${bad} -> ${res.statusCode}`);
    }
    res = fakeRes();
    await handler(fakeReq('GET', FRAME_ROUTE + '/not-a-token/'), res);
    assert.equal(res.statusCode, 404);
    assert.match(frameCsp('http://127.0.0.1:9', 'N'), /frame-ancestors 'self' http:\/\/127\.0\.0\.1:9/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('rpc: owner and header required; select returns chip and context with source line', async () => {
  const dir = tmp();
  try {
    writeFileSync(path.join(dir, 'g.md'), '# 안내\n\n설치는 쉽다.\n');
    const state = createState({ dataDir: path.join(dir, 'data') });
    const service = createService({ state, rootOf: async () => dir });
    const rpc = createRpcHandler(service);
    const call = async (body, peer, headers) => {
      const res = fakeRes();
      await rpc(fakeReq('POST', '/x/html-doc/rpc', JSON.stringify(body), { 'content-type': 'application/json', ...headers }), res, peer);
      return { status: res.statusCode, body: JSON.parse(res.body.toString('utf8')) };
    };
    const owner = { principal: { kind: 'owner' } };
    assert.equal((await call({ method: 'open', args: { sessionId: 's', path: 'g.md' } }, undefined, { 'x-dsh-html-doc': '1' })).status, 403);
    assert.equal((await call({ method: 'open', args: { sessionId: 's', path: 'g.md' } }, owner, {})).status, 403);
    const opened = await call({ method: 'open', args: { sessionId: 's', path: 'g.md' } }, owner, { 'x-dsh-html-doc': '1' });
    assert.equal(opened.body.ok, true);
    assert.equal(opened.body.value.kind, 'markdown');
    const sel = await call({ method: 'select', args: { sessionId: 's', path: 'g.md', sel: { kind: 'text', quote: '설치는', prefix: '', suffix: ' 쉽다.', line: 3 } } }, owner, { 'x-dsh-html-doc': '1' });
    assert.equal(sel.body.value.chip, '"설치는"');
    const ctxJson = JSON.parse(sel.body.value.context);
    assert.equal(ctxJson.type, 'doc_selection');
    assert.equal(ctxJson.where, 'source line 3');
    assert.equal(ctxJson.found_in_source, true);
    assert.equal(ctxJson.file, 'g.md');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// ------------------------------------------------------------------ tools
test('tools: doc_get, doc_patch with revision refusal, notes resolve', async () => {
  const dir = tmp();
  try {
    const file = path.join(dir, 'p.html');
    writeFileSync(file, '<body><h2 id="i">설치</h2><p>본문</p></body>');
    const state = createState({ dataDir: path.join(dir, 'data') });
    const service = createService({ state, rootOf: async () => dir });
    const tools = new Map();
    registerTools({ effect: (fn) => fn(), tools: { register: (d) => (tools.set(d.name, d), () => {}) } }, service, state);
    assert.deepEqual([...tools.keys()].sort(), ['doc_get', 'doc_get_selection', 'doc_note_resolve', 'doc_notes_get', 'doc_open', 'doc_patch']);
    const exec = { agent: { id: 'sess' } };
    const opened = await tools.get('doc_open').execute({ path: 'p.html' }, exec);
    assert.equal(opened.kind, 'html');
    const got = await tools.get('doc_get').execute({ view: 'outline' }, exec);
    assert.match(got.text, /- 설치 \(line 1\)/);
    const rev = got.revision;
    assert.equal(rev, revisionOf(readFileSync(file, 'utf8')));

    // The user edits the file in between: the patch is refused.
    writeFileSync(file, '<body><h2 id="i">설치</h2><p>본문 수정</p></body>');
    await assert.rejects(tools.get('doc_patch').execute({ base_revision: rev, edits: [{ selector: '#i', inner_html: '설치 방법' }] }, exec), /changed since revision/);
    assert.equal(readFileSync(file, 'utf8'), '<body><h2 id="i">설치</h2><p>본문 수정</p></body>', 'file untouched');

    const fresh = (await tools.get('doc_get').execute({}, exec)).revision;
    const patched = await tools.get('doc_patch').execute({ base_revision: fresh, edits: [{ selector: '#i', inner_html: '설치 방법' }] }, exec);
    assert.equal(readFileSync(file, 'utf8'), '<body><h2 id="i">설치 방법</h2><p>본문 수정</p></body>');
    assert.notEqual(patched.revision, fresh);
    const reopened = await service.open('sess', 'p.html');
    assert.equal(reopened.flash, '설치 방법', 'the tab flashes the change');

    await service.saveNotes('sess', 'p.html', [{ id: 1, kind: 'memo', quote: '본문', text: '더 자세히' }]);
    assert.match((await tools.get('doc_notes_get').execute({}, exec)).text, /#1 \[memo, open\]/);
    await tools.get('doc_note_resolve').execute({ ids: [1, 9], reply: '보강함' }, exec);
    const notes = await tools.get('doc_notes_get').execute({}, exec);
    assert.match(notes.text, /#1 \[memo, resolved\]/);
    assert.match(notes.text, /your reply: 보강함/);

    await service.select('sess', 'p.html', { kind: 'element', path: 'body > h2#i', tag: 'h2', text: '설치 방법', offset: 6, outer: '<h2>rendered</h2>' });
    const s = await tools.get('doc_get_selection').execute({}, exec);
    assert.match(s.text, /"selection": "element"/);
    assert.match(s.text, /<h2 id=\\"i\\">설치 방법<\/h2>/, 'element HTML comes from the source');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('describeSelection: area lists the elements with source lines', () => {
  const text = '<body>\n<p>a</p>\n<p>b</p>\n</body>';
  const out = JSON.parse(describeSelection({ file: 'x.html', kind: 'html', text, revision: 'r' }, { kind: 'area', rect: { x: 1, y: 2, w: 3, h: 4 }, elements: [{ path: 'body > p:nth-of-type(2)', tag: 'p', text: 'b', offset: text.indexOf('<p>b') }] }));
  assert.equal(out.elements[0].where, `source line 3 (element offset ${text.indexOf('<p>b')})`);
});
