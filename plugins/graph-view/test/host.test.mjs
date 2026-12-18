import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildCode, buildLinks, buildTree, extractDocLinks, extractImports, globToRegExp } from '../lib/build.js';
import { GraphError, applyUpdate, normalizeGraph, slugify } from '../lib/model.js';
import { cleanView, createStore, workspaceKey } from '../lib/store.js';
import { createLibraryHandler, createRpcHandler, createService, previewFile, resolveFileLink } from '../index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const workspace = path.resolve(here, '..', '..');

async function temp() {
  return mkdtemp(path.join(os.tmpdir(), 'graph-view-test-'));
}

test('model: normalises, defaults and rejects', () => {
  const { graph, warnings } = normalizeGraph({
    title: 'My topic map!',
    nodes: [
      { id: 'a', importance: 9, link: 'src/a.js', group: 'nope' },
      { id: 'b', label: 'Bee', category: 'x', link: { type: 'url', url: 'https://example.com' } },
      { id: 'c', link: { path: 'c.md', line: 12 } },
    ],
    edges: [{ source: 'a', target: 'b' }, { source: 'a', target: 'b' }, { source: 'b', target: 'c', label: 'uses', weight: 2 }],
    categories: [{ id: 'x', label: 'X', color: '#3b82f6' }],
  });
  assert.equal(graph.id, 'My-topic-map');
  assert.equal(graph.kind, 'topic');
  assert.equal(graph.directed, true);
  assert.equal(graph.nodes[0].importance, 5);
  assert.equal(graph.nodes[0].label, 'a');
  assert.deepEqual(graph.nodes[0].link, { type: 'file', path: 'src/a.js' });
  assert.equal(graph.nodes[0].group, undefined);
  assert.deepEqual(graph.nodes[2].link, { type: 'file', path: 'c.md', line: 12 });
  assert.equal(graph.edges.length, 2);
  assert.equal(warnings.length, 2);
  assert.throws(() => normalizeGraph({ title: 't', nodes: [{ id: 'a' }, { id: 'a' }] }), /Duplicate node id/);
  assert.throws(() => normalizeGraph({ title: 't', nodes: [{ id: 'a' }], edges: [{ source: 'a', target: 'zz' }] }), /unknown node ids/);
  assert.throws(() => normalizeGraph({ title: 't', nodes: [{ id: 'a', link: { type: 'url', url: 'javascript:alert(1)' } }] }), /http/);
  assert.throws(() => normalizeGraph({ id: '../evil', title: 't', nodes: [] }), /id must be/);
  assert.throws(() => normalizeGraph({ title: 't', nodes: Array.from({ length: 5001 }, (_, i) => ({ id: 'n' + i })) }), /Too many nodes/);
  assert.throws(() => normalizeGraph({ title: 't', nodes: [{ id: 'a' }], categories: [{ id: 'c', color: 'red' }] }), /hex/);
  assert.throws(() => normalizeGraph({ title: 't', nodes: [{ id: 'a', meta: { big: 'x'.repeat(3000) } }] }), /meta/);
  assert.equal(slugify('  한글 title / x '), 'title-x');
});

test('model: incremental update', () => {
  const base = normalizeGraph({ id: 'g', title: 'G', nodes: [{ id: 'a' }, { id: 'b', group: 'a' }, { id: 'c' }], edges: [{ source: 'a', target: 'b' }, { source: 'b', target: 'c' }] }).graph;
  const { graph, changes } = applyUpdate(base, {
    title: 'G2',
    update_nodes: [{ id: 'a', importance: 5, description: 'root' }, { id: 'c', label: null }],
    add_nodes: [{ id: 'd', category: 'new' }],
    remove_nodes: ['b'],
    add_edges: [{ source: 'a', target: 'd' }],
  });
  assert.equal(graph.title, 'G2');
  assert.deepEqual(graph.nodes.map((n) => n.id), ['a', 'c', 'd']);
  assert.equal(graph.nodes[0].importance, 5);
  assert.equal(graph.nodes[1].label, 'c');
  assert.deepEqual(graph.edges, [{ source: 'a', target: 'd' }]);
  assert.deepEqual(changes, { addedNodes: 1, updatedNodes: 2, removedNodes: 1, addedEdges: 1, removedEdges: 2 });
  assert.throws(() => applyUpdate(base, { update_nodes: [{ id: 'zz', label: 'x' }] }), /unknown node ids/);
  assert.throws(() => applyUpdate(base, { add_nodes: [{ id: 'a' }] }), /already exists/);
  assert.equal(applyUpdate(base, { remove_edges: [{ source: 'a', target: 'b' }] }).graph.edges.length, 1);
  assert.equal(base.nodes.length, 3, 'the input graph is not mutated');
});

