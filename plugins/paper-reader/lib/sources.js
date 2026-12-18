import { PaperError, parseArxivId, titleKey } from './ids.js';
import { getJson, getText } from './net.js';

const S2 = 'https://api.semanticscholar.org/graph/v1';
const S2_FIELDS = 'title,authors,year,venue,externalIds,citationCount,openAccessPdf,abstract,url,publicationDate,isOpenAccess';
const OPENALEX = 'https://api.openalex.org';

// ------------------------------------------------------------------ arXiv (Atom XML)
const decodeXml = (s) =>
  String(s || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, '&');
const squash = (s) => decodeXml(s).replace(/\s+/g, ' ').trim();
const tag = (xml, name) => {
  const m = xml.match(new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)</${name}>`));
  return m ? m[1] : '';
};

/** Parse an arXiv API Atom feed into paper records. */
export function parseArxivFeed(xml) {
  const entries = String(xml || '').match(/<entry\b[\s\S]*?<\/entry>/g) || [];
  return entries
    .map((e) => {
      const absUrl = squash(tag(e, 'id'));
      const idPart = absUrl.replace(/^https?:\/\/arxiv\.org\/abs\//, '');
      const parsed = parseArxivId(idPart);
      if (!parsed) return null;
      const authors = (e.match(/<author\b[\s\S]*?<\/author>/g) || []).map((a) => squash(tag(a, 'name'))).filter(Boolean);
      const published = squash(tag(e, 'published'));
      const doiM = e.match(/<arxiv:doi\b[^>]*>([\s\S]*?)<\/arxiv:doi>/);
      const journal = e.match(/<arxiv:journal_ref\b[^>]*>([\s\S]*?)<\/arxiv:journal_ref>/);
      const primary = e.match(/<arxiv:primary_category\b[^>]*term="([^"]+)"/);
      const comment = e.match(/<arxiv:comment\b[^>]*>([\s\S]*?)<\/arxiv:comment>/);
      return {
        title: squash(tag(e, 'title')),
        authors,
        year: published ? Number(published.slice(0, 4)) : undefined,
        date: published ? published.slice(0, 10) : undefined,
        venue: journal ? squash(journal[1]) : `arXiv${primary ? ` (${primary[1]})` : ''}`,
        abstract: squash(tag(e, 'summary')),
        comment: comment ? squash(comment[1]) : undefined,
        ids: { arxiv: parsed.id, ...(doiM ? { doi: squash(doiM[1]) } : {}) },
        version: parsed.version,
        urls: { abs: `https://arxiv.org/abs/${parsed.id}`, pdf: `https://arxiv.org/pdf/${parsed.id}${parsed.version}`, html: `https://arxiv.org/html/${parsed.id}${parsed.version}` },
        openAccessPdf: `https://arxiv.org/pdf/${parsed.id}${parsed.version}`,
        license: 'arXiv (see the abstract page for the licence)',
        source: 'arxiv',
      };
    })
    .filter(Boolean);
}

export async function arxivSearch(query, { limit = 10, fromYear, toYear, ...net } = {}) {
  let q = String(query || '').trim();
  if (!q) return [];
  // Quoted phrases search titles and abstracts; plain words go to "all".
  const terms = q.match(/"[^"]+"|\S+/g) || [];
  q = terms.map((t) => (t.startsWith('"') ? `(ti:${t} OR abs:${t})` : `all:${t}`)).join(' AND ');
  if (fromYear || toYear) {
    const from = `${fromYear || 1990}01010000`;
    const to = `${toYear || new Date().getFullYear()}12312359`;
    q = `(${q}) AND submittedDate:[${from} TO ${to}]`;
  }
  const url = `https://export.arxiv.org/api/query?search_query=${encodeURIComponent(q)}&start=0&max_results=${Math.min(limit, 30)}&sortBy=relevance`;
  const { text } = await getText(url, net);
  return parseArxivFeed(text);
}

export async function arxivById(id, net) {
  const { text } = await getText(`https://export.arxiv.org/api/query?id_list=${encodeURIComponent(id)}`, net);
  const [paper] = parseArxivFeed(text);
  if (!paper) throw new PaperError('not-found', `arXiv has no paper ${id}.`);
  return paper;
}

