// Tests of the Host half: diagram.js (pure) and index.js (tools and the share command, with a fake ctx).
// Run: node test/host.test.mjs   (or the DSH runtime with ELECTRON_RUN_AS_NODE=1)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deflateRawSync } from 'node:zlib';
import { PEN_COLOR, analyse, boxOf, cleanMark, endsOf, kindOf, markUserCells, parseXml, plainText, readCells, userSet } from '../diagram.js';
import { apply, readShare } from '../index.js';

const fixture = (name) => readFileSync(new URL('./fixtures/' + name, import.meta.url), 'utf8');
const AGENT = fixture('agent.xml'); // exported by embed.diagrams.net after loading the agent's diagram
const MIXED = fixture('mixed.xml'); // the same editor after the user inserted two shapes

const wrap = (body) => `<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>${body}</root></mxGraphModel>`;
const BASE = wrap(
  '<mxCell id="a" value="Start" style="rounded=1;whiteSpace=wrap;html=1;" vertex="1" parent="1"><mxGeometry x="40" y="40" width="120" height="60" as="geometry"/></mxCell>' +
    '<mxCell id="b" value="End &amp;amp; &lt;b&gt;done&lt;/b&gt;" style="rounded=1;whiteSpace=wrap;html=1;" vertex="1" parent="1"><mxGeometry x="300" y="160" width="120" height="60" as="geometry"/></mxCell>' +
    '<mxCell id="g" value="Group" style="swimlane;html=1;" vertex="1" parent="1"><mxGeometry x="40" y="260" width="240" height="140" as="geometry"/></mxCell>' +
    '<mxCell id="gc" value="Child" style="ellipse;html=1;" vertex="1" parent="g"><mxGeometry x="30" y="50" width="100" height="60" as="geometry"/></mxCell>' +
    '<mxCell id="gcc" value="Deep" style="html=1;" vertex="1" parent="gc"><mxGeometry x="5" y="6" width="20" height="10" as="geometry"/></mxCell>' +
    '<mxCell id="e1" value="go" style="edgeStyle=orthogonalEdgeStyle;endArrow=classic;html=1;" edge="1" parent="1" source="a" target="b"><mxGeometry relative="1" as="geometry"/></mxCell>',
);
const pen = `strokeColor=${PEN_COLOR};fontColor=${PEN_COLOR};fillColor=none;`;
const EDITED = wrap(
  '<mxCell id="a" value="Begin" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#ffe6cc;" vertex="1" parent="1"><mxGeometry x="60" y="40" width="120" height="60" as="geometry"/></mxCell>' +
    '<mxCell id="b" value="End &amp;amp; &lt;b&gt;done&lt;/b&gt;" style="rounded=1;whiteSpace=wrap;html=1;" vertex="1" parent="1"><mxGeometry x="300" y="160" width="120" height="60" as="geometry"/></mxCell>' +
    '<mxCell id="g" value="Group" style="swimlane;html=1;" vertex="1" parent="1"><mxGeometry x="40" y="260" width="240" height="140" as="geometry"/></mxCell>' +
    '<mxCell id="gc" value="Child" style="ellipse;html=1;" vertex="1" parent="g"><mxGeometry x="30" y="50" width="100" height="60" as="geometry"/></mxCell>' +
    // user: a circle around "End", an arrow pointing at the child, a note, and a pasted copy without the pen colour
    `<mxCell id="u1" value="" style="ellipse;whiteSpace=wrap;html=1;${pen}" vertex="1" parent="1"><mxGeometry x="280" y="140" width="160" height="100" as="geometry"/></mxCell>` +
    `<mxCell id="u2" value="" style="endArrow=classic;html=1;${pen}" edge="1" parent="1"><mxGeometry relative="1" as="geometry"><mxPoint x="400" y="420" as="sourcePoint"/><mxPoint x="120" y="340" as="targetPoint"/></mxGeometry></mxCell>` +
    `<mxCell id="u3" value="why &lt;i&gt;this&lt;/i&gt;?" style="text;html=1;${pen}" vertex="1" parent="1"><mxGeometry x="460" y="150" width="80" height="30" as="geometry"/></mxCell>` +
    '<mxCell id="u4" value="copy" style="rounded=1;whiteSpace=wrap;html=1;" vertex="1" parent="1"><mxGeometry x="600" y="40" width="120" height="60" as="geometry"/></mxCell>',
);

test('parseXml reads attributes, entities and quoted ">"', () => {
  const doc = parseXml('<?xml version="1.0"?><!-- c --><a x="1 &gt; 0" y=\'&quot;q&quot; > &#65;&#x42;\'><b/><c k="v">t &amp; u</c></a>', new Set(['c']));
  const a = doc.children[0];
  assert.equal(a.tag, 'a');
  assert.equal(a.attrs.x, '1 > 0');
  assert.equal(a.attrs.y, '"q" > AB');
  assert.deepEqual(a.children.map((c) => c.tag), ['b', 'c']);
  assert.equal(a.children[1].text, 't &amp; u');
  assert.ok(a.children[1].spans.k);
});

