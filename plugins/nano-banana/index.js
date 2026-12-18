import { statSync } from 'node:fs';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  ASPECT_RATIOS,
  DEFAULT_MODEL,
  MAX_COUNT,
  MAX_REFERENCES,
  MODELS,
  NanoBananaError,
  SIZES,
  buildRequest,
  cleanModel,
  explainNoImage,
  extOf,
  generate,
  listImageModels,
  redact,
} from './lib/gemini.js';
import { createKeyStore, createSettingsStore, readJsonField } from './lib/store.js';

export const inject = ['tools', 'webServer'];

const RPC_ROUTE = '/x/nano-banana/rpc';
const MAX_LOCAL_BYTES = 20 * 1024 * 1024;
const LOCAL_TYPES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.heic': 'image/heic', '.heif': 'image/heif' };
const INLINE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
const errText = (e) => (e && e.message ? e.message : String(e));
const parseArgs = (a) => (typeof a === 'string' ? JSON.parse(a) : a ?? {});

const GUIDANCE = [
  '# Nano Banana (Gemini image)',
  '`nano_banana_generate` makes or edits images with Google\'s Gemini image models (Nano Banana): photo-like or illustrative pictures, slide visuals, icons, product shots, images that must contain legible text (titles, labels, infographics, also in Korean), edits of an existing image, and combinations of several reference images. Load the `nano-banana` skill before using it. For structure diagrams (architecture, flows, blocks) use draw.io (`diagram` skill) instead; the ChatGPT/Grok `image_generate` tool is an alternative when the user asks for it or this key is missing.',
  'The Google API key is entered by the user in Settings → Nano Banana (Gemini) or imported from a JSON file with `nano_banana_key_import`; never ask for it in chat. Each call costs money on the user\'s Google account.',
].join('\n');

const SKILL = `# Nano Banana (Gemini image models)

Generate or edit images with \`nano_banana_generate\`. Every call is billed to the user's Google API key, so make each one count.

## When to use it
- Pictures for slides, documents or chat: photo-like scenes, illustrations, icons, backgrounds, product or concept visuals.
- Images that must contain readable text: titles, labels, posters, simple infographics, including Korean text. Nano Banana renders text far better than most image models.
- Editing an existing image (change one thing, restyle, remove or add an object), or combining up to 14 reference images (a product into a scene, a consistent character, a style).
- Not for structure diagrams: architectures, flows, block diagrams and anything with boxes and arrows go to draw.io (\`diagram\` skill), which stays editable.
- The ChatGPT/Grok \`image_generate\` tool is the alternative when the user asks for it or no Google key is set.

## How
1. Write one specific prompt: subject, composition, style, lighting, colours, aspect ratio, and the exact text to render in quotes. For slides, say "presentation slide visual", the audience, and leave space for titles when the slide will have its own text.
2. Set \`aspect_ratio\` to the destination: 16:9 for a full slide, 4:3 or 1:1 for a slide panel, 9:16 for portrait. Use \`size\` 2K for slides and 4K only for print; larger sizes cost more and take longer.
3. To edit or combine, pass the images: \`reference_images\` takes DSH image references (from an attached image, \`read_image\`, or a previous result's "Image references" line), \`image_paths\` takes local PNG/JPEG/WebP files. Say in the prompt what to keep and what to change.
4. Generate one image first (\`count\` 1). Raise \`count\` only when the user wants options.
5. Use \`save_to\` to put copies into the workspace (for example a \`figures/\` folder next to the slides) and tell the user the paths.
6. When an edit is not right, pass the previous result as the reference and describe only the change.

## Results and limits
- Results are saved as files under the DSH home (\`plugins/nano-banana/images\`) and, when the conversation model can see images, shown inline with a reference for further edits.
- Images carry Google's invisible SynthID watermark.
- Safety filters may block a prompt or result; the tool says so. Rephrase rather than retrying the same prompt.
- \`nano_banana_status\` shows whether a key is set, the default model and the models the key can use.
`;

const imageRefSchema = {
  type: 'object',
  properties: {
    attachmentId: { type: 'string' },
    mediaType: { type: 'string', enum: INLINE_TYPES },
    bytes: { type: 'integer' },
    width: { type: 'integer' },
    height: { type: 'integer' },
    name: { type: 'string' },
  },
  required: ['attachmentId', 'mediaType', 'bytes', 'width', 'height'],
  additionalProperties: true,
};

