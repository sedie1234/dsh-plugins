import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { after, before, describe, it } from 'node:test';
import { __test } from '../index.js';
import { cleanRef, parseGitUrl } from '../lib/git.js';
import { AppendError, confineLocal, normalizeRemoteRoot, relRemote, resolveLocal, resolveRemote, shq } from '../lib/paths.js';
import { createService, renderContext } from '../lib/service.js';
import { globToRegExp, readSshConfig } from '../lib/ssh.js';
import { SH, startServer, toRemote } from './fake-ssh-server.mjs';

const tmpRoot = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'append-sources-test-')));
after(() => fs.rmSync(tmpRoot, { recursive: true, force: true, maxRetries: 3 }));
const mk = (...parts) => {
  const dir = path.join(tmpRoot, ...parts);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
};
const code = (c) => (error) => error instanceof AppendError && error.code === c;

describe('path confinement', () => {
  it('normalises remote roots', () => {
    assert.equal(normalizeRemoteRoot('/opt/app/'), '/opt/app');
    assert.equal(normalizeRemoteRoot('/opt//app/./x/..'), '/opt/app');
    assert.equal(normalizeRemoteRoot('/'), '/');
    assert.throws(() => normalizeRemoteRoot('opt/app'), code('bad-request'));
    assert.throws(() => normalizeRemoteRoot(''), code('bad-request'));
  });
  it('keeps remote paths inside the root', () => {
    assert.equal(resolveRemote('/opt/app', ''), '/opt/app');
    assert.equal(resolveRemote('/opt/app', 'logs/a.log'), '/opt/app/logs/a.log');
    assert.equal(resolveRemote('/opt/app', '/opt/app/logs'), '/opt/app/logs');
    assert.equal(resolveRemote('/opt/app', 'a/../b'), '/opt/app/b');
    assert.equal(resolveRemote('/', 'etc/hosts'), '/etc/hosts');
    for (const bad of ['..', '../x', 'a/../../x', '/etc/passwd', '/opt/application', '/opt/app/../other', 'logs/../../..']) {
      assert.throws(() => resolveRemote('/opt/app', bad), code('outside-root'), bad);
    }
    assert.throws(() => resolveRemote('/opt/app', 'a\0b'), code('bad-request'));
    assert.equal(relRemote('/opt/app', '/opt/app/x/y'), 'x/y');
    assert.equal(relRemote('/', '/x'), 'x');
  });
  it('quotes shell arguments', () => {
    assert.equal(shq("a'b; rm -rf /"), "'a'\\''b; rm -rf /'");
    assert.equal(shq('$(id) `id`'), "'$(id) `id`'");
  });
  it('keeps local paths inside the root, links included', async () => {
    const root = mk('local-root', 'inner');
    const outside = mk('local-outside');
    fs.writeFileSync(path.join(root, 'a.txt'), 'hello');
    fs.writeFileSync(path.join(outside, 'secret.txt'), 'secret');
    assert.equal(resolveLocal(root, 'a.txt'), path.join(root, 'a.txt'));
    assert.throws(() => resolveLocal(root, '..'), code('outside-root'));
    assert.throws(() => resolveLocal(root, '../local-outside/secret.txt'), code('outside-root'));
    assert.throws(() => resolveLocal(root, path.join(outside, 'secret.txt')), code('outside-root'));
    await assert.rejects(confineLocal(root, 'missing.txt'), code('not-found'));
    fs.symlinkSync(outside, path.join(root, 'escape'), 'junction');
    await assert.rejects(confineLocal(root, 'escape/secret.txt'), code('outside-root'));
    assert.equal((await confineLocal(root, 'a.txt')).realTarget, path.join(root, 'a.txt'));
  });
  it('validates git addresses', () => {
    assert.equal(parseGitUrl('octocat/Hello-World').url, 'https://github.com/octocat/Hello-World.git');
    assert.equal(parseGitUrl('git@github.com:a/b.git').slug, 'a-b');
    for (const bad of ['ext::sh -c id', 'file:///etc', '--upload-pack=x', 'C:\\repo', 'https://x']) assert.throws(() => parseGitUrl(bad), code('bad-request'), bad);
    assert.equal(cleanRef('feature/x-1'), 'feature/x-1');
    assert.throws(() => cleanRef('--foo'), code('bad-request'));
    assert.throws(() => cleanRef('a..b'), code('bad-request'));
  });
  it('reads ssh config without comments', async () => {
    const file = path.join(mk('sshcfg'), 'config');
    fs.writeFileSync(file, 'Host alpha beta-*\n  HostName 10.0.0.1\n  User me\n  Port 2222\n  # pw : hunter2\n  IdentityFile ~/.ssh/id_x # trailing\nHost gamma\n');
    const hosts = await readSshConfig(file);
    assert.deepEqual(hosts.map((h) => h.alias), ['alpha', 'gamma']);
    assert.deepEqual(hosts[0], { alias: 'alpha', hostName: '10.0.0.1', user: 'me', port: 2222, identityFile: '~/.ssh/id_x' });
    assert.ok(!JSON.stringify(hosts).includes('hunter2'));
    assert.ok(globToRegExp('*.LOG', true).test('a.log'));
    assert.ok(!globToRegExp('a?.txt', false).test('abc.txt'));
  });
});

