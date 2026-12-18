import os from 'node:os';
import path from 'node:path';
import { AppendError, asText, errText } from './lib/paths.js';
import { createService } from './lib/service.js';
import { readSshConfig } from './lib/ssh.js';

export const inject = ['tools', 'webServer'];

const RPC_ROUTE = '/x/append-sources/rpc';
const EVENTS_ROUTE = '/x/append-sources/events';
const MAX_BODY = 256 * 1024;
const CONTEXT_NAME = 'append-sources:list';
/** After the built-in runtime facts (working directory 100 … plugin CLIs 220). */
const CONTEXT_ORDER = 230;
const CLONE_WAIT_MS = 100_000;
/** Other harness plugins read the model-facing text of a session through this process-wide handle. */
const CONTRACT = Symbol.for('dsh.append-sources');

const GUIDANCE = [
  '# Appended sources',
  'The session context lists the reference sources the user appended. When the user gives you a folder, a repository URL, or a path on an SSH host to keep as reference, add it with `append_add`.',
  'For a git repository, pass the address exactly as the user gave it (kind: git, url only): clone URLs, browser URLs of a branch, tag, commit, folder or file on Gitea, GitHub or GitLab, git@host:owner/repo, and owner/repo all work; the branch and folder are read from the address, and company Gitea repositories use the Gitea profile automatically.',
  'Passwords and host-key trust come only from the user, in the Append dialog (+ Append above the message box); do not ask for them in chat.',
].join('\n');

const parseArgs = (args) => (typeof args === 'string' ? JSON.parse(args) : args ?? {});
const toolError = (error) => (error instanceof AppendError ? new Error(`${error.message} [${error.code}]`) : error);
const sessionOf = (exec) => {
  const id = String(exec?.agent?.id ?? '');
  if (!id) throw new Error('This tool needs a session.');
  return id;
};

function describeSource(s) {
  const status = s.status.state === 'ready' || s.status.state === 'connected' || s.status.state === 'idle' ? '' : ` [${s.status.state}${s.status.message ? ': ' + s.status.message : ''}]`;
  const flags = s.isDefault ? ' (workspace default)' : '';
  const purpose = s.description ? `\n    purpose: ${s.description}` : '';
  if (s.kind === 'local') return `- local "${s.name}": ${s.path}${status}${flags}${purpose}`;
  if (s.kind === 'git') return `- git "${s.name}": ${s.url}${s.ref ? ' @ ' + s.ref : s.branch ? ' @ ' + s.branch : ''}${s.subpath ? ' (folder ' + s.subpath + ')' : ''}${s.file ? ' [file ' + s.file + ']' : ''} -> ${s.path}${s.head ? ' (commit ' + s.head.slice(0, 10) + ')' : ''}${status}${flags}${purpose}`;
  return `- ssh "${s.name}": host ${s.host}, root ${s.root}${status}${flags}${purpose}`;
}

const sshTitle = (verb, a) => `${verb} ${a && a.source ? a.source + ':' : 'ssh:'}${a && a.path ? a.path : '/'}`;

