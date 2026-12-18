/**
 * Turn a paper into Markdown that can be read in parts.
 * - arXiv HTML (LaTeXML): sections and headings, paragraphs, math as $LaTeX$ from alttext,
 *   figures with captions and image URLs, tables as rows, references.
 * - PDF text (per page from pypdf): headings guessed from numbered section lines, page markers kept.
 */

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', times: '×', middot: '·' };
export function decodeEntities(s) {
  return String(s || '')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => (ENTITIES[n.toLowerCase()] !== undefined ? ENTITIES[n.toLowerCase()] : m));
}

const attr = (tagText, name) => {
  const m = tagText.match(new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i'));
  return m ? decodeEntities(m[2] ?? m[3] ?? '') : '';
};

/** Inline HTML → text: math becomes $alttext$, citations kept as text, tags dropped. */
function inlineText(html) {
  let s = String(html || '');
  // `<` and `>` inside LaTeX (k<n) must survive the tag stripping below: park them as private-use characters.
  s = s.replace(/<math\b([^>]*)>[\s\S]*?<\/math>/gi, (_, a) => {
    const tex = attr(`<math ${a}>`, 'alttext').replace(/</g, '\uE000').replace(/>/g, '\uE001');
    return tex ? ` $${tex}$ ` : ' ';
  });
  s = s.replace(/<(script|style|button|nav|annotation|annotation-xml)\b[\s\S]*?<\/\1>/gi, ' ');
  s = s.replace(/<br\s*\/?>/gi, '\n');
  s = s.replace(/<sup\b[^>]*>([\s\S]*?)<\/sup>/gi, '^$1');
  s = s.replace(/<a\b[^>]*href="([^"#][^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (_, href, text) => {
    const t = inlineText(text).trim();
    return /^https?:/.test(href) && !t.includes(href) && !/^\[?\d+\]?$/.test(t) ? `${t} (${decodeEntities(href)})` : t;
  });
  s = s.replace(/<[^>]+>/g, ' ');
  return decodeEntities(s).replace(/\uE000/g, '<').replace(/\uE001/g, '>').replace(/[ \t\u00a0]+/g, ' ').replace(/ *\n */g, '\n').trim();
}

/**
 * Convert an arXiv HTML (LaTeXML) page to Markdown.
 * @returns {{ markdown: string, title: string, figures: Array<{id, label, caption, src}>, sections: string[] }}
 */
