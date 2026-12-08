import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { createPool, migrate } from './db.js';

const port = Number(process.env.PORT ?? 8787);
const distDir = fileURLToPath(new URL('../dist', import.meta.url));

const pool = createPool();
await migrate(pool);
const app = await createApp({
  pool,
  staticDir: process.env.NODE_ENV === 'production' && existsSync(distDir) ? distDir : undefined,
});

app.server.listen(port, () => {
  console.log(`Kadrom API http://localhost:${port}`);
});

async function shutdown() {
  await app.close();
  await pool.end();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
