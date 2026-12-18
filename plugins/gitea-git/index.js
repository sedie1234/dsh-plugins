import { existsSync, statSync } from 'node:fs';
import { mkdir, readdir, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { checkRunArgs, explainGitFailure, gitEnv, identityArgs, redact, repoPathOf, repoUrl, resolveDir, runGit, secretsOf } from './lib/git.js';
import { giteaRequest, repoSummary } from './lib/gitea.js';
import { apiBaseOf, createProfileStore, createSecretStore, GitError } from './lib/profiles.js';

export const inject = ['tools', 'webServer'];

const RPC_ROUTE = '/x/gitea-git/rpc';
const IMPORT_MAX_BYTES = 1_000_000;

const asText = (v) => (typeof v === 'string' ? v.trim() : '');
const errText = (e) => (e && e.message ? e.message : String(e));
const parseArgs = (args) => (typeof args === 'string' ? JSON.parse(args || '{}') : args ?? {});

// ------------------------------------------------------------------ guidance
const GUIDANCE = [
  '# Git server (Gitea)',
  'Tools for the company Gitea server and git: `git_profile_*` manage connection profiles, `gitea_*` call the Gitea API (repositories, branches, pull requests, issues), and `git_*` run git with the profile\'s credentials. Load the `gitea` skill before a multi-step repository task. Tokens and passwords are entered by the user in Settings → Git server (Gitea) or imported from a file with `git_profile_import`; never ask for them in chat.',
].join('\n');

const SKILL = `# Gitea and git

Work with repositories on the user's Gitea server (the default server URL is set in Settings → Git server (Gitea), and each profile has its own URL). A server on an internal network is only reachable from inside it or over its VPN: a "Cannot reach" error usually means the computer is outside it.

## Profiles
A profile holds a server URL, a user name, the commit author (name and e-mail), and a secret (an access token, or a password for basic auth). One profile is the default; every tool takes an optional \`profile\` (name or id).
- \`git_profile_list\` shows the profiles and whether each has a secret. \`git_profile_test\` checks one against \`/api/v1/user\`.
- \`git_profile_add\` / \`git_profile_update\` set the non-secret fields. The secret is never typed into chat: the user enters it in Settings → Git server (Gitea), or you import it with \`git_profile_import\`, which reads named fields from a JSON file on this computer on the Host so the value never reaches you.
- When a tool reports that a profile has no secret, tell the user where to enter it.

## Workflow
1. Pick the profile (default unless the user names another) and, for a first use, run \`git_profile_test\`.
2. Find or create the repository: \`gitea_repo_list\` (search), \`gitea_repo_get\`, \`gitea_repo_create\` (private unless the user says otherwise; \`owner\` for an organisation).
3. Get the code: \`git_clone\` into a folder (relative paths resolve against the session's working directory), or \`git_init_and_push\` to publish an existing folder (it creates the repository when missing, commits, adds \`origin\` and pushes).
4. Work in the folder with the normal file tools. Commit with \`git_run\` (\`["add","-A"]\`, \`["commit","-m","…"]\`); commits use the profile's author.
5. \`git_pull\` before \`git_push\`. On "non-fast-forward", pull (or fetch and rebase) and push again; force-push only when the user asks, with \`force_with_lease\`.

## Which tool
- \`gitea_*\` for anything on the server that is not git data: repositories, branches list, pull requests, issues, releases, organisations, collaborators. \`gitea_api\` takes any \`/api/v1\` path, method, query and JSON body (see \`<server>/api/swagger\`).
- \`git_*\` for repository contents: clone, status, fetch, pull, push, remotes. \`git_run\` runs any other git subcommand as an argument array, without a shell; it refuses global config, credential helpers and options that could reveal credentials.

## Safety
- Credentials travel only in a per-process header; remote URLs stay clean and nothing is written to git config files. Never put a token in a URL, a command, or a file.
- \`gitea_repo_delete\`, \`gitea_api\` with DELETE, and \`git_push\` with \`force_with_lease\` ask the user to confirm first. Say what will be lost before you call them.
- The commit identity of a repository cloned or published through these tools is set in that repository's own config; the global git identity is left alone.
`;

// --------------------------------------------------------------------- helpers
const textOutput = {
  schema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] },
  render: (_a, v) => [{ type: 'text', text: v.text }],
};
const profileParam = { type: 'string', description: 'Profile name or id. Omit for the default profile.' };
const dirParam = { type: 'string', description: 'Repository folder: absolute, or relative to the session\'s working directory. Defaults to the working directory.' };

function describeProfile(p) {
  const who = [p.username && `user ${p.username}`, p.authorName || p.authorEmail ? `author ${p.authorName || '?'} <${p.authorEmail || '?'}>` : ''].filter(Boolean).join(', ');
  return `- ${p.name}${p.isDefault ? ' (default)' : ''} [id ${p.id}]: ${p.url}${p.apiUrlOverride ? ` (API ${p.apiUrl})` : ''}; ${who || 'no user set'}; auth ${p.auth}, ${p.hasSecret ? 'secret stored' : 'NO SECRET — the user must enter it in Settings → Git server (Gitea)'}${p.note ? `; note: ${p.note}` : ''}`;
}

/** Read `a.b.c`, `a.b[0]` or a JSON pointer `/a/b` from parsed JSON. */
export function pick(data, pointer) {
  const text = asText(pointer);
  if (!text) throw new GitError('bad-request', 'An empty field path was given.');
  const parts = text.startsWith('/')
    ? text.slice(1).split('/').map((s) => s.replace(/~1/g, '/').replace(/~0/g, '~'))
    : text.replace(/\[(\d+)\]/g, '.$1').split('.').filter(Boolean);
  let cur = data;
  for (const part of parts) {
    if (cur === null || typeof cur !== 'object' || !Object.prototype.hasOwnProperty.call(cur, part)) return undefined;
    cur = cur[part];
  }
  return cur;
}

async function readJsonFile(file) {
  const abs = path.resolve(asText(file));
  if (!asText(file)) throw new GitError('bad-request', 'file is required.');
  let st;
  try {
    st = statSync(abs);
  } catch {
    throw new GitError('not-found', `File not found: ${abs}`);
  }
  if (!st.isFile()) throw new GitError('bad-request', `Not a file: ${abs}`);
  if (st.size > IMPORT_MAX_BYTES) throw new GitError('bad-request', `File too large (over 1 MB): ${abs}`);
  try {
    return JSON.parse((await readFile(abs, 'utf8')).replace(/^\uFEFF/, ''));
  } catch (error) {
    throw new GitError('bad-request', `Not valid JSON: ${abs} (${error.message.split('\n')[0]})`);
  }
}

