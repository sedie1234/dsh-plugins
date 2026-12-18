import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { checkRunArgs, gitEnv, redact, repoUrl, resolveDir, runGit, secretsOf } from '../lib/git.js';
import { apiPath, giteaRequest } from '../lib/gitea.js';
import { createProfileStore, createSecretStore, normalizeUrl } from '../lib/profiles.js';
import { createRpcHandler, createService, pick } from '../index.js';

const SECRET = 'ab12cd34ef56ab12cd34ef56ab12cd34ef56ab12';
const tmp = () => mkdtempSync(path.join(os.tmpdir(), 'gitea-git-test-'));

/** A fake credential service that keeps records in memory. */
function fakeCredentials() {
  const records = new Map();
  return {
    records,
    async readRecord(k) { return records.get(k); },
    async modifyRecord(k, fn) { const next = await fn(records.get(k)); if (next) records.set(k, next); return records.get(k); },
    async deleteRecord(k) { records.delete(k); },
  };
}

test('urls are normalised and refuse embedded credentials', () => {
  assert.equal(normalizeUrl('http://10.0.0.1:3000/'), 'http://10.0.0.1:3000');
  assert.throws(() => normalizeUrl('http://u:p@host'), /must not contain/);
  assert.throws(() => normalizeUrl('ftp://host'), /http/);
});

