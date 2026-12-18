// Tests of the pure parts of the Client half (client.js), loaded through a stand-in module loader.
// Run: node test/client.test.mjs   (or the DSH runtime with ELECTRON_RUN_AS_NODE=1)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const fixture = (name) => read('./fixtures/' + name);

// ---- load client.js: it registers a factory; the factory publishes its pure helpers for tests ----
const pure = {};
let definition = null;
const fakeReact = { createElement: () => null, Fragment: 'fragment', useState: () => [], useEffect() {}, useRef: () => ({}), useCallback: (f) => f, useMemo: (f) => f() };
const window = { __ModuleLoader__: { load: (def) => (definition = def) }, __DRAWIO_CANVAS_TEST__: pure };
vm.runInNewContext(read('../client.js'), { window, URL, Blob, TextDecoder, Intl, console }, { filename: 'client.js' });
const plugin = definition.factory((name) => {
  assert.equal(name, 'react', 'the client half may only require react');
  return fakeReact;
});

const AGENT_XML = fixture('agent.xml');
const AGENT_SVG = fixture('agent.svg');
const AGENT_MSG = JSON.parse(fixture('agent-export.json'));
const MIXED_XML = fixture('mixed.xml');
const MIXED_SVG = fixture('mixed.svg');
const MIXED_MSG = JSON.parse(fixture('mixed-export.json'));
const BORDER = 10;
const near = (a, b, tol = 1.01) => assert.ok(Math.abs(a - b) <= tol, `${a} is not within ${tol} of ${b}`);
const plain = (v) => JSON.parse(JSON.stringify(v));

test('the module registers under its package id and declares its services', () => {
  assert.equal(definition.id, '@local/drawio-canvas');
  assert.deepEqual(plain(plugin.inject), ['slots', 'locale', 'sidebarRight', 'sidebarRightTabs', 'remote', 'remote.commands', 'remote.session']);
  assert.equal(typeof plugin.apply, 'function');
  // custom keys are not copied by draw.io, so the editor defaults only carry the look
  assert.equal(pure.EDITOR_CONFIG.defaultVertexStyle.strokeColor, pure.PEN_COLOR);
  assert.equal(pure.EDITOR_CONFIG.defaultEdgeStyle.strokeColor, pure.PEN_COLOR);
  assert.equal(pure.EDITOR_CONFIG.defaultVertexStyle.fillColor, 'none');
});

test('locale dictionaries have the same keys in en, zh, ja and ko', () => {
  const dicts = [];
  const locale = { register: (ns, id, dict) => (dicts.push([id, dict]), () => {}), bind: () => (key) => key };
  plugin.apply({ effect: (fn) => fn(), locale, sidebarRightTabs: { register: () => () => {} }, slots: { inject() {}, register() {} }, get: () => null });
  assert.deepEqual(dicts.map((d) => d[0]), ['en', 'zh', 'ja', 'ko']);
  const keys = Object.keys(dicts[0][1]).sort();
  assert.ok(keys.length > 60);
  for (const [id, dict] of dicts) {
    assert.deepEqual(Object.keys(dict).sort(), keys, id);
    for (const key of keys) {
      assert.ok(typeof dict[key] === 'string' && dict[key].length > 0, `${id}:${key}`);
      const holes = (s) => (s.match(/\{[a-z]+\}/g) || []).sort().join();
      assert.equal(holes(dict[key]), holes(dicts[0][1][key]), `${id}:${key} placeholders`);
    }
  }
});

test('readCells and owner classification on real editor output', () => {
  const { cells, pages } = pure.readCells(MIXED_XML);
  assert.equal(pages.length, 1);
  const agent = new Set(pure.agentIdsFor(AGENT_XML, null));
  assert.deepEqual([...agent].sort(), ['a', 'b', 'e1', 'e2', 'g', 'gc', 'r', 't']);
  const users = pure.userIdsOf(cells, agent);
  assert.equal(users.length, 2, 'the two shapes inserted in the editor');
  for (const id of users) assert.ok(pure.looksUser(cells.get(id)), 'inserted shapes carry the pen colour');
  for (const id of ['a', 'b']) assert.ok(!pure.looksUser(cells.get(id)), 'loaded shapes are not restyled');
  // an id the user owned stays the user's when the agent redraws with it
  assert.ok(!pure.agentIdsFor(AGENT_XML, new Set(['b'])).includes('b'));
  // a pen-coloured or marked shape in the agent's XML is never counted as the agent's
  const xml = '<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="k" style="byUser=1;" vertex="1" parent="1"/><mxCell id="m" style="strokeColor=#d6336c;" vertex="1" parent="1"/><mxCell id="n" style="rounded=1;" vertex="1" parent="1"/></root></mxGraphModel>';
  assert.deepEqual(plain(pure.agentIdsFor(xml, null)), ['n']);
});

