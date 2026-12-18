import { createHash, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import ssh2 from 'ssh2';
import { AppendError, asText, errText, isUnderRemote, relRemote, resolveRemote, shq } from './paths.js';

const { Client } = ssh2;

/** Credential record holding the host list and its secrets. Secrets never leave the Host. */
export const HOSTS_RECORD = 'append-sources/hosts';
export const LEGACY_RECORD = 'ssh-remote/hosts';
const IDLE_MS = 120_000;
const OP_TIMEOUT_MS = 30_000;
const EXEC_TIMEOUT_MS = 30_000;
const MAX_ENTRIES = 2000;
const NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const DEFAULT_KEYS = ['id_ed25519', 'id_ecdsa', 'id_rsa'];

// ------------------------------------------------------------------ helpers
export const fingerprintOf = (key) => 'SHA256:' + createHash('sha256').update(key).digest('base64').replace(/=+$/, '');
function keyTypeOf(key) {
  try {
    const len = key.readUInt32BE(0);
    return key.subarray(4, 4 + len).toString('ascii');
  } catch {
    return 'unknown';
  }
}
const expandHome = (p) => (p && p.startsWith('~') ? path.join(os.homedir(), p.slice(1)) : p);
const remoteJoin = (dir, name) => (dir.endsWith('/') ? dir + name : dir + '/' + name);
const call = (fn) => new Promise((resolve, reject) => fn((error, value) => (error ? reject(error) : resolve(value))));

function withTimeout(promise, ms, what) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new AppendError('timeout', `${what} timed out after ${Math.round(ms / 1000)}s`)), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

function fsError(error, target) {
  if (error instanceof AppendError) return error;
  const code = error && error.code;
  if (code === 2) return new AppendError('not-found', `No such file or directory: ${target}`);
  if (code === 3) return new AppendError('permission-denied', `Permission denied: ${target}`);
  return new AppendError('remote-error', `${target}: ${errText(error)}`);
}

export function publicHost(h) {
  return {
    id: h.id,
    name: h.name,
    host: h.host,
    port: h.port,
    username: h.username,
    auth: h.auth,
    keyPath: h.keyPath || '',
    hasPassword: !!h.password,
    hasPassphrase: !!h.passphrase,
    fingerprint: h.fingerprint || '',
    keyType: h.keyType || '',
  };
}

/** Concrete Host aliases of ~/.ssh/config. Values only: comments and key files are not read. */
export async function readSshConfig(file = path.join(os.homedir(), '.ssh', 'config')) {
  let text;
  try {
    text = await readFile(file, 'utf8');
  } catch {
    return [];
  }
  const out = [];
  let current = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim();
    if (!line) continue;
    const m = /^(\S+)\s*=?\s*(.*)$/.exec(line);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const value = m[2].replace(/^"(.*)"$/, '$1');
    if (key === 'match') {
      current = [];
    } else if (key === 'host') {
      current = value
        .split(/\s+/)
        .filter((a) => a && !/[*?!]/.test(a))
        .map((alias) => ({ alias, hostName: '', user: '', port: 22, identityFile: '' }));
      out.push(...current);
    } else {
      for (const entry of current) {
        if (key === 'hostname' && !entry.hostName) entry.hostName = value;
        else if (key === 'user' && !entry.user) entry.user = value;
        else if (key === 'port' && entry.port === 22) entry.port = Number(value) || 22;
        else if (key === 'identityfile' && !entry.identityFile) entry.identityFile = value;
      }
    }
  }
  return out.map((e) => ({ ...e, hostName: e.hostName || e.alias }));
}

/** The first default private key that exists in ~/.ssh, as a `~/.ssh/...` path, or ''. */
export function findDefaultKey(dir = path.join(os.homedir(), '.ssh')) {
  for (const name of DEFAULT_KEYS) if (existsSync(path.join(dir, name))) return '~/.ssh/' + name;
  return '';
}

// -------------------------------------------------------------------- store
const hostsOf = (record) => (record && record.kind === 'grant' && record.payload && Array.isArray(record.payload.hosts) ? record.payload.hosts : []);