// --------------------------------------------------------------------- tools
function registerTools(ctx, service) {
  const text = { schema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] }, render: (_a, v) => [{ type: 'text', text: v.text }] };
  const register = (definition) => ctx.effect(() => ctx.tools.register(definition), `append-sources: ${definition.name}`);
  const sourceParam = { type: 'string', description: 'Name of an appended SSH source. Optional when the session has exactly one.' };

  /** Ask the user one yes/no question; false when they decline, an error when nobody can be asked. */
  async function confirm(exec, question, detail, yes) {
    const questions = ctx.get('userQuestions');
    if (!questions) throw new AppendError('user-needed', 'The user must do this in the Append dialog (+ Append → SSH path).');
    let answer;
    try {
      answer = await questions.ask({ questions: [{ id: 'confirm', header: 'Append', question, detail, options: [{ label: yes }, { label: 'Cancel' }] }], agent: exec.agent, signal: exec.signal });
    } catch (error) {
      throw new AppendError('user-needed', `The user could not be asked (${errText(error)}). They can do this in the Append dialog (+ Append → SSH path).`);
    }
    const item = answer && Array.isArray(answer.answers) ? answer.answers[0] : undefined;
    return !!item && Array.isArray(item.selected) && item.selected.includes(yes);
  }

  async function addSsh(exec, sessionId, input) {
    const root = asText(input.path);
    const { host, created } = await service.ssh.ensureHost(asText(input.host));
    try {
      await service.ssh.check(host.id);
    } catch (error) {
      if (!(error instanceof AppendError)) throw error;
      if (error.code === 'host-key-unknown') {
        const d = error.details || {};
        const ok = await confirm(
          exec,
          `Trust the SSH host key of ${host.name} (${host.username}@${host.host}:${host.port}) and let the AI read ${root} there?`,
          `First connection to this host. Fingerprint: ${d.keyType || ''} ${d.fingerprint || ''}. Check it against the server before trusting.`,
          'Trust and append',
        );
        if (!ok) {
          if (created) await service.ssh.removeHost(host.id);
          throw new AppendError('declined', 'The user declined to trust the host key; nothing was appended.');
        }
        await service.ssh.trustHost(host.id, d.fingerprint, d.keyType);
        return service.add(sessionId, { kind: 'ssh', host: host.id, root, name: input.name, description: input.description, workspaceDefault: !!input.workspace_default });
      }
      if (error.code === 'host-key-changed') throw new AppendError(error.code, `${error.message} Only the user can accept a changed key, under + Append → SSH path.`);
      if (error.code === 'auth-failed' || error.code === 'auth-missing' || error.code === 'key-unreadable') {
        throw new AppendError(error.code, `${error.message} Ask the user to fix the host's sign-in under + Append → SSH path; credentials are only entered there.`);
      }
      throw error;
    }
    const ok = await confirm(exec, `Let the AI read ${root} on ${host.name} (${host.username}@${host.host})?`, 'Read-only: the AI can list, read and search files under this path.', 'Append');
    if (!ok) throw new AppendError('declined', 'The user declined; nothing was appended.');
    return service.add(sessionId, { kind: 'ssh', host: host.id, root, name: input.name, description: input.description, workspaceDefault: !!input.workspace_default });
  }

  register({
    name: 'append_list',
    description: 'List the reference sources appended to this session: local folders and git clones with their paths on this machine, and SSH sources with host and root.',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
    output: text,
    guidance: { section: 'append-sources', order: 'TOOLS_SDK', text: GUIDANCE },
    isConcurrencySafe: () => true,
    presentCall: () => ({ card: 'generic', title: 'List appended sources', kind: 'read' }),
    async execute(_args, exec) {
      try {
        const sources = await service.list(sessionOf(exec));
        return { text: sources.length ? `Appended sources (${sources.length}):\n${sources.map(describeSource).join('\n')}` : 'No sources are appended to this session.' };
      } catch (error) {
        throw toolError(error);
      }
    },
  });

  register({
    name: 'append_add',
    description:
      'Append a reference source to this session: a local folder, a git repository (cloned shallowly on this machine), or a folder on an SSH host (read-only; the user confirms it). Returns where to read it.',
    parameters: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['local', 'git', 'ssh'] },
        path: { type: 'string', description: 'local: absolute folder path on this machine. ssh: absolute folder path on the host.' },
        url: { type: 'string', description: 'git: the address as the user gave it. Clone URL, browser URL (a branch, tag, commit, folder or file page on Gitea, GitHub or GitLab), git@host:owner/repo, or owner/repo (company Gitea first when a profile exists, else GitHub). This alone is enough.' },
        ref: { type: 'string', description: 'git: branch, tag, or commit; only to override the address. Omit for the one in the address or the default branch.' },
        subpath: { type: 'string', description: 'git: folder inside the repository to append; only to override the address.' },
        host: { type: 'string', description: 'ssh: name of a host the user registered, or an alias from ~/.ssh/config that signs in with a key file.' },
        name: { type: 'string', description: 'Short name you and the user call the source by; defaults to the folder or repository name.' },
        description: { type: 'string', description: 'What the source is for, in one line.' },
        workspace_default: { type: 'boolean', description: 'Also append it to new sessions of this workspace. Default false.' },
      },
      required: ['kind'],
      additionalProperties: false,
    },
    output: text,
    presentCall: (a) => ({ card: 'generic', title: `Append ${a && a.kind ? a.kind + ' ' : ''}${(a && (a.name || a.url || (a.host ? a.host + ':' : '') + (a.path || ''))) || 'source'}`.trim(), kind: 'other' }),
    async execute(args, exec) {
      const input = parseArgs(args);
      const sessionId = sessionOf(exec);
      try {
        let source;
        if (input.kind === 'ssh') source = await addSsh(exec, sessionId, input);
        else if (input.kind === 'git') {
          source = await service.add(sessionId, { kind: 'git', url: input.url, ref: input.ref, subpath: input.subpath, name: input.name, description: input.description, workspaceDefault: !!input.workspace_default });
          // Wait for the clone so the path is readable, but not longer than a tool call may take.
          let timer;
          const waited = await Promise.race([
            service.waitForGit(source.id).then(() => 'done', (error) => error),
            new Promise((resolve) => {
              timer = setTimeout(() => resolve('pending'), CLONE_WAIT_MS);
            }),
          ]);
          clearTimeout(timer);
          if (waited instanceof Error) throw waited;
          source = (await service.list(sessionId)).find((s) => s.id === source.id) || source;
          if (waited === 'pending') return { text: `Appended "${source.name}"; the clone is still running. It will be at ${source.path}; call append_list to see when it is ready.` };
        } else {
          source = await service.add(sessionId, { kind: 'local', path: input.path, name: input.name, description: input.description, workspaceDefault: !!input.workspace_default });
        }
        return { text: `Appended:\n${describeSource(source)}` };
      } catch (error) {
        throw toolError(error);
      }
    },
  });

  register({
    name: 'append_remove',
    description: 'Remove a source from this session. The files, the clone, and the SSH host stay as they are, and the source stays in the library.',
    parameters: { type: 'object', properties: { source: { type: 'string', description: 'Name of the appended source.' } }, required: ['source'], additionalProperties: false },
    output: text,
    presentCall: (a) => ({ card: 'generic', title: `Remove appended source ${a && a.source ? a.source : ''}`.trim(), kind: 'other' }),
    async execute(args, exec) {
      try {
        const removed = await service.remove(sessionOf(exec), asText(parseArgs(args).source));
        return { text: `Removed "${removed.name}" from this session.` };
      } catch (error) {
        throw toolError(error);
      }
    },
  });

  register({
    name: 'ssh_ls',
    description: 'List a directory of an appended SSH source: names, types, and sizes.',
    parameters: {
      type: 'object',
      properties: { source: sourceParam, path: { type: 'string', description: 'Directory, relative to the source root or absolute inside it; omit for the root.' } },
      additionalProperties: false,
    },
    output: text,
    isConcurrencySafe: () => true,
    presentCall: (a) => ({ card: 'generic', title: sshTitle('List', a), kind: 'read' }),
    async execute(args, exec) {
      const input = parseArgs(args);
      try {
        const source = await service.pick(sessionOf(exec), input.source, 'ssh');
        const r = await service.ssh.sourceList(source.hostId, source.root, input.path);
        const rows = r.entries.map((e) => (e.type === 'dir' || e.target === 'dir' ? `${e.name}/` : e.type === 'link' ? `${e.name} -> (${e.target})` : `${e.name}  ${e.size} B`));
        return { text: `${source.name}:${r.path} (${r.entries.length} entries${r.truncated ? ', list truncated' : ''})\n${rows.join('\n')}` };
      } catch (error) {
        throw toolError(error);
      }
    },
  });

  register({
    name: 'ssh_read',
    description: 'Read a text file of an appended SSH source, returned with line numbers.',
    parameters: {
      type: 'object',
      properties: {
        source: sourceParam,
        path: { type: 'string', description: 'File, relative to the source root or absolute inside it.' },
        offset: { type: 'integer', description: '1-based first line; defaults to 1.' },
        limit: { type: 'integer', description: 'Maximum lines; defaults to 400, at most 2000.' },
      },
      required: ['path'],
      additionalProperties: false,
    },
    output: text,
    isConcurrencySafe: () => true,
    presentCall: (a) => ({ card: 'generic', title: sshTitle('Read', a), kind: 'read' }),
    async execute(args, exec) {
      const input = parseArgs(args);
      const offset = Math.max(1, Number(input.offset) || 1);
      const limit = Math.min(2000, Math.max(1, Number(input.limit) || 400));
      try {
        const source = await service.pick(sessionOf(exec), input.source, 'ssh');
        const r = await service.ssh.sourceReadLines(source.hostId, source.root, input.path, { offset, limit });
        if (r.binary) throw new AppendError('binary', `${r.path} looks like a binary file (${r.size} bytes); it cannot be shown as text.`);
        const width = String(offset + r.lines.length).length;
        const body = r.lines.map((l, i) => `${String(offset + i).padStart(width)}: ${l}`).join('\n');
        const notes = [];
        if (r.lines.length === 0) notes.push(r.endLine < offset ? `(the file has ${r.endLine} lines)` : '(empty)');
        if (r.more) notes.push(r.scanLimited ? `(stopped after 16 MiB of a ${r.size}-byte file; use ssh_grep to locate text further in)` : `(more lines follow; continue with offset ${offset + r.lines.length})`);
        return { text: `${source.name}:${r.path} (${r.size} bytes)\n${body}${notes.length ? '\n' + notes.join('\n') : ''}` };
      } catch (error) {
        throw toolError(error);
      }
    },
  });

  register({
    name: 'ssh_find',
    description: 'Find files and folders by name under a directory of an appended SSH source.',
    parameters: {
      type: 'object',
      properties: {
        source: sourceParam,
        name: { type: 'string', description: 'Glob matched against the base name, for example *.log or config.*. Case-insensitive.' },
        path: { type: 'string', description: 'Directory to search; omit for the source root.' },
        type: { type: 'string', enum: ['file', 'dir'], description: 'Limit to files or directories.' },
        max_results: { type: 'integer', description: 'Defaults to 200, at most 1000.' },
      },
      required: ['name'],
      additionalProperties: false,
    },
    output: text,
    isConcurrencySafe: () => true,
    presentCall: (a) => ({ card: 'generic', title: `${sshTitle('Find in', a)} ${a && a.name ? a.name : ''}`.trim(), kind: 'read' }),
    async execute(args, exec) {
      const input = parseArgs(args);
      try {
        const source = await service.pick(sessionOf(exec), input.source, 'ssh');
        const r = await service.ssh.sourceFind(source.hostId, source.root, { path: input.path, name: input.name, type: input.type, maxResults: input.max_results });
        const rows = r.results.map((e) => (e.type === 'dir' ? e.path + '/' : e.path));
        const notes = [];
        if (r.truncated) notes.push(`(first ${r.results.length} results; narrow the name or the path)`);
        if (r.incomplete) notes.push('(the search stopped early; results may be incomplete)');
        return { text: `${r.results.length} match(es) for ${r.pattern} under ${source.name}:${r.path}\n${rows.join('\n')}${notes.length ? '\n' + notes.join('\n') : ''}` };
      } catch (error) {
        throw toolError(error);
      }
    },
  });

  register({
    name: 'ssh_grep',
    description: 'Search file contents under a directory (or in one file) of an appended SSH source. Returns matching lines as path:line:text.',
    parameters: {
      type: 'object',
      properties: {
        source: sourceParam,
        pattern: { type: 'string', description: 'Regular expression (extended syntax), or plain text with literal true.' },
        path: { type: 'string', description: 'Directory or file to search; omit for the source root.' },
        glob: { type: 'string', description: 'Only search files whose name matches this glob, for example *.py.' },
        literal: { type: 'boolean', description: 'Treat the pattern as plain text. Default false.' },
        ignore_case: { type: 'boolean', description: 'Default false.' },
        context: { type: 'integer', description: 'Lines of context around each match, 0-10. Default 0.' },
        max_results: { type: 'integer', description: 'Maximum output lines; defaults to 200, at most 1000.' },
      },
      required: ['pattern'],
      additionalProperties: false,
    },
    output: text,
    isConcurrencySafe: () => true,
    presentCall: (a) => ({ card: 'generic', title: `${sshTitle('Search', a)} ${a && a.pattern ? a.pattern : ''}`.trim().slice(0, 120), kind: 'read' }),
    async execute(args, exec) {
      const input = parseArgs(args);
      try {
        const source = await service.pick(sessionOf(exec), input.source, 'ssh');
        const r = await service.ssh.sourceGrep(source.hostId, source.root, {
          path: input.path,
          pattern: input.pattern,
          glob: input.glob,
          literal: !!input.literal,
          ignoreCase: !!input.ignore_case,
          context: input.context,
          maxResults: input.max_results,
        });
        if (r.lines.length === 0) return { text: `No matches for ${JSON.stringify(r.pattern)} under ${source.name}:${r.path}.${r.incomplete ? ' (the search stopped early)' : ''}` };
        const notes = [];
        if (r.truncated) notes.push(`(first ${r.lines.length} lines; narrow the pattern, the glob, or the path)`);
        if (r.incomplete) notes.push('(the search stopped early; results may be incomplete)');
        return { text: `${source.name}:${r.path}\n${r.lines.join('\n')}${notes.length ? '\n' + notes.join('\n') : ''}` };
      } catch (error) {
        throw toolError(error);
      }
    },
  });
}

