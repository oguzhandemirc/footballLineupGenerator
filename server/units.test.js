import { describe, expect, it } from 'vitest';
import { inviteStatus, parseInviteRequest } from './invites.js';
import { normalizeInviteCode, newInviteCode, hashPassword, verifyPassword, createRateLimiter } from './security.js';
import { computeStats, pickMvp } from './stats.js';
import { nextOccurrence, weeklyPartsOf } from './schedules.js';
import { parsePhoto } from './photos.js';
import { parseRange } from './http.js';

describe('davet kodu', () => {
  it('karışabilecek karakter içermez', () => {
    for (let i = 0; i < 200; i += 1) expect(newInviteCode()).toMatch(/^[A-HJ-KMNP-Z2-9]{6}$/);
  });

  it('girişi normalleştirir', () => {
    expect(normalizeInviteCode(' k7m-q2p ')).toBe('K7MQ2P');
  });

  it('durum: aktif, süresi dolmuş, iptal, hakkı bitmiş', () => {
    const now = 1_000_000;
    const base = { expires_at: now + 1000, max_uses: null, uses: 0, revoked_at: null };
    expect(inviteStatus(base, now)).toBe('active');
    expect(inviteStatus({ ...base, expires_at: now }, now)).toBe('expired');
    expect(inviteStatus({ ...base, revoked_at: new Date() }, now)).toBe('revoked');
    expect(inviteStatus({ ...base, max_uses: 3, uses: 3 }, now)).toBe('used_up');
  });

  it('süre ve kullanım sınırı doğrulanır', () => {
    const now = Date.now();
    expect(parseInviteRequest({ ttlMinutes: 60 }, now)).toMatchObject({ ok: true, maxUses: null });
    expect(parseInviteRequest({ expiresAt: now + 3_600_000, maxUses: 10 }, now)).toMatchObject({
      ok: true,
      maxUses: 10,
    });
    expect(parseInviteRequest({}, now).ok).toBe(false);
    expect(parseInviteRequest({ ttlMinutes: 2 }, now).ok).toBe(false);
    expect(parseInviteRequest({ ttlMinutes: 60, maxUses: 0 }, now).ok).toBe(false);
  });
});

describe('şifre', () => {
  it('doğru şifreyi kabul eder, yanlışı reddeder', () => {
    const h = hashPassword('top123');
    expect(verifyPassword('top123', h)).toBe(true);
    expect(verifyPassword('top124', h)).toBe(false);
  });
});

describe('hız sınırı', () => {
  it('pencere içinde sınırı aşanı durdurur', () => {
    const allow = createRateLimiter({ limit: 2, windowMs: 1000 });
    expect(allow('ip', 0)).toBe(true);
    expect(allow('ip', 10)).toBe(true);
    expect(allow('ip', 20)).toBe(false);
    expect(allow('ip', 1500)).toBe(true);
  });
});

describe('istatistik', () => {
  it('maçın oyuncusu en az 2 oy almış en yüksek ortalama', () => {
    expect(pickMvp({ a: { avg: 9.5, count: 1 }, b: { avg: 8, count: 3 } })).toBe('b');
    expect(pickMvp({ a: { avg: 8, count: 2 }, b: { avg: 8, count: 2 } }, { b: 2 })).toBe('b');
  });

  it('lig tablosu, form, seri ve en iyi ikili', () => {
    const players = ['a', 'b', 'c', 'd'].map((id) => ({ id, name: id.toUpperCase() }));
    const L = (aTeam, bTeam, goals = {}) => [
      ...aTeam.map((p) => ({ playerId: p, team: 0, goals: goals[p] ?? 0 })),
      ...bTeam.map((p) => ({ playerId: p, team: 1, goals: goals[p] ?? 0 })),
    ];
    const matches = [
      { id: 'm3', playedAt: 3, scoreA: 2, scoreB: 1, lineup: L(['a', 'b'], ['c', 'd'], { a: 2 }), ratings: {} },
      { id: 'm2', playedAt: 2, scoreA: 1, scoreB: 1, lineup: L(['a', 'b'], ['c', 'd']), ratings: {} },
      { id: 'm1', playedAt: 1, scoreA: 3, scoreB: 0, lineup: L(['a', 'b'], ['c']), ratings: {} },
    ];
    const s = computeStats(matches, players);
    const a = s.table.find((r) => r.playerId === 'a');
    expect(a).toMatchObject({ played: 3, wins: 2, draws: 1, losses: 0, points: 7, goals: 2, streak: 3 });
    expect(a.form).toEqual(['G', 'B', 'G']);
    expect(s.table[0].points).toBe(7);
    const d = s.table.find((r) => r.playerId === 'd');
    expect(d.streak).toBe(2);
    expect(s.highlights.bestDuo).toMatchObject({ a: 'a', b: 'b', together: 3, wins: 2 });
    expect(s.highlights.topScorer.playerId).toBe('a');
  });
});

