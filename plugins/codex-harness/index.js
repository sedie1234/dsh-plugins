/**
 * Codex harness for DeepSeek Harness.
 *
 * Registers the LLM provider route `codex-harness`. A conversation that selects one of its models
 * is driven by the genuine Codex harness (`codex app-server`): Codex keeps its own prompt, tools,
 * sandbox and context, and this adapter relays its turn into the DSH session.
 *
 * - Codex's calls to DSH tools become real DSH tool calls (the step finishes with `tool-calls`,
 *   the agent loop runs the tool, and the next step hands the result back to the waiting Codex turn).
 * - Codex's own commands and file changes appear as DSH tool cards through the mirror tools
 *   `codex_command` and `codex_file_change`, or as compact text.
 */
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const name = 'codex-harness';
export const inject = ['llm', 'tools'];

export const VERSION = '0.1.0';
export const PROVIDER = 'codex-harness';
export const PROVIDER_NAME = 'Codex harness';
export const MIRROR_COMMAND = 'codex_command';
export const MIRROR_FILE_CHANGE = 'codex_file_change';
export const MIRROR_TOOLS = [MIRROR_COMMAND, MIRROR_FILE_CHANGE];
export const GENERIC_TOOL = 'dsh_call_tool';
export const APPEND_SOURCES = Symbol.for('dsh.append-sources');
const RPC_ROUTE = '/x/codex-harness/rpc';

export const DEFAULT_TOOL_PATTERNS = [
  'diagram_*', 'pdf_*', 'present', 'ask_user_question', 'append_*', 'ssh_*', 'review_*', 'graph_*', 'image_generate',
];
/** Shown only when Codex cannot be asked and no list was saved by this CLI version (catalog of Codex CLI 0.178.0). */
const FALLBACK_MODELS = [
  { id: 'gpt-6.3-astra', name: 'GPT-6.3-Astra', efforts: ['low', 'medium', 'high', 'xhigh', 'max', 'ultra', 'persistent'], defaultEffort: 'low', images: true, tiers: ['priority'] },
  { id: 'gpt-6.2-astra', name: 'GPT-6.2-Astra', efforts: ['low', 'medium', 'high', 'xhigh', 'max', 'ultra'], defaultEffort: 'low', images: true, tiers: ['priority'] },
  { id: 'gpt-6.2-sol', name: 'GPT-6.2-Sol', efforts: ['low', 'medium', 'high', 'xhigh', 'max', 'ultra'], defaultEffort: 'low', images: true, tiers: ['priority'] },
  { id: 'gpt-6.1-terra', name: 'GPT-6.1 Terra', efforts: ['low', 'medium', 'high', 'xhigh', 'max', 'ultra'], defaultEffort: 'low', images: true, tiers: ['priority'] },
  { id: 'gpt-6.1-sol', name: 'GPT-6.1-Sol', efforts: ['low', 'medium', 'high', 'xhigh', 'max', 'ultra'], defaultEffort: 'low', images: true, tiers: ['priority'] },
  { id: 'gpt-6-astra', name: 'GPT-6-Astra', efforts: ['low', 'medium', 'high', 'xhigh', 'max', 'ultra'], defaultEffort: 'low', images: true, tiers: ['priority'] },
  { id: 'gpt-6-sol', name: 'GPT-6-Sol', efforts: ['low', 'medium', 'high', 'xhigh', 'max', 'ultra'], defaultEffort: 'medium', images: true, tiers: ['priority'] },
  { id: 'gpt-6-luna', name: 'GPT-6-Luna', efforts: ['low', 'medium', 'high', 'xhigh', 'max'], defaultEffort: 'medium', images: true, tiers: ['priority'] },
  { id: 'gpt-5.6-luna', name: 'GPT-5.6-Luna', efforts: ['low', 'medium', 'high', 'xhigh', 'max'], defaultEffort: 'medium', images: true, tiers: ['priority'] },
];
const FALLBACK_EFFORTS = ['low', 'medium', 'high'];
/** DSH never compacts a Codex-harness session: Codex compacts its own thread. */
const CONTEXT_WINDOW = 1_000_000_000;
const REQUEST_TIMEOUT_MS = 120_000;
const MODEL_CACHE_MS = 10 * 60_000;
const HANDOFF_GRACE_MS = 80;
const INTERRUPT_WAIT_MS = 8_000;
const MAX_BODY = 64 * 1024;

const TARGETS = {
  'win32-x64': ['x86_64-pc-windows-msvc', '@openai/codex-win32-x64'],
  'win32-arm64': ['aarch64-pc-windows-msvc', '@openai/codex-win32-arm64'],
  'linux-x64': ['x86_64-unknown-linux-musl', '@openai/codex-linux-x64'],
  'linux-arm64': ['aarch64-unknown-linux-musl', '@openai/codex-linux-arm64'],
  'darwin-x64': ['x86_64-apple-darwin', '@openai/codex-darwin-x64'],
  'darwin-arm64': ['aarch64-apple-darwin', '@openai/codex-darwin-arm64'],
};

// ------------------------------------------------------------------ helpers
export class CodexError extends Error {
  constructor(code, message, details) {
    super(message);
    this.name = 'CodexError';
    this.code = code;
    this.details = details;
  }
}

const errText = (e) => (e && e.message ? e.message : String(e));
const asText = (v) => (typeof v === 'string' ? v.trim() : '');
const tail = (text, cap) => (typeof text === 'string' && text.length > cap ? '…' + text.slice(-cap) : text ?? '');
const head = (text, cap) => (typeof text === 'string' && text.length > cap ? text.slice(0, cap) + '\n… (truncated)' : text ?? '');
const sleep = (ms) => new Promise((resolve) => { const t = setTimeout(resolve, ms); t.unref?.(); });

/** `diagram_*` style patterns: `*` matches any run of characters; everything else is literal. */
export function patternsToMatcher(patterns) {
  const list = (Array.isArray(patterns) ? patterns : []).filter((p) => typeof p === 'string' && p.trim());
  const regs = list.map((p) => new RegExp('^' + p.trim().split('*').map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$'));
  return (toolName) => regs.some((r) => r.test(toolName));
}

/** Reconstruct the changed regions of a unified diff as old/new text for a DSH diff card. */
export function diffToTexts(diff, kind) {
  const text = typeof diff === 'string' ? diff : '';
  const type = kind && typeof kind === 'object' ? kind.type : kind;
  const lines = text.split(/\r?\n/);
  const hasHunks = lines.some((l) => l.startsWith('@@'));
  if (!hasHunks) {
    if (type === 'add') return { oldText: null, newText: text };
    if (type === 'delete') return { oldText: text, newText: '' };
    return { oldText: '', newText: text };
  }
  const oldOut = [];
  const newOut = [];
  let inHunk = false;
  for (const line of lines) {
    if (line.startsWith('@@')) {
      if (inHunk) {
        oldOut.push('⋮');
        newOut.push('⋮');
      }
      inHunk = true;
      continue;
    }
    if (!inHunk) continue; // file headers
    if (line.startsWith('\\')) continue; // "\ No newline at end of file"
    if (line.startsWith('+')) newOut.push(line.slice(1));
    else if (line.startsWith('-')) oldOut.push(line.slice(1));
    else {
      const body = line.startsWith(' ') ? line.slice(1) : line;
      oldOut.push(body);
      newOut.push(body);
    }
  }
  return { oldText: type === 'add' ? null : oldOut.join('\n'), newText: newOut.join('\n') };
}

/**
 * Load a package that ships with DSH. DSH routes a linked plugin's bare imports to its installation for the
 * packages the plugin's manifest names in `peerDependencies`; the installation anchor is a fallback for
 * runtimes without that routing.
 */
async function dshImport(specifier) {
  try {
    return await import(specifier);
  } catch {
    /* not resolvable from this directory: resolve it from the installation */
  }
  const anchor = process.env.DSH_INSTALL_DIR;
  if (!anchor) return undefined;
  try {
    const require = createRequire(path.join(anchor, 'package.json'));
    let dir;
    try {
      dir = path.dirname(require.resolve(`${specifier}/package.json`));
    } catch {
      dir = path.dirname(require.resolve(specifier));
      while (!existsSync(path.join(dir, 'package.json')) && path.dirname(dir) !== dir) dir = path.dirname(dir);
    }
    const manifest = JSON.parse(readFileSync(path.join(dir, 'package.json'), 'utf8'));
    const root = manifest.exports && typeof manifest.exports === 'object' && manifest.exports['.'] !== undefined ? manifest.exports['.'] : manifest.exports;
    const entry = typeof root === 'string' ? root : (root && (root.import || root.default)) || manifest.module || manifest.main || 'index.js';
    return await import(pathToFileURL(path.join(dir, typeof entry === 'string' ? entry : entry.default)).href);
  } catch {
    return undefined;
  }
}

const schemastery = await dshImport('@deepseek-ai/schemastery');
const z = schemastery && (schemastery.default || schemastery);
const llmModule = await dshImport('@deepseek-ai/dsh-llm');
/** DSH's adapter base class; a plain base outside DSH (tests), where the class below defines every adapter method itself. */
const LlmAdapterBase = llmModule && typeof llmModule.LlmAdapter === 'function' ? llmModule.LlmAdapter : Object;
/** What this module could load from DSH; reported in the plugin's diagnostics file. */
export const RUNTIME = Object.freeze({ schema: !!(z && typeof z.object === 'function'), adapterBase: LlmAdapterBase !== Object });

/** Settings form for this plugin; absent when DSH's schema library cannot be loaded (config is then read as written). */
export const Config = (() => {
  try {
    if (!z || typeof z.object !== 'function') return undefined;
    return z.object({
      tools: z.array(z.string()).default([...DEFAULT_TOOL_PATTERNS]).description('DSH tools Codex may call, as name patterns (`*` matches any characters).'),
      display: z.union(['cards', 'text']).default('cards').description('How Codex commands and file changes appear: tool cards, or compact text inside the reply.'),
      historyChars: z.number().default(20_000).description('Most characters of earlier conversation given to Codex when it joins a session that already has history.'),
      serviceTier: z.union(['default', 'priority']).default('default').description('Codex speed tier: `priority` asks for the fast tier on models that offer it and uses the Codex quota faster.'),
    });
  } catch {
    return undefined;
  }
})();

export function normalizeConfig(raw) {
  const c = raw && typeof raw === 'object' ? raw : {};
  const tools = Array.isArray(c.tools) ? c.tools.filter((t) => typeof t === 'string' && t.trim()) : [...DEFAULT_TOOL_PATTERNS];
  return {
    tools,
    display: c.display === 'text' ? 'text' : 'cards',
    historyChars: Number.isFinite(c.historyChars) && c.historyChars >= 0 ? Math.min(200_000, Math.trunc(c.historyChars)) : 20_000,
    serviceTier: c.serviceTier === 'priority' ? 'priority' : 'default',
  };
}

// ------------------------------------------------------------- codex binary
/**
 * Where the Codex CLI package may be installed, in order of preference:
 * `cli/` beside this file (its own pnpm root, so DSH's module resolution never tracks the binary and an upgrade
 * needs no DSH restart), then this plugin's own dependencies.
 */
function codexAnchors() {
  const cli = fileURLToPath(new URL('./cli/package.json', import.meta.url));
  return [...(existsSync(cli) ? [pathToFileURL(cli).href] : []), import.meta.url];
}

function locateCodex(anchor, target) {
  const require = createRequire(anchor);
  let vendor;
  try {
    vendor = path.join(path.dirname(require.resolve(`${target[1]}/package.json`)), 'vendor');
  } catch {
    try {
      const root = path.dirname(require.resolve('@openai/codex/package.json'));
      vendor = path.join(root, 'vendor');
      if (!existsSync(vendor)) {
        // pnpm keeps the platform package beside @openai/codex in the virtual store.
        const sibling = createRequire(path.join(root, 'package.json'));
        vendor = path.join(path.dirname(sibling.resolve(`${target[1]}/package.json`)), 'vendor');
      }
    } catch {
      return null;
    }
  }
  const exe = path.join(vendor, target[0], 'bin', process.platform === 'win32' ? 'codex.exe' : 'codex');
  if (!existsSync(exe)) return null;
  let packageRoot;
  try {
    packageRoot = realpathSync(path.dirname(require.resolve('@openai/codex/package.json')));
  } catch {
    packageRoot = undefined;
  }
  return { exe, packageRoot };
}

export function findCodex() {
  const platform = process.platform === 'android' ? 'linux' : process.platform;
  const target = TARGETS[`${platform}-${process.arch}`];
  if (!target) throw new CodexError('unsupported', `Codex does not ship a binary for ${process.platform}/${process.arch}.`);
  for (const anchor of codexAnchors()) {
    const found = locateCodex(anchor, target);
    if (found) return found;
  }
  throw new CodexError('missing', `The Codex CLI (${target[1]}) is not installed. Run \`pnpm install\` in the plugin's \`cli\` directory.`);
}

/** Version of the installed Codex CLI package, read without starting it; null when it is missing. */
export function codexCliVersion() {
  try {
    const { packageRoot } = findCodex();
    return String(JSON.parse(readFileSync(path.join(packageRoot, 'package.json'), 'utf8')).version || '') || null;
  } catch {
    return null;
  }
}

function defaultSpawn() {
  const { exe, packageRoot } = findCodex();
  const env = { ...process.env, CODEX_MANAGED_BY_PNPM: '1' };
  delete env.CODEX_MANAGED_BY_NPM;
  delete env.CODEX_MANAGED_BY_BUN;
  delete env.CODEX_MANAGED_BY_VITE_PLUS;
  delete env.ELECTRON_RUN_AS_NODE;
  if (packageRoot) env.CODEX_MANAGED_PACKAGE_ROOT = packageRoot;
  return spawn(exe, ['app-server'], { stdio: ['pipe', 'pipe', 'pipe'], cwd: os.homedir(), env, windowsHide: true });
}

// -------------------------------------------------------- app-server client
/** One shared `codex app-server` process speaking newline-delimited JSON-RPC over stdio; restarted on demand after a crash. */
export class AppServer extends EventEmitter {
  constructor({ spawnServer } = {}) {
    super();
    this.spawnServer = spawnServer || defaultSpawn;
    this.proc = null;
    this.readyPromise = null;
    this.nextId = 0;
    this.pending = new Map();
    this.stderrTail = '';
    this.state = 'stopped';
    this.error = null;
    this.info = null;
    this.stopping = false;
    this.disposed = false;
  }

  setState(state, error = null) {
    this.state = state;
    this.error = error;
    this.emit('state', { state, error });
  }

  ensure() {
    if (this.disposed) return Promise.reject(new CodexError('stopped', 'The Codex harness plugin is stopping.'));
    if (!this.readyPromise) {
      this.readyPromise = this.start().catch((error) => {
        this.readyPromise = null;
        this.setState('error', errText(error));
        throw error;
      });
    }
    return this.readyPromise;
  }

  async start() {
    this.stopping = false;
    this.setState('starting');
    const child = this.spawnServer();
    this.proc = child;
    let buffer = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      buffer += chunk;
      let index;
      while ((index = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, index).trim();
        buffer = buffer.slice(index + 1);
        if (line) this.onLine(line);
      }
    });
    child.stderr?.setEncoding?.('utf8');
    child.stderr?.on('data', (chunk) => {
      this.stderrTail = (this.stderrTail + chunk).slice(-4000);
    });
    child.stdin.on('error', () => {});
    child.once('exit', (code, signal) => {
      if (this.proc !== child) return;
      this.proc = null;
      this.readyPromise = null;
      const reason = new CodexError('exited', `Codex stopped (${signal || `exit ${code}`}).`);
      for (const entry of this.pending.values()) {
        clearTimeout(entry.timer);
        entry.reject(reason);
      }
      this.pending.clear();
      const detail = this.stderrTail.trim().split(/\r?\n/).slice(-3).join(' | ');
      this.setState(this.stopping ? 'stopped' : 'error', this.stopping ? null : reason.message + (detail ? ` ${detail}` : ''));
      this.emit('exit');
    });
    await new Promise((resolve, reject) => {
      child.once('spawn', resolve);
      child.once('error', (error) => reject(new CodexError('spawn-failed', `Cannot start Codex: ${errText(error)}`)));
    });
    this.info = await this.request('initialize', {
      clientInfo: { name: 'dsh_codex_harness', title: 'DSH Codex harness', version: VERSION },
      // dynamicTools and additionalContext are experimental in the app-server protocol.
      capabilities: { experimentalApi: true, requestAttestation: false },
    }, 60_000);
    this.notify('initialized');
    this.setState('ready');
    return this.info;
  }

  onLine(line) {
    let msg;
    try {
      msg = JSON.parse(line);
    } catch {
      return;
    }
    if (msg && msg.method === undefined && msg.id !== undefined && this.pending.has(msg.id)) {
      const entry = this.pending.get(msg.id);
      this.pending.delete(msg.id);
      clearTimeout(entry.timer);
      if (msg.error) entry.reject(new CodexError(`rpc-${msg.error.code}`, msg.error.message || 'Codex error', msg.error.data));
      else entry.resolve(msg.result);
    } else if (msg && typeof msg.method === 'string' && msg.id !== undefined) {
      this.emit('request', msg.id, msg.method, msg.params || {});
    } else if (msg && typeof msg.method === 'string') {
      this.emit('notification', msg.method, msg.params || {});
    }
  }

  write(obj) {
    if (!this.proc) throw new CodexError('not-running', 'Codex is not running.');
    this.proc.stdin.write(JSON.stringify(obj) + '\n');
  }

  request(method, params, timeoutMs = REQUEST_TIMEOUT_MS) {
    if (!this.proc) return Promise.reject(new CodexError('not-running', 'Codex is not running.'));
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new CodexError('timeout', `Codex did not answer ${method} in ${Math.round(timeoutMs / 1000)}s.`));
      }, timeoutMs);
      timer.unref?.();
      this.pending.set(id, { resolve, reject, timer });
      try {
        this.write({ id, method, params });
      } catch (error) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(error);
      }
    });
  }

  notify(method, params) {
    this.write(params === undefined ? { method } : { method, params });
  }

  /** Answer a server request; a vanished process simply drops the answer. */
  respond(id, result) {
    try {
      this.write({ id, result });
    } catch {
      /* Codex went away; the request died with it */
    }
  }

  respondError(id, code, message) {
    try {
      this.write({ id, error: { code, message } });
    } catch {
      /* same */
    }
  }

  stop() {
    this.stopping = true;
    const child = this.proc;
    if (!child) return;
    try {
      child.stdin.end();
    } catch {
      /* already closed */
    }
    setTimeout(() => {
      try {
        child.kill();
      } catch {
        /* already gone */
      }
    }, 1500).unref?.();
  }

  dispose() {
    this.disposed = true;
    this.stop();
  }
}

