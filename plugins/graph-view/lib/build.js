/** Deterministic graph generators: directory tree, document links, code dependencies. Regex-based and bounded. */
import { lstat, readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { GraphError, slugify } from './model.js';

export const IGNORED_DIRS = new Set([
  '.git', '.hg', '.svn', 'node_modules', '.pnpm', '.ignored', 'dist', 'build', 'out', 'target', '.next', '.nuxt', '.cache', '.turbo',
  '__pycache__', '.venv', 'venv', '.tox', '.mypy_cache', '.pytest_cache', '.idea', '.vscode', '.vs', 'coverage', '.gradle', 'Pods', '.DS_Store',
]);

const MAX_SCAN = 20000;
const MAX_FILE_BYTES = 1024 * 1024;
const DEFAULT_NODES = 600;
const HARD_NODES = 4000;

const CATEGORY_BY_EXT = {
  code: ['js', 'mjs', 'cjs', 'jsx', 'ts', 'tsx', 'mts', 'cts', 'py', 'c', 'h', 'cc', 'cpp', 'cxx', 'hpp', 'hh', 'hxx', 'cs', 'java', 'kt', 'go', 'rs', 'rb', 'php', 'swift', 'lua', 'sh', 'ps1', 'bat', 'sql', 'vue', 'svelte', 'm', 'mm', 'scala', 'r', 'dart'],
  document: ['md', 'markdown', 'mdx', 'txt', 'rst', 'adoc', 'pdf', 'doc', 'docx', 'ppt', 'pptx', 'odt', 'tex', 'html', 'htm'],
  config: ['json', 'yaml', 'yml', 'toml', 'ini', 'cfg', 'conf', 'env', 'xml', 'lock', 'properties', 'editorconfig', 'gitignore'],
  data: ['csv', 'tsv', 'xls', 'xlsx', 'parquet', 'db', 'sqlite', 'jsonl', 'ndjson', 'npy', 'h5', 'mat'],
  image: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'ico', 'bmp', 'tif', 'tiff', 'drawio'],
  style: ['css', 'scss', 'sass', 'less', 'styl'],
};
const EXT_CATEGORY = new Map();
for (const [category, list] of Object.entries(CATEGORY_BY_EXT)) for (const ext of list) EXT_CATEGORY.set(ext, category);

export const BUILD_CATEGORIES = {
  folder: 'Folder', code: 'Code', document: 'Document', config: 'Config', data: 'Data', image: 'Image', style: 'Style', other: 'Other',
  unresolved: 'Unresolved', external: 'External', file: 'Other file',
  javascript: 'JavaScript', typescript: 'TypeScript', python: 'Python', 'c-cpp': 'C / C++',
};

const posix = (p) => p.split(path.sep).join('/');
const extOf = (name) => {
  const base = name.toLowerCase();
  const dot = base.lastIndexOf('.');
  return dot <= 0 ? (base.startsWith('.') ? base.slice(1) : '') : base.slice(dot + 1);
};
export const fileCategory = (name) => EXT_CATEGORY.get(extOf(name)) ?? 'other';

/** Translate a glob (`*`, `**`, `?`) into a RegExp over POSIX relative paths; a pattern without `/` matches the base name at any depth. */
export function globToRegExp(glob) {
  let pattern = String(glob).trim().replace(/\\/g, '/').replace(/^\.\//, '');
  if (!pattern) return null;
  const anchored = pattern.includes('/');
  if (pattern.endsWith('/')) pattern += '**';
  let out = '';
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i];
    if (ch === '*') {
      if (pattern[i + 1] === '*') {
        i += 1;
        if (pattern[i + 1] === '/') {
          i += 1;
          out += '(?:.*/)?';
        } else out += '.*';
      } else out += '[^/]*';
    } else if (ch === '?') out += '[^/]';
    else out += ch.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp((anchored ? '^' : '(?:^|/)') + out + '(?:/.*)?$', 'i');
}

function matchers(list) {
  return (Array.isArray(list) ? list : []).map(globToRegExp).filter(Boolean);
}

