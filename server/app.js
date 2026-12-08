import { createServer } from 'node:http';
import { HttpError, createRouter, readJson, sendJson, serveStatic } from './http.js';
import { createHub } from './hub.js';
import { registerRoutes } from './routes.js';

/**
 * @param {{ pool: import('pg').Pool, staticDir?: string, limits?: object, log?: (e:Error)=>void }} opts
 */
export async function createApp({ pool, staticDir, limits, log = console.error }) {
  const hub = createHub(pool);
  await hub.start();
  const router = createRouter();
  registerRoutes(router, { pool, hub, limits });

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (!url.pathname.startsWith('/api/')) {
      if (staticDir && (req.method === 'GET' || req.method === 'HEAD')) {
        if (await serveStatic(staticDir, req, res)) return;
      }
      sendJson(res, 404, { error: 'Sayfa bulunamadı.' });
      return;
    }

    const found = router.match(req.method, url.pathname);
    if (!found) return sendJson(res, 404, { error: 'Böyle bir API yolu yok.' });
    if (found.methodNotAllowed) return sendJson(res, 405, { error: 'Bu yöntem desteklenmiyor.' });

    try {
      const ctx = {
        req,
        res,
        url,
        params: found.params,
        body: await readJson(req),
        // Üretimde istekler yalnız Cloudflare → Traefik üzerinden gelir (sunucu güvenlik duvarı
        // Cloudflare dışını kapatır); gerçek istemci IP'si cf-connecting-ip başlığındadır.
        ip:
          (process.env.TRUST_CF_IP === '1' && req.headers['cf-connecting-ip']) ||
          req.headers['x-forwarded-for']?.split(',')[0].trim() ||
          req.socket.remoteAddress,
      };
      const out = await found.handler(ctx);
      if (out === null) return; // akış (SSE) yanıtı kendisi yönetir
      const [status, data] = Array.isArray(out) ? out : [200, out];
      sendJson(res, status, data);
    } catch (err) {
      if (err instanceof HttpError) {
        sendJson(res, err.status, { error: err.message, code: err.code });
      } else if (err?.code === '23505') {
        sendJson(res, 409, { error: 'Bu kayıt zaten var.', code: 'conflict' });
      } else if (err?.code === '23514') {
        sendJson(res, 400, { error: 'Girilen değer kurallara uymuyor.', code: 'bad_request' });
      } else {
        log(err);
        if (!res.headersSent) sendJson(res, 500, { error: 'Sunucuda beklenmeyen bir hata oldu.' });
      }
    }
  });

  return {
    server,
    hub,
    async close() {
      await new Promise((r) => server.close(r));
      server.closeAllConnections?.();
      await hub.stop();
    },
  };
}