// -------------------------------------------------------------------- routes
function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(new AppendError('too-large', 'Request too large'));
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

export function createRpcHandler(service) {
  const sid = (a) => {
    const value = asText(a && a.sessionId);
    if (!value) throw new AppendError('bad-request', 'sessionId is required.');
    return value;
  };
  const methods = {
    'state.get': (a) => service.state(sid(a)),
    'source.add': (a) => service.add(sid(a), { kind: a.kind, path: a.path, url: a.url, ref: a.ref, subpath: a.subpath, host: a.hostId, root: a.root, name: a.name, description: a.description, workspaceDefault: !!a.workspaceDefault }),
    'source.remove': (a) => service.remove(sid(a), asText(a.id)),
    'source.setDefault': (a) => service.setDefault(sid(a), asText(a.id), !!a.value),
    'source.update': (a) => service.update(asText(a.id), { name: a.name, description: a.description }),
    'library.append': (a) => service.appendFromLibrary(sid(a), asText(a.id), !!a.workspaceDefault),
    'library.forget': (a) => service.forget(asText(a.id)),
    'git.refresh': (a) => service.refreshGit(asText(a.id)),
    'git.inspect': (a) => service.inspectGit({ url: a.url, ref: a.ref, subpath: a.subpath }),
    'fs.list': (a) => service.browse(sid(a), asText(a.id), a.rel),
    'fs.read': (a) => service.read(sid(a), asText(a.id), a.rel),
    'fs.locate': async (a) => service.relativeIn(sid(a), asText(a.source), a.path),
    'hosts.save': (a) => service.ssh.saveHost(a || {}),
    'hosts.remove': (a) => service.ssh.removeHost(asText(a && a.id)),
    'hosts.trust': (a) => service.ssh.trustHost(asText(a && a.id), a && a.fingerprint, a && a.keyType),
    'hosts.test': (a) => service.ssh.testHost(asText(a && a.id)),
    'hosts.importConfig': () => readSshConfig(),
    'hosts.importLegacy': () => service.ssh.importLegacy(),
    'hosts.browse': (a) => service.ssh.browse(asText(a && a.id), a && a.path),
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
    // A custom header and a JSON body keep cross-site form posts out.
    if (req.headers['x-dsh-append-sources'] !== '1' || !String(req.headers['content-type'] || '').startsWith('application/json')) {
      return send(403, { ok: false, error: { code: 'forbidden', message: 'Bad request headers' } });
    }
    let payload;
    try {
      payload = JSON.parse(await readBody(req));
    } catch (error) {
      return send(400, { ok: false, error: { code: 'bad-request', message: errText(error) } });
    }
    const fn = payload && typeof payload.method === 'string' && Object.hasOwn(methods, payload.method) ? methods[payload.method] : undefined;
    if (!fn) return send(404, { ok: false, error: { code: 'unknown-method', message: 'Unknown method' } });
    try {
      send(200, { ok: true, value: await fn(payload.args || {}) });
    } catch (error) {
      const known = error instanceof AppendError;
      send(200, { ok: false, error: { code: known ? error.code : 'internal', message: errText(error), details: known ? error.details : undefined } });
    }
  };
}

