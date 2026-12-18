import { randomBytes } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

/** Server URL a new profile starts with until the user changes it in Settings. */
/** No built-in server: the user sets the default server URL in Settings (or gives one per profile). */
export const BUILTIN_SERVER_URL = '';
const SECRET_RECORD_PREFIX = 'gitea-git/profile/';

export class GitError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

const asText = (v) => (typeof v === 'string' ? v.trim() : '');

/** `http(s)://host[:port][/path]` without a trailing slash, or an error. */
export function normalizeUrl(raw, field = 'url') {
  const text = asText(raw);
  if (!text) throw new GitError('bad-request', `${field} is required.`);
  let url;
  try {
    url = new URL(text);
  } catch {
    throw new GitError('bad-request', `${field} is not a valid URL: ${text}`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new GitError('bad-request', `${field} must start with http:// or https://.`);
  if (url.username || url.password) throw new GitError('bad-request', `${field} must not contain a user name or password.`);
  url.search = '';
  url.hash = '';
  return url.href.replace(/\/+$/, '');
}

export const apiBaseOf = (profile) => profile.apiUrl || `${profile.url}/api/v1`;

/** The fields of a profile that may leave the Host (never the secret). */
export function publicProfile(p, { defaultId, hasSecret } = {}) {
  return {
    id: p.id,
    name: p.name,
    url: p.url,
    apiUrl: apiBaseOf(p),
    apiUrlOverride: !!p.apiUrl,
    username: p.username || '',
    authorName: p.authorName || '',
    authorEmail: p.authorEmail || '',
    auth: p.auth,
    note: p.note || '',
    isDefault: p.id === defaultId,
    hasSecret: !!hasSecret,
  };
}

/** Apply a patch of non-secret fields; unknown fields are ignored, invalid ones throw. */
export function applyFields(base, input) {
  const next = { ...base };
  if (input.name !== undefined) {
    const name = asText(input.name);
    if (!name) throw new GitError('bad-request', 'name must not be empty.');
    next.name = name.slice(0, 80);
  }
  if (input.url !== undefined) next.url = normalizeUrl(input.url);
  if (input.apiUrl !== undefined) next.apiUrl = asText(input.apiUrl) ? normalizeUrl(input.apiUrl, 'apiUrl') : '';
  if (input.username !== undefined) next.username = asText(input.username).slice(0, 120);
  if (input.authorName !== undefined) next.authorName = asText(input.authorName).slice(0, 120);
  if (input.authorEmail !== undefined) {
    const email = asText(input.authorEmail);
    if (email && !/^[^\s@]+@[^\s@]+$/.test(email)) throw new GitError('bad-request', `authorEmail is not an e-mail address: ${email}`);
    next.authorEmail = email.slice(0, 200);
  }
  if (input.auth !== undefined) {
    if (input.auth !== 'token' && input.auth !== 'basic') throw new GitError('bad-request', 'auth must be "token" or "basic".');
    next.auth = input.auth;
  }
  if (input.note !== undefined) next.note = asText(input.note).slice(0, 500);
  return next;
}

/**
 * Secrets: the DSH credential store when the Host offers it, otherwise a private file.
 * Only `get`, `set`, `remove` and `has` exist; nothing here lists or returns values in bulk.
 */
export function createSecretStore({ credentials, file }) {
  const service = typeof credentials === 'function' ? credentials : () => credentials;
  let chain = Promise.resolve();
  const readFileMap = async () => {
    try {
      const data = JSON.parse(await readFile(file, 'utf8'));
      return data && typeof data.secrets === 'object' && data.secrets ? data.secrets : {};
    } catch {
      return {};
    }
  };
  const writeFileMap = (change) => {
    const run = chain.then(async () => {
      const map = await readFileMap();
      change(map);
      await mkdir(path.dirname(file), { recursive: true });
      const tmp = `${file}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
      await writeFile(tmp, JSON.stringify({ version: 1, secrets: map }), { mode: 0o600 });
      await rename(tmp, file);
    });
    chain = run.catch(() => {});
    return run;
  };
  return {
    backend: () => (service() ? 'credentials' : 'file'),
    async get(id) {
      const c = service();
      if (c) {
        const record = await c.readRecord(SECRET_RECORD_PREFIX + id);
        if (record && record.kind === 'api-key' && typeof record.key === 'string' && record.key) return record.key;
        // A secret saved while the credential store was unavailable moves into it on first use.
        const fallback = (await readFileMap())[id];
        if (typeof fallback === 'string' && fallback) {
          await c.modifyRecord(SECRET_RECORD_PREFIX + id, async () => ({ kind: 'api-key', key: fallback }));
          await writeFileMap((map) => {
            delete map[id];
          });
          return fallback;
        }
        return undefined;
      }
      const value = (await readFileMap())[id];
      return typeof value === 'string' && value ? value : undefined;
    },
    async has(id) {
      return !!(await this.get(id));
    },
    async set(id, value) {
      const secret = typeof value === 'string' ? value.trim() : '';
      if (!secret) throw new GitError('bad-request', 'The secret is empty.');
      if (/[\r\n]/.test(secret)) throw new GitError('bad-request', 'The secret must be a single line.');
      const c = service();
      if (c) {
        await c.modifyRecord(SECRET_RECORD_PREFIX + id, async () => ({ kind: 'api-key', key: secret }));
        return;
      }
      await writeFileMap((map) => {
        map[id] = secret;
      });
    },
    async remove(id) {
      const c = service();
      if (c) await c.deleteRecord(SECRET_RECORD_PREFIX + id);
      await writeFileMap((map) => {
        delete map[id];
      });
    },
  };
}

/** Non-secret profile list and settings, one JSON file written atomically. */
export function createProfileStore({ file, secrets }) {
  let chain = Promise.resolve();
  const empty = () => ({ version: 1, defaultServerUrl: BUILTIN_SERVER_URL, defaultProfileId: '', profiles: [] });
  const read = async () => {
    try {
      const data = JSON.parse(await readFile(file, 'utf8'));
      const base = empty();
      return {
        ...base,
        ...data,
        defaultServerUrl: typeof data.defaultServerUrl === 'string' && data.defaultServerUrl ? data.defaultServerUrl : base.defaultServerUrl,
        profiles: Array.isArray(data.profiles) ? data.profiles : [],
      };
    } catch {
      return empty();
    }
  };
  const update = (change) => {
    const run = chain.then(async () => {
      const state = await read();
      const result = await change(state);
      await mkdir(path.dirname(file), { recursive: true });
      const tmp = `${file}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
      await writeFile(tmp, JSON.stringify(state, null, 2), { mode: 0o600 });
      await rename(tmp, file);
      return result;
    });
    chain = run.catch(() => {});
    return run;
  };
  const effectiveDefault = (state) => (state.profiles.some((p) => p.id === state.defaultProfileId) ? state.defaultProfileId : state.profiles[0]?.id || '');
  const findIn = (state, ref) => {
    const key = asText(ref);
    if (!key) {
      const id = effectiveDefault(state);
      const p = state.profiles.find((x) => x.id === id);
      if (!p) throw new GitError('no-profile', 'No Git server profile exists yet. Add one under Settings → Git server (Gitea), or with git_profile_add.');
      return p;
    }
    const lower = key.toLowerCase();
    const p = state.profiles.find((x) => x.id === key) || state.profiles.find((x) => x.name.toLowerCase() === lower);
    if (!p) throw new GitError('no-profile', `No profile named "${key}". Known profiles: ${state.profiles.map((x) => x.name).join(', ') || '(none)'}.`);
    return p;
  };

  return {
    secrets,
    async settings() {
      const state = await read();
      return { defaultServerUrl: state.defaultServerUrl, secretBackend: secrets.backend() };
    },
    async setDefaultServerUrl(raw) {
      const url = normalizeUrl(raw, 'defaultServerUrl');
      await update((state) => {
        state.defaultServerUrl = url;
      });
      return url;
    },
    async list() {
      const state = await read();
      const defaultId = effectiveDefault(state);
      const out = [];
      for (const p of state.profiles) out.push(publicProfile(p, { defaultId, hasSecret: await secrets.has(p.id) }));
      return out;
    },
    /** The stored profile (no secret) for a name, id, or the default when empty. */
    async resolve(ref) {
      return findIn(await read(), ref);
    },
    async describe(ref) {
      const state = await read();
      const p = findIn(state, ref);
      return publicProfile(p, { defaultId: effectiveDefault(state), hasSecret: await secrets.has(p.id) });
    },
    async add(input) {
      const created = await update((state) => {
        const name = asText(input.name);
        if (!name) throw new GitError('bad-request', 'name is required.');
        if (state.profiles.some((p) => p.name.toLowerCase() === name.toLowerCase())) throw new GitError('exists', `A profile named "${name}" already exists.`);
        const base = { id: randomBytes(6).toString('hex'), name, url: state.defaultServerUrl, apiUrl: '', username: '', authorName: '', authorEmail: '', auth: 'token', note: '' };
        const profile = applyFields(base, { ...input, url: input.url !== undefined && asText(input.url) ? input.url : state.defaultServerUrl });
        state.profiles.push(profile);
        if (input.isDefault || !state.profiles.some((p) => p.id === state.defaultProfileId)) state.defaultProfileId = profile.id;
        return profile;
      });
      if (typeof input.secret === 'string' && input.secret.trim()) await secrets.set(created.id, input.secret);
      return this.describe(created.id);
    },
    async update(ref, input) {
      const changed = await update((state) => {
        const p = findIn(state, ref);
        if (input.name !== undefined) {
          const name = asText(input.name);
          if (state.profiles.some((x) => x.id !== p.id && x.name.toLowerCase() === name.toLowerCase())) throw new GitError('exists', `A profile named "${name}" already exists.`);
        }
        const next = applyFields(p, input);
        state.profiles[state.profiles.indexOf(p)] = next;
        if (input.isDefault === true) state.defaultProfileId = next.id;
        return next;
      });
      if (typeof input.secret === 'string' && input.secret.trim()) await secrets.set(changed.id, input.secret);
      if (input.clearSecret === true) await secrets.remove(changed.id);
      return this.describe(changed.id);
    },
    async remove(ref) {
      const removed = await update((state) => {
        const p = findIn(state, ref);
        state.profiles = state.profiles.filter((x) => x.id !== p.id);
        if (state.defaultProfileId === p.id) state.defaultProfileId = state.profiles[0]?.id || '';
        return p;
      });
      await secrets.remove(removed.id);
      return publicProfile(removed, {});
    },
    async setDefault(ref) {
      const p = await update((state) => {
        const found = findIn(state, ref);
        state.defaultProfileId = found.id;
        return found;
      });
      return this.describe(p.id);
    },
  };
}
