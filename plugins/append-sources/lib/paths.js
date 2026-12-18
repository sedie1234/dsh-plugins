import { realpath } from 'node:fs/promises';
import path from 'node:path';

const posix = path.posix;

/** An error whose message is safe to show to the user and to return to the model. */
export class AppendError extends Error {
  constructor(code, message, details) {
    super(message);
    this.name = 'AppendError';
    this.code = code;
    this.details = details;
  }
}

export const asText = (value) => (typeof value === 'string' ? value.trim() : '');
export const errText = (error) => (error && error.message ? error.message : String(error));

function clean(input) {
  const raw = String(input ?? '').trim();
  if (raw.includes('\0')) throw new AppendError('bad-request', 'The path contains an invalid character.');
  return raw;
}

// ------------------------------------------------------------------- remote
/** Normalise an absolute remote root: forward slashes, no trailing slash except "/". */
export function normalizeRemoteRoot(input) {
  const text = clean(input).replace(/\\/g, '/');
  if (!text) throw new AppendError('bad-request', 'A remote path is required.');
  if (!text.startsWith('/')) throw new AppendError('bad-request', 'Remote paths must be absolute (start with "/").');
  const norm = posix.normalize(text);
  return norm.length > 1 ? norm.replace(/\/+$/, '') : '/';
}

export function isUnderRemote(root, target) {
  if (root === '/') return target.startsWith('/');
  return target === root || target.startsWith(root + '/');
}

/** Resolve a caller's path (relative to the root, or absolute inside it); rejects anything outside the root. */
export function resolveRemote(root, input) {
  const raw = clean(input).replace(/\\/g, '/');
  const joined = raw === '' || raw === '.' ? root : raw.startsWith('/') ? raw : root === '/' ? '/' + raw : root + '/' + raw;
  let norm = posix.normalize(joined);
  if (norm.length > 1) norm = norm.replace(/\/+$/, '');
  if (!isUnderRemote(root, norm)) {
    throw new AppendError('outside-root', `"${raw}" is outside the appended root ${root}. Use a path relative to the root, or an absolute path inside it.`);
  }
  return norm;
}

/** Path of `target` relative to `root` ('' for the root itself). */
export function relRemote(root, target) {
  if (target === root) return '';
  return root === '/' ? target.slice(1) : target.slice(root.length + 1);
}

/** Quote one argument for a POSIX shell. */
export function shq(value) {
  const text = String(value);
  if (text.includes('\0')) throw new AppendError('bad-request', 'The value contains an invalid character.');
  return "'" + text.replace(/'/g, "'\\''") + "'";
}

// -------------------------------------------------------------------- local
export function isUnderLocal(base, target) {
  const rel = path.relative(base, target);
  return rel === '' || (rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel));
}

/** Resolve a caller's path against a local root without touching the disk; rejects `..` escapes. */
export function resolveLocal(root, input) {
  const base = path.resolve(root);
  const raw = clean(input);
  const target = raw === '' || raw === '.' ? base : path.resolve(base, raw);
  if (!isUnderLocal(base, target)) throw new AppendError('outside-root', `"${raw}" is outside the appended folder ${base}.`);
  return target;
}

/** Like resolveLocal, and also requires the real path (links followed) to stay inside the real root. */
export async function confineLocal(root, input) {
  const target = resolveLocal(root, input);
  let realRoot;
  try {
    realRoot = await realpath(path.resolve(root));
  } catch {
    throw new AppendError('not-found', `The folder ${root} does not exist.`);
  }
  let realTarget;
  try {
    realTarget = await realpath(target);
  } catch (error) {
    if (error && error.code === 'ENOENT') throw new AppendError('not-found', `No such file or directory: ${target}`);
    throw new AppendError('local-error', `${target}: ${errText(error)}`);
  }
  if (!isUnderLocal(realRoot, realTarget)) throw new AppendError('outside-root', `"${clean(input)}" resolves outside the appended folder.`);
  return { target, realTarget, realRoot };
}