/** Server-sent events: one `changed` frame whenever the session's sources, the library, or the hosts change. */
export function createEventsHandler(service) {
  return (req, res, peer) => {
    const refuse = (status) => {
      res.statusCode = status;
      res.end();
    };
    if (req.method !== 'GET') return refuse(405);
    if (!isOwner(peer)) return refuse(403);
    const sessionId = asText(new URL(req.url || '/', 'http://local').searchParams.get('session'));
    if (!sessionId) return refuse(400);
    const mine = service.rootOf(sessionId);
    res.statusCode = 200;
    res.setHeader('content-type', 'text/event-stream; charset=utf-8');
    res.setHeader('cache-control', 'no-store, no-transform');
    res.setHeader('x-accel-buffering', 'no');
    res.flushHeaders?.();
    const write = (text) => {
      try {
        res.write(text);
      } catch {
        /* closed */
      }
    };
    write('data: {"t":"ready"}\n\n');
    const off = service.onChange((changed) => {
      if (changed === '*' || changed === mine) write('data: {"t":"changed"}\n\n');
    });
    const beat = setInterval(() => write(': ping\n\n'), 20_000);
    beat.unref?.();
    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      clearInterval(beat);
      off();
    };
    req.on('close', close);
    res.on('close', close);
  };
}

