export const inject = ['tools', 'commands'];

const MAX_JSON = 400_000;
const MAX_SESSIONS = 50;

/** sessionId -> file -> { rev, time, notes }. A cache the tools read; the Client keeps the source of truth. */
const shared = new Map();

const GUIDANCE = [
  '# PDF notes',
  'The user can read a PDF in a side viewer and attach notes to pages or marked areas. Notes arrive in two ways: inside a user message that starts with "[PDF memos]" or "[PDF question]" (marked-area images are attached), or when the user says they shared notes: read them with `pdf_notes_get`.',
  'A `memo` note is an instruction or comment to apply to the document or its source; do the work, then call `pdf_note_resolve` with the note ids and a one-line reply. A `question` note asks about the marked area: answer in chat using the marked text and the attached image of the area, and refer to it as "page N, note #ID". Pages are 1-based. `region` is the marked area as percentages of the page from its top-left corner. The marked text can be empty or partial when the area covers a figure: rely on the image then.',
  '`pdf_open` shows a PDF from the workspace in the viewer (absolute or workspace-relative path). Open the PDF when the user wants to look at it together with you.',
].join('\n');

function textOf(value, max) {
  const s = typeof value === 'string' ? value : '';
  return s.length > max ? s.slice(0, max) + '…' : s;
}

function cleanNote(raw) {
  const rect = raw && raw.rect && typeof raw.rect === 'object' ? raw.rect : null;
  const pct = (v) => Math.round(Math.min(1, Math.max(0, Number(v) || 0)) * 100);
  return {
    id: Number(raw && raw.id) || 0,
    page: Number(raw && raw.page) || 1,
    kind: raw && raw.kind === 'question' ? 'question' : 'memo',
    status: raw && raw.status === 'sent' ? 'sent' : 'open',
    quote: textOf(raw && raw.quote, 1500),
    text: textOf(raw && raw.text, 4000),
    region: rect ? { x: pct(rect.x), y: pct(rect.y), w: pct(rect.w), h: pct(rect.h) } : null,
  };
}

function remember(sessionId, file, notes, resolved) {
  const files = shared.get(sessionId) ?? new Map();
  const prev = files.get(file);
  const keep = resolved ?? prev?.resolved ?? new Set();
  const entry = { rev: (prev?.rev ?? 0) + 1, time: Date.now(), notes, resolved: keep };
  files.set(file, entry);
  shared.delete(sessionId);
  shared.set(sessionId, files);
  while (shared.size > MAX_SESSIONS) shared.delete(shared.keys().next().value);
  return entry;
}

function describe(file, entry) {
  const lines = [`PDF notes for ${file} (rev ${entry.rev}, ${entry.notes.length} notes):`];
  for (const n of entry.notes) {
    const done = entry.resolved.has(n.id) ? 'resolved' : n.status;
    const where = n.region ? `, region x${n.region.x}% y${n.region.y}% w${n.region.w}% h${n.region.h}%` : '';
    lines.push(`#${n.id} [${n.kind}, page ${n.page}${where}, ${done}]`);
    if (n.quote) lines.push(`  marked text: "${textOf(n.quote, 400).replace(/\s+/g, ' ')}"`);
    lines.push(`  ${n.kind === 'question' ? 'question' : 'memo'}: ${n.text || '(no text)'}`);
  }
  return lines.join('\n');
}

function parseArgs(args) {
  return typeof args === 'string' ? JSON.parse(args) : (args ?? {});
}

