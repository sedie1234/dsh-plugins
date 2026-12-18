import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const here = path.dirname(fileURLToPath(import.meta.url));

/** Evaluate client.js the way the page's module loader does and return what its factory builds. */
async function loadClient() {
  const code = await readFile(path.resolve(here, '..', 'client.js'), 'utf8');
  let definition;
  const window = { __ModuleLoader__: { load: (def) => (definition = def) } };
  const sandbox = { window, document: { baseURI: 'http://localhost/' }, console, Intl, URL, setTimeout, clearTimeout };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox, { filename: 'client.js' });
  assert.equal(definition.id, '@local/graph-view');
  const React = { createElement: () => null, useState: () => [], useEffect: () => {}, useRef: () => ({}), useCallback: (f) => f, useMemo: (f) => f(), Fragment: 'fragment' };
  return definition.factory((name) => {
    assert.equal(name, 'react', 'the client loads no other module');
    return React;
  });
}

const plain = (v) => JSON.parse(JSON.stringify(v));

test('client module shape and dictionaries', async () => {
  const mod = await loadClient();
  assert.deepEqual(plain(mod.inject), ['slots', 'locale', 'sidebarRight', 'sidebarRightTabs', 'remote', 'remote.session']);
  assert.equal(typeof mod.apply, 'function');
  const { en, ko, CSS_TEXT } = mod.internals;
  assert.deepEqual(Object.keys(ko).sort(), Object.keys(en).sort(), 'Korean covers every English key');
  for (const key of Object.keys(en)) {
    const holes = (s) => (s.match(/\{\w+\}/g) || []).sort().join();
    assert.equal(holes(ko[key]), holes(en[key]), `placeholders of ${key}`);
  }
  // Chrome colours come from theme tokens; literal colours are limited to the shadow and button text.
  const literals = CSS_TEXT.replace(/rgba\(0,0,0,\.12\)/g, '').replace(/color:#fff\b/g, '').match(/#[0-9a-fA-F]{3,8}\b|rgb\(/g);
  assert.equal(literals, null);
  assert.ok(!/require\(['"]@deepseek-ai/.test(await readFile(path.resolve(here, '..', 'client.js'), 'utf8')));
});

test('category colours are stable and honour declared ones', async () => {
  const { categoryColors } = (await loadClient()).internals;
  const graph = { categories: [{ id: 'b', label: 'Bee', color: '#4c8bf5' }], nodes: [{ id: 1, category: 'a' }, { id: 2, category: 'b' }, { id: 3 }, { id: 4, category: 'a' }], edges: [] };
  const first = categoryColors(graph);
  assert.equal(first.colors.get('b'), '#4c8bf5');
  assert.notEqual(first.colors.get('a'), '#4c8bf5', 'a declared colour is not handed out twice');
  assert.equal(first.labels.get('b'), 'Bee');
  assert.deepEqual(plain(first.order), ['b', 'a', '']);
  assert.equal(first.counts.get('a'), 2);
  const grown = categoryColors({ ...graph, nodes: [...graph.nodes, { id: 5, category: 'z' }] });
  assert.equal(grown.colors.get('a'), first.colors.get('a'));
});

test('hierarchical, radial and grid layouts place every node apart', async () => {
  const { layoutTree, layoutRadial, layoutGrid, forest, defaultLayout } = (await loadClient()).internals;
  const tree = {
    directed: true,
    nodes: ['r', 'a', 'b', 'a1', 'a2', 'b1', 'lone'].map((id) => ({ id, category: id.length === 1 ? 'x' : 'y' })),
    edges: [['r', 'a'], ['r', 'b'], ['a', 'a1'], ['a', 'a2'], ['b', 'b1'], ['a1', 'r']].map(([source, target]) => ({ source, target })),
  };
  const f = forest(tree);
  assert.deepEqual(plain(f.roots), ['lone', 'r'], 'the cycle back to r does not hide the root');
  assert.equal(f.depth.get('a1'), 2);
  const distinct = (pos) => new Set(Object.values(pos).map((p) => Math.round(p.x) + ',' + Math.round(p.y))).size;
  const tb = layoutTree(tree, false);
  assert.equal(distinct(tb), 7);
  assert.equal(tb.a.y, tb.b.y);
  assert.ok(tb.a1.y > tb.a.y && tb.a.y > tb.r.y);
  assert.equal(tb.a.x, (tb.a1.x + tb.a2.x) / 2, 'a parent sits over its children');
  const lr = layoutTree(tree, true);
  assert.ok(lr.a1.x > lr.a.x && lr.a.x > lr.r.x);
  assert.equal(distinct(layoutRadial(tree)), 7);
  const single = layoutRadial({ directed: true, nodes: [{ id: 'c' }, { id: 'k' }], edges: [{ source: 'c', target: 'k' }] });
  assert.deepEqual(plain(single.c), { x: 0, y: 0 });
  const grid = layoutGrid(tree);
  assert.equal(distinct(grid), 7);
  // Groups alone give a hierarchy; an undirected graph roots at its hub.
  assert.equal(forest({ directed: true, nodes: [{ id: 'p' }, { id: 'k', group: 'p' }], edges: [] }).depth.get('k'), 1);
  assert.deepEqual(plain(forest({ directed: false, nodes: [{ id: 'l1' }, { id: 'hub' }, { id: 'l2' }], edges: [{ source: 'l1', target: 'hub' }, { source: 'l2', target: 'hub' }] }).roots), ['hub']);
  assert.equal(defaultLayout({ kind: 'tree' }), 'tree-lr');
  assert.equal(defaultLayout({ kind: 'code' }), 'force');
  // A deep chain must not overflow the stack, and 2,000 nodes stay quick.
  const chain = { directed: true, nodes: Array.from({ length: 6000 }, (_, i) => ({ id: 'n' + i })), edges: Array.from({ length: 5999 }, (_, i) => ({ source: 'n' + i, target: 'n' + (i + 1) })) };
  assert.equal(Object.keys(layoutTree(chain, true)).length, 6000);
  const wide = { directed: true, nodes: Array.from({ length: 2000 }, (_, i) => ({ id: 'n' + i, category: 'c' + (i % 7) })), edges: Array.from({ length: 1999 }, (_, i) => ({ source: 'n' + Math.floor(i / 6), target: 'n' + (i + 1) })) };
  const started = Date.now();
  for (const fn of [() => layoutTree(wide, false), () => layoutRadial(wide), () => layoutGrid(wide)]) assert.equal(distinct(fn()), 2000);
  assert.ok(Date.now() - started < 1500);
});

test('addresses, mentions and the question sent to the agent', async () => {
  const { fileAddress, mentionFor, askText, linkText, neighbours, elementsFor, selectLatestCall } = (await loadClient()).internals;
  assert.equal(fileAddress('s 1', 'C:\\Users\\me\\a b.md'), 'dsh-resource://file/session/s%201/C:/Users/me/a%20b.md');
  assert.equal(fileAddress('s', '/home/me/x.py'), 'dsh-resource://file/session/s//home/me/x.py');
  assert.equal(mentionFor('C:\\w\\a.md'), '@C:/w/a.md');
  assert.equal(mentionFor('/w/a b.md'), '@"/w/a b.md"');
  assert.equal(mentionFor('a"b'), undefined);
  assert.equal(linkText({ type: 'file', path: 'a.md', abs: '/w/a.md', line: 3 }), '/w/a.md:3');
  assert.equal(linkText({ type: 'appended', source: 'srv', path: '/var/x', line: 2 }), 'srv:/var/x:2');
  const graph = {
    id: 'g', title: 'G', directed: true,
    nodes: [{ id: 'a', label: 'Alpha', category: 'doc', importance: 4, description: 'First.', link: { type: 'file', path: 'a.md', abs: '/w/a.md', line: 3 } }, { id: 'b', label: 'b' }, { id: '~e~0', label: 'odd' }],
    edges: [{ source: 'a', target: 'b', label: 'uses', weight: 4 }, { source: 'b', target: 'a' }],
  };
  assert.equal(neighbours(graph, 'a').out.length, 1);
  const text = askText(graph, [graph.nodes[0], graph.nodes[1]], '  why?  ');
  assert.match(text, /^\[Graph question\] Graph "G" \(id g\)\. Selected nodes:/);
  assert.match(text, /- a — Alpha \[doc\] importance 4 → \/w\/a\.md:3\n {2}First\.\n {2}links to: b\n {2}linked from: b/);
  assert.match(text, /Question: why\?/);
  const elements = elementsFor(graph, new Map([['doc', '#111111']]));
  assert.equal(elements.length, 5);
  assert.equal(elements[0].data.color, '#111111');
  assert.ok(elements[0].data.size > elements[1].data.size);
  assert.equal(new Set(elements.map((e) => e.data.id)).size, 5, 'edge ids never collide with node ids');
  assert.equal(elements[3].data.label, 'uses');
  const nodes = [{ kind: 'tool-result', name: 'graph_get', callId: 'x' }, { kind: 'tool-result', name: 'graph_build', callId: 'c1' }, { kind: 'tool-result', name: 'graph_set', callId: 'c2', isError: true }];
  assert.equal(selectLatestCall({ legacy: { nodes } }), 'c1');
  assert.equal(selectLatestCall(null), '');
});
