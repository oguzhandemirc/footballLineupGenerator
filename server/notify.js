// Maç sonrası push bildirimleri. Sunucu dakikada bir runNotifications çalıştırır.
// Kime ne gideceğine planNotifications (saf) karar verir; notifications_sent tablosu tekrar gönderimi önler.
import { RATING_WINDOW_MS } from './validate.js';

const MIN = 60 * 1000;
const HOUR = 60 * MIN;

/** Maç bittikten (sonuç girildikten) bu kadar sonra: "takım arkadaşlarını puanla". */
export const RATE_DELAY_MS = 20 * MIN;
/** Hâlâ puanlamayanlara hatırlatma. */
export const RATE_REMINDER_DELAY_MS = 24 * HOUR;
/** Başlama saatinden bu kadar sonra maç hâlâ açıksa yöneticilere: "sonucu gir". */
export const RESULT_DELAY_MS = 100 * MIN;
/**
 * Zamanı geçmiş bildirim bu süreden sonra artık gönderilmez. Sunucu bir süre kapalı kalsa ya da
 * özellik ilk açıldığında eski maçlar için toplu bildirim yağmasın.
 */
export const LATE_LIMIT_MS = 6 * HOUR;

export const sentKey = (kind, matchId, userId) => `${kind}:${matchId}:${userId}`;

const due = (now, at, delay) => at != null && now >= at + delay && now < at + delay + LATE_LIMIT_MS;

/**
 * @typedef {{ id: string, groupId: string, groupName: string, playedAt: number, peerRating: boolean,
 *   lineup: { playerId: string, userId: string|null }[], given: Record<string, number> }} PlayedMatch
 * @typedef {{ id: string, groupId: string, groupName: string, startsAt: number|null, peerRating: boolean,
 *   adminUserIds: string[] }} OpenMatch
 * @param {{ now: number, played: PlayedMatch[], open: OpenMatch[], sent: Set<string>, deviceUsers: Set<string> }} input
 * @returns {{ kind: string, matchId: string, userId: string, title: string, body: string, data: { path: string } }[]}
 */
export function planNotifications({ now, played, open, sent, deviceUsers }) {
  const out = [];
  const add = (kind, matchId, userId, n) => {
    if (!userId || !deviceUsers.has(userId) || sent.has(sentKey(kind, matchId, userId))) return;
    if (out.some((o) => o.kind === kind && o.matchId === matchId && o.userId === userId)) return;
    out.push({ kind, matchId, userId, ...n });
  };

  for (const m of played) {
    if (!m.peerRating || now - m.playedAt >= RATING_WINDOW_MS) continue;
    const kind = due(now, m.playedAt, RATE_DELAY_MS)
      ? 'rate'
      : due(now, m.playedAt, RATE_REMINDER_DELAY_MS)
        ? 'rate_reminder'
        : null;
    if (!kind) continue;
    const toRate = m.lineup.length - 1;
    const path = `/g/${m.groupId}/gecmis/${m.id}`;
    for (const p of m.lineup) {
      const remaining = toRate - (m.given[p.playerId] ?? 0);
      if (remaining <= 0) continue;
      add(
        kind,
        m.id,
        p.userId,
        kind === 'rate'
          ? {
              title: `${m.groupName} · Maç bitti!`,
              body: `Takım arkadaşlarını puanla: ${remaining} oyuncu puanını bekliyor.`,
              data: { path },
            }
          : {
              title: `${m.groupName} · Puanın eksik`,
              body: `Dünkü maçta ${remaining} oyuncu hâlâ puanını bekliyor. Bir dakikanı alır.`,
              data: { path },
            },
      );
    }
  }

  for (const m of open) {
    if (!due(now, m.startsAt, RESULT_DELAY_MS)) continue;
    for (const userId of m.adminUserIds) {
      add('result', m.id, userId, {
        title: `${m.groupName} · Maç bitti mi?`,
        body: m.peerRating
          ? 'Sonucu gir, herkes puanlamaya başlasın.'
          : 'Skoru ve golleri gir, tablo güncellensin.',
        data: { path: `/g/${m.groupId}/mac/${m.id}` },
      });
    }
  }
  return out;
}

const ms = (d) => (d ? new Date(d).getTime() : null);