/** Host half: tools for the agent and the share command for the viewer. The Client half renders the viewer. */
export function apply(ctx) {
  ctx.effect(
    () =>
      ctx.tools.register({
        name: 'pdf_open',
        description:
          'Show a PDF from the workspace in the user\'s PDF viewer (right sidebar), where the user can mark areas and leave notes.',
        parameters: {
          type: 'object',
          properties: { path: { type: 'string', description: 'Absolute path or path relative to the workspace root; must end in .pdf.' } },
          required: ['path'],
          additionalProperties: false,
        },
        output: {
          schema: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] },
          render: (_args, value) => [{ type: 'text', text: `Opened ${value.path} in the PDF viewer.` }],
        },
        presentCall: (args) => ({ card: 'generic', title: `Open PDF ${args && typeof args === 'object' && args.path ? String(args.path) : ''}`.trim(), kind: 'other' }),
        async execute(args) {
          const path = String(parseArgs(args).path ?? '').trim();
          if (!/\.pdf$/i.test(path)) throw new Error('path must end in .pdf');
          return { path };
        },
      }),
    'pdf-notes: pdf_open',
  );

  ctx.effect(
    () =>
      ctx.tools.register({
        name: 'pdf_notes_get',
        description:
          'Read the notes the user shared from the PDF viewer: page, marked text, region, and the memo or question text. Omit file to list every PDF with shared notes.',
        parameters: {
          type: 'object',
          properties: { file: { type: 'string', description: 'The PDF path as shown in the notes; omit to read all.' } },
          additionalProperties: false,
        },
        output: {
          schema: { type: 'object', properties: { text: { type: 'string' }, files: { type: 'integer' } }, required: ['text', 'files'] },
          render: (_args, value) => [{ type: 'text', text: value.text }],
        },
        guidance: { section: 'pdf-notes', order: 'TOOLS_SDK', text: GUIDANCE },
        isConcurrencySafe: () => true,
        presentCall: () => ({ card: 'generic', title: 'Read PDF notes', kind: 'other' }),
        async execute(args, exec) {
          const input = parseArgs(args);
          const files = shared.get(String(exec?.agent?.id ?? ''));
          if (!files || files.size === 0) throw new Error('No shared PDF notes. Ask the user to press Share notes or Send memos in the PDF viewer.');
          const wanted = typeof input.file === 'string' && input.file.trim() ? input.file.trim() : null;
          const picked = [...files].filter(([file]) => !wanted || file === wanted || file.endsWith(wanted) || wanted.endsWith(file));
          if (picked.length === 0) throw new Error(`No shared notes for "${wanted}". Shared files: ${[...files.keys()].join(', ')}`);
          return { files: picked.length, text: picked.map(([file, entry]) => describe(file, entry)).join('\n\n') };
        },
      }),
    'pdf-notes: pdf_notes_get',
  );

  ctx.effect(
    () =>
      ctx.tools.register({
        name: 'pdf_note_resolve',
        description:
          'Mark PDF notes as handled and show a short reply under them in the viewer. Use after applying memos or answering questions.',
        parameters: {
          type: 'object',
          properties: {
            file: { type: 'string', description: 'The PDF path as shown in the notes.' },
            ids: { type: 'array', items: { type: 'integer' }, description: 'Note ids (the numbers after #).' },
            reply: { type: 'string', description: 'One-line result, for example what was changed.' },
          },
          required: ['file', 'ids'],
          additionalProperties: false,
        },
        output: {
          schema: { type: 'object', properties: { resolved: { type: 'integer' } }, required: ['resolved'] },
          render: (_args, value) => [{ type: 'text', text: `Marked ${value.resolved} note(s) as resolved.` }],
        },
        presentCall: () => ({ card: 'generic', title: 'Resolve PDF notes', kind: 'other' }),
        async execute(args, exec) {
          const input = parseArgs(args);
          const ids = Array.isArray(input.ids) ? input.ids.map(Number).filter(Number.isFinite) : [];
          if (typeof input.file !== 'string' || ids.length === 0) throw new Error('file and a non-empty ids list are required');
          const entry = shared.get(String(exec?.agent?.id ?? ''))?.get(input.file);
          if (entry) for (const id of ids) entry.resolved.add(id);
          return { resolved: ids.length };
        },
      }),
    'pdf-notes: pdf_note_resolve',
  );

  ctx.effect(
    () =>
      ctx.commands.register({
        name: 'pdf-sync',
        description: 'Share the notes of the open PDF with the agent (sent by the PDF viewer button)',
        input: { hint: '<url-encoded json>' },
        recordInput: false,
        handler({ rawInput, agent }) {
          const arg = String(rawInput ?? '').replace(/^\s*\/?pdf-sync\b/i, '').trim();
          let data;
          try {
            if (arg.length > MAX_JSON) return { kind: 'error', text: 'The notes are too large to share.' };
            data = JSON.parse(decodeURIComponent(arg));
          } catch {
            return { kind: 'error', text: 'The notes could not be decoded.' };
          }
          const file = typeof data?.file === 'string' ? data.file.trim() : '';
          if (!file || !Array.isArray(data.notes)) return { kind: 'error', text: 'Expected { file, notes }.' };
          const notes = data.notes.slice(0, 300).map(cleanNote).filter((n) => n.id > 0);
          const entry = remember(String(agent.id), file, notes);
          return { kind: 'success', text: `PDF notes shared (${notes.length} notes for ${file}, rev ${entry.rev}).` };
        },
      }),
    'pdf-notes: /pdf-sync',
  );
}
