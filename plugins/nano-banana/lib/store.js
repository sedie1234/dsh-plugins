import { randomBytes } from 'node:crypto';
import { statSync } from 'node:fs';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { DEFAULT_MODEL, NanoBananaError, cleanModel } from './gemini.js';

/** Credential-store record that holds the API key. */
export const KEY_RECORD = 'nano-banana/api-key';
const IMPORT_MAX_BYTES = 1_000_000;

async function writeAtomic(file, text, mode) {
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
  await writeFile(tmp, text, mode ? { mode } : undefined);
  await rename(tmp, file);
}

/**
 * The API key: the DSH credential store when available, otherwise a private file (mode 0600).
 * Nothing here returns the key except `get`, which only the request code calls.
 */
export function createKeyStore({ credentials, file }) {
  const service = typeof credentials === 'function' ? credentials : () => credentials;
  const readFallback = async () => {
    try {
      const data = JSON.parse(await readFile(file, 'utf8'));
      return typeof data.apiKey === 'string' && data.apiKey ? data.apiKey : undefined;
    } catch {
      return undefined;
    }
  };
  const clearFallback = () => writeAtomic(file, JSON.stringify({ version: 1 }), 0o600);
  return {
    backend: () => (service() ? 'credentials' : 'file'),
    async get() {
      const c = service();
      if (c) {
        const record = await c.readRecord(KEY_RECORD);
        if (record && record.kind === 'api-key' && typeof record.key === 'string' && record.key) return record.key;
        const fallback = await readFallback();
        if (fallback) {
          // A key saved while the credential store was unavailable moves into it on first use.
          await c.modifyRecord(KEY_RECORD, async () => ({ kind: 'api-key', key: fallback }));
          await clearFallback();
        }
        return fallback;
      }
      return readFallback();
    },
    async has() {
      return !!(await this.get());
    },
    async set(value) {
      const key = typeof value === 'string' ? value.trim() : '';
      if (!key) throw new NanoBananaError('bad-request', 'The API key is empty.');
      if (/\s/.test(key) || key.length > 200) throw new NanoBananaError('bad-request', 'The API key must be a single word without spaces.');
      const c = service();
      if (c) {
        await c.modifyRecord(KEY_RECORD, async () => ({ kind: 'api-key', key }));
        return;
      }
      await writeAtomic(file, JSON.stringify({ version: 1, apiKey: key }), 0o600);
    },
    async remove() {
      const c = service();
      if (c) await c.deleteRecord(KEY_RECORD);
      await clearFallback();
    },
  };
}

/** Non-secret settings (default model, default size), one JSON file. */
export function createSettingsStore({ file }) {
  const defaults = () => ({ version: 1, defaultModel: DEFAULT_MODEL, defaultSize: '', knownModels: [] });
  return {
    async get() {
      try {
        const data = JSON.parse(await readFile(file, 'utf8'));
        return { ...defaults(), ...data };
      } catch {
        return defaults();
      }
    },
    async update(patch) {
      const cur = await this.get();
      const next = { ...cur };
      if (patch.defaultModel !== undefined) next.defaultModel = cleanModel(patch.defaultModel);
      if (patch.defaultSize !== undefined) next.defaultSize = ['', '1K', '2K', '4K', '8K'].includes(patch.defaultSize) ? patch.defaultSize : cur.defaultSize;
      if (Array.isArray(patch.knownModels)) next.knownModels = patch.knownModels.slice(0, 100);
      await writeAtomic(file, JSON.stringify(next, null, 2));
      return next;
    },
  };
}

/** Read `a.b.c`, `a.b[0]` or a JSON pointer `/a/b` from parsed JSON. */
export function pick(data, pointer) {
  const text = typeof pointer === 'string' ? pointer.trim() : '';
  if (!text) throw new NanoBananaError('bad-request', 'field must name a path in the JSON file, such as google.api_key.');
  const parts = text.startsWith('/')
    ? text.slice(1).split('/').map((s) => s.replace(/~1/g, '/').replace(/~0/g, '~'))
    : text.replace(/\[(\d+)\]/g, '.$1').split('.').filter(Boolean);
  let cur = data;
  for (const part of parts) {
    if (cur === null || typeof cur !== 'object' || !Object.prototype.hasOwnProperty.call(cur, part)) return undefined;
    cur = cur[part];
  }
  return cur;
}

/** Read one text field from a JSON file on this computer. The value is returned to the caller, never displayed. */
export async function readJsonField(file, field) {
  const name = typeof file === 'string' ? file.trim() : '';
  if (!name) throw new NanoBananaError('bad-request', 'file is required.');
  const abs = path.resolve(name);
  let st;
  try {
    st = statSync(abs);
  } catch {
    throw new NanoBananaError('not-found', `File not found: ${abs}`);
  }
  if (!st.isFile()) throw new NanoBananaError('bad-request', `Not a file: ${abs}`);
  if (st.size > IMPORT_MAX_BYTES) throw new NanoBananaError('bad-request', `File too large (over 1 MB): ${abs}`);
  let data;
  try {
    data = JSON.parse((await readFile(abs, 'utf8')).replace(/^\uFEFF/, ''));
  } catch (error) {
    throw new NanoBananaError('bad-request', `Not valid JSON: ${abs} (${String(error.message).split('\n')[0]})`);
  }
  const value = pick(data, field);
  if (value === undefined || value === null || value === '') throw new NanoBananaError('not-found', `Nothing at "${field}" in ${abs}. Fill the field and save the file, then import again.`);
  if (typeof value !== 'string') throw new NanoBananaError('bad-request', `The value at "${field}" is not text.`);
  return { abs, value };
}