describe('düzenli maç', () => {
  // 2026-12-08 salı 12:00 İstanbul = 09:00 UTC
  const tue = Date.UTC(2026, 11, 8, 9, 0);
  const ist = (ms) => {
    const d = new Date(ms + 3 * 3600000);
    return [d.getUTCDate(), d.getUTCDay(), d.getUTCHours(), d.getUTCMinutes()];
  };

  it('aynı haftanın ilerideki gününü verir', () => {
    expect(ist(nextOccurrence(4, 22 * 60, tue))).toEqual([10, 4, 22, 0]); // perşembe 10 Ara 22:00
  });

  it('bugünün saati geçmediyse bugün, 3 saatten fazla geçtiyse gelecek hafta', () => {
    expect(ist(nextOccurrence(2, 21 * 60, tue))).toEqual([8, 2, 21, 0]);
    expect(ist(nextOccurrence(2, 10 * 60, tue))).toEqual([8, 2, 10, 0]); // 2 saat önce: hâlâ bu hafta
    expect(ist(nextOccurrence(2, 8 * 60, tue))).toEqual([15, 2, 8, 0]); // 4 saat önce: gelecek hafta
  });

  it('İstanbul gece yarısını doğru hesaplar (UTC hâlâ önceki gün)', () => {
    const lateMon = Date.UTC(2026, 11, 7, 22, 30); // İstanbul salı 01:30
    expect(ist(nextOccurrence(2, 23 * 60, lateMon))).toEqual([8, 2, 23, 0]);
  });

  it('zamandan gün ve dakika çıkarır', () => {
    expect(weeklyPartsOf(Date.UTC(2026, 11, 10, 19, 0))).toEqual({ weekday: 4, minute: 22 * 60 });
  });
});

describe('fotoğraf', () => {
  const b64 = (buf) => buf.toString('base64');
  it('türü dosyanın baytlarından anlar', () => {
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.alloc(80)]);
    expect(parsePhoto(`data:image/webp;base64,${b64(png)}`).mime).toBe('image/png');
  });
  it('resim olmayanı ve büyüğünü reddeder', () => {
    expect(() => parsePhoto(`data:image/png;base64,${b64(Buffer.alloc(100, 65))}`)).toThrow(/WebP, PNG/);
    const big = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(130 * 1024)]);
    expect(() => parsePhoto(`data:image/jpeg;base64,${b64(big)}`)).toThrow(/büyük/);
    expect(() => parsePhoto('javascript:alert(1)')).toThrow();
  });
});

describe('parça isteği (video için)', () => {
  it('başı, sonu ve açık uçlu aralığı çözer', () => {
    expect(parseRange('bytes=0-1', 100)).toEqual({ start: 0, end: 1 });
    expect(parseRange('bytes=90-', 100)).toEqual({ start: 90, end: 99 });
    expect(parseRange('bytes=-10', 100)).toEqual({ start: 90, end: 99 });
    expect(parseRange('bytes=50-500', 100)).toEqual({ start: 50, end: 99 });
    expect(parseRange(undefined, 100)).toBeNull();
  });
  it('geçersiz aralığı reddeder', () => {
    expect(parseRange('bytes=200-', 100)).toBe('invalid');
    expect(parseRange('bytes=5-1', 100)).toBe('invalid');
    expect(parseRange('items=0-1', 100)).toBe('invalid');
  });
});
