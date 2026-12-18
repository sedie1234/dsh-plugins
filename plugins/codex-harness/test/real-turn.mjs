/**
 * Drives the adapter engine with a fake DSH host through REAL Codex turns.
 * Needs a signed-in Codex (~/.codex/auth.json). Run: node test/real-turn.mjs [scenario ...]
 * Scenarios: offline handoff approval interrupt text guard patch sandbox refused switch delivery oneshot tier resume
 * (`offline` needs no Codex turn; `resume` runs only together with `handoff`.)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  AppServer, Harness, createThreadStore, mirrorToolDefinitions, PROVIDER, MIRROR_COMMAND, MIRROR_FILE_CHANGE, CodexHarnessAdapter,
  DEFAULT_TOOL_PATTERNS, GENERIC_TOOL, splitMessages, codexCliVersion,
} from '../index.js';

const want = new Set(process.argv.slice(2));
const on = (name) => want.size === 0 || want.has(name);
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'chx-test-'));
const work = path.join(root, 'work');
fs.mkdirSync(work);
const storeFile = path.join(root, 'threads.json');
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  - ${detail}` : ''}`);
};
const short = (v, n = 220) => { const s = typeof v === 'string' ? v : JSON.stringify(v); return s.length > n ? s.slice(0, n) + '...' : s; };

const state = { sandbox: 'read-only', approval: 'never', approvals: [], context: { revision: '1', text: 'Appended sources for this conversation: the secret word is PINEAPPLE.' } };
const host = {
  log: (level, message) => console.log(`  [host ${level}] ${message}`),
  agentOf: () => undefined,
  cwdOf: () => work,
  permissionsOf: () => ({ sandbox: state.sandbox, approval: state.approval, writableRoots: [] }),
  toolGuidance: (name) => (name === 'note_show' ? '# Notes\nUse `note_show` to show a short note in the user\'s panel.' : undefined),
  async requestApproval(request) {
    state.approvals.push({ toolName: request.toolName, callId: request.callId, reason: request.reason });
    await new Promise((r) => setTimeout(r, 150));
    return 'allowed-once';
  },
  askUser: async () => ({ answers: [] }),
  imagePath: () => undefined,
  readImage: async () => { throw new Error('no images in this test'); },
  appendContext: () => state.context,
};

function makeHarness(config = {}) {
  const server = new AppServer();
  const harness = new Harness({ server, store: createThreadStore(storeFile), host, config: { tools: [...DEFAULT_TOOL_PATTERNS, 'note_*'], ...config }, home: root });
  return { server, harness, adapter: new CodexHarnessAdapter(harness), mirrors: mirrorToolDefinitions(harness) };
}

const noteTool = { name: 'note_show', description: 'Show a short note to the user in the side panel.', parameters: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'], additionalProperties: false } };
/** Same name and shape as the append-sources SSH listing tool, to prove such tools reach Codex through the handoff. */
const sshTool = { name: 'ssh_ls', description: 'List a directory of an appended SSH source: names, types, and sizes.', parameters: { type: 'object', properties: { source: { type: 'string' }, path: { type: 'string' } }, additionalProperties: false } };