// ------------------------------------------------------------------ Semantic Scholar
export function fromS2(p) {
  if (!p || !p.title) return null;
  const ext = p.externalIds || {};
  const ids = {};
  if (ext.ArXiv) ids.arxiv = ext.ArXiv;
  if (ext.DOI) ids.doi = ext.DOI;
  if (p.paperId) ids.s2 = p.paperId;
  if (ext.CorpusId) ids.corpus = String(ext.CorpusId);
  return {
    title: p.title,
    authors: (p.authors || []).map((a) => a.name).filter(Boolean),
    year: p.year || undefined,
    date: p.publicationDate || undefined,
    venue: p.venue || undefined,
    abstract: p.abstract || undefined,
    tldr: p.tldr?.text || undefined,
    citationCount: Number.isFinite(p.citationCount) ? p.citationCount : undefined,
    ids,
    urls: { s2: p.url || (p.paperId ? `https://www.semanticscholar.org/paper/${p.paperId}` : undefined), ...(ids.arxiv ? { abs: `https://arxiv.org/abs/${ids.arxiv}` } : {}) },
    openAccessPdf: p.openAccessPdf?.url || (ids.arxiv ? `https://arxiv.org/pdf/${ids.arxiv}` : undefined),
    source: 'semantic-scholar',
  };
}

const s2Headers = (key) => (key ? { 'x-api-key': key } : {});

export async function s2Search(query, { limit = 10, fromYear, toYear, apiKey, ...net } = {}) {
  const params = new URLSearchParams({ query: String(query || ''), limit: String(Math.min(limit, 50)), fields: S2_FIELDS });
  if (fromYear || toYear) params.set('year', `${fromYear || ''}-${toYear || ''}`);
  const data = await getJson(`${S2}/paper/search?${params}`, { ...net, headers: s2Headers(apiKey) });
  return (data.data || []).map(fromS2).filter(Boolean);
}

/** `ref` is an S2 paper id or a prefixed id: arXiv:…, DOI:…, CorpusId:…, URL:… */
export async function s2Paper(ref, { apiKey, ...net } = {}) {
  const data = await getJson(`${S2}/paper/${encodeURIComponent(ref)}?fields=${S2_FIELDS},tldr`, { ...net, headers: s2Headers(apiKey) });
  return fromS2(data);
}

/** References (what the paper cites) or citations (who cites it), most cited first. */
export async function s2Links(ref, which, { limit = 20, apiKey, ...net } = {}) {
  const fields = 'title,year,venue,citationCount,externalIds,url,authors';
  const data = await getJson(`${S2}/paper/${encodeURIComponent(ref)}/${which}?fields=${fields}&limit=${Math.min(Math.max(limit * 5, 50), 1000)}`, { ...net, headers: s2Headers(apiKey) });
  const key = which === 'references' ? 'citedPaper' : 'citingPaper';
  return (data.data || [])
    .map((row) => fromS2(row[key]))
    .filter(Boolean)
    .sort((a, b) => (b.citationCount || 0) - (a.citationCount || 0))
    .slice(0, limit);
}

// ------------------------------------------------------------------ OpenAlex
export function openAlexAbstract(inv) {
  if (!inv || typeof inv !== 'object') return undefined;
  const words = [];
  for (const [word, positions] of Object.entries(inv)) for (const p of positions) words[p] = word;
  const text = words.filter((w) => w !== undefined).join(' ');
  return text || undefined;
}