/** Quantile scale of positive values onto importance 1-5. */
export function importanceScale(values) {
  const sorted = values.filter((v) => v > 0).sort((a, b) => a - b);
  if (sorted.length === 0) return () => 1;
  const cut = (q) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
  const marks = [cut(0.5), cut(0.75), cut(0.9), cut(0.97)];
  return (v) => {
    if (!(v > 0)) return 1;
    let level = 1;
    for (const mark of marks) if (v > mark) level += 1;
    return Math.min(5, v >= sorted[sorted.length - 1] && sorted.length > 1 ? Math.max(level, 4) : level);
  };
}

/**
 * Walk a directory breadth-first without following links.
 * @returns {{ entries: Array<{ rel, name, dir, size, depth, parent }>, truncated: boolean, skippedDeeper: number }}
 */
export async function walk(root, options = {}) {
  const maxDepth = options.depth ?? Infinity;
  const maxEntries = Math.min(options.maxEntries ?? MAX_SCAN, MAX_SCAN);
  const include = matchers(options.include);
  const exclude = matchers(options.exclude);
  const entries = [];
  let truncated = false;
  let skippedDeeper = 0;
  let queue = [{ abs: root, rel: '', depth: 0 }];
  while (queue.length && !truncated) {
    const next = [];
    for (const dir of queue) {
      let items;
      try {
        items = await readdir(dir.abs, { withFileTypes: true });
      } catch {
        continue;
      }
      items.sort((a, b) => (a.isDirectory() === b.isDirectory() ? a.name.localeCompare(b.name) : a.isDirectory() ? -1 : 1));
      for (const item of items) {
        if (item.isSymbolicLink()) continue;
        const isDir = item.isDirectory();
        if (!isDir && !item.isFile()) continue;
        if (isDir && IGNORED_DIRS.has(item.name)) continue;
        const rel = dir.rel ? dir.rel + '/' + item.name : item.name;
        if (exclude.some((re) => re.test(rel))) continue;
        if (!isDir && include.length && !include.some((re) => re.test(rel))) continue;
        if (dir.depth + 1 > maxDepth) {
          skippedDeeper += 1;
          continue;
        }
        if (entries.length >= maxEntries) {
          truncated = true;
          break;
        }
        const abs = path.join(dir.abs, item.name);
        let size = 0;
        if (!isDir && options.sizes !== false) {
          try {
            size = (await lstat(abs)).size;
          } catch {
            size = 0;
          }
        }
        entries.push({ rel, name: item.name, dir: isDir, size, depth: dir.depth + 1, parent: dir.rel });
        if (isDir) next.push({ abs, rel, depth: dir.depth + 1 });
      }
      if (truncated) break;
    }
    queue = next;
  }
  return { entries, truncated, skippedDeeper };
}

async function assertDirectory(root) {
  let stat;
  try {
    stat = await lstat(root);
  } catch {
    throw new GraphError(`The folder does not exist: ${root}`);
  }
  if (!stat.isDirectory()) throw new GraphError(`Not a folder: ${root}`);
}

const nodeCap = (n) => Math.min(HARD_NODES, Math.max(10, Math.floor(Number(n) || DEFAULT_NODES)));
const titleOf = (root, suffix) => `${path.basename(root) || root} ${suffix}`;
const idOf = (options, root, suffix) => options.id || slugify(`${path.basename(root) || 'root'}-${suffix}`) || suffix;

function categoriesFor(nodes) {
  const used = new Set(nodes.map((n) => n.category).filter(Boolean));
  return [...used].map((id) => ({ id, label: BUILD_CATEGORIES[id] ?? id }));
}

