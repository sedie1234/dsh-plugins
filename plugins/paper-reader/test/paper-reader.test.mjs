import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { makeSlug, parseArxivId, parseSource } from '../lib/ids.js';
import { extractPdf, findPython, paperDir, resolveLocalPdf } from '../lib/library.js';
import { readJsonField } from '../lib/keyfile.js';
import { redact } from '../lib/net.js';
import { collectLinks, methodNamesFrom, rankRepos, repoOf } from '../lib/related.js';
import { createPaperService } from '../lib/service.js';
import { fromOpenAlex, fromS2, mergePapers, openAlexAbstract, parseArxivFeed } from '../lib/sources.js';
import { arxivHtmlToMarkdown, captionsFromPages, extractLinks, pdfPagesToMarkdown, readPart } from '../lib/text.js';

const tmp = () => mkdtempSync(path.join(os.tmpdir(), 'paper-reader-test-'));

// ------------------------------------------------------------------ fixtures
const ARXIV_FEED = `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom" xmlns:arxiv="http://arxiv.org/schemas/atom">
<entry><id>http://arxiv.org/abs/1706.03762v7</id><title>Attention Is All
  You Need</title><summary>The dominant sequence transduction models &amp; more. Code: https://github.com/tensorflow/tensor2tensor.</summary>
<published>2017-06-12T17:57:34Z</published><arxiv:primary_category term="cs.CL"/><arxiv:doi>10.48550/arXiv.1706.03762</arxiv:doi>
<author><name>Ashish Vaswani</name></author><author><name>Noam Shazeer</name></author></entry>
<entry><id>http://arxiv.org/abs/hep-th/9901001v2</id><title>Old style</title><summary>x</summary><published>1999-01-01T00:00:00Z</published><author><name>A B</name></author></entry>
</feed>`;

const S2_PAPER = {
  paperId: '204e3073870fae3d05bcbc2f6a8e263d9b72e776',
  title: 'Attention is All you Need',
  authors: [{ name: 'Ashish Vaswani' }],
  year: 2017,
  venue: 'Neural Information Processing Systems',
  citationCount: 209775,
  externalIds: { ArXiv: '1706.03762', DOI: '10.48550/arXiv.1706.03762', CorpusId: 13756489 },
  openAccessPdf: { url: 'https://arxiv.org/pdf/1706.03762' },
  url: 'https://www.semanticscholar.org/paper/204e3073870fae3d05bcbc2f6a8e263d9b72e776',
};

const OPENALEX_WORK = {
  id: 'https://openalex.org/W2626778328',
  doi: 'https://doi.org/10.48550/arxiv.1706.03762',
  display_name: 'Attention Is All You Need',
  publication_year: 2017,
  cited_by_count: 132883,
  ids: { openalex: 'https://openalex.org/W2626778328', arxiv: 'https://arxiv.org/abs/1706.03762' },
  authorships: [{ author: { display_name: 'Ashish Vaswani' } }],
  best_oa_location: { pdf_url: 'https://arxiv.org/pdf/1706.03762', landing_page_url: 'https://arxiv.org/abs/1706.03762', license: 'cc-by' },
  open_access: { is_oa: true, oa_url: 'https://arxiv.org/abs/1706.03762' },
  abstract_inverted_index: { The: [0], dominant: [1], models: [2] },
};