export function fromOpenAlex(w) {
  if (!w || !w.display_name) return null;
  const ids = {};
  const idsIn = w.ids || {};
  if (w.id) ids.openalex = String(w.id).replace(/^https?:\/\/openalex\.org\//, '');
  const doi = (w.doi || idsIn.doi || '').replace(/^https?:\/\/doi\.org\//i, '');
  if (doi) ids.doi = doi;
  const arxivFromDoi = doi.match(/^10\.48550\/arxiv\.(.+)$/i);
  const arxivUrl = String(idsIn.arxiv || '').match(/arxiv\.org\/abs\/(.+)$/);
  const ax = parseArxivId(arxivFromDoi?.[1] || arxivUrl?.[1] || '');
  if (ax) ids.arxiv = ax.id;
  const best = w.best_oa_location || {};
  const pdf = best.pdf_url || w.open_access?.oa_url || (ax ? `https://arxiv.org/pdf/${ax.id}` : undefined);
  return {
    title: w.display_name,
    authors: (w.authorships || []).map((a) => a.author?.display_name).filter(Boolean),
    year: w.publication_year || undefined,
    date: w.publication_date || undefined,
    venue: w.primary_location?.source?.display_name || best.source?.display_name || undefined,
    abstract: openAlexAbstract(w.abstract_inverted_index),
    citationCount: Number.isFinite(w.cited_by_count) ? w.cited_by_count : undefined,
    ids,
    urls: { openalex: w.id, ...(best.landing_page_url ? { landing: best.landing_page_url } : {}), ...(ax ? { abs: `https://arxiv.org/abs/${ax.id}` } : {}) },
    openAccessPdf: pdf && /\.pdf($|\?)|arxiv\.org\/pdf\//i.test(pdf) ? pdf : undefined,
    oaUrl: w.open_access?.is_oa ? w.open_access.oa_url : undefined,
    license: best.license || undefined,
    source: 'openalex',
  };
}

export async function openAlexSearch(query, { limit = 10, fromYear, toYear, mailto, ...net } = {}) {
  const params = new URLSearchParams({ search: String(query || ''), 'per-page': String(Math.min(limit, 50)) });
  const filters = [];
  if (fromYear) filters.push(`from_publication_date:${fromYear}-01-01`);
  if (toYear) filters.push(`to_publication_date:${toYear}-12-31`);
  if (filters.length) params.set('filter', filters.join(','));
  if (mailto) params.set('mailto', mailto);
  const data = await getJson(`${OPENALEX}/works?${params}`, net);
  return (data.results || []).map(fromOpenAlex).filter(Boolean);
}

/** `ref` is a W-id or `doi:10.…`. */
export async function openAlexWork(ref, net) {
  const path = /^W\d+$/i.test(ref) ? ref.toUpperCase() : ref.startsWith('doi:') ? `https://doi.org/${ref.slice(4)}` : ref;
  const data = await getJson(`${OPENALEX}/works/${encodeURIComponent(path).replace(/%3A/gi, ':').replace(/%2F/gi, '/')}`, net);
  return fromOpenAlex(data);
}

// ------------------------------------------------------------------ Hugging Face papers
/** Code repo and project page that Hugging Face lists for an arXiv paper (fields: githubRepo, projectPage). */
export async function hfPaper(arxivId, net) {
  try {
    const data = await getJson(`https://huggingface.co/api/papers/${encodeURIComponent(arxivId)}`, { ...net, retries: 0, okStatuses: [] });
    return {
      githubRepo: typeof data.githubRepo === 'string' ? data.githubRepo : undefined,
      projectPage: typeof data.projectPage === 'string' ? data.projectPage : undefined,
      aiSummary: typeof data.ai_summary === 'string' ? data.ai_summary : undefined,
      upvotes: data.upvotes,
    };
  } catch (error) {
    if (error.code === 'http') return null; // not listed on Hugging Face
    throw error;
  }
}

// ------------------------------------------------------------------ merging
/** Merge the same paper seen in several sources; earlier records win, later ones fill gaps. */
export function mergePapers(lists) {
  const out = [];
  const byKey = new Map();
  const keysOf = (p) => [p.ids?.arxiv && `ax:${p.ids.arxiv}`, p.ids?.doi && `doi:${p.ids.doi.toLowerCase()}`, titleKey(p.title) && `t:${titleKey(p.title)}`].filter(Boolean);
  for (const list of lists) {
    for (const p of list || []) {
      const keys = keysOf(p);
      const hit = keys.map((k) => byKey.get(k)).find(Boolean);
      if (hit) {
        for (const [k, v] of Object.entries(p)) {
          if (k === 'ids' || k === 'urls') hit[k] = { ...v, ...hit[k] };
          else if (k === 'sources') continue;
          else if (hit[k] === undefined || hit[k] === '' || (Array.isArray(hit[k]) && !hit[k].length)) hit[k] = v;
        }
        if (Number.isFinite(p.citationCount) && !(hit.citationCount >= p.citationCount)) hit.citationCount = Math.max(hit.citationCount || 0, p.citationCount);
        if (!hit.sources.includes(p.source)) hit.sources.push(p.source);
        for (const k of keysOf(hit)) byKey.set(k, hit);
      } else {
        const rec = { ...p, ids: { ...p.ids }, urls: { ...p.urls }, sources: [p.source] };
        out.push(rec);
        for (const k of keys) byKey.set(k, rec);
      }
    }
  }
  return out;
}

/** One line per result, numbered, for the model to show the user. */
export function formatResults(list) {
  return list
    .map((p, i) => {
      const authors = p.authors?.length ? `${p.authors.slice(0, 3).join(', ')}${p.authors.length > 3 ? ' et al.' : ''}` : 'unknown authors';
      const ids = Object.entries(p.ids || {})
        .filter(([k]) => ['arxiv', 'doi', 's2', 'openalex'].includes(k))
        .map(([k, v]) => `${k}:${v}`)
        .join(' ');
      const cites = Number.isFinite(p.citationCount) ? `, ${p.citationCount.toLocaleString('en-US')} citations` : '';
      const pdf = p.openAccessPdf ? 'open-access PDF' : p.oaUrl ? 'open access (no direct PDF link)' : 'no open-access PDF found';
      return `${i + 1}. ${p.title} — ${authors} (${p.year || '?'}${p.venue ? `, ${p.venue}` : ''}${cites}). ${pdf}. ${ids} [${(p.sources || [p.source]).join('+')}]`;
    })
    .join('\n');
}
