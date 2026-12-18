import { existsSync } from 'node:fs';
import { readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { PaperError, makeSlug, parseArxivId, parseSource } from './ids.js';
import { claimSlug, copyInto, extractPdf, libraryRoot, listPapers, paperDir, readMeta, resolveLocalPdf, writeAtomic, writeMeta } from './library.js';
import { getBytes, getText, isPdf, redact } from './net.js';
import { collectLinks, enrichGithub, rankRepos } from './related.js';
import { arxivById, arxivSearch, formatResults, hfPaper, mergePapers, openAlexSearch, openAlexWork, s2Links, s2Paper, s2Search } from './sources.js';
import { arxivHtmlToMarkdown, captionsFromPages, outline, pdfPagesToMarkdown, readPart } from './text.js';

const MAX_PDF = 80 * 1024 * 1024;
const now = () => new Date().toISOString();

/**
 * Everything the tools do, independent of DSH so it can be tested with a fake fetch.
 * @param {{ fetchImpl?: typeof fetch, getS2Key?: () => Promise<string|undefined>, mailto?: string, extract?: typeof extractPdf }} deps
 */
export function createPaperService({ fetchImpl = globalThis.fetch, getS2Key = async () => undefined, mailto, extract = extractPdf } = {}) {
  const net = (signal) => ({ fetchImpl, signal });

  // ---------------------------------------------------------------- search
  async function search({ query, limit = 8, from_year, to_year, sources } = {}, { signal } = {}) {
    const q = String(query || '').trim();
    if (!q) throw new PaperError('bad-request', 'query is required.');
    const n = Math.min(Math.max(Number(limit) || 8, 1), 25);
    const use = new Set(Array.isArray(sources) && sources.length ? sources : ['semantic-scholar', 'arxiv', 'openalex']);
    const apiKey = await getS2Key();
    const opts = { limit: n, fromYear: from_year, toYear: to_year, ...net(signal) };
    const jobs = [];
    const notes = [];
    if (use.has('semantic-scholar')) jobs.push(['semantic-scholar', s2Search(q, { ...opts, apiKey })]);
    if (use.has('arxiv')) jobs.push(['arxiv', arxivSearch(q, opts)]);
    if (use.has('openalex')) jobs.push(['openalex', openAlexSearch(q, { ...opts, mailto })]);
    const settled = await Promise.allSettled(jobs.map(([, p]) => p));
    const lists = [];
    settled.forEach((r, i) => {
      const name = jobs[i][0];
      if (r.status === 'fulfilled') {
        lists.push(r.value);
        notes.push(`${name}: ${r.value.length}`);
      } else notes.push(`${name}: failed (${redact(r.reason?.message || r.reason, [apiKey])})`);
    });
    if (!lists.some((l) => l.length)) {
      const failed = settled.every((r) => r.status === 'rejected');
      throw new PaperError(failed ? 'network' : 'not-found', failed ? `Every source failed. ${notes.join('; ')}` : `No papers found for "${q}". ${notes.join('; ')}`);
    }
    // Interleave so each source's best hits come first, then merge duplicates across sources.
    const merged = mergePapers(lists);
    const qWords = q.toLowerCase().replace(/"/g, '').split(/\s+/).filter(Boolean);
    const exact = (p) => (String(p.title).toLowerCase().replace(/[^a-z0-9 ]/g, '').includes(qWords.join(' ').replace(/[^a-z0-9 ]/g, '')) ? 1 : 0);
    merged.sort((a, b) => exact(b) - exact(a) || (b.sources.length - a.sources.length) || (b.citationCount || 0) - (a.citationCount || 0));
    const results = merged.slice(0, n);
    return {
      text: `${formatResults(results)}\n\nSources: ${notes.join('; ')}. Fetch one with paper_fetch using its arXiv id, DOI or S2 id.`,
      results,
    };
  }

  // ---------------------------------------------------------------- metadata
  async function lookup(src, signal) {
    const apiKey = await getS2Key();
    const n = net(signal);
    const notes = [];
    const tryS2 = async (ref) => {
      try {
        return await s2Paper(ref, { apiKey, ...n });
      } catch (error) {
        notes.push(`Semantic Scholar: ${redact(error.message, [apiKey])}`);
        return null;
      }
    };
    if (src.kind === 'arxiv') {
      let ax = null;
      try {
        ax = await arxivById(src.id + (src.version || ''), n);
      } catch (error) {
        notes.push(`arXiv: ${error.message}`);
      }
      const s2 = await tryS2(`arXiv:${src.id}`);
      const merged = mergePapers([[ax].filter(Boolean), [s2].filter(Boolean)])[0];
      if (!merged) throw new PaperError('not-found', `No metadata for arXiv:${src.id}. ${notes.join('; ')}`);
      merged.ids.arxiv = src.id;
      if (src.version) merged.version = src.version;
      merged.urls = { abs: `https://arxiv.org/abs/${src.id}`, ...merged.urls, pdf: `https://arxiv.org/pdf/${src.id}${src.version || ''}`, html: `https://arxiv.org/html/${src.id}${src.version || ''}` };
      merged.openAccessPdf = merged.urls.pdf;
      return { meta: merged, notes };
    }
    if (src.kind === 'doi') {
      const s2 = await tryS2(`DOI:${src.doi}`);
      let oa = null;
      try {
        oa = await openAlexWork(`doi:${src.doi}`, n);
      } catch (error) {
        notes.push(`OpenAlex: ${error.message}`);
      }
      const merged = mergePapers([[s2].filter(Boolean), [oa].filter(Boolean)])[0];
      if (!merged) throw new PaperError('not-found', `No metadata for DOI ${src.doi}. ${notes.join('; ')}`);
      merged.ids.doi = merged.ids.doi || src.doi;
      if (merged.ids.arxiv) return lookup({ kind: 'arxiv', id: merged.ids.arxiv, version: '' }, signal).then((r) => ({ meta: mergePapers([[r.meta], [merged]])[0], notes: [...notes, ...r.notes] }));
      return { meta: merged, notes };
    }
    if (src.kind === 's2' || src.kind === 's2corpus') {
      const s2 = await tryS2(src.kind === 's2' ? src.id : `CorpusId:${src.id}`);
      if (!s2) throw new PaperError('not-found', `Semantic Scholar has no paper ${src.id}. ${notes.join('; ')}`);
      if (s2.ids.arxiv) return lookup({ kind: 'arxiv', id: s2.ids.arxiv, version: '' }, signal);
      return { meta: s2, notes };
    }
    if (src.kind === 'openalex') {
      const oa = await openAlexWork(src.id, n);
      if (!oa) throw new PaperError('not-found', `OpenAlex has no work ${src.id}.`);
      if (oa.ids.arxiv) return lookup({ kind: 'arxiv', id: oa.ids.arxiv, version: '' }, signal);
      if (oa.ids.doi) {
        const s2 = await tryS2(`DOI:${oa.ids.doi}`);
        return { meta: mergePapers([[oa], [s2].filter(Boolean)])[0], notes };
      }
      return { meta: oa, notes };
    }
    return { meta: null, notes };
  }

  // ---------------------------------------------------------------- fetch
  /**
   * Get a paper into <workspace>/papers/<slug>/: paper.pdf, meta.json, paper.md, pages.json, figures/.
   * @param {{ source: string, title?: string, use_html?: boolean, force?: boolean }} input
   */
  async function fetchPaper(input, { workspace, signal, attachmentFile } = {}) {
    if (!workspace) throw new PaperError('internal', 'No workspace folder for this session.');
    const src = attachmentFile ? { kind: 'local', path: attachmentFile } : parseSource(input.source);
    const notes = [];
    let meta = null;
    let localPdf = null;
    let pdfUrl = null;

    if (src.kind === 'local') {
      localPdf = resolveLocalPdf(src.path, workspace);
    } else if (src.kind === 'pdf-url') {
      pdfUrl = src.url;
      const ax = src.url.match(/arxiv\.org\/pdf\/([^?#]+?)(?:\.pdf)?$/i);
      if (ax && parseArxivId(ax[1])) {
        const r = await lookup({ kind: 'arxiv', ...parseArxivId(ax[1]) }, signal);
        meta = r.meta;
        notes.push(...r.notes);
      }
    } else if (src.kind === 'url') {
      // A landing page: look for a PDF link or an arXiv id on it.
      const page = await getText(src.url, net(signal)).catch((e) => {
        throw new PaperError('network', `Could not open ${src.url}: ${e.message}`);
      });
      const axM = page.text.match(/arxiv\.org\/(?:abs|pdf)\/(\d{4}\.\d{4,5})/);
      const pdfM = page.text.match(/<meta[^>]+name="citation_pdf_url"[^>]+content="([^"]+)"/i) || page.text.match(/href="([^"]+\.pdf)"/i);
      if (axM) {
        const r = await lookup({ kind: 'arxiv', id: axM[1], version: '' }, signal);
        meta = r.meta;
        notes.push(...r.notes);
      } else if (pdfM) {
        pdfUrl = new URL(pdfM[1], page.url).href;
        const titleM = page.text.match(/<meta[^>]+name="citation_title"[^>]+content="([^"]+)"/i);
        meta = { title: titleM ? titleM[1] : input.title || '', authors: [], ids: {}, urls: { landing: src.url }, source: 'web' };
      } else throw new PaperError('not-found', `No PDF link or arXiv id found on ${src.url}. Give the PDF URL or a DOI instead.`);
    } else {
      const r = await lookup(src, signal);
      meta = r.meta;
      notes.push(...r.notes);
    }
    if (!localPdf && !pdfUrl) {
      pdfUrl = meta?.openAccessPdf;
      if (!pdfUrl) {
        const where = meta?.oaUrl ? ` An open-access page exists: ${meta.oaUrl}` : '';
        throw new PaperError('no-open-access', `"${meta?.title || input.source}" has no open-access PDF in arXiv, Semantic Scholar or OpenAlex.${where} If you have the PDF, give its local path or drag it into the chat.`);
      }
    }

    // Download or copy the PDF first; metadata of a local file may come from the PDF itself.
    let pdfData = null;
    if (pdfUrl) {
      const got = await getBytes(pdfUrl, { maxBytes: MAX_PDF, ...net(signal), timeoutMs: 120_000 });
      if (!isPdf(got.data)) throw new PaperError('not-pdf', `${pdfUrl} did not return a PDF (${got.type || 'unknown type'}). It may need a login or be behind a paywall; download it yourself and give the local path.`);
      pdfData = got.data;
    }
    if (!meta) meta = { title: input.title || '', authors: [], ids: {}, urls: {}, source: 'local' };
    if (localPdf) meta.localSource = localPdf;

    const fileStem = localPdf ? path.basename(localPdf).replace(/\.pdf$/i, '') : pdfUrl ? decodeURIComponent(path.basename(new URL(pdfUrl).pathname)).replace(/\.pdf$/i, '') : '';
    const baseSlug = makeSlug({ title: meta.title || fileStem, authors: meta.authors, year: meta.year, arxivId: meta.ids?.arxiv, fallback: fileStem });
    const sameAs = (m) => (meta.ids?.arxiv && m.ids?.arxiv === meta.ids.arxiv) || (meta.ids?.doi && m.ids?.doi === meta.ids.doi) || (localPdf && m.localSource === localPdf);
    const slug = await claimSlug(workspace, baseSlug, sameAs);
    const dir = paperDir(workspace, slug);
    const pdfFile = path.join(dir, 'paper.pdf');
    const already = existsSync(path.join(dir, 'paper.md')) && !input.force;
    if (already) {
      const prev = await readMeta(workspace, slug);
      return { slug, dir, meta: prev, reused: true, text: `${describe(slug, dir, prev)}\nAlready in the library (use force: true to fetch again).` };
    }
    if (input.force) await rm(path.join(dir, 'figures'), { recursive: true, force: true }).catch(() => {});
    if (pdfData) await writeAtomic(pdfFile, pdfData);
    else await copyInto(localPdf, pdfFile);

    // Text: arXiv HTML when available (clean sections, math, captions), PDF text always (pages).
    let pages = null;
    let images = [];
    try {
      const ex = await extract(pdfFile, dir, { images: true, signal });
      pages = ex.pages;
      images = ex.images || [];
      if (!meta.title && ex.info?.title) meta.title = ex.info.title;
      if (!meta.authors?.length && ex.info?.author) meta.authors = String(ex.info.author).split(/\s*(?:,|;| and )\s*/).filter(Boolean);
    } catch (error) {
      notes.push(error.message);
    }
    let md = null;
    let figures = [];
    let textSource = '';
    if (meta.ids?.arxiv && input.use_html !== false) {
      try {
        const htmlUrl = meta.urls?.html || `https://arxiv.org/html/${meta.ids.arxiv}`;
        const page = await getText(htmlUrl, { ...net(signal), retries: 1 });
        if (/ltx_document|ltx_page_main/.test(page.text)) {
          const conv = arxivHtmlToMarkdown(page.text, page.url || htmlUrl);
          if (conv.markdown.length > 3000) {
            md = conv.markdown;
            figures = conv.figures;
            textSource = 'arXiv HTML';
            if (!meta.title && conv.title) meta.title = conv.title;
          } else notes.push(`arXiv HTML not used: only ${conv.markdown.length} characters of text (probably a failed conversion)`);
        } else notes.push('arXiv HTML not used: no HTML version for this paper');
      } catch (error) {
        notes.push(`arXiv HTML not used: ${error.message}`);
      }
    }
    if (!md && pages) {
      md = pdfPagesToMarkdown(pages, { title: meta.title }).markdown;
      textSource = 'PDF text (pypdf)';
    }
    if (!md) throw new PaperError('extract', `Saved the PDF to ${pdfFile} but could not get its text. ${notes.join('; ')}`);

    // Figures: captions from the HTML or the PDF, images from arXiv HTML or embedded PDF images.
    const pdfCaptions = pages ? captionsFromPages(pages) : [];
    if (!figures.length) figures = pdfCaptions;
    else for (const f of figures) f.page = pdfCaptions.find((c) => c.label.toLowerCase() === String(f.label).toLowerCase().replace(/^fig\./, 'figure').replace(/:$/, ''))?.page;
    const imageNotes = await saveFigureImages(dir, figures, images, signal);
    notes.push(...imageNotes);
    // Embedded PDF images that no figure uses are clutter (logos, sub-plots, icons) once captions are matched.
    // Keep the leftovers only on pages of figures that still have no image (they may be its only copy).
    if (figures.some((f) => f.file)) {
      const used = new Set(figures.map((f) => f.file).filter(Boolean));
      const needPages = new Set(figures.filter((f) => f.kind !== 'table' && !f.file && f.page).map((f) => f.page));
      for (const im of images) if (!used.has(im.file) && !needPages.has(im.page)) await rm(path.join(dir, im.file), { force: true }).catch(() => {});
    }

    meta.slug = slug;
    meta.fetchedAt = now();
    meta.textSource = textSource;
    meta.pageCount = pages ? pages.length : undefined;
    meta.files = { pdf: 'paper.pdf', text: 'paper.md', meta: 'meta.json', figures: 'figures/' };
    await writeAtomic(path.join(dir, 'paper.md'), md);
    await writeAtomic(path.join(dir, 'figures.json'), `${JSON.stringify(figures, null, 2)}\n`);
    await writeMeta(workspace, slug, meta);
    const head = outline(md).slice(0, 40).join('\n');
    return {
      slug,
      dir,
      meta,
      text: [describe(slug, dir, meta), `Text from ${textSource}, ${md.length.toLocaleString('en-US')} characters${pages ? `, ${pages.length} pages` : ''}; ${figures.length} figures/tables found.`, notes.length ? `Notes: ${notes.join(' | ')}` : '', 'Outline:', head || '(no headings found; read by pages)', '', `Next: paper_read with id "${slug}" (by section, pages or search), paper_figures, paper_related.`]
        .filter(Boolean)
        .join('\n'),
    };
  }

  /** Download arXiv HTML figure images (fall back to embedded PDF images already saved by the extractor). */
  async function saveFigureImages(dir, figures, pdfImages, signal) {
    const notes = [];
    let saved = 0;
    for (const f of figures) {
      if (!f.src || saved >= 30) continue;
      if (!/^https:\/\/arxiv\.org\//.test(f.src)) continue;
      try {
        const got = await getBytes(f.src, { maxBytes: 15 * 1024 * 1024, ...net(signal), retries: 1, timeoutMs: 45_000 });
        const ext = (/\.(png|jpe?g|gif|svg|webp)$/i.exec(new URL(f.src).pathname)?.[1] || 'png').toLowerCase();
        const name = `${String(f.label || 'figure').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-+$/, '')}.${ext}`;
        await writeAtomic(path.join(dir, 'figures', name), got.data);
        f.file = `figures/${name}`;
        saved += 1;
      } catch (error) {
        notes.push(`figure ${f.label}: ${error.message}`);
      }
    }
    // Match embedded PDF images to figures on the same page when the HTML gave none.
    for (const f of figures) {
      if (f.file || f.kind === 'table' || !f.page) continue;
      const img = pdfImages.find((im) => im.page === f.page && !im.used);
      if (img) {
        img.used = true;
        f.file = img.file;
      }
    }
    return notes.slice(0, 5);
  }

  function describe(slug, dir, meta) {
    const authors = meta.authors?.length ? `${meta.authors.slice(0, 4).join(', ')}${meta.authors.length > 4 ? ' et al.' : ''}` : 'unknown authors';
    const ids = Object.entries(meta.ids || {}).map(([k, v]) => `${k}:${v}`).join(' ');
    return [`Paper "${meta.title || slug}" — ${authors} (${meta.year || '?'}${meta.venue ? `, ${meta.venue}` : ''}). ${ids}`, `id: ${slug}; folder: ${dir}`, `PDF: ${path.join(dir, 'paper.pdf')}`].join('\n');
  }

  // ---------------------------------------------------------------- read
  async function read({ id, section, pages, search, offset, max_chars } = {}, { workspace } = {}) {
    const dir = paperDir(workspace, id);
    let md;
    try {
      md = await readFile(path.join(dir, 'paper.md'), 'utf8');
    } catch {
      throw new PaperError('not-found', `No text for "${id}". Fetch it with paper_fetch first (paper_list shows the library).`);
    }
    if (!section && !pages && !search && !offset) {
      const meta = await readMeta(workspace, id).catch(() => ({}));
      const head = outline(md);
      const intro = readPart(md, { maxChars: Math.min(Number(max_chars) || 6000, 6000) });
      return { text: [`${meta.title || id}: ${md.length.toLocaleString('en-US')} characters (${meta.textSource || 'text'}). Read in parts by section, pages or search.`, 'Outline:', head.join('\n') || '(no headings)', '', 'Start of the paper:', intro.text, intro.more ? `\n[continues — offset ${intro.next}]` : ''].join('\n') };
    }
    const part = readPart(md, { section, pages, search, offset, maxChars: Math.min(Math.max(Number(max_chars) || 12_000, 1000), 30_000) });
    if (!part.text) return { text: `${part.where}.${part.headings ? `\nSections:\n${part.headings.join('\n')}` : ''}` };
    return { text: `[${id} — ${part.where}${part.total ? `, ${part.total.toLocaleString('en-US')} characters` : ''}]\n\n${part.text}${part.more ? `\n\n[continues — call again with offset ${part.next}]` : ''}` };
  }

  async function figuresOf({ id } = {}, { workspace } = {}) {
    const dir = paperDir(workspace, id);
    let figs = [];
    try {
      figs = JSON.parse(await readFile(path.join(dir, 'figures.json'), 'utf8'));
    } catch {
      throw new PaperError('not-found', `No figure list for "${id}". Fetch it with paper_fetch first.`);
    }
    const lines = figs.map((f, i) => `${i + 1}. ${f.label}${f.page ? ` (page ${f.page})` : ''}: ${String(f.caption || '').replace(/^(Figure|Fig\.|Table)\s*\d+[a-z]?\s*[:.]?\s*/i, '').slice(0, 300)}${f.file ? `\n   image: ${path.join(dir, f.file)}` : f.kind === 'table' ? '\n   (table: its rows are in paper.md)' : ''}`);
    return { text: `${figs.length} figures/tables in "${id}":\n${lines.join('\n')}\n\nShow an image with read_image, or embed it in summary.md as ![Figure N](figures/…).`, figures: figs.map((f) => ({ ...f, path: f.file ? path.join(dir, f.file) : undefined })) };
  }

  // ---------------------------------------------------------------- related
  async function related({ id, references = 10, citations = 10, check_github = true } = {}, { workspace, signal } = {}) {
    const dir = paperDir(workspace, id);
    const meta = await readMeta(workspace, id);
    const md = await readFile(path.join(dir, 'paper.md'), 'utf8').catch(() => '');
    let pagesJson = null;
    try {
      pagesJson = JSON.parse(await readFile(path.join(dir, 'pages.json'), 'utf8'));
    } catch {
      /* HTML-only */
    }
    const fullText = pagesJson ? pagesJson.pages.map((p) => p.text).join('\n') : md;
    const notes = [];
    const n = net(signal);
    let hf = null;
    if (meta.ids?.arxiv) {
      try {
        hf = await hfPaper(meta.ids.arxiv, n);
      } catch (error) {
        notes.push(`Hugging Face: ${error.message}`);
      }
    }
    const links = collectLinks({ abstract: meta.abstract || '', paperText: `${md}\n${fullText}`, firstPageText: pagesJson?.pages?.[0]?.text || '', hf });
    if (check_github) {
      // Unauthenticated GitHub allows 60 requests/hour: check the 6 most likely candidates (2 requests each).
      const pre = rankRepos(links.repos, meta).slice(0, 6);
      for (const c of pre) await enrichGithub(c, { arxivId: meta.ids?.arxiv, title: meta.title, net: n });
      for (const c of pre) {
        const i = links.repos.findIndex((r) => r.full.toLowerCase() === c.full.toLowerCase());
        if (i >= 0) links.repos[i] = c;
      }
    }
    const repos = rankRepos(links.repos, meta).filter((r) => r.lookupError !== 'not found on GitHub');
    const apiKey = await getS2Key();
    const s2ref = meta.ids?.arxiv ? `arXiv:${meta.ids.arxiv}` : meta.ids?.doi ? `DOI:${meta.ids.doi}` : meta.ids?.s2;
    let refs = [];
    let cites = [];
    if (s2ref) {
      try {
        if (references > 0) refs = await s2Links(s2ref, 'references', { limit: Math.min(references, 50), apiKey, ...n });
      } catch (error) {
        notes.push(`references: ${redact(error.message, [apiKey])}`);
      }
      try {
        if (citations > 0) cites = await s2Links(s2ref, 'citations', { limit: Math.min(citations, 50), apiKey, ...n });
      } catch (error) {
        notes.push(`citations: ${redact(error.message, [apiKey])}`);
      }
    }
    const data = { at: now(), hf, repos, project: links.project, data: links.data, other: links.other, references: refs, citations: cites, notes };
    await writeAtomic(path.join(dir, 'related.json'), `${JSON.stringify(data, null, 2)}\n`);
    const fmtPaper = (p) => `- ${p.title} (${p.year || '?'}${Number.isFinite(p.citationCount) ? `, ${p.citationCount.toLocaleString('en-US')} citations` : ''})${p.ids?.arxiv ? ` arXiv:${p.ids.arxiv}` : p.ids?.doi ? ` doi:${p.ids.doi}` : ''}`;
    const lines = [`Related material for "${meta.title || id}" (saved to ${path.join(dir, 'related.json')}):`, '', 'Code repositories (most likely official first):'];
    if (!repos.length) lines.push('- none found in the paper, its metadata or Hugging Face. Do not guess a repository; say no official code was found.');
    for (const r of repos.slice(0, 8)) lines.push(`- ${r.url}${r.stars !== undefined ? ` ★${r.stars}` : ''}${r.description ? ` — ${r.description.slice(0, 100)}` : ''} [score ${r.score}: ${r.reasons.join(', ') || 'mentioned only'}${r.lookupError ? `; ${r.lookupError}` : ''}${r.renamedTo ? `; now ${r.renamedTo}` : ''}]`);
    if (links.project.length) lines.push('', 'Project pages:', ...links.project.slice(0, 5).map((u) => `- ${u}`));
    if (links.data.length) lines.push('', 'Data and models:', ...links.data.slice(0, 8).map((u) => `- ${u}`));
    if (refs.length) lines.push('', `Most cited references (${refs.length}):`, ...refs.map(fmtPaper));
    if (cites.length) lines.push('', `Most cited papers citing it (${cites.length}):`, ...cites.map(fmtPaper));
    if (notes.length) lines.push('', `Notes: ${notes.join(' | ')}`);
    lines.push('', 'To read the code, offer append_add with the top repository URL (or do it when the user asked for code), then read its README and main model files.');
    return { text: lines.join('\n'), related: data };
  }

  async function list({ workspace } = {}) {
    const items = await listPapers(workspace);
    if (!items.length) return { text: `No papers in ${libraryRoot(workspace)} yet. Use paper_search or paper_fetch.`, papers: [] };
    const lines = items.map((p, i) => {
      const m = p.meta;
      const status = [p.hasText ? 'text' : 'no text', p.hasSummary ? 'summary' : 'no summary', p.hasRelated ? 'related' : null, p.figures ? `${p.figures} figure images` : null].filter(Boolean).join(', ');
      return `${i + 1}. ${p.slug} — ${m.title || '(untitled)'} (${m.year || '?'}) [${status}]`;
    });
    return { text: `Papers in ${libraryRoot(workspace)}:\n${lines.join('\n')}`, papers: items.map((p) => ({ slug: p.slug, title: p.meta.title, year: p.meta.year, hasSummary: p.hasSummary, hasPdf: p.hasPdf, repo: undefined })) };
  }

  return { search, fetch: fetchPaper, read, figures: figuresOf, related, list, lookup };
}
