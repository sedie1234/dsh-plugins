// The Host core of the Document tab: which files may be opened, how a document is rendered for the frame,
// how the agent's patches apply to the source file, and the per-session state (open file, notes, selection).
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { readFile, realpath, rename, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { attrOf, decodeEntities, elementAtOffset, htmlOutline, htmlToText, lineIndex, parseHtml, querySelectorAll, renderHtml } from './html.js';
import { clip, findQuote } from './anchor.js';

const require = createRequire(import.meta.url);
const markdownIt = require('../vendor/markdown-it/markdown-it.min.cjs');

export const MAX_BYTES = 4 * 1024 * 1024;
export const DOC_EXT = /\.(html?|md|markdown)$/i;

export class DocError extends Error {
  constructor(message, code = 'doc') {
    super(message);
    this.code = code;
  }
}

export const kindOf = (file) => (/\.(md|markdown)$/i.test(file) ? 'markdown' : 'html');
export const revisionOf = (text) => createHash('sha1').update(text).digest('hex').slice(0, 12);

// ------------------------------------------------------------------ paths

/** True when `child` is `root` or inside it (both absolute, already resolved). */
export function isInside(root, child) {
  const rel = path.relative(root, child);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

/**
 * Resolve a document path given by the user, the agent or the tab.
 * Relative paths resolve against the workspace root; absolute paths are accepted as they are (the user may
 * open documents from appended folders). The result must be an existing .html/.htm/.md file.
 */
export async function resolveDocPath(workspaceRoot, input) {
  const raw = String(input || '').trim().replace(/^["']|["']$/g, '');
  if (!raw) throw new DocError('A document path is required.', 'bad-request');
  if (raw.includes('\0')) throw new DocError('Invalid path.', 'bad-request');
  const abs = path.isAbsolute(raw) || /^[A-Za-z]:[\\/]/.test(raw) ? path.resolve(raw) : path.resolve(workspaceRoot || process.cwd(), raw);
  if (!DOC_EXT.test(abs)) throw new DocError('Only .html, .htm, .md and .markdown files open in the Document tab.', 'bad-request');
  let real;
  try {
    real = await realpath(abs);
  } catch {
    throw new DocError(`File not found: ${raw}`, 'not-found');
  }
  const info = await stat(real);
  if (!info.isFile()) throw new DocError(`Not a file: ${raw}`, 'not-found');
  if (info.size > MAX_BYTES) throw new DocError(`The file is larger than ${MAX_BYTES / 1024 / 1024} MB.`, 'too-large');
  return real;
}

/**
 * Resolve an asset the document refers to (image, stylesheet, font) inside the document's folder tree.
 * Returns the real path, or null when it leaves that folder or does not exist.
 */
export async function resolveAsset(docFile, rel) {
  const base = path.dirname(docFile);
  let decoded;
  try {
    decoded = decodeURIComponent(String(rel || '').split(/[?#]/)[0]);
  } catch {
    return null;
  }
  if (!decoded || decoded.includes('\0')) return null;
  const target = path.resolve(base, decoded.replace(/^\/+/, ''));
  if (!isInside(base, target)) return null;
  let real;
  try {
    real = await realpath(target);
    const realBase = await realpath(base);
    if (!isInside(realBase, real)) return null;
    const info = await stat(real);
    if (!info.isFile()) return null;
  } catch {
    return null;
  }
  return real;
}

// ------------------------------------------------------------------ reading and rendering

export async function readDoc(file) {
  const buf = await readFile(file);
  if (buf.length > MAX_BYTES) throw new DocError('The file is too large.', 'too-large');
  let text = buf.toString('utf8');
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  return { text, revision: revisionOf(text) };
}

/** Atomic write that keeps the original line endings and encoding (UTF-8). */
export async function writeDoc(file, text) {
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tmp, text, 'utf8');
  await rename(tmp, file);
  return revisionOf(text);
}

const md = markdownIt({ html: true, linkify: true, typographer: false });
// Tag every block with the 1-based source line it came from, so selections map back to Markdown lines.
for (const rule of ['paragraph_open', 'heading_open', 'blockquote_open', 'bullet_list_open', 'ordered_list_open', 'list_item_open', 'table_open', 'tr_open', 'th_open', 'td_open', 'hr', 'code_block', 'fence', 'html_block']) {
  const original = md.renderer.rules[rule];
  md.renderer.rules[rule] = (tokens, idx, options, env, self) => {
    const token = tokens[idx];
    if (token.map && token.nesting !== -1) token.attrSet('data-dsh-line', String(token.map[0] + 1));
    if (rule === 'html_block') return (original || ((t, i) => t[i].content))(tokens, idx, options, env, self);
    return original ? original(tokens, idx, options, env, self) : self.renderToken(tokens, idx, options);
  };
}

/** Markdown source to an HTML body, raw HTML in it sanitized like an HTML document. */
export function renderMarkdown(src) {
  return md.render(src);
}

const DOC_CSS = `
:root{color-scheme:light}
html{-webkit-text-size-adjust:100%}
body.dsh-md{margin:0 auto;max-width:860px;padding:24px 28px 64px;font:15px/1.65 -apple-system,BlinkMacSystemFont,"Segoe UI","Malgun Gothic",sans-serif;color:#1f2328;background:#fff;word-wrap:break-word}
.dsh-md h1,.dsh-md h2{border-bottom:1px solid #d1d9e0;padding-bottom:.3em}
.dsh-md h1,.dsh-md h2,.dsh-md h3,.dsh-md h4{margin:1.4em 0 .6em;line-height:1.25}
.dsh-md code{background:#f0f2f4;padding:.15em .35em;border-radius:4px;font:.88em/1.4 ui-monospace,Consolas,monospace}
.dsh-md pre{background:#f6f8fa;padding:12px 14px;border-radius:6px;overflow:auto}
.dsh-md pre code{background:none;padding:0}
.dsh-md table{border-collapse:collapse;margin:1em 0}
.dsh-md th,.dsh-md td{border:1px solid #d1d9e0;padding:6px 12px}
.dsh-md blockquote{margin:1em 0;padding:0 1em;color:#59636e;border-left:4px solid #d1d9e0}
.dsh-md img{max-width:100%}
`;

/**
 * The document as the frame shows it: a complete HTML page, sanitized, with source markers and the bridge.
 * `base` is the URL of the asset route for this document, so relative links load from its folder.
 */
export function renderForFrame({ kind, text, bridge, base }) {
  const baseTag = base ? `<base href="${base.replace(/"/g, '&quot;')}">` : '';
  if (kind === 'markdown') {
    const body = renderHtml(renderMarkdown(text), { offsets: false, keepLines: true });
    return `<!doctype html><html><head><meta charset="utf-8">${baseTag}<style>${DOC_CSS}</style></head><body class="dsh-md">${body}${bridge}</body></html>`;
  }
  let out = renderHtml(text, { offsets: true, inject: bridge });
  if (baseTag) {
    const head = out.search(/<head\b[^>]*>/i);
    if (head !== -1) {
      const close = out.indexOf('>', head) + 1;
      out = out.slice(0, close) + baseTag + out.slice(close);
    } else {
      out = baseTag + out;
    }
  }
  if (!/<meta[^>]+charset/i.test(out)) out = '<meta charset="utf-8">' + out;
  return out;
}

// ------------------------------------------------------------------ text views for the agent

export function docText(kind, text) {
  return kind === 'markdown' ? text : htmlToText(text);
}

/** The text a reader sees (Markdown rendered, markup removed), for matching selections against the document. */
export function plainText(kind, text) {
  return htmlToText(kind === 'markdown' ? renderMarkdown(text) : text);
}

export function outlineOf(kind, text) {
  if (kind === 'html') return htmlOutline(text);
  const out = [];
  text.split(/\r?\n/).forEach((line, i) => {
    const m = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
    if (m) out.push({ level: m[1].length, text: m[2], line: i + 1 });
  });
  return out;
}

// ------------------------------------------------------------------ patches

/** Lines of `text` [from, to] (1-based, inclusive) with their offsets. */
function lineRange(text, from, to) {
  const starts = [0];
  for (let i = 0; i < text.length; i++) if (text[i] === '\n') starts.push(i + 1);
  const count = starts.length;
  if (from < 1 || to < from || from > count) throw new DocError(`Line range ${from}-${to} is outside the file (1-${count}).`, 'bad-request');
  const end = to >= count ? text.length : starts[to] - 1;
  return { start: starts[from - 1], end };
}

function findOnce(text, needle, occurrence, what) {
  if (!needle) throw new DocError(`${what} is empty.`, 'bad-request');
  const hits = [];
  let at = text.indexOf(needle);
  while (at !== -1 && hits.length < 1000) {
    hits.push(at);
    at = text.indexOf(needle, at + 1);
  }
  if (hits.length === 0) throw new DocError(`${what} was not found in the file. Read the document again with doc_get and copy the text exactly.`, 'not-found');
  if (occurrence) {
    if (occurrence > hits.length) throw new DocError(`${what} occurs ${hits.length} time(s); occurrence ${occurrence} does not exist.`, 'not-found');
    return hits[occurrence - 1];
  }
  if (hits.length > 1) throw new DocError(`${what} occurs ${hits.length} times. Give more surrounding text, or "occurrence" (1-based).`, 'ambiguous');
  return hits[0];
}

/** Locate the element an edit targets in an HTML source. */
function targetElement(text, edit) {
  const doc = parseHtml(text);
  if (Number.isInteger(edit.offset)) {
    const el = elementAtOffset(doc, edit.offset);
    if (!el) throw new DocError(`No element starts at source offset ${edit.offset}.`, 'not-found');
    return el;
  }
  if (typeof edit.selector === 'string' && edit.selector.trim()) {
    const found = querySelectorAll(doc, edit.selector);
    if (found.length === 0) throw new DocError(`No element matches "${edit.selector}".`, 'not-found');
    const k = edit.occurrence ? edit.occurrence - 1 : 0;
    if (!edit.occurrence && found.length > 1) throw new DocError(`"${edit.selector}" matches ${found.length} elements. Make it specific, or give "occurrence".`, 'ambiguous');
    if (!found[k]) throw new DocError(`"${edit.selector}" has no match number ${edit.occurrence}.`, 'not-found');
    return found[k];
  }
  throw new DocError('An element edit needs "selector" or "offset".', 'bad-request');
}

/**
 * Apply one edit to a source text. Edit kinds:
 * - { find, replace, occurrence? }                        exact text replacement (HTML and Markdown)
 * - { lines: [from, to], replace }                        replace whole source lines
 * - { selector | offset, inner_html | outer_html, occurrence? }   HTML only: replace an element's content or the element
 * - { selector | offset, insert: 'before'|'after'|'prepend'|'append', html }   HTML only: insert next to or inside an element
 * - { selector | offset, remove: true }                    HTML only: delete the element
 * Returns { text, range: [start, end] } with the changed range in the new text.
 */
export function applyEdit(kind, text, edit) {
  if (!edit || typeof edit !== 'object') throw new DocError('Each edit must be an object.', 'bad-request');
  const splice = (start, end, value) => ({ text: text.slice(0, start) + value + text.slice(end), range: [start, start + value.length] });
  if (typeof edit.find === 'string') {
    if (typeof edit.replace !== 'string') throw new DocError('"replace" is required with "find".', 'bad-request');
    const at = findOnce(text, edit.find, edit.occurrence, '"find"');
    return splice(at, at + edit.find.length, edit.replace);
  }
  if (Array.isArray(edit.lines)) {
    if (typeof edit.replace !== 'string') throw new DocError('"replace" is required with "lines".', 'bad-request');
    const [from, to] = edit.lines.map(Number);
    const r = lineRange(text, from, Number.isInteger(to) ? to : from);
    return splice(r.start, r.end, edit.replace);
  }
  if (kind !== 'html') throw new DocError('Markdown documents are edited with "find"/"replace" or "lines"/"replace".', 'bad-request');
  const el = targetElement(text, edit);
  if (typeof edit.inner_html === 'string') {
    if (el.contentStart === el.end && el.openEnd === el.end) throw new DocError(`<${el.tag}> has no content to replace.`, 'bad-request');
    return splice(el.contentStart, el.contentEnd, edit.inner_html);
  }
  if (typeof edit.outer_html === 'string') return splice(el.start, el.end, edit.outer_html);
  if (edit.remove === true) return splice(el.start, el.end, '');
  if (typeof edit.insert === 'string' && typeof edit.html === 'string') {
    const at = { before: el.start, after: el.end, prepend: el.contentStart, append: el.contentEnd }[edit.insert];
    if (at === undefined) throw new DocError('"insert" must be before, after, prepend or append.', 'bad-request');
    return splice(at, at, edit.html);
  }
  throw new DocError('Unknown edit. Use find/replace, lines/replace, or selector with inner_html, outer_html, insert/html or remove.', 'bad-request');
}

/** Apply edits in order; each sees the result of the previous one. */
export function applyEdits(kind, text, edits) {
  if (!Array.isArray(edits) || edits.length === 0) throw new DocError('"edits" must be a non-empty list.', 'bad-request');
  if (edits.length > 50) throw new DocError('At most 50 edits per call.', 'bad-request');
  let out = text;
  const ranges = [];
  edits.forEach((edit, i) => {
    try {
      const r = applyEdit(kind, out, edit);
      out = r.text;
      ranges.push(r.range);
    } catch (error) {
      throw new DocError(`Edit ${i + 1}: ${error.message}`, error.code || 'bad-request');
    }
  });
  return { text: out, ranges };
}

/** Quote of the last changed range, to highlight it in the frame after reload. */
export function changedQuote(kind, text, range) {
  if (!range) return '';
  const raw = text.slice(range[0], range[1]);
  const visible = kind === 'html' ? htmlToText(raw) : raw.replace(/[#>*_`\-|]/g, ' ');
  return clip(visible, 160);
}

// ------------------------------------------------------------------ selections from the frame

/**
 * Describe a selection the frame reported, with source locations, for panel context and the tools.
 * sel: { kind: 'text'|'element'|'area', quote?, prefix?, suffix?, path?, offset?, line?, tag?, id?, classes?,
 *        text?, outer?, rect?, elements?: [{ path, offset, line, tag, text }] }
 */
export function describeSelection(doc, sel) {
  const lines = [];
  const lineAt = doc.kind === 'html' ? lineIndex(doc.text) : null;
  const src = (s) => {
    if (doc.kind === 'html' && Number.isInteger(s.offset)) return `source line ${lineAt(s.offset)} (element offset ${s.offset})`;
    if (Number.isInteger(s.line)) return `source line ${s.line}`;
    return '';
  };
  const out = { type: 'doc_selection', file: doc.file, kind: doc.kind, revision: doc.revision, selection: sel.kind };
  if (sel.kind === 'text') {
    out.quote = clip(sel.quote, 4000);
    out.context = { before: clip(sel.prefix, 120), after: clip(sel.suffix, 120) };
    if (sel.path) out.element = sel.path;
    const where = src(sel);
    if (where) out.where = where;
    const hit = findQuote(plainText(doc.kind, doc.text), sel);
    out.found_in_source = !!hit;
  } else if (sel.kind === 'element') {
    out.element = { selector: sel.path, tag: sel.tag, id: sel.id || undefined, classes: sel.classes || undefined, text: clip(sel.text, 600), outer_html: clip(sel.outer, 2000) };
    const where = src(sel);
    if (where) out.where = where;
  } else if (sel.kind === 'area') {
    out.area = sel.rect;
    out.elements = (sel.elements || []).slice(0, 30).map((e) => ({ selector: e.path, tag: e.tag, text: clip(e.text, 160), where: src(e) || undefined }));
  }
  lines.push(JSON.stringify(out, null, 1));
  return lines.join('\n');
}

/** Short chip label for a selection (shown above the composer). */
export function chipFor(sel) {
  if (sel.kind === 'text') return '"' + clip(sel.quote, 28) + '"';
  if (sel.kind === 'element') return `<${sel.tag}> ${clip(sel.text, 24)}`.trim();
  return 'Selected area';
}

export { attrOf, decodeEntities };
