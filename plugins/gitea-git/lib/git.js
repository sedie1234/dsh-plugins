import { spawn } from 'node:child_process';
import path from 'node:path';
import { GitError } from './profiles.js';

const OUTPUT_CAP = 200_000;
export const DEFAULT_TIMEOUT_MS = 5 * 60_000;

/** Subcommands that talk to a remote and therefore receive the profile's credentials. */
export const NETWORK_SUBCOMMANDS = new Set(['clone', 'fetch', 'pull', 'push', 'ls-remote', 'remote', 'submodule']);
const REFUSED_SUBCOMMANDS = new Set(['credential', 'credential-cache', 'credential-store', 'credential-manager', 'credential-manager-core', 'var', 'daemon', 'http-backend', 'instaweb', 'upload-pack', 'receive-pack', 'shell', 'web--browse', 'askpass']);
const SECRETISH = /(extraheader|credential|askpass|sshcommand|core\.pager|core\.editor|core\.hookspath|http\.[^=]*\.?proxy|\.helper\b)/i;

const basicHeader = (user, secret) => 'Basic ' + Buffer.from(`${user}:${secret}`, 'utf8').toString('base64');

/** Strings that must never appear in anything shown to the model or the user. */
export function secretsOf(profile, secret) {
  if (!secret) return [];
  const user = profile.username || 'token';
  const encoded = basicHeader(user, secret).slice(6);
  return [secret, encoded, encodeURIComponent(secret)].filter((s, i, a) => s && s.length >= 4 && a.indexOf(s) === i);
}

