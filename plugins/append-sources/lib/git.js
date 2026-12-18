import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { AppendError, asText, errText, isUnderLocal } from './paths.js';

const WINDOWS_GIT = 'C:\\Program Files\\Git\\cmd\\git.exe';
const SAFE = ['-c', 'protocol.ext.allow=never', '-c', 'protocol.file.allow=never', '-c', 'core.longpaths=true', '-c', 'advice.detachedHead=false', '-c', 'credential.interactive=false'];
const SHA_RE = /^[0-9a-f]{7,40}$/i;
const REF_RE = /^[A-Za-z0-9][A-Za-z0-9._\/-]{0,199}$/;
const SEGMENT_RE = /^[A-Za-z0-9_.~-]+$/;
/** Browser-page words that follow `owner/repo` and are never part of a repository path. */
const PAGE_WORDS = new Set(['src', 'tree', 'blob', 'commit', 'commits', 'raw', 'releases', 'tags', 'branches', 'issues', 'pulls', 'pull', 'wiki', 'actions', 'settings', 'activity', 'compare', 'graphs', 'projects', 'milestones', 'labels', 'packages', 'archive', 'media']);
export const LS_REMOTE_TIMEOUT_MS = 30_000;

export function findGit() {
  if (process.env.DSH_APPEND_GIT) return process.env.DSH_APPEND_GIT;
  if (process.platform === 'win32' && existsSync(WINDOWS_GIT)) return WINDOWS_GIT;
  return 'git';
}

const decode = (segment) => {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
};

/** Remove credentials from URLs in any text (`https://user:token@host` → `https://[redacted]@host`). */
export function scrubUrls(text) {
  return String(text ?? '').replace(/(https?:\/\/)[^\s/@:]+(:[^\s/@]*)?@/gi, '$1[redacted]@');
}

/**
 * Understand whatever git address the user pasted, without any network access.
 *
 * Accepted: clone URLs (with or without `.git` and a trailing slash), browser URLs copied from the
 * address bar of Gitea (`/src/branch|tag|commit/…`, `/raw/…`, `/commit/<sha>`), GitHub
 * (`/tree|blob/<ref>/…`, `/commit/<sha>`) and GitLab (`/-/tree|blob/<ref>/…`, `/-/commit/<sha>`),
 * with or without query and fragment; `git@host:owner/repo(.git)`; `ssh://…`; and `owner/repo`.
 *
 * @returns {{ form: 'http'|'scp'|'ssh'|'shorthand', cloneUrl: string, origin: string, host: string,
 *   repoPath: string, name: string, hint: null | { kind: 'tree'|'blob'|'commit'|'branch'|'tag'|'raw', rest: string[] } }}
 */