test('profile store keeps secrets out of the profile file and public views', async () => {
  const dir = tmp();
  try {
    const creds = fakeCredentials();
    const secrets = createSecretStore({ credentials: creds, file: path.join(dir, 'secrets.json') });
    const store = createProfileStore({ file: path.join(dir, 'profiles.json'), secrets });
    assert.equal((await store.settings()).defaultServerUrl, '');
    await assert.rejects(store.add({ name: 'Z' }), /url is required/);
    await store.setDefaultServerUrl('http://gitea.example.com:3000');
    const a = await store.add({ name: 'A', username: 'alice', authorEmail: 'a@example.com', secret: SECRET });
    assert.equal(a.url, 'http://gitea.example.com:3000');
    assert.equal(a.isDefault, true);
    assert.equal(a.hasSecret, true);
    await store.setDefaultServerUrl('https://git.example.com/');
    const b = await store.add({ name: 'B' });
    assert.equal(b.url, 'https://git.example.com');
    assert.equal(b.hasSecret, false);
    await store.setDefault('b');
    assert.equal((await store.resolve('')).name, 'B');
    const all = JSON.stringify(await store.list()) + (await import('node:fs')).readFileSync(path.join(dir, 'profiles.json'), 'utf8');
    assert.ok(!all.includes(SECRET), 'secret leaked into the profile list or file');
    assert.equal(creds.records.size, 1);
    await store.update('A', { clearSecret: true });
    assert.equal(creds.records.size, 0);
    await assert.rejects(store.add({ name: 'a' }), /already exists/);
    await store.remove('B');
    assert.equal((await store.resolve('')).name, 'A');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('file secret backend when the credential store is absent', async () => {
  const dir = tmp();
  try {
    const secrets = createSecretStore({ credentials: undefined, file: path.join(dir, 'secrets.json') });
    assert.equal(secrets.backend(), 'file');
    await secrets.set('x', SECRET);
    assert.equal(await secrets.get('x'), SECRET);
    await secrets.remove('x');
    assert.equal(await secrets.get('x'), undefined);
    await assert.rejects(secrets.set('x', 'a\nb'), /single line/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a file secret moves into the credential store on first read', async () => {
  const dir = tmp();
  try {
    const file = path.join(dir, 'secrets.json');
    await createSecretStore({ credentials: undefined, file }).set('p1', SECRET);
    const creds = fakeCredentials();
    const store = createSecretStore({ credentials: creds, file });
    assert.equal(await store.get('p1'), SECRET);
    assert.equal(creds.records.get('gitea-git/profile/p1').key, SECRET);
    assert.ok(!(await import('node:fs')).readFileSync(file, 'utf8').includes(SECRET));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('git env carries the token only in a per-process header and disables helpers and prompts', () => {
  const profile = { url: 'http://gitea.example.com:3000', username: 'alice' };
  const env = gitEnv(profile, SECRET, { base: { PATH: 'x', GIT_CONFIG_COUNT: '9', GIT_ASKPASS: 'evil' } });
  const keys = Array.from({ length: Number(env.GIT_CONFIG_COUNT) }, (_, i) => env[`GIT_CONFIG_KEY_${i}`]);
  assert.deepEqual(keys, ['credential.helper', 'credential.http://gitea.example.com:3000.helper', 'core.askPass', 'http.http://gitea.example.com:3000/.extraHeader']);
  assert.match(env.GIT_CONFIG_VALUE_3, /^Authorization: Basic /);
  assert.equal(env.GIT_TERMINAL_PROMPT, '0');
  assert.equal(env.GIT_ASKPASS, '');
  const noAuth = gitEnv(profile, SECRET, { withAuth: false });
  assert.ok(!Object.values(noAuth).some((v) => String(v).includes('Authorization')));
});

test('redaction removes the token, its basic form, headers and URL credentials', () => {
  const profile = { url: 'http://h', username: 'alice' };
  const list = secretsOf(profile, SECRET);
  const basic = Buffer.from(`alice:${SECRET}`).toString('base64');
  const text = `token ${SECRET}\nAuthorization: Basic ${basic}\nhttp://alice:${SECRET}@h/x.git\nauthorization=token abc`;
  const out = redact(text, list);
  assert.ok(!out.includes(SECRET));
  assert.ok(!out.includes(basic));
  assert.ok(!/abc/.test(out));
});

test('repo references, paths and git_run arguments are validated', () => {
  const p = { url: 'http://h:3000' };
  assert.equal(repoUrl(p, 'me/repo'), 'http://h:3000/me/repo.git');
  assert.equal(repoUrl(p, 'http://u:t@h:3000/me/repo.git'), 'http://h:3000/me/repo.git');
  assert.throws(() => repoUrl(p, 'git@h:me/repo.git'));
  assert.equal(resolveDir('C:\\work', 'sub'), path.resolve('C:\\work', 'sub'));
  assert.throws(() => resolveDir('C:\\work', 'a\0b'));
  assert.equal(apiPath('api/v1/repos/a/b'), '/repos/a/b');
  assert.throws(() => apiPath('http://evil/x'));
  assert.throws(() => apiPath('/repos/../admin'));
  assert.equal(checkRunArgs(['push', 'origin', 'main']).network, true);
  assert.equal(checkRunArgs(['log', '--oneline']).network, false);
  for (const bad of [['config', '--global', 'user.name', 'x'], ['config', '--list'], ['-c', 'x=y', 'status'], ['credential', 'fill'], ['config', 'http.extraHeader', 'x'], ['fetch', '--upload-pack=evil'], ['config', 'core.sshCommand', 'x'], []]) {
    assert.throws(() => checkRunArgs(bad), undefined, JSON.stringify(bad));
  }
});

test('json field picking for imports', () => {
  const data = { gitea: { token: 't', list: [{ a: 1 }] }, 'x/y': { z: 2 } };
  assert.equal(pick(data, 'gitea.token'), 't');
  assert.equal(pick(data, '/gitea/token'), 't');
  assert.equal(pick(data, 'gitea.list[0].a'), 1);
  assert.equal(pick(data, '/x~1y/z'), 2);
  assert.equal(pick(data, 'gitea.missing'), undefined);
});

test('service: import keeps the secret out of the result; API calls send the header; errors are redacted', async () => {
  const dir = tmp();
  try {
    writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ gitea: { url: 'http://gitea.example.com:3000', username: 'alice' }, user: { email: 'a@example.com', korean_name: '앨리스' } }));
    writeFileSync(path.join(dir, 'tokens.json'), JSON.stringify({ gitea: { token: SECRET }, other: { token: 'not-me' } }));
    const seen = [];
    const fetchImpl = async (url, init) => {
      seen.push({ url, init });
      if (url.endsWith('/version')) return new Response(JSON.stringify({ version: '1.22.0' }), { status: 200 });
      if (url.endsWith('/user')) return new Response(JSON.stringify({ login: 'alice', full_name: 'Alice' }), { status: 200 });
      return new Response(JSON.stringify({ message: `bad token ${SECRET}` }), { status: 401 });
    };
    const service = createService({ dataDir: path.join(dir, 'data'), credentials: fakeCredentials(), fetchImpl });
    const imported = await service.importProfile({
      profile: 'Work',
      sources: [
        { file: path.join(dir, 'config.json'), fields: { url: 'gitea.url', username: 'gitea.username', authorEmail: 'user.email', authorName: 'user.korean_name' } },
        { file: path.join(dir, 'tokens.json'), fields: { secret: 'gitea.token' } },
      ],
      make_default: true,
    });
    assert.ok(!imported.text.includes(SECRET));
    assert.ok(!imported.text.includes('not-me'));
    assert.match(imported.text, /Secret imported/);
    const tested = await service.testProfile('');
    assert.match(tested.text, /Signed in as alice/);
    assert.equal(seen.at(-1).init.headers.authorization, `token ${SECRET}`);
    const err = await service.api('', { path: '/repos/x/y' }).catch((e) => e);
    assert.equal(err.status, 401);
    assert.ok(!err.message.includes(SECRET), 'secret in API error');
    const handler = createRpcHandler(service);
    const reply = await new Promise((resolve) => {
      const body = JSON.stringify({ method: 'state.get' });
      const req = { method: 'POST', headers: { 'x-dsh-gitea-git': '1', 'content-type': 'application/json' }, on(ev, cb) { if (ev === 'data') cb(Buffer.from(body)); if (ev === 'end') cb(); } };
      const res = { headersSent: false, statusCode: 0, setHeader() {}, end(s) { resolve({ status: this.statusCode, body: s }); } };
      handler(req, res, { principal: { kind: 'owner' } });
    });
    assert.equal(reply.status, 200);
    assert.ok(!reply.body.includes(SECRET), 'secret reached the browser');
    const denied = await new Promise((resolve) => {
      const req = { method: 'POST', headers: { 'x-dsh-gitea-git': '1', 'content-type': 'application/json' }, on() {} };
      const res = { headersSent: false, statusCode: 0, setHeader() {}, end() { resolve(this.statusCode); } };
      handler(req, res, { principal: { kind: 'guest' } });
    });
    assert.equal(denied, 403);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a real git process sees the header and leaves no trace in the repository config', async () => {
  const dir = tmp();
  try {
    execFileSync('git', ['init', '-q', dir]);
    const profile = { url: 'http://127.0.0.1:9', username: 'alice' };
    const env = gitEnv(profile, SECRET);
    const r = await runGit(['config', '--get-all', 'http.http://127.0.0.1:9/.extraheader'], { cwd: dir, env, secrets: secretsOf(profile, SECRET) });
    assert.equal(r.code, 0);
    assert.match(r.stdout, /Authorization: (Basic )?\[redacted\]/);
    assert.ok(!r.stdout.includes(SECRET));
    const local = execFileSync('git', ['config', '--local', '--list'], { cwd: dir, encoding: 'utf8' });
    assert.ok(!/extraheader|Authorization/i.test(local));
    const push = await runGit(['ls-remote', 'http://127.0.0.1:9/a/b.git'], { cwd: dir, env, secrets: secretsOf(profile, SECRET), timeoutMs: 20_000 });
    assert.notEqual(push.code, 0);
    assert.ok(!(push.stdout + push.stderr).includes(SECRET));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
