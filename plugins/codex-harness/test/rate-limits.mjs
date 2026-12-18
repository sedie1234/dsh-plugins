/** Print the Codex account and its current rate-limit windows. Run: node test/rate-limits.mjs */
import { AppServer } from '../index.js';

const server = new AppServer();
try {
  await server.ensure();
  const account = await server.request('account/read', { refreshToken: false });
  console.log('account', JSON.stringify(account.account));
  const limits = await server.request('account/rateLimits/read', undefined, 30_000);
  console.log(JSON.stringify(limits, null, 1).slice(0, 2500));
} catch (e) {
  console.log('failed', e.message);
} finally {
  server.dispose();
  setTimeout(() => process.exit(0), 2000);
}
