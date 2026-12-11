// Push bildirimi: Firebase Cloud Messaging HTTP v1 API.
// iOS ve Android uygulaması FCM belirteci verir (@capacitor-firebase/messaging); sunucu tek yoldan gönderir.
// Hizmet hesabı FCM_SERVICE_ACCOUNT_B64 ortam değişkeninde (JSON'un base64'ü). Yoksa gönderim kapalı:
// her şey çalışır, yalnız bildirim gitmez.
import { createSign } from 'node:crypto';

const OAUTH_SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
const DEFAULT_TOKEN_URI = 'https://oauth2.googleapis.com/token';
const FCM_BASE = 'https://fcm.googleapis.com/v1/projects';
/** Erişim belirteci süresi dolmadan bu kadar önce yenilenir. */
const TOKEN_SLACK_MS = 5 * 60 * 1000;
const BRAND_COLOR = '#D2FF3C';
/** Bildirim sesi: iOS'ta paketteki kadrom_whistle.caf, Android'de res/raw/kadrom_whistle.wav (scripts/sounds.js). */
export const SOUND_NAME = 'kadrom_whistle';
/** Android bildirim kanalı; istemci aynı kimlikle ve sesle kurar. */
export const ANDROID_CHANNEL_ID = 'kadrom_mac';

/** Ortamdan hizmet hesabını okur; yoksa ya da bozuksa null. */
export function loadServiceAccount(env = process.env, log = console.warn) {
  const b64 = env.FCM_SERVICE_ACCOUNT_B64?.trim();
  if (!b64) return null;
  try {
    const sa = JSON.parse(Buffer.from(b64, 'base64').toString('utf8'));
    if (!sa.client_email || !sa.private_key || !sa.project_id) throw new Error('eksik alan');
    return sa;
  } catch (e) {
    log(`push: FCM_SERVICE_ACCOUNT_B64 okunamadı (${e.message}); bildirimler kapalı.`);
    return null;
  }
}

const b64url = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');

/** Google OAuth için RS256 imzalı JWT (hizmet hesabı akışı). */
export function buildJwt(sa, nowSec = Math.floor(Date.now() / 1000)) {
  const header = { alg: 'RS256', typ: 'JWT', ...(sa.private_key_id ? { kid: sa.private_key_id } : {}) };
  const claims = {
    iss: sa.client_email,
    scope: OAUTH_SCOPE,
    aud: sa.token_uri || DEFAULT_TOKEN_URI,
    iat: nowSec,
    exp: nowSec + 3600,
  };
  const unsigned = `${b64url(header)}.${b64url(claims)}`;
  const signature = createSign('RSA-SHA256').update(unsigned).sign(sa.private_key).toString('base64url');
  return `${unsigned}.${signature}`;
}

/**
 * FCM v1 mesaj gövdesi. data değerleri FCM kuralı gereği metin olmalı.
 * @param {string} token
 * @param {{ title: string, body: string, data?: Record<string, unknown> }} n
 */
export function buildMessage(token, { title, body, data = {} }) {
  return {
    message: {
      token,
      notification: { title, body },
      data: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, String(v)])),
      android: {
        priority: 'high',
        // Ses kanalın sesidir (Android 8+); kanal uygulama açılışında kurulur (src/api/native.js).
        notification: { color: BRAND_COLOR, sound: SOUND_NAME, channel_id: ANDROID_CHANNEL_ID },
      },
      apns: {
        // Dosya uygulama paketinde yoksa iOS varsayılan sesi çalar.
        payload: { aps: { sound: `${SOUND_NAME}.caf` } },
      },
    },
  };
}

/** Yanıt, belirtecin artık geçersiz olduğunu (uygulama silinmiş vb.) söylüyor mu? */
export function isUnregistered(status, body) {
  if (status === 404) return true;
  const details = body?.error?.details ?? [];
  return details.some((d) => d?.errorCode === 'UNREGISTERED');
}

/**
 * @param {{ serviceAccount?: object|null, fetch?: typeof fetch, now?: () => number, log?: (m: string) => void }} opts
 * @returns {{ enabled: boolean, send: (token: string, n: object) => Promise<{ ok: boolean, unregistered?: boolean, error?: string }> }}
 */
export function createPush({
  serviceAccount = loadServiceAccount(),
  fetch: doFetch = globalThis.fetch,
  now = Date.now,
  log = console.warn,
} = {}) {
  if (!serviceAccount) {
    return {
      enabled: false,
      async send() {
        return { ok: false, error: 'disabled' };
      },
    };
  }

  let cached = null; // { token, expiresAt }

  async function accessToken(force = false) {
    if (!force && cached && cached.expiresAt - TOKEN_SLACK_MS > now()) return cached.token;
    const assertion = buildJwt(serviceAccount, Math.floor(now() / 1000));
    const res = await doFetch(serviceAccount.token_uri || DEFAULT_TOKEN_URI, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }).toString(),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.access_token) {
      throw new Error(`FCM erişim belirteci alınamadı (${res.status} ${data.error ?? ''})`.trim());
    }
    cached = { token: data.access_token, expiresAt: now() + Number(data.expires_in ?? 3600) * 1000 };
    return cached.token;
  }

  async function post(token, payload, bearer) {
    const res = await doFetch(`${FCM_BASE}/${serviceAccount.project_id}/messages:send`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${bearer}` },
      body: JSON.stringify(payload),
    });
    const body = await res.json().catch(() => null);
    return { res, body };
  }

  return {
    enabled: true,
    async send(token, notification) {
      const payload = buildMessage(token, notification);
      try {
        let { res, body } = await post(token, payload, await accessToken());
        if (res.status === 401) ({ res, body } = await post(token, payload, await accessToken(true)));
        if (res.ok) return { ok: true };
        if (isUnregistered(res.status, body)) return { ok: false, unregistered: true };
        const error = body?.error?.message ?? `HTTP ${res.status}`;
        log(`push: gönderilemedi: ${error}`);
        return { ok: false, error };
      } catch (e) {
        log(`push: ${e.message}`);
        return { ok: false, error: e.message };
      }
    },
  };
}