const LATEXML = `<html><body><article class="ltx_document">
<h1 class="ltx_title ltx_title_document">Tiny Paper: A Test</h1>
<div class="ltx_abstract"><h6 class="ltx_title ltx_title_abstract">Abstract</h6><p class="ltx_p">We propose TinyNet. Code at <a href="https://github.com/acme/TinyNet">https://github.com/acme/TinyNet</a>.</p></div>
<section id="S1" class="ltx_section"><h2 class="ltx_title ltx_title_section">1 Introduction</h2>
<p class="ltx_p">Recurrent models compute <math alttext="h_{t}" class="ltx_Math"><mi>h</mi></math> sequentially, and kernel width <math alttext="k&lt;n" class="ltx_Math"><mi>k</mi></math> matters [<a href="#bib.bib1">1</a>].</p></section>
<section id="S2" class="ltx_section"><h2 class="ltx_title ltx_title_section">2 Method</h2>
<figure id="S2.F1" class="ltx_figure"><img src="2601.00001v1/x1.png" class="ltx_graphics"/><figcaption class="ltx_caption">Figure 1: Overview of TinyNet.</figcaption></figure>
<table class="ltx_equation ltx_eqn_table"><tr><td><math alttext="y=\\mathrm{softmax}(x)" class="ltx_Math"><mi>y</mi></math></td><td><span class="ltx_tag ltx_tag_equation">(1)</span></td></tr></table>
<figure id="S2.F2" class="ltx_figure"><object type="image/svg+xml" data="2601.00001v1/plot.svg"></object><figcaption class="ltx_caption">Figure 2: A vector plot.</figcaption></figure>
<figure id="S2.T1" class="ltx_table"><figcaption class="ltx_caption">Table 1: Results.</figcaption><table class="ltx_tabular"><tr><th>Model</th><th>Acc</th></tr><tr><td>TinyNet</td><td>91.2</td></tr></table></figure>
</section>
<section id="bib" class="ltx_bibliography"><h2 class="ltx_title ltx_title_bibliography">References</h2><ul><li class="ltx_bibitem">[1] A. Author. Old work. 2015.</li></ul></section>
</article></body></html>`;

/** A one-page PDF with the text "Hello paper 3 Method" (Helvetica), built by hand with a valid xref. */
function tinyPdf(text = 'Hello paper reader') {
  const objs = [];
  objs.push('<< /Type /Catalog /Pages 2 0 R >>');
  objs.push('<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  objs.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>');
  const stream = `BT /F1 14 Tf 30 150 Td (${text}) Tj ET`;
  objs.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  objs.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  let out = '%PDF-1.4\n';
  const offsets = [];
  objs.forEach((o, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

/** A fetch that answers from a URL → response table; records every call. */
function fakeFetch(table) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, headers: init?.headers || {} });
    for (const [pattern, reply] of table) {
      if (typeof pattern === 'string' ? url.startsWith(pattern) : pattern.test(url)) {
        const r = typeof reply === 'function' ? reply(url, init) : reply;
        const body = Buffer.isBuffer(r.body) ? r.body : typeof r.body === 'string' ? r.body : JSON.stringify(r.body);
        return new Response(body, { status: r.status || 200, headers: { 'content-type': r.type || 'application/json' } });
      }
    }
    return new Response('not found', { status: 404 });
  };
  fn.calls = calls;
  return fn;
}

// ------------------------------------------------------------------ ids
test('source parsing: arXiv, DOI, S2, OpenAlex, PDF URLs, landing pages and local paths', () => {
  assert.deepEqual(parseSource('1706.03762'), { kind: 'arxiv', id: '1706.03762', version: '' });
  assert.deepEqual(parseSource('arXiv:2501.06425v2'), { kind: 'arxiv', id: '2501.06425', version: 'v2' });
  assert.deepEqual(parseSource('https://arxiv.org/abs/1706.03762v7'), { kind: 'arxiv', id: '1706.03762', version: 'v7' });
  assert.deepEqual(parseSource('https://arxiv.org/pdf/1706.03762.pdf'), { kind: 'arxiv', id: '1706.03762', version: '' });
  assert.deepEqual(parseSource('https://arxiv.org/html/2612.22854v1'), { kind: 'arxiv', id: '2612.22854', version: 'v1' });
  assert.deepEqual(parseSource('https://arxiv.org/abs/hep-th/9901001'), { kind: 'arxiv', id: 'hep-th/9901001', version: '' });
  assert.deepEqual(parseSource('https://huggingface.co/papers/2612.22854'), { kind: 'arxiv', id: '2612.22854', version: '' });
  assert.deepEqual(parseSource('10.1162/neco.1997.9.8.1735'), { kind: 'doi', doi: '10.1162/neco.1997.9.8.1735' });
  assert.deepEqual(parseSource('https://doi.org/10.1109/ICASSP.2015.7178964'), { kind: 'doi', doi: '10.1109/ICASSP.2015.7178964' });
  assert.deepEqual(parseSource('doi:10.48550/arXiv.1706.03762'), { kind: 'arxiv', id: '1706.03762', version: '' });
  assert.deepEqual(parseSource('204e3073870fae3d05bcbc2f6a8e263d9b72e776'), { kind: 's2', id: '204e3073870fae3d05bcbc2f6a8e263d9b72e776' });
  assert.deepEqual(parseSource('https://www.semanticscholar.org/paper/Attention-is-All-you-Need-Vaswani/204e3073870fae3d05bcbc2f6a8e263d9b72e776'), { kind: 's2', id: '204e3073870fae3d05bcbc2f6a8e263d9b72e776' });
  assert.deepEqual(parseSource('CorpusId:13756489'), { kind: 's2corpus', id: '13756489' });
  assert.deepEqual(parseSource('https://openalex.org/W2626778328'), { kind: 'openalex', id: 'W2626778328' });
  assert.deepEqual(parseSource('W2626778328'), { kind: 'openalex', id: 'W2626778328' });
  assert.deepEqual(parseSource('https://openreview.net/forum?id=abc123'), { kind: 'pdf-url', url: 'https://openreview.net/pdf?id=abc123' });
  assert.deepEqual(parseSource('https://example.org/files/paper.pdf'), { kind: 'pdf-url', url: 'https://example.org/files/paper.pdf' });
  assert.deepEqual(parseSource('https://proceedings.neurips.cc/paper/2017/hash/abc-Abstract.html'), { kind: 'url', url: 'https://proceedings.neurips.cc/paper/2017/hash/abc-Abstract.html' });
  assert.deepEqual(parseSource('C:\\papers\\my paper.pdf'), { kind: 'local', path: 'C:\\papers\\my paper.pdf' });
  assert.deepEqual(parseSource('papers/x.pdf'), { kind: 'local', path: 'papers/x.pdf' });
  assert.throws(() => parseSource(''), /arXiv id/);
  assert.throws(() => parseSource('https://user:pw@example.org/a.pdf'), /user name or password/);
  assert.equal(parseArxivId('not-an-id'), null);
});