/** A small stand-in for the DSH agent loop: one user message, then steps until the model stops. */
async function runTurn(env, session, userText, { signal, onToolCall, source, extraTools = [], refuseMirror = false } = {}) {
  const tools = [noteTool, sshTool, ...extraTools, ...env.mirrors.map((t) => ({ name: t.name, description: t.description, parameters: t.parameters }))];
  session.messages.push({ id: randomUUID(), role: 'user', source: source || { kind: 'user' }, content: userText ? [{ type: 'text', text: userText }] : [] });
  const log = { steps: 0, text: '', reasoning: '', calls: [], results: [], finish: null, usage: [] };
  for (;;) {
    log.steps += 1;
    const blocks = [];
    let finish = null;
    const open = new Map();
    for await (const chunk of env.adapter.stream({ provider: PROVIDER, model: session.model, reasoningEffort: session.effort, messages: [...session.messages], tools, sessionId: session.id, signal })) {
      if (chunk.type === 'block-start') open.set(chunk.index, chunk.blockType);
      else if (chunk.type === 'block-end') blocks.push(chunk.block);
      else if (chunk.type === 'usage') log.usage.push(chunk.usage);
      else if (chunk.type === 'finish') finish = chunk.reason;
    }
    log.finish = finish;
    for (const b of blocks) {
      if (b.type === 'text') log.text += b.text;
      else if (b.type === 'reasoning') log.reasoning += b.text;
    }
    if (blocks.length) session.messages.push({ id: randomUUID(), role: 'assistant', source: { kind: 'model', provider: PROVIDER, model: session.model }, content: blocks });
    if (!finish || finish.kind !== 'tool-calls') break;
    const calls = blocks.filter((b) => b.type === 'tool-call');
    await Promise.all(calls.map(async (call) => {
      log.calls.push({ name: call.name, args: JSON.parse(call.arguments) });
      onToolCall?.(call);
      let text;
      let isError = false;
      const mirror = env.mirrors.find((t) => t.name === call.name);
      try {
        if (mirror && refuseMirror) {
          isError = true;
          text = `Tool "${call.name}" was denied by a DSH guard; its body was not executed.`;
          log.results.push({ name: call.name, refused: true });
        } else if (mirror) {
          const value = await mirror.execute(JSON.parse(call.arguments), { agent: { id: session.id }, callId: call.id, signal });
          const view = mirror.presentResult(JSON.parse(call.arguments), { isError: false, content: [], meta: mirror.output.presentationMeta(null, value) });
          log.results.push({ name: call.name, value, view, callView: mirror.presentCall(JSON.parse(call.arguments)) });
          text = mirror.output.render(null, value)[0].text;
        } else if (call.name === 'note_show') {
          text = 'The note is now shown in the panel.';
          log.results.push({ name: call.name, value: text });
        } else if (call.name === 'ssh_ls') {
          text = 'dir  logs/\nfile readme-KIWI.txt  120 bytes';
          log.results.push({ name: call.name, value: text });
        } else {
          text = `Tool ${call.name} ran.`;
          log.results.push({ name: call.name, value: text });
        }
      } catch (e) {
        isError = true;
        text = `Error: ${e.message}`;
        log.results.push({ name: call.name, error: e.message });
      }
      session.messages.push({ id: randomUUID(), role: 'tool', source: { kind: 'tool', callId: call.id }, toolCallId: call.id, content: [{ type: 'text', text }], isError });
    }));
    if (signal?.aborted) break;
  }
  return log;
}