export function parseGitAddress(input) {
  let text = asText(input);
  if (!text) throw new AppendError('bad-request', 'A repository address is required.');
  if (/[\s\0]/.test(text) || text.startsWith('-')) throw new AppendError('bad-request', 'The repository address is not valid.');
  if (/^github:/i.test(text)) text = text.slice(7);
  if (/^git\+(https?|ssh):\/\//i.test(text)) text = text.slice(4);

  // owner/repo shorthand: the server is chosen later (company Gitea first, then GitHub).
  const short = /^([A-Za-z0-9][A-Za-z0-9_.-]*)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?$/.exec(text);
  if (short && !text.includes(':')) {
    const repoPath = `${short[1]}/${short[2]}`;
    return { form: 'shorthand', cloneUrl: '', origin: '', host: '', repoPath, name: short[2], hint: null };
  }

  // scp-like: git@host:owner/repo(.git)
  const scp = /^([A-Za-z0-9_.-]+)@([A-Za-z0-9.-]+):(?!\/\/)([^\s]+?)(?:\.git)?\/?$/.exec(text);
  if (scp) {
    const repoPath = scp[3].replace(/^\/+/, '');
    if (!repoPath || repoPath.split('/').some((s) => !s || s === '..')) throw new AppendError('bad-request', 'The repository address is not valid.');
    return { form: 'scp', cloneUrl: `${scp[1]}@${scp[2]}:${repoPath}.git`, origin: `ssh://${scp[2]}`, host: scp[2].toLowerCase(), repoPath, name: repoPath.split('/').pop(), hint: null };
  }

  let url;
  try {
    url = new URL(text);
  } catch {
    throw new AppendError('bad-request', 'Paste a repository address: an http(s) or ssh URL (a browser address works too), git@host:owner/repo, or owner/repo.');
  }
  const scheme = url.protocol.replace(/:$/, '').toLowerCase();
  if (!['http', 'https', 'ssh'].includes(scheme)) throw new AppendError('bad-request', `Unsupported address type "${scheme}:". Use http(s) or ssh.`);
  if (url.password || (url.username && scheme !== 'ssh')) {
    throw new AppendError('credentials-in-url', 'The address contains a user name or password/token. Remove it: tokens belong in Settings → Git server (Gitea), never in the address.');
  }
  const segments = url.pathname.split('/').filter(Boolean).map(decode);
  if (segments.some((s) => s === '..' || s === '.')) throw new AppendError('bad-request', 'The repository address is not valid.');
  if (segments.length === 0) throw new AppendError('bad-request', 'The address names a server but no repository.');
  const host = url.hostname.toLowerCase();
  const origin = `${scheme}://${url.host.toLowerCase()}`;

  if (scheme === 'ssh') {
    const repoPath = segments.join('/').replace(/\.git$/i, '');
    const user = url.username ? `${url.username}@` : '';
    return { form: 'ssh', cloneUrl: `ssh://${user}${url.host}/${repoPath}.git`, origin, host, repoPath, name: repoPath.split('/').pop(), hint: null };
  }

  let repoSegs = segments;
  let hint = null;
  const dash = segments.indexOf('-');
  if (dash >= 2) {
    // GitLab: /group/sub/repo/-/tree/<ref>/<path>
    repoSegs = segments.slice(0, dash);
    const kind = segments[dash + 1];
    const rest = segments.slice(dash + 2);
    if ((kind === 'tree' || kind === 'blob' || kind === 'raw') && rest.length) hint = { kind: kind === 'raw' ? 'blob' : kind, rest };
    else if (kind === 'commit' && rest.length) hint = { kind: 'commit', rest };
  } else if (segments.length > 2 && PAGE_WORDS.has(segments[2].toLowerCase())) {
    repoSegs = segments.slice(0, 2);
    const word = segments[2].toLowerCase();
    const rest = segments.slice(3);
    if ((word === 'src' || word === 'raw') && ['branch', 'tag', 'commit'].includes(String(rest[0]).toLowerCase())) {
      // Gitea: /owner/repo/src/branch/<branch>/<path>, /src/tag/…, /src/commit/<sha>/…
      const sub = rest[0].toLowerCase();
      if (rest.length > 1) hint = { kind: sub === 'commit' ? 'commit' : word === 'raw' ? 'blob' : sub, rest: rest.slice(1) };
    } else if ((word === 'tree' || word === 'blob' || word === 'raw' || word === 'src') && rest.length) hint = { kind: word === 'tree' || word === 'src' ? 'tree' : 'blob', rest };
    else if ((word === 'commit' || word === 'commits') && rest.length && SHA_RE.test(rest[0])) hint = { kind: 'commit', rest };
    else if (word === 'releases' && String(rest[0]).toLowerCase() === 'tag' && rest[1]) hint = { kind: 'tag', rest: rest.slice(1) };
  }
  const repoPath = repoSegs.join('/').replace(/\.git$/i, '');
  if (!repoPath || repoSegs.some((s) => !SEGMENT_RE.test(s))) throw new AppendError('bad-request', 'The address does not name a repository (expected …/owner/repository).');
  return { form: 'http', cloneUrl: `${origin}/${repoPath}.git`, origin, host, repoPath, name: repoSegs[repoSegs.length - 1].replace(/\.git$/i, ''), hint };
}

/** Back-compatible summary of an address that is already a clone URL (used for clone folder names). */
export function parseGitUrl(input) {
  const parsed = parseGitAddress(input);
  if (parsed.form === 'shorthand') return { url: `https://github.com/${parsed.repoPath}.git`, slug: slugOf(parsed.repoPath), name: parsed.name };
  return { url: parsed.cloneUrl, slug: slugOf(parsed.repoPath), name: parsed.name };
}

const slugOf = (repoPath) => repoPath.split('/').slice(-2).join('-').replace(/[^A-Za-z0-9._-]/g, '-').slice(0, 60) || 'repo';

export function cleanRef(input) {
  const ref = asText(input);
  if (!ref) return '';
  if (!REF_RE.test(ref) || ref.includes('..')) throw new AppendError('bad-request', 'The branch, tag, or commit is not valid.');
  return ref;
}

export function cleanSubpath(input) {
  const text = asText(input).replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  if (!text) return '';
  const parts = text.split('/').filter(Boolean);
  if (parts.some((p) => p === '..' || p === '.' || p.includes('\0'))) throw new AppendError('bad-request', 'The folder inside the repository is not valid.');
  return parts.join('/');
}

export function cloneDirFor(reposRoot, url, ref) {
  const { slug } = parseGitUrl(url);
  const hash = createHash('sha1').update(url.toLowerCase() + '@' + (ref || '')).digest('hex').slice(0, 10);
  return path.join(reposRoot, `${slug}-${hash}`);
}

// ------------------------------------------------------------------- running git
/**
 * Run git without a shell. `auth` (optional) is `{ env, redact }` from the Gitea plugin: credentials
 * ride on per-process config in `env`, never in argv, URLs or `.git/config`.
 */
export function run(git, args, { cwd, timeoutMs = 180_000, auth } = {}) {
  return new Promise((resolve) => {
    let child;
    const env = { ...process.env, ...(auth && auth.env ? auth.env : {}), GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never', GIT_ASKPASS: '', SSH_ASKPASS: '', GIT_SSH_COMMAND: 'ssh -oBatchMode=yes' };
    const clean = (text) => scrubUrls(auth && typeof auth.redact === 'function' ? auth.redact(text) : text);
    try {
      child = spawn(git, [...SAFE, ...args], { cwd, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env });
    } catch (error) {
      resolve({ code: -1, stdout: '', stderr: clean(errText(error)), timedOut: false });
      return;
    }
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, timeoutMs);
    child.stdout.on('data', (d) => {
      if (stdout.length < 400_000) stdout += d;
    });
    child.stderr.on('data', (d) => {
      if (stderr.length < 20_000) stderr += d;
    });
    child.on('error', (error) => {
      clearTimeout(timer);
      resolve({ code: -1, stdout: clean(stdout), stderr: error.code === 'ENOENT' ? 'Git is not installed or not on the PATH.' : clean(errText(error)), timedOut });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout: clean(stdout), stderr: clean(stderr), timedOut });
    });
  });
}