/** Host list kept in the DSH credential store, or in a private file when that service is absent. */
export function createHostStore({ credentials, file }) {
  const service = typeof credentials === 'function' ? credentials : () => credentials;
  let chain = Promise.resolve();
  const readFileHosts = async () => {
    try {
      const data = JSON.parse(await readFile(file, 'utf8'));
      return Array.isArray(data.hosts) ? data.hosts : [];
    } catch {
      return [];
    }
  };
  return {
    backend: () => (service() ? 'credentials' : 'file'),
    async read() {
      const c = service();
      return c ? hostsOf(await c.readRecord(HOSTS_RECORD)) : readFileHosts();
    },
    update(change) {
      const c = service();
      if (c) {
        let result;
        return c
          .modifyRecord(HOSTS_RECORD, async (current) => {
            const next = change(hostsOf(current).map((h) => ({ ...h })));
            result = next.result;
            return { kind: 'grant', payload: { version: 1, hosts: next.hosts } };
          })
          .then(() => result);
      }
      const run = chain.then(async () => {
        const next = change((await readFileHosts()).map((h) => ({ ...h })));
        await mkdir(path.dirname(file), { recursive: true });
        const tmp = `${file}.${process.pid}.tmp`;
        await writeFile(tmp, JSON.stringify({ version: 1, hosts: next.hosts }), { mode: 0o600 });
        await rename(tmp, file);
        return next.result;
      });
      chain = run.catch(() => {});
      return run;
    },
    async legacy() {
      const c = service();
      return c ? hostsOf(await c.readRecord(LEGACY_RECORD)) : [];
    },
  };
}

// --------------------------------------------------------------------- pool
function createPool() {
  const conns = new Map(); // host id -> { promise, client, timer, signature, rg }
  const status = new Map(); // host id -> { state, message }

  const signatureOf = (h) => JSON.stringify([h.host, h.port, h.username, h.auth, h.keyPath, h.password, h.passphrase, h.fingerprint]);

  function drop(id) {
    const entry = conns.get(id);
    if (!entry) return;
    conns.delete(id);
    clearTimeout(entry.timer);
    try {
      entry.client && entry.client.end();
    } catch {
      /* already closed */
    }
    if (status.get(id)?.state === 'connected') status.set(id, { state: 'idle' });
  }

  function touch(id) {
    const entry = conns.get(id);
    if (!entry) return;
    clearTimeout(entry.timer);
    entry.timer = setTimeout(() => drop(id), IDLE_MS);
    entry.timer.unref?.();
  }

  async function open(h) {
    const client = new Client();
    let seen = null;
    const options = {
      host: h.host,
      port: h.port || 22,
      username: h.username,
      readyTimeout: 20_000,
      keepaliveInterval: 15_000,
      tryKeyboard: h.auth === 'password',
      hostVerifier: (key) => {
        seen = { fingerprint: fingerprintOf(key), keyType: keyTypeOf(key) };
        return !!h.fingerprint && h.fingerprint === seen.fingerprint;
      },
    };
    if (h.auth === 'password') {
      if (!h.password) throw new AppendError('auth-missing', `No password is saved for ${h.name}.`);
      options.password = h.password;
    } else {
      if (!h.keyPath) throw new AppendError('auth-missing', `No private key file is set for ${h.name}.`);
      try {
        options.privateKey = await readFile(expandHome(h.keyPath));
      } catch (error) {
        throw new AppendError('key-unreadable', `Cannot read the private key file ${h.keyPath}: ${errText(error)}`);
      }
      if (h.passphrase) options.passphrase = h.passphrase;
    }
    client.on('keyboard-interactive', (_name, _instructions, _lang, prompts, finish) => {
      finish(prompts.map(() => h.password || ''));
    });
    await new Promise((resolve, reject) => {
      const onError = (error) => {
        client.removeListener('ready', onReady);
        reject(error);
      };
      const onReady = () => {
        client.removeListener('error', onError);
        resolve();
      };
      client.once('ready', onReady);
      client.once('error', onError);
      try {
        client.connect(options);
      } catch (error) {
        onError(error);
      }
    }).catch((error) => {
      try {
        client.end();
      } catch {
        /* ignore */
      }
      if (seen && !h.fingerprint) throw new AppendError('host-key-unknown', `The host key of ${h.name} is not trusted yet.`, seen);
      if (seen && h.fingerprint !== seen.fingerprint) {
        throw new AppendError('host-key-changed', `The host key of ${h.name} changed. This can mean the server was reinstalled, or that someone is intercepting the connection.`, { ...seen, expected: h.fingerprint });
      }
      if (error && error.level === 'client-authentication') throw new AppendError('auth-failed', `Authentication failed for ${h.username}@${h.host}.`);
      if (error instanceof AppendError) throw error;
      if (/passphrase|encrypted/i.test(errText(error))) throw new AppendError('auth-missing', `The private key of ${h.name} needs a passphrase.`);
      throw new AppendError('connect-failed', `Cannot connect to ${h.host}:${h.port || 22}: ${errText(error)}`);
    });
    const sftp = await new Promise((resolve, reject) => {
      client.sftp((error, channel) => (error ? reject(new AppendError('sftp-unavailable', `SFTP is not available on ${h.name}: ${errText(error)}`)) : resolve(channel)));
    }).catch((error) => {
      client.end();
      throw error;
    });
    return { client, sftp };
  }

  async function get(h) {
    const signature = signatureOf(h);
    let entry = conns.get(h.id);
    if (entry && entry.signature !== signature) {
      drop(h.id);
      entry = undefined;
    }
    if (!entry) {
      const promise = open(h);
      entry = { promise, client: null, timer: null, signature, rg: undefined };
      conns.set(h.id, entry);
      status.set(h.id, { state: 'connecting' });
      try {
        const opened = await withTimeout(promise, 25_000, `Connecting to ${h.name}`);
        entry.client = opened.client;
        status.set(h.id, { state: 'connected' });
        const onGone = () => {
          if (conns.get(h.id) === entry) {
            conns.delete(h.id);
            clearTimeout(entry.timer);
            status.set(h.id, { state: 'idle' });
          }
        };
        opened.client.on('close', onGone);
        opened.client.on('error', onGone);
      } catch (error) {
        if (conns.get(h.id) === entry) conns.delete(h.id);
        promise.then((opened) => opened.client.end()).catch(() => {});
        status.set(h.id, { state: 'error', code: error && error.code, message: errText(error) });
        throw error;
      }
    }
    const opened = await entry.promise;
    touch(h.id);
    return { ...opened, entry };
  }

  function closeAll() {
    for (const id of [...conns.keys()]) drop(id);
  }

  return { get, drop, closeAll, statusOf: (id) => status.get(id) || { state: 'idle' } };
}