// ------------------------------------------------------------------ tree
export async function buildTree(root, options = {}) {
  await assertDirectory(root);
  const depth = Math.min(12, Math.max(1, Math.floor(Number(options.depth) || 4)));
  const cap = nodeCap(options.max_nodes);
  const scan = await walk(root, { depth, include: options.include, exclude: options.exclude });
  // Breadth-first order keeps shallow levels when the cap cuts the list.
  const kept = scan.entries.slice(0, cap - 1);
  const keptRel = new Set(kept.map((e) => e.rel));
  // Empty folders left behind by an include filter stay; they still show the structure.
  const children = new Map();
  const bytes = new Map();
  for (const entry of scan.entries) {
    let parent = entry.parent;
    for (;;) {
      children.set(parent, (children.get(parent) ?? 0) + 1);
      if (!entry.dir) bytes.set(parent, (bytes.get(parent) ?? 0) + entry.size);
      if (!parent) break;
      const cut = parent.lastIndexOf('/');
      parent = cut === -1 ? '' : parent.slice(0, cut);
    }
  }
  const dirScale = importanceScale(kept.filter((e) => e.dir).map((e) => children.get(e.rel) ?? 0));
  const fileScale = importanceScale(kept.filter((e) => !e.dir).map((e) => Math.log2(e.size + 1)));
  const nodes = [
    {
      id: '.', label: path.basename(root) || root, category: 'folder', importance: 5,
      link: { type: 'file', path: root }, meta: { descendants: children.get('') ?? 0, bytes: bytes.get('') ?? 0 },
    },
  ];
  const edges = [];
  for (const entry of kept) {
    const parentId = entry.parent && keptRel.has(entry.parent) ? entry.parent : '.';
    const node = {
      id: entry.rel,
      label: entry.name,
      category: entry.dir ? 'folder' : fileCategory(entry.name),
      importance: entry.dir ? dirScale(children.get(entry.rel) ?? 0) : fileScale(Math.log2(entry.size + 1)),
      group: parentId,
      link: { type: 'file', path: path.join(root, entry.rel) },
      meta: entry.dir ? { descendants: children.get(entry.rel) ?? 0, bytes: bytes.get(entry.rel) ?? 0 } : { bytes: entry.size },
    };
    nodes.push(node);
    edges.push({ source: parentId, target: entry.rel, kind: 'contains' });
  }
  const notes = [];
  const dropped = scan.entries.length - kept.length;
  if (dropped > 0 || scan.truncated) notes.push(`Truncated: ${dropped}${scan.truncated ? '+' : ''} more entries did not fit in max_nodes ${cap}. Narrow root, add exclude patterns, or raise max_nodes (up to ${HARD_NODES}).`);
  if (scan.skippedDeeper > 0) notes.push(`${scan.skippedDeeper} entries lie below depth ${depth}; raise depth to include them.`);
  return {
    graph: {
      id: idOf(options, root, 'tree'), title: options.title || titleOf(root, 'tree'), kind: 'tree', directed: true, root,
      description: `Directory tree of ${root} (depth ${depth}).`, nodes, edges, categories: categoriesFor(nodes),
    },
    notes,
  };
}

// ----------------------------------------------------------------- shared
async function readText(file) {
  try {
    const stat = await lstat(file);
    if (!stat.isFile() || stat.size > MAX_FILE_BYTES) return undefined;
    const text = await readFile(file, 'utf8');
    return text.includes('\u0000') ? undefined : text;
  } catch {
    return undefined;
  }
}

/** Keep the best-connected files when a relation graph exceeds the cap. */
function capRelations(fileIds, relations, cap) {
  if (fileIds.length <= cap) return { keep: new Set(fileIds), dropped: 0 };
  const degree = new Map(fileIds.map((id) => [id, 0]));
  for (const r of relations) {
    degree.set(r.source, (degree.get(r.source) ?? 0) + 1);
    degree.set(r.target, (degree.get(r.target) ?? 0) + 1);
  }
  const ranked = [...fileIds].sort((a, b) => (degree.get(b) ?? 0) - (degree.get(a) ?? 0) || a.localeCompare(b));
  return { keep: new Set(ranked.slice(0, cap)), dropped: fileIds.length - cap };
}

