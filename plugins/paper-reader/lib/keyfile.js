import { statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { PaperError } from './ids.js';

/** Read `a.b.c`, `a.b[0]` or a JSON pointer `/a/b` from parsed JSON. */
export function pick(data, pointer) {
  const text = typeof pointer === 'string' ? pointer.trim() : '';
  if (!text) throw new PaperError('bad-request', 'field must name a path in the JSON file, such as semantic_scholar.api_key.');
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

/** Read one text field from a JSON file on this computer. The value goes to the caller only, never into messages. */
export async function readJsonField(file, field) {
  const name = typeof file === 'string' ? file.trim() : '';
  if (!name) throw new PaperError('bad-request', 'file is required.');
  const abs = path.resolve(name);
  let st;
  try {
    st = statSync(abs);
  } catch {
    throw new PaperError('not-found', `File not found: ${abs}`);
  }
  if (!st.isFile()) throw new PaperError('bad-request', `Not a file: ${abs}`);
  if (st.size > 1_000_000) throw new PaperError('bad-request', `File too large (over 1 MB): ${abs}`);
  let data;
  try {
    data = JSON.parse((await readFile(abs, 'utf8')).replace(/^\uFEFF/, ''));
  } catch (error) {
    throw new PaperError('bad-request', `Not valid JSON: ${abs} (${String(error.message).split('\n')[0]})`);
  }
  const value = pick(data, field);
  if (value === undefined || value === null || value === '') throw new PaperError('not-found', `Nothing at "${field}" in ${abs}. Fill the field and save the file, then import again.`);
  if (typeof value !== 'string') throw new PaperError('bad-request', `The value at "${field}" is not text.`);
  return { abs, value };
}