const lastLine = (text) => {
  const lines = String(text).trim().split(/\r?\n/).filter(Boolean);
  return (lines.find((l) => /fatal|error/i.test(l)) || lines[lines.length - 1] || 'git failed').slice(0, 400);
};

/**
 * Turn a failed git run into an error the user and the model can act on.
 * `context.origin` names the server; `context.authName` the Gitea profile used, if any;
 * `context.giteaHint` adds the "add a profile" advice when no profile matched the server.
 */
export function gitFailure(result, what, context = {}) {
  const text = `${result.stderr}\n${result.stdout}`;
  const where = context.origin ? context.origin.replace(/^https?:\/\//, '') : 'the server';
  const profileHint = context.authName
    ? ` The Gitea profile "${context.authName}" was used; check its token in Settings → Git server (Gitea).`
    : context.giteaHint
      ? ` If it is a private repository on a Gitea server, add a profile for ${context.origin} in Settings → Git server (Gitea); it is then used automatically.`
      : '';
  if (result.timedOut) return new AppendError('git-timeout', `${what}: git took too long (the repository may be very large, or ${where} is slow).`);
  if (/Could not resolve host|Failed to connect|Connection (timed out|refused)|Couldn't connect|Network is unreachable|No route to host|Operation timed out/i.test(text)) {
    return new AppendError('git-unreachable', `${what}: cannot reach ${where}. Company servers are reachable only inside the company network (or its VPN).`);
  }
  if (/Remote branch .* not found|couldn't find remote ref|not our ref|unknown revision|did not match any/i.test(text)) {
    return new AppendError('git-ref-not-found', `${what}: the branch, tag or commit${context.ref ? ` "${context.ref}"` : ''} does not exist in the repository.`);
  }
  if (/Authentication failed|could not read Username|could not read Password|terminal prompts disabled|Cannot prompt because user interactivity|HTTP Basic: Access denied|\b401\b|\b403\b|Permission denied \(publickey|access denied/i.test(text)) {
    return new AppendError('git-no-access', `${what}: ${where} refused access.${profileHint || ' Check your access to the repository.'}`);
  }
  if (/repository .* not found|Repository not found|not found|\b404\b|does not appear to be a git repository/i.test(text)) {
    return new AppendError('git-not-found', `${what}: the repository was not found, or this account cannot see it. Check the address.${profileHint}`);
  }
  return new AppendError('git-failed', `${what}: ${lastLine(result.stderr || result.stdout)}`);
}

async function must(git, args, options, what, context) {
  const r = await run(git, args, options);
  if (r.code !== 0) throw gitFailure(r, what, context);
  return r.stdout.trim();
}

/**
 * List a remote's branches and tags (and its default branch) without cloning.
 * @returns {Promise<{ heads: Set<string>, tags: Set<string>, defaultBranch: string }>}
 */
export async function lsRemote(git, url, { auth, context } = {}) {
  const r = await run(git, ['ls-remote', '--heads', '--tags', '--', url], { auth, timeoutMs: LS_REMOTE_TIMEOUT_MS });
  if (r.code !== 0) throw gitFailure(r, 'Cannot read the repository', context);
  const heads = new Set();
  const tags = new Set();
  for (const line of r.stdout.split(/\r?\n/)) {
    const m = /^[0-9a-f]{40}\s+refs\/(heads|tags)\/(.+?)(\^\{\})?$/.exec(line.trim());
    if (m) (m[1] === 'heads' ? heads : tags).add(m[2]);
  }
  const head = await run(git, ['ls-remote', '--symref', '--', url, 'HEAD'], { auth, timeoutMs: LS_REMOTE_TIMEOUT_MS });
  const sym = /^ref:\s+refs\/heads\/(\S+)\s+HEAD/m.exec(head.stdout || '');
  return { heads, tags, defaultBranch: sym ? sym[1] : '' };
}

/**
 * Split the path after a browser URL's ref marker into `ref` and the path inside the repository.
 * Branch names may contain "/", so the longest prefix that is a real branch or tag wins.
 */
export function splitRefAndPath(rest, refs, kind) {
  const names = kind === 'tag' ? refs.tags : kind === 'branch' ? refs.heads : new Set([...refs.heads, ...refs.tags]);
  for (let n = rest.length; n >= 1; n -= 1) {
    const candidate = rest.slice(0, n).join('/');
    if (names.has(candidate)) return { ref: candidate, refKind: refs.tags.has(candidate) && !refs.heads.has(candidate) ? 'tag' : 'branch', subpath: rest.slice(n).join('/') };
  }
  if (SHA_RE.test(rest[0])) return { ref: rest[0], refKind: 'commit', subpath: rest.slice(1).join('/') };
  return null;
}

/**
 * Turn a pasted address into what to clone. Network access only when needed: to split a browser
 * URL's branch from its folder, and to decide where `owner/repo` lives.
 *
 * @param {object} o
 * @param {string} o.input pasted address
 * @param {string} [o.ref] explicit branch/tag/commit (wins over one in the address)
 * @param {string} [o.subpath] explicit folder inside the repository (wins over one in the address)
 * @param {(url: string) => Promise<{ env?: object, redact?: Function, profile?: string } | null>} [o.authFor]
 * @param {() => Promise<{ url: string, profile: string } | null>} [o.defaultGitea] default Gitea server for owner/repo
 */
export async function resolveAddress({ git = findGit(), input, ref, subpath, authFor, defaultGitea, giteaPresent = false }) {
  const parsed = parseGitAddress(input);
  const explicitRef = cleanRef(ref);
  let explicitSub = cleanSubpath(subpath);
  const authOf = async (url) => (authFor ? (await authFor(url).catch(() => null)) || null : null);
  const contextOf = (origin, auth, theRef) => ({ origin, authName: auth && auth.profile ? auth.profile : '', giteaHint: giteaPresent && !(auth && auth.profile) && /^https?:/.test(origin), ref: theRef });

  let { cloneUrl, origin } = parsed;
  let server = parsed.host;
  let auth = null;
  let refs = null;
  if (parsed.form === 'shorthand') {
    // owner/repo: the company Gitea (when a default profile exists and has the repository), else GitHub.
    const gitea = defaultGitea ? await defaultGitea().catch(() => null) : null;
    let picked = false;
    if (gitea && gitea.url) {
      const candidate = `${gitea.url.replace(/\/+$/, '')}/${parsed.repoPath}.git`;
      const candidateAuth = await authOf(candidate);
      try {
        refs = await lsRemote(git, candidate, { auth: candidateAuth, context: contextOf(new URL(gitea.url).origin, candidateAuth) });
        cloneUrl = candidate;
        origin = new URL(gitea.url).origin;
        server = new URL(gitea.url).host;
        auth = candidateAuth;
        picked = true;
      } catch {
        refs = null;
      }
    }
    if (!picked) {
      cloneUrl = `https://github.com/${parsed.repoPath}.git`;
      origin = 'https://github.com';
      server = 'github.com';
    }
  }
  if (!auth) auth = await authOf(cloneUrl);
  const context = (theRef) => contextOf(origin, auth, theRef);

  let resolvedRef = explicitRef;
  let refKind = explicitRef ? (SHA_RE.test(explicitRef) ? 'commit' : 'branch') : '';
  let fromAddress = '';
  let fileHint = false;
  if (parsed.hint) {
    const { kind, rest } = parsed.hint;
    fileHint = kind === 'blob';
    if (kind === 'commit') {
      if (!SHA_RE.test(rest[0])) throw new AppendError('bad-request', 'The commit in the address is not valid.');
      if (!explicitRef) {
        resolvedRef = rest[0];
        refKind = 'commit';
      }
      fromAddress = rest.slice(1).join('/');
    } else {
      refs = refs || (await lsRemote(git, cloneUrl, { auth, context: context('') }));
      const split = splitRefAndPath(rest, refs, kind === 'tag' || kind === 'branch' ? kind : '');
      if (!split) throw new AppendError('git-ref-not-found', `The branch or tag in the address ("${rest.join('/')}") does not exist in ${parsed.repoPath}.`);
      if (!explicitRef) {
        resolvedRef = split.ref;
        refKind = split.refKind;
      }
      fromAddress = split.subpath;
    }
  }
  const finalSub = explicitSub || cleanSubpath(fromAddress);
  return {
    url: cloneUrl,
    origin,
    server,
    repoPath: parsed.repoPath,
    name: parsed.name,
    ref: resolvedRef,
    refKind,
    subpath: finalSub,
    fileHint: !explicitSub && fileHint,
    auth,
    authName: auth && auth.profile ? auth.profile : '',
    defaultBranch: refs ? refs.defaultBranch : '',
    form: parsed.form,
    context: context(resolvedRef),
  };
}

async function headOf(git, dir) {
  return must(git, ['-C', dir, 'rev-parse', 'HEAD'], {}, 'Cannot read the checked-out commit');
}

/** The branch the clone is on ('' when detached at a commit or tag). */
export async function branchOf(git, dir) {
  const r = await run(git, ['-C', dir, 'symbolic-ref', '--quiet', '--short', 'HEAD']);
  return r.code === 0 ? r.stdout.trim() : '';
}

/** Remove a clone, refusing any path that is not strictly inside the repos root. */
export async function removeClone(reposRoot, dir) {
  const root = path.resolve(reposRoot);
  const target = path.resolve(dir);
  if (target === root || !isUnderLocal(root, target)) throw new AppendError('bad-request', 'Refusing to remove a folder outside the repository cache.');
  await rm(target, { recursive: true, force: true, maxRetries: 3 });
}

/** Shallow-clone `url` at `ref` into `dir` (or refresh it when it is already a clone). */
export async function cloneOrRefresh({ git = findGit(), reposRoot, url, ref, refKind = '', dir, auth, context = {} }) {
  if (existsSync(path.join(dir, '.git'))) return refresh({ git, dir, ref, auth, context });
  await mkdir(reposRoot, { recursive: true });
  const tmp = `${dir}.tmp-${randomUUID().slice(0, 8)}`;
  const ctx = { ...context, ref };
  try {
    if (ref && (refKind === 'commit' || (!refKind && SHA_RE.test(ref)))) {
      await must(git, ['init', '-q', tmp], {}, 'Cannot create the clone');
      await must(git, ['-C', tmp, 'remote', 'add', 'origin', url], {}, 'Cannot set the remote');
      await must(git, ['-C', tmp, 'fetch', '--depth', '1', 'origin', ref], { auth }, 'Cannot fetch the commit', ctx);
      await must(git, ['-C', tmp, 'checkout', '-q', 'FETCH_HEAD'], {}, 'Cannot check out the commit');
    } else {
      await must(git, ['clone', '--depth', '1', '--single-branch', '--no-tags', ...(ref ? ['--branch', ref] : []), '--', url, tmp], { auth }, 'Cannot clone the repository', ctx);
    }
    if (existsSync(dir)) await removeClone(reposRoot, dir);
    await rename(tmp, dir);
  } catch (error) {
    await rm(tmp, { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
    throw error;
  }
  return { head: await headOf(git, dir), branch: await branchOf(git, dir), fetchedAt: Date.now() };
}

/** Fetch the latest commit of the source's ref and move the clone to it. The clone is a cache: local edits are discarded. */
export async function refresh({ git = findGit(), dir, ref, auth, context = {} }) {
  if (!existsSync(path.join(dir, '.git'))) throw new AppendError('not-found', 'The clone is missing; append the repository again.');
  await must(git, ['-C', dir, 'fetch', '--depth', '1', 'origin', ...(ref ? [ref] : [])], { auth }, 'Cannot fetch from the repository', { ...context, ref });
  await must(git, ['-C', dir, 'reset', '-q', '--hard', 'FETCH_HEAD'], {}, 'Cannot update the clone');
  return { head: await headOf(git, dir), branch: await branchOf(git, dir), fetchedAt: Date.now() };
}
