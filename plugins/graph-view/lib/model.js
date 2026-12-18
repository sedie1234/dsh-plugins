/** Graph model: validation, size caps, incremental updates, and bounded text summaries. Pure functions, no I/O. */

export const LIMITS = {
  nodes: 5000,
  edges: 20000,
  id: 200,
  label: 200,
  title: 200,
  description: 2000,
  metaChars: 2000,
  categories: 60,
  bytes: 6 * 1024 * 1024,
};

export class GraphError extends Error {
  constructor(message) {
    super(message);
    this.name = 'GraphError';
  }
}

const GRAPH_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;
const COLOR = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const LINK_TYPES = new Set(['file', 'url', 'appended', 'graph']);

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const str = (v, max) => {
  if (v === undefined || v === null) return '';
  const s = String(v).trim();
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
};

/** Turn a title into a graph id. */
export function slugify(text) {
  const slug = String(text ?? '')
    .normalize('NFKD')
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/^[-._]+|[-._]+$/g, '')
    .slice(0, 60)
    .replace(/[-._]+$/g, '');
  return slug || '';
}

export function isGraphId(id) {
  return typeof id === 'string' && GRAPH_ID.test(id) && !id.endsWith('.') && !id.includes('..');
}

function cleanLink(raw, where) {
  if (raw === undefined || raw === null) return undefined;
  // A bare string is a file path, or a URL when it looks like one.
  if (typeof raw === 'string') {
    const text = raw.trim();
    if (!text) return undefined;
    return /^https?:\/\//i.test(text) ? { type: 'url', url: text } : { type: 'file', path: text };
  }
  if (!isObject(raw)) throw new GraphError(`${where}: link must be an object.`);
  const type = raw.type ?? (raw.url ? 'url' : raw.graph ? 'graph' : raw.source ? 'appended' : 'file');
  if (!LINK_TYPES.has(type)) throw new GraphError(`${where}: link.type must be file, url, appended or graph.`);
  const line = Number.isFinite(Number(raw.line)) && Number(raw.line) >= 1 ? Math.floor(Number(raw.line)) : undefined;
  if (type === 'file') {
    const path = str(raw.path, 1000);
    if (!path) throw new GraphError(`${where}: a file link needs path.`);
    return line ? { type, path, line } : { type, path };
  }
  if (type === 'url') {
    const url = str(raw.url, 2000);
    if (!/^https?:\/\//i.test(url)) throw new GraphError(`${where}: a url link needs an http(s) url.`);
    return { type, url };
  }
  if (type === 'appended') {
    const source = str(raw.source, 200);
    const path = str(raw.path, 1000);
    if (!source) throw new GraphError(`${where}: an appended link needs source.`);
    return line ? { type, source, path, line } : { type, source, path };
  }
  const graph = str(raw.graph, 80);
  if (!isGraphId(graph)) throw new GraphError(`${where}: a graph link needs the id of another graph.`);
  return { type, graph };
}

function cleanMeta(raw, where) {
  if (raw === undefined || raw === null) return undefined;
  if (!isObject(raw)) throw new GraphError(`${where}: meta must be an object.`);
  let text;
  try {
    text = JSON.stringify(raw);
  } catch {
    throw new GraphError(`${where}: meta must be JSON.`);
  }
  if (text.length > LIMITS.metaChars) throw new GraphError(`${where}: meta is larger than ${LIMITS.metaChars} characters.`);
  return text === '{}' ? undefined : JSON.parse(text);
}

function cleanNode(raw, index) {
  const where = `nodes[${index}]`;
  if (!isObject(raw)) throw new GraphError(`${where} must be an object.`);
  const id = raw.id === undefined || raw.id === null ? '' : String(raw.id).trim();
  if (!id) throw new GraphError(`${where} needs an id.`);
  if (id.length > LIMITS.id) throw new GraphError(`${where}: id is longer than ${LIMITS.id} characters.`);
  const node = { id, label: str(raw.label, LIMITS.label) || id };
  const category = str(raw.category, 60);
  if (category) node.category = category;
  if (raw.importance !== undefined && raw.importance !== null) {
    const n = Number(raw.importance);
    if (!Number.isFinite(n)) throw new GraphError(`${where}: importance must be a number from 1 to 5.`);
    node.importance = Math.min(5, Math.max(1, Math.round(n)));
  }
  const description = str(raw.description, LIMITS.description);
  if (description) node.description = description;
  if (raw.group !== undefined && raw.group !== null && String(raw.group).trim()) node.group = String(raw.group).trim();
  const link = cleanLink(raw.link, where);
  if (link) node.link = link;
  const meta = cleanMeta(raw.meta, where);
  if (meta) node.meta = meta;
  return node;
}

function cleanEdge(raw, index) {
  const where = `edges[${index}]`;
  if (!isObject(raw)) throw new GraphError(`${where} must be an object.`);
  const source = raw.source === undefined || raw.source === null ? '' : String(raw.source).trim();
  const target = raw.target === undefined || raw.target === null ? '' : String(raw.target).trim();
  if (!source || !target) throw new GraphError(`${where} needs source and target.`);
  const edge = { source, target };
  const label = str(raw.label, 120);
  if (label) edge.label = label;
  const kind = str(raw.kind, 40);
  if (kind) edge.kind = kind;
  if (raw.weight !== undefined && raw.weight !== null) {
    const w = Number(raw.weight);
    if (Number.isFinite(w) && w > 0) edge.weight = Math.min(1e6, w);
  }
  return edge;
}

/**
 * Validate and normalise a graph.
 * @returns {{ graph: object, warnings: string[] }}
 */
export function normalizeGraph(input, options = {}) {
  if (!isObject(input)) throw new GraphError('The graph must be an object.');
  const warnings = [];
  const title = str(input.title, LIMITS.title);
  let id = input.id === undefined || input.id === null ? '' : String(input.id).trim();
  if (!id) id = slugify(title) || options.fallbackId || '';
  if (!isGraphId(id)) throw new GraphError('id must be 1-80 characters of letters, digits, ".", "_" or "-", starting with a letter or digit.');
  const graph = { id, title: title || id };
  const description = str(input.description, LIMITS.description);
  if (description) graph.description = description;
  graph.kind = str(input.kind, 40) || 'topic';
  graph.directed = input.directed === undefined || input.directed === null ? true : !!input.directed;
  const root = str(input.root, 1000);
  if (root) graph.root = root;

  if (!Array.isArray(input.nodes)) throw new GraphError('nodes must be an array.');
  if (input.nodes.length > LIMITS.nodes) throw new GraphError(`Too many nodes (${input.nodes.length}); the limit is ${LIMITS.nodes}. Narrow the scope or raise the level of detail.`);
  const ids = new Set();
  graph.nodes = input.nodes.map((raw, i) => {
    const node = cleanNode(raw, i);
    if (ids.has(node.id)) throw new GraphError(`Duplicate node id "${node.id}".`);
    ids.add(node.id);
    return node;
  });
  let droppedGroups = 0;
  for (const node of graph.nodes) {
    if (node.group !== undefined && (!ids.has(node.group) || node.group === node.id)) {
      delete node.group;
      droppedGroups += 1;
    }
  }
  if (droppedGroups) warnings.push(`${droppedGroups} node(s) named a group that is not a node id; the group was dropped.`);

  const rawEdges = input.edges === undefined || input.edges === null ? [] : input.edges;
  if (!Array.isArray(rawEdges)) throw new GraphError('edges must be an array.');
  if (rawEdges.length > LIMITS.edges) throw new GraphError(`Too many edges (${rawEdges.length}); the limit is ${LIMITS.edges}.`);
  const missing = [];
  const seen = new Set();
  graph.edges = [];
  let duplicates = 0;
  rawEdges.forEach((raw, i) => {
    const edge = cleanEdge(raw, i);
    if (!ids.has(edge.source)) missing.push(`edges[${i}].source "${edge.source}"`);
    if (!ids.has(edge.target)) missing.push(`edges[${i}].target "${edge.target}"`);
    const key = edge.source + '\u0000' + edge.target + '\u0000' + (edge.kind ?? '') + '\u0000' + (edge.label ?? '');
    if (seen.has(key)) {
      duplicates += 1;
      return;
    }
    seen.add(key);
    graph.edges.push(edge);
  });
  if (missing.length) {
    throw new GraphError(`Edges reference unknown node ids: ${missing.slice(0, 5).join(', ')}${missing.length > 5 ? ` and ${missing.length - 5} more` : ''}.`);
  }
  if (duplicates) warnings.push(`${duplicates} duplicate edge(s) were merged.`);

  if (input.categories !== undefined && input.categories !== null) {
    if (!Array.isArray(input.categories)) throw new GraphError('categories must be an array.');
    if (input.categories.length > LIMITS.categories) throw new GraphError(`Too many categories; the limit is ${LIMITS.categories}.`);
    const catIds = new Set();
    graph.categories = [];
    input.categories.forEach((raw, i) => {
      if (!isObject(raw)) throw new GraphError(`categories[${i}] must be an object.`);
      const cid = str(raw.id, 60);
      if (!cid) throw new GraphError(`categories[${i}] needs an id.`);
      if (catIds.has(cid)) return;
      catIds.add(cid);
      const category = { id: cid, label: str(raw.label, 80) || cid };
      if (raw.color !== undefined && raw.color !== null && raw.color !== '') {
        if (!COLOR.test(String(raw.color))) throw new GraphError(`categories[${i}].color must be a hex colour such as #3b82f6.`);
        category.color = String(raw.color);
      }
      graph.categories.push(category);
    });
    if (graph.categories.length === 0) delete graph.categories;
  }

  if (Buffer.byteLength(JSON.stringify(graph)) > LIMITS.bytes) throw new GraphError('The graph is too large to store (over 6 MB). Shorten descriptions or split it.');
  return { graph, warnings };
}

const asList = (v, name) => {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) throw new GraphError(`${name} must be an array.`);
  return v;
};