function relationGraph({ root, options, suffix, kind, description, files, extra, relations, categoryOf, approximate }) {
  const cap = nodeCap(options.max_nodes);
  const allIds = [...files.keys(), ...extra.keys()];
  const { keep, dropped } = capRelations(allIds, relations, cap);
  const merged = new Map();
  for (const r of relations) {
    if (!keep.has(r.source) || !keep.has(r.target) || r.source === r.target) continue;
    const key = r.source + '\u0000' + r.target;
    const prev = merged.get(key);
    if (prev) prev.weight += 1;
    else merged.set(key, { source: r.source, target: r.target, kind: r.kind, weight: 1 });
  }
  const edges = [...merged.values()].map((e) => (e.weight > 1 ? e : { source: e.source, target: e.target, kind: e.kind }));
  const incoming = new Map();
  const outgoing = new Map();
  for (const e of edges) {
    incoming.set(e.target, (incoming.get(e.target) ?? 0) + 1);
    outgoing.set(e.source, (outgoing.get(e.source) ?? 0) + 1);
  }
  const scale = importanceScale([...keep].map((id) => incoming.get(id) ?? 0));
  const nodes = [];
  for (const [id, info] of files) {
    if (!keep.has(id)) continue;
    nodes.push({
      id, label: path.posix.basename(id), category: categoryOf(id), importance: scale(incoming.get(id) ?? 0),
      description: id, link: { type: 'file', path: path.join(root, id) },
      meta: { in: incoming.get(id) ?? 0, out: outgoing.get(id) ?? 0, ...(info.meta ?? {}) },
    });
  }
  for (const [id, info] of extra) {
    if (!keep.has(id)) continue;
    nodes.push({ id, label: info.label, category: info.category, importance: scale(incoming.get(id) ?? 0), ...(info.link ? { link: info.link } : {}), ...(info.description ? { description: info.description } : {}), meta: { in: incoming.get(id) ?? 0 } });
  }
  const notes = [];
  if (approximate) notes.push(approximate);
  if (dropped > 0) notes.push(`Truncated: the ${dropped} least connected of ${allIds.length} nodes were left out (max_nodes ${cap}). Narrow root, add exclude patterns, or raise max_nodes (up to ${HARD_NODES}).`);
  return {
    graph: {
      id: idOf(options, root, suffix), title: options.title || titleOf(root, suffix), kind, directed: true, root, description,
      nodes, edges, categories: categoriesFor(nodes),
    },
    notes,
  };
}

// ------------------------------------------------------------------ links
const DOC_EXT = new Set(['md', 'markdown', 'mdx', 'html', 'htm', 'txt', 'rst']);