// ------------------------------------------------------------- thread store
/** Which Codex thread belongs to which DSH session. Thread ids are not secrets. */
export function createThreadStore(file) {
  let data = null;
  let writing = Promise.resolve();
  const load = async () => {
    if (data) return data;
    try {
      const parsed = JSON.parse(await readFile(file, 'utf8'));
      data = parsed && typeof parsed === 'object' && parsed.sessions ? parsed : { version: 1, sessions: {} };
    } catch {
      data = { version: 1, sessions: {} };
    }
    return data;
  };
  const persist = () => {
    writing = writing.then(async () => {
      await mkdir(path.dirname(file), { recursive: true });
      const tmp = `${file}.${process.pid}.tmp`;
      await writeFile(tmp, JSON.stringify(data, null, 2), 'utf8');
      await rename(tmp, file);
    }).catch(() => {});
    return writing;
  };
  return {
    async get(sessionId) {
      return (await load()).sessions[sessionId];
    },
    async set(sessionId, value) {
      const d = await load();
      d.sessions[sessionId] = { ...(d.sessions[sessionId] || {}), ...value, updatedAt: Date.now() };
      await persist();
    },
    async clear(sessionId) {
      const d = await load();
      delete d.sessions[sessionId];
      await persist();
    },
    flush: () => writing,
  };
}

// -------------------------------------------------------------- chunk writer
/** Builds the DSH stream protocol: one open text or reasoning block at a time, tool calls as closed blocks. */
export class ChunkWriter {
  constructor() {
    this.index = -1;
    this.open = null;
    this.blocks = 0;
    this.calls = 0;
    this.textChars = 0;
  }

  write(type, delta) {
    const out = [];
    if (!delta) return out;
    if (!this.open || this.open.type !== type) {
      out.push(...this.close());
      this.index += 1;
      this.open = { type, text: '' };
      this.blocks += 1;
      out.push({ type: 'block-start', index: this.index, blockType: type });
    }
    this.open.text += delta;
    if (type === 'text') this.textChars += delta.length;
    out.push({ type: type === 'text' ? 'text-delta' : 'reasoning-delta', index: this.index, text: delta });
    return out;
  }

  text(delta) {
    return this.write('text', delta);
  }

  reasoning(delta) {
    return this.write('reasoning', delta);
  }

  /** Text that starts on its own paragraph when the open text block already has content. */
  paragraph(text) {
    const lead = this.open && this.open.type === 'text' && this.open.text && !this.open.text.endsWith('\n\n') ? (this.open.text.endsWith('\n') ? '\n' : '\n\n') : '';
    return this.text(lead + text);
  }

  close() {
    if (!this.open) return [];
    const block = this.open;
    this.open = null;
    return [{ type: 'block-end', index: this.index, block: { type: block.type, text: block.text } }];
  }

  toolCall(id, toolName, args) {
    const out = this.close();
    this.index += 1;
    this.blocks += 1;
    this.calls += 1;
    out.push(
      { type: 'block-start', index: this.index, blockType: 'tool-call' },
      { type: 'tool-call-delta', index: this.index, id, name: toolName, argumentsDelta: args },
      { type: 'block-end', index: this.index, block: { type: 'tool-call', id, name: toolName, arguments: args } },
    );
    return out;
  }
}

// ------------------------------------------------------------ message reading
const isUserKind = (m) => m && m.role === 'user' && (!m.source || m.source.kind === 'user' || m.source.kind === 'retry');
const textOf = (content) => (Array.isArray(content) ? content.filter((b) => b && b.type === 'text' && b.text).map((b) => b.text).join('\n') : '');
/** DSH-internal context that describes DSH's own harness (its tools, prompt and state) and means nothing to Codex. */
const HARNESS_ONLY_KINDS = new Set(['runtime-context', 'agent-instructions', 'model-selection', 'compact-checkpoint', 'repeat-tool-reminder', 'action-cards']);
const HARNESS_ONLY_FORMS = new Set(['instructions', 'catalog', 'snapshot', 'recall']);
/** Messages other DSH parts deliver to the agent as work or news: scheduled prompts, background results, team messages. */
const isDelivery = (m) => !!m && m.role === 'user' && !isUserKind(m) && !!m.source
  && !HARNESS_ONLY_KINDS.has(m.source.kind) && !HARNESS_ONLY_FORMS.has(m.source.form) && textOf(m.content).trim() !== '';

/**
 * Decide what one request adds for Codex.
 * @returns `input`: user messages Codex has not seen and must answer; `deliveries`: messages from other DSH parts
 *   in the same span; `gap`: earlier messages Codex never saw (context only); `lastId`: the newest message identity.
 */
export function splitMessages(messages, cursorId, { freshThread }) {
  const list = Array.isArray(messages) ? messages : [];
  let cursor = -1;
  if (cursorId) for (let i = list.length - 1; i >= 0; i -= 1) if (list[i] && list[i].id === cursorId) { cursor = i; break; }
  let lastReply = -1;
  for (let i = list.length - 1; i >= 0; i -= 1) if (list[i] && (list[i].role === 'assistant' || list[i].role === 'tool')) { lastReply = i; break; }
  const start = Math.max(cursor, lastReply) + 1;
  const input = list.slice(start).filter(isUserKind);
  const deliveries = list.slice(start).filter(isDelivery);
  const gap = [];
  for (const m of list.slice(cursor + 1, start)) {
    if (!m) continue;
    if (isUserKind(m)) gap.push(m);
    else if (m.role === 'assistant' && (freshThread || !m.source || m.source.provider !== PROVIDER)) gap.push(m);
  }
  let lastId = null;
  for (let i = list.length - 1; i >= 0 && lastId === null; i -= 1) if (list[i] && list[i].id) lastId = list[i].id;
  return { input, deliveries, gap, lastId };
}