const generateOutput = {
  schema: {
    type: 'object',
    properties: {
      text: { type: 'string' },
      paths: { type: 'array', items: { type: 'string' } },
      images: { type: 'array', items: imageRefSchema },
    },
    required: ['text', 'paths'],
  },
  render: (_a, v) => [{ type: 'text', text: v.text }, ...(Array.isArray(v.images) ? v.images.map((attachment) => ({ type: 'image', attachment })) : [])],
};
const textOutput = {
  schema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] },
  render: (_a, v) => [{ type: 'text', text: v.text }],
};

function slugOf(text) {
  const s = String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return s || 'image';
}
const stamp = () => new Date().toISOString().replace(/[-:]/g, '').replace(/\..+$/, '').replace('T', '-');

// ------------------------------------------------------------------- service
export function createService({ dataDir, credentials, fetchImpl, attachments }) {
  const keys = createKeyStore({ credentials, file: path.join(dataDir, 'secrets.json') });
  const settings = createSettingsStore({ file: path.join(dataDir, 'settings.json') });
  const imagesDir = path.join(dataDir, 'images');
  const attachmentsOf = typeof attachments === 'function' ? attachments : () => attachments;

  async function state() {
    const s = await settings.get();
    const offered = [...MODELS.map((m) => m.id)];
    for (const m of s.knownModels || []) if (!offered.includes(m)) offered.push(m);
    return { hasKey: await keys.has(), backend: keys.backend(), defaultModel: s.defaultModel, defaultSize: s.defaultSize || '', models: MODELS, knownModels: s.knownModels || [], offered };
  }

  async function test() {
    const key = await keys.get();
    if (!key) return { ok: false, text: 'No API key is set.', models: [] };
    const found = await listImageModels({ key, fetchImpl });
    await settings.update({ knownModels: found });
    const s = await settings.get();
    const lines = [`The key works. Image models this key can use: ${found.length ? found.join(', ') : 'none listed'}.`];
    if (found.length && !found.includes(s.defaultModel)) lines.push(`The default model ${s.defaultModel} is not in that list; pick one of the listed models.`);
    return { ok: true, text: lines.join('\n'), models: found };
  }

  async function importKey({ file, field }) {
    const { abs, value } = await readJsonField(file, field || 'google.api_key');
    await keys.set(value);
    return { text: `Imported the Google API key from "${field || 'google.api_key'}" in ${abs} into ${keys.backend() === 'credentials' ? 'the DSH credential store' : 'a private file on this computer'} (value not shown). Run nano_banana_status or the Test button in Settings to check it.` };
  }

  /** Turn DSH image references and local paths into inline image parts. */
  async function collectImages(refs, paths, signal) {
    const out = [];
    const list = Array.isArray(refs) ? refs : [];
    const files = Array.isArray(paths) ? paths : [];
    if (list.length + files.length > MAX_REFERENCES) throw new NanoBananaError('bad-request', `At most ${MAX_REFERENCES} reference images in total.`);
    if (list.length) {
      const att = attachmentsOf();
      if (!att) throw new NanoBananaError('bad-request', 'Image references need the DSH attachment service, which is not available here. Pass image_paths instead.');
      const seen = new Set();
      for (const ref of list) {
        if (!ref || typeof ref !== 'object' || typeof ref.attachmentId !== 'string' || !/^sha256:[a-f0-9]{64}$/.test(ref.attachmentId)) throw new NanoBananaError('bad-request', 'A reference_images entry is not a complete DSH image reference. Copy it from an "Image references" line or call read_image for a local file.');
        if (seen.has(ref.attachmentId)) continue;
        seen.add(ref.attachmentId);
        const stored = await att.readImage({ attachmentId: ref.attachmentId, mediaType: ref.mediaType, bytes: ref.bytes, width: ref.width, height: ref.height, ...(ref.name ? { name: ref.name } : {}) }, signal);
        out.push({ mimeType: stored.ref.mediaType, data: Buffer.from(stored.data).toString('base64') });
      }
    }
    for (const p of files) {
      const abs = path.resolve(String(p || ''));
      const type = LOCAL_TYPES[path.extname(abs).toLowerCase()];
      if (!type) throw new NanoBananaError('bad-request', `Not a PNG, JPEG, WebP or HEIC file: ${abs}`);
      let st;
      try {
        st = statSync(abs);
      } catch {
        throw new NanoBananaError('not-found', `Image file not found: ${abs}`);
      }
      if (!st.isFile() || st.size > MAX_LOCAL_BYTES) throw new NanoBananaError('bad-request', `Image file missing or over 20 MB: ${abs}`);
      out.push({ mimeType: type, data: (await readFile(abs)).toString('base64') });
    }
    return out;
  }

  async function run(args, { signal, cwd, inline }) {
    const key = await keys.get();
    if (!key) throw new NanoBananaError('no-key', 'No Google API key is set. The user enters it in Settings → Nano Banana (Gemini), or import it from a JSON file with nano_banana_key_import.');
    const s = await settings.get();
    const model = cleanModel(args.model, s.defaultModel || DEFAULT_MODEL);
    const count = Math.max(1, Math.min(MAX_COUNT, Number.isInteger(args.count) ? args.count : 1));
    const images = await collectImages(args.reference_images, args.image_paths, signal);
    const body = buildRequest({ prompt: args.prompt, images, aspectRatio: args.aspect_ratio, size: args.size || s.defaultSize || undefined });
    const timeoutMs = args.size === '4K' || args.size === '8K' ? 600_000 : 300_000;
    const results = await Promise.allSettled(Array.from({ length: count }, () => generate({ key, model, body, fetchImpl, signal, timeoutMs })));
    const got = [];
    const notes = [];
    for (const r of results) {
      if (r.status === 'rejected') {
        notes.push(redact(errText(r.reason), [key]));
        continue;
      }
      if (r.value.images.length === 0) notes.push(explainNoImage(r.value));
      for (const img of r.value.images) got.push(img);
      if (r.value.text) notes.push(`Model note: ${r.value.text.slice(0, 600)}`);
    }
    if (got.length === 0) {
      const first = results.find((r) => r.status === 'rejected');
      if (first && first.reason instanceof NanoBananaError) throw new NanoBananaError(first.reason.code, redact(first.reason.message, [key]));
      throw new NanoBananaError('no-image', notes[0] || 'No image was returned.');
    }
    await mkdir(imagesDir, { recursive: true });
    const base = `${stamp()}-${slugOf(args.prompt)}`;
    const paths = [];
    const buffers = [];
    for (const [i, img] of got.entries()) {
      const file = path.join(imagesDir, `${base}${got.length > 1 ? `-${i + 1}` : ''}.${extOf(img.mimeType)}`);
      const data = Buffer.from(img.data, 'base64');
      await writeFile(file, data);
      paths.push(file);
      buffers.push({ data, mimeType: img.mimeType, file });
    }
    const copies = [];
    if (args.save_to) {
      const dir = path.resolve(cwd || os.homedir(), String(args.save_to));
      await mkdir(dir, { recursive: true });
      for (const f of paths) {
        const target = path.join(dir, path.basename(f));
        await copyFile(f, target);
        copies.push(target);
      }
    }
    const refs = [];
    const att = attachmentsOf();
    if (inline && att) {
      for (const b of buffers) {
        if (!INLINE_TYPES.includes(b.mimeType)) continue;
        if (att.imageLimits && b.data.byteLength > att.imageLimits.maxImageBytes) continue;
        try {
          const ref = await att.saveImage({ data: new Uint8Array(b.data), mediaType: b.mimeType, name: path.basename(b.file) });
          refs.push({ attachmentId: String(ref.attachmentId), mediaType: ref.mediaType, bytes: ref.bytes, width: ref.width, height: ref.height, ...(ref.name ? { name: ref.name } : {}) });
        } catch {
          /* the file is saved; it just is not shown inline */
        }
      }
    }
    const lines = [`Generated ${paths.length} image(s) with ${model}${args.aspect_ratio ? `, ${args.aspect_ratio}` : ''}${args.size || s.defaultSize ? `, ${args.size || s.defaultSize}` : ''}${images.length ? `, from ${images.length} reference image(s)` : ''}.`, 'Saved:', ...paths.map((p) => `- ${p}`)];
    if (copies.length) lines.push('Copied to:', ...copies.map((p) => `- ${p}`));
    if (refs.length) lines.push('', `Image references (for nano_banana_generate.reference_images and image_generate.referenceImages): ${JSON.stringify(refs)}`);
    else if (inline === false) lines.push('', 'The current model cannot see images, so they are not attached; open the saved files.');
    if (notes.length) lines.push('', ...notes);
    lines.push('', 'Images carry Google\'s SynthID watermark.');
    return { text: lines.join('\n'), paths: copies.length ? [...paths, ...copies] : paths, ...(refs.length ? { images: refs } : {}) };
  }

  return { keys, settings, state, test, importKey, run, collectImages };
}