test('globs', () => {
  assert.ok(globToRegExp('*.md').test('docs/a.md'));
  assert.ok(!globToRegExp('*.md').test('docs/a.mdx'));
  assert.ok(globToRegExp('src/**').test('src/a/b.js'));
  assert.ok(!globToRegExp('src/**').test('lib/src/a.js'));
  assert.ok(globToRegExp('**/test/**').test('a/test/x.js'));
  assert.ok(globToRegExp('vendor').test('vendor/x/y.js'));
  assert.ok(globToRegExp('vendor/').test('vendor/x.js'));
});

test('build tree on a real plugin folder', async () => {
  const root = path.join(workspace, 'pdf-notes');
  const { graph, notes } = await buildTree(root, {});
  const ids = graph.nodes.map((n) => n.id);
  assert.ok(ids.includes('.') && ids.includes('client.js') && ids.includes('index.js') && ids.includes('package.json'));
  assert.equal(graph.nodes.find((n) => n.id === 'client.js').category, 'code');
  assert.equal(graph.nodes.find((n) => n.id === 'package.json').category, 'config');
  assert.equal(graph.edges.length, graph.nodes.length - 1);
  assert.ok(path.isAbsolute(graph.nodes.find((n) => n.id === 'client.js').link.path));
  assert.ok(graph.nodes.find((n) => n.id === 'client.js').importance >= graph.nodes.find((n) => n.id === 'cordis.patch.yml').importance);
  assert.deepEqual(notes, []);
  normalizeGraph(graph);
  // Dependency folders are skipped and the cap is reported.
  const own = await buildTree(path.resolve(here, '..'), { depth: 6, max_nodes: 10 });
  assert.ok(!own.graph.nodes.some((n) => n.id.startsWith('node_modules')));
  assert.equal(own.graph.nodes.length, 10);
  assert.match(own.notes.join('\n'), /Truncated/);
  const shallow = await buildTree(path.resolve(here, '..'), { depth: 1 });
  assert.ok(!shallow.graph.nodes.some((n) => n.id.includes('/')));
  assert.match(shallow.notes.join('\n'), /below depth 1/);
  await assert.rejects(buildTree(path.join(root, 'nope'), {}), GraphError);
});