/** A size-capped plain transcript of messages Codex did not see. */
export function renderTranscript(messages, cap) {
  if (!cap) return '';
  const parts = [];
  for (const m of messages) {
    if (m.role === 'user') {
      const t = textOf(m.content).trim();
      const images = (m.content || []).filter((b) => b && b.type === 'image').length;
      if (t || images) parts.push(`User: ${t}${images ? ` [${images} image(s)]` : ''}`);
    } else if (m.role === 'assistant') {
      const t = textOf(m.content).trim();
      const calls = (m.content || []).filter((b) => b && b.type === 'tool-call').map((b) => b.name);
      if (t || calls.length) parts.push(`Assistant${m.source && m.source.model ? ` (${m.source.model})` : ''}: ${t}${calls.length ? `${t ? '\n' : ''}[used tools: ${calls.join(', ')}]` : ''}`);
    }
  }
  const text = parts.join('\n\n');
  return text.length > cap ? '… (earlier part omitted)\n' + text.slice(-cap) : text;
}

/** Sum Codex per-request token breakdowns; one DSH step can span several Codex requests. */
function addUsage(acc, last) {
  const out = acc || { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0, reasoningOutputTokens: 0 };
  for (const key of Object.keys(out)) out[key] += Number(last && last[key]) || 0;
  return out;
}

function toDshUsage(acc) {
  if (!acc || (acc.inputTokens === 0 && acc.outputTokens === 0)) return null;
  const usage = { inputTokens: acc.inputTokens, outputTokens: acc.outputTokens, totalTokens: acc.inputTokens + acc.outputTokens };
  if (acc.cachedInputTokens) usage.cacheReadTokens = acc.cachedInputTokens;
  if (acc.reasoningOutputTokens) usage.reasoningTokens = acc.reasoningOutputTokens;
  return usage;
}

const sandboxPolicyOf = (mode, writableRoots) => {
  if (mode === 'danger-full-access') return { type: 'dangerFullAccess' };
  if (mode === 'read-only') return { type: 'readOnly', networkAccess: false };
  return { type: 'workspaceWrite', writableRoots: writableRoots || [], networkAccess: false, excludeTmpdirEnvVar: false, excludeSlashTmp: false };
};

function failureOf(turnError, fallback) {
  const info = turnError && turnError.codexErrorInfo;
  const key = typeof info === 'string' ? info : info && typeof info === 'object' ? Object.keys(info)[0] : '';
  const message = (turnError && turnError.message) || fallback || 'The Codex turn failed.';
  const detail = turnError && turnError.additionalDetails ? ` ${turnError.additionalDetails}` : '';
  if (key === 'unauthorized') return { code: 'CODEX_NOT_SIGNED_IN', message: `Codex rejected the sign-in: ${message}${detail} Open Settings → Codex harness and sign in again.` };
  if (key === 'usageLimitExceeded') return { code: 'CODEX_USAGE_LIMIT', message: `Codex usage limit reached: ${message}${detail}` };
  if (/SpendLimitExceeded$/.test(key) || key === 'sessionBudgetExceeded') return { code: 'CODEX_USAGE_LIMIT', message: `Codex spending limit reached: ${message}${detail}` };
  if (key === 'rateLimitExceeded') return { code: 'CODEX_RATE_LIMIT', message: `Codex is rate limited: ${message}${detail} Wait a few minutes before the next message.` };
  if (key === 'modelNotFound') return { code: 'CODEX_MODEL_UNAVAILABLE', message: `Codex cannot use this model: ${message}${detail} Choose another model under Codex harness.` };
  return { code: 'CODEX_TURN_FAILED', message: `Codex: ${message}${detail}` };
}

const displayCommand = (item) => {
  const actions = Array.isArray(item.commandActions) ? item.commandActions.map((a) => a && a.command).filter(Boolean) : [];
  return actions.length ? actions.join(' ; ') : String(item.command || '');
};

const changeKind = (c) => (c && c.kind && typeof c.kind === 'object' ? c.kind.type : c && c.kind) || 'update';

const baseName = (file) => String(file || '').split(/[\\/]/).filter(Boolean).pop() || String(file || '');
const fileChangeTitle = (files) => (files.length === 1 ? `Edit ${baseName(files[0].path)}` : `Edit ${files.length} files`);

// --------------------------------------------------------------------- run
/** One DSH session's Codex thread and, while a turn runs, its relay state. */
class Run {
  constructor(sessionId) {
    this.sessionId = sessionId;
    this.threadId = null;
    this.loaded = false;
    this.loading = null;
    this.freshThread = false;
    this.declared = new Set();
    this.cursor = null;
    this.contextRevision = null;
    this.extraToolsRevision = null;
    this.tier = null;
    this.usageAcc = null;
    this.applied = { sandbox: null, cwd: null };
    this.turn = null;
    this.reader = null;
    this.waiters = [];
  }

  /** Whether a stream is reading this run's events now. */
  get attached() {
    return this.reader !== null;
  }

  changed() {
    const list = this.waiters;
    this.waiters = [];
    for (const wake of list) wake();
  }

  /** Resolve at the next state change or abort; callers re-check their condition. */
  wait(signal, ms) {
    return new Promise((resolve) => {
      let timer;
      const done = () => {
        if (timer) clearTimeout(timer);
        signal?.removeEventListener?.('abort', done);
        resolve();
      };
      if (signal?.aborted) return resolve();
      signal?.addEventListener?.('abort', done, { once: true });
      if (ms !== undefined) {
        timer = setTimeout(done, ms);
        timer.unref?.();
      }
      this.waiters.push(done);
    });
  }

  newTurn() {
    this.turn = { id: null, done: false, status: 'inProgress', error: null, queue: [], items: new Map(), tools: new Map(), requests: [], interrupting: false, lastText: null, textItems: new Map(), reasoningIndex: new Map(), startedAt: Date.now() };
    return this.turn;
  }

  push(event) {
    if (!this.turn) return;
    this.turn.queue.push(event);
    this.changed();
  }
}

// ----------------------------------------------------------------- harness
/**
 * The adapter's engine. `host` is the DSH side it needs, as plain functions, so the engine runs
 * against a fake host in tests:
 * agentOf, cwdOf, permissionsOf, toolGuidance, requestApproval, askUser, imagePath, readImage, appendContext, log.
 */
export class Harness {
  constructor({ server, store, host, config, home }) {
    this.server = server;
    this.store = store;
    this.host = host;
    this.config = normalizeConfig(config);
    this.allowed = patternsToMatcher(this.config.tools);
    this.home = home;
    this.runs = new Map();
    this.byThread = new Map();
    this.account = { account: null, requiresOpenaiAuth: true, login: null, error: null, known: false };
    this.models = null;
    this.modelsAt = 0;
    this.modelsLoading = null;
    this.disposed = false;
    this.onNotification = this.onNotification.bind(this);
    this.onRequest = this.onRequest.bind(this);
    this.onExit = this.onExit.bind(this);
    server.on('notification', this.onNotification);
    server.on('request', this.onRequest);
    server.on('exit', this.onExit);
  }

  log(level, message) {
    try {
      this.host.log?.(level, message);
    } catch {
      /* logging never breaks a turn */
    }
  }

  dispose() {
    this.disposed = true;
    this.server.off('notification', this.onNotification);
    this.server.off('request', this.onRequest);
    this.server.off('exit', this.onExit);
    for (const run of this.runs.values()) this.failTurn(run, 'The Codex harness plugin stopped.');
    this.server.dispose();
  }

  run(sessionId) {
    let run = this.runs.get(sessionId);
    if (!run) {
      run = new Run(sessionId);
      this.runs.set(sessionId, run);
    }
    return run;
  }

  // ------------------------------------------------------- account, models
  async refreshAccount() {
    try {
      const r = await this.server.request('account/read', { refreshToken: false });
      this.account = { ...this.account, account: r.account ?? null, requiresOpenaiAuth: !!r.requiresOpenaiAuth, error: null, known: true };
      if (r.account) this.account.login = null;
    } catch (e) {
      this.account = { ...this.account, error: errText(e) };
    }
    return this.account;
  }

  async login(mode, apiKey) {
    await this.server.ensure();
    let r;
    if (mode === 'apiKey') {
      if (!asText(apiKey)) throw new CodexError('bad-request', 'Enter an API key.');
      r = await this.server.request('account/login/start', { type: 'apiKey', apiKey: asText(apiKey) });
    } else if (mode === 'device') {
      r = await this.server.request('account/login/start', { type: 'chatgptDeviceCode' });
    } else {
      r = await this.server.request('account/login/start', { type: 'chatgpt' });
    }
    this.account = { ...this.account, login: r.type === 'apiKey' ? null : { loginId: r.loginId ?? null, authUrl: r.authUrl ?? null, verificationUrl: r.verificationUrl ?? null, userCode: r.userCode ?? null, error: null } };
    if (r.type === 'apiKey') await this.refreshAccount();
    return this.status();
  }

  async cancelLogin() {
    const loginId = this.account.login && this.account.login.loginId;
    if (loginId) await this.server.request('account/login/cancel', { loginId }).catch(() => {});
    this.account = { ...this.account, login: null };
    return this.status();
  }

  async logout() {
    await this.server.ensure();
    await this.server.request('account/logout', undefined);
    this.models = null;
    await this.refreshAccount();
    return this.status();
  }

  /** What the Settings section shows. Never includes credentials. */
  async status({ refresh } = {}) {
    let serverError = null;
    try {
      await this.server.ensure();
      if (refresh || !this.account.known) await this.refreshAccount();
    } catch (e) {
      serverError = errText(e);
    }
    const agent = this.server.info && typeof this.server.info.userAgent === 'string' ? this.server.info.userAgent : '';
    const version = (agent.match(/^[^/]+\/(\S+)/) || [])[1] || codexCliVersion();
    const a = this.account.account;
    const login = this.account.login;
    return {
      server: { state: this.server.state, error: serverError || this.server.error },
      version,
      codexHome: (this.server.info && this.server.info.codexHome) || null,
      account: a ? { type: a.type, email: a.email ?? null, plan: a.planType ?? null } : null,
      login: login ? { authUrl: login.authUrl, verificationUrl: login.verificationUrl, userCode: login.userCode, error: login.error } : null,
      error: this.account.error,
      models: (this.models || []).map((m) => m.id),
    };
  }

  async loadModels() {
    if (this.models && Date.now() - this.modelsAt < MODEL_CACHE_MS) return this.models;
    if (!this.modelsLoading) {
      this.modelsLoading = (async () => {
        try {
          await this.server.ensure();
          const r = await this.server.request('model/list', { limit: 100 }, 30_000);
          const list = (r.data || []).filter((m) => m && !m.hidden && (m.model || m.id)).map((m) => ({
            id: String(m.model || m.id),
            name: String(m.displayName || m.model || m.id),
            description: m.description ? String(m.description) : undefined,
            efforts: (m.supportedReasoningEfforts || []).map((e) => ({ id: String(e.reasoningEffort), description: e.description ? String(e.description) : undefined })).filter((e) => e.id),
            defaultEffort: m.defaultReasoningEffort ? String(m.defaultReasoningEffort) : undefined,
            images: (m.inputModalities || []).includes('image'),
            tiers: (m.serviceTiers || []).map((t) => (t && typeof t === 'object' ? String(t.id ?? '') : String(t ?? ''))).filter(Boolean),
            isDefault: !!m.isDefault,
          }));
          if (list.length) {
            list.sort((a, b) => Number(b.isDefault) - Number(a.isDefault));
            this.models = list;
            this.modelsAt = Date.now();
            this.saveModelCache(list);
            // The catalog depends on the account and the CLI version: tell DSH when it differs from the one it has seen.
            const after = list.map((m) => m.id).join(',');
            const changed = this.catalogSeen !== undefined && after !== this.catalogSeen;
            this.catalogSeen = after;
            if (changed) this.notifyCatalogChange();
          }
        } catch (e) {
          this.log('warn', `codex-harness: model list unavailable (${errText(e)}); using the last known list`);
        } finally {
          this.modelsLoading = null;
        }
        return this.models;
      })();
    }
    return (await this.modelsLoading) || this.cachedModels();
  }

  notifyCatalogChange() {
    try {
      this.onCatalogChange?.();
    } catch (e) {
      this.log('warn', `codex-harness: could not announce the new model list (${errText(e)})`);
    }
  }

  saveModelCache(list) {
    if (!this.home) return;
    mkdir(this.home, { recursive: true }).then(() => writeFile(path.join(this.home, 'models.json'), JSON.stringify({ at: Date.now(), cli: codexCliVersion(), models: list }, null, 2), 'utf8')).catch(() => {});
  }