/** Run one command and collect bounded output. Resolves with what arrived when a cap or the timeout stops it. */
function execCollect(client, command, { timeoutMs = EXEC_TIMEOUT_MS, maxBytes = 256 * 1024, maxLines = Infinity } = {}) {
  return new Promise((resolve, reject) => {
    client.exec(command, (error, stream) => {
      if (error) return reject(new AppendError('exec-unavailable', `Cannot run a command on the host: ${errText(error)}`));
      const out = [];
      let size = 0;
      let lines = 0;
      let stderr = '';
      let truncated = false;
      let timedOut = false;
      let code = null;
      let settled = false;
      const stop = () => {
        try {
          stream.close();
        } catch {
          /* closed */
        }
      };
      const timer = setTimeout(() => {
        timedOut = true;
        stop();
        finish();
      }, timeoutMs);
      const finish = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve({ stdout: Buffer.concat(out).toString('utf8'), stderr, code, truncated, timedOut });
      };
      stream.on('data', (chunk) => {
        if (truncated) return;
        const room = maxBytes - size;
        const part = chunk.length > room ? chunk.subarray(0, room) : chunk;
        out.push(part);
        size += part.length;
        for (const byte of part) if (byte === 10) lines += 1;
        if (size >= maxBytes || lines > maxLines) {
          truncated = true;
          stop();
          finish();
        }
      });
      stream.stderr.on('data', (chunk) => {
        if (stderr.length < 4000) stderr += chunk.toString('utf8');
      });
      stream.on('exit', (exitCode) => {
        code = exitCode;
      });
      stream.on('close', finish);
      stream.on('error', finish);
    });
  });
}

const execFailed = (r) => r.code === 127 || r.code === 126 || (r.stdout === '' && /not found|not recognized|is not recognized|no such file or directory: find|command not found/i.test(r.stderr));