/**
 * Apply an incremental patch and re-validate.
 * @returns {{ graph: object, warnings: string[], changes: object }}
 */
export function applyUpdate(current, patch) {
  if (!isObject(patch)) throw new GraphError('The update must be an object.');
  const next = JSON.parse(JSON.stringify(current));
  const changes = { addedNodes: 0, updatedNodes: 0, removedNodes: 0, addedEdges: 0, removedEdges: 0 };
  for (const key of ['title', 'description', 'kind', 'directed', 'root', 'categories']) {
    if (patch[key] !== undefined) {
      if (patch[key] === null) delete next[key];
      else next[key] = patch[key];
    }
  }

  const removeIds = new Set(asList(patch.remove_nodes, 'remove_nodes').map((id) => String(id)));
  if (removeIds.size) {
    const before = next.nodes.length;
    next.nodes = next.nodes.filter((n) => !removeIds.has(n.id));
    changes.removedNodes = before - next.nodes.length;
    const edgesBefore = next.edges.length;
    next.edges = next.edges.filter((e) => !removeIds.has(e.source) && !removeIds.has(e.target));
    changes.removedEdges += edgesBefore - next.edges.length;
    for (const node of next.nodes) if (node.group !== undefined && removeIds.has(node.group)) delete node.group;
  }

  const byId = new Map(next.nodes.map((n) => [n.id, n]));
  const unknown = [];
  for (const raw of asList(patch.update_nodes, 'update_nodes')) {
    if (!isObject(raw) || raw.id === undefined) throw new GraphError('Each update_nodes entry needs an id.');
    const node = byId.get(String(raw.id));
    if (!node) {
      unknown.push(String(raw.id));
      continue;
    }
    for (const [key, value] of Object.entries(raw)) {
      if (key === 'id') continue;
      if (value === null) delete node[key];
      else node[key] = value;
    }
    changes.updatedNodes += 1;
  }
  if (unknown.length) throw new GraphError(`update_nodes names unknown node ids: ${unknown.slice(0, 5).join(', ')}${unknown.length > 5 ? ` and ${unknown.length - 5} more` : ''}.`);

  for (const raw of asList(patch.add_nodes, 'add_nodes')) {
    if (!isObject(raw) || raw.id === undefined) throw new GraphError('Each add_nodes entry needs an id.');
    const id = String(raw.id).trim();
    if (byId.has(id)) throw new GraphError(`add_nodes: node "${id}" already exists; use update_nodes to change it.`);
    next.nodes.push(raw);
    byId.set(id, raw);
    changes.addedNodes += 1;
  }

  for (const raw of asList(patch.remove_edges, 'remove_edges')) {
    if (!isObject(raw)) throw new GraphError('Each remove_edges entry needs source and target.');
    const before = next.edges.length;
    next.edges = next.edges.filter(
      (e) => !(e.source === String(raw.source) && e.target === String(raw.target) && (raw.kind === undefined || e.kind === raw.kind) && (raw.label === undefined || e.label === raw.label)),
    );
    changes.removedEdges += before - next.edges.length;
  }
  const addEdges = asList(patch.add_edges, 'add_edges');
  next.edges.push(...addEdges);
  const edgeCountBefore = next.edges.length - addEdges.length;

  const result = normalizeGraph(next);
  changes.addedEdges = Math.max(0, result.graph.edges.length - edgeCountBefore);
  return { ...result, changes };
}

