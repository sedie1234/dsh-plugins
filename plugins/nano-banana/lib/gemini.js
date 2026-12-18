/**
 * Gemini API image generation ("Nano Banana") over REST `models/{model}:generateContent`.
 * The API key travels only in the `x-goog-api-key` header, never in a URL, and every text that
 * leaves this module passes through `redact`.
 */

export const API_BASE = 'https://generativelanguage.googleapis.com/v1beta';

/** Image models offered by name. Models the key can see that look like image models are added at runtime. */
export const MODELS = [
  { id: 'gemini-nano-banana-2.1', label: 'Nano Banana 2.1', note: 'High-efficiency, 1K–4K, up to 14 reference images' },
  { id: 'gemini-nano-banana-3', label: 'Nano Banana 3', note: 'Flagship, up to 8K; needs a paid-tier key' },
  { id: 'gemini-3.1-flash-lite-image', label: 'Nano Banana 2 Lite', note: 'Fastest and cheapest, 1K' },
  { id: 'gemini-3.1-flash-image', label: 'Gemini 3.1 Flash Image', note: '' },
  { id: 'gemini-2.5-flash-image', label: 'Nano Banana (Gemini 2.5 Flash Image)', note: 'First generation' },
];
export const DEFAULT_MODEL = 'gemini-nano-banana-2.1';
export const ASPECT_RATIOS = ['1:1', '1:4', '1:8', '2:3', '3:2', '3:4', '4:1', '4:3', '4:5', '5:4', '8:1', '9:16', '16:9', '21:9'];
export const SIZES = ['1K', '2K', '4K', '8K'];
export const MAX_REFERENCES = 14;
export const MAX_COUNT = 4;
const MODEL_RE = /^(?:models\/)?(gemini-[a-z0-9][a-z0-9.\-]{1,80})$/;
const INPUT_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/heic', 'image/heif'];

export class NanoBananaError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

const asText = (v) => (typeof v === 'string' ? v.trim() : '');