// --------------------------------------------------------------------- tools
async function routeDeclaresImageInput(ctx, exec) {
  const llm = ctx.get('llm');
  try {
    const routed = exec?.agent?.session?.requestHeader?.()?.config;
    const provider = routed?.provider ?? exec?.agent?.options?.provider;
    const model = routed?.model ?? exec?.agent?.options?.model;
    if (!llm || provider === undefined || model === undefined) return false;
    return (await llm.resolveModelInfo(provider, model, exec.signal)).inputModalities?.includes('image') === true;
  } catch {
    return false;
  }
}

function cwdOf(ctx, exec) {
  const agent = exec && exec.agent;
  const wd = ctx.get('workingDirectory');
  try {
    const session = agent ? agent.session : undefined;
    const dir = session && wd ? wd.get(session) : undefined;
    if (dir) return dir;
  } catch {
    /* fall through */
  }
  return agent?.session?.header?.cwd || wd?.defaultDirectory || os.homedir();
}

function registerTools(ctx, service) {
  const register = (def) => ctx.effect(() => ctx.tools.register({ output: textOutput, ...def }), `nano-banana: ${def.name}`);
  register({
    name: 'nano_banana_generate',
    description:
      "Generate or edit images with Google's Gemini image models (Nano Banana) and save them as image files. Good for photo-like or illustrative pictures, slide visuals and images with legible text (also Korean); pass reference images to edit one or combine several (up to 14). Not for structure diagrams (use draw.io). Each call is billed to the user's Google API key. Returns saved file paths and, when the conversation model can see images, the images inline with references for further edits.",
    parameters: {
      type: 'object',
      properties: {
        prompt: { type: 'string', description: 'What to create or how to change the reference images: subject, composition, style, colours; put exact text to render in quotes.' },
        reference_images: { type: 'array', maxItems: MAX_REFERENCES, items: imageRefSchema, description: 'Optional DSH image references (from an attached image, read_image, or a previous result) to edit or combine, in prompt order.' },
        image_paths: { type: 'array', maxItems: MAX_REFERENCES, items: { type: 'string' }, description: 'Optional local PNG/JPEG/WebP files to edit or combine (absolute paths).' },
        aspect_ratio: { type: 'string', enum: ASPECT_RATIOS, description: 'Output shape, e.g. 16:9 for a slide. Omit to let the model decide (edits keep the input shape).' },
        size: { type: 'string', enum: SIZES, description: '1K (default), 2K for slides, 4K for print; 8K only on Nano Banana 3. Larger costs more.' },
        count: { type: 'integer', minimum: 1, maximum: MAX_COUNT, description: 'Number of images (separate calls, each billed). Default 1.' },
        model: { type: 'string', description: `Gemini image model id; default from Settings (${DEFAULT_MODEL} unless changed). Known: ${MODELS.map((m) => m.id).join(', ')}.` },
        save_to: { type: 'string', description: 'Optional folder (absolute, or relative to the session working directory) to copy the results into, e.g. figures.' },
      },
      required: ['prompt'],
      additionalProperties: false,
    },
    output: generateOutput,
    guidance: { section: 'nano-banana', order: 'TOOLS_SDK', text: GUIDANCE },
    presentCall: (a) => ({ card: 'generic', title: `Nano Banana${Array.isArray(a?.reference_images) || Array.isArray(a?.image_paths) ? ' (edit)' : ''}: ${String(a?.prompt || '').slice(0, 80)}`, kind: 'edit' }),
    async execute(args, exec) {
      const input = parseArgs(args);
      const inline = await routeDeclaresImageInput(ctx, exec);
      try {
        return await service.run(input, { signal: exec?.signal, cwd: cwdOf(ctx, exec), inline });
      } catch (error) {
        throw new Error(redact(errText(error)));
      }
    },
  });
  register({
    name: 'nano_banana_status',
    description: 'Show whether a Google API key is set for Nano Banana, the default model and size, and (with check: true) the image models the key can use. Never shows the key.',
    parameters: { type: 'object', properties: { check: { type: 'boolean', description: 'Also call Google to verify the key and list its image models.' } }, additionalProperties: false },
    isConcurrencySafe: () => true,
    presentCall: () => ({ card: 'generic', title: 'Nano Banana status', kind: 'read' }),
    async execute(args) {
      const a = parseArgs(args);
      const st = await service.state();
      const lines = [
        `API key: ${st.hasKey ? `set (in ${st.backend === 'credentials' ? 'the DSH credential store' : 'a private file'})` : 'NOT SET — the user enters it in Settings → Nano Banana (Gemini), or import it with nano_banana_key_import'}.`,
        `Default model: ${st.defaultModel}; default size: ${st.defaultSize || 'model default (1K)'}.`,
        `Known models: ${st.offered.join(', ')}.`,
      ];
      if (a.check && st.hasKey) {
        try {
          lines.push((await service.test()).text);
        } catch (error) {
          lines.push(`Key check failed: ${redact(errText(error))}`);
        }
      }
      return { text: lines.join('\n') };
    },
  });
  register({
    name: 'nano_banana_key_import',
    description: 'Import the Google API key for Nano Banana from a JSON file on this computer. Reads only the named field on the Host and stores it in the credential store; the value never reaches the model or the chat.',
    parameters: {
      type: 'object',
      properties: {
        file: { type: 'string', description: 'Absolute path of the JSON file (UNC paths such as \\\\wsl.localhost\\... work).' },
        field: { type: 'string', description: 'Dotted path (google.api_key) or JSON pointer (/google/api_key) of the key. Default google.api_key.' },
      },
      required: ['file'],
      additionalProperties: false,
    },
    presentCall: () => ({ card: 'generic', title: 'Import Google API key', kind: 'edit' }),
    async execute(args) {
      try {
        return await service.importKey(parseArgs(args));
      } catch (error) {
        throw new Error(redact(errText(error)));
      }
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
      if (size > 50_000) {
        reject(new NanoBananaError('too-large', 'Request too large.'));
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
  const methods = {
    'state.get': () => service.state(),
    'key.set': async (a) => {
      await service.keys.set(a.key);
      return service.state();
    },
    'key.remove': async () => {
      await service.keys.remove();
      return service.state();
    },
    'key.test': async () => {
      const r = await service.test();
      return { ok: r.ok, text: r.text, models: r.models, state: await service.state() };
    },
    'settings.update': async (a) => {
      await service.settings.update({ defaultModel: a.defaultModel, defaultSize: a.defaultSize });
      return service.state();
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
    if (req.headers['x-dsh-nano-banana'] !== '1' || !String(req.headers['content-type'] || '').startsWith('application/json')) {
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
    const secret = payload.method === 'key.set' && payload.args ? [String(payload.args.key || '')] : [];
    try {
      send(200, { ok: true, value: await fn(payload.args || {}) });
    } catch (error) {
      send(200, { ok: false, error: { code: error instanceof NanoBananaError ? error.code : 'internal', message: redact(errText(error), secret) } });
    }
  };
}

// -------------------------------------------------------------------- plugin
export function apply(ctx) {
  const home = process.env.DSH_HOME || path.join(os.homedir(), '.dsh');
  const service = createService({ dataDir: path.join(home, 'plugins', 'nano-banana'), credentials: () => ctx.get('credentials'), attachments: () => ctx.get('attachments') });
  ctx.effect(() => ctx.webServer.register({ kind: 'exact', path: RPC_ROUTE, auth: 'required', handler: createRpcHandler(service) }), 'nano-banana: rpc route');
  registerTools(ctx, service);
  if (typeof ctx.inject === 'function') {
    ctx.inject(['skills'], (skillCtx) => {
      skillCtx.effect(
        () =>
          skillCtx.skills.register({
            name: 'nano-banana',
            description: "Generate or edit images with Google's Gemini image models (Nano Banana): slide visuals, illustrations, photos, images with legible text, edits and multi-image compositions.",
            whenToUse: 'The user wants a picture, illustration, slide visual, poster, icon or image with text, or wants to edit or combine existing images. Not for structure diagrams, which go to draw.io.',
            content: SKILL,
            source: 'runtime',
          }),
        'nano-banana: skill',
      );
    });
  }
}
