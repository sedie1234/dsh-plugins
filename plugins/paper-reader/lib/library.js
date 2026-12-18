import { execFile } from 'node:child_process';
import { existsSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { copyFile, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PaperError, SLUG_RE } from './ids.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const EXTRACTOR = path.join(HERE, 'pdf_extract.py');
export const LIBRARY_DIR = 'papers';

/** The papers folder of a workspace: <workspace>/papers. */
export const libraryRoot = (workspace) => path.join(workspace, LIBRARY_DIR);

/** Folder of one paper, refusing anything that is not a plain slug. */
export function paperDir(workspace, slug) {
  const s = String(slug || '').trim();
  if (!SLUG_RE.test(s) || s.includes('..')) throw new PaperError('bad-request', `Not a paper id: ${slug}. Use an id from paper_list.`);
  return path.join(libraryRoot(workspace), s);
}

/** A free folder name: slug, slug-2, slug-3 … unless the same paper (same id) is already there. */
export async function claimSlug(workspace, slug, sameAs) {
  for (let i = 1; i < 100; i++) {
    const cand = i === 1 ? slug : `${slug}-${i}`;
    const dir = path.join(libraryRoot(workspace), cand);
    if (!existsSync(dir)) return cand;
    const meta = await readMeta(workspace, cand).catch(() => null);
    if (meta && sameAs && sameAs(meta)) return cand;
  }
  throw new PaperError('internal', 'Too many papers with the same name.');
}

export async function writeAtomic(file, data) {
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tmp, data);
  await rename(tmp, file);
}

export async function readMeta(workspace, slug) {
  return JSON.parse(await readFile(path.join(paperDir(workspace, slug), 'meta.json'), 'utf8'));
}

export async function writeMeta(workspace, slug, meta) {
  await writeAtomic(path.join(paperDir(workspace, slug), 'meta.json'), `${JSON.stringify(meta, null, 2)}\n`);
}

/** Every paper folder with a meta.json, newest first. */
export async function listPapers(workspace) {
  const root = libraryRoot(workspace);
  if (!existsSync(root)) return [];
  const out = [];
  for (const name of readdirSync(root)) {
    if (!SLUG_RE.test(name)) continue;
    try {
      const meta = await readMeta(workspace, name);
      const dir = path.join(root, name);
      out.push({
        slug: name,
        meta,
        hasPdf: existsSync(path.join(dir, 'paper.pdf')),
        hasText: existsSync(path.join(dir, 'paper.md')),
        hasSummary: existsSync(path.join(dir, 'summary.md')),
        hasRelated: existsSync(path.join(dir, 'related.json')),
        figures: existsSync(path.join(dir, 'figures')) ? readdirSync(path.join(dir, 'figures')).filter((f) => /\.(png|jpe?g|gif|svg|webp)$/i.test(f)).length : 0,
        fetchedAt: meta.fetchedAt || '',
      });
    } catch {
      /* not a paper folder */
    }
  }
  return out.sort((a, b) => String(b.fetchedAt).localeCompare(String(a.fetchedAt)));
}

/**
 * Resolve a local PDF the user named: absolute, relative to the workspace, or ~/…; must exist, be a
 * regular file under 200 MB and start with %PDF-. Any folder on this computer is allowed (the user
 * asked for it by path); symlinks are resolved so the reported path is the real one.
 */
export function resolveLocalPdf(input, workspace) {
  let p = String(input || '').trim().replace(/^"|"$/g, '');
  if (!p) throw new PaperError('bad-request', 'path is empty.');
  if (p.startsWith('~')) p = path.join(os.homedir(), p.slice(1));
  const abs = path.isAbsolute(p) ? p : path.resolve(workspace, p);
  let real;
  try {
    real = realpathSync(abs);
  } catch {
    throw new PaperError('not-found', `File not found: ${abs}`);
  }
  const st = statSync(real);
  if (!st.isFile()) throw new PaperError('bad-request', `Not a file: ${real}`);
  if (st.size > 200 * 1024 * 1024) throw new PaperError('too-large', `The file is larger than 200 MB: ${real}`);
  if (!/\.pdf$/i.test(real)) throw new PaperError('bad-request', `Only PDF files can be read as papers: ${real}`);
  return real;
}

/** Python with pypdf: the DSH bundled runtime first, then python on PATH. */
let pythonCache;
export function findPython() {
  if (pythonCache !== undefined) return pythonCache;
  const home = process.env.DSH_HOME || path.join(os.homedir(), '.dsh');
  const cands = [];
  if (process.env.PAPER_READER_PYTHON) cands.push(process.env.PAPER_READER_PYTHON);
  const runtimes = path.join(home, 'dsh-runtimes');
  if (existsSync(runtimes)) {
    for (const r of readdirSync(runtimes)) {
      const base = path.join(runtimes, r, 'dependencies', 'python');
      cands.push(path.join(base, 'python.exe'), path.join(base, 'bin', 'python3'), path.join(base, 'bin', 'python'));
    }
  }
  pythonCache = cands.find((c) => existsSync(c)) || (process.platform === 'win32' ? 'python' : 'python3');
  return pythonCache;
}

/** Run the PDF extractor; returns { pages, images, info } read back from pages.json. */
export function extractPdf(pdfFile, outDir, { images = true, signal, timeoutMs = 180_000 } = {}) {
  const py = findPython();
  const args = [EXTRACTOR, pdfFile, outDir, ...(images ? ['--images'] : [])];
  return new Promise((resolve, reject) => {
    execFile(py, args, { timeout: timeoutMs, maxBuffer: 4 * 1024 * 1024, windowsHide: true, signal, env: { ...process.env, PYTHONIOENCODING: 'utf-8' } }, async (error, stdout, stderr) => {
      let summary = null;
      try {
        summary = JSON.parse(String(stdout).trim().split('\n').pop());
      } catch {
        /* no JSON */
      }
      if (summary && summary.error) return reject(new PaperError('extract', `PDF text extraction failed: ${summary.error}`));
      if (error) {
        const why = error.code === 'ENOENT' ? `Python was not found (${py}). Install Python 3 with pypdf, or set PAPER_READER_PYTHON.` : String(stderr || error.message).split('\n').slice(-3).join(' ');
        return reject(new PaperError('extract', `PDF text extraction failed: ${why}`));
      }
      try {
        resolve(JSON.parse(await readFile(path.join(outDir, 'pages.json'), 'utf8')));
      } catch (e) {
        reject(new PaperError('extract', `PDF text extraction produced no output: ${e.message}`));
      }
    });
  });
}

export async function copyInto(src, dest) {
  await mkdir(path.dirname(dest), { recursive: true });
  await copyFile(src, dest);
}
