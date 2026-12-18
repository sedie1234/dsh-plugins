import { createHash } from 'node:crypto';
import { existsSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { cloneDirFor, cloneOrRefresh, findGit, refresh as refreshClone, removeClone, resolveAddress } from './git.js';
import { localList, localReadBytes } from './local.js';
import { AppendError, asText, errText, normalizeRemoteRoot, relRemote, resolveRemote } from './paths.js';
import { createSsh } from './ssh.js';
import { createStore } from './store.js';

const PREVIEW_MAX = 1024 * 1024;
const IMAGE_MAX = 4 * 1024 * 1024;
const IMAGE_EXT = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg']);

const expandHome = (p) => (p === '~' || p.startsWith('~/') || p.startsWith('~\\') ? path.join(os.homedir(), p.slice(1)) : p);
const normalizeWs = (dir) => {
  if (!dir) return '';
  const resolved = path.resolve(dir);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
};

/** The text every harness shows its model for one session's appended sources. */
export function renderContext(sources) {
  if (sources.length === 0) return '';
  const lines = ['Appended sources: reference material the user attached to this session. Read them when they are relevant; never modify them.'];
  for (const s of sources) {
    const purpose = s.description ? ` Purpose: ${s.description}` : '';
    if (s.kind === 'local') lines.push(`- [local folder] "${s.name}": ${s.path}.${purpose}`);
    else if (s.kind === 'git') {
      const state = s.status.state === 'ready' ? `cloned at ${s.path} (read it there)` : s.status.state === 'cloning' ? `still cloning into ${s.path}` : `clone unavailable (${s.status.message || s.status.state})`;
      const folder = s.subpath ? ` (folder ${s.subpath} of the repository)` : '';
      lines.push(`- [git repository] "${s.name}": ${s.url}${s.ref ? ` @ ${s.ref}` : s.branch ? ` @ ${s.branch}` : ''}${folder}, ${state}.${purpose}`);
    } else {
      lines.push(`- [ssh] "${s.name}": host ${s.host}, root ${s.root} (not on this machine). Read it with ssh_ls, ssh_read, ssh_find and ssh_grep using source "${s.name}".${purpose}`);
    }
  }
  return lines.join('\n');
}

/**
 * Appended sources: per-session lists, workspace defaults, the library, git clones, and SSH access.
 * One implementation serves the panel (through the RPC route) and the agent tools.
 */
export function createService(deps) {
  const dataDir = deps.dataDir;
  const reposRoot = path.join(dataDir, 'repos');
  const git = deps.git || findGit();
  const store = createStore(path.join(dataDir, 'store.json'), { now: deps.now });
  const listeners = new Set();
  const wsKeys = new Map();
  const gitState = new Map(); // source id -> { state: 'cloning' | 'error', message }
  const gitJobs = new Map(); // source id -> promise
  let hostNames = new Map(); // host id -> name
  // Credentials for company Gitea repositories come from the Gitea plugin when it is installed.
  const giteaBridge = () => globalThis[Symbol.for('dsh.gitea-git')];
  const authFor = deps.authFor || (async (url) => {
    const b = giteaBridge();
    return b && typeof b.authForUrl === 'function' ? b.authForUrl(url) : null;
  });
  const defaultGitea = deps.defaultGitea || (async () => {
    const b = giteaBridge();
    return b && typeof b.defaultServer === 'function' ? b.defaultServer() : null;
  });
  const giteaPresent = () => !!(deps.authFor || giteaBridge());
  /** The folder a git source exposes: the clone, or a folder inside it. */
  const gitRoot = (source) => (source.subpath ? path.join(source.dir, ...source.subpath.split('/')) : source.dir);
  const rootDirOf = (source) => (source.kind === 'git' ? gitRoot(source) : source.path);
  let hostsLoaded = false;

  const emit = (sessionId) => {
    for (const listener of [...listeners]) {
      try {
        listener(sessionId);
      } catch {
        /* a listener's failure is its own */
      }
    }
  };
  const ssh = createSsh({ credentials: deps.credentials, hostsFile: path.join(dataDir, 'hosts.json'), onStatus: () => emit('*') });

  // --------------------------------------------------------------- sessions
  const infoOf = (id) => {
    try {
      return (deps.sessionInfo && deps.sessionInfo(id)) || {};
    } catch {
      return {};
    }
  };

  /** A subagent reads and changes the list of the session it works for. */
  function rootOf(sessionId) {
    let id = String(sessionId ?? '');
    for (let i = 0; i < 8; i += 1) {
      const info = infoOf(id);
      if (info.origin === 'subagent' && info.parent) id = String(info.parent);
      else break;
    }
    return id;
  }

  function wsKeySync(id) {
    if (wsKeys.has(id)) return wsKeys.get(id);
    const key = normalizeWs(infoOf(id).cwd);
    if (key) wsKeys.set(id, key);
    return key;
  }

  async function prime(sessionId) {
    const id = rootOf(sessionId);
    if (!id) throw new AppendError('bad-request', 'sessionId is required.');
    if (!wsKeys.has(id)) {
      let key = '';
      if (deps.workspaceRootOf) {
        try {
          key = normalizeWs(await deps.workspaceRootOf(id));
        } catch {
          key = '';
        }
      }
      if (!key) key = normalizeWs(infoOf(id).cwd);
      if (key) wsKeys.set(id, key);
    }
    return id;
  }

  /**
   * The ids appended to a session. A session without its own list starts from its parent's list
   * (fork, rewind) or the workspace defaults; the list becomes the session's own when the session
   * changes it or a model first reads it (`materialize`).
   */
  function effective(id, materialize) {
    const own = store.sessionIds(id);
    if (own !== undefined) return own;
    const info = infoOf(id);
    const parent = info.parent ? rootOf(info.parent) : '';
    let ids;
    let settle = true;
    if (parent && parent !== id && store.sessionIds(parent) !== undefined) ids = store.sessionIds(parent);
    else {
      const defaults = store.workspaceDefaults(wsKeySync(id));
      if (typeof info.turns === 'number') {
        // A session still in its first turn is new: it follows the defaults until it is used.
        if (info.turns <= 1) {
          ids = defaults.map((d) => d.id);
          settle = false;
        } else ids = [];
      } else if (info.createdAt) ids = defaults.filter((d) => d.since <= info.createdAt).map((d) => d.id);
      else {
        // Nothing is known about the session yet (not loaded): show the defaults, decide when it is.
        ids = defaults.map((d) => d.id);
        settle = false;
      }
    }
    if (materialize || settle) store.setSession(id, ids);
    return ids;
  }

  // ---------------------------------------------------------------- sources
  function statusOf(source) {
    if (source.kind === 'local') {
      try {
        return statSync(source.path).isDirectory() ? { state: 'ready' } : { state: 'error', message: 'Not a folder' };
      } catch {
        return { state: 'missing', message: 'The folder does not exist' };
      }
    }
    if (source.kind === 'git') {
      const live = gitState.get(source.id);
      if (live) return live;
      if (!existsSync(path.join(source.dir, '.git'))) return { state: 'missing', message: 'The clone is missing' };
      return !source.subpath || existsSync(gitRoot(source)) ? { state: 'ready' } : { state: 'error', code: 'git-path-not-found', message: `The folder ${source.subpath} is not in the repository` };
    }
    if (hostsLoaded && !hostNames.has(source.hostId)) return { state: 'error', message: 'The host was removed' };
    const s = ssh.statusOf(source.hostId);
    return s.state === 'error' ? { state: 'error', code: s.code, message: s.message } : { state: s.state };
  }

  function describe(source, defaults) {
    const out = {
      id: source.id,
      kind: source.kind,
      name: source.name,
      description: source.description || '',
      status: statusOf(source),
      isDefault: defaults ? defaults.has(source.id) : false,
      lastUsedAt: source.lastUsedAt || 0,
    };
    if (source.kind === 'local') out.path = source.path;
    else if (source.kind === 'git') Object.assign(out, { url: source.url, ref: source.ref || '', branch: source.branch || '', subpath: source.subpath || '', file: source.file || '', server: source.server || '', repoPath: source.repoPath || '', auth: source.authName || '', path: gitRoot(source), cloneDir: source.dir, head: source.head || '', fetchedAt: source.fetchedAt || 0 });
    else Object.assign(out, { hostId: source.hostId, host: hostNames.get(source.hostId) || source.hostName || '', root: source.root });
    return out;
  }

  const defaultsOf = (id) => new Set(store.workspaceDefaults(wsKeySync(id)).map((d) => d.id));

  function sourcesOf(id, materialize) {
    const defaults = defaultsOf(id);
    return effective(id, materialize)
      .map((sid) => store.source(sid))
      .filter(Boolean)
      .map((s) => describe(s, defaults));
  }

  async function refreshHosts() {
    const hosts = await ssh.listHosts();
    hostNames = new Map(hosts.map((h) => [h.id, h.name]));
    hostsLoaded = true;
    return hosts;
  }

  function uniqueName(name, exceptId) {
    const taken = new Set(store.library().filter((s) => s.id !== exceptId).map((s) => s.name.toLowerCase()));
    if (!taken.has(name.toLowerCase())) return name;
    for (let n = 2; n < 1000; n += 1) if (!taken.has(`${name}-${n}`.toLowerCase())) return `${name}-${n}`;
    return name;
  }

  const cleanName = (value, fallback) => (asText(value) || fallback).replace(/[\r\n"]/g, ' ').slice(0, 80);
  const cleanDescription = (value) => asText(value).replace(/\s+/g, ' ').slice(0, 300);

  /** Create the library entry, or reuse the one with the same identity (renamed only when a name was given). */
  function upsert(base, givenName, fallbackName, description) {
    const existing = store.findSame(base);
    const name = existing
      ? asText(givenName)
        ? uniqueName(cleanName(givenName, existing.name), existing.id)
        : existing.name
      : uniqueName(cleanName(givenName, fallbackName));
    return store.upsertSource({ ...base, name, description: cleanDescription(description) });
  }

  function touchSessionsOf(sourceId) {
    emit('*');
    return store.sessionsWith(sourceId);
  }

  /**
   * A browser address can point at a file: the source then exposes the file's folder and remembers
   * the file for the preview. Checked once the clone exists. @returns a patch for the source.
   */
  function settleSubpath(source) {
    if (!source.subpath || source.file) return {};
    let st = null;
    try {
      st = statSync(gitRoot(source));
    } catch {
      st = null;
    }
    if (!st) throw new AppendError('git-path-not-found', `The folder ${source.subpath} is not in the repository.`);
    if (!st.isFile()) return {};
    const parts = source.subpath.split('/');
    const file = parts.pop();
    return { file, subpath: parts.join('/') };
  }

  function startClone(source, { refreshOnly = false } = {}) {
    const running = gitJobs.get(source.id);
    if (running) return running;
    gitState.set(source.id, { state: 'cloning', message: refreshOnly ? 'Fetching' : 'Cloning' });
    touchSessionsOf(source.id);
    const job = (async () => {
      const auth = await authFor(source.url).catch(() => null);
      const context = { origin: source.origin || '', authName: auth && auth.profile ? auth.profile : '', giteaHint: giteaPresent() && !(auth && auth.profile) && /^https?:/.test(source.url) };
      const result = refreshOnly
        ? await refreshClone({ git, dir: source.dir, ref: source.ref, auth, context })
        : await cloneOrRefresh({ git, reposRoot, url: source.url, ref: source.ref, refKind: source.refKind || '', dir: source.dir, auth, context });
      const patch = { head: result.head, fetchedAt: result.fetchedAt, branch: result.branch || source.branch || '', authName: context.authName, ...settleSubpath(source) };
      return { ...result, patch };
    })()
      .then((result) => {
        gitState.delete(source.id);
        store.patchSource(source.id, result.patch);
        return result;
      })
      .catch((error) => {
        // A failed refresh leaves the previous checkout usable.
        if (refreshOnly && existsSync(path.join(source.dir, '.git'))) gitState.delete(source.id);
        else gitState.set(source.id, { state: 'error', code: error && error.code ? error.code : 'git-failed', message: errText(error) });
        throw error;
      })
      .finally(() => {
        gitJobs.delete(source.id);
        touchSessionsOf(source.id);
      });
    gitJobs.set(source.id, job);
    job.catch(() => {});
    return job;
  }

  /** Resolve a session's source by id or name (case-insensitive). */
  function pick(id, ref, kind) {
    const list = effective(id, false)
      .map((sid) => store.source(sid))
      .filter((s) => s && (!kind || s.kind === kind));
    const key = asText(ref).toLowerCase();
    if (!key) {
      if (list.length === 1) return list[0];
      throw new AppendError('bad-request', list.length === 0 ? `No ${kind ? kind + ' ' : ''}source is appended to this session.` : `Name the source: ${list.map((s) => `"${s.name}"`).join(', ')}.`);
    }
    const found = list.find((s) => s.id === ref || s.name.toLowerCase() === key);
    if (!found) throw new AppendError('unknown-source', `No ${kind ? kind + ' ' : ''}source named "${ref}" is appended to this session. Appended: ${list.map((s) => `"${s.name}"`).join(', ') || '(none)'}.`);
    return found;
  }

  async function add(sessionId, input, { waitForClone = false } = {}) {
    const id = await prime(sessionId);
    const kind = input.kind;
    let source;
    if (kind === 'local') {
      const raw = expandHome(asText(input.path));
      if (!raw || !path.isAbsolute(raw)) throw new AppendError('bad-request', 'Give the folder as an absolute path.');
      const folder = path.resolve(raw);
      let st;
      try {
        st = statSync(folder);
      } catch {
        throw new AppendError('not-found', `The folder ${folder} does not exist.`);
      }
      if (!st.isDirectory()) throw new AppendError('bad-request', `${folder} is a file; append its folder.`);
      source = upsert({ kind, path: folder }, input.name, path.basename(folder) || folder, input.description);
    } else if (kind === 'git') {
      const target = await resolveAddress({ git, input: input.url, ref: input.ref, subpath: input.subpath, authFor, defaultGitea, giteaPresent: giteaPresent() });
      const dir = cloneDirFor(reposRoot, target.url, target.ref);
      const parts = target.subpath ? target.subpath.split('/') : [];
      const folderName = target.fileHint ? parts[parts.length - 2] || '' : parts[parts.length - 1] || '';
      const fallback = (folderName ? `${target.name}/${folderName}` : target.name) + (target.ref && target.refKind !== 'commit' ? '@' + target.ref : target.ref ? '@' + target.ref.slice(0, 8) : '');
      source = upsert({ kind, url: target.url, ref: target.ref, refKind: target.refKind, subpath: target.subpath, dir, origin: target.origin, server: target.server, repoPath: target.repoPath, branch: target.ref && target.refKind === 'branch' ? target.ref : target.defaultBranch || '', authName: target.authName }, input.name, fallback, input.description);
      if (!existsSync(path.join(source.dir, '.git')) || gitState.get(source.id)?.state === 'error') {
        gitState.delete(source.id);
        const job = startClone(source);
        if (waitForClone) await job;
      } else if (!gitJobs.has(source.id)) {
        const patch = settleSubpath(source);
        if (Object.keys(patch).length) source = store.patchSource(source.id, patch);
      }
    } else if (kind === 'ssh') {
      const host = await ssh.hostByRef(asText(input.host));
      const root = normalizeRemoteRoot(input.root);
      // Connects, and proves the root is a directory the account can list.
      await ssh.sourceList(host, root, '');
      await refreshHosts();
      const tail = root === '/' ? '' : ':' + root.split('/').pop();
      source = upsert({ kind, hostId: host.id, hostName: host.name, root }, input.name, host.name + tail, input.description);
    } else {
      throw new AppendError('bad-request', 'kind must be local, git, or ssh.');
    }
    const ids = effective(id, true);
    if (!ids.includes(source.id)) store.setSession(id, [...ids, source.id]);
    if (input.workspaceDefault) store.setWorkspaceDefault(wsKeySync(id), source.id, true);
    emit(input.workspaceDefault ? '*' : id);
    return describe(store.source(source.id), defaultsOf(id));
  }

  async function remove(sessionId, ref) {
    const id = await prime(sessionId);
    const source = pick(id, ref);
    store.setSession(id, effective(id, true).filter((x) => x !== source.id));
    emit(id);
    return describe(source, defaultsOf(id));
  }

  async function appendFromLibrary(sessionId, sourceId, workspaceDefault) {
    const id = await prime(sessionId);
    const source = store.source(sourceId);
    if (!source) throw new AppendError('unknown-source', 'This source is no longer in the library.');
    // Entries saved before addresses were understood (raw browser URLs) are resolved again and replaced.
    if (source.kind === 'git' && !source.origin) {
      const added = await add(sessionId, { kind: 'git', url: source.url, ref: source.ref, description: source.description, workspaceDefault });
      if (added.id !== source.id) store.forgetSource(source.id);
      return added;
    }
    if (source.kind === 'git' && !existsSync(path.join(source.dir, '.git'))) startClone(source);
    const ids = effective(id, true);
    if (!ids.includes(source.id)) store.setSession(id, [...ids, source.id]);
    store.patchSource(source.id, { lastUsedAt: Date.now() });
    if (workspaceDefault) store.setWorkspaceDefault(wsKeySync(id), source.id, true);
    emit(workspaceDefault ? '*' : id);
    return describe(source, defaultsOf(id));
  }

  async function setDefault(sessionId, sourceId, value) {
    const id = await prime(sessionId);
    if (!store.source(sourceId)) throw new AppendError('unknown-source', 'This source is no longer in the library.');
    const key = wsKeySync(id);
    if (!key) throw new AppendError('no-workspace', 'This session has no workspace folder.');
    store.setWorkspaceDefault(key, sourceId, !!value);
    emit('*');
    return true;
  }

  function update(sourceId, patch) {
    const source = store.source(sourceId);
    if (!source) throw new AppendError('unknown-source', 'This source is no longer in the library.');
    const next = {};
    if (typeof patch.name === 'string' && asText(patch.name)) next.name = uniqueName(cleanName(patch.name, source.name), source.id);
    if (typeof patch.description === 'string') next.description = cleanDescription(patch.description);
    store.patchSource(sourceId, next);
    emit('*');
    return describe(store.source(sourceId));
  }

  async function forget(sourceId) {
    const { source } = store.forgetSource(sourceId);
    if (source && source.kind === 'git') {
      gitState.delete(sourceId);
      // Several sources (different folders of one repository) can share a clone.
      const shared = store.library().some((s) => s.kind === 'git' && s.dir === source.dir);
      if (!shared) await removeClone(reposRoot, source.dir).catch(() => {});
    }
    emit('*');
    return true;
  }

  async function refreshGit(sourceId) {
    const source = store.source(sourceId);
    if (!source || source.kind !== 'git') throw new AppendError('unknown-source', 'This is not a git source.');
    const result = await startClone(source, { refreshOnly: existsSync(path.join(source.dir, '.git')) });
    return { head: result.head, fetchedAt: result.fetchedAt };
  }

  async function state(sessionId) {
    const id = await prime(sessionId);
    const hosts = await refreshHosts().catch(() => []);
    const sources = sourcesOf(id, false);
    const appended = new Set(sources.map((s) => s.id));
    const defaults = defaultsOf(id);
    return {
      sessionId: id,
      hasWorkspace: !!wsKeySync(id),
      sources,
      library: store.library().map((s) => ({ ...describe(s, defaults), appended: appended.has(s.id) })),
      hosts,
      legacyHosts: await ssh.legacyCount().catch(() => 0),
      revision: revisionOf(sources),
    };
  }

  const revisionOf = (sources) => createHash('sha1').update(JSON.stringify(sources.map((s) => [s.id, s.name, s.description, s.status.state, s.path, s.root, s.host, s.isDefault]))).digest('hex').slice(0, 12);

  /** Contract for other harnesses: the model-facing text for one session, or null when nothing is appended. */
  function contextFor(sessionId) {
    const id = rootOf(sessionId);
    if (!id) return null;
    const sources = sourcesOf(id, true);
    if (sources.length === 0) return null;
    const text = renderContext(sources);
    return { revision: createHash('sha1').update(text).digest('hex').slice(0, 12), text };
  }

  async function list(sessionId) {
    const id = await prime(sessionId);
    await refreshHosts().catch(() => []);
    return sourcesOf(id, true);
  }

  // ---------------------------------------------------------------- browsing
  const toRel = (rel) => asText(rel).replace(/\\/g, '/').replace(/^\/+/, '');

  /** List one folder of a source appended to the session. `rel` is relative to the source root. */
  async function browse(sessionId, sourceRef, rel) {
    const id = await prime(sessionId);
    const source = pick(id, sourceRef);
    const where = toRel(rel);
    if (source.kind === 'ssh') {
      const r = await ssh.sourceList(source.hostId, source.root, where);
      return { rel: r.rel, entries: r.entries, truncated: r.truncated };
    }
    const root = rootDirOf(source);
    return { rel: where, ...(await localList(root, where)) };
  }

  /** Read one file of a source appended to the session, for the preview. */
  async function read(sessionId, sourceRef, rel) {
    const id = await prime(sessionId);
    const source = pick(id, sourceRef);
    const where = toRel(rel);
    if (!where) throw new AppendError('bad-request', 'path is required.');
    const ext = (where.split('.').pop() || '').toLowerCase();
    const max = IMAGE_EXT.has(ext) ? IMAGE_MAX : PREVIEW_MAX;
    const r = source.kind === 'ssh' ? await ssh.sourceReadBytes(source.hostId, source.root, where, max) : await localReadBytes(rootDirOf(source), where, max);
    const text = IMAGE_EXT.has(ext) && ext !== 'svg' ? null : ssh.decodeText(r.data);
    const base = { rel: where, size: r.size, truncated: r.truncated, absolute: source.kind === 'ssh' ? resolveRemote(source.root, where) : path.join(rootDirOf(source), where) };
    return text === null ? { ...base, binary: true, base64: IMAGE_EXT.has(ext) && !r.truncated ? r.data.toString('base64') : '' } : { ...base, binary: false, text };
  }

  /** Turn a caller's path (relative, or absolute inside the root) into a root-relative path. */
  function relativeIn(sessionId, sourceRef, input) {
    const id = rootOf(sessionId);
    const source = pick(id, sourceRef);
    const raw = asText(input);
    if (source.kind === 'ssh') return { source: describe(source), rel: relRemote(source.root, resolveRemote(source.root, raw)) };
    const root = rootDirOf(source);
    const target = path.isAbsolute(raw) ? path.resolve(raw) : path.resolve(root, raw);
    const rel = path.relative(root, target);
    if (rel.startsWith('..') || path.isAbsolute(rel)) throw new AppendError('outside-root', `"${raw}" is outside the source "${source.name}".`);
    return { source: describe(source), rel: rel.split(path.sep).join('/') };
  }

  /** What a pasted git address means (server, repository, branch, folder, credentials used), without cloning. */
  async function inspectGit(input) {
    const t = await resolveAddress({ git, input: input.url, ref: input.ref, subpath: input.subpath, authFor, defaultGitea, giteaPresent: giteaPresent() });
    return { url: t.url, server: t.server, repoPath: t.repoPath, name: t.name, ref: t.ref, refKind: t.refKind, defaultBranch: t.defaultBranch, subpath: t.subpath, fileHint: t.fileHint, auth: t.authName, form: t.form };
  }

  return {
    dataDir,
    reposRoot,
    inspectGit,
    store,
    ssh,
    rootOf,
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    state,
    list,
    add,
    remove,
    appendFromLibrary,
    setDefault,
    update,
    forget,
    refreshGit,
    contextFor,
    browse,
    read,
    relativeIn,
    pick: async (sessionId, ref, kind) => pick(await prime(sessionId), ref, kind),
    refreshHosts,
    waitForGit: (sourceId) => gitJobs.get(sourceId) || Promise.resolve(),
    dispose() {
      listeners.clear();
      ssh.closeAll();
    },
  };
}