// -------------------------------------------------------------------- plugin
export function apply(ctx) {
  const home = process.env.DSH_HOME || path.join(os.homedir(), '.dsh');
  const live = new Map(); // session id -> Session, while the session is in the store

  ctx.on('session/created', (session) => {
    if (session && session.id) live.set(String(session.id), session);
  });
  ctx.on('session/disposed', (session) => {
    if (session && session.id) live.delete(String(session.id));
  });

  const sessionInfo = (id) => {
    const agents = ctx.get('agents');
    let session = live.get(id);
    if (!session && agents) {
      const agent = agents.get(id);
      session = agent && agent.session;
    }
    const header = session && session.header;
    if (!header) return {};
    let turns;
    try {
      const boundary = agents && agents.turnBoundaryOf(session);
      if (boundary && typeof boundary.lastTurn === 'number') turns = boundary.lastTurn;
    } catch {
      turns = undefined;
    }
    return { parent: header.parentSession ? String(header.parentSession) : '', origin: header.origin, createdAt: header.createdAt, cwd: header.cwd, turns };
  };

  const service = createService({
    dataDir: path.join(home, 'plugins', 'append-sources'),
    credentials: () => ctx.get('credentials'),
    sessionInfo,
    workspaceRootOf: async (id) => {
      const files = ctx.get('workspaceFiles');
      const scope = files ? await files.scopeOf(id) : undefined;
      return scope ? scope.workspaceRoot : '';
    },
  });
  ctx.effect(() => () => service.dispose(), 'append-sources: connections');

  ctx.effect(() => ctx.webServer.register({ kind: 'exact', path: RPC_ROUTE, auth: 'required', handler: createRpcHandler(service) }), 'append-sources: rpc route');
  ctx.effect(() => ctx.webServer.register({ kind: 'exact', path: EVENTS_ROUTE, auth: 'required', handler: createEventsHandler(service) }), 'append-sources: event route');

  registerTools(ctx, service);

  // Native DSH agents read the list as runtime context, refreshed before each request.
  ctx.inject(['systemPrompt'], (inner) => {
    inner.effect(
      () =>
        inner.systemPrompt.context({
          name: CONTEXT_NAME,
          order: CONTEXT_ORDER,
          interpolate: false,
          text: (context) => {
            const id = (context && context.agent && context.agent.id) || (context && context.session && context.session.id);
            if (!id) return '';
            try {
              const current = service.contextFor(String(id));
              return current ? current.text : '';
            } catch {
              return '';
            }
          },
        }),
      'append-sources: prompt context',
    );
  });

  // Other harnesses (for example a Codex bridge) read the same text through a process-wide handle.
  ctx.effect(() => {
    const handle = {
      version: 1,
      contextFor: (sessionId) => {
        try {
          return service.contextFor(String(sessionId ?? ''));
        } catch {
          return null;
        }
      },
      onChange: (listener) => service.onChange(listener),
    };
    globalThis[CONTRACT] = handle;
    return () => {
      if (globalThis[CONTRACT] === handle) delete globalThis[CONTRACT];
    };
  }, 'append-sources: contract');
}

// Exposed for tests.
export const __test = { createService, createRpcHandler, createEventsHandler, registerTools };
