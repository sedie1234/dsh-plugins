import { createHash } from 'node:crypto';
import { open, readFile, readdir, stat } from 'node:fs/promises';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { BUILDERS } from './lib/build.js';
import { GraphError, applyUpdate, degrees, describeLink, isGraphId, normalizeGraph, summarize } from './lib/model.js';
import { createStore } from './lib/store.js';

export const inject = ['tools', 'webServer'];

const VERSION = '0.1.0';
const RPC_ROUTE = '/x/graph-view/rpc';
const LIB_ROUTE = '/x/graph-view/assets/graph-lib.js';
const MAX_BODY = 2 * 1024 * 1024;
const PREVIEW_BYTES = 256 * 1024;
const PREVIEW_BEFORE = 6;
const PREVIEW_LINES = 40;

const errText = (e) => (e && e.message ? e.message : String(e));
const parseArgs = (args) => (typeof args === 'string' ? JSON.parse(args) : args ?? {});
const cut = (text, max) => (text.length > max ? text.slice(0, max - 1) + '…' : text);

const GUIDANCE = [
  '# Graph view',
  'The Graph tab in the right panel shows interactive node-link graphs that persist per workspace. The user can rearrange them, filter by category, and click a node to read its details and jump to the file, line, URL or graph it links to.',
  'draw.io (the Diagram panel, `diagram` skill) is the default for visualising structure. Use the Graph tab only when the user asks for the Graph tab, an explorable graph or `/graph`, or when the structure is too large to draw readably (well over about 60 items, such as a whole folder tree or a dependency web); then also offer a draw.io overview of the main parts.',
  'Use `graph_build` when the structure can be read from disk: `tree` for a folder layout, `links` for links between documents, `code` for import/include dependencies. Then refine the result with `graph_update` (rename nodes, set importance, add descriptions, remove noise) instead of rebuilding by hand. Use `graph_set` for graphs you author yourself, such as a topic map, an architecture overview, a call flow or a reading order.',
  'Make every node lead somewhere: give it a `link` (file path with `line` where it helps, URL, or another graph) and a one- or two-sentence `description`. `category` decides the colour: use a small, consistent set (about 3-8) and list them in `categories` when you want readable legend labels. `importance` (1-5) decides the size: 5 for the few entry points or central concepts, 3 for ordinary parts, 1 for details. Keep authored graphs readable, usually under about 150 nodes; split larger subjects into several graphs and connect them with `graph` links.',
  'Call `graph_get` before changing a graph the user may have asked about, and `graph_list` to find existing graphs. Messages that start with "[Graph question]" come from the Graph tab and name the nodes the user selected.',
].join('\n');

const SKILL = [
  '# Graph',
  '',
  'Build an interactive graph in the Graph tab of the right panel for what the user named: a project, a folder, a set of documents, a piece of code, or a topic. The text after `/graph` is the subject; when it is missing, ask what to graph.',
  '',
  'Use this skill only when the user asks for the Graph tab, an explorable graph or `/graph`, or when the subject is too large for a readable drawing (well over about 60 items). For other structure visualisation, use the `diagram` skill (draw.io), which is the default. When you build a large graph here, also offer a draw.io overview of its main groups.',
  '',
  '1. Decide what the subject is.',
  '   - A folder or project layout: `graph_build` with `type: "tree"`.',
  '   - Notes or documentation that link to each other: `graph_build` with `type: "links"`.',
  '   - Source code structure: `graph_build` with `type: "code"`; say that the result is regex-based when it matters.',
  '   - A topic, design, flow, or anything not on disk in that form: read the relevant material first, then author the graph with `graph_set`.',
  '2. `root` may be the workspace, a subfolder, or any absolute local folder, including folders the user appended. Start narrow; if the result is truncated, narrow `root`, add `exclude`, or raise `max_nodes`.',
  '3. Refine with `graph_update`: mark the few central nodes with importance 4-5, add short descriptions to the nodes the user is likely to click, remove noise such as generated files, and fix labels.',
  '4. Give nodes links (`{ type: "file", path, line }`, `{ type: "url", url }`, `{ type: "graph", graph }`) so the user can jump from a node to the real thing.',
  '5. Tell the user in one or two sentences what the graph shows and what stands out. The tab opens by itself; do not paste the node list into the chat.',
].join('\n');

