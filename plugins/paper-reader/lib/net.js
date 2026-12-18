import { PaperError } from './ids.js';

export const USER_AGENT = 'dsh-paper-reader/0.1 (DeepSeek Harness plugin; research reading tool)';
const RETRY_STATUS = new Set([429, 500, 502, 503, 504]);
/** Minimum spacing between requests per host (arXiv asks for one request every 3 seconds). */
const HOST_INTERVAL = { 'export.arxiv.org': 3100, 'arxiv.org': 1000, 'api.semanticscholar.org': 1100, 'api.github.com': 300 };
const lastAt = new Map();

const sleep = (ms, signal) =>
  new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason || new Error('aborted'));
    const t = setTimeout(resolve, ms);
    signal?.addEventListener?.('abort', () => {
      clearTimeout(t);
      reject(signal.reason || new Error('aborted'));
    }, { once: true });
  });

async function pace(host, signal) {
  const gap = HOST_INTERVAL[host];
  if (!gap) return;
  const wait = (lastAt.get(host) || 0) + gap - Date.now();
  if (wait > 0) await sleep(wait, signal);
  lastAt.set(host, Date.now());
}

/** Remove secrets (API keys) from text that may reach the model. */
export function redact(text, secrets = []) {
  let out = String(text ?? '');
  for (const s of secrets) if (s && s.length >= 6) out = out.split(s).join('[redacted]');
  return out.replace(/(x-api-key["':\s=]+)[^\s"',}]+/gi, '$1[redacted]');
}

/**
 * fetch with a User-Agent, a timeout, per-host pacing and a few retries on 429/5xx (honouring
 * Retry-After up to a limit). Throws PaperError('network' | 'rate-limited' | 'http') on failure
 * unless `okStatuses` accepts the status.
 */
export async function getUrl(url, { fetchImpl = globalThis.fetch, headers = {}, timeoutMs = 30_000, retries = 2, signal, okStatuses = [], method = 'GET' } = {}) {
  let host = '';
  try {
    host = new URL(url).hostname;
  } catch {
    throw new PaperError('bad-request', `Not a valid URL: ${url}`);
  }
  let lastStatus = 0;
  for (let attempt = 0; ; attempt++) {
    await pace(host, signal);
    const controller = new AbortController();
    const onAbort = () => controller.abort(signal?.reason);
    signal?.addEventListener?.('abort', onAbort, { once: true });
    const timer = setTimeout(() => controller.abort(new Error('timeout')), timeoutMs);
    let res;
    try {
      res = await fetchImpl(url, { method, headers: { 'user-agent': USER_AGENT, ...headers }, redirect: 'follow', signal: controller.signal });
    } catch (error) {
      clearTimeout(timer);
      signal?.removeEventListener?.('abort', onAbort);
      if (signal?.aborted) throw error;
      if (attempt < retries) {
        await sleep(1500 * (attempt + 1), signal);
        continue;
      }
      const why = controller.signal.aborted ? `timed out after ${Math.round(timeoutMs / 1000)} s` : String(error?.cause?.code || error?.message || error);
      throw new PaperError('network', `Could not reach ${host} (${why}).`);
    }
    clearTimeout(timer);
    signal?.removeEventListener?.('abort', onAbort);
    lastStatus = res.status;
    if (res.ok || okStatuses.includes(res.status)) return res;
    if (RETRY_STATUS.has(res.status) && attempt < retries) {
      const ra = Number(res.headers.get('retry-after'));
      const wait = Number.isFinite(ra) && ra > 0 ? Math.min(ra * 1000, 20_000) : 2500 * (attempt + 1);
      await sleep(wait, signal);
      continue;
    }
    if (res.status === 429) throw new PaperError('rate-limited', `${host} is rate-limiting requests (429). Try again in a minute${host.includes('semanticscholar') ? ', or add a Semantic Scholar API key with paper_key_import' : ''}.`);
    throw new PaperError('http', `${host} answered ${lastStatus} for ${url.replace(/[?&](api_key|key)=[^&]+/gi, '')}.`);
  }
}

export async function getJson(url, options) {
  const res = await getUrl(url, { ...options, headers: { accept: 'application/json', ...(options?.headers || {}) } });
  try {
    return await res.json();
  } catch {
    throw new PaperError('bad-response', `Not JSON from ${new URL(url).hostname}.`);
  }
}

export async function getText(url, options) {
  const res = await getUrl(url, options);
  return { text: await res.text(), url: res.url || url, type: res.headers.get('content-type') || '' };
}

/** Download bytes with a size cap. Returns { data: Buffer, type, url }. */
export async function getBytes(url, { maxBytes = 60 * 1024 * 1024, ...options } = {}) {
  const res = await getUrl(url, options);
  const declared = Number(res.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) throw new PaperError('too-large', `The file at ${url} is larger than ${Math.round(maxBytes / 1048576)} MB.`);
  const reader = res.body?.getReader?.();
  const chunks = [];
  let size = 0;
  if (reader) {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        try {
          await reader.cancel();
        } catch {
          /* ignore */
        }
        throw new PaperError('too-large', `The file at ${url} is larger than ${Math.round(maxBytes / 1048576)} MB.`);
      }
      chunks.push(Buffer.from(value));
    }
  } else {
    chunks.push(Buffer.from(await res.arrayBuffer()));
  }
  return { data: Buffer.concat(chunks), type: res.headers.get('content-type') || '', url: res.url || url };
}

export const isPdf = (buf) => Buffer.isBuffer(buf) && buf.length > 4 && buf.subarray(0, 5).toString('latin1') === '%PDF-';
