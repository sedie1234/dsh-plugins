import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

const VERSION = 1;
const MAX_SESSIONS = 800;

const empty = () => ({ version: VERSION, library: {}, sessions: {}, workspaces: {} });

function load(file) {
  try {
    const data = JSON.parse(readFileSync(file, 'utf8'));
    if (!data || typeof data !== 'object' || data.version !== VERSION) return empty();
    return {
      version: VERSION,
      library: data.library && typeof data.library === 'object' ? data.library : {},
      sessions: data.sessions && typeof data.sessions === 'object' ? data.sessions : {},
      workspaces: data.workspaces && typeof data.workspaces === 'object' ? data.workspaces : {},
    };
  } catch {
    return empty();
  }
}

/** What makes two sources "the same source": appending it again reuses the library entry. */
export function identityOf(source) {
  if (source.kind === 'local') return 'local:' + (process.platform === 'win32' ? source.path.toLowerCase() : source.path);
  if (source.kind === 'git') return 'git:' + source.url.replace(/\.git$/i, '').replace(/\/+$/, '').toLowerCase() + '@' + (source.ref || '') + (source.subpath ? '/' + source.subpath : '');
  return 'ssh:' + source.hostId + ':' + source.root;
}

/**
 * The plugin's durable state: every source ever appended (the library), the sources of each session,
 * and the workspace defaults. Kept in memory, written atomically after each change.
 */
export function createStore(file, { now = Date.now } = {}) {
  let data = load(file);
  let chain = Promise.resolve();
  let writeError = null;

  function persist() {
    const snapshot = JSON.stringify(data, null, 1);
    chain = chain
      .then(async () => {
        await mkdir(path.dirname(file), { recursive: true });
        const tmp = `${file}.${process.pid}.${randomUUID().slice(0, 8)}.tmp`;
        await writeFile(tmp, snapshot, { mode: 0o600 });
        try {
          await rename(tmp, file);
        } catch {
          // Windows can refuse the first replace while a scanner holds the file.
          await new Promise((resolve) => setTimeout(resolve, 60));
          await rename(tmp, file);
        }
        writeError = null;
      })
      .catch((error) => {
        writeError = error;
      });
    return chain;
  }

  function pruneSessions() {
    const ids = Object.keys(data.sessions);
    if (ids.length <= MAX_SESSIONS) return;
    ids.sort((a, b) => (data.sessions[a].updatedAt || 0) - (data.sessions[b].updatedAt || 0));
    for (const id of ids.slice(0, ids.length - MAX_SESSIONS)) delete data.sessions[id];
  }

  const api = {
    file,
    flush: () => chain,
    writeError: () => writeError,

    source: (id) => data.library[id],
    library: () => Object.values(data.library).sort((a, b) => (b.lastUsedAt || 0) - (a.lastUsedAt || 0)),

    /** The library entry with the same identity as `input`, if any. */
    findSame(input) {
      const key = identityOf(input);
      return Object.values(data.library).find((s) => identityOf(s) === key);
    },

    /** Add a source to the library, or return the existing one with the same identity. */
    upsertSource(input) {
      let source = api.findSame(input);
      if (source) {
        if (input.name) source.name = input.name;
        if (typeof input.description === 'string' && input.description) source.description = input.description;
        if (input.hostName) source.hostName = input.hostName;
        source.lastUsedAt = now();
      } else {
        source = { ...input, id: randomUUID(), createdAt: now(), lastUsedAt: now() };
        data.library[source.id] = source;
      }
      persist();
      return source;
    },

    patchSource(id, patch) {
      const source = data.library[id];
      if (!source) return undefined;
      Object.assign(source, patch);
      persist();
      return source;
    },

    /** Remove a source everywhere. @returns the removed source and the sessions that had it. */
    forgetSource(id) {
      const source = data.library[id];
      if (!source) return { source: undefined, sessions: [] };
      delete data.library[id];
      const sessions = [];
      for (const [sid, record] of Object.entries(data.sessions)) {
        if (record.ids.includes(id)) {
          record.ids = record.ids.filter((x) => x !== id);
          sessions.push(sid);
        }
      }
      for (const record of Object.values(data.workspaces)) delete record.items[id];
      persist();
      return { source, sessions };
    },

    /** The session's own list, or undefined while the session has none yet. */
    sessionIds(sessionId) {
      const record = data.sessions[sessionId];
      return record ? record.ids.filter((id) => data.library[id]) : undefined;
    },

    setSession(sessionId, ids) {
      data.sessions[sessionId] = { ids: [...new Set(ids)].filter((id) => data.library[id]), updatedAt: now() };
      pruneSessions();
      persist();
    },

    sessionsWith(sourceId) {
      return Object.entries(data.sessions)
        .filter(([, record]) => record.ids.includes(sourceId))
        .map(([id]) => id);
    },

    /** Workspace defaults as `{ id, since }`, oldest first. */
    workspaceDefaults(workspaceKey) {
      const record = data.workspaces[workspaceKey];
      if (!record) return [];
      return Object.entries(record.items)
        .filter(([id]) => data.library[id])
        .map(([id, item]) => ({ id, since: item.since || 0 }))
        .sort((a, b) => a.since - b.since);
    },

    setWorkspaceDefault(workspaceKey, sourceId, value) {
      if (!workspaceKey) return false;
      const record = data.workspaces[workspaceKey] || (data.workspaces[workspaceKey] = { items: {} });
      const had = !!record.items[sourceId];
      if (value && !had) record.items[sourceId] = { since: now() };
      if (!value && had) delete record.items[sourceId];
      if (Object.keys(record.items).length === 0) delete data.workspaces[workspaceKey];
      if (had !== !!value) persist();
      return had !== !!value;
    },
  };
  return api;
}
