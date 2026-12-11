import { describe, expect, it } from 'vitest';
import {
  LATE_LIMIT_MS,
  RATE_DELAY_MS,
  RATE_REMINDER_DELAY_MS,
  RESULT_DELAY_MS,
  planNotifications,
  sentKey,
} from './notify.js';

const MIN = 60 * 1000;
const NOW = Date.UTC(2026, 11, 10, 21, 0);

function played(over = {}) {
  return {
    id: 'm1',
    groupId: 'g1',
    groupName: 'Salı Maçı',
    playedAt: NOW - RATE_DELAY_MS - MIN,
    peerRating: true,
    lineup: [
      { playerId: 'p1', userId: 'u1' },
      { playerId: 'p2', userId: 'u2' },
      { playerId: 'p3', userId: null }, // hesabı yok
      { playerId: 'p4', userId: 'u4' },
    ],
    given: {},
    ...over,
  };
}

function plan(over = {}) {
  return planNotifications({
    now: NOW,
    played: [],
    open: [],
    sent: new Set(),
    deviceUsers: new Set(['u1', 'u2', 'u4', 'a1', 'a2']),
    ...over,
  });
}

describe('bildirim planı: puanla', () => {
  it('20 dakika sonra hesabı ve cihazı olan oyunculara gider; veri puanlama ekranını açar', () => {
    const out = plan({ played: [played()] });
    expect(out.map((n) => n.userId)).toEqual(['u1', 'u2', 'u4']);
    expect(out[0]).toMatchObject({
      kind: 'rate',
      matchId: 'm1',
      title: 'Salı Maçı · Maç bitti!',
      data: { path: '/g/g1/gecmis/m1' },
    });
    expect(out[0].body).toContain('3 oyuncu');
  });

  it('erken, çok geç ya da puanlama kapalıysa gitmez', () => {
    expect(plan({ played: [played({ playedAt: NOW - RATE_DELAY_MS + MIN })] })).toEqual([]);
    expect(plan({ played: [played({ playedAt: NOW - RATE_DELAY_MS - LATE_LIMIT_MS - MIN })] })).toEqual([]);
    expect(plan({ played: [played({ peerRating: false })] })).toEqual([]);
  });

  it('herkesi puanlamış, cihazı olmayan ya da zaten bildirim almış kişiye gitmez', () => {
    const out = plan({
      played: [played({ given: { p1: 3, p2: 1 } })],
      sent: new Set([sentKey('rate', 'm1', 'u4')]),
      deviceUsers: new Set(['u1', 'u2', 'u4']),
    });
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ userId: 'u2' });
    expect(out[0].body).toContain('2 oyuncu');
    expect(plan({ played: [played()], deviceUsers: new Set() })).toEqual([]);
  });

  it('24 saat sonra hâlâ puanlamayanlara hatırlatma', () => {
    const out = plan({
      played: [played({ playedAt: NOW - RATE_REMINDER_DELAY_MS - MIN, given: { p1: 3 } })],
      sent: new Set([sentKey('rate', 'm1', 'u2')]),
    });
    expect(out.map((n) => [n.kind, n.userId])).toEqual([
      ['rate_reminder', 'u2'],
      ['rate_reminder', 'u4'],
    ]);
    expect(out[0].title).toBe('Salı Maçı · Puanın eksik');
  });

  it('puanlama süresi (7 gün) kapanmışsa gitmez', () => {
    // Gecikme sınırı çok uzun olsa bile pencere kontrolü ayrıca yapılır.
    const old = played({ playedAt: NOW - 8 * 24 * 60 * MIN });
    expect(plan({ played: [old] })).toEqual([]);
  });
});

describe('bildirim planı: sonucu gir', () => {
  const open = (over = {}) => ({
    id: 'm2',
    groupId: 'g1',
    groupName: 'Salı Maçı',
    startsAt: NOW - RESULT_DELAY_MS - MIN,
    peerRating: true,
    adminUserIds: ['a1', 'a2', 'a3'],
    ...over,
  });

  it('başlamadan 100 dakika sonra hâlâ açık maç için yöneticilere (cihazı olanlara)', () => {
    const out = plan({ open: [open()] });
    expect(out.map((n) => n.userId)).toEqual(['a1', 'a2']);
    expect(out[0]).toMatchObject({
      kind: 'result',
      title: 'Salı Maçı · Maç bitti mi?',
      body: 'Sonucu gir, herkes puanlamaya başlasın.',
      data: { path: '/g/g1/mac/m2' },
    });
  });

  it('puanlama kapalıysa metin puanlamadan söz etmez', () => {
    expect(plan({ open: [open({ peerRating: false })] })[0].body).toBe('Skoru ve golleri gir, tablo güncellensin.');
  });

  it('saati yok, erken ya da çok geçse gitmez; gönderilmişse tekrar gitmez', () => {
    expect(plan({ open: [open({ startsAt: null })] })).toEqual([]);
    expect(plan({ open: [open({ startsAt: NOW - RESULT_DELAY_MS + MIN })] })).toEqual([]);
    expect(plan({ open: [open({ startsAt: NOW - RESULT_DELAY_MS - LATE_LIMIT_MS - MIN })] })).toEqual([]);
    const sent = new Set([sentKey('result', 'm2', 'a1'), sentKey('result', 'm2', 'a2')]);
    expect(plan({ open: [open()], sent })).toEqual([]);
  });
});
