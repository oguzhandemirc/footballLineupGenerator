import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { createPool, migrate } from './db.js';
import { runNotifications } from './notify.js';
import { createPush } from './push.js';
import { ensureScheduled } from './schedules.js';

const port = Number(process.env.PORT ?? 8787);
const distDir = fileURLToPath(new URL('../dist', import.meta.url));

const pool = createPool();
await migrate(pool);
const app = await createApp({
  pool,
  staticDir: process.env.NODE_ENV === 'production' && existsSync(distDir) ? distDir : undefined,
});

// Düzenli maçların sıradaki haftası: açılışta ve 5 dakikada bir.
const tick = () => ensureScheduled(pool, app.hub).catch((e) => console.error('düzenli maç', e));
tick();
const scheduler = setInterval(tick, 5 * 60 * 1000);

// Maç sonrası push bildirimleri: dakikada bir. FCM ayarı yoksa yalnız bir kez uyarı yazar.
const push = createPush();
if (!push.enabled) console.warn('push: FCM_SERVICE_ACCOUNT_B64 yok; bildirimler gönderilmeyecek.');
let notifying = false;
const notifyTick = async () => {
  if (notifying || !push.enabled) return;
  notifying = true;
  try {
    await runNotifications(pool, push);
  } catch (e) {
    console.error('bildirim', e);
  } finally {
    notifying = false;
  }
};
const notifier = setInterval(notifyTick, 60 * 1000);

app.server.listen(port, () => {
  console.log(`Kadrom API http://localhost:${port}`);
});

async function shutdown() {
  clearInterval(scheduler);
  clearInterval(notifier);
  await app.close();
  await pool.end();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