/** Degree maps of a graph. */
export function degrees(graph) {
  const incoming = new Map();
  const outgoing = new Map();
  for (const e of graph.edges) {
    outgoing.set(e.source, (outgoing.get(e.source) ?? 0) + 1);
    incoming.set(e.target, (incoming.get(e.target) ?? 0) + 1);
  }
  return { incoming, outgoing };
}

export function describeLink(link) {
  if (!link) return '';
  if (link.type === 'file') return link.path + (link.line ? ':' + link.line : '');
  if (link.type === 'url') return link.url;
  if (link.type === 'appended') return `${link.source}:${link.path}${link.line ? ':' + link.line : ''}`;
  return 'graph ' + link.graph;
}

/** One-paragraph summary for tool results. */
export function summarize(graph) {
  const counts = new Map();
  for (const n of graph.nodes) counts.set(n.category ?? '(none)', (counts.get(n.category ?? '(none)') ?? 0) + 1);
  const categories = [...counts].sort((a, b) => b[1] - a[1]);
  const top = [...graph.nodes].sort((a, b) => (b.importance ?? 2) - (a.importance ?? 2)).slice(0, 8);
  const lines = [`Graph "${graph.title}" (id ${graph.id}, ${graph.kind}, ${graph.directed ? 'directed' : 'undirected'}): ${graph.nodes.length} nodes, ${graph.edges.length} edges.`];
  if (graph.root) lines.push(`Root: ${graph.root}`);
  if (categories.length) lines.push('Categories: ' + categories.slice(0, 12).map(([c, n]) => `${c} ${n}`).join(', ') + (categories.length > 12 ? `, and ${categories.length - 12} more` : ''));
  if (top.length) lines.push('Most important: ' + top.map((n) => `${n.label}${n.importance ? ` (${n.importance})` : ''}`).join(', '));
  return lines.join('\n');
}

export function listEntry(graph, extra = {}) {
  return { id: graph.id, title: graph.title, kind: graph.kind, nodes: graph.nodes.length, edges: graph.edges.length, ...extra };
}