test('pathPoints and parseTransform', () => {
  const p = pure.pathPoints('M 130 62 L 320 62 Q 330 62 330 72 L 330 145.63');
  assert.equal(p.lines.length, 1);
  assert.deepEqual(plain(p.lines[0][0]), [130, 62]);
  assert.deepEqual(plain(p.lines[0].at(-1)), [330, 145.63]);
  const rel = pure.pathPoints('m10,10 h20 v-5 l5 5 z');
  assert.deepEqual(plain(rel.lines[0]), [[10, 10], [30, 10], [30, 5], [35, 10], [10, 10]]);
  const m = pure.parseTransform('translate(0.5,0.5) rotate(90,10,10)');
  const at = (x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  near(at(20, 10)[0], 10.5, 1e-9);
  near(at(20, 10)[1], 20.5, 1e-9);
});

test('indexSvg: draw.io writes data-cell-id; boxes per cell exclude nested cells and labels', () => {
  const svg = pure.indexSvg(AGENT_SVG);
  assert.equal(svg.hasIds, true);
  assert.deepEqual(plain(svg.vb), { x: 0, y: 0, w: 568, h: 404 });
  assert.deepEqual(plain(svg.boxes.get('a')), { x: 10.5, y: 32.5, w: 120, h: 60 });
  assert.deepEqual(plain(svg.boxes.get('gc')), { x: 40.5, y: 302.5, w: 100, h: 60 });
  assert.deepEqual(plain(svg.boxes.get('g')), { x: 10.5, y: 252.5, w: 240, h: 140 }, 'the group box is its own outline');
  assert.ok(!svg.boxes.has('0') && !svg.boxes.has('1'), 'root and layer paint nothing themselves');
  // rotated 30 degrees: the box is the rotated outline, wider than the unrotated one
  const r = svg.boxes.get('r');
  assert.ok(r.w > 100 && r.h > 50);
  assert.ok(svg.lines.get('e1').length >= 1);
});

test('buildSnapshot: offset between SVG and diagram, labels, kinds and owners', () => {
  const { cells } = pure.readCells(AGENT_XML);
  const agent = new Set(pure.agentIdsFor(AGENT_XML, null));
  const snap = pure.buildSnapshot(AGENT_SVG, cells, agent, AGENT_MSG, BORDER);
  assert.equal(snap.offsetFrom, 'shapes');
  near(snap.dx, -29.5, 1e-6);
  near(snap.dy, -7.5, 1e-6);
  assert.deepEqual(plain(snap.items.map((it) => it.id).sort()), ['a', 'b', 'e1', 'e2', 'g', 'gc', 'r', 't']);
  const b = snap.byId.get('b');
  assert.equal(b.label, 'End & done');
  assert.equal(b.owner, 'agent');
  assert.equal(snap.byId.get('gc').kind, 'ellipse');
  assert.equal(snap.byId.get('e2').kind, 'arrow');
  assert.ok(snap.byId.get('e1').lines.length > 0);
  // the offsets from draw.io's own bounds agree with the measured ones
  const byBounds = pure.buildSnapshot(AGENT_SVG.replace(/ data-cell-id="[^"]*"/g, ''), cells, agent, AGENT_MSG, BORDER);
  assert.equal(byBounds.hasIds, false);
  assert.equal(byBounds.offsetFrom, 'bounds');
  near(byBounds.dx, snap.dx);
  near(byBounds.dy, snap.dy);
  // fallback boxes come from the XML geometry then
  near(byBounds.byId.get('gc').box.x, snap.byId.get('gc').box.x);
  near(byBounds.byId.get('gc').box.y, snap.byId.get('gc').box.y);
  assert.ok(byBounds.byId.get('e2').lines.length === 1);
  // and without any export information the bounds are estimated from the cells
  const guessed = pure.buildSnapshot(AGENT_SVG.replace(/ data-cell-id="[^"]*"/g, ''), cells, agent, null, BORDER);
  assert.equal(guessed.offsetFrom, 'estimate');
  near(guessed.dx, snap.dx, 1.5);
  near(guessed.dy, snap.dy, 25); // rotation and label overhang are unknown without the export bounds
});

test('buildSnapshot on a diagram the user drew on: owners', () => {
  const { cells } = pure.readCells(MIXED_XML);
  const agent = new Set(pure.agentIdsFor(AGENT_XML, null));
  const snap = pure.buildSnapshot(MIXED_SVG, cells, agent, MIXED_MSG, BORDER);
  assert.equal(snap.hasIds, true);
  assert.deepEqual(plain(snap.items.map((it) => it.owner)), ['agent', 'agent', 'user', 'user']);
  assert.equal(snap.items[2].kind, 'shape');
  near(snap.dx, BORDER - MIXED_MSG.modelBounds.x);
  near(snap.dy, BORDER - MIXED_MSG.modelBounds.y);
});

test('hitTest: smallest containing shape, connectors by distance, nothing on empty space', () => {
  const { cells } = pure.readCells(AGENT_XML);
  const snap = pure.buildSnapshot(AGENT_SVG, cells, new Set(), AGENT_MSG, BORDER);
  const at = (x, y, tol = 6) => pure.hitTest(snap.items, x + snap.dx, y + snap.dy, tol); // diagram coordinates
  assert.equal(at(100, 70), 'a');
  assert.equal(at(120, 340), 'gc', 'the child, not the group around it');
  assert.equal(at(250, 290), 'g');
  assert.equal(at(360, 190), 'b');
  assert.equal(at(250, 73), 'e1', 'within tolerance of the connector');
  assert.equal(at(250, 110), null);
  assert.equal(at(505, 340), 'e2', 'on the free arrow');
  assert.equal(at(700, 700), null);
  assert.equal(at(250, 80, 2), null, 'outside a smaller tolerance');
});

test('shapesInArea: shapes and connectors that touch the rectangle', () => {
  const { cells } = pure.readCells(AGENT_XML);
  const snap = pure.buildSnapshot(AGENT_SVG, cells, new Set(), AGENT_MSG, BORDER);
  const inArea = (x, y, w, h) => pure.shapesInArea(snap.items, { x: x + snap.dx, y: y + snap.dy, w, h }).sort();
  assert.deepEqual(plain(inArea(20, 240, 280, 180)), ['g', 'gc']);
  assert.deepEqual(plain(inArea(280, 100, 160, 140)), ['b', 'e1']);
  assert.deepEqual(plain(inArea(200, 50, 40, 30)), ['e1'], 'only the connector crosses it');
  assert.deepEqual(plain(inArea(600, 500, 50, 50)), []);
  assert.deepEqual(plain(pure.shapesInArea(snap.items, null)), []);
  assert.deepEqual(plain(pure.shapesInArea(snap.items, { x: 0, y: 0, w: 0, h: 10 })), []);
  // dragging up and to the left gives the same rectangle
  assert.deepEqual(plain(pure.normArea({ x: 100, y: 80, w: -60, h: -30 })), { x: 40, y: 50, w: 60, h: 30 });
  assert.deepEqual(plain(pure.toDiagram(snap, { x: 10.5, y: 32.5, w: 120.4, h: 60 })), { x: 40, y: 40, w: 120, h: 60 });
});

test('buildAskText: question, request, area, nothing marked', () => {
  const a = { id: 'a', label: 'Start', kind: 'rectangle', owner: 'agent' };
  const u = { id: 'u1', label: '', kind: 'ellipse', owner: 'user' };
  const q = pure.buildAskText({ kind: 'question', text: '  Why two?  ', selected: [a, u], area: null, areaShapes: [], shared: true, images: 'marked' });
  assert.equal(
    q,
    [
      '[Diagram question]',
      'Why two?',
      '',
      'Selected shapes (2):',
      '- a — "Start" (rectangle, drawn by you)',
      '- u1 — no label (ellipse, drawn by the user)',
      'The diagram was shared just now: diagram_get returns its XML and lists the user-drawn shapes.',
      'Images: first the marked part, then the whole diagram with the marks in red (selected shapes outlined, the area dashed).',
    ].join('\n'),
  );
  const r = pure.buildAskText({ kind: 'request', text: 'Merge these', selected: [], area: { x: 20, y: 240, w: 280, h: 180 }, areaShapes: [a], shared: false, images: '' });
  assert.match(r, /^\[Diagram request\]\nMerge these\n\nMarked area in diagram coordinates: x=20, y=240, width=280, height=180\.\nShapes in the area \(1\):\n- a — "Start"/);
  assert.match(r, /could not be shared, so diagram_get may be out of date\.$/);
  const none = pure.buildAskText({ kind: 'question', text: 'Overall?', selected: [], area: null, areaShapes: [], shared: true, images: 'overview' });
  assert.match(none, /Nothing is marked: this is about the whole diagram\./);
  assert.match(none, /Image: the whole diagram\.$/);
  const empty = pure.buildAskText({ kind: 'question', text: 'x', selected: [], area: { x: 0, y: 0, w: 5, h: 5 }, areaShapes: [], shared: true, images: '' });
  assert.match(empty, /No shape touches the area\./);
  const many = Array.from({ length: 35 }, (_, i) => ({ id: 'n' + i, label: '', kind: 'rectangle', owner: 'agent' }));
  assert.match(pure.buildAskText({ kind: 'question', text: 'x', selected: many, area: null, areaShapes: [], shared: true, images: '' }), /- … and 5 more/);
});

test('svgSized, rasterScale and focusRegion', () => {
  const out = pure.svgSized(AGENT_SVG, 800.4, 400);
  const head = out.slice(0, out.indexOf('>') + 1);
  assert.match(head, / width="800px"/);
  assert.match(head, / height="400px"/);
  assert.match(head, / viewBox="0 0 568 404"/, 'the view box is kept: labels are placed relative to it');
  // scale: the part reaches 1600 px at most, within the cap, and a huge diagram stays decodable
  const vb = { x: 0, y: 0, w: 568, h: 404 };
  assert.equal(pure.rasterScale(vb, vb, 2), 2);
  assert.equal(pure.rasterScale(vb, { x: 0, y: 0, w: 100, h: 50 }, 3), 3);
  assert.equal(pure.rasterScale({ x: 0, y: 0, w: 4000, h: 1000 }, { x: 0, y: 0, w: 4000, h: 1000 }, 2), 0.4);
  const big = { x: 0, y: 0, w: 20000, h: 16000 };
  const k = pure.rasterScale(big, { x: 0, y: 0, w: 200, h: 100 }, 3);
  assert.ok(big.w * k <= 8192 && big.w * k * big.h * k <= 32e6 + 1, 'the whole diagram at that scale is bounded');
  assert.equal(out.slice(out.indexOf('>')), AGENT_SVG.slice(AGENT_SVG.indexOf('>')), 'only the root tag changes');
  assert.equal((head.match(/viewBox=/g) || []).length, 1);
  const { cells } = pure.readCells(AGENT_XML);
  const snap = pure.buildSnapshot(AGENT_SVG, cells, new Set(), AGENT_MSG, BORDER);
  assert.equal(pure.focusRegion(snap, [], null), null);
  const f = pure.focusRegion(snap, ['a'], null);
  assert.deepEqual(plain(f), { x: 0, y: 8.5, w: 154.5, h: 108 }, 'the shape with a margin, clipped to the image');
  const area = pure.focusRegion(snap, [], { x: 300, y: 200, w: 500, h: 500 });
  assert.deepEqual(plain(area), { x: 300, y: 200, w: 268, h: 204 }, 'the area, clipped to the image');
  const both = pure.focusRegion(snap, ['a'], { x: 300, y: 200, w: 100, h: 100 });
  assert.deepEqual(plain(both), { x: 0, y: 8.5, w: 400, h: 291.5 }, 'the area and the selected shapes together');
  const tiny = pure.focusRegion(snap, [], { x: 200, y: 200, w: 10, h: 10 });
  assert.deepEqual(plain(tiny), { x: 165, y: 165, w: 80, h: 80 }, 'small marks get room');
});