test('slugs: author+year+title words, non-Latin titles fall back to the file name or a hash', () => {
  assert.equal(makeSlug({ title: 'Attention Is All You Need', authors: ['Ashish Vaswani'], year: 2017 }), 'vaswani2017-attention-all-you-need');
  assert.equal(makeSlug({ title: '한글 선택 테스트 문서', fallback: 'ko-select-test' }), 'ko-select-test');
  assert.match(makeSlug({ title: '한글 선택 테스트 문서' }), /^paper-[a-z0-9]+$/);
  assert.equal(makeSlug({ arxivId: '1706.03762' }), 'arxiv-1706.03762');
  assert.ok(makeSlug({ title: 'x'.repeat(300) }).length <= 64);
});

// ------------------------------------------------------------------ sources
test('arXiv feed, Semantic Scholar and OpenAlex records parse and merge across sources', () => {
  const ax = parseArxivFeed(ARXIV_FEED);
  assert.equal(ax.length, 2);
  assert.equal(ax[0].title, 'Attention Is All You Need');
  assert.deepEqual(ax[0].authors, ['Ashish Vaswani', 'Noam Shazeer']);
  assert.equal(ax[0].ids.arxiv, '1706.03762');
  assert.equal(ax[0].ids.doi, '10.48550/arXiv.1706.03762');
  assert.equal(ax[0].openAccessPdf, 'https://arxiv.org/pdf/1706.03762v7');
  assert.match(ax[0].abstract, /models & more/);
  assert.equal(ax[1].ids.arxiv, 'hep-th/9901001');

  const s2 = fromS2(S2_PAPER);
  assert.equal(s2.ids.arxiv, '1706.03762');
  assert.equal(s2.citationCount, 209775);
  const oa = fromOpenAlex(OPENALEX_WORK);
  assert.equal(oa.ids.arxiv, '1706.03762');
  assert.equal(oa.ids.openalex, 'W2626778328');
  assert.equal(oa.abstract, 'The dominant models');
  assert.equal(oa.openAccessPdf, 'https://arxiv.org/pdf/1706.03762');
  assert.equal(openAlexAbstract(null), undefined);

  const merged = mergePapers([[s2], ax, [oa]]);
  assert.equal(merged.length, 2, 'the same paper from three sources becomes one record');
  assert.deepEqual(merged[0].sources.sort(), ['arxiv', 'openalex', 'semantic-scholar']);
  assert.equal(merged[0].citationCount, 209775);
  assert.equal(merged[0].ids.openalex, 'W2626778328');
});