export function arxivHtmlToMarkdown(html, baseUrl) {
  const src = String(html || '');
  const articleStart = src.search(/<article\b/i);
  const body = articleStart >= 0 ? src.slice(articleStart, src.search(/<\/article>/i) > 0 ? src.search(/<\/article>/i) : undefined) : src;
  const out = [];
  const figures = [];
  const sections = [];
  const titleM = body.match(/<h1\b[^>]*ltx_title_document[^>]*>([\s\S]*?)<\/h1>/i);
  const title = titleM ? inlineText(titleM[1]) : '';
  if (title) out.push(`# ${title}`, '');

  const abs = body.match(/<div\b[^>]*class="[^"]*ltx_abstract[^"]*"[^>]*>([\s\S]*?)<\/div>\s*(?=<(?:section|div)\b)/i);
  if (abs) {
    const absText = inlineText(abs[1].replace(/<h6\b[\s\S]*?<\/h6>/i, ''));
    if (absText) out.push('## Abstract', '', absText, '');
  }

  // Walk the article in document order over the blocks we care about.
  const re = /<(h[2-6])\b([^>]*)>([\s\S]*?)<\/\1>|<figure\b([^>]*)>([\s\S]*?)<\/figure>|<p\b([^>]*)>([\s\S]*?)<\/p>|<table\b([^>]*class="[^"]*ltx_equation[^"]*"[^>]*)>([\s\S]*?)<\/table>|<li\b([^>]*class="[^"]*ltx_bibitem[^"]*"[^>]*)>([\s\S]*?)<\/li>/gi;
  let m;
  let inBib = false;
  let bibN = 0;
  const seenFigure = new Set();
  const absEnd = abs ? body.indexOf(abs[0]) + abs[0].length : 0;
  while ((m = re.exec(body))) {
    if (m.index < absEnd) continue;
    if (m[1]) {
      const level = Number(m[1][1]);
      const text = inlineText(m[3]).replace(/\s+/g, ' ');
      if (!text || /ltx_title_abstract/.test(m[2])) continue;
      inBib = /^references$|^bibliography$/i.test(text.replace(/^\d+\s*/, ''));
      sections.push(text);
      out.push('', `${'#'.repeat(Math.min(level, 4))} ${text}`, '');
    } else if (m[5] !== undefined) {
      const id = attr(`<figure ${m[4]}>`, 'id');
      if (seenFigure.has(id)) continue;
      seenFigure.add(id);
      const capM = m[5].match(/<figcaption\b[^>]*>([\s\S]*?)<\/figcaption>/i);
      const caption = capM ? inlineText(capM[1]) : '';
      // Raster figures come as <img src>, vector figures as <object data="….svg"> or <embed src>.
      const img = m[5].match(/<img\b[^>]*>/i);
      const obj = m[5].match(/<(?:object|embed)\b[^>]*>/i);
      const imgSrc = img ? attr(img[0], 'src') : obj ? attr(obj[0], 'data') || attr(obj[0], 'src') : '';
      const isTable = /ltx_table/.test(m[4]);
      // LaTeXML image paths are relative to the page URL itself (…/html/<id>v<n>), not a folder under it.
      const abs2 = imgSrc && baseUrl ? new URL(imgSrc, baseUrl.replace(/\/+$/, '')).href : imgSrc;
      const label = (caption.match(/^(Figure|Fig\.|Table)\s*\d+[a-z]?/i) || [isTable ? 'Table' : 'Figure'])[0];
      if (isTable) {
        const rows = [...m[5].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map((r) => [...r[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((c) => inlineText(c[1]).replace(/\|/g, '\\|').replace(/\s+/g, ' ')));
        out.push('', `**${caption || label}**`, '');
        if (rows.length) {
          const width = Math.max(...rows.map((r) => r.length));
          const pad = (r) => [...r, ...Array(width - r.length).fill('')];
          out.push(`| ${pad(rows[0]).join(' | ')} |`, `|${' --- |'.repeat(width)}`);
          for (const r of rows.slice(1)) out.push(`| ${pad(r).join(' | ')} |`);
        }
        out.push('');
        figures.push({ id, label, caption, src: abs2 || undefined, kind: 'table' });
      } else {
        figures.push({ id, label, caption, src: abs2 || undefined, kind: 'figure' });
        out.push('', `> **${label}** ${caption.replace(/^(Figure|Fig\.)\s*\d+[a-z]?\s*[:.]?\s*/i, '')}${abs2 ? `\n> (image: ${abs2})` : ''}`, '');
      }
    } else if (m[7] !== undefined) {
      if (inBib) continue;
      // Skip paragraphs inside figures (handled above) and captions.
      const before = body.lastIndexOf('<figure', m.index);
      const beforeEnd = body.lastIndexOf('</figure>', m.index);
      if (before > beforeEnd) continue;
      const text = inlineText(m[7]);
      if (text) out.push(text, '');
    } else if (m[9] !== undefined) {
      const tex = [...m[9].matchAll(/<math\b([^>]*)>/gi)].map((x) => attr(`<math ${x[1]}>`, 'alttext')).filter(Boolean);
      const num = inlineText((m[9].match(/<span\b[^>]*ltx_tag_equation[^>]*>([\s\S]*?)<\/span>/i) || [])[1] || '');
      if (tex.length) out.push('', `$$${tex.join(' ')}$$${num ? `  ${num}` : ''}`, '');
    } else if (m[11] !== undefined) {
      if (!inBib) {
        inBib = true;
        out.push('', '## References', '');
      }
      bibN += 1;
      const text = inlineText(m[11]).replace(/^\[?\d+\]?\s*/, '');
      if (text) out.push(`[${bibN}] ${text}`);
    }
  }
  const markdown = out
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return { markdown: `${markdown}\n`, title, figures, sections };
}

const SECTION_LINE = /^\s*((?:\d+(?:\.\d+){0,2}\.?)|[A-Z]\.?(?:\d+(?:\.\d+)?)?)\s{1,6}([A-Z][^\n]{1,80})$/;
const NAMED_SECTION = /^\s*(Abstract|Introduction|Related Work|Background|Method(?:s|ology)?|Approach|Model|Experiments?|Results|Evaluation|Discussion|Conclusions?|Limitations|Acknowledg(?:e)?ments?|References|Bibliography|Appendix(?:\s+[A-Z])?)\s*$/i;

/** PDF pages → Markdown with page markers and guessed section headings. */
export function pdfPagesToMarkdown(pages, { title } = {}) {
  const out = [];
  if (title) out.push(`# ${title}`, '');
  const sections = [];
  for (const page of pages) {
    out.push(`<!-- page ${page.n} -->`);
    const lines = String(page.text || '').split('\n');
    for (const raw of lines) {
      const line = raw.replace(/\s{2,}/g, (s) => (s.length >= 4 ? '  ' : ' ')).trimEnd();
      const t = line.trim();
      if (!t) {
        out.push('');
        continue;
      }
      const numbered = t.match(SECTION_LINE);
      if ((numbered && t.length < 90 && !/[.,;:]$/.test(t) && !/\d{3,}/.test(numbered[2])) || NAMED_SECTION.test(t)) {
        const depth = numbered ? (numbered[1].replace(/\.$/, '').split('.').length) : 1;
        sections.push(t.replace(/\s+/g, ' '));
        out.push('', `${'#'.repeat(Math.min(depth + 1, 4))} ${t.replace(/\s+/g, ' ')}`, '');
        continue;
      }
      out.push(line);
    }
    out.push('');
  }
  const markdown = out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return { markdown: `${markdown}\n`, sections };
}

/** Find figure and table captions in PDF text: "Figure 3: ..." / "Table 2. ..." with their page. */
export function captionsFromPages(pages) {
  const found = [];
  const seen = new Set();
  for (const page of pages) {
    const lines = String(page.text || '').split('\n');
    for (let i = 0; i < lines.length; i++) {
      const t = lines[i].trim();
      const m = t.match(/^(Figure|Fig\.|Table)\s*(\d+)\s*[:.|]\s*(.+)$/i);
      if (!m) continue;
      const label = `${/^t/i.test(m[1]) ? 'Table' : 'Figure'} ${m[2]}`;
      if (seen.has(label)) continue;
      seen.add(label);
      let caption = m[3].trim();
      for (let j = i + 1; j < Math.min(i + 4, lines.length) && caption.length < 400; j++) {
        const next = lines[j].trim();
        if (!next || /^(Figure|Fig\.|Table)\s*\d+/i.test(next)) break;
        caption += ` ${next}`;
      }
      found.push({ label, caption: caption.replace(/\s+/g, ' '), page: page.n, kind: /^t/i.test(m[1]) ? 'table' : 'figure' });
    }
  }
  return found;
}

/** Links that point at code, data or project pages, from any text. */
export function extractLinks(text) {
  const urls = new Set();
  const re = /https?:\/\/[^\s<>()"'\]\[]+/gi;
  let m;
  const s = String(text || '').replace(/-\n(?=[a-z])/g, '').replace(/(\/)\n/g, '$1');
  while ((m = re.exec(s))) {
    const u = m[0].replace(/[.,;:)\]}>]+$/, '');
    urls.add(u);
  }
  // "github.com/x/y" without a scheme is common in PDFs.
  const bare = /(?<![\w/.])((?:github\.com|gitlab\.com|huggingface\.co)\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)/gi;
  while ((m = bare.exec(s))) urls.add(`https://${m[1].replace(/[.,;:)]+$/, '')}`);
  return [...urls];
}

/**
 * Read part of a Markdown paper: a section by (part of) its heading, a page range (PDF markers), or
 * the passages around a search term. Long results are cut at `maxChars` with a note where to continue.
 */
export function readPart(markdown, { section, pages, search, offset = 0, maxChars = 12_000 } = {}) {
  const md = String(markdown || '');
  let text = md;
  let where = 'whole paper';
  if (section) {
    const lines = md.split('\n');
    const want = String(section).toLowerCase().trim();
    let start = -1;
    let level = 0;
    for (let i = 0; i < lines.length; i++) {
      const h = lines[i].match(/^(#{1,6})\s+(.*)$/);
      if (!h) continue;
      if (start < 0 && h[2].toLowerCase().includes(want)) {
        start = i;
        level = h[1].length;
      } else if (start >= 0 && h[1].length <= level) {
        text = lines.slice(start, i).join('\n');
        where = `section "${h[2] ? lines[start].replace(/^#+\s*/, '') : section}"`;
        break;
      }
    }
    if (start < 0) {
      const heads = lines.filter((l) => /^#{1,4}\s/.test(l)).map((l) => l.replace(/^#+\s*/, ''));
      return { text: '', where: `no section matching "${section}"`, more: false, headings: heads.slice(0, 80) };
    }
    if (where === 'whole paper') {
      text = lines.slice(start).join('\n');
      where = `section "${lines[start].replace(/^#+\s*/, '')}"`;
    }
  } else if (pages) {
    const m = String(pages).match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!m) return { text: '', where: `bad page range "${pages}" (use 3 or 3-5)`, more: false };
    const a = Number(m[1]);
    const b = Number(m[2] || m[1]);
    const parts = md.split(/(?=<!-- page \d+ -->)/);
    const picked = parts.filter((p) => {
      const n = Number((p.match(/^<!-- page (\d+) -->/) || [])[1]);
      return n >= a && n <= b;
    });
    if (!picked.length) return { text: '', where: `pages ${pages} not found (page markers exist only for PDF-extracted text)`, more: false };
    text = picked.join('');
    where = `pages ${a}${b !== a ? `-${b}` : ''}`;
  } else if (search) {
    const needle = String(search).toLowerCase();
    const paras = md.split(/\n{2,}/);
    const hits = [];
    paras.forEach((p, i) => {
      if (p.toLowerCase().includes(needle)) hits.push(i);
    });
    if (!hits.length) return { text: '', where: `no passage contains "${search}"`, more: false };
    const keep = new Set();
    for (const i of hits.slice(0, 30)) for (const j of [i - 1, i, i + 1]) if (j >= 0 && j < paras.length) keep.add(j);
    text = [...keep].sort((x, y) => x - y).map((i) => paras[i]).join('\n\n');
    where = `${hits.length} passage(s) containing "${search}"`;
  }
  const start = Math.max(0, Number(offset) || 0);
  const slice = text.slice(start, start + maxChars);
  const more = start + maxChars < text.length;
  return { text: slice, where, more, next: more ? start + maxChars : undefined, total: text.length };
}

/** Outline (headings) of a Markdown paper. */
export function outline(markdown) {
  return String(markdown || '')
    .split('\n')
    .filter((l) => /^#{1,4}\s/.test(l))
    .map((l) => `${'  '.repeat(l.match(/^#+/)[0].length - 1)}${l.replace(/^#+\s*/, '')}`);
}