// ------------------------------------------------------------------- service
export function createService({ dataDir, credentials, fetchImpl, gitPath = 'git' }) {
  const secrets = createSecretStore({ credentials, file: path.join(dataDir, 'secrets.json') });
  const profiles = createProfileStore({ file: path.join(dataDir, 'profiles.json'), secrets });

  const withSecret = async (ref) => {
    const profile = await profiles.resolve(ref);
    const secret = await secrets.get(profile.id);
    return { profile, secret };
  };
  const api = async (ref, request) => {
    const { profile, secret } = await withSecret(ref);
    if (!secret) throw new GitError('no-secret', `Profile "${profile.name}" has no token or password. The user enters it in Settings → Git server (Gitea), or import it with git_profile_import.`);
    return { profile, result: await giteaRequest(profile, secret, { ...request, fetchImpl }) };
  };

  async function git(args, { cwd, profile, secret, network = false, signal, timeoutMs } = {}) {
    const env = gitEnv(profile, secret, { withAuth: network });
    return runGit(args, { cwd, env, secrets: secretsOf(profile, secret), signal, timeoutMs, gitPath });
  }
  async function gitOk(args, opts) {
    const r = await git(args, opts);
    if (r.code !== 0) {
      const hint = explainGitFailure(r, { server: opts.profile && opts.profile.url });
      const detail = (r.stderr || r.stdout).trim().split('\n').slice(-12).join('\n');
      const shown = args.filter((a, i) => a !== '-c' && args[i - 1] !== '-c').slice(0, 6).join(' ');
      throw new GitError('git-failed', `git ${shown} failed${r.code === null ? '' : ` (exit ${r.code})`}.${hint ? ' ' + hint : ''}${detail ? `\n${detail}` : ''}`);
    }
    return r;
  }

  /** The profile for an existing repository: explicit, else the one whose server hosts the remote, else the default. */
  async function profileForRepo(ref, cwd, remote = 'origin') {
    if (asText(ref)) return withSecret(ref);
    try {
      const r = await runGit(['remote', 'get-url', remote], { cwd, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }, gitPath, timeoutMs: 15_000 });
      const url = r.code === 0 ? r.stdout.trim() : '';
      if (url) {
        const list = await profiles.list();
        const match = list.filter((p) => url.startsWith(p.url + '/')).sort((a, b) => Number(b.isDefault) - Number(a.isDefault))[0];
        if (match) return withSecret(match.id);
      }
    } catch {
      /* fall back to the default */
    }
    return withSecret('');
  }

  async function setLocalIdentity(cwd, profile) {
    if (profile.authorName) await gitOk(['config', '--local', 'user.name', profile.authorName], { cwd, profile });
    if (profile.authorEmail) await gitOk(['config', '--local', 'user.email', profile.authorEmail], { cwd, profile });
  }

  async function ownerOf(profile, secret, owner) {
    if (asText(owner)) return asText(owner);
    if (profile.username) return profile.username;
    const me = await giteaRequest(profile, secret, { path: '/user', fetchImpl });
    return me.data.login;
  }

  async function testProfile(ref) {
    const { profile, secret } = await withSecret(ref);
    const lines = [`Profile "${profile.name}" → ${apiBaseOf(profile)}`];
    let version = '';
    try {
      const v = await giteaRequest(profile, secret, { path: '/version', fetchImpl });
      version = v.data && v.data.version ? v.data.version : '';
    } catch (error) {
      if (error.code === 'unreachable') throw error;
    }
    if (!secret) {
      lines.push(`Server reachable${version ? ` (Gitea ${version})` : ''}, but the profile has no secret: enter a token in Settings → Git server (Gitea).`);
      return { ok: false, text: lines.join('\n'), login: '' };
    }
    const me = await giteaRequest(profile, secret, { path: '/user', fetchImpl });
    const u = me.data || {};
    lines.push(`Signed in as ${u.login}${u.full_name ? ` (${u.full_name})` : ''}${version ? `, Gitea ${version}` : ''}.`);
    if (profile.username && u.login && profile.username.toLowerCase() !== String(u.login).toLowerCase()) lines.push(`Note: the profile's user name is "${profile.username}" but the token belongs to "${u.login}".`);
    return { ok: true, text: lines.join('\n'), login: u.login || '', fullName: u.full_name || '', version };
  }

  async function importProfile(input) {
    const sources = Array.isArray(input.sources) ? input.sources : [];
    if (sources.length === 0) throw new GitError('bad-request', 'sources must list at least one { file, fields } entry.');
    const allowed = ['name', 'url', 'apiUrl', 'username', 'authorName', 'authorEmail', 'note', 'secret'];
    const values = {};
    for (const src of sources) {
      const data = await readJsonFile(src && src.file);
      const fields = src && src.fields && typeof src.fields === 'object' ? src.fields : {};
      for (const [field, pointer] of Object.entries(fields)) {
        if (!allowed.includes(field)) throw new GitError('bad-request', `Unknown field "${field}". Allowed: ${allowed.join(', ')}.`);
        const value = pick(data, pointer);
        if (value === undefined || value === null || value === '') throw new GitError('not-found', `${field}: nothing at "${pointer}" in ${path.resolve(src.file)}.`);
        if (typeof value !== 'string' && typeof value !== 'number') throw new GitError('bad-request', `${field}: the value at "${pointer}" is not text.`);
        values[field] = String(value);
      }
    }
    const fields = { ...values };
    if (input.auth) fields.auth = input.auth;
    const target = asText(input.profile);
    let result;
    let existing;
    try {
      existing = target ? await profiles.resolve(target) : undefined;
    } catch {
      existing = undefined;
    }
    if (existing) result = await profiles.update(existing.id, fields);
    else {
      if (!fields.name) fields.name = target || 'Imported profile';
      result = await profiles.add({ ...fields, isDefault: !!input.make_default });
    }
    if (input.make_default) result = await profiles.setDefault(result.id);
    const shown = Object.keys(values).filter((k) => k !== 'secret').map((k) => `${k} = ${values[k]}`);
    return { profile: result, text: `${existing ? 'Updated' : 'Created'} profile "${result.name}".\n${shown.length ? 'Imported: ' + shown.join('; ') + '\n' : ''}${values.secret ? `Secret imported into ${secrets.backend() === 'credentials' ? 'the credential store' : 'the private secrets file'} (not shown).` : 'No secret imported.'}\n${describeProfile(result)}` };
  }

  /**
   * For other plugins (e.g. Append): credentials for one git URL on a profile's server, as a
   * per-process environment plus a redactor. The secret itself is never returned.
   * @returns {Promise<{ profile: string, env: object|null, redact: (text: string) => string } | null>}
   */
  async function authForUrl(url) {
    const target = String(url || '').toLowerCase();
    if (!/^https?:\/\//.test(target)) return null;
    const list = await profiles.list();
    const match = list
      .filter((p) => target.startsWith(String(p.url).toLowerCase().replace(/\/+$/, '') + '/'))
      .sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || Number(b.hasSecret) - Number(a.hasSecret))[0];
    if (!match) return null;
    const { profile, secret } = await withSecret(match.id);
    if (!secret) return { profile: profile.name, env: null, redact: (text) => redact(text) };
    const hidden = secretsOf(profile, secret);
    return { profile: profile.name, env: gitEnv(profile, secret, { withAuth: true }), redact: (text) => redact(text, hidden) };
  }

  /** The default profile's server, for resolving `owner/repo` shorthands elsewhere. */
  async function defaultServer() {
    try {
      const p = await profiles.describe('');
      return { url: p.url, profile: p.name };
    } catch {
      return null;
    }
  }

  return { profiles, secrets, withSecret, api, git, gitOk, profileForRepo, setLocalIdentity, ownerOf, testProfile, importProfile, fetchImpl, authForUrl, defaultServer };
}

