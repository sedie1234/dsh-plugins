import { extractLinks } from './text.js';
import { getJson } from './net.js';

const CODE_HOSTS = /^(github\.com|gitlab\.com|bitbucket\.org|codeberg\.org)$/i;
const DATA_HOSTS = /^(huggingface\.co|zenodo\.org|kaggle\.com|paperswithcode\.com|figshare\.com|osf\.io)$/i;
/** Repositories that papers cite as tools rather than as their own code. */
const GENERIC_REPOS = new Set(
  [
    'pytorch/pytorch',
    'tensorflow/tensorflow',
    'huggingface/transformers',
    'huggingface/datasets',
    'huggingface/diffusers',
    'facebookresearch/fairseq',
    'google/jax',
    'jax-ml/jax',
    'numpy/numpy',
    'scikit-learn/scikit-learn',
    'openai/gym',
    'nvidia/apex',
    'nvidia/megatron-lm',
    'microsoft/deepspeed',
    'vllm-project/vllm',
    'ggerganov/llama.cpp',
    'pytorch/fairseq',
    'mlfoundations/open_clip',
    'openai/clip',
  ].map((s) => s.toLowerCase()),
);

/** Normalise a code URL to https://host/owner/repo, or null. */
export function repoOf(url) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  if (!CODE_HOSTS.test(host)) return null;
  const parts = u.pathname.split('/').filter(Boolean);
  if (parts.length < 2) return null;
  const owner = parts[0];
  const name = parts[1].replace(/\.git$/i, '');
  if (!/^[A-Za-z0-9_.-]+$/.test(owner) || !/^[A-Za-z0-9_.-]+$/.test(name)) return null;
  if (['orgs', 'topics', 'features', 'about', 'sponsors', 'marketplace', 'settings', 'login'].includes(owner.toLowerCase())) return null;
  return { host, owner, name, full: `${owner}/${name}`, url: `https://${host}/${owner}/${name}` };
}

const words = (s) =>
  String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter((w) => w.length > 2);

/**
 * Score a code repository candidate. Higher is more likely the paper's official code.
 * Evidence: Hugging Face's paper → repo link, a link in the abstract (strong) or paper body, the repo
 * named after the paper or method, an author's name in the owner, and the repo README/description
 * mentioning the arXiv id or the title. Popular framework repos cited as tools are pushed down.
 */
export function scoreRepo(cand, { title, authors = [], arxivId, methodNames = [] } = {}) {
  const reasons = [];
  let score = 0;
  const full = cand.full.toLowerCase();
  if (cand.fromHf) {
    score += 60;
    reasons.push('listed by Hugging Face for this paper');
  }
  if (cand.inAbstract) {
    score += 50;
    reasons.push('linked in the abstract');
  } else if (cand.inPaper) {
    score += 30;
    reasons.push(cand.firstPage ? 'linked on the first page' : 'linked in the paper');
    if (cand.firstPage) score += 10;
  }
  if (cand.fromMetadata) {
    score += 20;
    reasons.push('in paper metadata');
  }
  const repoWords = new Set(words(cand.name));
  const titleWords = words(title);
  const methods = methodNames.map((m) => m.toLowerCase()).filter(Boolean);
  if (methods.some((m) => cand.name.toLowerCase().replace(/[-_]/g, '').includes(m.replace(/[-_\s]/g, '')))) {
    score += 25;
    reasons.push('named after the method');
  } else if (titleWords.filter((w) => repoWords.has(w)).length >= 2) {
    score += 15;
    reasons.push('name shares title words');
  }
  const owner = cand.owner.toLowerCase();
  const surnames = authors.map((a) => String(a).split(/\s+/).pop().toLowerCase()).filter((s) => s.length > 2);
  if (surnames.some((s) => owner.includes(s))) {
    score += 15;
    reasons.push('owner matches an author');
  }
  if (cand.mentionsArxiv) {
    score += 25;
    reasons.push('README/description cites the arXiv id');
  } else if (cand.mentionsTitle) {
    score += 15;
    reasons.push('README/description names the paper');
  }
  if (GENERIC_REPOS.has(full)) {
    score -= 60;
    reasons.push('general library (probably cited as a tool)');
  }
  if (cand.archived) reasons.push('archived');
  if (arxivId && full.includes(String(arxivId).replace('.', ''))) score += 5;
  return { score, reasons };
}