const nodeSchema = {
  type: 'object',
  properties: {
    id: { type: 'string', description: 'Unique within the graph; edges and groups refer to it.' },
    label: { type: 'string', description: 'Short display text; defaults to id.' },
    category: { type: 'string', description: 'Decides the colour.' },
    importance: { type: 'integer', description: '1 (detail) to 5 (central); decides the size. Default 2.' },
    description: { type: 'string', description: 'One or two sentences shown in the node card.' },
    group: { type: 'string', description: 'Id of the parent or cluster node.' },
    link: {
      type: 'object',
      description: 'Where the node leads: { type: "file", path, line? } (path absolute or relative to the graph root), { type: "url", url }, { type: "appended", source, path, line? }, or { type: "graph", graph }.',
      properties: { type: { type: 'string' }, path: { type: 'string' }, line: { type: 'integer' }, url: { type: 'string' }, source: { type: 'string' }, graph: { type: 'string' } },
    },
    meta: { type: 'object', description: 'Small extra facts shown as key/value rows.' },
  },
  required: ['id'],
};
const edgeSchema = {
  type: 'object',
  properties: {
    source: { type: 'string' },
    target: { type: 'string' },
    label: { type: 'string' },
    kind: { type: 'string' },
    weight: { type: 'number' },
  },
  required: ['source', 'target'],
};
const categoriesSchema = {
  type: 'array',
  description: 'Legend entries: { id, label, color? } with color as a hex value. Unlisted categories get a colour automatically.',
  items: { type: 'object', properties: { id: { type: 'string' }, label: { type: 'string' }, color: { type: 'string' } }, required: ['id'] },
};
const textOutput = (extra = {}) => ({
  schema: { type: 'object', properties: { text: { type: 'string' }, id: { type: 'string' }, nodes: { type: 'integer' }, edges: { type: 'integer' }, ...extra }, required: ['text'] },
  render: (_args, value) => [{ type: 'text', text: value.text }],
});

/** Resolve a node's file link against the graph root, then the workspace root. */
export function resolveFileLink(link, graph, workspaceRoot) {
  if (!link || link.type !== 'file' || !link.path) return undefined;
  const base = graph.root && path.isAbsolute(graph.root) ? graph.root : workspaceRoot;
  return path.isAbsolute(link.path) ? path.normalize(link.path) : path.resolve(base, link.path);
}

/** Lines around `line` (or the head) of a text file, a folder listing, or the reason nothing can be shown. */
export async function previewFile(file, line) {
  let info;
  try {
    info = await stat(file);
  } catch {
    return { kind: 'missing', path: file };
  }
  if (info.isDirectory()) {
    let names = [];
    try {
      const items = await readdir(file, { withFileTypes: true });
      names = items
        .sort((a, b) => (a.isDirectory() === b.isDirectory() ? a.name.localeCompare(b.name) : a.isDirectory() ? -1 : 1))
        .map((d) => d.name + (d.isDirectory() ? '/' : ''));
    } catch {
      names = [];
    }
    return { kind: 'dir', path: file, entries: names.slice(0, 60), total: names.length };
  }
  if (!info.isFile()) return { kind: 'missing', path: file };
  const handle = await open(file, 'r');
  let text;
  try {
    const buffer = Buffer.alloc(Math.min(PREVIEW_BYTES, info.size));
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    const chunk = buffer.subarray(0, bytesRead);
    if (chunk.includes(0)) return { kind: 'binary', path: file, bytes: info.size };
    text = chunk.toString('utf8');
  } finally {
    await handle.close();
  }
  const all = text.split(/\r?\n/);
  const partial = info.size > PREVIEW_BYTES;
  if (partial) all.pop();
  const wanted = Number.isFinite(line) && line >= 1 ? Math.floor(line) : 0;
  let start = wanted ? Math.max(1, wanted - PREVIEW_BEFORE) : 1;
  if (start > all.length) start = Math.max(1, all.length - PREVIEW_LINES + 1);
  const lines = all.slice(start - 1, start - 1 + PREVIEW_LINES).map((l) => cut(l, 400));
  return { kind: 'text', path: file, bytes: info.size, startLine: start, line: wanted || undefined, lines, more: partial || start - 1 + lines.length < all.length };
}

