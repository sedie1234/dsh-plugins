import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { cloneOrRefresh, findGit, gitFailure, parseGitAddress, resolveAddress, run, scrubUrls, splitRefAndPath } from '../lib/git.js';

const G = 'http://gitea.example:3000';

test('clone URLs with and without .git and slash', () => {
  for (const u of [`${G}/ish/repo`, `${G}/ish/repo.git`, `${G}/ish/repo/`, `${G}/ish/repo.git/`]) {
    const p = parseGitAddress(u);
    assert.equal(p.cloneUrl, `${G}/ish/repo.git`);
    assert.equal(p.repoPath, 'ish/repo');
    assert.equal(p.name, 'repo');
    assert.equal(p.hint, null);
  }
});

test('Gitea browser URLs', () => {
  let p = parseGitAddress(`${G}/ish/repo/src/branch/main/plugins/graph-view`);
  assert.equal(p.cloneUrl, `${G}/ish/repo.git`);
  assert.deepEqual(p.hint, { kind: 'branch', rest: ['main', 'plugins', 'graph-view'] });
  p = parseGitAddress(`${G}/ish/repo/src/branch/feature/x/docs?display=source#L3`);
  assert.deepEqual(p.hint, { kind: 'branch', rest: ['feature', 'x', 'docs'] });
  p = parseGitAddress(`${G}/ish/repo/src/tag/v1.0/src`);
  assert.deepEqual(p.hint, { kind: 'tag', rest: ['v1.0', 'src'] });
  p = parseGitAddress(`${G}/ish/repo/src/commit/98ef5c7a/plugins`);
  assert.deepEqual(p.hint, { kind: 'commit', rest: ['98ef5c7a', 'plugins'] });
  p = parseGitAddress(`${G}/ish/repo/commit/98ef5c7a`);
  assert.deepEqual(p.hint, { kind: 'commit', rest: ['98ef5c7a'] });
  p = parseGitAddress(`${G}/ish/repo/raw/branch/main/README.md`);
  assert.deepEqual(p.hint, { kind: 'blob', rest: ['main', 'README.md'] });
  p = parseGitAddress(`${G}/ish/repo/issues`);
  assert.equal(p.hint, null);
  assert.equal(p.repoPath, 'ish/repo');
});

test('GitHub and GitLab browser URLs', () => {
  let p = parseGitAddress('https://github.com/octocat/Hello-World/tree/master/sub/dir');
  assert.equal(p.cloneUrl, 'https://github.com/octocat/Hello-World.git');
  assert.deepEqual(p.hint, { kind: 'tree', rest: ['master', 'sub', 'dir'] });
  p = parseGitAddress('https://github.com/octocat/Hello-World/blob/master/README');
  assert.deepEqual(p.hint, { kind: 'blob', rest: ['master', 'README'] });
  p = parseGitAddress('https://github.com/octocat/Hello-World/commit/7fd1a60b01f91b314f59955a4e4d4e80d8edf11d');
  assert.equal(p.hint.kind, 'commit');
  p = parseGitAddress('https://gitlab.com/group/sub/proj/-/tree/dev/src?ref_type=heads');
  assert.equal(p.cloneUrl, 'https://gitlab.com/group/sub/proj.git');
  assert.equal(p.repoPath, 'group/sub/proj');
  assert.deepEqual(p.hint, { kind: 'tree', rest: ['dev', 'src'] });
  p = parseGitAddress('https://gitlab.com/group/proj/-/blob/main/a/b.md');
  assert.deepEqual(p.hint, { kind: 'blob', rest: ['main', 'a', 'b.md'] });
});

test('ssh, scp and shorthand forms', () => {
  let p = parseGitAddress('git@github.com:octocat/Hello-World.git');
  assert.equal(p.form, 'scp');
  assert.equal(p.cloneUrl, 'git@github.com:octocat/Hello-World.git');
  p = parseGitAddress('ssh://git@gitea.example:2222/ish/repo.git');
  assert.equal(p.form, 'ssh');
  assert.equal(p.cloneUrl, 'ssh://git@gitea.example:2222/ish/repo.git');
  p = parseGitAddress('octocat/Hello-World');
  assert.equal(p.form, 'shorthand');
  assert.equal(p.repoPath, 'octocat/Hello-World');
  p = parseGitAddress('github:octocat/Hello-World');
  assert.equal(p.form, 'shorthand');
});