/** Guess method or system names from the title: "PEAR-Go: Learning to…" → PEAR-Go; capitalised acronyms. */
export function methodNamesFrom(title, abstract = '') {
  const names = new Set();
  const t = String(title || '');
  const colon = t.match(/^([^:]{2,40}):/);
  if (colon) names.add(colon[1].trim());
  const re = /\b([A-Z][A-Za-z0-9]*[A-Z0-9][A-Za-z0-9-]*)\b/g;
  let m;
  const pool = `${t} ${String(abstract).slice(0, 600)}`;
  while ((m = re.exec(pool))) if (m[1].length >= 3 && m[1].length <= 24 && !/^(AI|ML|NLP|LLM|LLMs|GPU|GPUs|CNN|RNN|BLEU|SOTA|ICLR|NeurIPS)$/.test(m[1])) names.add(m[1]);
  // "We propose X," / "we introduce X"
  const prop = String(abstract).match(/\bwe (?:propose|introduce|present)\s+(?:a |an |the )?(?:new |novel )?(?:\w+\s){0,3}?([A-Z][\w-]{2,24})/);
  if (prop) names.add(prop[1]);
  return [...names].slice(0, 8);
}

/** Classify every URL found in the text and metadata of a paper. */
export function collectLinks({ abstract = '', paperText = '', firstPageText = '', hf, extraUrls = [] }) {
  const repos = new Map();
  const others = { project: new Set(), data: new Set(), other: new Set() };
  const absLinks = new Set(extractLinks(abstract));
  const firstLinks = new Set(extractLinks(firstPageText));
  const add = (url, flags) => {
    const r = repoOf(url);
    if (r) {
      const cur = repos.get(r.full.toLowerCase()) || { ...r };
      Object.assign(cur, Object.fromEntries(Object.entries(flags).filter(([, v]) => v)));
      repos.set(r.full.toLowerCase(), cur);
      return;
    }
    let host = '';
    try {
      host = new URL(url).hostname.toLowerCase().replace(/^www\./, '');
    } catch {
      return;
    }
    if (/arxiv\.org|doi\.org|semanticscholar|openalex|aclanthology|openreview|ieee|acm\.org|springer|neurips\.cc|mlr\.press|cvf\.com/.test(host)) return;
    if (DATA_HOSTS.test(host)) others.data.add(url);
    else if (/github\.io$|\.github\.io|project|sites\.google\.com/.test(host + new URL(url).pathname)) others.project.add(url);
    else others.other.add(url);
  };
  for (const u of extractLinks(paperText)) add(u, { inPaper: true, inAbstract: absLinks.has(u), firstPage: firstLinks.has(u) });
  for (const u of absLinks) add(u, { inAbstract: true, inPaper: true });
  for (const u of extraUrls) add(u, { fromMetadata: true });
  if (hf?.githubRepo) add(hf.githubRepo, { fromHf: true });
  if (hf?.projectPage) others.project.add(hf.projectPage);
  return { repos: [...repos.values()], project: [...others.project], data: [...others.data], other: [...others.other].slice(0, 20) };
}

/** Fetch stars, description, archived and whether the README mentions the paper (GitHub only, unauthenticated: 60 req/h). */
export async function enrichGithub(cand, { arxivId, title, net = {} } = {}) {
  if (cand.host !== 'github.com') return cand;
  try {
    const repo = await getJson(`https://api.github.com/repos/${cand.owner}/${cand.name}`, { ...net, retries: 0, headers: { accept: 'application/vnd.github+json' } });
    cand.stars = repo.stargazers_count;
    cand.description = repo.description || '';
    cand.archived = !!repo.archived;
    cand.ownerType = repo.owner?.type;
    cand.pushedAt = repo.pushed_at;
    if (repo.full_name && repo.full_name.toLowerCase() !== cand.full.toLowerCase()) {
      cand.renamedTo = repo.full_name;
    }
    const tKey = String(title || '').toLowerCase().slice(0, 40);
    let readme = '';
    try {
      const r = await getJson(`https://api.github.com/repos/${cand.owner}/${cand.name}/readme`, { ...net, retries: 0, headers: { accept: 'application/vnd.github+json' } });
      if (r.content && r.encoding === 'base64') readme = Buffer.from(r.content, 'base64').toString('utf8').slice(0, 200_000);
    } catch {
      /* no README or rate-limited */
    }
    const hay = `${cand.description}\n${readme}`.toLowerCase();
    if (arxivId && hay.includes(String(arxivId).toLowerCase())) cand.mentionsArxiv = true;
    if (tKey && tKey.length > 10 && hay.includes(tKey)) cand.mentionsTitle = true;
  } catch (error) {
    cand.lookupError = error.code === 'rate-limited' ? 'GitHub rate limit (60 requests/hour without a token)' : error.code === 'http' ? 'not found on GitHub' : String(error.message || error);
  }
  return cand;
}

/** Rank repos: best evidence first; ties broken by stars. */
export function rankRepos(repos, paper) {
  const methodNames = methodNamesFrom(paper.title, paper.abstract);
  return repos
    .map((r) => {
      const { score, reasons } = scoreRepo(r, { title: paper.title, authors: paper.authors, arxivId: paper.ids?.arxiv, methodNames });
      return { ...r, score, reasons };
    })
    .sort((a, b) => b.score - a.score || (b.stars || 0) - (a.stars || 0));
}
