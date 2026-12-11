import { createVerify, generateKeyPairSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { buildJwt, buildMessage, createPush, isUnregistered, loadServiceAccount } from './push.js';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const SA = {
  project_id: 'kadrom-test',
  client_email: 'push@kadrom-test.iam.gserviceaccount.com',
  private_key_id: 'abc123',
  private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }),
  token_uri: 'https://oauth2.googleapis.com/token',
};
const decode = (part) => JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));

describe('FCM hizmet hesabı', () => {
  it('base64 JSON okunur; yoksa ya da bozuksa kapalı', () => {
    const b64 = Buffer.from(JSON.stringify(SA)).toString('base64');
    expect(loadServiceAccount({ FCM_SERVICE_ACCOUNT_B64: b64 }).client_email).toBe(SA.client_email);
    expect(loadServiceAccount({})).toBeNull();
    expect(loadServiceAccount({ FCM_SERVICE_ACCOUNT_B64: 'bozuk' }, () => {})).toBeNull();
    const missing = Buffer.from(JSON.stringify({ project_id: 'x' })).toString('base64');
    expect(loadServiceAccount({ FCM_SERVICE_ACCOUNT_B64: missing }, () => {})).toBeNull();
  });

  it('JWT RS256 ile imzalanır ve doğru alanları taşır', () => {
    const jwt = buildJwt(SA, 1_700_000_000);
    const [h, c, sig] = jwt.split('.');
    expect(decode(h)).toEqual({ alg: 'RS256', typ: 'JWT', kid: 'abc123' });
    expect(decode(c)).toEqual({
      iss: SA.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: SA.token_uri,
      iat: 1_700_000_000,
      exp: 1_700_003_600,
    });
    const ok = createVerify('RSA-SHA256').update(`${h}.${c}`).verify(publicKey, Buffer.from(sig, 'base64url'));
    expect(ok).toBe(true);
  });

  it('mesaj gövdesi: bildirim + metin data + platform ayarları', () => {
    const m = buildMessage('tok', { title: 'Başlık', body: 'Gövde', data: { path: '/g/1/gecmis/2', n: 3 } });
    expect(m.message.token).toBe('tok');
    expect(m.message.notification).toEqual({ title: 'Başlık', body: 'Gövde' });
    expect(m.message.data).toEqual({ path: '/g/1/gecmis/2', n: '3' });
    expect(m.message.android.priority).toBe('high');
    expect(m.message.android.notification).toMatchObject({ sound: 'kadrom_whistle', channel_id: 'kadrom_mac' });
    expect(m.message.apns.payload.aps.sound).toBe('kadrom_whistle.caf');
  });

  it('UNREGISTERED ve 404 geçersiz belirteç sayılır', () => {
    expect(isUnregistered(404, null)).toBe(true);
    expect(
      isUnregistered(400, {
        error: { details: [{ '@type': 'type.googleapis.com/google.firebase.fcm.v1.FcmError', errorCode: 'UNREGISTERED' }] },
      }),
    ).toBe(true);
    expect(isUnregistered(500, { error: { details: [] } })).toBe(false);
  });
});

describe('push gönderici', () => {
  function fakeFetch(responses) {
    const calls = [];
    const fn = async (url, init) => {
      calls.push({ url, init });
      const r = responses.shift() ?? { status: 200, body: {} };
      return { ok: r.status < 300, status: r.status, json: async () => r.body };
    };
    return { fn, calls };
  }

  it('ayar yoksa kapalı ve hiçbir şey göndermez', async () => {
    const push = createPush({ serviceAccount: null });
    expect(push.enabled).toBe(false);
    expect(await push.send('tok', { title: 'a', body: 'b' })).toEqual({ ok: false, error: 'disabled' });
  });

  it('erişim belirteci alır, önbellekte tutar ve FCM v1 uç noktasına yollar', async () => {
    const { fn, calls } = fakeFetch([
      { status: 200, body: { access_token: 'ya29.x', expires_in: 3600 } },
      { status: 200, body: { name: 'projects/kadrom-test/messages/1' } },
      { status: 200, body: { name: 'projects/kadrom-test/messages/2' } },
    ]);
    let t = 1_700_000_000_000;
    const push = createPush({ serviceAccount: SA, fetch: fn, now: () => t, log: () => {} });
    expect(await push.send('tok1', { title: 'T', body: 'B', data: { path: '/x' } })).toEqual({ ok: true });
    t += 10 * 60 * 1000;
    expect(await push.send('tok2', { title: 'T', body: 'B' })).toEqual({ ok: true });

    expect(calls).toHaveLength(3); // belirteç bir kez alındı
    expect(calls[0].url).toBe(SA.token_uri);
    const form = new URLSearchParams(calls[0].init.body);
    expect(form.get('grant_type')).toBe('urn:ietf:params:oauth:grant-type:jwt-bearer');
    expect(form.get('assertion').split('.')).toHaveLength(3);
    expect(calls[1].url).toBe('https://fcm.googleapis.com/v1/projects/kadrom-test/messages:send');
    expect(calls[1].init.headers.authorization).toBe('Bearer ya29.x');
    expect(JSON.parse(calls[1].init.body).message.token).toBe('tok1');
    expect(JSON.parse(calls[2].init.body).message.token).toBe('tok2');
  });

  it('süresi dolan belirteci yeniler; 401 alınca bir kez yeniden dener', async () => {
    const { fn, calls } = fakeFetch([
      { status: 200, body: { access_token: 'a1', expires_in: 600 } },
      { status: 401, body: { error: { message: 'expired' } } },
      { status: 200, body: { access_token: 'a2', expires_in: 3600 } },
      { status: 200, body: {} },
    ]);
    const push = createPush({ serviceAccount: SA, fetch: fn, log: () => {} });
    expect(await push.send('tok', { title: 'T', body: 'B' })).toEqual({ ok: true });
    expect(calls.map((c) => c.init.headers.authorization).filter(Boolean)).toEqual(['Bearer a1', 'Bearer a2']);
  });

  it('kaldırılmış belirteç unregistered döner; diğer hatalar ok:false', async () => {
    const { fn } = fakeFetch([
      { status: 200, body: { access_token: 'a', expires_in: 3600 } },
      { status: 404, body: { error: { status: 'NOT_FOUND', details: [{ errorCode: 'UNREGISTERED' }] } } },
      { status: 500, body: { error: { message: 'boom' } } },
    ]);
    const push = createPush({ serviceAccount: SA, fetch: fn, log: () => {} });
    expect(await push.send('eski', { title: 'T', body: 'B' })).toEqual({ ok: false, unregistered: true });
    expect(await push.send('tok', { title: 'T', body: 'B' })).toEqual({ ok: false, error: 'boom' });
  });
});
