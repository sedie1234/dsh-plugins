// A small HTML reader that keeps source offsets, so the Host can map what the user selected in the rendered
// document back to the source file, and can patch one element without touching the rest of the file.
// It follows the HTML parsing rules authored documents rely on (void and raw-text elements, optional end tags
// of p/li/dt/dd/tr/td/th/option, stray end tags), not every recovery rule of a browser.

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'keygen', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
const RAW = new Set(['script', 'style', 'textarea', 'title', 'xmp', 'noembed', 'noframes', 'noscript', 'iframe', 'plaintext']);
const CLOSES_P = new Set(['address', 'article', 'aside', 'blockquote', 'details', 'div', 'dl', 'fieldset', 'figcaption', 'figure', 'footer', 'form', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hgroup', 'hr', 'main', 'menu', 'nav', 'ol', 'p', 'pre', 'section', 'table', 'ul']);
/** Opening `key` closes an open element listed in the value, up to (not past) the boundary elements. */
const IMPLIED = {
  li: { close: ['li'], stop: ['ul', 'ol', 'menu'] },
  dt: { close: ['dt', 'dd'], stop: ['dl'] },
  dd: { close: ['dt', 'dd'], stop: ['dl'] },
  tr: { close: ['tr', 'td', 'th'], stop: ['table', 'thead', 'tbody', 'tfoot'] },
  td: { close: ['td', 'th'], stop: ['tr', 'table'] },
  th: { close: ['td', 'th'], stop: ['tr', 'table'] },
  thead: { close: ['thead', 'tbody', 'tfoot', 'tr', 'td', 'th'], stop: ['table'] },
  tbody: { close: ['thead', 'tbody', 'tfoot', 'tr', 'td', 'th'], stop: ['table'] },
  tfoot: { close: ['thead', 'tbody', 'tfoot', 'tr', 'td', 'th'], stop: ['table'] },
  option: { close: ['option'], stop: ['select', 'datalist', 'optgroup'] },
  optgroup: { close: ['option', 'optgroup'], stop: ['select'] },
};
/** Elements of the document head that get no source-offset marker. */
const HEADISH = new Set(['html', 'head', 'meta', 'link', 'title', 'style', 'script', 'base', 'noscript']);
const URL_ATTRS = new Set(['href', 'src', 'action', 'formaction', 'xlink:href', 'poster', 'data', 'background', 'cite', 'longdesc', 'srcset']);
const REMOVE = new Set(['script', 'base', 'iframe', 'frame', 'frameset', 'object', 'embed', 'applet', 'portal']);

const ATTR_RE = /([^\s"'>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

/** Index of the `>` that ends a start tag beginning at `from` (after the tag name), honouring quotes. */
function tagEnd(src, from) {
  let quote = '';
  for (let i = from; i < src.length; i++) {
    const ch = src[i];
    if (quote) {
      if (ch === quote) quote = '';
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '>') {
      return i;
    }
  }
  return -1;
}

/** Parse the attribute text of a start tag. Offsets are absolute in the source. */
function parseAttrs(src, from, to) {
  const body = src.slice(from, to);
  const attrs = [];
  ATTR_RE.lastIndex = 0;
  let m;
  while ((m = ATTR_RE.exec(body))) {
    if (m[0] === '/') continue;
    const name = m[1].toLowerCase();
    const value = m[2] !== undefined ? m[2] : m[3] !== undefined ? m[3] : m[4] !== undefined ? m[4] : '';
    attrs.push({ name, value: decodeEntities(value), raw: m[0], start: from + m.index, end: from + m.index + m[0].length });
  }
  return attrs;
}

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' };
export function decodeEntities(text) {
  return String(text).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code) => {
    if (code[0] === '#') {
      const n = code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : whole;
    }
    const v = NAMED[code.toLowerCase()];
    return v === undefined ? whole : v;
  });
}

/**
 * Read an HTML source into elements with offsets.
 * Each element: { tag, start, openEnd, contentStart, contentEnd, end, attrs, parent, children, selfClosing }.
 * `start` is the index of `<`; `openEnd` is just after the start tag's `>`; `end` is just after the end tag
 * (or where the element was implicitly closed).
 */
export function parseHtml(src) {
  const root = { tag: '#root', start: 0, openEnd: 0, contentStart: 0, contentEnd: src.length, end: src.length, attrs: [], parent: null, children: [] };
  const elements = [];
  const stack = [root];
  const top = () => stack[stack.length - 1];
  const close = (el, at, endAt) => {
    el.contentEnd = at;
    el.end = endAt;
  };
  const closeTo = (index, at) => {
    while (stack.length - 1 > index) close(stack.pop(), at, at);
  };
  let i = 0;
  while (i < src.length) {
    const lt = src.indexOf('<', i);
    if (lt === -1) break;
    const next = src[lt + 1];
    if (src.startsWith('<!--', lt)) {
      const endC = src.indexOf('-->', lt + 4);
      i = endC === -1 ? src.length : endC + 3;
      continue;
    }
    if (next === '!' || next === '?') {
      const gt = src.indexOf('>', lt + 2);
      i = gt === -1 ? src.length : gt + 1;
      continue;
    }
    if (next === '/') {
      const m = /^<\/([a-zA-Z][a-zA-Z0-9:-]*)\s*[^>]*>/.exec(src.slice(lt, lt + 300));
      if (!m) {
        i = lt + 2;
        continue;
      }
      const tag = m[1].toLowerCase();
      const endAt = lt + m[0].length;
      for (let k = stack.length - 1; k > 0; k--) {
        if (stack[k].tag === tag) {
          closeTo(k, lt);
          close(stack.pop(), lt, endAt);
          break;
        }
      }
      i = endAt;
      continue;
    }
    if (!/[a-zA-Z]/.test(next || '')) {
      i = lt + 1;
      continue;
    }
    const nameMatch = /^[a-zA-Z][a-zA-Z0-9:-]*/.exec(src.slice(lt + 1, lt + 80));
    const tag = nameMatch[0].toLowerCase();
    const gt = tagEnd(src, lt + 1 + nameMatch[0].length);
    if (gt === -1) break;
    // Implied end tags.
    if (CLOSES_P.has(tag) && top().tag === 'p') close(stack.pop(), lt, lt);
    const rule = IMPLIED[tag];
    if (rule) {
      for (let k = stack.length - 1; k > 0; k--) {
        const t = stack[k].tag;
        if (rule.stop.includes(t)) break;
        if (rule.close.includes(t)) {
          closeTo(k - 1, lt);
          break;
        }
      }
    }
    const selfClosing = src[gt - 1] === '/';
    const el = {
      tag,
      start: lt,
      openEnd: gt + 1,
      contentStart: gt + 1,
      contentEnd: gt + 1,
      end: gt + 1,
      attrs: parseAttrs(src, lt + 1 + nameMatch[0].length, selfClosing ? gt - 1 : gt),
      parent: top(),
      children: [],
      selfClosing,
    };
    top().children.push(el);
    elements.push(el);
    i = gt + 1;
    if (VOID.has(tag) || (selfClosing && !RAW.has(tag))) continue;
    if (RAW.has(tag)) {
      const closeRe = new RegExp('</' + tag + '\\s*>', 'i');
      const rest = src.slice(i);
      const cm = closeRe.exec(rest);
      if (cm) {
        el.contentEnd = i + cm.index;
        el.end = i + cm.index + cm[0].length;
        i = el.end;
      } else {
        el.contentEnd = el.end = src.length;
        i = src.length;
      }
      continue;
    }
    stack.push(el);
  }
  closeTo(0, src.length);
  return { root, elements };
}

export const attrOf = (el, name) => {
  const a = el.attrs.find((x) => x.name === name);
  return a ? a.value : undefined;
};

/** Element whose start tag begins at `offset`, or undefined. */
export function elementAtOffset(doc, offset) {
  return doc.elements.find((el) => el.start === offset);
}

// ------------------------------------------------------------------ selectors
// Supported: tag, *, #id, .class, [attr], [attr="v"], :nth-of-type(n), :nth-child(n), and the descendant
// and child (>) combinators. That covers the CSS paths the bridge reports and simple hand-written selectors.

function parseCompound(text) {
  const out = { tag: '', id: '', classes: [], attrs: [], nthType: 0, nthChild: 0 };
  let rest = text;
  const tagM = /^(\*|[a-zA-Z][a-zA-Z0-9-]*)/.exec(rest);
  if (tagM) {
    out.tag = tagM[1] === '*' ? '' : tagM[1].toLowerCase();
    rest = rest.slice(tagM[0].length);
  }
  while (rest) {
    let m;
    if ((m = /^#([\w-]+)/.exec(rest))) out.id = m[1];
    else if ((m = /^\.([\w-]+)/.exec(rest))) out.classes.push(m[1]);
    else if ((m = /^\[\s*([\w:-]+)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\]\s]+)))?\s*\]/.exec(rest))) out.attrs.push({ name: m[1].toLowerCase(), value: m[2] ?? m[3] ?? m[4] });
    else if ((m = /^:nth-of-type\((\d+)\)/.exec(rest))) out.nthType = Number(m[1]);
    else if ((m = /^:nth-child\((\d+)\)/.exec(rest))) out.nthChild = Number(m[1]);
    else throw new Error(`Unsupported selector part "${rest}". Use tag, #id, .class, [attr="v"], :nth-of-type(n) with descendant or ">" combinators.`);
    rest = rest.slice(m[0].length);
  }
  return out;
}

