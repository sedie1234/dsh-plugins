import { open, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { AppendError, confineLocal, errText } from './paths.js';

const MAX_ENTRIES = 2000;

/** List one directory inside a local root (links may not leave the root). */
export async function localList(root, rel) {
  const { realTarget } = await confineLocal(root, rel);
  let items;
  try {
    items = await readdir(realTarget, { withFileTypes: true });
  } catch (error) {
    if (error && error.code === 'ENOTDIR') throw new AppendError('not-directory', `${rel || root} is not a folder.`);
    throw new AppendError('local-error', errText(error));
  }
  const truncated = items.length > MAX_ENTRIES;
  const entries = await Promise.all(
    items.slice(0, MAX_ENTRIES).map(async (item) => {
      const entry = { name: item.name, type: item.isDirectory() ? 'dir' : item.isSymbolicLink() ? 'link' : item.isFile() ? 'file' : 'other', size: 0, mtime: 0 };
      try {
        const st = await stat(path.join(realTarget, item.name));
        if (entry.type === 'link') entry.target = st.isDirectory() ? 'dir' : st.isFile() ? 'file' : 'other';
        if (st.isFile()) entry.size = st.size;
        entry.mtime = Math.floor(st.mtimeMs / 1000);
      } catch {
        if (entry.type === 'link') entry.target = 'broken';
      }
      return entry;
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

/** Read up to `maxBytes` of one file inside a local root. */
export async function localReadBytes(root, rel, maxBytes) {
  const { realTarget, target } = await confineLocal(root, rel);
  let st;
  try {
    st = await stat(realTarget);
  } catch (error) {
    throw new AppendError('local-error', errText(error));
  }
  if (st.isDirectory()) throw new AppendError('is-directory', `${rel} is a folder.`);
  const want = Math.min(st.size, maxBytes);
  const buffer = Buffer.alloc(want);
  let handle;
  let done = 0;
  try {
    handle = await open(realTarget, 'r');
    while (done < want) {
      const { bytesRead } = await handle.read(buffer, done, want - done, done);
      if (!bytesRead) break;
      done += bytesRead;
    }
  } catch (error) {
    throw new AppendError('local-error', errText(error));
  } finally {
    if (handle) await handle.close().catch(() => {});
  }
  return { path: target, size: st.size, data: buffer.subarray(0, done), truncated: done < st.size };
}
