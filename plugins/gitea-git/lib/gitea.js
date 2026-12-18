import { apiBaseOf, GitError } from './profiles.js';
import { redact } from './git.js';

const RESPONSE_CAP = 400_000;
const TIMEOUT_MS = 30_000;

/** Authorization header value for the Gitea API. */
export function apiAuth(profile, secret) {
  if (!secret) return undefined;
  if (profile.auth === 'basic') return 'Basic ' + Buffer.from(`${profile.username || ''}:${secret}`, 'utf8').toString('base64');
  return `token ${secret}`;
}

/** `/repos/{owner}/{repo}` style path under the API base; refuses absolute URLs and `..`. */
export function apiPath(raw) {
  let p = typeof raw === 'string' ? raw.trim() : '';
  if (!p) throw new GitError('bad-request', 'path is required, for example /repos/{owner}/{repo}/branches.');
  if (/^[a-z]+:/i.test(p) || p.startsWith('//')) throw new GitError('bad-request', 'path must be relative to /api/v1, not a full URL.');
  p = p.replace(/^\/?api\/v1(?=\/|$)/, '');
  if (!p.startsWith('/')) p = '/' + p;
  if (p.split('/').some((s) => s === '..' || s === '.')) throw new GitError('bad-request', 'path must not contain . or .. segments.');
  return p;
}

function messageOf(status, body, server) {
  const detail = body && typeof body === 'object' && typeof body.message === 'string' ? body.message : typeof body === 'string' ? body.slice(0, 300) : '';
  if (status === 401) return `The server did not accept the credentials (401). Check the profile's token in Settings → Git server (Gitea).${detail ? ' ' + detail : ''}`;
  if (status === 403) return `The account is not allowed to do this (403).${detail ? ' ' + detail : ''}`;
  if (status === 404) return `Not found (404): the repository, user, or organisation does not exist or this account cannot see it.${detail ? ' ' + detail : ''}`;
  if (status === 409) return `Conflict (409): it already exists.${detail ? ' ' + detail : ''}`;
  if (status === 422) return `The server rejected the request (422).${detail ? ' ' + detail : ''}`;
  return `${server} answered HTTP ${status}.${detail ? ' ' + detail : ''}`;
}

/**
 * One Gitea API call. Returns `{ status, data, headers }` for 2xx, throws GitError otherwise.
 * The secret is sent only in the Authorization header and redacted from every error.
 */
export async function giteaRequest(profile, secret, { method = 'GET', path, query, body, signal, fetchImpl = fetch } = {}) {
  const url = new URL(apiBaseOf(profile) + apiPath(path));
  if (query && typeof query === 'object') {
    for (const [k, v] of Object.entries(query)) {
      if (v === undefined || v === null || v === '') continue;
      for (const item of Array.isArray(v) ? v : [v]) url.searchParams.append(k, String(item));
    }
  }
  const headers = { accept: 'application/json' };
  const auth = apiAuth(profile, secret);
  if (auth) headers.authorization = auth;
  const init = { method: method.toUpperCase(), headers, redirect: 'manual' };
  if (body !== undefined && init.method !== 'GET' && init.method !== 'HEAD') {
    headers['content-type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  init.signal = signal ? AbortSignal.any([signal, timeout]) : timeout;
  const secrets = secret ? [secret, auth] : [];
  let response;
  try {
    response = await fetchImpl(url.href, init);
  } catch (error) {
    const reason = error && error.cause && error.cause.code ? error.cause.code : error && error.name === 'TimeoutError' ? 'timeout' : error && error.message;
    throw new GitError('unreachable', `Cannot reach ${profile.url} (${redact(String(reason), secrets)}). The server is only reachable inside the company network (or over its VPN).`);
  }
  let text = await response.text();
  if (text.length > RESPONSE_CAP) text = text.slice(0, RESPONSE_CAP);
  let data = text;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    /* keep the text */
  }
  if (response.status >= 300 && response.status < 400) throw new GitError('redirect', `The server redirected to ${response.headers.get('location') || '?'}; check the profile's server URL.`);
  if (!response.ok) {
    const error = new GitError(`http-${response.status}`, redact(messageOf(response.status, data, profile.url), secrets));
    error.status = response.status;
    throw error;
  }
  return { status: response.status, data, total: Number(response.headers.get('x-total-count')) || undefined, truncated: text.length >= RESPONSE_CAP };
}

/** A compact view of a repository object for tool results. */
export function repoSummary(r) {
  if (!r || typeof r !== 'object') return r;
  return {
    full_name: r.full_name,
    description: r.description || '',
    private: !!r.private,
    default_branch: r.default_branch,
    empty: !!r.empty,
    html_url: r.html_url,
    clone_url: r.clone_url,
    updated_at: r.updated_at,
    owner: r.owner && r.owner.login,
    fork: !!r.fork,
    archived: !!r.archived,
  };
}