export function parseSelector(selector) {
  const text = String(selector || '').trim();
  if (!text) throw new Error('selector is empty');
  if (text.includes(',')) throw new Error('Selector lists (",") are not supported; give one selector.');
  const tokens = text.replace(/\s*>\s*/g, ' > ').split(/\s+/).filter(Boolean);
  const steps = [];
  let combinator = ' ';
  for (const t of tokens) {
    if (t === '>') {
      combinator = '>';
      continue;
    }
    steps.push({ combinator, compound: parseCompound(t) });
    combinator = ' ';
  }
  return steps;
}

function matchesCompound(el, c) {
  if (!el || el.tag === '#root') return false;
  if (c.tag && el.tag !== c.tag) return false;
  if (c.id && attrOf(el, 'id') !== c.id) return false;
  if (c.classes.length) {
    const cls = (attrOf(el, 'class') || '').split(/\s+/);
    if (!c.classes.every((x) => cls.includes(x))) return false;
  }
  for (const a of c.attrs) {
    const v = attrOf(el, a.name);
    if (v === undefined) return false;
    if (a.value !== undefined && v !== a.value) return false;
  }
  if (c.nthType) {
    const same = el.parent.children.filter((s) => s.tag === el.tag);
    if (same.indexOf(el) + 1 !== c.nthType) return false;
  }
  if (c.nthChild && el.parent.children.indexOf(el) + 1 !== c.nthChild) return false;
  return true;
}