/** Planlama için gereken veriyi veritabanından toplar. */
async function loadCandidates(pool, now) {
  const rateFrom = new Date(now - RATE_REMINDER_DELAY_MS - LATE_LIMIT_MS);
  const rateTo = new Date(now - RATE_DELAY_MS);
  const { rows: played } = await pool.query(
    `SELECT m.id, m.group_id, g.name, g.peer_rating, m.played_at
       FROM matches m JOIN groups g ON g.id = m.group_id
      WHERE m.status = 'played' AND g.peer_rating AND m.played_at > $1 AND m.played_at <= $2`,
    [rateFrom, rateTo],
  );
  const { rows: open } = await pool.query(
    `SELECT m.id, m.group_id, g.name, g.peer_rating, m.starts_at
       FROM matches m JOIN groups g ON g.id = m.group_id
      WHERE m.status = 'open' AND m.starts_at > $1 AND m.starts_at <= $2`,
    [new Date(now - RESULT_DELAY_MS - LATE_LIMIT_MS), new Date(now - RESULT_DELAY_MS)],
  );
  const playedIds = played.map((m) => m.id);
  const allIds = [...playedIds, ...open.map((m) => m.id)];
  if (!allIds.length) return null;

  const [{ rows: lineup }, { rows: given }, { rows: admins }, { rows: sent }] = await Promise.all([
    pool.query(
      `SELECT l.match_id, l.player_id, mem.user_id
         FROM match_lineup l LEFT JOIN memberships mem ON mem.player_id = l.player_id
        WHERE l.match_id = ANY($1)`,
      [playedIds],
    ),
    pool.query(
      `SELECT match_id, rater_id, count(*)::int AS n FROM match_ratings
        WHERE match_id = ANY($1) GROUP BY match_id, rater_id`,
      [playedIds],
    ),
    pool.query(
      `SELECT group_id, user_id FROM memberships WHERE role = 'admin' AND group_id = ANY($1)`,
      [open.map((m) => m.group_id)],
    ),
    pool.query(`SELECT kind, match_id, user_id FROM notifications_sent WHERE match_id = ANY($1)`, [allIds]),
  ]);
  const userIds = [
    ...new Set([...lineup.map((r) => r.user_id).filter(Boolean), ...admins.map((r) => r.user_id)]),
  ];
  const { rows: devices } = await pool.query(`SELECT DISTINCT user_id FROM devices WHERE user_id = ANY($1)`, [
    userIds,
  ]);

  return {
    now,
    played: played.map((m) => ({
      id: m.id,
      groupId: m.group_id,
      groupName: m.name,
      playedAt: ms(m.played_at),
      peerRating: m.peer_rating,
      lineup: lineup
        .filter((r) => r.match_id === m.id)
        .map((r) => ({ playerId: r.player_id, userId: r.user_id })),
      given: Object.fromEntries(given.filter((r) => r.match_id === m.id).map((r) => [r.rater_id, r.n])),
    })),
    open: open.map((m) => ({
      id: m.id,
      groupId: m.group_id,
      groupName: m.name,
      startsAt: ms(m.starts_at),
      peerRating: m.peer_rating,
      adminUserIds: admins.filter((a) => a.group_id === m.group_id).map((a) => a.user_id),
    })),
    sent: new Set(sent.map((r) => sentKey(r.kind, r.match_id, r.user_id))),
    deviceUsers: new Set(devices.map((r) => r.user_id)),
  };
}

/**
 * Zamanı gelen bildirimleri gönderir. Önce notifications_sent'e yazar (aynı bildirim iki kez gitmesin,
 * birden çok sunucu kopyası da çakışmasın), sonra kişinin tüm cihazlarına yollar.
 * Geçersizleşen belirteçler silinir. Gönderim kapalıysa (FCM ayarı yok) hiçbir şey yapmaz.
 * @returns {Promise<number>} gönderilen bildirim (kişi) sayısı
 */
export async function runNotifications(pool, push, { now = Date.now(), log = console.warn } = {}) {
  if (!push?.enabled) return 0;
  const input = await loadCandidates(pool, now);
  if (!input) return 0;
  let count = 0;
  for (const n of planNotifications(input)) {
    const { rowCount } = await pool.query(
      `INSERT INTO notifications_sent (kind, match_id, user_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
      [n.kind, n.matchId, n.userId],
    );
    if (!rowCount) continue;
    const { rows: devices } = await pool.query(`SELECT token FROM devices WHERE user_id = $1`, [n.userId]);
    for (const d of devices) {
      const r = await push.send(d.token, { title: n.title, body: n.body, data: n.data });
      if (r.unregistered) await pool.query(`DELETE FROM devices WHERE token = $1`, [d.token]);
      else if (!r.ok) log(`bildirim (${n.kind}) gönderilemedi: ${r.error ?? 'bilinmeyen hata'}`);
    }
    count += 1;
  }
  return count;
}