test('rejects credentials, junk and traversal', () => {
  assert.throws(() => parseGitAddress('https://user:tok123@github.com/a/b'), { code: 'credentials-in-url' });
  assert.throws(() => parseGitAddress('https://tok123@github.com/a/b'), { code: 'credentials-in-url' });
  assert.throws(() => parseGitAddress('file:///etc/passwd'), { code: 'bad-request' });
  assert.throws(() => parseGitAddress('https://github.com/'), { code: 'bad-request' });
  assert.throws(() => parseGitAddress('-uhttps://x/a/b'), { code: 'bad-request' });
  // The URL parser resolves dot segments, so traversal cannot leave the server's path space.
  assert.equal(parseGitAddress('https://github.com/x/a/%2e%2e/b').repoPath, 'x/b');
  assert.throws(() => parseGitAddress('ext::sh -c id'), { code: 'bad-request' });
  assert.equal(scrubUrls('fatal: https://u:secret@h/x'), 'fatal: https://[redacted]@h/x');
});

test('branch names with slashes resolve against real refs', () => {
  const refs = { heads: new Set(['main', 'feature/x', 'feature']), tags: new Set(['v1.0']) };
  assert.deepEqual(splitRefAndPath(['feature', 'x', 'docs'], refs, 'branch'), { ref: 'feature/x', refKind: 'branch', subpath: 'docs' });
  assert.deepEqual(splitRefAndPath(['feature', 'y'], refs, 'branch'), { ref: 'feature', refKind: 'branch', subpath: 'y' });
  assert.deepEqual(splitRefAndPath(['v1.0', 'src'], refs, 'tag'), { ref: 'v1.0', refKind: 'tag', subpath: 'src' });
  assert.deepEqual(splitRefAndPath(['main'], refs, ''), { ref: 'main', refKind: 'branch', subpath: '' });
  assert.equal(splitRefAndPath(['nope', 'x'], refs, 'branch'), null);
});

test('failures become clear messages', () => {
  const r = (stderr, extra = {}) => ({ code: 128, stdout: '', stderr, timedOut: false, ...extra });
  assert.equal(gitFailure(r('fatal: unable to access: Failed to connect to 10.0.0.1 port 3000'), 'x', { origin: G }).code, 'git-unreachable');
  assert.equal(gitFailure(r('fatal: Remote branch nope not found in upstream origin'), 'x').code, 'git-ref-not-found');
  const noAccess = gitFailure(r('fatal: Authentication failed'), 'x', { origin: G, giteaHint: true });
  assert.equal(noAccess.code, 'git-no-access');
  assert.match(noAccess.message, /Settings → Git server \(Gitea\)/);
  assert.equal(gitFailure(r('remote: Repository not found.'), 'x').code, 'git-not-found');
  assert.equal(gitFailure(r('', { timedOut: true }), 'x').code, 'git-timeout');
});

test('auth hand-off: the token reaches git only through env and never shows up', async () => {
  const token = 'tok_' + 'f00dfeedcafe1234567890';
  const encoded = Buffer.from('ish:' + token).toString('base64');
  const header = 'Authorization: Basic ' + encoded;
  const auth = {
    profile: 'Test',
    env: { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'http.http://127.0.0.1:9/.extraHeader', GIT_CONFIG_VALUE_0: header },
    redact: (text) => String(text).split(token).join('[redacted]').split(encoded).join('[redacted]'),
  };
  const git = findGit();
  // git echoes the header when asked for the config value: it must come back redacted.
  const shown = await run(git, ['config', '--get', 'http.http://127.0.0.1:9/.extraHeader'], { auth });
  assert.equal(shown.code, 0);
  assert.ok(shown.stdout.includes('[redacted]'));
  assert.ok(!shown.stdout.includes(token) && !shown.stdout.includes(encoded));
  // A clone against a closed port fails, without the token in the error.
  const root = await mkdtemp(path.join(os.tmpdir(), 'append-git-'));
  try {
    let error;
    try {
      await cloneOrRefresh({ git, reposRoot: root, url: 'http://127.0.0.1:9/ish/repo.git', ref: '', dir: path.join(root, 'clone'), auth, context: { origin: 'http://127.0.0.1:9', authName: 'Test' } });
    } catch (e) {
      error = e;
    }
    assert.ok(error);
    assert.ok(!String(error.message).includes(token) && !String(error.message).includes(encoded));
    assert.equal(error.code, 'git-unreachable');
  } finally {
    await rm(root, { recursive: true, force: true }).catch(() => {});
  }
});

test('resolveAddress: shorthand falls back to GitHub when the default Gitea lacks the repo', async () => {
  const t = await resolveAddress({ input: 'octocat/Hello-World', defaultGitea: async () => ({ url: 'http://127.0.0.1:9', profile: 'X' }), authFor: async () => null });
  assert.equal(t.url, 'https://github.com/octocat/Hello-World.git');
  assert.equal(t.server, 'github.com');
});