test('readCells: ids, labels, nested parents give absolute boxes', () => {
  const { cells } = readCells(BASE);
  assert.deepEqual([...cells.keys()], ['0', '1', 'a', 'b', 'g', 'gc', 'gcc', 'e1']);
  assert.equal(plainText(cells.get('b').value), 'End & done');
  assert.deepEqual(boxOf(cells, cells.get('a')), { x: 40, y: 40, w: 120, h: 60 });
  assert.deepEqual(boxOf(cells, cells.get('gc')), { x: 70, y: 310, w: 100, h: 60 });
  assert.deepEqual(boxOf(cells, cells.get('gcc')), { x: 75, y: 316, w: 20, h: 10 });
  assert.equal(boxOf(cells, cells.get('e1')), null);
  assert.equal(kindOf(cells.get('gc')), 'ellipse');
  assert.equal(kindOf(cells.get('g')), 'container');
  assert.equal(kindOf(cells.get('e1')), 'arrow');
  const ends = endsOf(cells, cells.get('e1'));
  assert.equal(ends.source.cell.id, 'a');
  assert.equal(ends.target.cell.id, 'b');
});

test('readCells: the mxfile the editor really sends (attributes in another order, pages)', () => {
  const { cells, pages } = readCells(AGENT);
  assert.equal(pages.length, 1);
  assert.equal(pages[0].size, cells.size);
  assert.deepEqual(boxOf(cells, cells.get('gc')), { x: 70, y: 310, w: 100, h: 60 });
  assert.equal(plainText(cells.get('b').value), 'End & done');
  assert.deepEqual(cells.get('e2').sourcePoint, { x: 450, y: 300 });
  assert.deepEqual(cells.get('e2').targetPoint, { x: 560, y: 380 });
});

test('readCells: UserObject wrapper carries the id and label', () => {
  const { cells } = readCells(wrap('<UserObject label="Wrapped" id="w1" link="x"><mxCell style="rounded=0;" vertex="1" parent="1"><mxGeometry x="1" y="2" width="3" height="4" as="geometry"/></mxCell></UserObject>'));
  assert.equal(cells.get('w1').value, 'Wrapped');
  assert.deepEqual(boxOf(cells, cells.get('w1')), { x: 1, y: 2, w: 3, h: 4 });
});

test('userSet: the Client list wins; without it the pen colour and the baseline decide', () => {
  const { cells } = readCells(EDITED);
  const base = readCells(BASE).cells;
  assert.deepEqual([...userSet(cells, ['u1', 'u2', 'u3', 'u4'], base)].sort(), ['u1', 'u2', 'u3', 'u4']);
  assert.deepEqual([...userSet(cells, ['u4'], base)].sort(), ['u4'], 'a listed id is enough; colour alone is not used when a list was sent');
  assert.deepEqual([...userSet(cells, undefined, base)].sort(), ['u1', 'u2', 'u3', 'u4'], 'not in the baseline or pen coloured');
  assert.deepEqual([...userSet(cells, undefined, null)].sort(), ['u1', 'u2', 'u3'], 'pen colour only');
  // real editor output: the two shapes the user inserted carry the pen colour
  const mixed = readCells(MIXED).cells;
  const found = [...userSet(mixed, undefined, null)];
  assert.equal(found.length, 2);
  assert.ok(found.every((id) => id !== 'a' && id !== 'b'));
});

test('markUserCells writes byUser=1 into the style and nothing else', () => {
  const { cells } = readCells(EDITED);
  const out = markUserCells(EDITED, cells, ['u1', 'u4', 'missing']);
  const again = readCells(out).cells;
  assert.equal(again.get('u1').styleMap.byUser, '1');
  assert.equal(again.get('u4').styleMap.byUser, '1');
  assert.equal(again.get('u2').styleMap.byUser, undefined);
  assert.equal(again.get('a').style, cells.get('a').style);
  assert.equal(again.get('u1').styleMap.strokeColor, PEN_COLOR);
  assert.equal(markUserCells(out, again, ['u1', 'u4']), out, 'marking twice changes nothing');
  // a cell without a style attribute gets one
  const bare = wrap('<mxCell id="n" vertex="1" parent="1"><mxGeometry width="10" height="10" as="geometry"/></mxCell>');
  const marked = markUserCells(bare, readCells(bare).cells, ['n']);
  assert.equal(readCells(marked).cells.get('n').styleMap.byUser, '1');
  assert.equal(readCells(marked).cells.get('n').vertex, true);
});

