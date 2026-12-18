/**
 * Recognise what the user gave as "the paper": an arXiv id or URL, a DOI, a Semantic Scholar or
 * OpenAlex id or URL, a PDF URL, another web page, a local file, or a DSH file attachment.
 */

export class PaperError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

const ARXIV_NEW = /^(\d{4}\.\d{4,5})(v\d+)?$/;
const ARXIV_OLD = /^([a-z][a-z.-]*(?:\.[A-Z]{2})?\/\d{7})(v\d+)?$/i;
const S2_HEX = /^[0-9a-f]{40}$/i;
const OPENALEX = /^W\d{4,}$/i;
const DOI = /^10\.\d{4,9}\/\S+$/;

/** An arXiv id (new or old style) with an optional version, or null. */
export function parseArxivId(text) {
  const s = String(text || '').trim().replace(/^arxiv:\s*/i, '');
  let m = s.match(ARXIV_NEW);
  if (m) return { id: m[1], version: m[2] || '' };
  m = s.match(ARXIV_OLD);
  if (m) return { id: m[1], version: m[2] || '' };
  return null;
}

function cleanDoi(doi) {
  return doi.replace(/[.,;)\]]+$/, '').replace(/^doi:/i, '');
}

/**
 * @returns {{kind: 'arxiv', id, version} | {kind: 'doi', doi} | {kind: 's2', id} | {kind: 's2corpus', id}
 *   | {kind: 'openalex', id} | {kind: 'pdf-url', url} | {kind: 'url', url} | {kind: 'local', path}}
 */
export function parseSource(input) {
  const raw = String(input ?? '').trim().replace(/^<|>$/g, '');
  if (!raw) throw new PaperError('bad-request', 'Give an arXiv id or URL, a DOI, a Semantic Scholar or OpenAlex id, a PDF URL, or a local PDF path.');

  const arxiv = parseArxivId(raw);
  if (arxiv) return { kind: 'arxiv', ...arxiv };

  const doiPrefixed = raw.match(/^(?:doi:\s*|https?:\/\/(?:dx\.)?doi\.org\/)(10\.\d{4,9}\/\S+)$/i);
  const doiText = doiPrefixed ? doiPrefixed[1] : DOI.test(raw) ? raw : null;
  if (doiText) {
    const doi = cleanDoi(decodeURIComponent(doiText));
    const ax = doi.match(/^10\.48550\/arxiv\.(.+)$/i);
    if (ax && parseArxivId(ax[1])) return { kind: 'arxiv', ...parseArxivId(ax[1]) };
    return { kind: 'doi', doi };
  }

  const corpus = raw.match(/^corpus(?:id)?:\s*(\d+)$/i);
  if (corpus) return { kind: 's2corpus', id: corpus[1] };
  if (S2_HEX.test(raw)) return { kind: 's2', id: raw.toLowerCase() };
  if (OPENALEX.test(raw)) return { kind: 'openalex', id: raw.toUpperCase() };

  if (/^https?:\/\//i.test(raw)) {
    let url;
    try {
      url = new URL(raw);
    } catch {
      throw new PaperError('bad-request', `Not a valid URL: ${raw}`);
    }
    if (url.username || url.password) throw new PaperError('bad-request', 'URLs with a user name or password are not accepted.');
    const host = url.hostname.toLowerCase().replace(/^www\./, '');
    const parts = url.pathname.split('/').filter(Boolean);
    if (host === 'arxiv.org' || host === 'export.arxiv.org' || host.endsWith('.arxiv.org')) {
      // /abs/<id>, /pdf/<id>(.pdf), /html/<id>, /format/<id>; old ids span two segments.
      if (['abs', 'pdf', 'html', 'format'].includes(parts[0]) && parts.length >= 2) {
        const rest = decodeURIComponent(parts.slice(1).join('/')).replace(/\.pdf$/i, '');
        const id = parseArxivId(rest) || parseArxivId(parts[1].replace(/\.pdf$/i, ''));
        if (id) return { kind: 'arxiv', ...id };
      }
    }
    if ((host === 'huggingface.co' || host === 'alphaxiv.org') && ['papers', 'abs', 'overview'].includes(parts[0]) && parts[1]) {
      const id = parseArxivId(parts[1]);
      if (id) return { kind: 'arxiv', ...id };
    }
    if (host === 'doi.org' || host === 'dx.doi.org') {
      const doi = cleanDoi(decodeURIComponent(parts.join('/')));
      if (DOI.test(doi)) return parseSource(doi);
    }
    if (host === 'semanticscholar.org' || host === 'api.semanticscholar.org') {
      const hex = parts.find((p) => S2_HEX.test(p));
      if (hex) return { kind: 's2', id: hex.toLowerCase() };
      const arxivRef = parts.find((p) => /^arxiv:/i.test(p));
      if (arxivRef && parseArxivId(arxivRef)) return { kind: 'arxiv', ...parseArxivId(arxivRef) };
    }
    if (host === 'openalex.org' || host === 'api.openalex.org') {
      const w = parts.find((p) => OPENALEX.test(p));
      if (w) return { kind: 'openalex', id: w.toUpperCase() };
    }
    if (host === 'openreview.net' && url.searchParams.get('id')) {
      return { kind: 'pdf-url', url: `https://openreview.net/pdf?id=${encodeURIComponent(url.searchParams.get('id'))}` };
    }
    if (/\.pdf$/i.test(url.pathname) || /\/pdf(\/|$)/i.test(url.pathname)) return { kind: 'pdf-url', url: url.href };
    return { kind: 'url', url: url.href };
  }

  // Anything else is a path on this computer.
  return { kind: 'local', path: raw.replace(/^file:\/\/\/?/i, '') };
}

/** A short, filesystem-safe folder name: `<author><year>-<title words>`. */
export function makeSlug({ title, authors, year, arxivId, fallback } = {}) {
  const ascii = (s) =>
    String(s || '')
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  const stop = new Set(['a', 'an', 'the', 'of', 'for', 'and', 'on', 'in', 'to', 'with', 'via', 'is', 'are', 'by', 'from', 'at', 'as']);
  const first = Array.isArray(authors) && authors.length ? String(authors[0]) : '';
  const last = ascii(first.split(/[\s,]+/).filter(Boolean).pop() || '').replace(/[^a-z0-9]/g, '');
  const words = ascii(title)
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter((w) => w && !stop.has(w))
    .slice(0, 5)
    .join('-');
  let slug = [last && `${last}${year || ''}`, words].filter(Boolean).join('-');
  if (!slug && arxivId) slug = `arxiv-${String(arxivId).replace(/[^a-z0-9.]/gi, '-')}`;
  // Titles without Latin letters (Korean, Chinese, …): use the file name, else a short hash of the title.
  if (!slug && fallback) slug = ascii(fallback).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  if (!slug && title) {
    let h = 0;
    for (const ch of String(title)) h = (h * 31 + ch.codePointAt(0)) >>> 0;
    slug = `paper-${h.toString(36)}`;
  }
  if (!slug) slug = 'paper';
  return slug.slice(0, 64).replace(/-+$/, '');
}

export const SLUG_RE = /^[a-z0-9][a-z0-9._-]{0,79}$/;

/** Normalise a title for de-duplication across sources. */
export function titleKey(title) {
  return String(title || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '');
}