/** Replace the key, and anything shaped like a Google API key, in text that may be shown or logged. */
export function redact(text, secrets = []) {
  let out = String(text ?? '');
  for (const s of secrets) {
    if (typeof s === 'string' && s.length >= 6) out = out.split(s).join('[redacted]');
  }
  return out.replace(/AIza[0-9A-Za-z_\-]{20,}/g, '[redacted]').replace(/([?&]key=)[^&\s"']+/gi, '$1[redacted]');
}

/** Normalise a model name; accepts `models/x` and refuses anything that is not a gemini model id. */
export function cleanModel(input, fallback = DEFAULT_MODEL) {
  const text = asText(input) || fallback;
  const m = MODEL_RE.exec(text);
  if (!m) throw new NanoBananaError('bad-request', `model must be a Gemini model id such as ${DEFAULT_MODEL}; got "${text}".`);
  return m[1];
}

/**
 * The request body for one generation.
 * @param {{ prompt: string, images?: { mimeType: string, data: string }[], aspectRatio?: string, size?: string, textToo?: boolean }} input
 */
export function buildRequest(input) {
  const prompt = asText(input.prompt);
  if (!prompt) throw new NanoBananaError('bad-request', 'prompt must not be empty.');
  const images = Array.isArray(input.images) ? input.images : [];
  if (images.length > MAX_REFERENCES) throw new NanoBananaError('bad-request', `At most ${MAX_REFERENCES} reference images are allowed.`);
  const parts = [{ text: prompt }];
  for (const img of images) {
    if (!img || !INPUT_TYPES.includes(img.mimeType) || typeof img.data !== 'string' || !img.data) throw new NanoBananaError('bad-request', 'A reference image is not a PNG, JPEG, WebP or HEIC image.');
    parts.push({ inlineData: { mimeType: img.mimeType, data: img.data } });
  }
  const imageConfig = {};
  if (input.aspectRatio !== undefined && input.aspectRatio !== '') {
    if (!ASPECT_RATIOS.includes(input.aspectRatio)) throw new NanoBananaError('bad-request', `aspect_ratio must be one of ${ASPECT_RATIOS.join(', ')}.`);
    imageConfig.aspectRatio = input.aspectRatio;
  }
  if (input.size !== undefined && input.size !== '') {
    if (!SIZES.includes(input.size)) throw new NanoBananaError('bad-request', `size must be one of ${SIZES.join(', ')} (uppercase K).`);
    imageConfig.imageSize = input.size;
  }
  const generationConfig = { responseModalities: input.textToo === false ? ['IMAGE'] : ['TEXT', 'IMAGE'] };
  if (Object.keys(imageConfig).length) generationConfig.imageConfig = imageConfig;
  return { contents: [{ role: 'user', parts }], generationConfig };
}

const BLOCK_HINT = {
  SAFETY: 'The request or result was blocked by Google safety filters. Rephrase the prompt or use other reference images.',
  IMAGE_SAFETY: 'The generated image was blocked by Google safety filters. Rephrase the prompt.',
  PROHIBITED_CONTENT: 'Google refused this content. Rephrase the prompt.',
  BLOCKLIST: 'The prompt contains blocked terms. Rephrase it.',
  SPII: 'The prompt or images contain sensitive personal information that Google refuses to process.',
  RECITATION: 'Google stopped because the result resembled existing material. Rephrase the prompt.',
  IMAGE_RECITATION: 'Google stopped because the image resembled existing material. Rephrase the prompt.',
  IMAGE_PROHIBITED_CONTENT: 'Google refused to generate this image. Rephrase the prompt.',
  NO_IMAGE: 'The model answered without an image. Ask explicitly for an image, or try another model.',
};

/**
 * Read a generateContent response: images (base64 + mime type), any text, and the reason when no image came back.
 * @returns {{ images: { mimeType: string, data: string }[], text: string, finishReason: string, blocked: string }}
 */
export function parseResponse(json) {
  const out = { images: [], text: '', finishReason: '', blocked: '' };
  if (!json || typeof json !== 'object') return out;
  const fb = json.promptFeedback;
  if (fb && fb.blockReason) out.blocked = String(fb.blockReason);
  const texts = [];
  for (const cand of Array.isArray(json.candidates) ? json.candidates : []) {
    if (cand && cand.finishReason && !out.finishReason) out.finishReason = String(cand.finishReason);
    const parts = cand && cand.content && Array.isArray(cand.content.parts) ? cand.content.parts : [];
    for (const part of parts) {
      if (!part || part.thought) continue;
      const inline = part.inlineData || part.inline_data;
      if (inline && typeof inline.data === 'string' && inline.data) {
        out.images.push({ mimeType: String(inline.mimeType || inline.mime_type || 'image/png'), data: inline.data });
      } else if (typeof part.text === 'string' && part.text.trim()) texts.push(part.text.trim());
    }
  }
  out.text = texts.join('\n\n');
  return out;
}

/** Explain a response that carried no image. */
export function explainNoImage(parsed) {
  const reason = parsed.blocked || parsed.finishReason;
  const hint = BLOCK_HINT[reason] || (reason && reason !== 'STOP' ? `The model stopped with ${reason} and returned no image.` : 'The model returned no image.');
  return parsed.text ? `${hint}\nModel said: ${parsed.text.slice(0, 600)}` : hint;
}

/** Map an HTTP error from the Gemini API to a clear message (key redacted). */
export function explainHttpError(status, body, secrets = []) {
  let detail = '';
  let reason = '';
  let apiStatus = '';
  try {
    const json = typeof body === 'string' ? JSON.parse(body) : body;
    const e = json && json.error;
    if (e) {
      detail = String(e.message || '');
      apiStatus = String(e.status || '');
      const info = Array.isArray(e.details) ? e.details.find((d) => d && d.reason) : null;
      reason = info ? String(info.reason) : '';
    }
  } catch {
    detail = String(body || '').slice(0, 300);
  }
  detail = redact(detail, secrets).slice(0, 500);
  if (reason === 'API_KEY_INVALID' || /api key not valid/i.test(detail)) return new NanoBananaError('bad-key', 'The Google API key is not valid. Enter a new one in Settings → Nano Banana (Gemini).');
  if (status === 401 || status === 403) return new NanoBananaError('forbidden', `Google refused the key for this request (${status}${apiStatus ? ' ' + apiStatus : ''}). The model may need a paid-tier key or the Generative Language API may be off for this key's project.${detail ? '\n' + detail : ''}`);
  if (status === 429) return new NanoBananaError('quota', `Google quota or rate limit reached (429). Wait and retry, use a cheaper model, or check the key's plan and billing.${detail ? '\n' + detail : ''}`);
  if (status === 404) return new NanoBananaError('no-model', `The model was not found for this key (404). Pick another model; Settings → Nano Banana (Gemini) → Test lists the image models the key can use.${detail ? '\n' + detail : ''}`);
  if (status === 400) return new NanoBananaError('bad-request', `Google rejected the request (400${apiStatus ? ' ' + apiStatus : ''}). ${detail || 'Check the aspect ratio, size and reference images for this model.'}`);
  if (status >= 500) return new NanoBananaError('server', `Google's API failed (${status}). Retry in a moment.${detail ? '\n' + detail : ''}`);
  return new NanoBananaError('http', `Gemini API error ${status}.${detail ? ' ' + detail : ''}`);
}

async function request(url, { key, method = 'GET', body, fetchImpl = fetch, signal, timeoutMs = 300_000 }) {
  if (!key) throw new NanoBananaError('no-key', 'No Google API key is set. Enter it in Settings → Nano Banana (Gemini), or import it from a JSON file with nano_banana_key_import.');
  const timer = AbortSignal.timeout(timeoutMs);
  const combined = signal ? AbortSignal.any([signal, timer]) : timer;
  let res;
  try {
    res = await fetchImpl(url, {
      method,
      headers: { 'x-goog-api-key': key, ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: combined,
    });
  } catch (error) {
    if (signal && signal.aborted) throw new NanoBananaError('aborted', 'Stopped.');
    if (timer.aborted) throw new NanoBananaError('timeout', `Google did not answer within ${Math.round(timeoutMs / 1000)} s. Large sizes (4K/8K) take longer; retry or choose a smaller size.`);
    throw new NanoBananaError('network', `Cannot reach the Gemini API (${redact(error && error.message ? error.message : String(error), [key])}). Check the internet connection or proxy.`);
  }
  const text = await res.text();
  if (!res.ok) throw explainHttpError(res.status, text, [key]);
  try {
    return JSON.parse(text);
  } catch {
    throw new NanoBananaError('http', 'The Gemini API answered with something that is not JSON.');
  }
}

/** One generation call. */
export async function generate({ key, model, body, fetchImpl, signal, timeoutMs }) {
  const url = `${API_BASE}/models/${encodeURIComponent(cleanModel(model))}:generateContent`;
  return parseResponse(await request(url, { key, method: 'POST', body, fetchImpl, signal, timeoutMs }));
}

/** Image-capable models this key can use (names only), for the key test and the model picker. */
export async function listImageModels({ key, fetchImpl, signal }) {
  const names = [];
  let pageToken = '';
  for (let page = 0; page < 10; page += 1) {
    const url = `${API_BASE}/models?pageSize=200${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`;
    const json = await request(url, { key, fetchImpl, signal, timeoutMs: 30_000 });
    for (const m of Array.isArray(json.models) ? json.models : []) {
      const name = String(m.name || '').replace(/^models\//, '');
      const methods = Array.isArray(m.supportedGenerationMethods) ? m.supportedGenerationMethods : [];
      if (/image|nano-banana/i.test(name) && !/imagen|embedding/i.test(name) && (methods.length === 0 || methods.includes('generateContent')) && MODEL_RE.test(name)) names.push(name);
    }
    pageToken = json.nextPageToken || '';
    if (!pageToken) break;
  }
  return [...new Set(names)].sort();
}

/** File extension for a returned image type. */
export const extOf = (mimeType) => (mimeType === 'image/jpeg' ? 'jpg' : mimeType === 'image/webp' ? 'webp' : 'png');