describe('sessions, workspace defaults, library', () => {
  const sessions = new Map();
  let service;
  let dataDir;
  let folderA;
  let folderB;
  before(() => {
    dataDir = mk('data-store');
    folderA = mk('ws', 'docs-a');
    folderB = mk('ws', 'docs-b');
    const ws = mk('ws');
    for (const [id, info] of Object.entries({
      s1: { cwd: ws, turns: 5, createdAt: 1 },
      s2: { cwd: ws, turns: 0, createdAt: 2 },
      old: { cwd: ws, turns: 9, createdAt: 1 },
      other: { cwd: mk('ws2'), turns: 0 },
      sub: { cwd: ws, origin: 'subagent', parent: 's1', turns: 0 },
      fork: { cwd: ws, parent: 's1', turns: 6 },
    })) sessions.set(id, info);
    service = createService({ dataDir, sessionInfo: (id) => sessions.get(id) });
  });
  after(() => service.dispose());

  it('appends per session and reports changes', async () => {
    const seen = [];
    const off = service.onChange((id) => seen.push(id));
    assert.equal(service.contextFor('s1'), null);
    const a = await service.add('s1', { kind: 'local', path: folderA, description: 'Design notes' });
    assert.equal(a.name, 'docs-a');
    assert.equal(a.status.state, 'ready');
    assert.deepEqual(seen, ['s1']);
    assert.deepEqual((await service.list('s1')).map((s) => s.name), ['docs-a']);
    assert.deepEqual(await service.list('other'), []);
    const ctx1 = service.contextFor('s1');
    assert.match(ctx1.text, /\[local folder\] "docs-a": .*docs-a\. Purpose: Design notes/);
    // Appending the same folder again reuses the source and keeps its name.
    const again = await service.add('s1', { kind: 'local', path: folderA });
    assert.equal(again.id, a.id);
    assert.equal(again.name, 'docs-a');
    assert.equal((await service.list('s1')).length, 1);
    const b = await service.add('s1', { kind: 'local', path: folderB, name: 'docs-a' });
    assert.equal(b.name, 'docs-a-2');
    const ctx2 = service.contextFor('s1');
    assert.notEqual(ctx2.revision, ctx1.revision);
    assert.equal(service.contextFor('s1').revision, ctx2.revision);
    await service.remove('s1', 'docs-a-2');
    assert.equal(service.contextFor('s1').revision, ctx1.revision);
    off();
    await assert.rejects(service.add('s1', { kind: 'local', path: 'relative/path' }), code('bad-request'));
    await assert.rejects(service.add('s1', { kind: 'local', path: path.join(folderA, 'nope') }), code('not-found'));
  });

  it('subagents share the parent list; forks start from a copy', async () => {
    assert.deepEqual((await service.list('sub')).map((s) => s.name), ['docs-a']);
    assert.match(service.contextFor('sub').text, /docs-a/);
    assert.deepEqual((await service.list('fork')).map((s) => s.name), ['docs-a']);
    await service.remove('fork', 'docs-a');
    assert.equal((await service.list('s1')).length, 1);
  });

  it('workspace defaults reach new sessions only', async () => {
    const [a] = await service.list('s1');
    await service.setDefault('s1', a.id, true);
    const state = await service.state('s2');
    assert.deepEqual(state.sources.map((s) => [s.name, s.isDefault]), [['docs-a', true]]);
    assert.deepEqual((await service.state('old')).sources, []);
    assert.deepEqual((await service.state('other')).sources, []);
    // A new session follows the defaults until it is used, then keeps its own list.
    await service.setDefault('s1', a.id, false);
    assert.deepEqual((await service.state('s2')).sources, []);
    await service.setDefault('s1', a.id, true);
    assert.match(service.contextFor('s2').text, /docs-a/);
    await service.setDefault('s1', a.id, false);
    assert.equal((await service.state('s2')).sources.length, 1);
  });

  it('keeps a library and forgets on request', async () => {
    const state = await service.state('other');
    assert.deepEqual(state.library.map((s) => s.name).sort(), ['docs-a', 'docs-a-2']);
    const b = state.library.find((s) => s.name === 'docs-a-2');
    assert.equal(b.appended, false);
    await service.appendFromLibrary('other', b.id);
    assert.deepEqual((await service.list('other')).map((s) => s.name), ['docs-a-2']);
    const renamed = service.update(b.id, { name: 'Specs', description: 'x'.repeat(400) });
    assert.equal(renamed.name, 'Specs');
    assert.equal(renamed.description.length, 300);
    await service.forget(b.id);
    assert.deepEqual(await service.list('other'), []);
    assert.equal((await service.state('other')).library.length, 1);
  });

  it('persists across restarts and confines browsing', async () => {
    await service.store.flush();
    assert.equal(service.store.writeError(), null);
    const again = createService({ dataDir, sessionInfo: (id) => sessions.get(id) });
    assert.deepEqual((await again.list('s1')).map((s) => s.name), ['docs-a']);
    fs.writeFileSync(path.join(folderA, 'note.md'), '# Title\nbody\n');
    fs.mkdirSync(path.join(folderA, 'sub'), { recursive: true });
    const listing = await again.browse('s1', 'docs-a', '');
    assert.deepEqual(listing.entries.map((e) => [e.name, e.type]), [['sub', 'dir'], ['note.md', 'file']]);
    const file = await again.read('s1', 'docs-a', 'note.md');
    assert.equal(file.text, '# Title\nbody\n');
    await assert.rejects(again.read('s1', 'docs-a', '../docs-b/x'), code('outside-root'));
    await assert.rejects(again.browse('other', 'docs-a', ''), code('unknown-source'));
    assert.deepEqual(again.relativeIn('s1', 'docs-a', path.join(folderA, 'sub', 'x.txt')).rel, 'sub/x.txt');
    again.dispose();
  });

  it('renders every kind for the model', () => {
    const text = renderContext([
      { kind: 'git', name: 'sdk', url: 'https://h/a/b', ref: 'main', path: 'C:\\r\\b', status: { state: 'ready' }, description: '' },
      { kind: 'ssh', name: 'logs', host: 'box', root: '/var/log', status: { state: 'idle' }, description: 'Crash logs' },
    ]);
    assert.match(text, /\[git repository\] "sdk": https:\/\/h\/a\/b @ main, cloned at C:\\r\\b/);
    assert.match(text, /\[ssh\] "logs": host box, root \/var\/log .*ssh_grep using source "logs"\. Purpose: Crash logs/);
    assert.equal(renderContext([]), '');
  });
});