  /** The last list this CLI version returned, for when Codex cannot be asked; a list saved by another CLI version is stale. */
  cachedModels() {
    if (this.models) return this.models;
    try {
      const parsed = JSON.parse(readFileSync(path.join(this.home || '', 'models.json'), 'utf8'));
      if (Array.isArray(parsed.models) && parsed.models.length && parsed.cli && parsed.cli === codexCliVersion()) return parsed.models;
    } catch {
      /* no cache yet */
    }
    return FALLBACK_MODELS.map((m) => ({ ...m, efforts: m.efforts.map((id) => ({ id })) }));
  }

  async listModels() {
    const list = await this.loadModels();
    if (this.catalogSeen === undefined) this.catalogSeen = list.map((m) => m.id).join(',');
    return list.map((m) => ({
      provider: PROVIDER,
      id: m.id,
      name: m.name,
      ...(m.description ? { description: m.description } : {}),
      inputModalities: m.images ? ['text', 'image'] : ['text'],
    }));
  }

  /** The service tier to request for a model: `priority` when the setting asks for it and the model offers it. */
  serviceTierFor(model) {
    if (this.config.serviceTier !== 'priority') return null;
    const known = (this.models || this.cachedModels()).find((m) => m.id === model);
    return known && Array.isArray(known.tiers) && known.tiers.includes('priority') ? 'priority' : null;
  }

  async resolveModel(model) {
    const list = this.models || this.cachedModels();
    const known = list.find((m) => m.id === model);
    const efforts = known && known.efforts && known.efforts.length ? known.efforts : FALLBACK_EFFORTS.map((id) => ({ id }));
    const ids = new Set();
    const cleaned = efforts.filter((e) => e && e.id && !ids.has(e.id) && ids.add(e.id)).map((e) => ({ id: e.id, name: e.id, ...(e.description ? { description: e.description } : {}) }));
    const defaultEffort = known && known.defaultEffort && ids.has(known.defaultEffort) ? known.defaultEffort : undefined;
    return {
      provider: PROVIDER,
      id: model,
      name: known ? known.name : model,
      ...(known && known.description ? { description: known.description } : {}),
      inputModalities: !known || known.images ? ['text', 'image'] : ['text'],
      context: { contextWindow: CONTEXT_WINDOW },
      reasoning: { efforts: cleaned, ...(defaultEffort ? { defaultEffort } : {}) },
    };
  }

  // ------------------------------------------------------- server traffic
  onExit() {
    for (const run of this.runs.values()) {
      run.loaded = false;
      this.failTurn(run, 'Codex stopped unexpectedly. Send the message again to restart it.');
    }
    this.byThread.clear();
    this.account = { ...this.account, known: false };
  }

  failTurn(run, message) {
    const turn = run.turn;
    if (!turn || turn.done) return;
    turn.done = true;
    turn.status = 'failed';
    turn.error = { message };
    this.settleOpenWork(run, 'failed');
    run.push({ t: 'turn-end' });
  }

  /** Close everything a finished turn left open so no DSH tool call waits forever. */
  settleOpenWork(run, status) {
    const turn = run.turn;
    if (!turn) return;
    for (const state of turn.items.values()) {
      if (!state.finished) {
        state.finished = true;
        state.item = { ...(state.item || {}), status: state.item && state.item.status !== 'inProgress' ? state.item.status : status };
      }
      state.requests.length = 0;
    }
    turn.tools.clear();
    turn.requests.length = 0;
    run.changed();
  }

  onNotification(method, p) {
    if (method === 'account/updated' || method === 'account/login/completed') {
      if (method === 'account/login/completed' && !p.success) this.account = { ...this.account, login: { ...(this.account.login || {}), error: p.error || 'Sign-in failed.' } };
      this.refreshAccount().then(() => {
        if (this.account.account) {
          this.modelsAt = 0;
          this.loadModels().catch(() => {});
        }
      });
      return;
    }
    const target = p && p.threadId ? this.byThread.get(p.threadId) : undefined;
    if (!target) return;
    if (typeof target.onNotification === 'function') return target.onNotification(method, p);
    this.relay(target, method, p);
  }

  relay(run, method, p) {
    if (method === 'thread/tokenUsage/updated') {
      if (p.tokenUsage && p.tokenUsage.last) run.usageAcc = addUsage(run.usageAcc, p.tokenUsage.last);
      return;
    }
    const turn = run.turn;
    if (!turn || turn.done) return;
    // Late events of an earlier turn on the same thread must not reach the current one.
    const eventTurn = p.turnId || (method === 'turn/completed' && p.turn && p.turn.id) || null;
    if (method !== 'turn/started' && eventTurn && eventTurn !== turn.id) return;
    switch (method) {
      case 'turn/started':
        if (!turn.id) turn.id = p.turn.id;
        if (turn.interrupting) this.sendInterrupt(run);
        break;
      case 'item/started': {
        const item = p.item || {};
        if (item.type === 'agentMessage') turn.textItems.set(item.id, { deltas: 0 });
        else if (item.type === 'reasoning') turn.reasoningIndex.set(item.id, { deltas: 0, index: -1 });
        else if (item.type === 'commandExecution' || item.type === 'fileChange') this.announce(run, item);
        else if (item.type === 'webSearch' || item.type === 'mcpToolCall' || item.type === 'imageView' || item.type === 'collabAgentToolCall') run.push({ t: 'activity', phase: 'start', item });
        break;
      }
      case 'item/completed': {
        const item = p.item || {};
        if (item.type === 'agentMessage') {
          const seen = turn.textItems.get(item.id);
          if ((!seen || seen.deltas === 0) && item.text) run.push({ t: 'text', itemId: item.id, delta: item.text });
        } else if (item.type === 'reasoning') {
          const seen = turn.reasoningIndex.get(item.id);
          const summary = Array.isArray(item.summary) ? item.summary.filter(Boolean).join('\n\n') : '';
          if ((!seen || seen.deltas === 0) && summary) run.push({ t: 'reasoning', itemId: item.id, index: 0, delta: summary });
        } else if (item.type === 'commandExecution' || item.type === 'fileChange') {
          const state = this.announce(run, item);
          state.item = item;
          state.finished = true;
          run.push({ t: 'item-end', id: item.id });
        } else if (item.type === 'webSearch' || item.type === 'mcpToolCall' || item.type === 'contextCompaction') {
          run.push({ t: 'activity', phase: 'end', item });
        }
        break;
      }
      case 'item/agentMessage/delta': {
        const seen = turn.textItems.get(p.itemId) || { deltas: 0 };
        seen.deltas += 1;
        turn.textItems.set(p.itemId, seen);
        run.push({ t: 'text', itemId: p.itemId, delta: p.delta });
        break;
      }
      case 'item/reasoning/summaryTextDelta': {
        const seen = turn.reasoningIndex.get(p.itemId) || { deltas: 0, index: -1 };
        seen.deltas += 1;
        turn.reasoningIndex.set(p.itemId, seen);
        run.push({ t: 'reasoning', itemId: p.itemId, index: p.summaryIndex ?? 0, delta: p.delta });
        break;
      }
      case 'item/commandExecution/outputDelta': {
        const state = turn.items.get(p.itemId);
        if (state) state.output = tail((state.output || '') + (p.delta || ''), 64_000);
        break;
      }
      case 'error':
        if (!p.willRetry) turn.error = p.error || turn.error;
        break;
      case 'turn/completed': {
        turn.done = true;
        turn.status = (p.turn && p.turn.status) || 'completed';
        turn.error = (p.turn && p.turn.error) || turn.error;
        this.settleOpenWork(run, turn.status === 'completed' ? 'completed' : 'interrupted');
        run.push({ t: 'turn-end' });
        break;
      }
      default:
        break;
    }
  }

  /** Register a command or file-change item once and queue its start for the stream. */
  announce(run, item) {
    const turn = run.turn;
    let state = turn.items.get(item.id);
    if (!state) {
      state = { id: item.id, item, finished: false, requests: [], mode: null, claimed: false, output: '' };
      turn.items.set(item.id, state);
      run.push({ t: 'item-start', id: item.id });
    } else if (!item.provisional) {
      state.item = { ...state.item, ...item, provisional: false };
    }
    return state;
  }

  onRequest(id, method, params) {
    const target = params && params.threadId ? this.byThread.get(params.threadId) : undefined;
    if (!target || typeof target.onNotification === 'function') {
      this.server.respondError(id, -32601, `DeepSeek Harness does not handle ${method} here.`);
      return;
    }
    const run = target;
    const turn = run.turn;
    if (!turn || turn.done) {
      this.server.respondError(id, -32000, 'No DSH turn is waiting for this request.');
      return;
    }
    if (method === 'item/tool/call') {
      const callId = String(params.callId || id);
      turn.tools.set(callId, { rpcId: id, callId, tool: String(params.tool || ''), args: params.arguments, dshCallId: null });
      run.push({ t: 'tool', callId });
      return;
    }
    const request = { rpcId: id, method, params };
    if ((method === 'item/commandExecution/requestApproval' || method === 'item/fileChange/requestApproval') && params.itemId) {
      // The approval can precede item/started: show the card from what the request says.
      const provisional = method === 'item/commandExecution/requestApproval'
        ? { id: params.itemId, type: 'commandExecution', command: params.command || '', cwd: params.cwd || '', commandActions: params.commandActions || [], status: 'inProgress', provisional: true }
        : { id: params.itemId, type: 'fileChange', changes: [], status: 'inProgress', provisional: true };
      const state = this.announce(run, provisional);
      state.requests.push(request);
      run.push({ t: 'request' });
      return;
    }
    if (method === 'item/permissions/requestApproval' || method === 'item/tool/requestUserInput' || method === 'mcpServer/elicitation/request') {
      turn.requests.push(request);
      run.push({ t: 'request' });
      return;
    }
    this.server.respondError(id, -32601, `DeepSeek Harness does not handle ${method}.`);
  }