function matchesFrom(el, steps, k) {
  if (!matchesCompound(el, steps[k].compound)) return false;
  if (k === 0) return true;
  if (steps[k].combinator === '>') return matchesFrom(el.parent, steps, k - 1);
  for (let p = el.parent; p && p.tag !== '#root'; p = p.parent) if (matchesFrom(p, steps, k - 1)) return true;
  return false;
}

/** All elements matching a selector (subset above). */
export function querySelectorAll(doc, selector) {
  const steps = parseSelector(selector);
  return doc.elements.filter((el) => matchesFrom(el, steps, steps.length - 1));
}

// ------------------------------------------------------------------ rendering

const safeUrl = (value) => {
  const v = String(value || '').replace(/[\u0000-\u0020]/g, '').toLowerCase();
  return !(v.startsWith('javascript:') || v.startsWith('vbscript:') || v.startsWith('data:text/html') || v.startsWith('data:application/'));
};

/** True when an attribute may stay in the rendered copy. */
export function keepAttr(tag, attr, keepLines) {
  if (attr.name.startsWith('on')) return false;
  if (attr.name === 'srcdoc' || attr.name === 'nonce') return false;
  if (attr.name.startsWith('data-dsh-') && !(keepLines && attr.name === 'data-dsh-line')) return false;
  if (URL_ATTRS.has(attr.name) && !safeUrl(attr.value)) return false;
  if (tag === 'meta' && attr.name === 'http-equiv') return false;
  return true;
}