test('analyse: user-drawn shapes, what they point at, and changed agent shapes', () => {
  const r = analyse(EDITED, { userIds: ['u1', 'u2', 'u3', 'u4'], baselineXml: BASE });
  assert.equal(r.users, 4);
  assert.match(r.text, /User-drawn shapes \(4\)/);
  assert.match(r.text, /- u1 \[ellipse\] at \(280,140\) size 160x100 — encloses b "End & done"/);
  assert.match(r.text, /- u2 \[arrow\] from \(400,420\) to \(120,340\) on gc "Child"/);
  assert.match(r.text, /- u3 \[text\] "why this\?" at \(460,150\)/);
  assert.match(r.text, /- u4 \[rectangle\] "copy"/);
  assert.match(r.text, /Your shapes the user changed \(3\):/);
  assert.match(r.text, /- a "Begin": label "Start" → "Begin"; moved \(40,40\) → \(60,40\); style changed \(fillColor\)/);
  assert.match(r.text, /- gcc "Deep": deleted/);
  assert.match(r.text, /- e1 "go": deleted/);
  assert.doesNotMatch(r.text, /- b "End/);
  assert.equal(r.changed, 3);
});

test('analyse: no baseline, no user shapes, and the marked selection', () => {
  const plain = analyse(BASE, { userIds: [] });
  assert.match(plain.text, /^No user-drawn shapes\.$/);
  const mark = cleanMark({ kind: 'request', ids: ['a', 'zz', 5], areaIds: ['gc'], area: { x: 10.4, y: 20.6, w: 300, h: 200 } });
  assert.deepEqual(mark, { kind: 'request', ids: ['a', 'zz'], areaIds: ['gc'], area: { x: 10, y: 21, w: 300, h: 200 } });
  const r = analyse(BASE, { userIds: [], mark });
  assert.match(r.text, /Last marked selection \(request\): shapes a "Start"; area x=10 y=21 width=300 height=200 containing gc "Child"\./);
  assert.equal(cleanMark({ kind: 'question', ids: [], area: null }), null);
  assert.equal(cleanMark({ area: { x: 'a', y: 1, w: 1, h: 1 } }), null);
});

test('readShare accepts the old plain form and the JSON form', () => {
  assert.deepEqual(readShare(encodeURIComponent(BASE)), { xml: BASE });
  const share = readShare(encodeURIComponent(JSON.stringify({ xml: BASE, userIds: ['u1', 7], base: 'x', mark: { ids: ['a'] } })));
  assert.equal(share.xml, BASE);
  assert.deepEqual(share.userIds, ['u1']);
  assert.equal(share.base, 'x');
  assert.deepEqual(share.mark, { kind: 'question', ids: ['a'], areaIds: [], area: null });
  assert.throws(() => readShare(encodeURIComponent('{"nope":1}')));
});

// ---- index.js with a fake ctx ----
function boot() {
  const tools = new Map();
  const commands = new Map();
  const ctx = {
    webServer: { register: () => () => {} }, effect: (fn) => fn(),
    tools: { register: (def) => (tools.set(def.name, def), () => tools.delete(def.name)) },
    commands: { register: (def) => (commands.set(def.name, def), () => commands.delete(def.name)) },
  };
  apply(ctx);
  const text = (name, value) => tools.get(name).output.render({}, value).map((b) => b.text).join('\n');
  return {
    tools,
    commands,
    set: async (id, xml) => tools.get('diagram_set').execute({ xml }, { agent: { id } }),
    get: async (id) => text('diagram_get', await tools.get('diagram_get').execute({}, { agent: { id } })),
    sync: (id, arg) => commands.get('diagram-sync').handler({ rawInput: '/diagram-sync ' + arg, agent: { id } }),
  };
}

test('tools: diagram_set, share with user ids, diagram_get reports and marks', async () => {
  const host = boot();
  assert.deepEqual([...host.tools.keys()], ['diagram_set', 'diagram_patch', 'diagram_get_selection', 'diagram_get']);
  await assert.rejects(host.get('s1'), /No diagram yet/);
  await assert.rejects(host.set('s1', '<nope/>'), /Expected draw\.io XML/);
  const r = await host.set('s1', BASE);
  assert.equal(r.shapes, 5);
  assert.equal(r.connectors, 1);
  assert.match(await host.get('s1'), /drawn by you; 5 shapes, 1 connectors\)\.\nNo user-drawn shapes\.\nXML:\n<mxGraphModel>/);

  const result = host.sync('s1', encodeURIComponent(JSON.stringify({ xml: EDITED, userIds: ['u1', 'u2', 'u3', 'u4'], mark: { kind: 'question', ids: ['b'], areaIds: [], area: null } })));
  assert.equal(result.kind, 'success');
  assert.match(result.text, /4 drawn by you/);
  const out = await host.get('s1');
  assert.match(out, /edited by the user/);
  assert.match(out, /User-drawn shapes \(4\)/);
  assert.match(out, /Your shapes the user changed \(3\)/);
  assert.match(out, /Last marked selection \(question\): shapes b "End & done"\./);
  const xml = out.slice(out.indexOf('XML:\n') + 5);
  const cells = readCells(xml).cells;
  for (const id of ['u1', 'u2', 'u3', 'u4']) assert.equal(cells.get(id).styleMap.byUser, '1', id);
  assert.equal(cells.get('a').styleMap.byUser, undefined);
  assert.equal(readCells(xml).cells.get('u3').value, 'why <i>this</i>?');

  // the agent redraws and keeps one user shape: it stays the user's, by mark and by id
  const redraw = wrap(
    '<mxCell id="a" value="Begin" style="rounded=1;html=1;" vertex="1" parent="1"><mxGeometry x="60" y="40" width="120" height="60" as="geometry"/></mxCell>' +
      `<mxCell id="u1" value="" style="ellipse;html=1;byUser=1;" vertex="1" parent="1"><mxGeometry x="280" y="140" width="160" height="100" as="geometry"/></mxCell>` +
      '<mxCell id="u4" value="copy" style="rounded=1;html=1;" vertex="1" parent="1"><mxGeometry x="600" y="40" width="120" height="60" as="geometry"/></mxCell>',
  );
  await host.set('s1', redraw);
  const after = await host.get('s1');
  assert.match(after, /drawn by you/);
  assert.match(after, /User-drawn shapes \(2\)/);
  assert.match(after, /- u1 \[ellipse\]/);
  assert.match(after, /- u4 \[rectangle\] "copy"/);
  assert.doesNotMatch(after, /Last marked selection/);
  assert.doesNotMatch(after, /Your shapes the user changed/);
});

