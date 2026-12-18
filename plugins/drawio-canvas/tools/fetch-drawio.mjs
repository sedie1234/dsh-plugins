#!/usr/bin/env node
/**
 * Download the official draw.io web app (Apache-2.0, https://github.com/jgraph/drawio) and keep the files the
 * embedded editor needs in ../vendor/drawio. The Diagram tab serves them from this computer, so the editor runs
 * on the DSH page's origin (selection tracking, partial edits) and works without internet.
 *
 *   node tools/fetch-drawio.mjs [version] [--war <local draw.war>]
 */
import { mkdir, readFile, rm, writeFile, rename } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateRawSync } from 'node:zlib';

export const DEFAULT_VERSION = '32.8.8';
const here = path.dirname(fileURLToPath(import.meta.url));
const target = path.resolve(here, '..', 'vendor', 'drawio');

/** Entries kept from draw.war (prefix match). Development sources, viewers and integrations are left out. */
const KEEP = [
  'js/app.min.js', 'js/bootstrap.js', 'js/main.js', 'js/PreConfig.js', 'js/PostConfig.js',
  'js/extensions.min.js', 'js/stencils.min.js', 'js/shapes-14-6-5.min.js',
  'js/deflate/', 'js/jszip/', 'js/sanitizer/', 'js/spin/', 'js/rough/', 'js/freehand/', 'js/cryptojs/',
  'styles/', 'images/', 'img/', 'mxgraph/', 'shapes/', 'stencils/', 'plugins/',
  'resources/dia.txt', 'resources/dia_ko.txt', 'resources/dia_ja.txt', 'resources/dia_zh.txt',
  'favicon.ico',
];
const keep = (name) => !name.endsWith('/') && !name.endsWith('.map') && KEEP.some((k) => (k.endsWith('/') ? name.startsWith(k) : name === k));

/** Minimal ZIP reader: central directory, stored and deflated entries. */
export function* zipEntries(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('not a zip file');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('bad central directory');
    const method = buf.readUInt16LE(p + 10);
    const size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
    p += 46 + nameLen + extraLen + commentLen;
    yield {
      name,
      read() {
        const lName = buf.readUInt16LE(local + 26);
        const lExtra = buf.readUInt16LE(local + 28);
        const start = local + 30 + lName + lExtra;
        const data = buf.subarray(start, start + size);
        if (method === 0) return data;
        if (method === 8) return inflateRawSync(data);
        throw new Error(`unsupported compression ${method} for ${name}`);
      },
    };
  }
}

async function main() {
  const args = process.argv.slice(2);
  const warAt = args.indexOf('--war');
  const local = warAt >= 0 ? args[warAt + 1] : null;
  const version = args.find((a, i) => !a.startsWith('--') && i !== warAt + 1) || DEFAULT_VERSION;
  let war;
  if (local) {
    war = await readFile(local);
  } else {
    const url = `https://github.com/jgraph/drawio/releases/download/v${version}/draw.war`;
    process.stdout.write(`Downloading ${url} …\n`);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`download failed: HTTP ${res.status}`);
    war = Buffer.from(await res.arrayBuffer());
  }
  const tmp = target + '.tmp';
  await rm(tmp, { recursive: true, force: true });
  let files = 0;
  let bytes = 0;
  for (const entry of zipEntries(war)) {
    if (!keep(entry.name)) continue;
    const out = path.join(tmp, ...entry.name.split('/'));
    if (!out.startsWith(tmp + path.sep)) continue;
    const data = entry.read();
    await mkdir(path.dirname(out), { recursive: true });
    await writeFile(out, data);
    files++;
    bytes += data.length;
  }
  if (!files) throw new Error('no editor files found in the archive');
  await writeFile(path.join(tmp, 'VERSION'), `${version}\n`);
  await rm(target, { recursive: true, force: true });
  await mkdir(path.dirname(target), { recursive: true });
  await rename(tmp, target);
  process.stdout.write(`draw.io ${version}: ${files} files, ${(bytes / 1048576).toFixed(1)} MB in ${target}\n`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    process.stderr.write(`fetch-drawio: ${error.message}\n`);
    process.exit(1);
  });
}