describe('git sources', { skip: process.env.APPEND_TEST_OFFLINE === '1' }, () => {
  it('clones, refreshes, and removes a small public repository', async () => {
    const service = createService({ dataDir: mk('data-git'), sessionInfo: () => ({ turns: 3 }) });
    const added = await service.add('g1', { kind: 'git', url: 'octocat/Hello-World', description: 'Sample' });
    assert.equal(added.status.state, 'cloning');
    assert.match(service.contextFor('g1').text, /still cloning/);
    await service.waitForGit(added.id);
    const [ready] = await service.list('g1');
    assert.equal(ready.status.state, 'ready');
    assert.match(ready.head, /^[0-9a-f]{40}$/);
    assert.ok(ready.path.startsWith(service.reposRoot));
    assert.ok(fs.existsSync(path.join(ready.path, 'README')));
    assert.match(service.contextFor('g1').text, /cloned at .*octocat-Hello-World-/);
    const listing = await service.browse('g1', ready.name, '');
    assert.ok(listing.entries.some((e) => e.name === 'README'));
    const refreshed = await service.refreshGit(ready.id);
    assert.equal(refreshed.head, ready.head);
    const branch = await service.add('g1', { kind: 'git', url: 'https://github.com/octocat/Hello-World', ref: 'test' });
    await service.waitForGit(branch.id);
    assert.notEqual(branch.path, ready.path);
    assert.equal((await service.list('g1')).find((s) => s.id === branch.id).status.state, 'ready');
    await service.forget(ready.id);
    assert.ok(!fs.existsSync(ready.path));
    const bad = await service.add('g1', { kind: 'git', url: 'https://github.com/octocat/definitely-not-a-repo-xyz' });
    await service.waitForGit(bad.id).catch(() => {});
    assert.equal((await service.list('g1')).find((s) => s.id === bad.id).status.state, 'error');
    service.dispose();
  });
});