const env = makeHarness();
const threads = new Set();
const noteThreads = () => { try { for (const s of Object.values(JSON.parse(fs.readFileSync(storeFile, 'utf8')).sessions)) if (s.threadId) threads.add(s.threadId); } catch { /* none yet */ } };
let current = env;
try {
  const models = await env.adapter.listModels(PROVIDER);
  console.log('models:', models.map((m) => m.id).join(', '));
  check('model catalog', models.length > 0 && models.every((m) => m.provider === PROVIDER));
  const model = models[0].id;
  const info = await env.adapter.resolveModel(PROVIDER, model);
  check('resolveModel', info.id === model && info.context.contextWindow > 1e8 && info.reasoning.efforts.length > 0, `efforts ${info.reasoning.efforts.map((e) => e.id).join('/')} default ${info.reasoning.defaultEffort}`);
  const effort = info.reasoning.efforts.some((e) => e.id === 'low') ? 'low' : info.reasoning.efforts[0].id;
  const session = { id: `test-${randomUUID()}`, model, effort, messages: [] };

  if (on('offline')) {
    console.log('\n== offline checks (no Codex turn)');
    const names = ['ssh_ls', 'ssh_read', 'ssh_find', 'ssh_grep', 'append_list', 'append_add', 'append_remove', 'graph_set', 'graph_update', 'graph_get', 'graph_list', 'graph_remove', 'graph_build', 'diagram_set', 'diagram_get', 'pdf_open', 'pdf_notes_get', 'pdf_note_resolve', 'present', 'ask_user_question', 'image_generate'];
    const denied = ['pwsh', 'read', 'write', 'edit', 'apply_patch', 'subagent', 'plugin_manager', MIRROR_COMMAND, MIRROR_FILE_CHANGE, GENERIC_TOOL];
    const passed = env.harness.exposedTools([...names, ...denied].map((name) => ({ name }))).map((t) => t.name);
    check('allowlist: append, ssh, graph, diagram and PDF tools pass; DSH file and shell tools do not', passed.join(',') === names.join(','), passed.filter((n) => !names.includes(n)).join(',') || `${passed.length} tools`);
    const specs = env.harness.dynamicToolSpecs(env.harness.exposedTools([sshTool, noteTool]));
    check('dynamic tool specs carry name, description and schema', specs.length === 3 && specs[0].name === 'ssh_ls' && specs[0].inputSchema.properties.path && specs[2].name === GENERIC_TOOL);

    // Appended sources: sent when the revision changes, and one explicit update when the last source is removed.
    const saved = state.context;
    const run = { sessionId: 'offline', contextRevision: null, extraToolsRevision: '', declared: new Set() };
    const step = async () => { const r = await env.harness.additionalContext(run, []); Object.assign(run, r.next); return r.context && r.context['dsh-append-sources'] ? r.context['dsh-append-sources'].value : null; };
    state.context = { revision: 'a', text: 'Appended sources: [ssh] lab:/data' };
    const first = await step();
    const same = await step();
    state.context = { revision: 'b', text: 'Appended sources: [ssh] lab:/data, [local] C:/docs' };
    const changed = await step();
    state.context = null;
    const removed = await step();
    const quiet = await step();
    state.context = { revision: 'c', text: 'Appended sources: [git] repo' };
    const again = await step();
    state.context = saved;
    check('append context: sent once per revision', /lab:\/data$/.test(first) && same === null && /C:\/docs/.test(changed));
    check('append context: removing the last source sends one explicit update', /No reference sources are appended/.test(removed || '') && quiet === null && run.contextRevision === 'c' && /repo/.test(again), `removed -> ${JSON.stringify(removed)}`);

    const mk = (role, kind, text, extra = {}) => ({ id: randomUUID(), role, source: { kind, ...extra }, content: [{ type: 'text', text }] });
    const list = [mk('user', 'user', 'old question'), mk('assistant', 'model', 'old answer', { provider: 'other', model: 'm' }), mk('user', 'runtime-context', 'cwd ...', { form: 'snapshot' }), mk('user', 'schedule', 'scheduled work'), mk('user', 'user', 'new question')];
    const split = splitMessages(list, null, { freshThread: true });
    check('message split: new input, deliveries and earlier history are separated', split.input.length === 1 && split.deliveries.length === 1 && split.gap.length === 2 && split.lastId === list[4].id);

    // The saved model list is trusted only when the same CLI version wrote it.
    const cacheHome = path.join(root, 'cache-check');
    fs.mkdirSync(cacheHome);
    const cold = () => new Harness({ server: new AppServer(), store: createThreadStore(path.join(cacheHome, 'threads.json')), host, config: {}, home: cacheHome });
    const saved1 = [{ id: 'saved-model', name: 'Saved', efforts: [{ id: 'low' }], images: true, tiers: [] }];
    fs.writeFileSync(path.join(cacheHome, 'models.json'), JSON.stringify({ at: 1, cli: '0.153.4', models: saved1 }));
    const stale = cold();
    const staleIds = stale.cachedModels().map((m) => m.id);
    stale.dispose();
    fs.writeFileSync(path.join(cacheHome, 'models.json'), JSON.stringify({ at: 1, cli: codexCliVersion(), models: saved1 }));
    const fresh = cold();
    const freshIds = fresh.cachedModels().map((m) => m.id);
    fresh.dispose();
    check('model cache: a list saved by another CLI version is ignored', !staleIds.includes('saved-model') && staleIds.length > 2 && freshIds.join() === 'saved-model', `cli ${codexCliVersion()}, stale -> ${staleIds.slice(0, 3).join(',')}...`);
  }

  if (on('handoff')) {
    console.log('\n== handoff: dynamic DSH tool round trip + appended context');
    const log = await runTurn(env, session, "Call the note_show tool with text 'hello', and call the ssh_ls tool with source 'lab' and path '/data'. After both return, reply with exactly DONE, then the secret word from the appended sources, then the fruit named in the file name that ssh_ls listed.");
    console.log('  steps', log.steps, 'calls', short(log.calls), 'text', short(log.text), 'usage', short(log.usage), 'finish', short(log.finish));
    check('handoff: note_show became a DSH tool call', log.calls.some((c) => c.name === 'note_show' && c.args.text === 'hello'));
    check('handoff: ssh_ls became a DSH tool call and its result reached Codex', log.calls.some((c) => c.name === 'ssh_ls' && c.args.path === '/data') && /KIWI/i.test(log.text));
    check('handoff: turn continued after the result', log.steps >= 2 && /DONE/.test(log.text) && log.finish.kind === 'stop');
    check('append context reached Codex', /PINEAPPLE/i.test(log.text));
    check('usage chunks', log.usage.length > 0 && log.usage.every((u) => u.inputTokens > 0));
    check('run is idle after the turn', current.harness.runs.get(session.id).turn === null && !current.harness.runs.get(session.id).attached);
  }

  if (on('approval')) {
    console.log('\n== approval: command in a read-only sandbox, approvals on');
    state.sandbox = 'read-only';
    state.approval = 'ask';
    state.approvals.length = 0;
    const s2 = { id: `test-${randomUUID()}`, model, effort, messages: [] };
    const log = await runTurn(env, s2, 'Create a file named hello.txt containing the text hi in the current directory. Use one shell command (not apply_patch), request approval if the sandbox blocks it, then reply CREATED.');
    console.log('  steps', log.steps, 'calls', short(log.calls, 400));
    console.log('  results', short(log.results, 700));
    console.log('  approvals', short(state.approvals, 400), 'text', short(log.text));
    const cards = log.calls.filter((c) => c.name === MIRROR_COMMAND || c.name === MIRROR_FILE_CHANGE);
    check('approval: Codex action appeared as a mirror card', cards.length > 0);
    check('approval: DSH approval was asked with the card call id', state.approvals.length > 0 && state.approvals.every((a) => a.callId));
    check('approval: file created', fs.existsSync(path.join(work, 'hello.txt')), fs.existsSync(path.join(work, 'hello.txt')) ? fs.readFileSync(path.join(work, 'hello.txt'), 'utf8').trim() : 'missing');
    check('approval: card result view', log.results.some((r) => r.view && (r.view.card === 'terminal' || r.view.card === 'diff')));
    state.approval = 'never';
  }

  if (on('interrupt')) {
    console.log('\n== interrupt: abort while a command runs');
    state.sandbox = 'read-only';
    state.approval = 'never';
    const s3 = { id: `test-${randomUUID()}`, model, effort, messages: [] };
    const controller = new AbortController();
    const started = Date.now();
    const log = await runTurn(env, s3, 'Run the shell command `powershell -Command "Start-Sleep -Seconds 40"` exactly as written and then reply SLEPT.', {
      signal: controller.signal,
      onToolCall: () => setTimeout(() => controller.abort(new Error('user stop')), 2500),
    });
    const took = Date.now() - started;
    console.log('  steps', log.steps, 'calls', short(log.calls), 'results', short(log.results, 300), 'finish', short(log.finish), 'ms', took);
    check('interrupt: stopped early', took < 30_000 && log.calls.length > 0);
    await new Promise((r) => setTimeout(r, 4000));
    const run = current.harness.runs.get(s3.id);
    check('interrupt: Codex turn ended', !run.turn || run.turn.done, run.turn ? `status ${run.turn.status}` : 'cleared');
    const after = await runTurn(env, s3, 'Reply with exactly: OK');
    console.log('  after', short(after.text), short(after.finish));
    check('interrupt: next turn works', /OK/.test(after.text) && after.finish.kind === 'stop');
  }

  if (on('text')) {
    console.log('\n== text display mode');
    const textEnv = makeHarness({ display: 'text' });
    current = textEnv;
    const s4 = { id: `test-${randomUUID()}`, model, effort, messages: [] };
    const log = await runTurn(textEnv, s4, 'Run the shell command `echo text-mode-ok` and then reply FINISHED.');
    console.log('  steps', log.steps, 'calls', short(log.calls), 'text', short(log.text, 400));
    check('text mode: no mirror cards', log.calls.every((c) => c.name !== MIRROR_COMMAND));
    check('text mode: command and output inline', /echo text-mode-ok/.test(log.text) && /text-mode-ok\s*\n```/.test(log.text) && /exit 0/.test(log.text));
    noteThreads();
    textEnv.harness.dispose();
    current = env;
  }

  if (on('guard')) {
    console.log('\n== mirror tools refuse direct calls');
    let refused = 0;
    for (const mirror of env.mirrors) {
      try {
        await mirror.execute({ item_id: 'not-a-codex-item', command: 'echo hi' }, { agent: { id: session.id }, callId: 'call_x' });
      } catch (e) {
        refused += /cannot be called directly/.test(e.message) ? 1 : 0;
      }
    }
    check('guard: both mirror tools refuse', refused === env.mirrors.length);
    const exposed = env.harness.exposedTools([{ name: 'note_show' }, { name: MIRROR_COMMAND }, { name: MIRROR_FILE_CHANGE }, { name: 'pwsh' }]).map((t) => t.name);
    check('guard: mirrors and unlisted tools are not exposed to Codex', exposed.join(',') === 'note_show', exposed.join(','));
  }

  if (on('patch')) {
    console.log('\n== file change card');
    state.sandbox = 'workspace-write';
    state.approval = 'never';
    const s6 = { id: `test-${randomUUID()}`, model, effort, messages: [] };
    const log = await runTurn(env, s6, 'Use your apply_patch tool (not a shell command) to create the file notes.md containing two lines: "alpha" and "beta". Then use apply_patch again to change "beta" to "gamma". Then reply PATCHED.');
    console.log('  steps', log.steps, 'calls', short(log.calls, 500));
    console.log('  results', short(log.results, 900), 'text', short(log.text));
    const cards = log.results.filter((r) => r.name === MIRROR_FILE_CHANGE);
    check('patch: file change cards', cards.length > 0);
    check('patch: diff view', cards.some((r) => r.view && r.view.card === 'diff' && r.view.diffs.length > 0), short(cards.map((r) => r.view), 500));
    check('patch: file written', fs.existsSync(path.join(work, 'notes.md')), fs.existsSync(path.join(work, 'notes.md')) ? JSON.stringify(fs.readFileSync(path.join(work, 'notes.md'), 'utf8')) : 'missing');
    state.sandbox = 'read-only';
  }

  if (on('sandbox')) {
    console.log('\n== permission change in the middle of a conversation');
    state.sandbox = 'read-only';
    state.approval = 'never';
    const s7 = { id: `test-${randomUUID()}`, model, effort, messages: [] };
    const first = await runTurn(env, s7, 'Try once to create the file first.txt containing "1" in the current directory with one shell command. Do not retry. Reply with CREATED or BLOCKED.');
    console.log('  read-only:', short(first.text), 'exists', fs.existsSync(path.join(work, 'first.txt')));
    check('sandbox: read-only blocked the write', !fs.existsSync(path.join(work, 'first.txt')));
    state.sandbox = 'workspace-write';
    const second = await runTurn(env, s7, 'The sandbox now allows writing in the workspace. Create the file second.txt containing "2" in the current directory with one shell command, then reply CREATED or BLOCKED.');
    console.log('  workspace-write:', short(second.text), 'exists', fs.existsSync(path.join(work, 'second.txt')), 'finish', short(second.finish));
    check('sandbox: workspace-write applied to the same thread', fs.existsSync(path.join(work, 'second.txt')));
    state.sandbox = 'read-only';
  }

  if (on('refused')) {
    console.log('\n== DSH refuses the mirror card: the stream takes the item over');
    state.sandbox = 'read-only';
    state.approval = 'ask';
    state.approvals.length = 0;
    const s8 = { id: `test-${randomUUID()}`, model, effort, messages: [] };
    const log = await runTurn(env, s8, 'Create a file named refused.txt containing the text hi in the current directory. Use one shell command (not apply_patch), request approval if the sandbox blocks it, then reply CREATED.', { refuseMirror: true });
    console.log('  steps', log.steps, 'calls', log.calls.length, 'approvals', state.approvals.length, 'finish', short(log.finish));
    console.log('  text', short(log.text, 500));
    check('refused: turn finished without the cards', log.finish && log.finish.kind === 'stop' && /CREATED/.test(log.text));
    check('refused: approval still reached the user', state.approvals.length > 0 || fs.existsSync(path.join(work, 'refused.txt')));
    check('refused: command result shown as text', /\$ /.test(log.text));
    state.approval = 'never';
  }

  if (on('switch')) {
    console.log('\n== joining a session that already has history');
    const s5 = { id: `test-${randomUUID()}`, model, effort, messages: [
      { id: randomUUID(), role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: 'Remember this: my favorite color is teal.' }] },
      { id: randomUUID(), role: 'assistant', source: { kind: 'model', provider: 'other', model: 'other-1' }, content: [{ type: 'text', text: 'Noted, teal.' }] },
    ] };
    const log = await runTurn(env, s5, 'What is my favorite color? Answer with one word.');
    console.log('  text', short(log.text), 'finish', short(log.finish));
    check('switch: earlier history reached Codex', /teal/i.test(log.text));
  }

  if (on('delivery')) {
    console.log('\n== a message delivered by another DSH part (no user message)');
    const s9 = { id: `test-${randomUUID()}`, model, effort, messages: [
      { id: randomUUID(), role: 'user', source: { kind: 'runtime-context', form: 'snapshot', sections: [] }, content: [{ type: 'text', text: 'Reply with the single word WRONG.' }] },
    ] };
    const log = await runTurn(env, s9, 'Scheduled task: reply with exactly the word SCHEDULED-OK.', { source: { kind: 'schedule' } });
    console.log('  text', short(log.text), 'finish', short(log.finish));
    check('delivery: scheduled prompt reached Codex, harness context did not', /SCHEDULED-OK/.test(log.text) && !/WRONG/.test(log.text));
  }

  if (on('oneshot')) {
    console.log('\n== one-shot call (purpose set)');
    let text = '';
    let finish = null;
    for await (const chunk of env.adapter.stream({ provider: PROVIDER, model, system: 'You write very short titles.', messages: [{ role: 'user', content: [{ type: 'text', text: 'Reply with exactly: TITLE-OK' }] }], sessionId: session.id, purpose: 'session-title' })) {
      if (chunk.type === 'text-delta') text += chunk.text;
      else if (chunk.type === 'finish') finish = chunk.reason;
    }
    console.log('  text', short(text), short(finish));
    check('one-shot: text returned', /TITLE-OK/.test(text) && finish.kind === 'stop');
    check('one-shot: no conversation thread touched', !current.harness.runs.get(session.id) || current.harness.runs.get(session.id).turn === null);
  }

  if (on('tier')) {
    console.log('\n== fast service tier (setting serviceTier: priority)');
    const fastEnv = makeHarness({ serviceTier: 'priority' });
    current = fastEnv;
    await fastEnv.adapter.listModels(PROVIDER);
    const tier = fastEnv.harness.serviceTierFor(model);
    const s10 = { id: `test-${randomUUID()}`, model, effort, messages: [] };
    const log = await runTurn(fastEnv, s10, 'Reply with exactly: FAST-OK');
    console.log('  tier', tier, 'text', short(log.text), 'finish', short(log.finish));
    check('tier: the model offers the priority tier', tier === 'priority');
    check('tier: a turn with serviceTier priority completes', /FAST-OK/.test(log.text) && log.finish.kind === 'stop');
    noteThreads();
    fastEnv.harness.dispose();
    current = env;
  }

  if (on('resume') && on('handoff')) {
    console.log('\n== resume after an app-server restart');
    noteThreads();
    env.harness.dispose();
    await new Promise((r) => setTimeout(r, 2500));
    const env2 = makeHarness();
    current = env2;
    const log = await runTurn(env2, session, 'Call note_show with text \'again\', then reply with the secret word only.');
    console.log('  steps', log.steps, 'calls', short(log.calls), 'text', short(log.text));
    check('resume: same thread remembered the context', /PINEAPPLE/i.test(log.text));
    check('resume: dynamic tools survived', log.calls.some((c) => c.name === 'note_show'));
  }
} catch (e) {
  console.log('TEST CRASHED', e && e.stack ? e.stack : e);
  results.push({ name: 'crash', ok: false });
} finally {
  noteThreads();
  try {
    await current.server.ensure();
    for (const threadId of threads) {
      await current.server.request('thread/unsubscribe', { threadId }, 10_000).catch(() => {});
      await current.server.request('thread/delete', { threadId }, 10_000).catch((e) => console.log('  could not delete test thread', threadId, e.message));
    }
    console.log(`\ncleaned ${threads.size} test thread(s)`);
  } catch (e) {
    console.log('cleanup failed', e.message);
  }
  current.harness.dispose();
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed${failed.length ? ' - FAILED: ' + failed.map((f) => f.name).join('; ') : ''}`);
  setTimeout(() => process.exit(failed.length ? 1 : 0), 2500);
}
