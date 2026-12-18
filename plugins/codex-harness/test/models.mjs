/** Print the Codex CLI version and the model catalog the signed-in account gets. Run: node test/models.mjs [--hidden] */
import { AppServer } from '../index.js';

const server = new AppServer();
try {
  const info = await server.ensure();
  console.log('client', info.userAgent);
  const r = await server.request('model/list', { limit: 100, includeHidden: process.argv.includes('--hidden') }, 30_000);
  for (const m of r.data) {
    console.log([
      `${m.model}${m.isDefault ? ' *default' : ''}${m.hidden ? ' (hidden)' : ''}`,
      `name=${m.displayName}`,
      `efforts=${m.supportedReasoningEfforts.map((e) => e.reasoningEffort).join('/')}`,
      `defaultEffort=${m.defaultReasoningEffort}`,
      `in=${m.inputModalities.join('+')}`,
      `tiers=${(m.serviceTiers || []).map((t) => t.id ?? t.name ?? JSON.stringify(t)).join('/') || '-'}`,
      `speed=${(m.additionalSpeedTiers || []).join('/') || '-'}`,
      m.id !== m.model ? `id=${m.id}` : '',
    ].filter(Boolean).join('  '));
  }
  console.log('nextCursor', r.nextCursor);
  console.log('serviceTiers of the first model', JSON.stringify(r.data[0] && r.data[0].serviceTiers));
} catch (e) {
  console.log('failed', e.message);
} finally {
  server.dispose();
  setTimeout(() => process.exit(0), 2000);
}