/** Link targets found in one document, in order. */
export function extractDocLinks(text, ext) {
  const out = [];
  const add = (target, wiki) => {
    const t = String(target).trim();
    if (t) out.push({ target: t, wiki });
  };
  const html = ext === 'html' || ext === 'htm';
  if (!html) {
    // Fenced code blocks hold examples, not links.
    const body = text.replace(/^(```|~~~)[\s\S]*?^\1.*$/gm, '');
    for (const m of body.matchAll(/(?<!!)\[[^\]\n]*\]\(\s*<?([^)\s>]+)>?(?:\s+["'][^)]*["'])?\s*\)/g)) add(m[1], false);
    for (const m of body.matchAll(/^\s{0,3}\[[^\]\n]+\]:\s*<?(\S+?)>?(?:\s|$)/gm)) add(m[1], false);
    for (const m of body.matchAll(/!?\[\[([^\]|#\n]+)(?:#[^\]|\n]*)?(?:\|[^\]\n]*)?\]\]/g)) add(m[1], true);
  }
  if (html || ext === 'md' || ext === 'markdown' || ext === 'mdx') {
    for (const m of text.matchAll(/<a\b[^>]*?\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) add(m[1] ?? m[2], false);
  }
  return out;
}

export async function buildLinks(root, options = {}) {
  await assertDirectory(root);
  const scan = await walk(root, { depth: options.depth ? Math.max(1, Math.floor(Number(options.depth))) : Infinity, include: options.include, exclude: options.exclude, sizes: false });
  const all = new Set(scan.entries.filter((e) => !e.dir).map((e) => e.rel));
  const docs = scan.entries.filter((e) => !e.dir && DOC_EXT.has(extOf(e.name)));
  const byStem = new Map();
  for (const doc of docs) {
    const stem = doc.name.replace(/\.[^.]+$/, '').toLowerCase();
    if (!byStem.has(stem)) byStem.set(stem, []);
    byStem.get(stem).push(doc.rel);
  }
  const lower = new Map([...all].map((rel) => [rel.toLowerCase(), rel]));
  const files = new Map(docs.map((d) => [d.rel, {}]));
  const extra = new Map();
  const relations = [];
  let external = 0;
  for (const doc of docs) {
    const text = await readText(path.join(root, doc.rel));
    if (text === undefined) continue;
    const dir = path.posix.dirname(doc.rel);
    for (const link of extractDocLinks(text, extOf(doc.name))) {
      let target = link.target;
      if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(target)) {
        if (!/^https?:\/\//i.test(target) && !target.startsWith('//')) continue; // mailto:, tel:, data:
        external += 1;
        if (!options.include_external) continue;
        let host = target;
        try {
          host = new URL(target.startsWith('//') ? 'https:' + target : target).host || target;
        } catch {
          /* keep raw */
        }
        const id = 'url:' + host;
        if (!extra.has(id)) extra.set(id, { label: host, category: 'external', link: { type: 'url', url: (target.startsWith('//') ? 'https:' + target : target).slice(0, 1900) } });
        relations.push({ source: doc.rel, target: id, kind: 'link' });
        continue;
      }
      target = target.replace(/[?#].*$/, '');
      if (!target) continue; // in-page anchor
      try {
        target = decodeURIComponent(target);
      } catch {
        /* keep raw */
      }
      target = target.replace(/\\/g, '/');
      let resolved;
      if (link.wiki) {
        const hasDir = target.includes('/');
        const candidates = [];
        if (hasDir) candidates.push(path.posix.normalize(path.posix.join(dir, target)), path.posix.normalize(target.replace(/^\/+/, '')));
        for (const c of [...candidates]) for (const ext of ['.md', '.markdown', '.mdx', '.html', '.txt']) candidates.push(c + ext);
        resolved = candidates.map((c) => lower.get(c.toLowerCase())).find(Boolean);
        if (!resolved) {
          const hits = byStem.get(path.posix.basename(target).replace(/\.[^.]+$/, '').toLowerCase()) ?? [];
          // Several notes with one name: prefer the nearest directory.
          resolved = hits.find((rel) => path.posix.dirname(rel) === dir) ?? hits[0];
        }
      } else {
        const joined = target.startsWith('/') ? path.posix.normalize(target.replace(/^\/+/, '')) : path.posix.normalize(path.posix.join(dir, target));
        if (joined.startsWith('..')) {
          const id = 'outside:' + joined;
          if (!extra.has(id)) extra.set(id, { label: path.posix.basename(joined), category: 'unresolved', description: `Outside the scanned root: ${joined}` });
          relations.push({ source: doc.rel, target: id, kind: 'link' });
          continue;
        }
        const trimmed = joined.replace(/\/+$/, '');
        resolved = lower.get(trimmed.toLowerCase());
        if (!resolved) for (const tail of ['.md', '/README.md', '/index.md', '/index.html']) resolved = resolved ?? lower.get((trimmed + tail).toLowerCase());
      }
      if (resolved) {
        if (!files.has(resolved)) files.set(resolved, { nonDoc: true });
        relations.push({ source: doc.rel, target: resolved, kind: link.wiki ? 'wikilink' : 'link' });
      } else {
        const id = 'unresolved:' + target;
        if (!extra.has(id)) extra.set(id, { label: path.posix.basename(target) || target, category: 'unresolved', description: `Link target not found: ${target}` });
        relations.push({ source: doc.rel, target: id, kind: link.wiki ? 'wikilink' : 'link' });
      }
    }
  }
  const result = relationGraph({
    root, options, suffix: 'links', kind: 'links',
    description: `Links between documents under ${root}.`,
    files, extra, relations,
    categoryOf: (id) => (files.get(id)?.nonDoc ? 'file' : 'document'),
  });
  if (scan.truncated) result.notes.push(`The scan stopped after ${MAX_SCAN} entries; narrow root.`);
  if (external && !options.include_external) result.notes.push(`${external} external link(s) were left out; set include_external to add them.`);
  result.stats = { documents: docs.length };
  return result;
}

// ------------------------------------------------------------------- code
const JS_EXT = ['ts', 'tsx', 'mts', 'cts', 'js', 'jsx', 'mjs', 'cjs'];
const C_EXT = ['c', 'h', 'cc', 'cpp', 'cxx', 'hpp', 'hh', 'hxx'];
const CODE_LANG = new Map([
  ...['js', 'jsx', 'mjs', 'cjs'].map((e) => [e, 'javascript']),
  ...['ts', 'tsx', 'mts', 'cts'].map((e) => [e, 'typescript']),
  ['py', 'python'],
  ...C_EXT.map((e) => [e, 'c-cpp']),
]);

/** Import specifiers of one source file: [{ spec, line, system? }]. Approximate: regex per line, block comments skipped. */
export function extractImports(text, lang) {
  const out = [];
  const lines = text.split(/\r?\n/);
  let inBlock = false;
  let inDoc = null;
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];
    if (lang === 'python') {
      const quotes = line.match(/"""|'''/g);
      if (inDoc) {
        if (quotes && quotes.includes(inDoc)) inDoc = null;
        continue;
      }
      if (quotes && quotes.length % 2 === 1) {
        inDoc = quotes[0];
        if (!/^\s*(?:from|import)\b/.test(line)) continue;
      }
      const m1 = /^\s*from\s+(\.*[\w.]*)\s+import\s+(.+)$/.exec(line);
      if (m1) {
        const names = m1[2].replace(/#.*$/, '').replace(/[()\\]/g, '').split(',').map((s) => s.trim().split(/\s+as\s+/)[0]).filter((s) => /^[\w*]+$/.test(s));
        out.push({ spec: m1[1], names, line: i + 1 });
        continue;
      }
      const m2 = /^\s*import\s+([\w.,\s]+?)(?:#.*)?$/.exec(line);
      if (m2) for (const part of m2[1].split(',')) {
        const spec = part.trim().split(/\s+as\s+/)[0];
        if (/^[\w.]+$/.test(spec)) out.push({ spec, names: [], line: i + 1 });
      }
      continue;
    }
    // C-like comments.
    if (inBlock) {
      const end = line.indexOf('*/');
      if (end === -1) continue;
      line = line.slice(end + 2);
      inBlock = false;
    }
    line = line.replace(/\/\*.*?\*\//g, '');
    const open = line.indexOf('/*');
    if (open !== -1) {
      inBlock = true;
      line = line.slice(0, open);
    }
    if (/^\s*\/\//.test(line)) continue;
    if (lang === 'c-cpp') {
      const m = /^\s*#\s*include\s*(?:"([^"]+)"|<([^>]+)>)/.exec(line);
      if (m) out.push({ spec: m[1] ?? m[2], system: m[1] === undefined, line: i + 1 });
      continue;
    }
    for (const m of line.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|\brequire\s*\(\s*|^\s*import\s+)(["'])([^"'\n]+)\1/g)) out.push({ spec: m[2], line: i + 1 });
  }
  return out;
}

function packageName(spec) {
  const parts = spec.split('/');
  return spec.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0];
}

export async function buildCode(root, options = {}) {
  await assertDirectory(root);
  const scan = await walk(root, { depth: options.depth ? Math.max(1, Math.floor(Number(options.depth))) : Infinity, include: options.include, exclude: options.exclude, sizes: false });
  const sources = scan.entries.filter((e) => !e.dir && CODE_LANG.has(extOf(e.name)) && !/\.min\.[cm]?js$/i.test(e.name));
  const known = new Set(sources.map((e) => e.rel));
  const lower = new Map([...known].map((rel) => [rel.toLowerCase(), rel]));
  const find = (rel) => (known.has(rel) ? rel : process.platform === 'win32' ? lower.get(rel.toLowerCase()) : undefined);
  const byBase = new Map();
  for (const s of sources) {
    if (!byBase.has(s.name)) byBase.set(s.name, []);
    byBase.get(s.name).push(s.rel);
  }
  const files = new Map(sources.map((s) => [s.rel, {}]));
  const extra = new Map();
  const relations = [];
  let externals = 0;
  const external = (source, name) => {
    externals += 1;
    if (!options.include_external) return;
    const id = 'pkg:' + name;
    if (!extra.has(id)) extra.set(id, { label: name, category: 'external', description: 'External module' });
    relations.push({ source, target: id, kind: 'import' });
  };

  const resolveJs = (from, spec) => {
    const base = path.posix.normalize(path.posix.join(path.posix.dirname(from), spec));
    if (base.startsWith('..')) return undefined;
    const stems = [base];
    const swapped = /\.(?:[cm]?js|jsx)$/.exec(base);
    if (swapped) stems.push(base.slice(0, -swapped[0].length));
    for (const stem of stems) {
      const direct = find(stem);
      if (direct) return direct;
      for (const ext of JS_EXT) {
        const hit = find(stem + '.' + ext) ?? find(stem + '/index.' + ext);
        if (hit) return hit;
      }
      const dts = find(stem + '.d.ts');
      if (dts) return dts;
    }
    return undefined;
  };
  const resolvePyModule = (baseDir, dotted) => {
    const stem = path.posix.normalize(path.posix.join(baseDir, dotted.split('.').filter(Boolean).join('/')));
    if (stem.startsWith('..')) return undefined;
    return find(stem + '.py') ?? find(stem + '/__init__.py');
  };
  const resolvePy = (from, item) => {
    const hits = [];
    const dir = path.posix.dirname(from);
    const dots = /^\.+/.exec(item.spec)?.[0].length ?? 0;
    const rest = item.spec.slice(dots);
    const bases = [];
    if (dots > 0) {
      let base = dir;
      for (let i = 1; i < dots; i++) base = path.posix.dirname(base);
      bases.push(base);
    } else {
      // Absolute import: try the scanned root, then every ancestor package directory of the importing file.
      bases.push('.');
      for (let base = dir; base !== '.' && base !== '/'; base = path.posix.dirname(base)) bases.push(base);
    }
    for (const base of bases) {
      const own = rest ? resolvePyModule(base, rest) : undefined;
      // `from pkg import name` may name a submodule.
      const subs = item.names.map((name) => (name === '*' ? undefined : resolvePyModule(base, rest ? rest + '.' + name : name))).filter(Boolean);
      if (subs.length) hits.push(...subs);
      else if (own) hits.push(own);
      if (hits.length) break;
    }
    return hits;
  };
  const resolveC = (from, item) => {
    const spec = item.spec.replace(/\\/g, '/');
    const local = path.posix.normalize(path.posix.join(path.posix.dirname(from), spec));
    const direct = (!local.startsWith('..') && find(local)) || find(path.posix.normalize(spec));
    if (direct) return direct;
    const suffix = '/' + spec.replace(/^(?:\.\.?\/)+/, '');
    const tails = [...known].filter((rel) => ('/' + rel).endsWith(suffix));
    if (tails.length === 1) return tails[0];
    const sameName = byBase.get(path.posix.basename(spec)) ?? [];
    return sameName.length === 1 ? sameName[0] : undefined;
  };

  for (const source of sources) {
    const lang = CODE_LANG.get(extOf(source.name));
    const text = await readText(path.join(root, source.rel));
    if (text === undefined) continue;
    for (const item of extractImports(text, lang)) {
      if (lang === 'python') {
        const hits = resolvePy(source.rel, item);
        if (hits.length) for (const hit of hits) relations.push({ source: source.rel, target: hit, kind: 'import' });
        else if (!item.spec.startsWith('.')) external(source.rel, item.spec.split('.')[0]);
      } else if (lang === 'c-cpp') {
        const hit = resolveC(source.rel, item);
        if (hit) relations.push({ source: source.rel, target: hit, kind: 'include' });
        else external(source.rel, item.spec);
      } else if (item.spec.startsWith('.')) {
        const hit = resolveJs(source.rel, item.spec);
        if (hit) relations.push({ source: source.rel, target: hit, kind: 'import' });
      } else if (!/^(?:node:|https?:|data:|#|~|@\/)/.test(item.spec)) external(source.rel, packageName(item.spec));
    }
  }
  const result = relationGraph({
    root, options, suffix: 'code', kind: 'code',
    description: `Import and include dependencies between source files under ${root}.`,
    files, extra, relations,
    categoryOf: (id) => CODE_LANG.get(extOf(id)) ?? 'code',
    approximate: 'Approximate: imports are found with regular expressions (JS/TS, Python, C/C++), so dynamic, aliased, or generated imports can be missing.',
  });
  if (scan.truncated) result.notes.push(`The scan stopped after ${MAX_SCAN} entries; narrow root.`);
  if (externals && !options.include_external) result.notes.push(`${externals} import(s) of external modules were left out; set include_external to add them.`);
  result.stats = { sources: sources.length };
  return result;
}

export const BUILDERS = { tree: buildTree, links: buildLinks, code: buildCode };