/** The four UMD builds wrapped so they neither see an AMD loader nor leave globals behind. */
async function buildLibrary() {
  const require = createRequire(import.meta.url);
  const cytoscapeFile = require.resolve('cytoscape/dist/cytoscape.min.js');
  const parts = [];
  let fcose = true;
  try {
    const fcoseFile = require.resolve('cytoscape-fcose/cytoscape-fcose.js');
    const coseBaseFile = createRequire(fcoseFile).resolve('cose-base/cose-base.js');
    const layoutBaseFile = createRequire(coseBaseFile).resolve('layout-base/layout-base.js');
    for (const file of [layoutBaseFile, coseBaseFile, fcoseFile]) parts.push(await readFile(file, 'utf8'));
  } catch {
    fcose = false;
    parts.length = 0;
  }
  // Shadowing hides an AMD loader, CommonJS globals, and (for the extensions) a page-level cytoscape they would register with by themselves.
  const wrap = (code, extra = '') => `(function(){var define,exports,module${extra};\n${code}\n}).call(root);`;
  return [
    '(function(){',
    'var root={};var g=typeof globalThis!=="undefined"?globalThis:window;',
    'var had=Object.prototype.hasOwnProperty.call(g,"cytoscape"),prev=g.cytoscape;',
    ...parts.map((code) => wrap(code, ',cytoscape')),
    wrap(await readFile(cytoscapeFile, 'utf8')),
    'var cy=g.cytoscape||root.cytoscape;if(had)g.cytoscape=prev;else{try{delete g.cytoscape}catch(e){g.cytoscape=undefined}}',
    'var ok=false;try{if(cy&&root.cytoscapeFcose){cy.use(root.cytoscapeFcose);ok=true}}catch(e){ok=false}',
    `g.__dshGraphViewLib={cytoscape:cy,fcose:ok,version:${JSON.stringify(VERSION + (fcose ? '' : '-nofcose'))}};`,
    '})();',
  ].join('\n');
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(new GraphError('Request too large.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

const isOwner = (peer) => !!(peer && peer.principal && peer.principal.kind === 'owner');

/** The operations shared by the agent's tools and the Graph tab. */
export function createService({ store, rootOf }) {
  const need = async (sessionId, id) => {
    if (!isGraphId(id)) throw new GraphError(`"${id}" is not a graph id. Call graph_list to see the graphs of this workspace.`);
    const root = await rootOf(sessionId);
    const record = await store.get(root, id);
    if (!record) {
      const ids = (await store.list(root)).map((g) => g.id);
      throw new GraphError(`No graph "${id}" in this workspace.${ids.length ? ` Existing graphs: ${ids.slice(0, 20).join(', ')}.` : ' There are no graphs yet.'}`);
    }
    return { root, record };
  };
  return {
    rootOf,
    async state(sessionId) {
      const root = await rootOf(sessionId);
      const graphs = await store.list(root);
      let current = await store.current(root, sessionId);
      if (current && !graphs.some((g) => g.id === current)) current = undefined;
      return { workspaceRoot: root, rev: await store.rev(root), current: current ?? null, graphs };
    },
    async set(sessionId, input) {
      const root = await rootOf(sessionId);
      const { graph, warnings } = normalizeGraph(input);
      const existed = !!(await store.get(root, graph.id));
      await store.put(root, graph, { sessionId });
      return { graph, warnings, existed };
    },
    async update(sessionId, id, patch) {
      const { root, record } = await need(sessionId, id);
      const { graph, warnings, changes } = applyUpdate(record.graph, patch);
      await store.put(root, graph, { sessionId });
      return { graph, warnings, changes };
    },
    async get(sessionId, id) {
      const { root, record } = await need(sessionId, id);
      return { root, record };
    },
    async remove(sessionId, id) {
      await need(sessionId, id);
      await store.remove(await rootOf(sessionId), id);
      return true;
    },
    async rename(sessionId, id, title) {
      const text = String(title ?? '').trim();
      if (!text) throw new GraphError('The title is empty.');
      return this.update(sessionId, id, { title: text });
    },
    async build(sessionId, input) {
      const builder = BUILDERS[input.type];
      if (!builder) throw new GraphError('type must be tree, links or code.');
      const workspaceRoot = await rootOf(sessionId);
      const target = input.root ? path.resolve(workspaceRoot, String(input.root)) : workspaceRoot;
      if (input.id !== undefined && !isGraphId(String(input.id))) throw new GraphError('id must be 1-80 characters of letters, digits, ".", "_" or "-".');
      const built = await builder(target, input);
      const { graph, warnings } = normalizeGraph(built.graph);
      await store.put(workspaceRoot, graph, { sessionId });
      return { graph, notes: [...built.notes, ...warnings], stats: built.stats ?? {} };
    },
    async saveView(sessionId, id, view) {
      return store.setView(await rootOf(sessionId), id, view);
    },
    async select(sessionId, id) {
      const root = await rootOf(sessionId);
      if (id && !(await store.get(root, id))) return false;
      await store.setCurrent(root, sessionId, id || undefined);
      return true;
    },
    /** The graph as the tab draws it: file links carry their resolved absolute path. */
    async view(sessionId, id) {
      const { root, record } = await need(sessionId, id);
      const nodes = record.graph.nodes.map((node) => {
        const abs = resolveFileLink(node.link, record.graph, root);
        return abs ? { ...node, link: { ...node.link, abs } } : node;
      });
      await store.setCurrent(root, sessionId, id);
      return { graph: { ...record.graph, nodes }, view: record.view ?? {}, updatedAt: record.updatedAt };
    },
    /** Preview of the file one node links to; the path comes from the stored graph, never from the caller. */
    async preview(sessionId, id, nodeId) {
      const { root, record } = await need(sessionId, id);
      const node = record.graph.nodes.find((n) => n.id === nodeId);
      if (!node) throw new GraphError('That node is no longer in the graph.');
      const file = resolveFileLink(node.link, record.graph, root);
      if (!file) return { kind: 'none' };
      return previewFile(file, node.link.line);
    },
  };
}

export function createRpcHandler(service) {
  const sid = (a) => {
    const v = typeof a.sessionId === 'string' ? a.sessionId.trim() : '';
    if (!v) throw new GraphError('sessionId is required.');
    return v;
  };
  const methods = {
    state: (a) => service.state(sid(a)),
    graph: (a) => service.view(sid(a), String(a.id ?? '')),
    'view.save': (a) => service.saveView(sid(a), String(a.id ?? ''), a.view),
    select: (a) => service.select(sid(a), a.id ? String(a.id) : ''),
    rename: async (a) => {
      const { graph } = await service.rename(sid(a), String(a.id ?? ''), a.title);
      return { id: graph.id, title: graph.title };
    },
    remove: (a) => service.remove(sid(a), String(a.id ?? '')),
    preview: (a) => service.preview(sid(a), String(a.id ?? ''), String(a.nodeId ?? '')),
  };
  return async (req, res, peer) => {
    const send = (status, body) => {
      if (res.headersSent) return;
      res.statusCode = status;
      res.setHeader('content-type', 'application/json; charset=utf-8');
      res.setHeader('cache-control', 'no-store');
      res.end(JSON.stringify(body));
    };
    if (req.method !== 'POST') return send(405, { ok: false, error: { code: 'method', message: 'POST only' } });
    if (!isOwner(peer)) return send(403, { ok: false, error: { code: 'forbidden', message: 'Owner only' } });
    if (req.headers['x-dsh-graph-view'] !== '1' || !String(req.headers['content-type'] || '').startsWith('application/json')) {
      return send(403, { ok: false, error: { code: 'forbidden', message: 'Bad request headers' } });
    }
    let payload;
    try {
      payload = JSON.parse(await readBody(req));
    } catch (error) {
      return send(400, { ok: false, error: { code: 'bad-request', message: errText(error) } });
    }
    const fn = payload && typeof payload.method === 'string' && Object.prototype.hasOwnProperty.call(methods, payload.method) ? methods[payload.method] : undefined;
    if (!fn) return send(404, { ok: false, error: { code: 'unknown-method', message: 'Unknown method' } });
    try {
      send(200, { ok: true, value: await fn(payload.args && typeof payload.args === 'object' ? payload.args : {}) });
    } catch (error) {
      send(200, { ok: false, error: { code: error instanceof GraphError ? 'graph' : 'internal', message: errText(error) } });
    }
  };
}

export function createLibraryHandler(build = buildLibrary) {
  let cached;
  return async (req, res, peer) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.statusCode = 405;
      res.end();
      return;
    }
    if (!isOwner(peer)) {
      res.statusCode = 403;
      res.end();
      return;
    }
    try {
      if (!cached) {
        cached = build().then((code) => ({ body: Buffer.from(code, 'utf8'), etag: '"' + createHash('sha1').update(code).digest('hex').slice(0, 20) + '"' }));
        cached.catch(() => {
          cached = undefined;
        });
      }
      const lib = await cached;
      res.setHeader('etag', lib.etag);
      res.setHeader('cache-control', 'private, max-age=3600');
      if (req.headers['if-none-match'] === lib.etag) {
        res.statusCode = 304;
        res.end();
        return;
      }
      res.statusCode = 200;
      res.setHeader('content-type', 'text/javascript; charset=utf-8');
      res.setHeader('x-content-type-options', 'nosniff');
      res.setHeader('content-length', String(lib.body.length));
      res.end(req.method === 'HEAD' ? undefined : lib.body);
    } catch (error) {
      res.statusCode = 500;
      res.setHeader('content-type', 'text/plain; charset=utf-8');
      res.end('The graph library is not installed next to this plugin: ' + errText(error));
    }
  };
}

function noteLines(notes) {
  return notes.length ? '\n' + notes.map((n) => '- ' + n).join('\n') : '';
}

function nodeLine(node) {
  const bits = [node.id === node.label ? node.id : `${node.id} — ${node.label}`];
  if (node.category) bits.push(`[${node.category}]`);
  if (node.importance) bits.push(`importance ${node.importance}`);
  const link = describeLink(node.link);
  if (link) bits.push('→ ' + link);
  return bits.join(' ');
}

export function registerTools(ctx, service) {
  const session = (exec) => {
    const id = String(exec?.agent?.id ?? '');
    if (!id) throw new GraphError('This tool needs a session.');
    return id;
  };
  const shown = 'It is shown in the Graph tab of the right panel.';

  ctx.effect(
    () =>
      ctx.tools.register({
        name: 'graph_build',
        description:
          'Generate a graph from files on disk and show it in the Graph tab: `tree` (directory tree), `links` (links between md/html/txt documents, with unresolved targets marked), or `code` (import/require/include dependencies of JS/TS, Python and C/C++ files, regex-based and approximate). Replaces a graph with the same id.',
        parameters: {
          type: 'object',
          properties: {
            type: { type: 'string', enum: ['tree', 'links', 'code'] },
            root: { type: 'string', description: 'Folder to scan: absolute, or relative to the workspace. Defaults to the workspace root.' },
            id: { type: 'string', description: 'Graph id; defaults to "<folder>-<type>".' },
            title: { type: 'string' },
            depth: { type: 'integer', description: 'Folder levels below root. tree: default 4, at most 12. links and code: unlimited by default.' },
            include: { type: 'array', items: { type: 'string' }, description: 'Only files matching one of these globs, such as "src/**" or "*.md".' },
            exclude: { type: 'array', items: { type: 'string' }, description: 'Skip files and folders matching these globs. Version-control, dependency and build folders are always skipped.' },
            max_nodes: { type: 'integer', description: 'Node cap, default 600, at most 4000. Above it the result is truncated and says so.' },
            include_external: { type: 'boolean', description: 'links: add external sites as nodes. code: add external packages and system headers as nodes. Default false.' },
          },
          required: ['type'],
          additionalProperties: false,
        },
        output: textOutput(),
        guidance: { section: 'graph-view', order: 'TOOLS_SDK', text: GUIDANCE },
        presentCall: (args) => {
          const a = args && typeof args === 'object' ? args : {};
          return { card: 'generic', title: cut(`Build ${a.type ?? ''} graph ${a.root ?? ''}`.trim(), 120), kind: 'read' };
        },
        async execute(args, exec) {
          const { graph, notes } = await service.build(session(exec), parseArgs(args));
          return { id: graph.id, nodes: graph.nodes.length, edges: graph.edges.length, text: `${summarize(graph)}\n${shown} Refine it with graph_update.${noteLines(notes)}` };
        },
      }),
    'graph-view: graph_build',
  );

  ctx.effect(
    () =>
      ctx.tools.register({
        name: 'graph_set',
        description: 'Create or replace a graph you authored and show it in the Graph tab. A graph with the same id is replaced; positions the user arranged are kept for nodes that remain.',
        parameters: {
          type: 'object',
          properties: {
            id: { type: 'string', description: 'Stable id (letters, digits, ".", "_", "-"); defaults to a slug of the title.' },
            title: { type: 'string' },
            description: { type: 'string' },
            kind: { type: 'string', description: 'What the graph is, such as tree, links, code, topic, flow. tree starts in a hierarchical layout, the others force-directed.' },
            directed: { type: 'boolean', description: 'Draw arrowheads. Default true.' },
            root: { type: 'string', description: 'Absolute folder that relative file links resolve against; defaults to the workspace.' },
            nodes: { type: 'array', items: nodeSchema },
            edges: { type: 'array', items: edgeSchema },
            categories: categoriesSchema,
          },
          required: ['title', 'nodes'],
          additionalProperties: false,
        },
        output: textOutput(),
        presentCall: (args) => ({ card: 'generic', title: cut(`Draw graph ${args && typeof args === 'object' && args.title ? args.title : ''}`.trim(), 120), kind: 'other' }),
        async execute(args, exec) {
          const { graph, warnings, existed } = await service.set(session(exec), parseArgs(args));
          return { id: graph.id, nodes: graph.nodes.length, edges: graph.edges.length, text: `${existed ? 'Replaced' : 'Created'} graph. ${summarize(graph)}\n${shown}${noteLines(warnings)}` };
        },
      }),
    'graph-view: graph_set',
  );

  ctx.effect(
    () =>
      ctx.tools.register({
        name: 'graph_update',
        description: 'Change a stored graph without resending it: add, patch or remove nodes and edges, or change its title, description and categories. The Graph tab refreshes and keeps the user\'s arrangement.',
        parameters: {
          type: 'object',
          properties: {
            id: { type: 'string', description: 'Graph id.' },
            title: { type: 'string' },
            description: { type: 'string' },
            kind: { type: 'string' },
            directed: { type: 'boolean' },
            categories: categoriesSchema,
            add_nodes: { type: 'array', items: nodeSchema },
            update_nodes: { type: 'array', items: nodeSchema, description: 'Each entry names an existing node id and the fields to change; a field set to null is removed.' },
            remove_nodes: { type: 'array', items: { type: 'string' }, description: 'Node ids; their edges go with them.' },
            add_edges: { type: 'array', items: edgeSchema },
            remove_edges: { type: 'array', items: edgeSchema, description: 'Edges matching source and target (and kind or label when given).' },
          },
          required: ['id'],
          additionalProperties: false,
        },
        output: textOutput(),
        presentCall: (args) => ({ card: 'generic', title: cut(`Update graph ${args && typeof args === 'object' && args.id ? args.id : ''}`.trim(), 120), kind: 'other' }),
        async execute(args, exec) {
          const { id, ...patch } = parseArgs(args);
          const { graph, warnings, changes } = await service.update(session(exec), String(id ?? ''), patch);
          const parts = [];
          if (changes.addedNodes) parts.push(`${changes.addedNodes} node(s) added`);
          if (changes.updatedNodes) parts.push(`${changes.updatedNodes} updated`);
          if (changes.removedNodes) parts.push(`${changes.removedNodes} removed`);
          if (changes.addedEdges) parts.push(`${changes.addedEdges} edge(s) added`);
          if (changes.removedEdges) parts.push(`${changes.removedEdges} edge(s) removed`);
          return { id: graph.id, nodes: graph.nodes.length, edges: graph.edges.length, text: `Updated graph "${graph.title}" (${parts.join(', ') || 'properties changed'}): now ${graph.nodes.length} nodes, ${graph.edges.length} edges.${noteLines(warnings)}` };
        },
      }),
    'graph-view: graph_update',
  );

  ctx.effect(
    () =>
      ctx.tools.register({
        name: 'graph_get',
        description: 'Read a stored graph: a summary and a page of its nodes, or one node with its neighbours.',
        parameters: {
          type: 'object',
          properties: {
            id: { type: 'string', description: 'Graph id.' },
            node: { type: 'string', description: 'Node id: return this node in full with its incoming and outgoing neighbours.' },
            query: { type: 'string', description: 'Only nodes whose id, label or description contains this text.' },
            category: { type: 'string', description: 'Only nodes of this category.' },
            offset: { type: 'integer', description: 'First node of the page, default 0.' },
            limit: { type: 'integer', description: 'Nodes per page, default 60, at most 300.' },
            edges: { type: 'boolean', description: 'Also list the edges among the returned nodes. Default false.' },
          },
          required: ['id'],
          additionalProperties: false,
        },
        output: textOutput(),
        isConcurrencySafe: () => true,
        presentCall: (args) => ({ card: 'generic', title: cut(`Read graph ${args && typeof args === 'object' && args.id ? args.id : ''}`.trim(), 120), kind: 'read' }),
        async execute(args, exec) {
          const input = parseArgs(args);
          const { record } = await service.get(session(exec), String(input.id ?? ''));
          const graph = record.graph;
          if (input.node !== undefined && input.node !== null) {
            const node = graph.nodes.find((n) => n.id === String(input.node));
            if (!node) throw new GraphError(`No node "${input.node}" in graph ${graph.id}. Use query to search.`);
            const label = new Map(graph.nodes.map((n) => [n.id, n.label]));
            const out = graph.edges.filter((e) => e.source === node.id);
            const inc = graph.edges.filter((e) => e.target === node.id);
            const edgeText = (e, other) => `${other}${label.get(other) && label.get(other) !== other ? ` (${label.get(other)})` : ''}${e.label ? ` — ${e.label}` : e.kind ? ` — ${e.kind}` : ''}`;
            const lines = [nodeLine(node)];
            if (node.description) lines.push('Description: ' + node.description);
            if (node.group) lines.push('Group: ' + node.group);
            if (node.meta) lines.push('Meta: ' + JSON.stringify(node.meta));
            lines.push(`Outgoing (${out.length}): ${out.slice(0, 40).map((e) => edgeText(e, e.target)).join('; ') || 'none'}${out.length > 40 ? '; …' : ''}`);
            lines.push(`Incoming (${inc.length}): ${inc.slice(0, 40).map((e) => edgeText(e, e.source)).join('; ') || 'none'}${inc.length > 40 ? '; …' : ''}`);
            return { id: graph.id, nodes: graph.nodes.length, edges: graph.edges.length, text: lines.join('\n') };
          }
          const query = typeof input.query === 'string' ? input.query.trim().toLowerCase() : '';
          const category = typeof input.category === 'string' ? input.category.trim() : '';
          let nodes = graph.nodes;
          if (category) nodes = nodes.filter((n) => n.category === category);
          if (query) nodes = nodes.filter((n) => n.id.toLowerCase().includes(query) || n.label.toLowerCase().includes(query) || (n.description ?? '').toLowerCase().includes(query));
          const offset = Math.max(0, Math.floor(Number(input.offset) || 0));
          const limit = Math.min(300, Math.max(1, Math.floor(Number(input.limit) || 60)));
          const page = nodes.slice(offset, offset + limit);
          const lines = [summarize(graph)];
          if (graph.description) lines.push(graph.description);
          lines.push('', `Nodes ${page.length ? offset + 1 : 0}-${offset + page.length} of ${nodes.length}${query || category ? ' matching' : ''}:`);
          for (const node of page) lines.push('- ' + nodeLine(node));
          if (offset + page.length < nodes.length) lines.push(`… ${nodes.length - offset - page.length} more; continue with offset ${offset + page.length}.`);
          if (input.edges) {
            const ids = new Set(page.map((n) => n.id));
            const among = graph.edges.filter((e) => ids.has(e.source) && ids.has(e.target));
            lines.push('', `Edges among these nodes (${among.length}):`);
            for (const e of among.slice(0, 400)) lines.push(`- ${e.source} → ${e.target}${e.label ? ` (${e.label})` : e.kind ? ` (${e.kind})` : ''}`);
            if (among.length > 400) lines.push(`… ${among.length - 400} more.`);
          } else {
            const { incoming } = degrees(graph);
            const hubs = [...incoming].sort((a, b) => b[1] - a[1]).slice(0, 5);
            if (hubs.length) lines.push('', 'Most linked-to: ' + hubs.map(([id, n]) => `${id} (${n})`).join(', '));
          }
          return { id: graph.id, nodes: graph.nodes.length, edges: graph.edges.length, text: lines.join('\n') };
        },
      }),
    'graph-view: graph_get',
  );

  ctx.effect(
    () =>
      ctx.tools.register({
        name: 'graph_list',
        description: 'List the graphs stored for this workspace.',
        parameters: { type: 'object', properties: {}, additionalProperties: false },
        output: textOutput({ count: { type: 'integer' } }),
        isConcurrencySafe: () => true,
        presentCall: () => ({ card: 'generic', title: 'List graphs', kind: 'read' }),
        async execute(_args, exec) {
          const state = await service.state(session(exec));
          if (state.graphs.length === 0) return { count: 0, text: 'No graphs in this workspace yet.' };
          const lines = state.graphs.map((g) => `- ${g.id} — "${g.title}" (${g.kind}, ${g.nodes} nodes, ${g.edges} edges)${g.id === state.current ? ' — open in the Graph tab' : ''}`);
          return { count: state.graphs.length, text: `Graphs in this workspace (${state.graphs.length}):\n${lines.join('\n')}` };
        },
      }),
    'graph-view: graph_list',
  );

  ctx.effect(
    () =>
      ctx.tools.register({
        name: 'graph_remove',
        description: 'Delete a stored graph, including the arrangement the user saved for it.',
        parameters: { type: 'object', properties: { id: { type: 'string', description: 'Graph id.' } }, required: ['id'], additionalProperties: false },
        output: textOutput(),
        presentCall: (args) => ({ card: 'generic', title: cut(`Delete graph ${args && typeof args === 'object' && args.id ? args.id : ''}`.trim(), 120), kind: 'delete' }),
        async execute(args, exec) {
          const id = String(parseArgs(args).id ?? '');
          await service.remove(session(exec), id);
          return { id, text: `Deleted graph ${id}.` };
        },
      }),
    'graph-view: graph_remove',
  );
}

export function apply(ctx) {
  const home = process.env.DSH_HOME || path.join(os.homedir(), '.dsh');
  const store = createStore(path.join(home, 'plugins', 'graph-view'));
  const rootOf = async (sessionId) => {
    const files = ctx.get('workspaceFiles');
    const scope = files ? await files.scopeOf(sessionId).catch(() => undefined) : undefined;
    if (!scope || !scope.workspaceRoot) throw new GraphError('Cannot find the workspace directory of this session.');
    return scope.workspaceRoot;
  };
  const service = createService({ store, rootOf });
  ctx.effect(() => ctx.webServer.register({ kind: 'exact', path: RPC_ROUTE, auth: 'required', handler: createRpcHandler(service) }), 'graph-view: rpc route');
  ctx.effect(() => ctx.webServer.register({ kind: 'exact', path: LIB_ROUTE, auth: 'required', handler: createLibraryHandler() }), 'graph-view: library route');
  registerTools(ctx, service);
  // `/graph <path or topic>` for the user, and the same workflow for the model.
  ctx.inject(['skills'], (skillCtx) => {
    skillCtx.effect(
      () =>
        skillCtx.skills.register({
          name: 'graph',
          description: 'Build an interactive, explorable graph in the Graph tab of the right panel, for large structures or when the user asks for the Graph tab.',
          whenToUse: 'The user asks for the Graph tab, an interactive or explorable graph, or types /graph; or a structure is too large to draw readably (well over about 60 items). For other structure visualisation use the diagram skill (draw.io).',
          content: SKILL,
          source: 'runtime',
        }),
      'graph-view: graph skill',
    );
  });
}