/**
 * The copy of an HTML source the document frame shows: scripts, frames, plugins and <base> removed, event
 * handlers and script URLs dropped, every body element tagged with `data-dsh-o="<source offset>"` (unless
 * `offsets` is false), and `inject` (the bridge script) placed before </body>. `keepLines` keeps the
 * data-dsh-line marks the Markdown renderer adds.
 */
export function renderHtml(src, { offsets = true, inject = '', keepLines = false } = {}) {
  const doc = parseHtml(src);
  const edits = [];
  const removed = [];
  for (const el of doc.elements) {
    if (removed.some((r) => el.start >= r.start && el.start < r.end)) continue;
    if (REMOVE.has(el.tag)) {
      removed.push(el);
      edits.push({ start: el.start, end: el.end, text: '' });
      continue;
    }
    const kept = el.attrs.filter((a) => keepAttr(el.tag, a, keepLines));
    const changed = kept.length !== el.attrs.length;
    const mark = offsets && !HEADISH.has(el.tag);
    if (!changed && !mark) continue;
    const parts = ['<' + src.slice(el.start + 1, el.start + 1 + el.tag.length)];
    for (const a of kept) parts.push(' ' + a.raw);
    if (mark) parts.push(` data-dsh-o="${el.start}"`);
    parts.push(el.selfClosing ? ' />' : '>');
    edits.push({ start: el.start, end: el.openEnd, text: parts.join('') });
  }
  let out = src;
  edits.sort((a, b) => b.start - a.start);
  for (const e of edits) out = out.slice(0, e.start) + e.text + out.slice(e.end);
  if (inject) {
    const at = out.search(/<\/body\s*>/i);
    out = at === -1 ? out + inject : out.slice(0, at) + inject + out.slice(at);
  }
  return out;
}

/** Plain text of an HTML source (tags removed, entities decoded), for doc_get's text view. */
export function htmlToText(src) {
  return decodeEntities(
    src
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<(script|style|noscript|template)\b[\s\S]*?<\/\1\s*>/gi, '')
      .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr|\/section|\/article|\/blockquote|\/pre|hr)\b[^>]*>/gi, '\n')
      .replace(/<[^>]+>/g, ''),
  )
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/\n\s*\n\s*\n+/g, '\n\n')
    .trim();
}

/** Headings of an HTML source with their 1-based source lines. */
export function htmlOutline(src) {
  const doc = parseHtml(src);
  const lineAt = lineIndex(src);
  return doc.elements
    .filter((el) => /^h[1-6]$/.test(el.tag))
    .map((el) => ({ level: Number(el.tag[1]), text: htmlToText(src.slice(el.contentStart, el.contentEnd)).replace(/\s+/g, ' '), line: lineAt(el.start), offset: el.start }));
}

/** Map a source offset to its 1-based line number. */
export function lineIndex(src) {
  const starts = [0];
  for (let i = 0; i < src.length; i++) if (src[i] === '\n') starts.push(i + 1);
  return (offset) => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid] <= offset) lo = mid;
      else hi = mid - 1;
    }
    return lo + 1;
  };
}