/** Process-wide handle other plugins use to borrow Gitea credentials for git (never the secret itself). */
export const BRIDGE = Symbol.for('dsh.gitea-git');

// --------------------------------------------------------------------- tools
function registerTools(ctx, service) {
  const register = (definition) => ctx.effect(() => ctx.tools.register({ output: textOutput, ...definition }), `gitea-git: ${definition.name}`);
  const cwdOf = (exec) => {
    const agent = exec && exec.agent;
    const wd = ctx.get('workingDirectory');
    const session = agent ? agent.session ?? ctx.get('sessions')?.get?.(agent.id) : undefined;
    try {
      const dir = session && wd ? wd.get(session) : undefined;
      if (dir) return dir;
    } catch {
      /* fall through */
    }
    return session?.header?.cwd || wd?.defaultDirectory || os.homedir();
  };
  const dirOf = (exec, input) => {
    const dir = resolveDir(cwdOf(exec), input);
    if (!existsSync(dir)) throw new GitError('not-found', `Folder not found: ${dir}`);
    return dir;
  };
  async function confirm(exec, question, detail, yes) {
    const questions = ctx.get('userQuestions');
    if (!questions || !exec || !exec.agent) throw new GitError('needs-user', 'This needs the user\'s confirmation, and nobody can be asked here. Ask the user to do it on the server, or to confirm in a session where questions can be answered.');
    let answer;
    try {
      answer = await questions.ask({ questions: [{ id: 'confirm', header: 'Git server', question, detail, options: [{ label: yes }, { label: 'Cancel' }] }], agent: exec.agent, signal: exec.signal });
    } catch (error) {
      throw new GitError('needs-user', `The user could not be asked (${errText(error)}); nothing was changed.`);
    }
    const item = answer && Array.isArray(answer.answers) ? answer.answers[0] : undefined;
    return !!item && Array.isArray(item.selected) && item.selected.includes(yes);
  }
  const gitOutput = (r) => [r.stdout.trim(), r.stderr.trim()].filter(Boolean).join('\n') + (r.truncated ? '\n(output truncated)' : '');

  // ---- profiles
  register({
    name: 'git_profile_list',
    description: 'List the Git server (Gitea) connection profiles: server URL, user, commit author, auth method, whether a secret is stored, and which one is the default. Secrets are never shown.',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
    guidance: { section: 'gitea-git', order: 'TOOLS_SDK', text: GUIDANCE },
    isConcurrencySafe: () => true,
    presentCall: () => ({ card: 'generic', title: 'List Git server profiles', kind: 'read' }),
    async execute() {
      const list = await service.profiles.list();
      const settings = await service.profiles.settings();
      return { text: [`Default server URL for new profiles: ${settings.defaultServerUrl}`, list.length ? list.map(describeProfile).join('\n') : 'No profiles yet. Add one with git_profile_add, or the user can add one in Settings → Git server (Gitea).'].join('\n') };
    },
  });
  const profileFields = {
    name: { type: 'string', description: 'Display name, unique.' },
    url: { type: 'string', description: 'Server URL, e.g. http://gitea.example.com:3000. Defaults to the default server URL from Settings.' },
    api_url: { type: 'string', description: 'API base URL; leave empty to use <url>/api/v1.' },
    username: { type: 'string', description: 'Gitea user name.' },
    author_name: { type: 'string', description: 'Commit author name used for commits through these tools.' },
    author_email: { type: 'string', description: 'Commit author e-mail.' },
    auth: { type: 'string', enum: ['token', 'basic'], description: '"token" (access token, default) or "basic" (password).' },
    note: { type: 'string', description: 'Optional note.' },
  };
  const fieldsOf = (i) => ({ name: i.name, url: i.url, apiUrl: i.api_url, username: i.username, authorName: i.author_name, authorEmail: i.author_email, auth: i.auth, note: i.note });
  const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
  register({
    name: 'git_profile_add',
    description: 'Add a Git server (Gitea) connection profile with its non-secret fields. The token or password is not accepted here: the user enters it in Settings → Git server (Gitea), or import it from a file with git_profile_import.',
    parameters: { type: 'object', properties: { ...profileFields, make_default: { type: 'boolean', description: 'Make it the default profile.' } }, required: ['name'], additionalProperties: false },
    presentCall: (a) => ({ card: 'generic', title: `Add Git server profile ${a && a.name ? a.name : ''}`.trim(), kind: 'edit' }),
    async execute(args) {
      const i = parseArgs(args);
      const p = await service.profiles.add({ ...clean(fieldsOf(i)), isDefault: !!i.make_default });
      return { text: `Added profile.\n${describeProfile(p)}` };
    },
  });
  register({
    name: 'git_profile_update',
    description: 'Change non-secret fields of a Git server profile (name, server URL, API URL, user name, commit author, auth method, note). Secrets are changed by the user in Settings, or with git_profile_import.',
    parameters: { type: 'object', properties: { profile: { type: 'string', description: 'Profile name or id to change.' }, ...profileFields }, required: ['profile'], additionalProperties: false },
    presentCall: (a) => ({ card: 'generic', title: `Update Git server profile ${a && a.profile ? a.profile : ''}`.trim(), kind: 'edit' }),
    async execute(args) {
      const i = parseArgs(args);
      const p = await service.profiles.update(i.profile, clean(fieldsOf(i)));
      return { text: `Updated profile.\n${describeProfile(p)}` };
    },
  });
  register({
    name: 'git_profile_remove',
    description: 'Remove a Git server profile and its stored secret.',
    parameters: { type: 'object', properties: { profile: { type: 'string', description: 'Profile name or id.' } }, required: ['profile'], additionalProperties: false },
    presentCall: (a) => ({ card: 'generic', title: `Remove Git server profile ${a && a.profile ? a.profile : ''}`.trim(), kind: 'delete' }),
    async execute(args) {
      const p = await service.profiles.remove(parseArgs(args).profile);
      return { text: `Removed profile "${p.name}" and its secret.` };
    },
  });
  register({
    name: 'git_profile_set_default',
    description: 'Make a Git server profile the default one used when a tool is called without a profile.',
    parameters: { type: 'object', properties: { profile: { type: 'string', description: 'Profile name or id.' } }, required: ['profile'], additionalProperties: false },
    presentCall: (a) => ({ card: 'generic', title: `Use ${a && a.profile ? a.profile : 'profile'} as default`, kind: 'edit' }),
    async execute(args) {
      const p = await service.profiles.setDefault(parseArgs(args).profile);
      return { text: `Default profile is now "${p.name}".` };
    },
  });
  register({
    name: 'git_profile_test',
    description: 'Check a Git server profile: reach the server and resolve the account its token belongs to (GET /api/v1/user).',
    parameters: { type: 'object', properties: { profile: profileParam }, additionalProperties: false },
    isConcurrencySafe: () => true,
    presentCall: (a) => ({ card: 'generic', title: `Test Git server profile ${a && a.profile ? a.profile : ''}`.trim(), kind: 'fetch' }),
    async execute(args) {
      return { text: (await service.testProfile(parseArgs(args).profile)).text };
    },
  });
  register({
    name: 'git_profile_import',
    description: 'Create or update a Git server profile from fields of JSON files on this computer. The Host reads only the named fields; a `secret` field goes straight to the credential store and is never shown to you. Field paths are dotted (gitea.token) or JSON pointers (/gitea/token).',
    parameters: {
      type: 'object',
      properties: {
        profile: { type: 'string', description: 'Existing profile name or id to update, or the name of a new profile.' },
        sources: {
          type: 'array',
          description: 'Files and the fields to take from each.',
          items: {
            type: 'object',
            properties: {
              file: { type: 'string', description: 'Absolute path of a JSON file (UNC paths such as \\\\wsl.localhost\\... work).' },
              fields: {
                type: 'object',
                description: 'Map of profile field → path in the file. Fields: name, url, apiUrl, username, authorName, authorEmail, note, secret.',
                properties: {
                  name: { type: 'string' }, url: { type: 'string' }, apiUrl: { type: 'string' }, username: { type: 'string' },
                  authorName: { type: 'string' }, authorEmail: { type: 'string' }, note: { type: 'string' }, secret: { type: 'string' },
                },
                additionalProperties: false,
              },
            },
            required: ['file', 'fields'],
            additionalProperties: false,
          },
        },
        auth: { type: 'string', enum: ['token', 'basic'], description: 'Auth method of the imported secret (default token).' },
        make_default: { type: 'boolean', description: 'Make the profile the default.' },
      },
      required: ['profile', 'sources'],
      additionalProperties: false,
    },
    presentCall: (a) => ({ card: 'generic', title: `Import Git server profile ${a && a.profile ? a.profile : ''}`.trim(), kind: 'edit' }),
    async execute(args) {
      return { text: (await service.importProfile(parseArgs(args))).text };
    },
  });

  // ---- Gitea API
  register({
    name: 'gitea_repo_list',
    description: 'List repositories on the Gitea server that the profile\'s account can access (its own and its organisations\'), optionally filtered by a search text.',
    parameters: {
      type: 'object',
      properties: { profile: profileParam, query: { type: 'string', description: 'Search text (name or description).' }, limit: { type: 'integer', description: '1-50, default 30.' }, page: { type: 'integer', description: 'Page, default 1.' } },
      additionalProperties: false,
    },
    isConcurrencySafe: () => true,
    presentCall: (a) => ({ card: 'generic', title: a && a.query ? `Search repositories "${a.query}"` : 'List repositories', kind: 'search' }),
    async execute(args, exec) {
      const i = parseArgs(args);
      const limit = Math.min(50, Math.max(1, Number(i.limit) || 30));
      const page = Math.max(1, Number(i.page) || 1);
      const q = asText(i.query);
      const { profile, result } = await service.api(i.profile, q ? { path: '/repos/search', query: { q, limit, page, sort: 'updated', order: 'desc' }, signal: exec?.signal } : { path: '/user/repos', query: { limit, page }, signal: exec?.signal });
      const list = Array.isArray(result.data) ? result.data : Array.isArray(result.data?.data) ? result.data.data : [];
      const lines = list.map((r) => `- ${r.full_name}${r.private ? ' (private)' : ''}${r.empty ? ' (empty)' : ''}${r.archived ? ' (archived)' : ''} — ${r.description || 'no description'}; default branch ${r.default_branch || '?'}; updated ${r.updated_at || '?'}`);
      const total = result.total ? ` of ${result.total}` : '';
      return { text: `${profile.url}: ${list.length}${total} repositories (page ${page}).\n${lines.join('\n') || '(none)'}` };
    },
  });
  register({
    name: 'gitea_repo_get',
    description: 'Show one repository on the Gitea server (owner/name): visibility, default branch, URLs, and its branches.',
    parameters: { type: 'object', properties: { profile: profileParam, repo: { type: 'string', description: 'owner/name' } }, required: ['repo'], additionalProperties: false },
    isConcurrencySafe: () => true,
    presentCall: (a) => ({ card: 'generic', title: `Repository ${a && a.repo ? a.repo : ''}`.trim(), kind: 'read' }),
    async execute(args, exec) {
      const i = parseArgs(args);
      const repo = asText(i.repo).replace(/\.git$/i, '');
      if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new GitError('bad-request', 'repo must be owner/name.');
      const { result } = await service.api(i.profile, { path: `/repos/${repo}`, signal: exec?.signal });
      let branches = [];
      try {
        branches = (await service.api(i.profile, { path: `/repos/${repo}/branches`, query: { limit: 50 }, signal: exec?.signal })).result.data || [];
      } catch {
        branches = [];
      }
      const s = repoSummary(result.data);
      return { text: `${JSON.stringify(s, null, 2)}\nBranches: ${branches.map((b) => b.name).join(', ') || '(none)'}` };
    },
  });
  register({
    name: 'gitea_repo_create',
    description: 'Create a repository on the Gitea server, for the account or for an organisation. Private by default.',
    parameters: {
      type: 'object',
      properties: {
        profile: profileParam,
        name: { type: 'string', description: 'Repository name.' },
        owner: { type: 'string', description: 'Organisation name; omit to create it for the profile\'s own account.' },
        description: { type: 'string' },
        private: { type: 'boolean', description: 'Default true.' },
        default_branch: { type: 'string', description: 'Default branch name, e.g. main.' },
        auto_init: { type: 'boolean', description: 'Create an initial commit with README (and .gitignore / license when given). Leave false when you will push an existing folder.' },
        gitignores: { type: 'string', description: 'Gitignore template name(s), comma separated, e.g. Python,Node.' },
        license: { type: 'string', description: 'License template, e.g. MIT.' },
      },
      required: ['name'],
      additionalProperties: false,
    },
    presentCall: (a) => ({ card: 'generic', title: `Create repository ${a && a.owner ? a.owner + '/' : ''}${a && a.name ? a.name : ''}`, kind: 'edit' }),
    async execute(args, exec) {
      const i = parseArgs(args);
      const name = asText(i.name);
      if (!/^[\w.-]+$/.test(name)) throw new GitError('bad-request', 'name may contain letters, digits, ".", "-" and "_".');
      const body = { name, description: asText(i.description), private: i.private !== false, auto_init: !!i.auto_init };
      if (asText(i.default_branch)) body.default_branch = asText(i.default_branch);
      if (asText(i.gitignores)) body.gitignores = asText(i.gitignores);
      if (asText(i.license)) body.license = asText(i.license);
      if (body.auto_init) body.readme = 'Default';
      const owner = asText(i.owner);
      const { result } = await service.api(i.profile, { method: 'POST', path: owner ? `/orgs/${encodeURIComponent(owner)}/repos` : '/user/repos', body, signal: exec?.signal });
      const s = repoSummary(result.data);
      return { text: `Created ${s.full_name} (${s.private ? 'private' : 'public'}).\nClone URL: ${s.clone_url}\nWeb: ${s.html_url}` };
    },
  });
  register({
    name: 'gitea_repo_delete',
    description: 'Delete a repository on the Gitea server permanently. Always asks the user to confirm, naming the repository.',
    parameters: { type: 'object', properties: { profile: profileParam, repo: { type: 'string', description: 'owner/name' } }, required: ['repo'], additionalProperties: false },
    presentCall: (a) => ({ card: 'generic', title: `Delete repository ${a && a.repo ? a.repo : ''}`.trim(), kind: 'delete' }),
    async execute(args, exec) {
      const i = parseArgs(args);
      const repo = asText(i.repo).replace(/\.git$/i, '');
      if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new GitError('bad-request', 'repo must be owner/name.');
      const { profile } = await service.withSecret(i.profile);
      await service.api(i.profile, { path: `/repos/${repo}`, signal: exec?.signal });
      const ok = await confirm(exec, `Delete the repository ${repo} on ${profile.url}?`, 'This removes the repository with all its code, branches, issues and pull requests. It cannot be undone.', `Delete ${repo}`);
      if (!ok) return { text: `Not deleted: the user did not confirm. ${repo} is unchanged.` };
      await service.api(i.profile, { method: 'DELETE', path: `/repos/${repo}`, signal: exec?.signal });
      return { text: `Deleted ${repo}.` };
    },
  });
  register({
    name: 'gitea_api',
    description: 'Call any Gitea API endpoint under /api/v1 with the profile\'s credentials: branches, pull requests, issues, releases, organisations, collaborators, and more. DELETE asks the user to confirm. Reference: <server>/api/swagger.',
    parameters: {
      type: 'object',
      properties: {
        profile: profileParam,
        method: { type: 'string', enum: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'], description: 'Default GET.' },
        path: { type: 'string', description: 'Path under /api/v1, e.g. /repos/{owner}/{repo}/pulls.' },
        query: { type: 'object', description: 'Query parameters.' },
        body: { type: 'object', description: 'JSON body for POST, PUT and PATCH.' },
      },
      required: ['path'],
      additionalProperties: false,
    },
    isConcurrencySafe: (a) => {
      try {
        return String(parseArgs(a).method || 'GET').toUpperCase() === 'GET';
      } catch {
        return false;
      }
    },
    presentCall: (a) => ({ card: 'generic', title: `Gitea ${String((a && a.method) || 'GET').toUpperCase()} ${a && a.path ? a.path : ''}`.trim(), kind: String((a && a.method) || 'GET').toUpperCase() === 'GET' ? 'fetch' : 'edit' }),
    async execute(args, exec) {
      const i = parseArgs(args);
      const method = String(i.method || 'GET').toUpperCase();
      if (method === 'DELETE') {
        const { profile } = await service.withSecret(i.profile);
        const ok = await confirm(exec, `Send DELETE ${i.path} to ${profile.url}?`, 'The server deletes what this path names. It may not be undoable.', 'Delete');
        if (!ok) return { text: 'Not sent: the user did not confirm.' };
      }
      const { result } = await service.api(i.profile, { method, path: i.path, query: i.query, body: i.body, signal: exec?.signal });
      const body = typeof result.data === 'string' ? result.data : JSON.stringify(result.data, null, 2);
      const capped = body && body.length > 60_000 ? body.slice(0, 60_000) + '\n… (truncated)' : body;
      return { text: `HTTP ${result.status}${result.total ? `, total ${result.total}` : ''}\n${capped || '(no content)'}` };
    },
  });

  // ---- git
  register({
    name: 'git_clone',
    description: 'Clone a repository from the Gitea server (owner/name or an http(s) URL) with the profile\'s credentials, and set the profile\'s commit author in the clone. The remote URL stays free of credentials.',
    parameters: {
      type: 'object',
      properties: {
        profile: profileParam,
        repo: { type: 'string', description: 'owner/name on the profile\'s server, or a full http(s) URL.' },
        dir: { type: 'string', description: 'Target folder (absolute or relative to the working directory). Default: the repository name inside the working directory. Must not exist or be empty.' },
        branch: { type: 'string' },
        depth: { type: 'integer', description: 'Shallow clone depth.' },
      },
      required: ['repo'],
      additionalProperties: false,
    },
    presentCall: (a) => ({ card: 'generic', title: `Clone ${a && a.repo ? a.repo : ''}`.trim(), kind: 'fetch' }),
    timeoutMs: 30 * 60_000,
    async execute(args, exec) {
      const i = parseArgs(args);
      const { profile, secret } = await service.withSecret(i.profile);
      const url = repoUrl(profile, i.repo);
      const name = url.replace(/\/+$/, '').split('/').pop().replace(/\.git$/i, '') || 'repo';
      const target = resolveDir(cwdOf(exec), asText(i.dir) || name);
      if (existsSync(target) && (await readdir(target)).length > 0) throw new GitError('exists', `${target} already exists and is not empty.`);
      await mkdir(path.dirname(target), { recursive: true });
      const cmd = ['clone', '--progress'];
      if (asText(i.branch)) cmd.push('--branch', asText(i.branch));
      if (Number(i.depth) > 0) cmd.push('--depth', String(Math.floor(Number(i.depth))));
      cmd.push('--', url, target);
      await service.gitOk(cmd, { cwd: path.dirname(target), profile, secret, network: true, signal: exec?.signal, timeoutMs: 30 * 60_000 });
      await service.setLocalIdentity(target, profile);
      const head = await service.git(['log', '-1', '--oneline'], { cwd: target, profile });
      return { text: `Cloned ${url} into ${target}.\n${head.code === 0 ? 'HEAD: ' + head.stdout.trim() : 'The repository is empty.'}\nCommit author in this clone: ${profile.authorName || '(unset)'} <${profile.authorEmail || 'unset'}>.` };
    },
  });
  const remoteParam = { type: 'string', description: 'Remote name, default origin.' };
  register({
    name: 'git_status',
    description: 'Show the state of a local repository: branch and upstream, changed files, remotes, and the last commit.',
    parameters: { type: 'object', properties: { dir: dirParam }, additionalProperties: false },
    isConcurrencySafe: () => true,
    presentCall: (a) => ({ card: 'generic', title: `git status ${a && a.dir ? a.dir : ''}`.trim(), kind: 'read' }),
    async execute(args, exec) {
      const i = parseArgs(args);
      const cwd = dirOf(exec, i.dir);
      const { profile } = await service.profileForRepo('', cwd).catch(() => ({ profile: { url: '', username: '' } }));
      const status = await service.gitOk(['status', '--short', '--branch'], { cwd, profile });
      const remotes = await service.git(['remote', '-v'], { cwd, profile });
      const last = await service.git(['log', '-1', '--format=%h %an <%ae> %ar: %s'], { cwd, profile });
      return { text: `${cwd}\n${status.stdout.trim()}\nRemotes:\n${remotes.stdout.trim() || '(none)'}\nLast commit: ${last.code === 0 ? last.stdout.trim() : '(none)'}` };
    },
  });
  register({
    name: 'git_fetch',
    description: 'Fetch from a remote of a local repository with the matching profile\'s credentials.',
    parameters: { type: 'object', properties: { profile: profileParam, dir: dirParam, remote: remoteParam, prune: { type: 'boolean' } }, additionalProperties: false },
    presentCall: (a) => ({ card: 'generic', title: `git fetch ${(a && a.remote) || 'origin'}`, kind: 'fetch' }),
    timeoutMs: 30 * 60_000,
    async execute(args, exec) {
      const i = parseArgs(args);
      const cwd = dirOf(exec, i.dir);
      const remote = asText(i.remote) || 'origin';
      const { profile, secret } = await service.profileForRepo(i.profile, cwd, remote);
      const r = await service.gitOk(['fetch', ...(i.prune ? ['--prune'] : []), remote], { cwd, profile, secret, network: true, signal: exec?.signal, timeoutMs: 30 * 60_000 });
      return { text: `Fetched ${remote} (profile ${profile.name}).\n${gitOutput(r)}`.trim() };
    },
  });
  register({
    name: 'git_pull',
    description: 'Pull a branch from a remote into a local repository with the matching profile\'s credentials. Merge commits use the profile\'s author.',
    parameters: {
      type: 'object',
      properties: { profile: profileParam, dir: dirParam, remote: remoteParam, branch: { type: 'string', description: 'Default: the current branch\'s upstream.' }, rebase: { type: 'boolean', description: 'Rebase instead of merge.' }, ff_only: { type: 'boolean', description: 'Refuse anything but a fast-forward.' } },
      additionalProperties: false,
    },
    presentCall: (a) => ({ card: 'generic', title: `git pull ${(a && a.remote) || ''} ${(a && a.branch) || ''}`.trim(), kind: 'fetch' }),
    timeoutMs: 30 * 60_000,
    async execute(args, exec) {
      const i = parseArgs(args);
      const cwd = dirOf(exec, i.dir);
      const remote = asText(i.remote) || 'origin';
      const { profile, secret } = await service.profileForRepo(i.profile, cwd, remote);
      const cmd = [...identityArgs(profile), 'pull', '--no-edit'];
      if (i.rebase) cmd.push('--rebase');
      else if (i.ff_only) cmd.push('--ff-only');
      else cmd.push('--no-rebase');
      if (asText(i.branch) || asText(i.remote)) cmd.push(remote);
      if (asText(i.branch)) cmd.push(asText(i.branch));
      const r = await service.gitOk(cmd, { cwd, profile, secret, network: true, signal: exec?.signal, timeoutMs: 30 * 60_000 });
      return { text: `Pulled (profile ${profile.name}).\n${gitOutput(r)}`.trim() };
    },
  });
  register({
    name: 'git_push',
    description: 'Push a local branch (and optionally tags) to a remote with the matching profile\'s credentials. force_with_lease asks the user to confirm first.',
    parameters: {
      type: 'object',
      properties: {
        profile: profileParam,
        dir: dirParam,
        remote: remoteParam,
        branch: { type: 'string', description: 'Branch to push; default the current branch.' },
        set_upstream: { type: 'boolean', description: 'Set the upstream (-u).' },
        tags: { type: 'boolean', description: 'Also push tags.' },
        force_with_lease: { type: 'boolean', description: 'Overwrite the remote branch if it is where you last saw it. Only when the user asked for a force push.' },
      },
      additionalProperties: false,
    },
    presentCall: (a) => ({ card: 'generic', title: `git push ${(a && a.remote) || 'origin'} ${(a && a.branch) || ''}${a && a.force_with_lease ? ' (force)' : ''}`.trim(), kind: 'edit' }),
    timeoutMs: 30 * 60_000,
    async execute(args, exec) {
      const i = parseArgs(args);
      const cwd = dirOf(exec, i.dir);
      const remote = asText(i.remote) || 'origin';
      const { profile, secret } = await service.profileForRepo(i.profile, cwd, remote);
      let branch = asText(i.branch);
      if (!branch) {
        const cur = await service.gitOk(['rev-parse', '--abbrev-ref', 'HEAD'], { cwd, profile });
        branch = cur.stdout.trim();
        if (!branch || branch === 'HEAD') throw new GitError('bad-request', 'HEAD is detached; name the branch to push.');
      }
      if (i.force_with_lease) {
        const ok = await confirm(exec, `Force-push ${branch} to ${remote}?`, 'Commits on the remote branch that are not in your local branch will be lost (with lease: only if the remote is where it was last fetched).', 'Force-push');
        if (!ok) return { text: 'Not pushed: the user did not confirm the force push.' };
      }
      const cmd = ['push', '--porcelain'];
      if (i.set_upstream) cmd.push('--set-upstream');
      if (i.force_with_lease) cmd.push('--force-with-lease');
      cmd.push(remote, branch);
      const r = await service.gitOk(cmd, { cwd, profile, secret, network: true, signal: exec?.signal, timeoutMs: 30 * 60_000 });
      if (i.tags) await service.gitOk(['push', '--tags', remote], { cwd, profile, secret, network: true, signal: exec?.signal, timeoutMs: 30 * 60_000 });
      return { text: `Pushed ${branch} to ${remote} (profile ${profile.name}).\n${gitOutput(r)}`.trim() };
    },
  });
  register({
    name: 'git_remote_add',
    description: 'Add (or with replace, re-point) a remote of a local repository to a repository on the Gitea server. The URL is stored without credentials.',
    parameters: { type: 'object', properties: { profile: profileParam, dir: dirParam, name: { type: 'string', description: 'Remote name, default origin.' }, repo: { type: 'string', description: 'owner/name or http(s) URL.' }, replace: { type: 'boolean', description: 'Change the URL if the remote exists.' } }, required: ['repo'], additionalProperties: false },
    presentCall: (a) => ({ card: 'generic', title: `git remote add ${(a && a.name) || 'origin'} ${(a && a.repo) || ''}`.trim(), kind: 'edit' }),
    async execute(args, exec) {
      const i = parseArgs(args);
      const cwd = dirOf(exec, i.dir);
      const { profile } = await service.withSecret(i.profile);
      const name = asText(i.name) || 'origin';
      const url = repoUrl(profile, i.repo);
      const existing = await service.git(['remote', 'get-url', name], { cwd, profile });
      if (existing.code === 0) {
        if (!i.replace) throw new GitError('exists', `Remote ${name} already exists (${existing.stdout.trim()}). Pass replace: true to change it.`);
        await service.gitOk(['remote', 'set-url', name, url], { cwd, profile });
        return { text: `Remote ${name} now points to ${url}.` };
      }
      await service.gitOk(['remote', 'add', name, url], { cwd, profile });
      return { text: `Added remote ${name} → ${url}.` };
    },
  });
  register({
    name: 'git_init_and_push',
    description: 'Publish a local folder to the Gitea server in one step: create the repository if it is missing (private by default), git init and commit if needed (with the profile\'s author), add the remote, and push with upstream.',
    parameters: {
      type: 'object',
      properties: {
        profile: profileParam,
        dir: dirParam,
        name: { type: 'string', description: 'Repository name; default the folder name.' },
        owner: { type: 'string', description: 'Organisation; omit for the profile\'s account.' },
        private: { type: 'boolean', description: 'Visibility when the repository is created. Default true.' },
        description: { type: 'string' },
        branch: { type: 'string', description: 'Branch to create and push. Default: the current branch, or main for a new repository.' },
        message: { type: 'string', description: 'Message of the first commit, when one is needed. Default "Initial commit".' },
        remote: { type: 'string', description: 'Remote name, default origin.' },
      },
      additionalProperties: false,
    },
    presentCall: (a) => ({ card: 'generic', title: `Publish ${(a && a.dir) || 'folder'} to Gitea`, kind: 'edit' }),
    timeoutMs: 30 * 60_000,
    async execute(args, exec) {
      const i = parseArgs(args);
      const cwd = dirOf(exec, i.dir);
      const { profile, secret } = await service.withSecret(i.profile);
      if (!secret) throw new GitError('no-secret', `Profile "${profile.name}" has no token or password. The user enters it in Settings → Git server (Gitea).`);
      const name = asText(i.name) || path.basename(cwd);
      if (!/^[\w.-]+$/.test(name)) throw new GitError('bad-request', `Repository name "${name}" is not valid; pass name.`);
      const owner = await service.ownerOf(profile, secret, i.owner);
      const remote = asText(i.remote) || 'origin';
      const steps = [];
      // 1. repository on the server
      let created = false;
      try {
        await service.api(profile.id, { path: `/repos/${owner}/${name}`, signal: exec?.signal });
        steps.push(`Repository ${owner}/${name} already exists.`);
      } catch (error) {
        if (error.status !== 404) throw error;
        const isSelf = !asText(i.owner) || asText(i.owner).toLowerCase() === String(profile.username || '').toLowerCase();
        const body = { name, private: i.private !== false, description: asText(i.description), auto_init: false };
        await service.api(profile.id, { method: 'POST', path: isSelf ? '/user/repos' : `/orgs/${encodeURIComponent(owner)}/repos`, body, signal: exec?.signal });
        created = true;
        steps.push(`Created ${owner}/${name} (${body.private ? 'private' : 'public'}).`);
      }
      // 2. local repository
      const inside = await service.git(['rev-parse', '--is-inside-work-tree'], { cwd, profile });
      const top = inside.code === 0 ? (await service.git(['rev-parse', '--show-toplevel'], { cwd, profile })).stdout.trim() : '';
      if (inside.code !== 0 || path.resolve(top) !== path.resolve(cwd)) {
        if (inside.code === 0) throw new GitError('bad-request', `${cwd} is inside another repository (${top}); publish that folder instead or pass its path.`);
        await service.gitOk(['init', '-b', asText(i.branch) || 'main'], { cwd, profile });
        steps.push('Initialised a git repository.');
      }
      await service.setLocalIdentity(cwd, profile);
      const hasCommit = (await service.git(['rev-parse', '--verify', 'HEAD'], { cwd, profile })).code === 0;
      if (!hasCommit) {
        await service.gitOk(['add', '-A'], { cwd, profile });
        const staged = (await service.git(['diff', '--cached', '--quiet'], { cwd, profile })).code !== 0;
        await service.gitOk([...identityArgs(profile), 'commit', ...(staged ? [] : ['--allow-empty']), '-m', asText(i.message) || 'Initial commit'], { cwd, profile });
        steps.push(`Committed ${staged ? 'the folder contents' : 'an empty first commit'}.`);
      }
      let branch = asText(i.branch);
      const current = (await service.gitOk(['rev-parse', '--abbrev-ref', 'HEAD'], { cwd, profile })).stdout.trim();
      if (branch && branch !== current) {
        await service.gitOk(['branch', '-M', branch], { cwd, profile });
        steps.push(`Renamed the branch to ${branch}.`);
      }
      branch = branch || current;
      // 3. remote and push
      const url = repoUrl(profile, `${owner}/${name}`);
      const existing = await service.git(['remote', 'get-url', remote], { cwd, profile });
      if (existing.code === 0) {
        const now = existing.stdout.trim();
        if (now !== url) {
          if (repoPathOf(profile, now) !== `${owner}/${name}`) throw new GitError('exists', `Remote ${remote} already points to ${now}. Pass another remote name, or re-point it with git_remote_add replace: true.`);
          await service.gitOk(['remote', 'set-url', remote, url], { cwd, profile });
        }
      } else {
        await service.gitOk(['remote', 'add', remote, url], { cwd, profile });
        steps.push(`Added remote ${remote} → ${url}.`);
      }
      const r = await service.gitOk(['push', '--porcelain', '--set-upstream', remote, branch], { cwd, profile, secret, network: true, signal: exec?.signal, timeoutMs: 30 * 60_000 });
      steps.push(`Pushed ${branch} to ${remote}.`);
      return { text: `${steps.join('\n')}\nWeb: ${profile.url}/${owner}/${name}${created ? '' : ''}\n${gitOutput(r)}`.trim() };
    },
  });
  register({
    name: 'git_run',
    description: 'Run another git subcommand in a local repository, as an argument array without a shell (e.g. ["add","-A"], ["commit","-m","msg"], ["log","--oneline","-n","20"], ["switch","-c","feature"]). Network subcommands (fetch, pull, push, ls-remote, remote, submodule, clone) get the matching profile\'s credentials; commits use the profile\'s author. Refuses global config, credential helpers, and options that could reveal credentials.',
    parameters: {
      type: 'object',
      properties: {
        profile: profileParam,
        dir: dirParam,
        args: { type: 'array', items: { type: 'string' }, description: 'git arguments, starting with the subcommand.' },
        timeout_seconds: { type: 'integer', description: 'Default 300, at most 3600.' },
      },
      required: ['args'],
      additionalProperties: false,
    },
    presentCall: (a) => ({ card: 'terminal', title: `git ${Array.isArray(a && a.args) ? a.args.join(' ') : ''}`.slice(0, 200), cwd: a && a.dir ? String(a.dir) : undefined }),
    presentResult: (_a, result) => ({ card: 'terminal', output: (result.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n') }),
    timeoutMs: 61 * 60_000,
    async execute(args, exec) {
      const i = parseArgs(args);
      const { argv, network } = checkRunArgs(i.args);
      if (argv[0] === 'clone') throw new GitError('refused', 'Use git_clone to clone.');
      const cwd = dirOf(exec, i.dir);
      const { profile, secret } = await service.profileForRepo(i.profile, cwd).catch(() => ({ profile: { url: 'http://invalid.local', username: '', name: '(none)' }, secret: undefined }));
      const timeoutMs = Math.min(3600, Math.max(1, Number(i.timeout_seconds) || 300)) * 1000;
      const r = await service.git([...identityArgs(profile), ...argv], { cwd, profile, secret, network: network && !!secret, signal: exec?.signal, timeoutMs });
      const out = gitOutput(r) || '(no output)';
      if (r.code !== 0) {
        const hint = explainGitFailure(r, { server: profile.url });
        throw new GitError('git-failed', `git ${argv[0]} exited with ${r.code === null ? 'no code (stopped)' : r.code}.${hint ? ' ' + hint : ''}\n${out}`);
      }
      return { text: out };
    },
  });
}

// ------------------------------------------------------------------- routes
const isOwner = (peer) => !!(peer && peer.principal && peer.principal.kind === 'owner');

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > 200_000) {
        reject(new GitError('too-large', 'Request too large.'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

export function createRpcHandler(service) {
  const fields = (a) => ({ name: a.name, url: a.url, apiUrl: a.apiUrl, username: a.username, authorName: a.authorName, authorEmail: a.authorEmail, auth: a.auth, note: a.note, secret: a.secret, clearSecret: a.clearSecret });
  const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
  const state = async () => ({ settings: await service.profiles.settings(), profiles: await service.profiles.list() });
  const methods = {
    'state.get': () => state(),
    'settings.setDefaultUrl': async (a) => {
      await service.profiles.setDefaultServerUrl(a.url);
      return state();
    },
    'profiles.add': async (a) => {
      await service.profiles.add({ ...clean(fields(a)), isDefault: !!a.isDefault });
      return state();
    },
    'profiles.update': async (a) => {
      await service.profiles.update(a.id, clean(fields(a)));
      return state();
    },
    'profiles.remove': async (a) => {
      await service.profiles.remove(a.id);
      return state();
    },
    'profiles.setDefault': async (a) => {
      await service.profiles.setDefault(a.id);
      return state();
    },
    'profiles.test': async (a) => {
      const r = await service.testProfile(a.id);
      return { ok: r.ok, text: r.text, login: r.login };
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
    if (req.headers['x-dsh-gitea-git'] !== '1' || !String(req.headers['content-type'] || '').startsWith('application/json')) {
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
      send(200, { ok: false, error: { code: error instanceof GitError ? error.code : 'internal', message: redact(errText(error)) } });
    }
  };
}

// -------------------------------------------------------------------- plugin
export function apply(ctx) {
  const home = process.env.DSH_HOME || path.join(os.homedir(), '.dsh');
  const service = createService({ dataDir: path.join(home, 'plugins', 'gitea-git'), credentials: () => ctx.get('credentials') });
  ctx.effect(() => ctx.webServer.register({ kind: 'exact', path: RPC_ROUTE, auth: 'required', handler: createRpcHandler(service) }), 'gitea-git: rpc route');
  ctx.effect(() => {
    const handle = Object.freeze({ version: 1, authForUrl: (url) => service.authForUrl(url), defaultServer: () => service.defaultServer() });
    globalThis[BRIDGE] = handle;
    return () => {
      if (globalThis[BRIDGE] === handle) delete globalThis[BRIDGE];
    };
  }, 'gitea-git: credential bridge');
  registerTools(ctx, service);
  ctx.inject(['skills'], (skillCtx) => {
    skillCtx.effect(
      () =>
        skillCtx.skills.register({
          name: 'gitea',
          description: 'Work with repositories on the company Gitea server: connection profiles, create, clone, pull, push, and the Gitea API.',
          whenToUse: 'The user wants to create, clone, pull, push, or otherwise manage repositories on the company Git (Gitea) server, or to manage its connection profiles.',
          content: SKILL,
          source: 'runtime',
        }),
      'gitea-git: gitea skill',
    );
  });
}