describe('ssh sources', () => {
  let home;
  let outside;
  let remoteRoot;
  let serial = 0;
  const make = async (exec) => {
    const server = await startServer({ home, exec });
    const service = createService({ dataDir: mk('data-ssh-' + ++serial), sessionInfo: () => ({ turns: 3 }) });
    const host = await service.ssh.saveHost({ name: 'box', host: '127.0.0.1', port: server.port, username: 'tester', auth: 'password', password: 'secret' });
    return { server, service, host };
  };
  before(() => {
    home = mk('remote', 'app');
    outside = mk('remote-outside');
    fs.mkdirSync(path.join(home, 'logs', 'old'), { recursive: true });
    fs.mkdirSync(path.join(home, 'node_modules', 'pkg'), { recursive: true });
    fs.writeFileSync(path.join(home, 'README.md'), 'alpha\nbeta needle one\ngamma\n');
    fs.writeFileSync(path.join(home, 'logs', 'app.log'), Array.from({ length: 1000 }, (_, i) => `line ${i + 1}${i === 499 ? ' NEEDLE two' : ''}`).join('\n') + '\n');
    fs.writeFileSync(path.join(home, 'logs', 'old', "it's.log"), 'needle three\n');
    fs.writeFileSync(path.join(home, 'node_modules', 'pkg', 'x.log'), 'needle hidden\n');
    fs.writeFileSync(path.join(home, 'blob.bin'), Buffer.from([1, 2, 0, 3, 0, 0]));
    fs.writeFileSync(path.join(outside, 'secret.txt'), 'needle secret\n');
    fs.symlinkSync(outside, path.join(home, 'escape'), 'junction');
    remoteRoot = toRemote(home);
  });

  it('asks for host-key trust, then lists, reads, finds, and searches inside the root', { skip: !SH }, async () => {
    const { server, service, host } = await make(true);
    try {
      assert.ok(!('password' in host) && host.hasPassword);
      let unknown;
      await service.add('q1', { kind: 'ssh', host: 'box', root: remoteRoot }).catch((error) => (unknown = error));
      assert.equal(unknown.code, 'host-key-unknown');
      assert.match(unknown.details.fingerprint, /^SHA256:/);
      await assert.rejects(service.ssh.trustHost(host.id, 'SHA256:nope'), code('bad-request'));
      await service.ssh.trustHost(host.id, unknown.details.fingerprint, unknown.details.keyType);
      const source = await service.add('q1', { kind: 'ssh', host: 'box', root: remoteRoot + '/', description: 'App tree' });
      assert.equal(source.root, remoteRoot);
      assert.equal(source.name, 'box:app');
      assert.match(service.contextFor('q1').text, /\[ssh\] "box:app": host box, root .*\/remote\/app /);

      const ls = await service.ssh.sourceList(host.id, source.root, '');
      assert.deepEqual(ls.entries.filter((e) => e.type === 'dir').map((e) => e.name), ['logs', 'node_modules']);
      assert.equal(ls.entries.find((e) => e.name === 'README.md').size, 28);
      assert.equal((await service.ssh.sourceList(host.id, source.root, remoteRoot + '/logs')).rel, 'logs');

      const page = await service.ssh.sourceReadLines(host.id, source.root, 'logs/app.log', { offset: 499, limit: 3 });
      assert.deepEqual(page.lines, ['line 499', 'line 500 NEEDLE two', 'line 501']);
      assert.equal(page.more, true);
      const tail = await service.ssh.sourceReadLines(host.id, source.root, 'logs/app.log', { offset: 999, limit: 50 });
      assert.deepEqual(tail.lines, ['line 999', 'line 1000']);
      assert.equal(tail.more, false);
      assert.equal((await service.ssh.sourceReadLines(host.id, source.root, 'blob.bin')).binary, true);
      await assert.rejects(service.ssh.sourceReadLines(host.id, source.root, 'logs'), code('is-directory'));
      await assert.rejects(service.ssh.sourceReadLines(host.id, source.root, 'nope.txt'), code('not-found'));

      for (const bad of ['..', '../remote-outside/secret.txt', toRemote(outside) + '/secret.txt', 'logs/../../remote-outside']) {
        await assert.rejects(service.ssh.sourceList(host.id, source.root, bad), code('outside-root'), bad);
        await assert.rejects(service.ssh.sourceReadLines(host.id, source.root, bad), code('outside-root'), bad);
        await assert.rejects(service.ssh.sourceGrep(host.id, source.root, { path: bad, pattern: 'needle' }), code('outside-root'), bad);
        await assert.rejects(service.ssh.sourceFind(host.id, source.root, { path: bad, name: '*' }), code('outside-root'), bad);
      }
      // A link that leaves the root is refused even though its name is inside.
      await assert.rejects(service.ssh.sourceReadLines(host.id, source.root, 'escape/secret.txt'), code('outside-root'));
      await assert.rejects(service.ssh.sourceList(host.id, source.root, 'escape'), code('outside-root'));

      const found = await service.ssh.sourceFind(host.id, source.root, { name: '*.LOG' });
      assert.equal(found.method, 'find');
      assert.deepEqual(found.results.map((r) => r.path).sort(), [remoteRoot + '/logs/app.log', remoteRoot + "/logs/old/it's.log"]);
      assert.equal(found.results[0].type, 'file');
      assert.deepEqual((await service.ssh.sourceFind(host.id, source.root, { name: 'lo*', type: 'dir' })).results.map((r) => r.path), [remoteRoot + '/logs']);
      const capped = await service.ssh.sourceFind(host.id, source.root, { name: '*', maxResults: 2 });
      assert.equal(capped.results.length, 2);
      assert.equal(capped.truncated, true);

      const grep = await service.ssh.sourceGrep(host.id, source.root, { pattern: 'needle', ignoreCase: true });
      assert.match(grep.method, /^(rg|grep)$/);
      assert.deepEqual(grep.lines.sort(), [`${remoteRoot}/README.md:2:beta needle one`, `${remoteRoot}/logs/app.log:500:line 500 NEEDLE two`, `${remoteRoot}/logs/old/it's.log:1:needle three`]);
      assert.deepEqual((await service.ssh.sourceGrep(host.id, source.root, { pattern: 'needle', glob: '*.md' })).lines, [`${remoteRoot}/README.md:2:beta needle one`]);
      assert.deepEqual((await service.ssh.sourceGrep(host.id, source.root, { pattern: 'ne+dle (one|three)', path: 'logs' })).lines, [`${remoteRoot}/logs/old/it's.log:1:needle three`]);
      const ctxed = await service.ssh.sourceGrep(host.id, source.root, { pattern: 'NEEDLE', path: 'logs/app.log', context: 1 });
      assert.deepEqual(ctxed.lines, [`${remoteRoot}/logs/app.log-499-line 499`, `${remoteRoot}/logs/app.log:500:line 500 NEEDLE two`, `${remoteRoot}/logs/app.log-501-line 501`]);
      // Shell metacharacters in the pattern and in names are data, not commands.
      const marker = path.join(tmpRoot, 'pwned');
      const evil = await service.ssh.sourceGrep(host.id, source.root, { pattern: `'; touch ${toRemote(marker)}; echo '`, literal: true });
      assert.deepEqual(evil.lines, []);
      await service.ssh.sourceFind(host.id, source.root, { name: `x'; touch ${toRemote(marker)}; '` });
      await service.ssh.sourceFind(host.id, source.root, { name: '$(touch ' + toRemote(marker) + ')' });
      assert.ok(!fs.existsSync(marker));
      assert.deepEqual((await service.ssh.sourceGrep(host.id, source.root, { pattern: 'zzz-not-there' })).lines, []);

      // Browsing through the service is limited to sources appended to that session.
      assert.deepEqual((await service.browse('q1', 'box:app', 'logs')).entries.map((e) => e.name), ['old', 'app.log']);
      assert.equal((await service.read('q1', 'box:app', 'README.md')).text, 'alpha\nbeta needle one\ngamma\n');
      await assert.rejects(service.browse('q2', 'box:app', ''), code('unknown-source'));
      assert.equal((await service.state('q1')).sources[0].status.state, 'connected');
      assert.equal(server.state.connections, 2);
    } finally {
      service.dispose();
      await server.close();
    }
  });

  it('falls back to SFTP when the host runs no commands', async () => {
    const { server, service, host } = await make(false);
    try {
      const unknown = await service.ssh.check(host.id).catch((error) => error);
      await service.ssh.trustHost(host.id, unknown.details.fingerprint, unknown.details.keyType);
      const found = await service.ssh.sourceFind(host.id, remoteRoot, { name: '*.log' });
      assert.equal(found.method, 'sftp');
      assert.deepEqual(found.results.map((r) => r.path).sort(), [remoteRoot + '/logs/app.log', remoteRoot + "/logs/old/it's.log"]);
      const grep = await service.ssh.sourceGrep(host.id, remoteRoot, { pattern: 'needle (one|three)' });
      assert.equal(grep.method, 'sftp');
      assert.deepEqual(grep.lines.sort(), [`${remoteRoot}/README.md:2:beta needle one`, `${remoteRoot}/logs/old/it's.log:1:needle three`]);
      assert.deepEqual((await service.ssh.sourceGrep(host.id, remoteRoot, { pattern: 'NEEDLE', path: 'logs/app.log', context: 1 })).lines.length, 3);
    } finally {
      service.dispose();
      await server.close();
    }
  });

  it('reports sign-in failures and changed host keys without leaking secrets', async () => {
    const first = await make(false);
    const unknown = await first.service.ssh.check(first.host.id).catch((error) => error);
    await first.service.ssh.trustHost(first.host.id, unknown.details.fingerprint, unknown.details.keyType);
    await first.service.ssh.saveHost({ ...first.host, password: 'wrong' });
    await assert.rejects(first.service.ssh.check(first.host.id), code('auth-failed'));
    const hosts = await first.service.ssh.listHosts();
    assert.ok(!JSON.stringify(hosts).includes('wrong'));
    assert.ok(!JSON.stringify(await first.service.state('z')).includes('wrong'));
    await first.server.close();
    // Same address, new server key: the saved fingerprint no longer matches.
    const second = await startServer({ home });
    await first.service.ssh.saveHost({ ...first.host, password: 'secret' });
    const stored = JSON.parse(fs.readFileSync(path.join(first.service.dataDir, 'hosts.json'), 'utf8'));
    stored.hosts[0].port = second.port;
    fs.writeFileSync(path.join(first.service.dataDir, 'hosts.json'), JSON.stringify(stored));
    const changed = await first.service.ssh.check(first.host.id).catch((error) => error);
    assert.equal(changed.code, 'host-key-changed');
    assert.equal(changed.details.expected, unknown.details.fingerprint);
    await assert.rejects(first.service.ssh.ensureHost('nobody-here', { configFile: path.join(tmpRoot, 'none') }), code('unknown-host'));
    const cfg = path.join(mk('cfg2'), 'config');
    fs.writeFileSync(cfg, 'Host pw-only\n  HostName 10.9.9.9\n  User u\nHost keyed\n  HostName 10.9.9.8\n  IdentityFile ~/.ssh/some_key\n');
    await assert.rejects(first.service.ssh.ensureHost('pw-only', { configFile: cfg, keyDir: path.join(tmpRoot, 'nokeys') }), code('auth-missing'));
    const keyed = await first.service.ssh.ensureHost('keyed', { configFile: cfg });
    assert.deepEqual([keyed.created, keyed.host.auth, keyed.host.keyPath, keyed.host.host], [true, 'key', '~/.ssh/some_key', '10.9.9.8']);
    first.service.dispose();
    await second.close();
  });
});

