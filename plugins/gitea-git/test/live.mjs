// Live check against a real Gitea server, driving the same tool code the plugin registers.
// Usage: node test/live.mjs <dataDir> [setup <configJson> <tokensJson>] [run]
// The profile name comes from LIVE_PROFILE (default "Gitea"); config/tokens field paths match the setup call below.
// Prints no secret. The test repository is created, used and deleted again.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const [dataDir, ...rest] = process.argv.slice(2);
const PROFILE = process.env.LIVE_PROFILE || 'Gitea';
const { createService } = await import('../index.js');
const { identityArgs } = await import('../lib/git.js');

// Collect the tools exactly as apply() registers them, with a fake context.
const tools = new Map();
const answers = [];
const ctx = {
  effect: (fn) => fn(),
  tools: { register: (d) => (tools.set(d.name, d), () => {}) },
  webServer: { register: () => () => {} },
  inject: () => {},
  get: (name) => (name === 'userQuestions' ? { ask: async (q) => (answers.push(q.questions[0].question), { answers: [{ id: 'confirm', selected: [q.questions[0].options[0].label] }] }) } : name === 'workingDirectory' ? { get: () => undefined, defaultDirectory: os.tmpdir() } : undefined),
};
const mod = await import('../index.js');
process.env.DSH_HOME = path.dirname(path.dirname(dataDir)); // apply() uses <home>/plugins/gitea-git
mod.apply(ctx);
const exec = { agent: { id: 'live-test' }, signal: AbortSignal.timeout(600_000) };
const call = async (name, args) => {
  const r = await tools.get(name).execute(args, exec);
  console.log(`\n### ${name} ${JSON.stringify(args)}\n${r.text}`);
  return r.text;
};
void createService;
void identityArgs;

if (rest[0] === 'setup') {
  const [, configFile, tokensFile] = rest;
  await call('git_profile_import', {
    profile: PROFILE,
    sources: [
      { file: configFile, fields: { url: 'gitea.url', username: 'gitea.username', authorName: 'user.korean_name', authorEmail: 'user.email' } },
      { file: tokensFile, fields: { secret: 'gitea.token' } },
    ],
    make_default: true,
  });
  await call('git_profile_set_default', { profile: PROFILE });
  await call('git_profile_list', {});
  await call('git_profile_test', {});
}

if (rest.includes('run')) {
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
  const name = `dsh-gitea-skill-test-${stamp}`;
  const base = mkdtempSync(path.join(os.tmpdir(), 'gitea-live-'));
  const a = path.join(base, 'a');
  const b = path.join(base, 'b');
  try {
    await call('gitea_repo_list', { limit: 5 });
    mkdirSync(a, { recursive: true });
    writeFileSync(path.join(a, 'README.md'), '# test\n');
    await call('git_init_and_push', { dir: a, name, description: 'temporary test of the DSH gitea skill', branch: 'main' });
    const me = (await call('git_profile_list', {})).match(/user (\S+)/)[1].replace(/[,;]$/, '');
    await call('gitea_repo_get', { repo: `${me}/${name}` });
    await call('git_clone', { repo: `${me}/${name}`, dir: b });
    writeFileSync(path.join(b, 'second.txt'), 'second\n');
    await call('git_run', { dir: b, args: ['add', '-A'] });
    await call('git_run', { dir: b, args: ['commit', '-m', 'second commit'] });
    await call('git_push', { dir: b });
    await call('git_pull', { dir: a });
    await call('git_status', { dir: a });
    await call('git_run', { dir: a, args: ['log', '--format=%h %an <%ae> %s', '-n', '3'] });
    for (const d of [a, b]) {
      const cfg = execFileSync('git', ['config', '--list', '--show-origin'], { cwd: d, encoding: 'utf8' });
      const bad = /extraheader|authorization|token|https?:\/\/[^/\s]*@/i.test(cfg.replace(/^credential\.[^\n]*\.provider=generic$/gim, ''));
      console.log(`\n### config check ${path.basename(d)}: ${bad ? 'CREDENTIAL-LIKE ENTRY FOUND' : 'no credentials in git config'}`);
      console.log(cfg.split('\n').filter((l) => /file:\.git|remote\.origin\.url|user\.(name|email)/.test(l) && l.includes('.git/config')).join('\n'));
    }
    try {
      await call('git_run', { dir: a, args: ['config', '--global', 'user.name', 'x'] });
    } catch (e) {
      console.log(`\n### refused as expected: ${e.message}`);
    }
    await call('gitea_repo_delete', { repo: `${me}/${name}` });
    console.log(`\n### confirmation question asked: ${answers.at(-1)}`);
    try {
      await call('gitea_repo_get', { repo: `${me}/${name}` });
    } catch (e) {
      console.log(`\n### after delete: ${e.message}`);
    }
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
}
