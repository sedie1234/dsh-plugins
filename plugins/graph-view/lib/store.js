/** Per-workspace graph persistence: one JSON file per graph, written atomically, with the user's view state beside it. */
import { createHash, randomBytes } from 'node:crypto';
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { GraphError, isGraphId, listEntry } from './model.js';

const SUFFIX = '.graph.json';
const MAX_SESSIONS = 300;
const MAX_POSITIONS = 6000;
const LAYOUTS = new Set(['force', 'tree-tb', 'tree-lr', 'radial', 'concentric', 'grid']);

/** Stable key of a workspace root; case-insensitive on Windows. */
export function workspaceKey(root) {
  let normal = path.resolve(String(root)).replace(/[\\/]+$/, '');
  if (process.platform === 'win32') normal = normal.toLowerCase();
  return createHash('sha1').update(normal).digest('hex').slice(0, 16);
}

/** Keep only well-formed view state; positions are dropped for nodes that no longer exist. */
export function cleanView(raw, nodeIds) {
  const view = {};
  if (!raw || typeof raw !== 'object') return view;
  if (typeof raw.layout === 'string' && LAYOUTS.has(raw.layout)) view.layout = raw.layout;
  if (raw.positions && typeof raw.positions === 'object' && !Array.isArray(raw.positions)) {
    const positions = {};
    let count = 0;
    for (const [id, value] of Object.entries(raw.positions)) {
      if (count >= MAX_POSITIONS) break;
      if (nodeIds && !nodeIds.has(id)) continue;
      if (!Array.isArray(value) || value.length < 2) continue;
      const x = Number(value[0]);
      const y = Number(value[1]);
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      positions[id] = [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
      count += 1;
    }
    if (count) view.positions = positions;
  }
  if (raw.viewport && typeof raw.viewport === 'object') {
    const zoom = Number(raw.viewport.zoom);
    const x = Number(raw.viewport.x);
    const y = Number(raw.viewport.y);
    if ([zoom, x, y].every(Number.isFinite) && zoom > 0) view.viewport = { zoom, x, y };
  }
  if (Array.isArray(raw.hidden)) view.hidden = raw.hidden.filter((c) => typeof c === 'string').slice(0, 100);
  return view;
}

async function readJson(file) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch (error) {
    if (error && error.code === 'ENOENT') return undefined;
    throw error;
  }
}

async function writeJsonAtomic(file, value) {
  await mkdir(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
  await writeFile(temp, JSON.stringify(value), 'utf8');
  try {
    await rename(temp, file);
  } catch (error) {
    await rm(temp, { force: true }).catch(() => {});
    throw error;
  }
}

export function createStore(baseDir) {
  /** key -> { dir, root, meta, loaded } */
  const spaces = new Map();
  /** serialises writes per file path */
  const queues = new Map();

  const enqueue = (key, task) => {
    const run = (queues.get(key) ?? Promise.resolve()).then(task, task);
    const tail = run.catch(() => {});
    queues.set(key, tail);
    tail.then(() => {
      if (queues.get(key) === tail) queues.delete(key);
    });
    return run;
  };

  async function space(root) {
    const key = workspaceKey(root);
    let ws = spaces.get(key);
    if (!ws) {
      const dir = path.join(baseDir, 'workspaces', key);
      const meta = (await readJson(path.join(dir, 'workspace.json'))) ?? {};
      ws = spaces.get(key);
      if (!ws) {
        ws = { key, dir, root: path.resolve(String(root)), meta: { root: path.resolve(String(root)), rev: Number(meta.rev) || 0, sessions: meta.sessions && typeof meta.sessions === 'object' ? meta.sessions : {} } };
        spaces.set(key, ws);
      }
    }
    return ws;
  }

  const fileOf = (ws, id) => {
    if (!isGraphId(id)) throw new GraphError(`"${id}" is not a graph id.`);
    return path.join(ws.dir, id + SUFFIX);
  };

  const saveMeta = (ws) =>
    enqueue(ws.dir, async () => {
      const ids = Object.keys(ws.meta.sessions);
      if (ids.length > MAX_SESSIONS) for (const id of ids.slice(0, ids.length - MAX_SESSIONS)) delete ws.meta.sessions[id];
      await writeJsonAtomic(path.join(ws.dir, 'workspace.json'), ws.meta);
    });

  const bump = (ws) => {
    ws.meta.rev += 1;
    return saveMeta(ws);
  };

  async function readRecord(ws, id) {
    const record = await readJson(fileOf(ws, id));
    if (!record || !record.graph || !Array.isArray(record.graph.nodes)) return undefined;
    return record;
  }

  return {
    workspaceKey,
    async rev(root) {
      return (await space(root)).meta.rev;
    },
    async list(root) {
      const ws = await space(root);
      let names;
      try {
        names = await readdir(ws.dir);
      } catch (error) {
        if (error && error.code === 'ENOENT') return [];
        throw error;
      }
      const out = [];
      for (const name of names) {
        if (!name.endsWith(SUFFIX)) continue;
        const record = await readRecord(ws, name.slice(0, -SUFFIX.length)).catch(() => undefined);
        if (record) out.push(listEntry(record.graph, { createdAt: record.createdAt, updatedAt: record.updatedAt }));
      }
      return out.sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
    },
    async get(root, id) {
      const ws = await space(root);
      return readRecord(ws, id);
    },
    /** Create or replace a graph; the user's positions survive for nodes that still exist. */
    async put(root, graph, options = {}) {
      const ws = await space(root);
      const file = fileOf(ws, graph.id);
      const record = await enqueue(file, async () => {
        const prev = await readRecord(ws, graph.id).catch(() => undefined);
        const ids = new Set(graph.nodes.map((n) => n.id));
        const now = Date.now();
        const next = {
          version: 1,
          graph,
          view: options.resetView ? {} : cleanView(prev?.view, ids),
          createdAt: prev?.createdAt ?? now,
          updatedAt: now,
        };
        await writeJsonAtomic(file, next);
        return next;
      });
      if (options.sessionId) ws.meta.sessions[options.sessionId] = graph.id;
      await bump(ws);
      return record;
    },
    async remove(root, id) {
      const ws = await space(root);
      const file = fileOf(ws, id);
      const existed = await enqueue(file, async () => {
        const prev = await readRecord(ws, id).catch(() => undefined);
        await rm(file, { force: true });
        return !!prev;
      });
      for (const [sid, gid] of Object.entries(ws.meta.sessions)) if (gid === id) delete ws.meta.sessions[sid];
      await bump(ws);
      return existed;
    },
    /** Save layout, positions, viewport and hidden categories; does not count as a graph change. */
    async setView(root, id, view) {
      const ws = await space(root);
      const file = fileOf(ws, id);
      return enqueue(file, async () => {
        const prev = await readRecord(ws, id);
        if (!prev) throw new GraphError(`No graph "${id}".`);
        const ids = new Set(prev.graph.nodes.map((n) => n.id));
        const next = { ...prev, view: cleanView(view, ids) };
        await writeJsonAtomic(file, next);
        return next.view;
      });
    },
    async setCurrent(root, sessionId, id) {
      const ws = await space(root);
      if (!sessionId) return;
      if (id) ws.meta.sessions[sessionId] = id;
      else delete ws.meta.sessions[sessionId];
      await saveMeta(ws);
    },
    async current(root, sessionId) {
      const ws = await space(root);
      return ws.meta.sessions[sessionId];
    },
    /** Wait for queued writes (tests and disposal). */
    async idle() {
      await Promise.all([...queues.values()]);
    },
  };
}