test('share command: old plain form, compressed mxfile, base from the panel, errors', async () => {
  const host = boot();
  // plain XML without any agent diagram: only pen-coloured shapes count as the user's
  assert.match(host.sync('p1', encodeURIComponent(EDITED)).text, /3 drawn by you/);
  // with the agent's diagram sent as `base`, ids missing from it count too
  assert.match(host.sync('p2', encodeURIComponent(JSON.stringify({ xml: EDITED, base: BASE }))).text, /4 drawn by you/);
  assert.match(await host.get('p2'), /Your shapes the user changed \(3\)/);
  // compressed <diagram> body, as draw.io can send it
  const packed = `<mxfile><diagram id="p" name="P">${deflateRawSync(Buffer.from(encodeURIComponent(EDITED))).toString('base64')}</diagram></mxfile>`;
  const done = host.sync('p3', encodeURIComponent(JSON.stringify({ xml: packed, userIds: ['u1'] })));
  assert.equal(done.kind, 'success');
  assert.match(await host.get('p3'), /- u1 \[ellipse\] at \(280,140\)/);
  // real editor output
  assert.match(host.sync('p4', encodeURIComponent(MIXED)).text, /2 drawn by you/);
  assert.match(host.sync('p5', '%7Bbroken').text, /could not be decoded/);
  assert.equal(host.sync('p6', encodeURIComponent('<svg/>')).kind, 'error');
  assert.equal(host.sync('p7', '').kind, 'success', 'an empty diagram is a blank one');
});

test('local draw.io assets match the DSH prefix rule and require an owner', async () => {
  const routes = [];
  const stub = { register: () => () => {} };
  apply({ effect: fn => fn(), tools: stub, commands: stub,
    webServer: { register: route => routes.push(route) } });
  const route = routes.find(r => r.kind === 'prefix');
  assert.equal(route.auth, 'required');
  for (const file of ['', 'js/main.js', 'js/bootstrap.js', 'js/PreConfig.js', 'js/app.min.js', 'styles/grapheditor.css']) {
    const url = '/x/drawio-canvas/app/' + file;
    assert.ok(url.startsWith(route.path + '/'), url);
    const res = { setHeader() {}, end() {} };
    await route.handler({ method: 'HEAD', url }, res, null);
    assert.equal(res.statusCode, 403);
    await route.handler({ method: 'HEAD', url }, res, { principal: { kind: 'owner' } });
    assert.equal(res.statusCode, 200, url);
  }
});

test('partial edits reject stale revisions and stay scoped to the session', async () => {
  const h = boot();
  const r = await h.set('revtest', BASE);
  const patch = base_revision => h.tools.get('diagram_patch').execute(
    {base_revision,update:[{id:'a',value:'new'}]}, {agent:{id:'revtest'}});
  await assert.rejects(patch(r.rev-1), /changed/);
  const result = await patch(r.rev);
  assert.ok(result.rev > r.rev);
  await assert.rejects(patch(r.rev), /changed/);
  await assert.rejects(h.get('revtest-other'), /No diagram/);
});
