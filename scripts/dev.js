// Geliştirmede API sunucusunu ve Vite'ı birlikte başlatır. Biri kapanırsa diğeri de kapanır.
import { spawn } from 'node:child_process';

const procs = [
  ['api', process.execPath, ['--watch', 'server/index.js']],
  ['web', process.execPath, ['node_modules/vite/bin/vite.js']],
].map(([name, cmd, args]) => {
  const p = spawn(cmd, args, { stdio: ['inherit', 'pipe', 'pipe'], env: process.env });
  const tag = (chunk) =>
    String(chunk)
      .split('\n')
      .filter(Boolean)
      .map((line) => `[${name}] ${line}`)
      .join('\n') + '\n';
  p.stdout.on('data', (c) => process.stdout.write(tag(c)));
  p.stderr.on('data', (c) => process.stderr.write(tag(c)));
  return p;
});

let closing = false;
function stopAll(code = 0) {
  if (closing) return;
  closing = true;
  for (const p of procs) p.kill('SIGTERM');
  setTimeout(() => process.exit(code), 300);
}
for (const p of procs) p.on('exit', (code) => stopAll(code ?? 0));
process.on('SIGINT', () => stopAll(0));
process.on('SIGTERM', () => stopAll(0));