describe('routes', () => {
  const request = (handler, { method = 'POST', headers = { 'content-type': 'application/json', 'x-dsh-append-sources': '1' }, body = {}, peer = { principal: { kind: 'owner' } } } = {}) =>
    new Promise((resolve) => {
      const req = Readable.from([Buffer.from(JSON.stringify(body))]);
      req.method = method;
      req.headers = headers;
      const res = { statusCode: 0, headersSent: false, setHeader() {}, end: (text) => resolve({ status: res.statusCode, json: text ? JSON.parse(text) : null }) };
      handler(req, res, peer);
    });
  it('serves the owner only and refuses unknown methods', async () => {
    const folder = mk('route-folder');
    const service = createService({ dataDir: mk('data-route'), sessionInfo: () => ({ turns: 3 }) });
    const handler = __test.createRpcHandler(service);
    assert.equal((await request(handler, { peer: { principal: { kind: 'guest' } } })).status, 403);
    assert.equal((await request(handler, { peer: null })).status, 403);
    assert.equal((await request(handler, { headers: { 'content-type': 'application/json' } })).status, 403);
    assert.equal((await request(handler, { headers: { 'content-type': 'text/plain', 'x-dsh-append-sources': '1' } })).status, 403);
    assert.equal((await request(handler, { method: 'GET' })).status, 405);
    assert.equal((await request(handler, { body: { method: 'constructor' } })).status, 404);
    const added = await request(handler, { body: { method: 'source.add', args: { sessionId: 'r1', kind: 'local', path: folder, name: 'Ref' } } });
    assert.equal(added.json.value.name, 'Ref');
    const state = await request(handler, { body: { method: 'state.get', args: { sessionId: 'r1' } } });
    assert.deepEqual(state.json.value.sources.map((s) => s.name), ['Ref']);
    const failed = await request(handler, { body: { method: 'fs.read', args: { sessionId: 'r1', id: 'Ref', rel: '../x' } } });
    assert.deepEqual([failed.status, failed.json.ok, failed.json.error.code], [200, false, 'outside-root']);
    service.dispose();
  });
});
