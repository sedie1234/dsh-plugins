import { readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

/**
 * The `ds-list` skill. Its body is built each time it is loaded: the bundles the user added to this
 * profile (everything in the profile manifest beyond the shipped `@deepseek-ai/*` layers) with their
 * display title and description, and the skills in the catalog that are not shipped with DSH.
 */

const NAME = 'ds-list';
const DESCRIPTION = 'List the plugins and skills added to this DeepSeek Harness, each with a short description.';
const WHEN = 'The user asks which plugins or skills were made or added for DeepSeek Harness, or types /ds-list.';
const SHIPPED_SKILL_SOURCES = new Set(['bundled']);

function profileDir() {
  if (process.env.DSH_PROFILE_DIR) return process.env.DSH_PROFILE_DIR;
  const home = process.env.DSH_HOME || path.join(os.homedir(), '.dsh');
  return path.join(home, 'profiles', process.env.DSH_PROFILE || 'desktop');
}

async function readJson(file) {
  try {
    return JSON.parse((await readFile(file, 'utf8')).replace(/^\uFEFF/, ''));
  } catch {
    return undefined;
  }
}

/** Where a dependency lives: a `link:` path, otherwise the profile's node_modules. */
function packageDir(profile, name, spec) {
  if (typeof spec === 'string' && spec.startsWith('link:')) return path.resolve(profile, spec.slice(5));
  if (typeof spec === 'string' && spec.startsWith('file:') && !/\.(tgz|tar\.gz)$/i.test(spec)) return path.resolve(profile, spec.slice(5));
  return path.join(profile, 'node_modules', ...name.split('/'));
}

const oneLine = (text, max = 400) => {
  const s = String(text ?? '').replace(/\s+/g, ' ').trim();
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
};

export async function listPlugins(profile = profileDir()) {
  const manifest = await readJson(path.join(profile, 'package.json'));
  if (!manifest) return { profile, plugins: [], error: `Could not read ${path.join(profile, 'package.json')}.` };
  const deps = manifest.dependencies ?? {};
  const bundles = manifest.dsh?.profile?.bundles ?? Object.keys(deps);
  const plugins = [];
  for (const name of bundles) {
    if (name.startsWith('@deepseek-ai/')) continue;
    const spec = deps[name] ?? '';
    const dir = packageDir(profile, name, spec);
    const pkg = (await readJson(path.join(dir, 'package.json'))) ?? {};
    const en = (await readJson(path.join(dir, 'locale', 'en.json')))?.meta ?? {};
    const ko = (await readJson(path.join(dir, 'locale', 'ko.json')))?.meta ?? {};
    plugins.push({
      name,
      version: pkg.version ?? '',
      title: en.title || pkg.name || name,
      titleKo: ko.title || '',
      description: oneLine(en.description || pkg.description || ''),
      descriptionKo: oneLine(ko.description || ''),
      origin: spec.startsWith('link:') ? `local folder ${dir}` : spec ? `npm ${spec}` : 'profile',
      missing: !pkg.name,
    });
  }
  return { profile, plugins };
}

export function render({ profile, plugins, error }, skills) {
  const lines = [
    '# ds-list',
    '',
    'Give the user a list of the plugins and skills added to this DeepSeek Harness, read just now from the installed packages and the skill catalog below.',
    "Answer in the user's language: one line per item with its name and a short description (rewrite the description in a sentence or two; prefer the Korean text when the user writes Korean). Group plugins first, then skills. Mention which plugin provides a skill when that is clear from the descriptions. Do not list DSH's built-in parts, and do not call other tools unless the user asks for more detail about one item.",
    '',
    `## Plugins added to the profile (${plugins.length})`,
    `Profile: ${profile}`,
  ];
  if (error) lines.push(`Note: ${error}`);
  if (plugins.length === 0) lines.push('- (none)');
  for (const p of plugins) {
    const ko = p.titleKo && p.titleKo !== p.title ? ` / ${p.titleKo}` : '';
    lines.push(`- ${p.title}${ko} — package \`${p.name}\`${p.version ? ` ${p.version}` : ''}, ${p.origin}${p.missing ? ' (package files not found)' : ''}`);
    if (p.description) lines.push(`  - en: ${p.description}`);
    if (p.descriptionKo) lines.push(`  - ko: ${p.descriptionKo}`);
  }
  lines.push('', `## Skills (${skills.length})`);
  if (skills.length === 0) lines.push('- (none)');
  for (const s of skills) {
    const when = s.whenToUse ? ` When: ${oneLine(s.whenToUse, 200)}` : '';
    lines.push(`- \`${s.name}\` (${s.source}${s.path ? `, ${s.path}` : ''}): ${oneLine(s.description, 300)}${when}`);
  }
  return lines.join('\n');
}

export const inject = ['skills'];

export function apply(ctx) {
  const summary = {
    name: NAME,
    description: DESCRIPTION,
    whenToUse: WHEN,
    invocation: { modelInvocable: true, userInvocable: true },
    source: 'runtime',
    provider: 'ds-list',
  };
  ctx.effect(
    () =>
      ctx.skills.registerProvider(() => ({
        name: 'ds-list',
        list: async () => [{ ...summary, rank: 0, locator: NAME }],
        get: async (_candidate, options) => {
          let skills = [];
          try {
            const all = await ctx.skills.list({ cwd: options?.cwd, signal: options?.signal });
            skills = all.filter((s) => !SHIPPED_SKILL_SOURCES.has(s.source));
          } catch {
            skills = [];
          }
          return { ...summary, content: render(await listPlugins(), skills) };
        },
      })),
    'ds-list: skill',
  );
}