export function globToRegExp(glob, ignoreCase) {
  let re = '';
  for (const ch of String(glob)) {
    if (ch === '*') re += '.*';
    else if (ch === '?') re += '.';
    else re += ch.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp('^' + re + '$', ignoreCase ? 'i' : '');
}

function decodeText(data) {
  if (data.subarray(0, 8000).includes(0)) return null;
  return data.toString('utf8');
}

// ---------------------------------------------------------------- operations
/**
 * SSH hosts and read-only remote access. `browse` and host management serve the user's dialogs;
 * the `source*` methods serve appended sources and never leave the source's root.
 */
export function createSsh({ credentials, hostsFile, onStatus = () => {} }) {
  const store = createHostStore({ credentials, file: hostsFile });
  const pool = createPool();
  const notify = (id) => {
    try {
      onStatus(id);
    } catch {
      /* listener failure is not ours */
    }
  };

  async function hostByRef(ref) {
    const hosts = await store.read();
    const key = asText(ref).toLowerCase();
    const h = hosts.find((x) => x.id === ref || x.name.toLowerCase() === key);
    if (!h) throw new AppendError('unknown-host', `No SSH host named "${ref}". Registered hosts: ${hosts.map((x) => x.name).join(', ') || '(none)'}`);
    return h;
  }

  async function connect(h) {
    const before = pool.statusOf(h.id).state;
    try {
      const opened = await pool.get(h);
      if (before !== 'connected') notify(h.id);
      return opened;
    } catch (error) {
      notify(h.id);
      throw error;
    }
  }

  async function withConn(ref, fn, timeoutMs = OP_TIMEOUT_MS) {
    const h = typeof ref === 'object' ? ref : await hostByRef(ref);
    const opened = await connect(h);
    try {
      return await withTimeout(fn(opened, h), timeoutMs, `Remote operation on ${h.name}`);
    } catch (error) {
      if (error instanceof AppendError && error.code === 'timeout') pool.drop(h.id);
      throw error;
    }
  }

  const realpathOf = async (sftp, target) => {
    try {
      return await call((cb) => sftp.realpath(target, cb));
    } catch (error) {
      throw fsError(error, target);
    }
  };

  async function readDir(sftp, real) {
    let raw;
    try {
      raw = await call((cb) => sftp.readdir(real, cb));
    } catch (error) {
      throw fsError(error, real);
    }
    const truncated = raw.length > MAX_ENTRIES;
    const entries = raw.slice(0, MAX_ENTRIES).map((item) => {
      const a = item.attrs;
      const type = a.isDirectory() ? 'dir' : a.isSymbolicLink() ? 'link' : a.isFile() ? 'file' : 'other';
      return { name: item.filename, type, size: a.size ?? 0, mtime: a.mtime ?? 0 };
    });
    // Resolve what links point to, so a link to a directory can be opened.
    await Promise.all(
      entries
        .filter((e) => e.type === 'link')
        .slice(0, 200)
        .map(async (e) => {
          try {
            const st = await call((cb) => sftp.stat(remoteJoin(real, e.name), cb));
            e.target = st.isDirectory() ? 'dir' : st.isFile() ? 'file' : 'other';
            if (e.target === 'file') e.size = st.size ?? e.size;
          } catch {
            e.target = 'broken';
          }
        }),
    );
    entries.sort((x, y) => {
      const dx = x.type === 'dir' || x.target === 'dir';
      const dy = y.type === 'dir' || y.target === 'dir';
      if (dx !== dy) return dx ? -1 : 1;
      return x.name.localeCompare(y.name);
    });
    return { entries, truncated };
  }

  /** User dialogs only: list any directory of a registered host (to pick a root). */
  async function browse(ref, dir) {
    return withConn(ref, async ({ sftp }, h) => {
      const real = await realpathOf(sftp, asText(dir) || '.');
      return { host: h.name, path: real, ...(await readDir(sftp, real)) };
    });
  }

  /** Resolve a caller's path inside a source root and verify that links do not leave it. */
  async function confine(sftp, root, input) {
    const norm = resolveRemote(root, input);
    const realRoot = await realpathOf(sftp, root);
    const real = await realpathOf(sftp, norm);
    if (!isUnderRemote(realRoot, real)) throw new AppendError('outside-root', `"${asText(input)}" is a link that leaves the appended root ${root}.`);
    return { norm, real, realRoot };
  }

  async function sourceList(hostRef, root, input) {
    return withConn(hostRef, async ({ sftp }, h) => {
      const { norm, real } = await confine(sftp, root, input);
      const listing = await readDir(sftp, real);
      return { host: h.name, root, path: norm, rel: relRemote(root, norm), ...listing };
    });
  }

  /** Read a window of lines by scanning the file from its start, up to `scanBytes`. */
  async function sourceReadLines(hostRef, root, input, { offset = 1, limit = 400, scanBytes = 16 * 1024 * 1024, maxLineChars = 2000 } = {}) {
    return withConn(
      hostRef,
      async ({ sftp }, h) => {
        const { norm, real } = await confine(sftp, root, input);
        let st;
        try {
          st = await call((cb) => sftp.stat(real, cb));
        } catch (error) {
          throw fsError(error, norm);
        }
        if (st.isDirectory()) throw new AppendError('is-directory', `${norm} is a directory; list it with ssh_ls.`);
        const size = st.size ?? 0;
        let handle;
        try {
          handle = await call((cb) => sftp.open(real, 'r', cb));
        } catch (error) {
          throw fsError(error, norm);
        }
        const decoder = new TextDecoder('utf-8');
        const lines = [];
        let lineNo = 1;
        let carry = '';
        let position = 0;
        let binary = false;
        let more = false;
        const last = offset + limit - 1;
        const push = (text) => {
          if (lineNo >= offset && lineNo <= last) lines.push(text.length > maxLineChars ? text.slice(0, maxLineChars) + ' …(line truncated)' : text);
          lineNo += 1;
        };
        try {
          const buffer = Buffer.alloc(32768);
          scan: while (position < size && position < scanBytes) {
            const n = await new Promise((resolve, reject) => sftp.read(handle, buffer, 0, buffer.length, position, (error, bytes) => (error ? reject(error) : resolve(bytes))));
            if (!n) break;
            const chunk = buffer.subarray(0, n);
            if (position === 0 && chunk.subarray(0, 8000).includes(0)) {
              binary = true;
              break;
            }
            position += n;
            const parts = (carry + decoder.decode(chunk, { stream: true })).split('\n');
            carry = parts.pop();
            for (const part of parts) {
              if (lineNo > last) {
                more = true;
                break scan;
              }
              push(part.endsWith('\r') ? part.slice(0, -1) : part);
            }
          }
          if (!binary && !more) {
            if (position >= size) {
              if (carry !== '') push(carry);
            } else more = true;
          }
        } catch (error) {
          throw fsError(error, norm);
        } finally {
          sftp.close(handle, () => {});
        }
        return { host: h.name, root, path: norm, size, binary, lines, offset, more, scanLimited: position >= scanBytes && position < size, endLine: lineNo - 1 };
      },
      60_000,
    );
  }

  /** Read raw bytes of one file inside a source root (preview in the panel). */
  async function sourceReadBytes(hostRef, root, input, maxBytes) {
    return withConn(hostRef, async ({ sftp }, h) => {
      const { norm, real } = await confine(sftp, root, input);
      let st;
      try {
        st = await call((cb) => sftp.stat(real, cb));
      } catch (error) {
        throw fsError(error, norm);
      }
      if (st.isDirectory()) throw new AppendError('is-directory', `${norm} is a directory`);
      const size = st.size ?? 0;
      const want = Math.min(size, maxBytes);
      let handle;
      try {
        handle = await call((cb) => sftp.open(real, 'r', cb));
      } catch (error) {
        throw fsError(error, norm);
      }
      const buffer = Buffer.alloc(want);
      let done = 0;
      try {
        while (done < want) {
          const n = await new Promise((resolve, reject) => sftp.read(handle, buffer, done, Math.min(32768, want - done), done, (error, bytes) => (error ? reject(error) : resolve(bytes))));
          if (!n) break;
          done += n;
        }
      } catch (error) {
        throw fsError(error, norm);
      } finally {
        sftp.close(handle, () => {});
      }
      return { host: h.name, path: norm, size, data: buffer.subarray(0, done), truncated: done < size };
    });
  }

  /** Bounded breadth-first walk over SFTP, for hosts without a usable shell. */
  async function walk(sftp, start, { maxVisited = 20000, deadline, onEntry }) {
    const queue = [start];
    let visited = 0;
    let incomplete = false;
    while (queue.length) {
      if (Date.now() > deadline || visited >= maxVisited) {
        incomplete = true;
        break;
      }
      const dir = queue.shift();
      let raw;
      try {
        raw = await call((cb) => sftp.readdir(dir, cb));
      } catch {
        continue;
      }
      for (const item of raw) {
        visited += 1;
        const full = remoteJoin(dir, item.filename);
        const isDir = item.attrs.isDirectory();
        const stop = await onEntry(full, item.filename, isDir ? 'd' : item.attrs.isSymbolicLink() ? 'l' : 'f', item.attrs.size ?? 0);
        if (stop) return { incomplete: false };
        if (isDir && item.filename !== '.git' && item.filename !== 'node_modules') queue.push(full);
      }
    }
    return { incomplete };
  }

  const display = (norm, real, absolute) => {
    if (absolute === real) return norm;
    const prefix = real === '/' ? '/' : real + '/';
    if (!absolute.startsWith(prefix)) return absolute;
    const rest = absolute.slice(prefix.length);
    return norm === '/' ? '/' + rest : norm + '/' + rest;
  };

  /** Find entries by name under a directory of the source. */
  async function sourceFind(hostRef, root, { path: input, name, type, ignoreCase = true, maxResults = 200 } = {}) {
    const pattern = asText(name) || '*';
    const cap = Math.min(1000, Math.max(1, Number(maxResults) || 200));
    return withConn(
      hostRef,
      async ({ client, sftp }, h) => {
        const { norm, real } = await confine(sftp, root, input);
        const results = [];
        let truncated = false;
        let incomplete = false;
        let method = 'find';
        const typeExpr = type === 'file' ? '-type f' : type === 'dir' ? '-type d' : '';
        const nameExpr = `${ignoreCase ? '-iname' : '-name'} ${shq(pattern)}`;
        const base = `find ${shq(real)} \\( -name .git -o -name node_modules \\) -prune -o ${typeExpr} ${nameExpr}`;
        let r = await execCollect(client, `${base} -printf '%y\\t%s\\t%p\\n'`, { maxLines: cap, maxBytes: 512 * 1024 }).catch(() => null);
        let plain = false;
        if (r && r.stdout === '' && r.code !== 0 && /printf|unknown|illegal|unrecognized|invalid/i.test(r.stderr) && !execFailed(r)) {
          plain = true;
          r = await execCollect(client, `${base} -print`, { maxLines: cap, maxBytes: 512 * 1024 }).catch(() => null);
        }
        if (r && !execFailed(r)) {
          const lines = r.stdout.split('\n');
          if (r.truncated) lines.pop();
          for (const line of lines) {
            if (!line) continue;
            if (results.length >= cap) {
              truncated = true;
              break;
            }
            if (plain) results.push({ path: display(norm, real, line), type: '' });
            else {
              const [kind, size, ...rest] = line.split('\t');
              results.push({ path: display(norm, real, rest.join('\t')), type: kind === 'd' ? 'dir' : kind === 'l' ? 'link' : 'file', size: Number(size) || 0 });
            }
          }
          truncated = truncated || r.truncated;
          incomplete = r.timedOut;
        } else {
          method = 'sftp';
          const re = globToRegExp(pattern, ignoreCase);
          const w = await walk(sftp, real, {
            deadline: Date.now() + 20_000,
            onEntry: (full, base2, kind, size) => {
              if (type === 'file' && kind !== 'f') return false;
              if (type === 'dir' && kind !== 'd') return false;
              if (!re.test(base2)) return false;
              if (results.length >= cap) {
                truncated = true;
                return true;
              }
              results.push({ path: display(norm, real, full), type: kind === 'd' ? 'dir' : kind === 'l' ? 'link' : 'file', size });
              return false;
            },
          });
          incomplete = w.incomplete;
        }
        return { host: h.name, root, path: norm, pattern, results, truncated, incomplete, method };
      },
      75_000,
    );
  }

  /** Search file contents under a directory (or in one file) of the source. */
  async function sourceGrep(hostRef, root, { path: input, pattern, glob, literal = false, ignoreCase = false, context = 0, maxResults = 200 } = {}) {
    const needle = String(pattern ?? '');
    if (!needle) throw new AppendError('bad-request', 'pattern is required.');
    if (/[\0\n]/.test(needle)) throw new AppendError('bad-request', 'pattern must be a single line.');
    const cap = Math.min(1000, Math.max(1, Number(maxResults) || 200));
    const ctxLines = Math.min(10, Math.max(0, Number(context) || 0));
    const fileGlob = asText(glob);
    return withConn(
      hostRef,
      async ({ client, sftp, entry }, h) => {
        const { norm, real } = await confine(sftp, root, input);
        let method = 'grep';
        let lines = [];
        let truncated = false;
        let incomplete = false;
        if (entry.rg === undefined) {
          const probe = await execCollect(client, 'command -v rg >/dev/null 2>&1 && echo yes || echo no', { timeoutMs: 8000 }).catch(() => null);
          entry.rg = !!probe && probe.stdout.trim() === 'yes';
          entry.exec = !!probe && /^(yes|no)$/.test(probe.stdout.trim());
        }
        let r = null;
        if (entry.exec) {
          const flags = `${ignoreCase ? ' -i' : ''}${literal ? ' -F' : ''}${ctxLines ? ` -C ${ctxLines}` : ''}`;
          const command = entry.rg
            ? `rg --line-number --with-filename --no-heading --color never --hidden --glob '!.git/' --max-columns 400 --max-columns-preview${flags}${fileGlob ? ` -g ${shq(fileGlob)}` : ''} -e ${shq(needle)} -- ${shq(real)}`
            : `grep -rnIH --color=never --exclude-dir=.git --exclude-dir=node_modules${literal ? '' : ' -E'}${flags}${fileGlob ? ` --include=${shq(fileGlob)}` : ''} -e ${shq(needle)} -- ${shq(real)}`;
          method = entry.rg ? 'rg' : 'grep';
          r = await execCollect(client, command, { maxLines: cap, maxBytes: 512 * 1024 }).catch(() => null);
          if (r && execFailed(r)) r = null;
          if (r && r.stdout === '' && r.code !== null && r.code > 1) throw new AppendError('search-failed', `The search failed: ${r.stderr.trim().split('\n')[0] || 'exit ' + r.code}`);
        }
        if (r) {
          const raw = r.stdout.split('\n');
          if (r.truncated) raw.pop();
          for (const line of raw) {
            if (line === '') continue;
            if (lines.length >= cap) {
              truncated = true;
              break;
            }
            // Output names the resolved path; show the path the caller can pass back.
            const shown = real !== '/' && real !== norm && line.startsWith(real) ? norm + line.slice(real.length) : line;
            lines.push(shown.length > 600 ? shown.slice(0, 600) + ' …' : shown);
          }
          truncated = truncated || r.truncated;
          incomplete = r.timedOut;
        } else {
          method = 'sftp';
          let re;
          try {
            re = new RegExp(literal ? needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : needle, ignoreCase ? 'i' : '');
          } catch (error) {
            throw new AppendError('bad-request', `Invalid pattern: ${errText(error)}`);
          }
          const globRe = fileGlob ? globToRegExp(fileGlob, false) : null;
          const scanFile = async (full) => {
            let handle;
            try {
              const st = await call((cb) => sftp.stat(full, cb));
              if (!st.isFile() || (st.size ?? 0) > 512 * 1024) return;
              handle = await call((cb) => sftp.open(full, 'r', cb));
              const buffer = Buffer.alloc(st.size ?? 0);
              let done = 0;
              while (done < buffer.length) {
                const n = await new Promise((resolve, reject) => sftp.read(handle, buffer, done, Math.min(32768, buffer.length - done), done, (error, bytes) => (error ? reject(error) : resolve(bytes))));
                if (!n) break;
                done += n;
              }
              const text = decodeText(buffer.subarray(0, done));
              if (text === null) return;
              const all = text.split(/\r?\n/);
              const shownPath = display(norm, real, full);
              for (let i = 0; i < all.length; i += 1) {
                if (!re.test(all[i])) continue;
                for (let j = Math.max(0, i - ctxLines); j <= Math.min(all.length - 1, i + ctxLines); j += 1) {
                  if (lines.length >= cap) {
                    truncated = true;
                    return;
                  }
                  const body = all[j].length > 400 ? all[j].slice(0, 400) + ' …' : all[j];
                  lines.push(`${shownPath}${j === i ? ':' : '-'}${j + 1}${j === i ? ':' : '-'}${body}`);
                }
              }
            } catch {
              /* unreadable file: skip */
            } finally {
              if (handle) sftp.close(handle, () => {});
            }
          };
          const st = await call((cb) => sftp.stat(real, cb)).catch((error) => {
            throw fsError(error, norm);
          });
          if (st.isFile()) await scanFile(real);
          else {
            let files = 0;
            const w = await walk(sftp, real, {
              deadline: Date.now() + 25_000,
              onEntry: async (full, base2, kind) => {
                if (kind !== 'f' || (globRe && !globRe.test(base2))) return false;
                files += 1;
                if (files > 400) {
                  incomplete = true;
                  return true;
                }
                await scanFile(full);
                return truncated;
              },
            });
            incomplete = incomplete || w.incomplete;
          }
        }
        return { host: h.name, root, path: norm, pattern: needle, lines, truncated, incomplete, method };
      },
      75_000,
    );
  }

  // ------------------------------------------------------------ host records
  async function saveHost(input) {
    const name = asText(input.name);
    const host = asText(input.host);
    const username = asText(input.username);
    const port = Number(input.port) || 22;
    const auth = input.auth === 'key' ? 'key' : 'password';
    if (!NAME_RE.test(name)) throw new AppendError('bad-request', 'Name: use letters, digits, ".", "_" or "-" (it is how you and the AI refer to the host).');
    if (!host) throw new AppendError('bad-request', 'Host is required.');
    if (!username) throw new AppendError('bad-request', 'User name is required.');
    if (!(port >= 1 && port <= 65535)) throw new AppendError('bad-request', 'Port must be between 1 and 65535.');
    const saved = await store.update((hosts) => {
      const id = asText(input.id);
      const existing = id ? hosts.find((h) => h.id === id) : undefined;
      if (id && !existing) throw new AppendError('unknown-host', 'This host was removed.');
      if (hosts.some((h) => h.name.toLowerCase() === name.toLowerCase() && h.id !== id)) throw new AppendError('bad-request', `Another host is already named "${name}".`);
      const next = { ...(existing || { id: randomUUID() }), name, host, port, username, auth, keyPath: auth === 'key' ? asText(input.keyPath) : '' };
      // Omitted or empty secret fields keep the saved value; clearPassword/clearPassphrase remove it.
      if (typeof input.password === 'string' && input.password !== '') next.password = input.password;
      if (input.clearPassword) delete next.password;
      if (typeof input.passphrase === 'string' && input.passphrase !== '') next.passphrase = input.passphrase;
      if (input.clearPassphrase) delete next.passphrase;
      // A different destination is a different server: its key must be confirmed again.
      if (existing && (existing.host !== host || existing.port !== port)) {
        delete next.fingerprint;
        delete next.keyType;
      }
      if (auth === 'password') delete next.passphrase;
      return { hosts: existing ? hosts.map((h) => (h.id === next.id ? next : h)) : [...hosts, next], result: next };
    });
    pool.drop(saved.id);
    notify(saved.id);
    return publicHost(saved);
  }

  async function removeHost(id) {
    await store.update((hosts) => ({ hosts: hosts.filter((h) => h.id !== id), result: true }));
    pool.drop(id);
    notify(id);
    return true;
  }

  /** User-only: trust exactly the fingerprint the user saw. */
  async function trustHost(id, fingerprint, keyType) {
    const fp = asText(fingerprint);
    if (!/^SHA256:[A-Za-z0-9+/]{43}$/.test(fp)) throw new AppendError('bad-request', 'Invalid fingerprint.');
    const saved = await store.update((hosts) => {
      const h = hosts.find((x) => x.id === id);
      if (!h) throw new AppendError('unknown-host', 'This host was removed.');
      h.fingerprint = fp;
      h.keyType = asText(keyType);
      return { hosts, result: h };
    });
    pool.drop(id);
    notify(id);
    return publicHost(saved);
  }

  async function testHost(id) {
    const h = await hostByRef(id);
    pool.drop(h.id);
    const listing = await browse(h, '.');
    return { ok: true, home: listing.path, entries: listing.entries.length };
  }

  /** Find a registered host by name, or register an ~/.ssh/config alias that has a key file. */
  async function ensureHost(ref, { configFile, keyDir } = {}) {
    const hosts = await store.read();
    const key = asText(ref).toLowerCase();
    const found = hosts.find((x) => x.id === ref || x.name.toLowerCase() === key);
    if (found) return { host: found, created: false };
    const alias = (await readSshConfig(configFile)).find((e) => e.alias.toLowerCase() === key);
    if (!alias) {
      throw new AppendError('unknown-host', `No SSH host named "${ref}". Registered hosts: ${hosts.map((x) => x.name).join(', ') || '(none)'}. The user can add one under + Append → SSH path.`);
    }
    const keyPath = alias.identityFile || findDefaultKey(keyDir);
    if (!keyPath) {
      throw new AppendError('auth-missing', `"${alias.alias}" is in ~/.ssh/config but has no private key file, so it needs a password. Ask the user to add it under + Append → SSH path → New host; passwords are only entered there.`);
    }
    const name = alias.alias.replace(/[^A-Za-z0-9._-]/g, '-');
    const saved = await store.update((list) => {
      const next = { id: randomUUID(), name, host: alias.hostName, port: alias.port || 22, username: alias.user || os.userInfo().username, auth: 'key', keyPath };
      return { hosts: [...list, next], result: next };
    });
    notify(saved.id);
    return { host: saved, created: true };
  }

  async function importLegacy() {
    const legacy = await store.legacy();
    if (!legacy.length) return 0;
    return store.update((hosts) => {
      const names = new Set(hosts.map((h) => h.name.toLowerCase()));
      const added = legacy.filter((h) => h && h.name && !names.has(String(h.name).toLowerCase())).map((h) => ({ ...h, id: randomUUID() }));
      return { hosts: [...hosts, ...added], result: added.length };
    });
  }

  return {
    backend: store.backend,
    closeAll: pool.closeAll,
    statusOf: pool.statusOf,
    hostByRef,
    listHosts: async () => (await store.read()).map(publicHost),
    saveHost,
    removeHost,
    trustHost,
    testHost,
    ensureHost,
    legacyCount: async () => {
      const names = new Set((await store.read()).map((h) => h.name.toLowerCase()));
      return (await store.legacy()).filter((h) => h && h.name && !names.has(String(h.name).toLowerCase())).length;
    },
    importLegacy,
    browse,
    sourceList,
    sourceReadLines,
    sourceReadBytes,
    sourceFind,
    sourceGrep,
    decodeText,
    /** Open (or reuse) the connection; throws host-key and authentication errors with their details. */
    check: (ref) => withConn(ref, async () => true),
  };
}