  // ------------------------------------------------------------- approvals
  /** Ask the DSH user about one Codex request and answer Codex. Never throws. */
  async answerRequest(run, request, { callId, signal }) {
    const { rpcId, method, params } = request;
    const ask = async (toolName, reason, displayReason) => {
      try {
        return await this.host.requestApproval({ sessionId: run.sessionId, toolName, callId, reason, displayReason, signal });
      } catch (e) {
        this.log('warn', `codex-harness: approval failed (${errText(e)})`);
        return 'unavailable';
      }
    };
    const decision = (outcome) => (outcome === 'allowed-once' ? 'accept' : outcome === 'cancelled' ? 'cancel' : 'decline');
    try {
      if (method === 'item/commandExecution/requestApproval') {
        // `writeStdin` asks to send input to a command that is already running.
        const input = params.kind === 'writeStdin';
        const command = asText(params.command) || displayCommand(params) || (input ? 'input to a running command' : 'a command');
        const why = params.reason ? ` Reason: ${params.reason}` : '';
        const net = params.networkApprovalContext ? ' (network access)' : '';
        const outcome = await ask(MIRROR_COMMAND, `Codex asks to ${input ? 'send' : 'run'}${net}: ${command}${params.cwd ? ` (in ${params.cwd})` : ''}.${why}`, {
          en: `Codex wants to ${input ? 'send' : 'run'}${net}: ${head(command, 300)}${why}`,
          ko: `Codex가 다음 ${input ? '입력을 실행 중인 명령에 보내려고' : '명령을 실행하려고'} 해요${net ? ' (네트워크 접근)' : ''}: ${head(command, 300)}${params.reason ? ` 이유: ${params.reason}` : ''}`,
        });
        this.server.respond(rpcId, { decision: decision(outcome) });
      } else if (method === 'item/fileChange/requestApproval') {
        const state = run.turn && run.turn.items.get(params.itemId);
        const files = state && state.item && Array.isArray(state.item.changes) ? state.item.changes.map((c) => c.path).slice(0, 6).join(', ') : '';
        const why = params.reason ? ` Reason: ${params.reason}` : '';
        const where = params.grantRoot ? ` (write access under ${params.grantRoot})` : '';
        const outcome = await ask(MIRROR_FILE_CHANGE, `Codex asks to change files${files ? `: ${files}` : ''}${where}.${why}`, {
          en: `Codex wants to change files${files ? `: ${files}` : ''}${where}.${why}`,
          ko: `Codex가 파일을 수정하려고 해요${files ? `: ${files}` : ''}${params.grantRoot ? ` (${params.grantRoot} 아래 쓰기 권한)` : ''}.${params.reason ? ` 이유: ${params.reason}` : ''}`,
        });
        this.server.respond(rpcId, { decision: decision(outcome) });
      } else if (method === 'item/permissions/requestApproval') {
        const wanted = params.permissions || {};
        const summary = head(JSON.stringify(wanted), 400);
        const outcome = await ask('codex_permissions', `Codex asks for more permissions: ${summary}.${params.reason ? ` Reason: ${params.reason}` : ''}`, {
          en: `Codex asks for more permissions: ${summary}${params.reason ? ` Reason: ${params.reason}` : ''}`,
          ko: `Codex가 추가 권한을 요청해요: ${summary}${params.reason ? ` 이유: ${params.reason}` : ''}`,
        });
        const granted = {};
        if (outcome === 'allowed-once') {
          if (wanted.network) granted.network = wanted.network;
          if (wanted.fileSystem) granted.fileSystem = wanted.fileSystem;
        }
        this.server.respond(rpcId, { permissions: granted, scope: 'turn' });
      } else if (method === 'item/tool/requestUserInput') {
        const questions = Array.isArray(params.questions) ? params.questions : [];
        let answers = {};
        try {
          const reply = await this.host.askUser({
            sessionId: run.sessionId,
            signal,
            questions: questions.map((q) => ({
              id: String(q.id),
              question: String(q.question || ''),
              ...(q.header ? { header: String(q.header) } : {}),
              ...(Array.isArray(q.options) && q.options.length ? { options: q.options.map((o) => ({ label: String(o.label), ...(o.description ? { description: String(o.description) } : {}) })) } : {}),
            })),
          });
          for (const a of (reply && reply.answers) || []) {
            const values = [...(Array.isArray(a.selected) ? a.selected : []), ...(a.custom ? [a.custom] : [])].map(String);
            answers[a.id] = { answers: values };
          }
        } catch (e) {
          this.log('warn', `codex-harness: question failed (${errText(e)})`);
          answers = {};
        }
        for (const q of questions) if (!answers[q.id]) answers[q.id] = { answers: [] };
        this.server.respond(rpcId, { answers });
      } else if (method === 'mcpServer/elicitation/request') {
        const meta = params._meta && typeof params._meta === 'object' ? params._meta : {};
        if (meta.codex_approval_kind === 'mcp_tool_call') {
          const outcome = await ask('codex_mcp_tool', `Codex asks to use a tool from the MCP server ${params.serverName || ''}: ${params.message || ''}`, {
            en: `Codex wants to use a tool from ${params.serverName || 'an MCP server'}: ${head(String(params.message || ''), 300)}`,
            ko: `Codex가 ${params.serverName || 'MCP 서버'}의 도구를 쓰려고 해요: ${head(String(params.message || ''), 300)}`,
          });
          this.server.respond(rpcId, { action: outcome === 'allowed-once' ? 'accept' : outcome === 'cancelled' ? 'cancel' : 'decline', content: null, _meta: null });
        } else {
          this.server.respond(rpcId, { action: 'decline', content: null, _meta: null });
        }
      } else {
        this.server.respondError(rpcId, -32601, `DeepSeek Harness does not handle ${method}.`);
      }
    } catch (e) {
      this.server.respondError(rpcId, -32000, errText(e));
    }
  }

  // ------------------------------------------------------------- interrupt
  sendInterrupt(run) {
    const turn = run.turn;
    if (!turn || turn.done || !turn.id || !run.threadId) return;
    this.server.request('turn/interrupt', { threadId: run.threadId, turnId: turn.id }, 15_000).catch(() => {});
  }

  /** Stop the Codex turn of a run: pending DSH tool calls fail, pending approvals are cancelled. */
  interrupt(run) {
    const turn = run.turn;
    if (!turn || turn.done) return;
    turn.interrupting = true;
    for (const pending of turn.tools.values()) this.server.respond(pending.rpcId, { contentItems: [{ type: 'inputText', text: 'The user stopped the turn before this tool ran.' }], success: false });
    turn.tools.clear();
    const cancel = (request) => {
      if (request.method === 'item/commandExecution/requestApproval' || request.method === 'item/fileChange/requestApproval') this.server.respond(request.rpcId, { decision: 'cancel' });
      else if (request.method === 'item/permissions/requestApproval') this.server.respond(request.rpcId, { permissions: {}, scope: 'turn' });
      else if (request.method === 'item/tool/requestUserInput') this.server.respond(request.rpcId, { answers: {} });
      else this.server.respond(request.rpcId, { action: 'cancel', content: null, _meta: null });
    };
    for (const state of turn.items.values()) for (const request of state.requests.splice(0)) cancel(request);
    for (const request of turn.requests.splice(0)) cancel(request);
    this.sendInterrupt(run);
    run.changed();
  }

  /** The DSH agent went idle: a Codex turn nobody is listening to must not keep running. */
  onAgentIdle(sessionId) {
    const run = this.runs.get(sessionId);
    if (run && run.turn && !run.turn.done && !run.attached) this.interrupt(run);
  }

  async waitTurnDone(run, ms) {
    const until = Date.now() + ms;
    while (run.turn && !run.turn.done && Date.now() < until) await run.wait(undefined, 250);
    if (run.turn && !run.turn.done) this.failTurn(run, 'The previous Codex turn did not stop in time.');
  }

  // ---------------------------------------------------------------- thread
  exposedTools(tools) {
    return (Array.isArray(tools) ? tools : []).filter((t) => t && typeof t.name === 'string' && !MIRROR_TOOLS.includes(t.name) && t.name !== GENERIC_TOOL && this.allowed(t.name));
  }

  developerInstructions(run, exposed) {
    const lines = [
      'You are running inside DeepSeek Harness (DSH), a desktop app. The user talks to you in its conversation view and has a panel on the right for documents, diagrams and PDFs.',
      'Answer in the language of the user\'s latest message.',
    ];
    if (exposed.length) {
      lines.push(
        'DSH provides the tools listed below in addition to your own. Calling them shows something in the user\'s panel or reads what the user shared there; prefer them to describing a diagram or a document in text when the user wants to see it.',
        `\`${GENERIC_TOOL}\` calls DSH tools that became available after this conversation started; their names and schemas arrive as application context.`,
      );
      const seen = new Set();
      for (const tool of exposed) {
        let guidance;
        try {
          guidance = this.host.toolGuidance?.(tool.name, run.sessionId, exposed.map((t) => t.name));
        } catch {
          guidance = undefined;
        }
        if (typeof guidance === 'string' && guidance.trim() && !seen.has(guidance)) {
          seen.add(guidance);
          lines.push('', guidance.trim());
        }
      }
    }
    return lines.join('\n');
  }