test('search falls back to the other sources when one is rate-limited, and never shows the S2 key', async () => {
  const key = 'S2-SECRET-KEY-123456';
  const fetchImpl = fakeFetch([
    ['https://api.semanticscholar.org/', (url, init) => ({ status: init.headers['x-api-key'] === key ? 429 : 500, body: { message: `rate limited for ${key}` } })],
    ['https://export.arxiv.org/api/query', { body: ARXIV_FEED, type: 'application/atom+xml' }],
    ['https://api.openalex.org/works', { body: { results: [OPENALEX_WORK] } }],
  ]);
  const svc = createPaperService({ fetchImpl, getS2Key: async () => key });
  const r = await svc.search({ query: '"Attention Is All You Need"', limit: 5 });
  assert.match(r.text, /^1\. Attention Is All You Need/);
  assert.match(r.text, /semantic-scholar: failed/);
  assert.ok(!r.text.includes(key), 'the key must not appear in the result');
  assert.ok(fetchImpl.calls.some((c) => c.headers['x-api-key'] === key), 'the key is sent as a header');
  assert.ok(!fetchImpl.calls.some((c) => c.url.includes(key)), 'the key is never in a URL');
});

// ------------------------------------------------------------------ text
test('arXiv HTML becomes Markdown with headings, LaTeX (including <), figures, tables and references', () => {
  const r = arxivHtmlToMarkdown(LATEXML, 'https://arxiv.org/html/2601.00001v1');
  assert.equal(r.title, 'Tiny Paper: A Test');
  assert.match(r.markdown, /^# Tiny Paper: A Test/);
  assert.match(r.markdown, /## Abstract\n\nWe propose TinyNet/);
  assert.match(r.markdown, /## 1 Introduction/);
  assert.match(r.markdown, /\$h_\{t\}\$/);
  assert.match(r.markdown, /\$k<n\$/, 'math with < survives tag stripping');
  assert.match(r.markdown, /\$\$y=\\mathrm\{softmax\}\(x\)\$\$ {2}\(1\)/);
  assert.match(r.markdown, /\| TinyNet \| 91\.2 \|/);
  assert.match(r.markdown, /## References\n\n\[1\] A\. Author\. Old work\. 2015\./);
  const fig = r.figures.find((f) => f.kind === 'figure');
  assert.equal(fig.label, 'Figure 1');
  assert.equal(fig.src, 'https://arxiv.org/html/2601.00001v1/x1.png', 'image paths resolve against the page URL');
  assert.equal(r.figures.find((f) => f.kind === 'table').label, 'Table 1');
  assert.equal(r.figures.find((f) => f.label === 'Figure 2').src, 'https://arxiv.org/html/2601.00001v1/plot.svg', 'vector figures in <object data> are found');
});

test('PDF pages: page markers, guessed headings, captions, links and reading in parts', () => {
  const pages = [
    { n: 1, text: 'Tiny Paper\nAbstract\nWe propose TinyNet. Code: https://github.com/acme/TinyNet.\n1   Introduction\nRecurrent models are slow.' },
    { n: 2, text: '3.1   Encoder Stack\nThe encoder has N = 6 layers.\nFigure 2: The model architecture of\nTinyNet with two stacks.\nTable 1: BLEU scores.' },
  ];
  const { markdown } = pdfPagesToMarkdown(pages, { title: 'Tiny Paper' });
  assert.match(markdown, /<!-- page 1 -->/);
  assert.match(markdown, /## 1 Introduction/);
  assert.match(markdown, /### 3\.1 Encoder Stack/);
  const caps = captionsFromPages(pages);
  assert.deepEqual(caps.map((c) => [c.label, c.page]), [['Figure 2', 2], ['Table 1', 2]]);
  assert.match(caps[0].caption, /TinyNet with two stacks/);
  assert.deepEqual(extractLinks('see github.com/acme/TinyNet, and https://x.org/a.'), ['https://x.org/a', 'https://github.com/acme/TinyNet']);
  assert.match(readPart(markdown, { pages: '2' }).text, /Encoder Stack/);
  assert.equal(readPart(markdown, { pages: '9' }).text, '');
  assert.match(readPart(markdown, { section: 'introduction' }).text, /Recurrent models are slow/);
  assert.match(readPart(markdown, { search: 'N = 6' }).where, /1 passage/);
  const cut = readPart('a'.repeat(5000), { maxChars: 1000 });
  assert.equal(cut.text.length, 1000);
  assert.equal(cut.next, 1000);
  assert.ok(readPart(markdown, { section: 'nope' }).headings.length > 0, 'a missing section lists the headings');
});

// ------------------------------------------------------------------ related
test('repository ranking puts the official repo first and pushes generic libraries down', () => {
  assert.deepEqual(repoOf('https://github.com/acme/TinyNet.git'), { host: 'github.com', owner: 'acme', name: 'TinyNet', full: 'acme/TinyNet', url: 'https://github.com/acme/TinyNet' });
  assert.equal(repoOf('https://github.com/topics/nlp'), null);
  assert.equal(repoOf('https://example.org/acme/x'), null);
  const paper = { title: 'TinyNet: Small Networks Win', authors: ['Jane Doe'], abstract: 'We propose TinyNet.', ids: { arxiv: '2601.00001' } };
  assert.ok(methodNamesFrom(paper.title, paper.abstract).includes('TinyNet'));
  const links = collectLinks({
    abstract: '',
    paperText: 'We build on https://github.com/pytorch/pytorch and https://github.com/huggingface/transformers. Code: https://github.com/janedoe/tinynet-code',
    firstPageText: '',
    hf: { githubRepo: 'https://github.com/acme/TinyNet', projectPage: 'https://acme.github.io/tinynet' },
  });
  assert.deepEqual(links.project, ['https://acme.github.io/tinynet']);
  const ranked = rankRepos(links.repos, paper);
  assert.equal(ranked[0].full, 'acme/TinyNet', 'Hugging Face + method name wins');
  assert.equal(ranked[1].full, 'janedoe/tinynet-code', 'author-owned repo next');
  assert.ok(ranked.at(-1).reasons.some((r) => /general library/.test(r)));
  // README citing the arXiv id lifts an otherwise plain link above a library.
  const lifted = rankRepos([{ ...repoOf('https://github.com/x/y'), inPaper: true, mentionsArxiv: true }, { ...repoOf('https://github.com/pytorch/pytorch'), inPaper: true }], paper);
  assert.equal(lifted[0].full, 'x/y');
});

// ------------------------------------------------------------------ library and files
test('paper ids and local paths are confined: no traversal, only existing PDF files', () => {
  const ws = tmp();
  try {
    assert.equal(paperDir(ws, 'vaswani2017-attention'), path.join(ws, 'papers', 'vaswani2017-attention'));
    for (const bad of ['../x', '..', 'a/b', 'a\\b', '', 'C:\\x', '.hidden']) assert.throws(() => paperDir(ws, bad), /Not a paper id/, bad);
    writeFileSync(path.join(ws, 'a.pdf'), tinyPdf());
    writeFileSync(path.join(ws, 'notes.txt'), 'x');
    assert.equal(resolveLocalPdf('a.pdf', ws), path.join(ws, 'a.pdf'));
    assert.throws(() => resolveLocalPdf('notes.txt', ws), /Only PDF files/);
    assert.throws(() => resolveLocalPdf('missing.pdf', ws), /File not found/);
    assert.throws(() => resolveLocalPdf(ws, ws), /Not a file/);
  } finally {
    rmSync(ws, { recursive: true, force: true });
  }
});

test('key import reads one JSON field; redaction hides keys in text', async () => {
  const dir = tmp();
  try {
    const f = path.join(dir, 'keys.json');
    writeFileSync(f, '\uFEFF{"semantic_scholar": {"api_key": "abcdef123456"}, "other": 1}');
    assert.equal((await readJsonField(f, 'semantic_scholar.api_key')).value, 'abcdef123456');
    assert.equal((await readJsonField(f, '/semantic_scholar/api_key')).value, 'abcdef123456');
    await assert.rejects(readJsonField(f, 'missing.key'), /Nothing at "missing.key"/);
    await assert.rejects(readJsonField(f, 'other'), /not text/);
    assert.equal(redact('bad key abcdef123456 x-api-key: zzz', ['abcdef123456']), 'bad key [redacted] x-api-key: [redacted]');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('fetch an arXiv paper end to end with a fake network: PDF, meta, Markdown from HTML, figure image, reuse', async () => {
  const ws = tmp();
  try {
    const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a5b30000000049454e44ae426082', 'hex');
    const fetchImpl = fakeFetch([
      ['https://export.arxiv.org/api/query?id_list=2601.00001', { body: ARXIV_FEED.replace(/1706\.03762/g, '2601.00001').replace(/<entry><id>http:\/\/arxiv\.org\/abs\/hep-th[\s\S]*?<\/entry>/, ''), type: 'application/atom+xml' }],
      ['https://api.semanticscholar.org/', { status: 404, body: { error: 'not found' } }],
      ['https://arxiv.org/pdf/2601.00001', { body: tinyPdf(), type: 'application/pdf' }],
      ['https://arxiv.org/html/2601.00001v1/x1.png', { body: png, type: 'image/png' }],
      ['https://arxiv.org/html/2601.00001', { body: LATEXML.replace('</section>', '<p class="ltx_p">' + 'Long method text. '.repeat(250) + '</p></section>'), type: 'text/html' }],
    ]);
    // The extractor is faked so this test does not need Python; the next test runs the real one.
    const extract = async (_pdf, outDir) => {
      const data = { pages: [{ n: 1, text: 'Figure 1: Overview of TinyNet.' }], images: [], info: {} };
      mkdirSync(outDir, { recursive: true });
      writeFileSync(path.join(outDir, 'pages.json'), JSON.stringify(data));
      return data;
    };
    const svc = createPaperService({ fetchImpl, extract });
    const r = await svc.fetch({ source: 'https://arxiv.org/abs/2601.00001' }, { workspace: ws });
    assert.match(r.text, /Text from arXiv HTML/);
    const dir = path.join(ws, 'papers', r.slug);
    for (const f of ['paper.pdf', 'paper.md', 'meta.json', 'figures.json']) assert.ok(existsSync(path.join(dir, f)), f);
    assert.equal(readFileSync(path.join(dir, 'paper.pdf')).subarray(0, 5).toString(), '%PDF-');
    const meta = JSON.parse(readFileSync(path.join(dir, 'meta.json'), 'utf8'));
    assert.equal(meta.ids.arxiv, '2601.00001');
    assert.equal(meta.textSource, 'arXiv HTML');
    const figs = await svc.figures({ id: r.slug }, { workspace: ws });
    assert.match(figs.text, /Figure 1 \(page 1\): Overview of TinyNet/);
    assert.ok(existsSync(path.join(dir, 'figures', 'figure-1.png')), 'the HTML figure image is saved');
    const again = await svc.fetch({ source: '2601.00001' }, { workspace: ws });
    assert.equal(again.slug, r.slug);
    assert.match(again.text, /Already in the library/);
    const list = await svc.list({ workspace: ws });
    assert.match(list.text, new RegExp(`1\\. ${r.slug}`));
  } finally {
    rmSync(ws, { recursive: true, force: true });
  }
});

test('fetch refuses a non-PDF download and a paper without open access, with a clear reason', async () => {
  const ws = tmp();
  try {
    const fetchImpl = fakeFetch([
      ['https://example.org/paywalled.pdf', { body: '<html>login</html>', type: 'text/html' }],
      ['https://api.semanticscholar.org/', { body: { ...S2_PAPER, externalIds: { DOI: '10.1234/xyz' }, openAccessPdf: null } }],
      ['https://api.openalex.org/', { body: { ...OPENALEX_WORK, ids: {}, doi: 'https://doi.org/10.1234/xyz', best_oa_location: null, open_access: { is_oa: false } } }],
    ]);
    const svc = createPaperService({ fetchImpl, extract: async () => ({ pages: [], images: [] }) });
    await assert.rejects(svc.fetch({ source: 'https://example.org/paywalled.pdf' }, { workspace: ws }), /did not return a PDF/);
    await assert.rejects(svc.fetch({ source: '10.1234/xyz' }, { workspace: ws }), /no open-access PDF/);
  } finally {
    rmSync(ws, { recursive: true, force: true });
  }
});

test('the real pypdf extractor reads a local PDF (skipped when Python is missing)', async (t) => {
  const py = findPython();
  if (!existsSync(py) && !['python', 'python3'].includes(py)) return t.skip('no Python');
  const dir = tmp();
  try {
    const pdf = path.join(dir, 'tiny.pdf');
    writeFileSync(pdf, tinyPdf('Hello paper reader'));
    let out;
    try {
      out = await extractPdf(pdf, path.join(dir, 'out'), { images: true });
    } catch (error) {
      if (/not found|pypdf is not installed/.test(error.message)) return t.skip(error.message);
      throw error;
    }
    assert.equal(out.pages.length, 1);
    assert.match(out.pages[0].text, /Hello paper reader/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