test('document links', async () => {
  assert.deepEqual(
    extractDocLinks('See [a](./a.md "t") and ![img](x.png) and [[Note B|alias]] [[C#sec]]\n```\n[no](no.md)\n```\n[ref]: <b.md>\n<a href="c.html">c</a>', 'md').map((l) => l.target),
    ['./a.md', 'b.md', 'Note B', 'C', 'c.html'],
  );
  const dir = await temp();
  try {
    await mkdir(path.join(dir, 'sub'), { recursive: true });
    await writeFile(path.join(dir, 'index.md'), '[a](sub/a.md) [gone](missing.md) [ext](https://example.com/x) [[Deep Note]] [top](#top) [code](tool.py)');
    await writeFile(path.join(dir, 'sub', 'a.md'), '[back](../index.md) [[index]] [up](../../outside.md)');
    await writeFile(path.join(dir, 'sub', 'Deep Note.md'), 'leaf');
    await writeFile(path.join(dir, 'tool.py'), 'print(1)');
    const { graph, notes } = await buildLinks(dir, {});
    const edge = (s, t) => graph.edges.some((e) => e.source === s && e.target === t);
    assert.ok(edge('index.md', 'sub/a.md'));
    assert.ok(edge('sub/a.md', 'index.md'));
    assert.ok(edge('index.md', 'sub/Deep Note.md'));
    assert.ok(edge('index.md', 'unresolved:missing.md'));
    assert.ok(edge('index.md', 'tool.py'));
    assert.equal(graph.nodes.find((n) => n.id === 'unresolved:missing.md').category, 'unresolved');
    assert.equal(graph.nodes.find((n) => n.id === 'tool.py').category, 'file');
    assert.ok(graph.nodes.some((n) => n.id.startsWith('outside:')));
    assert.ok(!graph.nodes.some((n) => n.category === 'external'));
    assert.match(notes.join('\n'), /1 external link/);
    assert.equal(graph.edges.find((e) => e.source === 'sub/a.md' && e.target === 'index.md').weight, 2);
    const withExternal = await buildLinks(dir, { include_external: true });
    assert.ok(withExternal.graph.nodes.some((n) => n.id === 'url:example.com' && n.link.type === 'url'));
    normalizeGraph(graph);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('code imports', async () => {
  assert.deepEqual(
    extractImports("import a from './a.js'\nimport './side'\nexport { x } from \"../x\"\nconst y = require('pkg/sub')\n// import z from './z'\n/* import q from './q' */\nawait import('./lazy.mjs')", 'javascript').map((i) => i.spec),
    ['./a.js', './side', '../x', 'pkg/sub', './lazy.mjs'],
  );
  assert.deepEqual(
    extractImports('import os, sys\nfrom . import sibling\nfrom ..pkg.mod import (a, b)\n"""\nimport fake\n"""\nfrom x.y import z as w', 'python').map((i) => [i.spec, i.names]),
    [['os', []], ['sys', []], ['.', ['sibling']], ['..pkg.mod', ['a', 'b']], ['x.y', ['z']]],
  );
  assert.deepEqual(extractImports('#include "a.h"\n # include <stdio.h>\n// #include "no.h"', 'c-cpp'), [{ spec: 'a.h', system: false, line: 1 }, { spec: 'stdio.h', system: true, line: 2 }]);

  const dir = await temp();
  try {
    await mkdir(path.join(dir, 'src', 'util'), { recursive: true });
    await mkdir(path.join(dir, 'py', 'pkg'), { recursive: true });
    await mkdir(path.join(dir, 'c', 'include'), { recursive: true });
    await writeFile(path.join(dir, 'src', 'main.ts'), "import { a } from './util/a.js'\nimport b from './util'\nimport fs from 'node:fs'\nimport lodash from 'lodash'\n");
    await writeFile(path.join(dir, 'src', 'util', 'a.ts'), "export const a = 1\n");
    await writeFile(path.join(dir, 'src', 'util', 'index.ts'), "export * from './a'\n");
    await writeFile(path.join(dir, 'py', 'app.py'), 'from pkg import helper\nimport pkg.core\nimport requests\n');
    await writeFile(path.join(dir, 'py', 'pkg', '__init__.py'), '');
    await writeFile(path.join(dir, 'py', 'pkg', 'helper.py'), 'from . import core\nfrom .core import thing\n');
    await writeFile(path.join(dir, 'py', 'pkg', 'core.py'), '');
    await writeFile(path.join(dir, 'c', 'main.c'), '#include "util.h"\n#include <stdio.h>\n');
    await writeFile(path.join(dir, 'c', 'include', 'util.h'), '');
    const { graph, notes } = await buildCode(dir, {});
    const edge = (s, t) => graph.edges.some((e) => e.source === s && e.target === t);
    assert.ok(edge('src/main.ts', 'src/util/a.ts'), 'a .js specifier resolves to the .ts file');
    assert.ok(edge('src/main.ts', 'src/util/index.ts'), 'a folder resolves to its index');
    assert.ok(edge('src/util/index.ts', 'src/util/a.ts'));
    assert.ok(edge('py/app.py', 'py/pkg/helper.py'), 'from pkg import submodule');
    assert.ok(edge('py/app.py', 'py/pkg/core.py'));
    assert.ok(edge('py/pkg/helper.py', 'py/pkg/core.py'));
    assert.ok(edge('c/main.c', 'c/include/util.h'), 'a header found by unique name');
    assert.equal(graph.nodes.find((n) => n.id === 'src/util/a.ts').category, 'typescript');
    assert.equal(graph.nodes.find((n) => n.id === 'py/app.py').category, 'python');
    assert.ok(graph.nodes.find((n) => n.id === 'src/util/a.ts').importance > graph.nodes.find((n) => n.id === 'src/main.ts').importance);
    assert.ok(!graph.nodes.some((n) => n.category === 'external'));
    assert.match(notes.join('\n'), /Approximate/);
    assert.match(notes.join('\n'), /external modules were left out/);
    const ext = await buildCode(dir, { include_external: true });
    assert.ok(ext.graph.nodes.some((n) => n.id === 'pkg:lodash') && ext.graph.nodes.some((n) => n.id === 'pkg:requests') && ext.graph.nodes.some((n) => n.id === 'pkg:stdio.h'));
    assert.ok(!ext.graph.nodes.some((n) => n.id === 'pkg:node:fs'));
    const capped = await buildCode(dir, { max_nodes: 10, include_external: true });
    assert.equal(capped.graph.nodes.length, 10);
    assert.match(capped.notes.join('\n'), /Truncated/);
    normalizeGraph(graph);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
  // A real plugin directory: this package's own modules.
  const own = await buildCode(path.resolve(here, '..'), { exclude: ['test'] });
  assert.ok(own.graph.edges.some((e) => e.source === 'index.js' && e.target === 'lib/model.js'));
  assert.ok(own.graph.edges.some((e) => e.source === 'lib/store.js' && e.target === 'lib/model.js'));
  assert.ok(!own.graph.nodes.some((n) => n.id.includes('node_modules')));
});

test('store: persistence round-trip and view state', async () => {
  const dir = await temp();
  try {
    const root = path.join(dir, 'workspace-a');
    const store = createStore(path.join(dir, 'home'));
    const graph = normalizeGraph({ id: 'g1', title: 'One', nodes: [{ id: 'a' }, { id: 'b' }], edges: [{ source: 'a', target: 'b' }] }).graph;
    await store.put(root, graph, { sessionId: 's1' });
    assert.equal(await store.current(root, 's1'), 'g1');
    await store.setView(root, 'g1', { layout: 'radial', positions: { a: [1.26, 2], b: [3, 4], ghost: [9, 9], bad: ['x', 1] }, viewport: { zoom: 1.5, x: 10, y: -4 }, hidden: ['cat'], junk: true });
    // A new process: nothing cached.
    const again = createStore(path.join(dir, 'home'));
    const record = await again.get(root, 'g1');
    assert.deepEqual(record.graph, graph);
    assert.deepEqual(record.view, { layout: 'radial', positions: { a: [1.3, 2], b: [3, 4] }, viewport: { zoom: 1.5, x: 10, y: -4 }, hidden: ['cat'] });
    assert.equal(await again.current(root, 's1'), 'g1');
    assert.equal((await again.list(root)).length, 1);
    // Replacing keeps positions of surviving nodes only.
    const smaller = normalizeGraph({ id: 'g1', title: 'One', nodes: [{ id: 'a' }, { id: 'c' }] }).graph;
    const revBefore = await again.rev(root);
    await again.put(root, smaller, {});
    assert.deepEqual((await again.get(root, 'g1')).view.positions, { a: [1.3, 2] });
    assert.ok((await again.rev(root)) > revBefore);
    // Workspaces are separate.
    assert.deepEqual(await again.list(path.join(dir, 'workspace-b')), []);
    assert.notEqual(workspaceKey(root), workspaceKey(path.join(dir, 'workspace-b')));
    await assert.rejects(again.get(root, '../workspace.json'), GraphError);
    await assert.rejects(again.setView(root, 'nope', {}), GraphError);
    assert.equal(await again.remove(root, 'g1'), true);
    assert.equal(await again.get(root, 'g1'), undefined);
    assert.equal(await again.current(root, 's1'), undefined);
    await again.idle();
    const left = await readdir(path.join(dir, 'home', 'workspaces', workspaceKey(root)));
    assert.deepEqual(left, ['workspace.json'], 'no temp files remain');
    assert.deepEqual(cleanView({ layout: 'nope', viewport: { zoom: 0 } }), {});
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

function fakeRequest(method, headers, body) {
  const listeners = {};
  const req = { method, headers, on: (name, fn) => ((listeners[name] = fn), req), destroy() {} };
  queueMicrotask(() => {
    if (body !== undefined) listeners.data?.(Buffer.from(body));
    listeners.end?.();
  });
  return req;
}
function fakeResponse() {
  const res = { statusCode: 0, headers: {}, headersSent: false, body: undefined };
  res.setHeader = (k, v) => (res.headers[k] = v);
  res.done = new Promise((resolve) => {
    res.end = (body) => {
      res.headersSent = true;
      res.body = body;
      resolve(res);
    };
  });
  return res;
}
const owner = { principal: { kind: 'owner' } };

test('service, routes and confinement', async () => {
  const dir = await temp();
  try {
    const root = path.join(dir, 'ws');
    await mkdir(path.join(root, 'docs'), { recursive: true });
    await writeFile(path.join(root, 'docs', 'a.md'), Array.from({ length: 80 }, (_, i) => 'line ' + (i + 1)).join('\n'));
    await writeFile(path.join(root, 'blob.bin'), Buffer.from([1, 0, 2]));
    const store = createStore(path.join(dir, 'home'));
    const service = createService({ store, rootOf: async (sid) => (sid === 'bad' ? Promise.reject(new GraphError('Cannot find the workspace directory of this session.')) : root) });
    const call = async (method, args, { peer = owner, headers = { 'x-dsh-graph-view': '1', 'content-type': 'application/json' }, verb = 'POST' } = {}) => {
      const res = fakeResponse();
      await createRpcHandler(service)(fakeRequest(verb, headers, JSON.stringify({ method, args })), res, peer);
      await res.done;
      return { status: res.statusCode, json: JSON.parse(res.body) };
    };

    const built = await service.build('s1', { type: 'tree', root: '.', id: 'tree' });
    assert.equal(built.graph.id, 'tree');
    await service.set('s1', {
      id: 'topic', title: 'Topic',
      nodes: [{ id: 'doc', link: { type: 'file', path: 'docs/a.md', line: 40 } }, { id: 'bin', link: 'blob.bin' }, { id: 'gone', link: 'nope.txt' }, { id: 'dir', link: 'docs' }, { id: 'web', link: 'https://example.com' }],
    });

    const state = (await call('state', { sessionId: 's1' })).json.value;
    assert.equal(state.current, 'topic');
    assert.deepEqual(state.graphs.map((g) => g.id).sort(), ['topic', 'tree']);
    const shown = (await call('graph', { sessionId: 's1', id: 'topic' })).json.value;
    assert.equal(shown.graph.nodes[0].link.abs, path.join(root, 'docs', 'a.md'));
    assert.equal(shown.graph.nodes[4].link.abs, undefined);

    const preview = (await call('preview', { sessionId: 's1', id: 'topic', nodeId: 'doc' })).json.value;
    assert.equal(preview.kind, 'text');
    assert.equal(preview.startLine, 34);
    assert.equal(preview.lines[6], 'line 40');
    assert.equal(preview.lines.length, 40);
    assert.equal((await call('preview', { sessionId: 's1', id: 'topic', nodeId: 'bin' })).json.value.kind, 'binary');
    assert.equal((await call('preview', { sessionId: 's1', id: 'topic', nodeId: 'gone' })).json.value.kind, 'missing');
    assert.deepEqual((await call('preview', { sessionId: 's1', id: 'topic', nodeId: 'dir' })).json.value.entries, ['a.md']);
    assert.equal((await call('preview', { sessionId: 's1', id: 'topic', nodeId: 'web' })).json.value.kind, 'none');
    // The caller cannot name a path: only node ids of a stored graph are accepted.
    assert.equal((await call('preview', { sessionId: 's1', id: 'topic', nodeId: '../../etc/passwd', path: 'C:/Windows/win.ini' })).json.ok, false);
    assert.equal((await call('graph', { sessionId: 's1', id: '../workspace' })).json.ok, false);
    assert.equal((await call('state', { sessionId: 'bad' })).json.ok, false);
    assert.equal((await call('state', {})).json.ok, false);

    assert.equal((await call('state', { sessionId: 's1' }, { peer: null })).status, 403);
    assert.equal((await call('state', { sessionId: 's1' }, { peer: { principal: { kind: 'guest' } } })).status, 403);
    assert.equal((await call('state', { sessionId: 's1' }, { headers: { 'content-type': 'application/json' } })).status, 403);
    assert.equal((await call('state', { sessionId: 's1' }, { headers: { 'x-dsh-graph-view': '1', 'content-type': 'text/plain' } })).status, 403);
    assert.equal((await call('state', { sessionId: 's1' }, { verb: 'GET' })).status, 405);
    assert.equal((await call('constructor', { sessionId: 's1' })).status, 404);

    assert.deepEqual((await call('view.save', { sessionId: 's1', id: 'topic', view: { layout: 'grid', positions: { doc: [5, 6], other: [1, 1] } } })).json.value, { layout: 'grid', positions: { doc: [5, 6] } });
    assert.equal((await call('rename', { sessionId: 's1', id: 'topic', title: 'Renamed' })).json.value.title, 'Renamed');
    assert.deepEqual((await service.get('s1', 'topic')).record.view, { layout: 'grid', positions: { doc: [5, 6] } }, 'renaming keeps the arrangement');
    assert.equal((await call('rename', { sessionId: 's1', id: 'topic', title: ' ' })).json.ok, false);
    assert.equal((await call('select', { sessionId: 's1', id: 'tree' })).json.value, true);
    assert.equal((await service.state('s1')).current, 'tree');
    assert.equal((await call('remove', { sessionId: 's1', id: 'topic' })).json.value, true);
    assert.equal((await call('remove', { sessionId: 's1', id: 'topic' })).json.ok, false);
    await assert.rejects(service.update('s1', 'topic', {}), /No graph "topic"/);
    await assert.rejects(service.build('s1', { type: 'nope' }), /tree, links or code/);

    assert.equal(resolveFileLink({ type: 'file', path: 'x/y.md' }, { root: path.join(dir, 'elsewhere') }, root), path.join(dir, 'elsewhere', 'x', 'y.md'));
    assert.equal(resolveFileLink({ type: 'url', url: 'https://x' }, {}, root), undefined);
    assert.equal((await previewFile(path.join(root, 'docs', 'a.md'))).startLine, 1);
    assert.equal((await previewFile(path.join(root, 'docs', 'a.md'), 500)).lines.at(-1), 'line 80');
    await store.idle();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('library bundle hides loaders and leaves no globals', async () => {
  const handler = createLibraryHandler();
  const res = fakeResponse();
  await handler(fakeRequest('GET', {}), res, owner);
  await res.done;
  assert.equal(res.statusCode, 200);
  assert.match(res.headers['content-type'], /text\/javascript/);
  const denied = fakeResponse();
  await handler(fakeRequest('GET', {}), denied, undefined);
  assert.equal((await denied.done).statusCode, 403);
  const cachedRes = fakeResponse();
  await handler(fakeRequest('GET', { 'if-none-match': res.headers.etag }), cachedRes, owner);
  assert.equal((await cachedRes.done).statusCode, 304);
  // Evaluate it the way a page would, with an AMD loader present that must not be used.
  const vm = await import('node:vm');
  const sandbox = { define: Object.assign(() => assert.fail('define was called'), { amd: true }), cytoscape: 'previous', console };
  sandbox.globalThis = sandbox;
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(res.body.toString('utf8'), sandbox);
  const lib = sandbox.__dshGraphViewLib;
  assert.equal(typeof lib.cytoscape, 'function');
  assert.equal(lib.fcose, true);
  assert.equal(sandbox.cytoscape, 'previous');
  assert.equal(sandbox.layoutBase, undefined);
  assert.equal(sandbox.coseBase, undefined);
  // Headless layout run: the engine and the fcose extension work.
  // Built inside the context: cytoscape only accepts plain objects of its own realm.
  const xs = await vm.runInContext(
    `new Promise((resolve) => {
      const cy = __dshGraphViewLib.cytoscape({ headless: true, styleEnabled: false, elements: [{ data: { id: 'a' } }, { data: { id: 'b' } }, { data: { id: 'c' } }, { data: { id: 'ab', source: 'a', target: 'b' } }, { data: { id: 'bc', source: 'b', target: 'c' } }] });
      cy.layout({ name: 'fcose', animate: false, randomize: true, stop: () => resolve(cy.nodes().map((n) => n.position().x)) }).run();
    })`,
    sandbox,
  );
  assert.ok(new Set(xs.map((x) => Math.round(x))).size > 1, 'nodes were placed apart');
  const text = await readFile(path.resolve(here, '..', 'package.json'), 'utf8');
  assert.equal(JSON.parse(text).name, '@local/graph-view');
});