  dynamicToolSpecs(exposed) {
    const specs = exposed.map((t) => ({
      type: 'function',
      name: t.name,
      description: String(t.description || t.name),
      inputSchema: t.parameters && typeof t.parameters === 'object' ? t.parameters : { type: 'object', properties: {} },
    }));
    specs.push({
      type: 'function',
      name: GENERIC_TOOL,
      description: 'Call a DeepSeek Harness tool that was added after this conversation started. Use only for tools named in the latest "DSH tools added later" application context.',
      inputSchema: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Tool name exactly as listed in the application context.' },
          arguments: { type: 'object', description: 'Arguments matching that tool\'s schema.' },
        },
        required: ['name', 'arguments'],
      },
    });
    return specs;
  }

  async ensureThread(run, { model, exposed }) {
    if (run.loaded && run.threadId) return;
    if (run.loading) return run.loading;
    run.loading = (async () => {
      await this.server.ensure();
      if (!this.account.known) await this.refreshAccount();
      if (!this.account.account && this.account.requiresOpenaiAuth) throw new CodexError('not-signed-in', 'Codex is not signed in. Open Settings → Codex harness and sign in.');
      const perms = await this.host.permissionsOf(run.sessionId);
      const cwd = await this.host.cwdOf(run.sessionId);
      const common = {
        cwd,
        sandbox: perms.sandbox,
        approvalPolicy: perms.approval === 'never' ? 'never' : 'on-request',
        approvalsReviewer: 'user',
        developerInstructions: this.developerInstructions(run, exposed),
        ...(model ? { model } : {}),
      };
      const saved = await this.store.get(run.sessionId);
      if (saved && saved.threadId) {
        try {
          const r = await this.server.request('thread/resume', { threadId: saved.threadId, excludeTurns: true, ...common });
          this.adopt(run, r.thread.id, { cwd, sandbox: perms.sandbox });
          run.declared = new Set(Array.isArray(saved.toolNames) ? saved.toolNames : []);
          run.cursor = saved.cursor || null;
          run.contextRevision = saved.contextRevision ?? null;
          run.extraToolsRevision = saved.extraToolsRevision ?? null;
          run.tier = saved.tier || null;
          run.freshThread = false;
          return;
        } catch (e) {
          this.log('warn', `codex-harness: could not reopen Codex thread ${saved.threadId} (${errText(e)}); starting a new one`);
          await this.store.clear(run.sessionId);
        }
      }
      const r = await this.server.request('thread/start', { ...common, dynamicTools: this.dynamicToolSpecs(exposed) });
      this.adopt(run, r.thread.id, { cwd, sandbox: perms.sandbox });
      run.declared = new Set(exposed.map((t) => t.name));
      run.cursor = null;
      run.contextRevision = null;
      run.extraToolsRevision = null;
      run.freshThread = true;
      run.usageAcc = null;
      run.tier = null;
      await this.store.set(run.sessionId, { threadId: r.thread.id, toolNames: [...run.declared], cursor: null, contextRevision: null, extraToolsRevision: null });
    })().finally(() => {
      run.loading = null;
    });
    return run.loading;
  }

  adopt(run, threadId, applied) {
    if (run.threadId) this.byThread.delete(run.threadId);
    run.threadId = threadId;
    run.loaded = true;
    run.applied = { ...applied };
    this.byThread.set(threadId, run);
  }

  async inputItems(messages) {
    const items = [];
    for (const m of messages) {
      for (const block of Array.isArray(m.content) ? m.content : []) {
        if (!block) continue;
        if (block.type === 'text' && block.text) items.push({ type: 'text', text: block.text, text_elements: [] });
        else if (block.type === 'image' && block.attachment) {
          let file;
          try {
            file = await this.host.imagePath?.(block.attachment);
          } catch {
            file = undefined;
          }
          if (file) items.push({ type: 'localImage', path: file });
          else {
            try {
              const stored = await this.host.readImage(block.attachment);
              items.push({ type: 'image', url: `data:${stored.mediaType};base64,${Buffer.from(stored.data).toString('base64')}` });
            } catch {
              items.push({ type: 'text', text: '[An image was attached but could not be read.]', text_elements: [] });
            }
          }
        }
      }
    }
    return items;
  }

  /** Context from other plugins and late tools, sent when its revision changed. */
  async additionalContext(run, exposed) {
    const context = {};
    const next = {};
    let appended = null;
    try {
      appended = await this.host.appendContext?.(run.sessionId);
    } catch (e) {
      this.log('warn', `codex-harness: append-sources context failed (${errText(e)})`);
    }
    if (appended && typeof appended.text === 'string' && String(appended.revision) !== String(run.contextRevision ?? '')) {
      context['dsh-append-sources'] = { value: appended.text, kind: 'application' };
      next.contextRevision = String(appended.revision);
    } else if (!appended && run.contextRevision) {
      context['dsh-append-sources'] = { value: 'No reference sources are appended to this conversation any more.', kind: 'application' };
      next.contextRevision = null;
    }
    const late = exposed.filter((t) => !run.declared.has(t.name));
    const revision = late.map((t) => t.name).sort().join(',');
    if (revision !== (run.extraToolsRevision ?? '')) {
      context['dsh-tools'] = {
        kind: 'application',
        value: late.length
          ? `DSH tools added later (call them through \`${GENERIC_TOOL}\` with {"name", "arguments"}):\n` + late.map((t) => `- ${t.name}: ${t.description || ''}\n  arguments schema: ${head(JSON.stringify(t.parameters || {}), 3000)}`).join('\n')
          : `No DSH tools need \`${GENERIC_TOOL}\` now.`,
      };
      next.extraToolsRevision = revision;
    }
    return { context: Object.keys(context).length ? context : null, next };
  }

  // ------------------------------------------------------------ conversation
  /** Stream one DSH model step of a Codex-driven conversation. */
  async *converse(options) {
    const sessionId = String(options.sessionId);
    const signal = options.signal;
    const run = this.run(sessionId);
    const writer = new ChunkWriter();
    const stepTools = new Map((Array.isArray(options.tools) ? options.tools : []).map((t) => [t.name, t]));
    const exposed = this.exposedTools(options.tools);
    const cards = this.config.display === 'cards';
    const canMirror = (type) => cards && stepTools.has(type === 'fileChange' ? MIRROR_FILE_CHANGE : MIRROR_COMMAND);
    let handedOff = false;
    let terminal = false;

    // Only one stream reads a run at a time: a newer step displaces a stale one.
    const reader = {};
    run.reader = reader;
    run.changed();
    const displaced = () => run.reader !== reader;
    const fail = function* (failure) {
      terminal = true;
      yield* writer.close();
      yield { type: 'finish', reason: { kind: 'error', failure } };
    };

    try {
      // ---- attach to the open Codex turn, or start one
      const messages = Array.isArray(options.messages) ? options.messages : [];
      let lastAssistant = -1;
      for (let i = messages.length - 1; i >= 0; i -= 1) if (messages[i] && messages[i].role === 'assistant') { lastAssistant = i; break; }
      // A step that follows tool results continues the step before it; anything else opens a new DSH turn.
      const continuing = lastAssistant >= 0 && messages.slice(lastAssistant + 1).some((m) => m && m.role === 'tool');
      let turn = run.turn;
      if (turn && (turn.interrupting || !continuing)) {
        // An earlier Codex turn that was stopped, or one left open when a new DSH turn begins: end it and drop what it left.
        if (!turn.done) {
          this.interrupt(run);
          await this.waitTurnDone(run, INTERRUPT_WAIT_MS);
        }
        run.turn = null;
        turn = null;
      } else if (turn && turn.done && turn.queue.length === 0) {
        run.turn = null;
        turn = null;
      }
      if (turn && !turn.done) {
        const resultsById = new Map();
        for (const m of messages) if (m && m.role === 'tool' && m.toolCallId) resultsById.set(String(m.toolCallId), m);
        for (const [callId, pending] of [...turn.tools]) {
          if (!pending.dshCallId) continue;
          const result = resultsById.get(pending.dshCallId);
          turn.tools.delete(callId);
          this.server.respond(pending.rpcId, await this.toolOutput(result));
        }
        // A card DSH settled without running it (a guard or policy refused the mirror tool): the stream takes the item over.
        for (const state of turn.items.values()) {
          if (state.mode === 'card' && !state.claimed && state.dshCallId && resultsById.has(state.dshCallId)) {
            state.mode = 'text';
            if (state.finished) turn.queue.unshift({ t: 'item-end', id: state.id });
          }
        }
        // A user message that arrived while tools ran joins the running Codex turn.
        const { input, lastId } = splitMessages(messages, run.cursor, { freshThread: false });
        if (input.length) {
          const items = await this.inputItems(input);
          if (items.length && turn.id) {
            try {
              await this.server.request('turn/steer', { threadId: run.threadId, input: items, expectedTurnId: turn.id });
              run.cursor = lastId || run.cursor;
              this.store.set(sessionId, { cursor: run.cursor });
            } catch (e) {
              this.log('warn', `codex-harness: could not add the message to the running turn (${errText(e)})`);
            }
          }
        }
      }

      if (!turn) {
        try {
          await this.ensureThread(run, { model: options.model, exposed });
        } catch (e) {
          const notSignedIn = e instanceof CodexError && e.code === 'not-signed-in';
          yield* fail({ code: notSignedIn ? 'CODEX_NOT_SIGNED_IN' : 'CODEX_UNAVAILABLE', message: notSignedIn ? e.message : `Codex could not start: ${errText(e)}` });
          return;
        }
        if (signal?.aborted) return;
        const { input, deliveries, gap, lastId } = splitMessages(messages, run.cursor, { freshThread: run.freshThread });
        const items = [];
        const transcript = renderTranscript(gap, this.config.historyChars);
        if (transcript) {
          items.push({
            type: 'text',
            text_elements: [],
            text: (run.freshThread
              ? '[Context only — the conversation in this DeepSeek Harness session before you joined. Do not answer it again.]\n'
              : '[Context only — while another model was selected, this conversation continued as follows. Do not answer it again.]\n') + transcript,
          });
        }
        const userItems = await this.inputItems(input);
        const retried = input.some((m) => m.source && m.source.kind === 'retry');
        // Scheduled prompts, background results and similar deliveries reach Codex labelled with where they came from.
        for (const m of deliveries) {
          items.push({ type: 'text', text_elements: [], text: `[Delivered by DeepSeek Harness (${m.source.kind}), not typed by the user just now]\n${head(textOf(m.content), 20_000)}` });
        }
        if (!userItems.length && !deliveries.length) userItems.push({ type: 'text', text: retried ? 'Continue from where you stopped; the previous attempt did not finish.' : 'Continue.', text_elements: [] });
        items.push(...userItems);

        const perms = await this.host.permissionsOf(sessionId);
        const cwd = await this.host.cwdOf(sessionId);
        const { context, next } = await this.additionalContext(run, exposed);
        const params = {
          threadId: run.threadId,
          input: items,
          approvalPolicy: perms.approval === 'never' ? 'never' : 'on-request',
          ...(options.model ? { model: options.model } : {}),
          ...(options.reasoningEffort ? { effort: String(options.reasoningEffort) } : {}),
          ...(context ? { additionalContext: context } : {}),
        };
        // The fast tier is opt-in; a thread that used it goes back to standard speed when the setting is turned off.
        const tier = this.serviceTierFor(options.model);
        if (tier) params.serviceTier = tier;
        else if (run.tier) params.serviceTier = 'default';
        if (cwd && cwd !== run.applied.cwd) params.cwd = cwd;
        if (perms.sandbox !== run.applied.sandbox) params.sandboxPolicy = sandboxPolicyOf(perms.sandbox, perms.writableRoots);

        turn = run.newTurn();
        try {
          const r = await this.server.request('turn/start', params);
          if (r && r.turn && r.turn.id) turn.id = r.turn.id;
        } catch (e) {
          run.turn = null;
          if (e instanceof CodexError && (e.code === 'exited' || e.code === 'not-running')) run.loaded = false;
          yield* fail({ code: 'CODEX_TURN_FAILED', message: `Codex did not accept the message: ${errText(e)}` });
          return;
        }
        run.applied = { cwd: cwd || run.applied.cwd, sandbox: perms.sandbox };
        run.freshThread = false;
        run.tier = tier;
        if (lastId) run.cursor = lastId;
        Object.assign(run, next);
        this.store.set(sessionId, { cursor: run.cursor, contextRevision: run.contextRevision, extraToolsRevision: run.extraToolsRevision, tier: run.tier });
        if (turn.interrupting || signal?.aborted) this.interrupt(run);
      }

      // ---- relay
      const emitUsage = function* () {
        const usage = toDshUsage(run.usageAcc);
        run.usageAcc = null;
        if (usage) yield { type: 'usage', usage };
      };
      while (true) {
        if (signal?.aborted || displaced()) break;
        // Requests the stream owns: thread-level ones, and those of items shown as text.
        let request = turn.requests.shift();
        if (!request) for (const state of turn.items.values()) if (state.mode === 'text' && state.requests.length) { request = state.requests.shift(); break; }
        if (request) {
          yield* writer.close();
          await this.answerRequest(run, request, { signal });
          continue;
        }
        const event = turn.queue[0];
        if (!event) {
          if (handedOff) {
            // Collect calls that start together into one step, then let the agent loop run them.
            await run.wait(signal, HANDOFF_GRACE_MS);
            if (turn.queue.length === 0 || !this.isHandoff(turn, turn.queue[0], canMirror)) break;
            continue;
          }
          await run.wait(signal);
          continue;
        }
        if (handedOff && !this.isHandoff(turn, event, canMirror) && event.t !== 'request') break;
        turn.queue.shift();
        switch (event.t) {
          case 'text': {
            const fresh = turn.lastText !== event.itemId;
            turn.lastText = event.itemId;
            yield* (fresh ? writer.paragraph(event.delta) : writer.text(event.delta));
            break;
          }
          case 'reasoning': {
            const key = `${event.itemId}:${event.index}`;
            if (turn.lastReasoning && turn.lastReasoning !== key && writer.open && writer.open.type === 'reasoning' && writer.open.text) yield* writer.reasoning('\n\n');
            turn.lastReasoning = key;
            yield* writer.reasoning(event.delta);
            break;
          }
          case 'item-start': {
            const state = turn.items.get(event.id);
            if (!state || state.mode) break;
            const type = state.item.type;
            if (canMirror(type)) {
              state.mode = 'card';
              state.dshCallId = `call_cx_${randomUUID().replace(/-/g, '')}`;
              const args = type === 'fileChange'
                ? { item_id: state.id, files: (state.item.changes || []).slice(0, 50).map((c) => ({ path: c.path, kind: changeKind(c) })) }
                : { item_id: state.id, command: displayCommand(state.item), ...(state.item.cwd ? { cwd: String(state.item.cwd) } : {}) };
              yield* writer.toolCall(state.dshCallId, type === 'fileChange' ? MIRROR_FILE_CHANGE : MIRROR_COMMAND, JSON.stringify(args));
              handedOff = true;
            } else {
              state.mode = 'text';
              yield* this.itemHeader(writer, state);
              if (state.finished) yield* this.itemText(writer, state);
            }
            break;
          }
          case 'item-end': {
            const state = turn.items.get(event.id);
            if (state && state.mode === 'text' && !state.reported) yield* this.itemText(writer, state);
            break;
          }
          case 'activity': {
            const line = this.activityLine(event);
            if (line) yield* writer.paragraph(line + '\n');
            break;
          }
          case 'tool': {
            const pending = turn.tools.get(event.callId);
            if (!pending) break;
            let toolName = pending.tool;
            let args = pending.args;
            if (toolName === GENERIC_TOOL) {
              toolName = args && typeof args.name === 'string' ? args.name : '';
              args = args && args.arguments && typeof args.arguments === 'object' ? args.arguments : {};
            }
            if (!stepTools.has(toolName) || MIRROR_TOOLS.includes(toolName) || !this.allowed(toolName)) {
              turn.tools.delete(event.callId);
              this.server.respond(pending.rpcId, { contentItems: [{ type: 'inputText', text: `The DSH tool "${toolName}" is not available in this session now.` }], success: false });
              break;
            }
            pending.dshCallId = `call_cx_${randomUUID().replace(/-/g, '')}`;
            yield* writer.toolCall(pending.dshCallId, toolName, JSON.stringify(args && typeof args === 'object' ? args : {}));
            handedOff = true;
            break;
          }
          case 'turn-end': {
            terminal = true;
            run.turn = null;
            if (turn.status === 'failed') {
              yield* writer.close();
              yield* emitUsage();
              yield { type: 'finish', reason: { kind: 'error', failure: failureOf(turn.error) } };
              return;
            }
            if (turn.status === 'interrupted' && writer.blocks === 0) yield* writer.text('(Codex stopped before answering.)');
            else if (writer.blocks === 0) yield* writer.text('(Codex finished without a message.)');
            yield* writer.close();
            yield* emitUsage();
            yield { type: 'finish', reason: { kind: 'stop' } };
            return;
          }
          default:
            break;
        }
      }

      if (displaced()) {
        // A newer step took over this run; it owns the Codex turn now.
        terminal = true;
        yield* writer.close();
        yield { type: 'finish', reason: { kind: 'aborted', failure: { code: 'ABORTED', message: 'Superseded by a newer step.' } } };
        return;
      }
      if (signal?.aborted) {
        terminal = true;
        this.interrupt(run);
        yield* writer.close();
        yield { type: 'finish', reason: { kind: 'aborted', failure: { code: 'ABORTED', message: 'The Codex turn was stopped.' } } };
        return;
      }
      // Hand the collected calls to the agent loop; the Codex turn stays open.
      terminal = true;
      yield* writer.close();
      yield* emitUsage();
      yield { type: 'finish', reason: { kind: 'tool-calls' } };
    } finally {
      const mine = run.reader === reader;
      if (mine) run.reader = null;
      // A stream dropped mid-flight (abort, consumer error) must not leave Codex running unseen.
      if (!terminal && mine) this.interrupt(run);
      run.changed();
    }
  }

  /** Events that end a step with tool calls and may be collected into the same step. */
  isHandoff(turn, event, canMirror) {
    if (event.t === 'tool') return true;
    if (event.t === 'item-start') {
      const state = turn.items.get(event.id);
      return !!state && !state.mode && canMirror(state.item.type);
    }
    if (event.t === 'item-end') {
      const state = turn.items.get(event.id);
      return !!state && state.mode === 'card';
    }
    return false;
  }

  *itemHeader(writer, state) {
    if (state.headed) return;
    state.headed = true;
    if (state.item.type === 'commandExecution') yield* writer.paragraph('`$ ' + head(displayCommand(state.item).replace(/`/g, "'"), 400) + '`\n');
  }

  *itemText(writer, state) {
    yield* this.itemHeader(writer, state);
    state.reported = true;
    const item = state.item || {};
    if (item.type === 'commandExecution') {
      const output = tail(String(item.aggregatedOutput ?? state.output ?? '').replace(/\s+$/, ''), 1500);
      const code = item.exitCode;
      const status = item.status === 'declined' ? 'declined' : item.status === 'failed' && code == null ? 'failed' : code == null ? item.status || 'done' : `exit ${code}`;
      yield* writer.text((output ? '```\n' + output.replace(/```/g, "'''") + '\n```\n' : '') + `_${status}_\n`);
    } else if (item.type === 'fileChange') {
      const files = (item.changes || []).map((c) => `\`${c.path}\` (${changeKind(c)})`);
      const verb = item.status === 'declined' ? 'File changes declined' : item.status === 'failed' ? 'File changes failed' : 'Changed files';
      yield* writer.paragraph(`_${verb}: ${files.join(', ') || '—'}_\n`);
    }
  }

  activityLine({ phase, item }) {
    if (item.type === 'webSearch' && phase === 'start') return `_Web search${item.query ? `: ${head(String(item.query), 200)}` : ''}_`;
    if (item.type === 'mcpToolCall' && phase === 'start') return `_Tool ${item.server}.${item.tool}_`;
    if (item.type === 'imageView' && phase === 'start') return `_Viewed image ${item.path}_`;
    if (item.type === 'contextCompaction' && phase === 'end') return '_Codex compacted its context._';
    if (item.type === 'collabAgentToolCall' && phase === 'start') return `_Codex agent tool: ${item.tool}_`;
    return '';
  }

  /** A DSH tool result as Codex dynamic-tool output. */
  async toolOutput(message) {
    if (!message) return { contentItems: [{ type: 'inputText', text: 'DeepSeek Harness returned no result for this tool call.' }], success: false };
    const items = [];
    for (const block of Array.isArray(message.content) ? message.content : []) {
      if (!block) continue;
      if (block.type === 'text' && block.text) items.push({ type: 'inputText', text: block.text });
      else if (block.type === 'image' && block.attachment) {
        try {
          const stored = await this.host.readImage(block.attachment);
          items.push({ type: 'inputImage', imageUrl: `data:${stored.mediaType};base64,${Buffer.from(stored.data).toString('base64')}` });
        } catch {
          items.push({ type: 'inputText', text: '[image result omitted]' });
        }
      }
    }
    if (!items.length) items.push({ type: 'inputText', text: message.isError ? 'The tool failed.' : 'Done.' });
    return { contentItems: items, success: !message.isError };
  }

  // ------------------------------------------------------------ mirror tools
  /** Body of the mirror tools: wait for the Codex item this DSH call mirrors, answering its approvals on the way. */
  async mirror(kind, args, exec) {
    const sessionId = String(exec?.agent?.id ?? '');
    const run = this.runs.get(sessionId);
    const turn = run && run.turn;
    const state = turn && args && typeof args.item_id === 'string' ? turn.items.get(args.item_id) : undefined;
    if (!state || state.mode !== 'card' || state.claimed || (state.item.type === 'fileChange') !== (kind === 'fileChange')) {
      throw new CodexError('not-a-live-item', 'This tool only mirrors an action the Codex harness is performing right now; it cannot be called directly.');
    }
    state.claimed = true;
    const signal = exec.signal;
    while (!state.finished) {
      if (signal?.aborted) {
        this.interrupt(run);
        throw new CodexError('aborted', 'Stopped by the user.');
      }
      let request = state.requests.shift();
      // With no stream attached, a waiting card also answers thread-level requests so Codex never deadlocks.
      if (!request && !run.attached) request = turn.requests.shift();
      if (request) {
        await this.answerRequest(run, request, { callId: exec.callId, signal });
        continue;
      }
      await run.wait(signal);
    }
    const item = state.item || {};
    if (kind === 'fileChange') {
      const changes = Array.isArray(item.changes) ? item.changes : [];
      let budget = 60_000;
      const diffs = [];
      for (const c of changes.slice(0, 50)) {
        const texts = diffToTexts(head(String(c.diff ?? ''), Math.max(0, budget)), c.kind);
        budget -= (texts.oldText || '').length + texts.newText.length;
        diffs.push({ path: String(c.path), oldText: texts.oldText, newText: texts.newText });
        if (budget <= 0) break;
      }
      return { status: String(item.status || 'completed'), files: changes.map((c) => ({ path: String(c.path), kind: changeKind(c) })), diffs };
    }
    return {
      status: String(item.status || 'completed'),
      exit_code: typeof item.exitCode === 'number' ? item.exitCode : null,
      duration_ms: typeof item.durationMs === 'number' ? item.durationMs : null,
      output: tail(String(item.aggregatedOutput ?? state.output ?? ''), 12_000),
    };
  }

  // ---------------------------------------------------------------- one-shot
  /** Calls without a conversation (session titles and similar): an ephemeral read-only thread without tools. */
  async *oneShot(options) {
    const signal = options.signal;
    const writer = new ChunkWriter();
    const queue = [];
    let wake = null;
    const collector = {
      onNotification: (method, p) => {
        if (method === 'item/agentMessage/delta') queue.push({ t: 'text', delta: p.delta });
        else if (method === 'turn/completed') queue.push({ t: 'end', turn: p.turn });
        else if (method === 'thread/tokenUsage/updated') queue.push({ t: 'usage', usage: p.tokenUsage && p.tokenUsage.last });
        else return;
        wake?.();
      },
    };
    let threadId = null;
    let turnId = null;
    let finished = false;
    try {
      await this.server.ensure();
      if (!this.account.known) await this.refreshAccount();
      if (!this.account.account && this.account.requiresOpenaiAuth) {
        yield { type: 'finish', reason: { kind: 'error', failure: { code: 'CODEX_NOT_SIGNED_IN', message: 'Codex is not signed in. Open Settings → Codex harness and sign in.' } } };
        finished = true;
        return;
      }
      const cwd = path.join(this.home || os.tmpdir(), 'scratch');
      await mkdir(cwd, { recursive: true });
      const system = [options.system, ...(options.messages || []).filter((m) => m && m.role === 'system').map((m) => textOf(m.content))].filter(Boolean).join('\n\n');
      const r = await this.server.request('thread/start', {
        cwd,
        ephemeral: true,
        sandbox: 'read-only',
        approvalPolicy: 'never',
        ...(options.model ? { model: options.model } : {}),
        baseInstructions: (system || 'You are a concise assistant.') + '\n\nReply with text only. Do not run commands or call tools.',
      });
      threadId = r.thread.id;
      this.byThread.set(threadId, collector);
      const body = (options.messages || []).filter((m) => m && m.role !== 'system').map((m) => {
        const text = textOf(m.content);
        return text ? `${m.role === 'assistant' ? 'Assistant' : m.role === 'tool' ? 'Tool result' : 'User'}: ${text}` : '';
      }).filter(Boolean);
      const single = (options.messages || []).filter((m) => m && m.role !== 'system');
      const text = single.length === 1 ? textOf(single[0].content) : body.join('\n\n');
      const started = await this.server.request('turn/start', {
        threadId,
        input: [{ type: 'text', text: text || 'Hello.', text_elements: [] }],
        ...(options.reasoningEffort ? { effort: String(options.reasoningEffort) } : {}),
      });
      turnId = started && started.turn && started.turn.id;
      let usage = null;
      while (true) {
        if (signal?.aborted) break;
        const event = queue.shift();
        if (!event) {
          await new Promise((resolve) => {
            wake = resolve;
            signal?.addEventListener?.('abort', resolve, { once: true });
          });
          wake = null;
          continue;
        }
        if (event.t === 'text') yield* writer.text(event.delta);
        else if (event.t === 'usage') usage = addUsage(usage, event.usage);
        else if (event.t === 'end') {
          finished = true;
          yield* writer.close();
          const u = toDshUsage(usage);
          if (u) yield { type: 'usage', usage: u };
          if (event.turn && event.turn.status === 'failed') yield { type: 'finish', reason: { kind: 'error', failure: failureOf(event.turn.error) } };
          else yield { type: 'finish', reason: { kind: 'stop' } };
          return;
        }
      }
      finished = true;
      yield* writer.close();
      yield { type: 'finish', reason: { kind: 'aborted', failure: { code: 'ABORTED', message: 'Stopped.' } } };
    } catch (e) {
      if (!finished) {
        finished = true;
        yield* writer.close();
        yield { type: 'finish', reason: { kind: 'error', failure: { code: 'CODEX_UNAVAILABLE', message: `Codex could not answer: ${errText(e)}` } } };
      }
    } finally {
      if (threadId) {
        this.byThread.delete(threadId);
        if (!finished && turnId) this.server.request('turn/interrupt', { threadId, turnId }, 10_000).catch(() => {});
        this.server.request('thread/unsubscribe', { threadId }, 10_000).catch(() => {});
      }
    }
  }

  stream(options) {
    return options.sessionId !== undefined && options.purpose === undefined ? this.converse(options) : this.oneShot(options);
  }
}

// ------------------------------------------------------------------ adapter
/** The LLM adapter face of the harness. */
export class CodexHarnessAdapter extends LlmAdapterBase {
  constructor(harness) {
    super();
    this.harness = harness;
  }

  providerInfo(provider) {
    return { id: provider, name: PROVIDER_NAME };
  }

  /** No automatic retries: a repeated request would run the same Codex turn twice. */
  providerRetryPolicy() {
    return Object.freeze({ mode: 'normal', maxRetries: 0, retryableCodes: Object.freeze(['TRANSPORT']), initialDelayMs: 500, maxDelayMs: 10_000, jitterRatio: 0.1 });
  }

  imageRequestPricing() {
    return undefined;
  }

  imageRequestTarget(_provider, _model, image) {
    return { width: image.width, height: image.height, maxImageBytes: image.bytes, imageTargetBytes: image.bytes };
  }

  listModels() {
    return this.harness.listModels();
  }

  async resolveModel(_provider, model) {
    if (!this.harness.models) await this.harness.loadModels().catch(() => {});
    return this.harness.resolveModel(model);
  }

  async prepareCall(provider, model, signal) {
    return { model: await this.resolveModel(provider, model, signal), stream: (options) => this.stream(options) };
  }

  stream(options) {
    return this.harness.stream(options);
  }
}

// ------------------------------------------------------------- mirror tools
const parseArgs = (args) => (typeof args === 'string' ? JSON.parse(args) : args ?? {});

export function mirrorToolDefinitions(harness) {
  const note = 'Display mirror of an action the Codex harness performs itself. Never call it directly: a call that does not match a running Codex action fails.';
  return [
    {
      name: MIRROR_COMMAND,
      description: `Shows a shell command that Codex is running and its result. ${note}`,
      parameters: {
        type: 'object',
        properties: {
          item_id: { type: 'string', description: 'Id of the running Codex command.' },
          command: { type: 'string', description: 'The command as Codex runs it.' },
          cwd: { type: 'string', description: 'Working directory of the command.' },
        },
        required: ['item_id', 'command'],
        additionalProperties: false,
      },
      output: {
        schema: {
          type: 'object',
          properties: { status: { type: 'string' }, exit_code: { type: 'integer' }, duration_ms: { type: 'number' }, output: { type: 'string' } },
          required: ['status'],
        },
        render: (_args, value) => {
          const code = value.exit_code == null ? '' : `, exit ${value.exit_code}`;
          const time = value.duration_ms == null ? '' : `, ${(value.duration_ms / 1000).toFixed(1)}s`;
          return [{ type: 'text', text: `Codex command ${value.status}${code}${time}.${value.output ? `\n${tail(String(value.output), 6000)}` : ''}` }];
        },
        presentationMeta: (_args, value) => ({ output: tail(String(value.output ?? ''), 12_000), exitCode: value.exit_code ?? null, status: value.status }),
      },
      isConcurrencySafe: () => true,
      presentCall: (args) => {
        const input = args && typeof args === 'object' ? args : {};
        return { card: 'terminal', title: head(String(input.command ?? 'command'), 2000), ...(input.cwd ? { cwd: String(input.cwd) } : {}) };
      },
      presentResult: (_args, result) => {
        const meta = result && result.meta && typeof result.meta === 'object' ? result.meta : null;
        if (!meta || result.isError) return undefined;
        const declined = meta.status === 'declined' ? 'Declined by the user.' : meta.status === 'interrupted' ? 'Stopped.' : '';
        return { card: 'terminal', output: String(meta.output || declined), ...(typeof meta.exitCode === 'number' ? { exitCode: meta.exitCode } : {}) };
      },
      execute: (args, exec) => harness.mirror('command', parseArgs(args), exec),
    },
    {
      name: MIRROR_FILE_CHANGE,
      description: `Shows file changes that Codex is applying. ${note}`,
      parameters: {
        type: 'object',
        properties: {
          item_id: { type: 'string', description: 'Id of the running Codex file change.' },
          files: {
            type: 'array',
            description: 'Files Codex is changing.',
            items: { type: 'object', properties: { path: { type: 'string' }, kind: { type: 'string' } }, required: ['path'] },
          },
        },
        required: ['item_id'],
        additionalProperties: false,
      },
      output: {
        schema: {
          type: 'object',
          properties: { status: { type: 'string' }, files: { type: 'array', items: { type: 'object', properties: { path: { type: 'string' }, kind: { type: 'string' } } } } },
          required: ['status'],
        },
        render: (_args, value) => [{ type: 'text', text: `Codex file changes ${value.status}: ${(value.files || []).map((f) => `${f.path} (${f.kind})`).join(', ') || 'none'}.` }],
        presentationMeta: (_args, value) => ({ status: value.status, diffs: Array.isArray(value.diffs) ? value.diffs : [] }),
      },
      isConcurrencySafe: () => true,
      presentCall: (args) => {
        const input = args && typeof args === 'object' ? args : {};
        const files = Array.isArray(input.files) ? input.files : [];
        return { card: 'generic', title: fileChangeTitle(files), kind: 'edit', locations: files.slice(0, 20).map((f) => ({ path: String(f.path) })) };
      },
      presentResult: (args, result) => {
        const meta = result && result.meta && typeof result.meta === 'object' ? result.meta : null;
        if (!meta || result.isError || !Array.isArray(meta.diffs) || meta.diffs.length === 0 || meta.status !== 'completed') return undefined;
        const input = args && typeof args === 'object' ? args : {};
        const files = Array.isArray(input.files) ? input.files : [];
        return { card: 'diff', title: fileChangeTitle(files.length ? files : meta.diffs), diffs: meta.diffs };
      },
      execute: (args, exec) => harness.mirror('fileChange', parseArgs(args), exec),
    },
  ];
}

// --------------------------------------------------------------- http route
function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(new CodexError('too-large', 'Request too large.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

const isOwner = (peer) => !!(peer && peer.principal && peer.principal.kind === 'owner');

/** Owner-only JSON RPC for the Settings section: account state and sign-in. */
export function createRpcHandler(harness) {
  const methods = {
    status: (a) => harness.status({ refresh: !!(a && a.refresh) }),
    login: (a) => harness.login(a.mode, a.apiKey),
    cancelLogin: () => harness.cancelLogin(),
    logout: () => harness.logout(),
    restart: async () => {
      harness.server.stop();
      await sleep(1800);
      return harness.status({ refresh: true });
    },
  };
  return async (req, res, peer) => {
    const send = (status, body) => {
      if (res.headersSent) return;
      res.statusCode = status;
      res.setHeader('content-type', 'application/json; charset=utf-8');
      res.setHeader('cache-control', 'no-store');
      res.end(JSON.stringify(body));
    };
    if (req.method !== 'POST') return send(405, { ok: false, error: { code: 'method', message: 'POST only' } });
    if (!isOwner(peer)) return send(403, { ok: false, error: { code: 'forbidden', message: 'Owner only' } });
    if (req.headers['x-dsh-codex-harness'] !== '1' || !String(req.headers['content-type'] || '').startsWith('application/json')) {
      return send(403, { ok: false, error: { code: 'forbidden', message: 'Bad request headers' } });
    }
    let payload;
    try {
      payload = JSON.parse(await readBody(req));
    } catch (error) {
      return send(400, { ok: false, error: { code: 'bad-request', message: errText(error) } });
    }
    const fn = payload && typeof payload.method === 'string' ? methods[payload.method] : undefined;
    if (!fn) return send(404, { ok: false, error: { code: 'unknown-method', message: 'Unknown method' } });
    try {
      send(200, { ok: true, value: await fn(payload.args || {}) });
    } catch (error) {
      send(200, { ok: false, error: { code: error instanceof CodexError ? error.code : 'internal', message: errText(error) } });
    }
  };
}

// -------------------------------------------------------------------- plugin
/** The DSH services the engine needs, read lazily so optional ones may be absent. */
export function createHost(ctx) {
  const sessionOf = (sessionId) => {
    const agent = ctx.get('agents')?.get(sessionId);
    return { agent, session: agent?.session ?? ctx.get('sessions')?.get(sessionId) };
  };
  return {
    log(level, message) {
      const logger = ctx.logger;
      if (logger && typeof logger[level] === 'function') logger[level](message);
    },
    agentOf: (sessionId) => sessionOf(sessionId).agent,
    cwdOf(sessionId) {
      const { session } = sessionOf(sessionId);
      const wd = ctx.get('workingDirectory');
      let dir;
      try {
        dir = session && wd ? wd.get(session) : undefined;
      } catch {
        dir = undefined;
      }
      return dir || session?.header?.cwd || wd?.defaultDirectory || os.homedir();
    },
    permissionsOf(sessionId) {
      const { session } = sessionOf(sessionId);
      let sandbox = 'workspace-write';
      let writableRoots = [];
      const policy = ctx.get('sandboxPolicy');
      try {
        if (policy) {
          const resolved = policy.resolve(session ? { session } : {});
          sandbox = resolved.mode || sandbox;
          writableRoots = [...(resolved.additionalWritableRoots || [])];
        }
      } catch {
        /* keep the default */
      }
      let approval = 'ask';
      const service = ctx.get('approval');
      try {
        if (service) approval = (session && service.overrideOf(session)) || service.config?.policy || 'ask';
      } catch {
        /* keep the default */
      }
      return { sandbox, approval, writableRoots };
    },
    toolGuidance(toolName, sessionId, available) {
      const { agent } = sessionOf(sessionId);
      const def = ctx.tools.get(toolName, agent);
      const text = def && def.guidance ? def.guidance.text : undefined;
      return typeof text === 'function' ? text(available || []) : text;
    },
    async requestApproval({ sessionId, toolName, callId, reason, displayReason, signal }) {
      const { agent } = sessionOf(sessionId);
      const service = ctx.get('approval');
      if (!agent || !service) return 'unavailable';
      return service.request({ agent, toolName, ...(callId ? { callId } : {}), reason, displayReason, ...(signal ? { signal } : {}) });
    },
    async askUser({ sessionId, questions, signal }) {
      const { agent } = sessionOf(sessionId);
      const service = ctx.get('userQuestions');
      if (!agent || !service) throw new Error('No way to ask the user in this session.');
      return service.ask({ questions, agent, ...(signal ? { signal } : {}) });
    },
    imagePath: (ref) => ctx.get('attachments')?.imageHostPath(ref),
    async readImage(ref) {
      const stored = await ctx.get('attachments').readImage(ref);
      return { data: stored.data, mediaType: stored.ref?.mediaType || ref.mediaType };
    },
    appendContext: (sessionId) => globalThis[APPEND_SOURCES]?.contextFor?.(sessionId) ?? null,
  };
}

export function apply(ctx, rawConfig) {
  const config = normalizeConfig(rawConfig);
  const dshHome = process.env.DSH_HOME || path.join(os.homedir(), '.dsh');
  const home = path.join(dshHome, 'plugins', 'codex-harness');
  const server = new AppServer();
  const store = createThreadStore(path.join(home, 'threads.json'));
  const harness = new Harness({ server, store, host: createHost(ctx), config, home });
  ctx.effect(() => () => harness.dispose(), 'codex-harness: app-server');

  // The provider route.
  const adapter = new CodexHarnessAdapter(harness);
  let registration = null;
  ctx.effect(() => {
    registration = ctx.llm.registerAdapter([PROVIDER], adapter);
    return () => {
      const release = registration;
      registration = null;
      release();
    };
  }, 'codex-harness: provider route');
  // A sign-in, a sign-out or another account changes the catalog: re-announce the route so model pickers reload it.
  harness.onCatalogChange = () => registration?.replace([PROVIDER]);

  // Mirror tools exist for every agent; agents on another model do not see them.
  for (const tool of mirrorToolDefinitions(harness)) ctx.effect(() => ctx.tools.register(tool), `codex-harness: ${tool.name}`);
  const hidden = new Map();
  const sync = (agent, provider) => {
    if (!agent || !agent.ctx) return;
    let selected = provider;
    if (selected === undefined) {
      try {
        selected = agent.model?.current?.()?.provider;
      } catch {
        selected = undefined;
      }
    }
    const onCodex = selected === PROVIDER;
    const lift = hidden.get(agent);
    if (onCodex && lift) {
      hidden.delete(agent);
      lift();
    } else if (!onCodex && !lift) {
      try {
        hidden.set(agent, agent.ctx.tools.restrict({ deny: MIRROR_TOOLS }));
      } catch (error) {
        harness.log('warn', `codex-harness: could not hide the mirror tools from ${agent.id} (${errText(error)})`);
      }
    }
  };
  ctx.effect(() => () => {
    for (const lift of hidden.values()) {
      try {
        lift();
      } catch {
        /* the agent is gone */
      }
    }
    hidden.clear();
  }, 'codex-harness: mirror tool visibility');
  ctx.on('agent/created', ({ agent }) => {
    sync(agent);
  });
  ctx.on('agent/disposed', ({ agent }) => {
    hidden.delete(agent);
    const run = harness.runs.get(String(agent.id));
    if (run) harness.interrupt(run);
  });
  ctx.on('session/event', (session, event) => {
    if (event && event.type === 'model/selection') sync(ctx.get('agents')?.get(session.id), event.data && event.data.provider);
  });
  ctx.on('agent/status', ({ agent, status }) => {
    if (status === 'idle') harness.onAgentIdle(String(agent.id));
  });
  try {
    for (const agent of ctx.get('agents')?.list() ?? []) sync(agent);
  } catch {
    /* agents appear later through agent/created */
  }

  // Settings section backend.
  ctx.inject(['webServer'], (inner) => {
    inner.effect(() => inner.webServer.register({ kind: 'exact', path: RPC_ROUTE, auth: 'required', handler: createRpcHandler(harness) }), 'codex-harness: rpc route');
  });

  // Warm the model catalog so the model picker has entries at once, and record what this start found.
  harness.loadModels().catch(() => undefined).then(async () => {
    if (harness.disposed) return;
    let providers = [];
    let models = [];
    try {
      providers = ctx.llm.listProviders().filter((p) => p.id === PROVIDER);
      models = (await ctx.llm.listModels(PROVIDER)).map((m) => m.id);
    } catch (error) {
      models = [`error: ${errText(error)}`];
    }
    await mkdir(home, { recursive: true });
    const client = server.info && typeof server.info.userAgent === 'string' ? server.info.userAgent : null;
    await writeFile(path.join(home, 'diagnostics.json'), JSON.stringify({ version: VERSION, startedAt: new Date().toISOString(), codexCli: codexCliVersion(), client, runtime: RUNTIME, providers, models, display: config.display, serviceTier: config.serviceTier, tools: config.tools }, null, 2), 'utf8');
  }).catch(() => {});
}
