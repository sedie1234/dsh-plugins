// Text anchoring for selections and notes. Pure functions with no imports: the Host strips the `export`
// keywords and inlines this file into the bridge script that runs inside the document frame, so the same
// code finds a quote in the DOM text and in tests.

/** Collapse every run of whitespace to one space and keep, for each kept character, its index in `text`. */
export function normalizeWithMap(text) {
  let out = '';
  const map = [];
  let space = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (/\s/.test(ch)) {
      if (!space && out.length > 0) {
        out += ' ';
        map.push(i);
      }
      space = true;
    } else {
      out += ch;
      map.push(i);
      space = false;
    }
  }
  if (out.endsWith(' ')) {
    out = out.slice(0, -1);
    map.pop();
  }
  return { text: out, map };
}

/** Length of the common suffix of two strings. */
function commonSuffix(a, b) {
  let n = 0;
  while (n < a.length && n < b.length && a[a.length - 1 - n] === b[b.length - 1 - n]) n++;
  return n;
}

/** Length of the common prefix of two strings. */
function commonPrefix(a, b) {
  let n = 0;
  while (n < a.length && n < b.length && a[n] === b[n]) n++;
  return n;
}

/** All start positions of `needle` in `hay`, at most `cap`. */
function occurrences(hay, needle, cap) {
  const out = [];
  if (!needle) return out;
  let at = hay.indexOf(needle);
  while (at !== -1 && out.length < cap) {
    out.push(at);
    at = hay.indexOf(needle, at + 1);
  }
  return out;
}

/** Score one candidate: surrounding text that matches the saved context wins; nearness to the old offset breaks ties. */
function scoreAt(hay, start, end, sel) {
  const before = hay.slice(Math.max(0, start - 64), start);
  const after = hay.slice(end, end + 64);
  let score = 0;
  if (sel.prefix) score += commonSuffix(before, sel.prefix) * 2;
  if (sel.suffix) score += commonPrefix(after, sel.suffix) * 2;
  if (typeof sel.start === 'number' && sel.start >= 0) score -= Math.min(40, Math.abs(start - sel.start) / 200);
  return score;
}

/**
 * Find a saved selection in `text`.
 * @param {string} text - the text to search (an element's or the document's text content).
 * @param {{ quote: string, prefix?: string, suffix?: string, start?: number }} sel - the saved selection.
 * @returns {{ start: number, end: number, exact: boolean } | null} offsets in `text`, or null when the quote is gone.
 */
export function findQuote(text, sel) {
  const quote = sel && typeof sel.quote === 'string' ? sel.quote : '';
  if (!text || !quote) return null;
  let best = null;
  for (const at of occurrences(text, quote, 500)) {
    const score = scoreAt(text, at, at + quote.length, sel);
    if (!best || score > best.score) best = { start: at, end: at + quote.length, exact: true, score };
  }
  if (best) return { start: best.start, end: best.end, exact: true };
  // Whitespace may differ (re-wrapped lines, collapsed spaces): search the normalized forms and map back.
  const norm = normalizeWithMap(text);
  const q = normalizeWithMap(quote).text;
  if (!q) return null;
  for (const at of occurrences(norm.text, q, 500)) {
    const start = norm.map[at];
    const end = norm.map[at + q.length - 1] + 1;
    const score = scoreAt(text, start, end, sel);
    if (!best || score > best.score) best = { start, end, exact: false, score };
  }
  return best ? { start: best.start, end: best.end, exact: false } : null;
}

/** The saved context around a selection: up to `n` characters before and after. */
export function contextAround(text, start, end, n) {
  const size = typeof n === 'number' ? n : 40;
  return { prefix: text.slice(Math.max(0, start - size), start), suffix: text.slice(end, end + size) };
}

/** Shorten text for chips and prompts. */
export function clip(text, max) {
  const s = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
  return s.length > max ? s.slice(0, Math.max(0, max - 1)) + '…' : s;
}