/** Remove secrets, Authorization headers and credentials embedded in URLs. */
export function redact(text, secrets = []) {
  let out = String(text ?? '');
  for (const s of secrets) if (s) out = out.split(s).join('[redacted]');
  out = out.replace(/(authorization\s*[:=]\s*)(basic|bearer|token)?\s*[^\s'"]+/gi, (_m, head, scheme) => `${head}${scheme ? scheme + ' ' : ''}[redacted]`);
  out = out.replace(/(https?:\/\/)[^\s/@:]+(:[^\s/@]*)?@/gi, '$1[redacted]@');
  return out;
}

/**
 * Environment for one git process. Credentials ride on a per-process config entry
 * (`http.<server>/.extraHeader`), so remote URLs and `.git/config` stay clean, and every
 * credential helper and prompt is switched off so Git Credential Manager cannot step in.
 */
export function gitEnv(profile, secret, { base = process.env, withAuth = true } = {}) {
  const env = {};
  for (const [k, v] of Object.entries(base)) {
    if (/^GIT_CONFIG_(COUNT|KEY_\d+|VALUE_\d+|PARAMETERS)$/i.test(k)) continue;
    if (/^(GIT_ASKPASS|SSH_ASKPASS|GIT_TRACE.*|GIT_CURL_VERBOSE)$/i.test(k)) continue;
    env[k] = v;
  }
  const entries = [
    ['credential.helper', ''],
    [`credential.${profile.url}.helper`, ''],
    ['core.askPass', ''],
  ];
  if (withAuth && secret) entries.push([`http.${profile.url}/.extraHeader`, `Authorization: ${basicHeader(profile.username || 'token', secret)}`]);
  env.GIT_CONFIG_COUNT = String(entries.length);
  entries.forEach(([key, value], i) => {
    env[`GIT_CONFIG_KEY_${i}`] = key;
    env[`GIT_CONFIG_VALUE_${i}`] = value;
  });
  env.GIT_TERMINAL_PROMPT = '0';
  env.GCM_INTERACTIVE = 'never';
  env.GIT_ASKPASS = '';
  // No process may wait for a person: ':' is git's built-in no-op editor.
  env.GIT_EDITOR = ':';
  env.GIT_SEQUENCE_EDITOR = ':';
  env.GIT_MERGE_AUTOEDIT = 'no';
  env.GIT_PAGER = 'cat';
  env.LC_ALL = env.LC_ALL || 'C.UTF-8';
  return env;
}

/** Arguments that set the commit identity for one command. */
export function identityArgs(profile) {
  const out = [];
  if (profile.authorName) out.push('-c', `user.name=${profile.authorName}`);
  if (profile.authorEmail) out.push('-c', `user.email=${profile.authorEmail}`);
  return out;
}

/** Clone/remote URL for `owner/name`, a path on the profile's server, or a full http(s) URL. */
export function repoUrl(profile, ref) {
  const text = typeof ref === 'string' ? ref.trim() : '';
  if (!text) throw new GitError('bad-request', 'repo is required (owner/name or an http(s) URL).');
  if (/^[\w.-]+\/[\w.-]+$/.test(text)) return `${profile.url}/${text.replace(/\.git$/i, '')}.git`;
  let url;
  try {
    url = new URL(text);
  } catch {
    throw new GitError('bad-request', `Not a repository reference: ${text}. Use owner/name or an http(s) URL.`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new GitError('bad-request', 'Only http(s) repository URLs are supported.');
  url.username = '';
  url.password = '';
  return url.href;
}

/** `owner/name` of a URL on the profile's server, or undefined. */
export function repoPathOf(profile, url) {
  const base = profile.url.replace(/\/+$/, '') + '/';
  if (!String(url).startsWith(base)) return undefined;
  const rest = String(url).slice(base.length).replace(/\.git$/i, '').replace(/\/+$/, '');
  return /^[\w.-]+\/[\w.-]+$/.test(rest) ? rest : undefined;
}

/** Absolute directory for a tool argument: relative paths resolve against the session's directory. */
export function resolveDir(base, input) {
  const text = typeof input === 'string' ? input.trim() : '';
  if (!text) return path.resolve(base);
  if (text.includes('\0')) throw new GitError('bad-request', 'Invalid path.');
  return path.resolve(base, text);
}

/** Validate the argv of `git_run`; returns `{ argv, network }` or throws. */
export function checkRunArgs(argv) {
  if (!Array.isArray(argv) || argv.length === 0 || argv.some((a) => typeof a !== 'string')) throw new GitError('bad-request', 'args must be a non-empty array of strings, starting with the git subcommand.');
  if (argv.length > 200 || argv.some((a) => a.length > 4000 || a.includes('\0'))) throw new GitError('bad-request', 'Too many or too long arguments.');
  const sub = argv[0];
  if (!/^[a-z][a-z0-9-]*$/.test(sub)) throw new GitError('refused', 'The first argument must be a git subcommand (options such as -c or -C before it are not allowed; use the cwd parameter).');
  if (REFUSED_SUBCOMMANDS.has(sub) || sub.startsWith('credential')) throw new GitError('refused', `git ${sub} is not allowed through git_run.`);
  if (sub === 'config') {
    if (argv.some((a) => /^--(global|system|file|blob)\b/.test(a) || a === '-f')) throw new GitError('refused', 'git config may only touch the repository config (no --global, --system or --file).');
    if (argv.some((a) => /^(-l|--list|--get-regexp|--get-urlmatch|--show-origin|-e|--edit)$/.test(a))) throw new GitError('refused', 'Listing or editing the whole config is not allowed; read single keys with git config --get <key>.');
  }
  if (argv.some((a) => SECRETISH.test(a))) throw new GitError('refused', 'Arguments that touch credentials, headers, helpers, pagers, editors or hooks are not allowed.');
  if (argv.some((a) => /^--(upload-pack|receive-pack|exec)\b/.test(a))) throw new GitError('refused', 'Custom pack programs are not allowed.');
  return { argv, network: NETWORK_SUBCOMMANDS.has(sub) };
}

/**
 * Run git without a shell. Output is capped, redacted, and returned with the exit code.
 * @returns {Promise<{ code: number|null, stdout: string, stderr: string, timedOut: boolean, truncated: boolean }>}
 */
export function runGit(args, { cwd, env, secrets = [], timeoutMs = DEFAULT_TIMEOUT_MS, signal, gitPath = 'git' } = {}) {
  return new Promise((resolve, reject) => {
    let child;
    try {
      child = spawn(gitPath, args, { cwd, env, shell: false, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (error) {
      reject(new GitError('git-missing', `Cannot start git: ${error.message}`));
      return;
    }
    const out = [];
    const err = [];
    let size = 0;
    let truncated = false;
    let timedOut = false;
    const take = (list) => (chunk) => {
      if (size >= OUTPUT_CAP) {
        truncated = true;
        return;
      }
      const room = OUTPUT_CAP - size;
      const piece = chunk.length > room ? chunk.subarray(0, room) : chunk;
      if (piece.length < chunk.length) truncated = true;
      size += piece.length;
      list.push(piece);
    };
    child.stdout.on('data', take(out));
    child.stderr.on('data', take(err));
    const kill = () => {
      try {
        child.kill();
      } catch {
        /* already gone */
      }
    };
    const timer = setTimeout(() => {
      timedOut = true;
      kill();
    }, timeoutMs);
    const onAbort = () => kill();
    signal?.addEventListener?.('abort', onAbort, { once: true });
    child.on('error', (error) => {
      clearTimeout(timer);
      signal?.removeEventListener?.('abort', onAbort);
      reject(new GitError(error.code === 'ENOENT' ? 'git-missing' : 'git-failed', error.code === 'ENOENT' ? 'git is not installed or not on PATH.' : redact(error.message, secrets)));
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      signal?.removeEventListener?.('abort', onAbort);
      resolve({
        code,
        stdout: redact(Buffer.concat(out).toString('utf8'), secrets),
        stderr: redact(Buffer.concat(err).toString('utf8'), secrets),
        timedOut,
        truncated,
      });
    });
  });
}

/** Turn a failed git run into a readable error. */
export function explainGitFailure(result, { server } = {}) {
  const text = `${result.stderr}\n${result.stdout}`;
  if (result.timedOut) return 'git timed out.';
  if (/non-fast-forward|fetch first|\[rejected\]/i.test(text)) return 'The remote has commits you do not have (non-fast-forward). Pull (or fetch and merge/rebase) first, then push again.';
  if (/Authentication failed|could not read Username|403|401|terminal prompts disabled/i.test(text)) return 'The server refused the credentials. Check the profile\'s token or password in Settings → Git server (Gitea).';
  if (/repository .* not found|not found|404/i.test(text)) return 'The repository was not found on the server, or this account cannot see it.';
  if (/Could not resolve host|Failed to connect|Connection (timed out|refused)|Couldn't connect|timed out/i.test(text)) return `Cannot reach ${server || 'the Git server'}. It is only reachable inside the company network (or over its VPN).`;
  if (/not a git repository/i.test(text)) return 'The directory is not a git repository.';
  return '';
}
