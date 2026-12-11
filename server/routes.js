import { tx } from './db.js';
import {
  HttpError,
  badRequest,
  conflict,
  forbidden,
  notFound,
  tooMany,
  unauthorized,
} from './http.js';
import { PLAYER_INVITE_TTL_MS, inviteStatus, parseInviteRequest, STATUS_MESSAGES } from './invites.js';
import { parsePhoto } from './photos.js';
import { dropUntouchedFuture, materialize, teamBase, weeklyPartsOf } from './schedules.js';
import {
  createRateLimiter,
  hashPassword,
  hashToken,
  newInviteCode,
  newToken,
  normalizeInviteCode,
  verifyPassword,
} from './security.js';
import { DYNAMIC_WINDOW, computeStats, effectiveScore, pickMvp } from './stats.js';
import {
  COLOR_IDS,
  RATING_WINDOW_MS,
  ROLE_IDS,
  ROW_IDS,
  int,
  isUuid,
  oneOf,
  optionalDate,
  optionalPublicName,
  publicName,
  password,
  username,
  uuid,
} from './validate.js';

const SESSION_MS = 90 * 24 * 60 * 60 * 1000;
const MAX_OPEN_MATCHES = 8;
const MAX_SCHEDULES = 7;
const DEVICE_PLATFORMS = ['ios', 'android', 'web'];
/** PATCH /groups/:id alanı → groups sütunu. Yalnız kurucu değiştirir. */
const SETTING_COLUMNS = {
  selfGoals: 'self_goals',
  peerRating: 'peer_rating',
  dynamicScore: 'dynamic_score',
};
/**
 * Kart fotoğrafı: hesabın selfiesi öncelikli, yoksa yöneticinin koyduğu. Bakan kişi ($2) oyuncunun
 * hesabını engellediyse fotoğraf kimliği hiç gönderilmez (App Store 1.2). `blocked` da döner.
 */
const PLAYER_PHOTO_JOINS = `
  LEFT JOIN memberships ms ON ms.player_id = p.id
  LEFT JOIN users u ON u.id = ms.user_id
  LEFT JOIN user_blocks ub ON ub.user_id = $2 AND ub.blocked_user_id = ms.user_id`;
const PLAYER_PHOTO_SQL = `
  CASE WHEN ub.user_id IS NULL THEN COALESCE(u.photo_id, p.photo_id) END AS photo_id,
  (ub.user_id IS NOT NULL) AS blocked`;
export const REPORT_REASONS = ['photo', 'name', 'abuse', 'other'];
const REPORT_COOLDOWN_MS = 24 * 60 * 60 * 1000;
const MAX_REPORTS_PER_DAY = 20;
const GOALS_OVER_SCORE ='Oyunculara yazılan goller takımın skorundan fazla olamaz.';
const ms = (d) => (d ? new Date(d).getTime() : null);
const publicUser = (u) => ({
  id: u.id,
  username: u.username,
  displayName: u.displayName,
  photoId: u.photoId ?? null,
});

export function registerRoutes(router, { pool, hub, limits = {} }) {
  const authLimit = createRateLimiter(limits.auth ?? { limit: 20, windowMs: 10 * 60 * 1000 });
  const inviteLimit = createRateLimiter(limits.invite ?? { limit: 30, windowMs: 10 * 60 * 1000 });

  // ---------- yardımcılar ----------

  async function currentUser(ctx, { required = true } = {}) {
    const header = ctx.req.headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : ctx.url.searchParams.get('token');
    if (!token) {
      if (required) throw unauthorized('Bu işlem için giriş yapman gerekiyor.');
      return null;
    }
    const { rows } = await pool.query(
      `SELECT u.id, u.username, u.display_name, u.photo_id
         FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = $1 AND s.expires_at > now()`,
      [hashToken(token)],
    );
    if (!rows[0]) {
      if (required) throw unauthorized();
      return null;
    }
    return {
      id: rows[0].id,
      username: rows[0].username,
      displayName: rows[0].display_name,
      photoId: rows[0].photo_id,
      token,
    };
  }

  async function membership(db, groupId, userId) {
    if (!isUuid(groupId)) throw notFound('Grup bulunamadı.');
    const { rows } = await db.query(
      `SELECT m.role, m.player_id, g.owner_id
         FROM memberships m JOIN groups g ON g.id = m.group_id
        WHERE m.group_id = $1 AND m.user_id = $2`,
      [groupId, userId],
    );
    if (!rows[0]) throw notFound('Grup bulunamadı ya da bu grubun üyesi değilsin.');
    return {
      role: rows[0].role,
      playerId: rows[0].player_id,
      isAdmin: rows[0].role === 'admin',
      isOwner: rows[0].owner_id === userId,
    };
  }

  async function requireMember(ctx) {
    const user = await currentUser(ctx);
    const m = await membership(pool, ctx.params.id, user.id);
    return { user, m };
  }

  async function requireAdmin(ctx) {
    const { user, m } = await requireMember(ctx);
    if (!m.isAdmin) throw forbidden();
    return { user, m };
  }

  async function startSession(db, userId) {
    const token = newToken();
    await db.query(
      `INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)`,
      [hashToken(token), userId, new Date(Date.now() + SESSION_MS)],
    );
    return token;
  }

  async function playerInGroup(db, groupId, playerId, { allowArchived = false } = {}) {
    if (!isUuid(playerId)) throw notFound('Oyuncu bulunamadı.');
    const { rows } = await db.query(
      `SELECT id, archived_at FROM players WHERE id = $1 AND group_id = $2`,
      [playerId, groupId],
    );
    if (!rows[0] || (!allowArchived && rows[0].archived_at)) throw notFound('Oyuncu bulunamadı.');
    return rows[0];
  }

  async function matchInGroup(db, groupId, matchId) {
    if (!isUuid(matchId)) throw notFound('Maç bulunamadı.');
    const { rows } = await db.query(`SELECT * FROM matches WHERE id = $1 AND group_id = $2`, [
      matchId,
      groupId,
    ]);
    if (!rows[0]) throw notFound('Maç bulunamadı.');
    return rows[0];
  }

  /** Değişikliği yap, sürümü artır, güncel grup görünümünü döndür. */
  async function mutate(ctx, user, fn) {
    await tx(pool, async (c) => {
      await fn(c);
      await hub.bump(c, ctx.params.id);
    });
    return groupView(pool, ctx.params.id, user.id);
  }

  /** Grubun maç kuralları (kurucu açar/kapatır). */
  function settingsOf(group) {
    return {
      selfGoals: group.self_goals,
      peerRating: group.peer_rating,
      dynamicScore: group.dynamic_score,
    };
  }

  /**
   * Oyuncuların güncel gücü: dinamik güç açıksa (puanlama da açıkken) arkadaş puanlarıyla
   * `effectiveScore`, değilse yöneticinin verdiği `players.score`. Map: id → {base, effective}.
   */
  async function scoresOf(db, groupId, group) {
    const g =
      group ?? (await db.query(`SELECT peer_rating, dynamic_score FROM groups WHERE id = $1`, [groupId])).rows[0];
    const { rows: players } = await db.query(`SELECT id, score FROM players WHERE group_id = $1`, [groupId]);
    const out = new Map(players.map((p) => [p.id, { base: p.score, effective: p.score }]));
    if (!g?.peer_rating || !g?.dynamic_score) return out;
    const { rows } = await db.query(
      `SELECT player_id, avg, count FROM (
         SELECT l.player_id, r.avg, COALESCE(r.count, 0) AS count,
                row_number() OVER (PARTITION BY l.player_id ORDER BY mt.played_at DESC) AS n
           FROM match_lineup l
           JOIN matches mt ON mt.id = l.match_id AND mt.status = 'played' AND mt.group_id = $1
           LEFT JOIN (
             SELECT match_id, ratee_id, avg(score)::float AS avg, count(*)::int AS count
               FROM match_ratings GROUP BY match_id, ratee_id
           ) r ON r.match_id = l.match_id AND r.ratee_id = l.player_id
       ) x WHERE n <= $2 ORDER BY player_id, n`,
      [groupId, DYNAMIC_WINDOW],
    );
    const recent = new Map();
    for (const r of rows) {
      if (!recent.has(r.player_id)) recent.set(r.player_id, []);
      recent.get(r.player_id).push({ avg: r.avg, count: r.count });
    }
    for (const [id, s] of out) s.effective = effectiveScore(s.base, recent.get(id) ?? []);
    return out;
  }

  // ---------- görünümler ----------

  async function lineupOf(db, matchId) {
    const { rows } = await db.query(
      `SELECT player_id, team, row, idx, score_snapshot, goals FROM match_lineup
        WHERE match_id = $1 ORDER BY team, row, idx`,
      [matchId],
    );
    return rows;
  }

  function lineupToTeams(match, rows) {
    const teams = [
      { name: match.team_a_name, color: match.team_a_color, slots: { gk: [], def: [], att: [] } },
      { name: match.team_b_name, color: match.team_b_color, slots: { gk: [], def: [], att: [] } },
    ];
    for (const r of rows) teams[r.team].slots[r.row][r.idx] = r.player_id;
    for (const t of teams) for (const row of ROW_IDS) t.slots[row] = t.slots[row].filter(Boolean);
    return teams;
  }

  async function ratingAggregates(db, matchIds) {
    if (!matchIds.length) return new Map();
    const { rows } = await db.query(
      `SELECT match_id, ratee_id, avg(score)::float AS avg, count(*)::int AS count
         FROM match_ratings WHERE match_id = ANY($1::uuid[])
        GROUP BY match_id, ratee_id`,
      [matchIds],
    );
    const out = new Map();
    for (const r of rows) {
      if (!out.has(r.match_id)) out.set(r.match_id, {});
      out.get(r.match_id)[r.ratee_id] = { avg: Math.round(r.avg * 10) / 10, count: r.count };
    }
    return out;
  }

  function matchSummary(match, lineupRows, ratings) {
    const goals = Object.fromEntries(lineupRows.map((l) => [l.player_id, l.goals]));
    return {
      id: match.id,
      startsAt: ms(match.starts_at),
      place: match.place,
      status: match.status,
      teams: [
        { name: match.team_a_name, color: match.team_a_color },
        { name: match.team_b_name, color: match.team_b_color },
      ],
      scoreA: match.score_a,
      scoreB: match.score_b,
      playedAt: ms(match.played_at),
      playerCount: lineupRows.length,
      mvp: match.status === 'played' ? pickMvp(ratings ?? {}, goals) : null,
    };
  }

  async function groupView(db, groupId, userId) {
    const m = await membership(db, groupId, userId);
    const canSeeScores = m.isAdmin;
    const [{ rows: g }, { rows: players }, { rows: members }] = await Promise.all([
      db.query(`SELECT * FROM groups WHERE id = $1`, [groupId]),
      // Hesabın selfiesi her grupta görünür; hesabı olmayan oyuncuya yöneticinin yüklediği.
      db.query(
        `SELECT p.id, p.name, p.score, p.role, p.archived_at, ${PLAYER_PHOTO_SQL}
           FROM players p ${PLAYER_PHOTO_JOINS}
          WHERE p.group_id = $1 ORDER BY lower(p.name)`,
        [groupId, userId],
      ),
      db.query(
        `SELECT m.user_id, m.role, m.player_id, m.joined_at, u.display_name, u.username
           FROM memberships m JOIN users u ON u.id = m.user_id
          WHERE m.group_id = $1 ORDER BY m.joined_at`,
        [groupId],
      ),
    ]);
    const group = g[0];
    const showScores = canSeeScores || group.show_scores;
    const claimedBy = Object.fromEntries(
      members.filter((x) => x.player_id).map((x) => [x.player_id, x.display_name]),
    );
    // Puan gizliyken güncel güç de hesaplanmaz; üyeye hiçbir puan gitmez.
    const scores = showScores ? await scoresOf(db, groupId, group) : new Map();

    const view = {
      id: group.id,
      name: group.name,
      version: group.version,
      showScores: group.show_scores,
      settings: settingsOf(group),
      createdAt: ms(group.created_at),
      me: { userId, role: m.role, isAdmin: m.isAdmin, isOwner: m.isOwner, playerId: m.playerId },
      canSeeScores: showScores,
      players: players
        .filter((p) => !p.archived_at)
        .map((p) => ({
          id: p.id,
          name: p.name,
          role: p.role,
          score: showScores ? (scores.get(p.id)?.effective ?? p.score) : null,
          ...(m.isAdmin ? { baseScore: p.score } : {}),
          photoId: p.photo_id,
          blocked: p.blocked,
          claimedBy: claimedBy[p.id] ?? null,
        })),
      archivedPlayers: players
        .filter((p) => p.archived_at)
        .map((p) => ({ id: p.id, name: p.name, photoId: p.photo_id })),
      members: members.map((x) => ({
        userId: x.user_id,
        displayName: x.display_name,
        username: m.isAdmin ? x.username : undefined,
        role: x.role,
        playerId: x.player_id,
        isOwner: x.user_id === group.owner_id,
        joinedAt: ms(x.joined_at),
      })),
      matches: [],
      schedules: [],
      lastMatch: null,
      pendingRating: null,
    };

    // Açık maçlar: grup bir oyuncu havuzu, farklı günlerde birden çok maç olabilir.
    const [{ rows: open }, { rows: schedules }] = await Promise.all([
      db.query(
        `SELECT * FROM matches WHERE group_id = $1 AND status = 'open'
          ORDER BY starts_at NULLS LAST, created_at`,
        [groupId],
      ),
      db.query(`SELECT * FROM schedules WHERE group_id = $1 ORDER BY weekday, minute`, [groupId]),
    ]);
    view.schedules = schedules.map((s) => ({
      id: s.id,
      weekday: s.weekday,
      minute: s.minute,
      place: s.place,
      capacity: s.capacity,
      active: s.active,
    }));
    if (open.length) {
      const ids = open.map((x) => x.id);
      const [{ rows: att }, { rows: lineups }] = await Promise.all([
        db.query(
          `SELECT match_id, player_id, going, responded_at FROM match_attendance
            WHERE match_id = ANY($1::uuid[]) ORDER BY responded_at`,
          [ids],
        ),
        db.query(
          `SELECT match_id, player_id, team, row, idx, score_snapshot, goals FROM match_lineup
            WHERE match_id = ANY($1::uuid[]) ORDER BY team, row, idx`,
          [ids],
        ),
      ]);
      view.matches = open.map((match) => {
        const lineupRows = lineups.filter((l) => l.match_id === match.id);
        return {
          id: match.id,
          startsAt: ms(match.starts_at),
          place: match.place,
          capacity: match.capacity,
          status: match.status,
          scheduleId: match.schedule_id,
          teams: [
            { name: match.team_a_name, color: match.team_a_color },
            { name: match.team_b_name, color: match.team_b_color },
          ],
          attendance: att
            .filter((a) => a.match_id === match.id)
            .map((a) => ({ playerId: a.player_id, going: a.going, respondedAt: ms(a.responded_at) })),
          lineup: lineupRows.length
            ? { teams: lineupToTeams(match, lineupRows), meta: match.lineup_meta ?? {} }
            : null,
        };
      });
    }

    // Son oynanan maç + bekleyen puanlama
    const { rows: last } = await db.query(
      `SELECT * FROM matches WHERE group_id = $1 AND status = 'played' ORDER BY played_at DESC LIMIT 1`,
      [groupId],
    );
    if (last[0]) {
      const lastRows = await lineupOf(db, last[0].id);
      const ratings = (await ratingAggregates(db, [last[0].id])).get(last[0].id);
      view.lastMatch = matchSummary(last[0], lastRows, ratings);
      const playedInIt = m.playerId && lastRows.some((r) => r.player_id === m.playerId);
      const ratingOpen = Date.now() - ms(last[0].played_at) < RATING_WINDOW_MS;
      if (group.peer_rating && playedInIt && ratingOpen) {
        const { rows: given } = await db.query(
          `SELECT count(*)::int AS n FROM match_ratings WHERE match_id = $1 AND rater_id = $2`,
          [last[0].id, m.playerId],
        );
        const toRate = lastRows.length - 1;
        if (given[0].n < toRate) {
          view.pendingRating = {
            matchId: last[0].id,
            remaining: toRate - given[0].n,
            until: ms(last[0].played_at) + RATING_WINDOW_MS,
          };
        }
      }
    }

    if (m.isAdmin) {
      const [{ rows: invites }, { rows: rules }] = await Promise.all([
        db.query(
          `SELECT i.*, u.display_name AS creator FROM invites i JOIN users u ON u.id = i.created_by
            WHERE i.group_id = $1 AND i.player_id IS NULL ORDER BY i.created_at DESC LIMIT 50`,
          [groupId],
        ),
        db.query(`SELECT id, a, b, kind FROM rules WHERE group_id = $1`, [groupId]),
      ]);
      const { rows: personal } = await db.query(
        `SELECT DISTINCT ON (player_id) player_id, code, expires_at FROM invites
          WHERE group_id = $1 AND player_id IS NOT NULL AND revoked_at IS NULL
            AND expires_at > now() AND (max_uses IS NULL OR uses < max_uses)
          ORDER BY player_id, expires_at DESC`,
        [groupId],
      );
      view.playerInvites = Object.fromEntries(
        personal.map((i) => [i.player_id, { code: i.code, expiresAt: ms(i.expires_at) }]),
      );
      view.invites = invites.map((i) => ({
        code: i.code,
        createdAt: ms(i.created_at),
        expiresAt: ms(i.expires_at),
        maxUses: i.max_uses,
        uses: i.uses,
        createdBy: i.creator,
        status: inviteStatus({ ...i, expires_at: ms(i.expires_at) }),
      }));
      view.rules = rules;
    }
    return view;
  }

  // Konteyner sağlık kontrolü: veritabanına ulaşılabiliyor mu?
  router.get('/api/health', async () => {
    await pool.query('SELECT 1');
    return { ok: true };
  });

  // ---------- kimlik ----------

  router.post('/api/auth/register', async (ctx) => {
    if (!authLimit(`reg:${ctx.ip}`)) throw tooMany();
    const name = username(ctx.body.username);
    const pass = password(ctx.body.password);
    const displayName = publicName(ctx.body.displayName ?? name, { field: 'Görünen ad', max: 30 });
    const result = await tx(pool, async (c) => {
      const { rows: exists } = await c.query(`SELECT 1 FROM users WHERE lower(username) = lower($1)`, [
        name,
      ]);
      if (exists[0]) throw conflict('Bu kullanıcı adı alınmış. Başka bir ad dene.');
      const { rows } = await c.query(
        `INSERT INTO users (username, display_name, pass_hash) VALUES ($1, $2, $3) RETURNING id`,
        [name, displayName, hashPassword(pass)],
      );
      const token = await startSession(c, rows[0].id);
      return { token, user: publicUser({ id: rows[0].id, username: name, displayName }) };
    });
    return [201, result];
  });

  router.post('/api/auth/login', async (ctx) => {
    if (!authLimit(`login:${ctx.ip}`)) throw tooMany();
    const name = String(ctx.body.username ?? '').trim();
    const pass = String(ctx.body.password ?? '');
    const { rows } = await pool.query(
      `SELECT id, username, display_name, pass_hash, photo_id FROM users WHERE lower(username) = lower($1)`,
      [name],
    );
    if (!rows[0] || !verifyPassword(pass, rows[0].pass_hash)) {
      throw unauthorized('Kullanıcı adı ya da şifre hatalı.');
    }
    const token = await startSession(pool, rows[0].id);
    return {
      token,
      user: publicUser({
        id: rows[0].id,
        username: rows[0].username,
        displayName: rows[0].display_name,
        photoId: rows[0].photo_id,
      }),
    };
  });

  router.post('/api/auth/logout', async (ctx) => {
    const user = await currentUser(ctx, { required: false });
    if (user) await pool.query(`DELETE FROM sessions WHERE token_hash = $1`, [hashToken(user.token)]);
    return { ok: true };
  });

  router.get('/api/me', async (ctx) => {
    const user = await currentUser(ctx);
    const { rows } = await pool.query(
      `SELECT g.id, g.name, m.role,
              (SELECT count(*) FROM memberships x WHERE x.group_id = g.id)::int AS member_count,
              (SELECT count(*) FROM matches x WHERE x.group_id = g.id AND x.status = 'open')::int AS open_count,
              (SELECT row_to_json(t) FROM (
                 SELECT starts_at, place FROM matches
                  WHERE group_id = g.id AND status = 'open'
                    AND (starts_at IS NULL OR starts_at > now() - interval '3 hours')
                  ORDER BY starts_at NULLS LAST LIMIT 1
               ) t) AS next_match
         FROM memberships m JOIN groups g ON g.id = m.group_id
        WHERE m.user_id = $1 ORDER BY g.created_at`,
      [user.id],
    );
    return {
      user: publicUser(user),
      groups: rows.map((r) => ({
        id: r.id,
        name: r.name,
        role: r.role,
        memberCount: r.member_count,
        openMatches: r.open_count,
        nextMatch: r.next_match
          ? { startsAt: ms(r.next_match.starts_at), place: r.next_match.place }
          : null,
      })),
    };
  });

  router.patch('/api/me', async (ctx) => {
    const user = await currentUser(ctx);
    const displayName = publicName(ctx.body.displayName, { field: 'Görünen ad', max: 30 });
    await pool.query(`UPDATE users SET display_name = $1 WHERE id = $2`, [displayName, user.id]);
    return { user: publicUser({ ...user, displayName }) };
  });

  // ---------- push bildirimi alacak cihazlar (mobil uygulama) ----------

  router.post('/api/me/devices', async (ctx) => {
    const user = await currentUser(ctx);
    const token = String(ctx.body.token ?? '').trim();
    if (!token || token.length > 4096 || /\s/.test(token)) throw badRequest('Cihaz belirteci geçersiz.');
    const platform = oneOf(ctx.body.platform, DEVICE_PLATFORMS, 'Platform');
    // Aynı telefonda başka hesapla girilirse belirteç yeni hesaba geçer.
    await pool.query(
      `INSERT INTO devices (token, user_id, platform) VALUES ($1, $2, $3)
       ON CONFLICT (token) DO UPDATE SET user_id = $2, platform = $3, last_seen_at = now()`,
      [token, user.id, platform],
    );
    return { ok: true };
  });

  router.delete('/api/me/devices/:token', async (ctx) => {
    const user = await currentUser(ctx);
    await pool.query(`DELETE FROM devices WHERE token = $1 AND user_id = $2`, [ctx.params.token, user.id]);
    return { ok: true };
  });

  // ---------- engelleme (App Store 1.2) ----------
  // Engelleyen, engellediği hesabın fotoğrafını hiçbir grupta görmez (groupView ve maç ayrıntısı
  // fotoğraf kimliğini göndermez). Yalnız engelleyenin görünümü değişir; hub.bump gerekmez,
  // istemci kendi görünümünü yeniden yükler.
  router.put('/api/me/blocks/:userId', async (ctx) => {
    const user = await currentUser(ctx);
    const target = ctx.params.userId;
    if (!isUuid(target)) throw notFound('Kullanıcı bulunamadı.');
    if (target === user.id) throw badRequest('Kendini engelleyemezsin.');
    // Yalnız aynı grupta olduğun birini engelleyebilirsin (kullanıcı kimliği taraması olmasın).
    const { rows } = await pool.query(
      `SELECT 1 FROM memberships a JOIN memberships b ON b.group_id = a.group_id
        WHERE a.user_id = $1 AND b.user_id = $2 LIMIT 1`,
      [user.id, target],
    );
    if (!rows[0]) throw notFound('Kullanıcı bulunamadı.');
    await pool.query(
      `INSERT INTO user_blocks (user_id, blocked_user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [user.id, target],
    );
    return { ok: true };
  });

  router.delete('/api/me/blocks/:userId', async (ctx) => {
    const user = await currentUser(ctx);
    if (isUuid(ctx.params.userId)) {
      await pool.query(`DELETE FROM user_blocks WHERE user_id = $1 AND blocked_user_id = $2`, [
        user.id,
        ctx.params.userId,
      ]);
    }
    return { ok: true };
  });

  // ---------- hesabı silme (App Store kuralı) ----------
  // Kurduğu gruplar: başka üye varsa en eski yöneticiye (yoksa en eski üyeye) devredilir, yoksa grup silinir.
  // Oyuncu kayıtları gruplarda hesapsız oyuncu olarak kalır; maç geçmişi bozulmaz.
  // Oturumlar, cihazlar, üyelikler (CASCADE) ve hesabın fotoğrafı silinir.
  router.delete('/api/me', async (ctx) => {
    const user = await currentUser(ctx);
    if (!authLimit(`delete:${user.id}`)) throw tooMany();
    const { rows } = await pool.query(`SELECT pass_hash FROM users WHERE id = $1`, [user.id]);
    if (!verifyPassword(String(ctx.body.password ?? ''), rows[0].pass_hash)) {
      // 401 değil: istemci 401'i "oturum düştü" sayıp çıkış yapar.
      throw new HttpError(403, 'Şifre yanlış. Hesabını silmek için şu anki şifreni yaz.', 'wrong_password');
    }
    await tx(pool, async (c) => {
      const { rows: owned } = await c.query(`SELECT id FROM groups WHERE owner_id = $1 FOR UPDATE`, [user.id]);
      for (const g of owned) {
        const { rows: next } = await c.query(
          `SELECT user_id FROM memberships WHERE group_id = $1 AND user_id <> $2
            ORDER BY (role = 'admin') DESC, joined_at, user_id LIMIT 1`,
          [g.id, user.id],
        );
        if (next[0]) {
          await c.query(`UPDATE groups SET owner_id = $1 WHERE id = $2`, [next[0].user_id, g.id]);
          await c.query(`UPDATE memberships SET role = 'admin' WHERE group_id = $1 AND user_id = $2`, [
            g.id,
            next[0].user_id,
          ]);
        } else {
          await c.query(`DELETE FROM groups WHERE id = $1`, [g.id]);
        }
      }
      // Açtığı davetler geçerli kalsın: oluşturan olarak grubun (yeni) kurucusu yazılır.
      await c.query(
        `UPDATE invites i SET created_by = g.owner_id FROM groups g
          WHERE g.id = i.group_id AND i.created_by = $1`,
        [user.id],
      );
      const { rows: groups } = await c.query(`SELECT group_id FROM memberships WHERE user_id = $1`, [user.id]);
      await c.query(`DELETE FROM users WHERE id = $1`, [user.id]);
      await dropPhotoIfUnused(c, user.photoId);
      for (const g of groups) await hub.bump(c, g.group_id);
    });
    return { ok: true };
  });

  // ---------- fotoğraflar ----------

  /** Fotoğraf değişince kullanıcının tüm gruplarındaki kartlar tazelensin. */
  async function bumpUserGroups(c, userId) {
    const { rows } = await c.query(`SELECT group_id FROM memberships WHERE user_id = $1`, [userId]);
    for (const r of rows) await hub.bump(c, r.group_id);
  }

  async function storePhoto(c, image, userId) {
    const photo = parsePhoto(image);
    const { rows } = await c.query(
      `INSERT INTO photos (mime, data, created_by) VALUES ($1, $2, $3) RETURNING id`,
      [photo.mime, photo.data, userId],
    );
    return rows[0].id;
  }

  // Eski fotoğrafı artık kimse kullanmıyorsa sil.
  async function dropPhotoIfUnused(c, photoId) {
    if (!photoId) return;
    await c.query(
      `DELETE FROM photos p WHERE p.id = $1
         AND NOT EXISTS (SELECT 1 FROM users WHERE photo_id = p.id)
         AND NOT EXISTS (SELECT 1 FROM players WHERE photo_id = p.id)`,
      [photoId],
    );
  }

  router.put('/api/me/photo', async (ctx) => {
    const user = await currentUser(ctx);
    const photoId = await tx(pool, async (c) => {
      const id = await storePhoto(c, ctx.body.image, user.id);
      await c.query(`UPDATE users SET photo_id = $1 WHERE id = $2`, [id, user.id]);
      await dropPhotoIfUnused(c, user.photoId);
      await bumpUserGroups(c, user.id);
      return id;
    });
    return { user: publicUser({ ...user, photoId }) };
  });

  router.delete('/api/me/photo', async (ctx) => {
    const user = await currentUser(ctx);
    await tx(pool, async (c) => {
      await c.query(`UPDATE users SET photo_id = NULL WHERE id = $1`, [user.id]);
      await dropPhotoIfUnused(c, user.photoId);
      await bumpUserGroups(c, user.id);
    });
    return { user: publicUser({ ...user, photoId: null }) };
  });

  // <img> isteği oturum başlığı taşıyamaz; kimlikler tahmin edilemez uuid ve her yüklemede değişir.
  router.get('/api/photos/:pid', async (ctx) => {
    if (!isUuid(ctx.params.pid)) throw notFound('Fotoğraf bulunamadı.');
    const { rows } = await pool.query(`SELECT mime, data FROM photos WHERE id = $1`, [ctx.params.pid]);
    if (!rows[0]) throw notFound('Fotoğraf bulunamadı.');
    ctx.res.writeHead(200, {
      'content-type': rows[0].mime,
      'content-length': rows[0].data.length,
      'cache-control': 'public, max-age=31536000, immutable',
      'x-content-type-options': 'nosniff',
    });
    ctx.res.end(rows[0].data);
    return null;
  });

  // ---------- grup ----------

  router.post('/api/groups', async (ctx) => {
    const user = await currentUser(ctx);
    const name = publicName(ctx.body.name, { field: 'Grup adı', max: 40 });
    const playing = ctx.body.playing !== false;
    const groupId = await tx(pool, async (c) => {
      const { rows } = await c.query(
        `INSERT INTO groups (name, owner_id) VALUES ($1, $2) RETURNING id`,
        [name, user.id],
      );
      const id = rows[0].id;
      let playerId = null;
      if (playing) {
        const role = ctx.body.role ? oneOf(ctx.body.role, ROLE_IDS, 'Mevki') : 'her';
        const score = ctx.body.score != null ? int(ctx.body.score, { field: 'Puan', min: 1, max: 99 }) : 70;
        const { rows: p } = await c.query(
          `INSERT INTO players (group_id, name, score, role) VALUES ($1, $2, $3, $4) RETURNING id`,
          [id, user.displayName, score, role],
        );
        playerId = p[0].id;
      }
      await c.query(
        `INSERT INTO memberships (group_id, user_id, role, player_id) VALUES ($1, $2, 'admin', $3)`,
        [id, user.id, playerId],
      );
      return id;
    });
    return [201, await groupView(pool, groupId, user.id)];
  });

  router.get('/api/groups/:id', async (ctx) => {
    const user = await currentUser(ctx);
    return groupView(pool, ctx.params.id, user.id);
  });

  router.patch('/api/groups/:id', async (ctx) => {
    const { user, m } = await requireAdmin(ctx);
    const rules = Object.entries(SETTING_COLUMNS).filter(([key]) => ctx.body[key] != null);
    if (rules.length && !m.isOwner) {
      throw forbidden('Maç kurallarını yalnız grubu kuran kişi değiştirebilir.');
    }
    return mutate(ctx, user, async (c) => {
      for (const [key, column] of rules) {
        await c.query(`UPDATE groups SET ${column} = $1 WHERE id = $2`, [Boolean(ctx.body[key]), ctx.params.id]);
      }
      if (ctx.body.name != null) {
        const name = publicName(ctx.body.name, { field: 'Grup adı', max: 40 });
        await c.query(`UPDATE groups SET name = $1 WHERE id = $2`, [name, ctx.params.id]);
      }
      if (ctx.body.showScores != null) {
        await c.query(`UPDATE groups SET show_scores = $1 WHERE id = $2`, [
          Boolean(ctx.body.showScores),
          ctx.params.id,
        ]);
      }
    });
  });

  router.delete('/api/groups/:id', async (ctx) => {
    const { m } = await requireMember(ctx);
    if (!m.isOwner) throw forbidden('Grubu yalnız kuran kişi silebilir.');
    await pool.query(`DELETE FROM groups WHERE id = $1`, [ctx.params.id]);
    return { ok: true };
  });

  router.post('/api/groups/:id/leave', async (ctx) => {
    const { user, m } = await requireMember(ctx);
    if (m.isOwner) {
      throw conflict('Grubu kuran kişi ayrılamaz. Önce grubu sil ya da başka birine devret.');
    }
    await tx(pool, async (c) => {
      await c.query(`DELETE FROM memberships WHERE group_id = $1 AND user_id = $2`, [
        ctx.params.id,
        user.id,
      ]);
      await hub.bump(c, ctx.params.id);
    });
    return { ok: true };
  });

  // Gruptaki oyuncu kaydını sahiplen (ya da yeni kayıt aç).
  router.put('/api/groups/:id/me/player', async (ctx) => {
    const { user, m } = await requireMember(ctx);
    return mutate(ctx, user, async (c) => {
      let playerId = null;
      if (ctx.body.playerId) {
        await playerInGroup(c, ctx.params.id, ctx.body.playerId);
        const { rows } = await c.query(
          `SELECT user_id FROM memberships WHERE player_id = $1 AND user_id <> $2`,
          [ctx.body.playerId, user.id],
        );
        if (rows[0]) throw conflict('Bu oyuncu kaydı başka bir üyeye bağlı.');
        playerId = ctx.body.playerId;
      } else if (ctx.body.create) {
        if (m.playerId) throw conflict('Zaten bir oyuncu kaydın var.');
        const role = oneOf(ctx.body.create.role ?? 'her', ROLE_IDS, 'Mevki');
        const { rows } = await c.query(
          `INSERT INTO players (group_id, name, score, role) VALUES ($1, $2, 60, $3) RETURNING id`,
          [ctx.params.id, user.displayName, role],
        );
        playerId = rows[0].id;
      }
      await c.query(`UPDATE memberships SET player_id = $1 WHERE group_id = $2 AND user_id = $3`, [
        playerId,
        ctx.params.id,
        user.id,
      ]);
    });
  });

  // ---------- üyeler ----------

  router.patch('/api/groups/:id/members/:uid', async (ctx) => {
    const { user } = await requireAdmin(ctx);
    const role = oneOf(ctx.body.role, ['admin', 'member'], 'Rol');
    const target = await membership(pool, ctx.params.id, uuid(ctx.params.uid));
    if (target.isOwner) throw conflict('Grubu kuran kişinin yetkisi değiştirilemez.');
    return mutate(ctx, user, (c) =>
      c.query(`UPDATE memberships SET role = $1 WHERE group_id = $2 AND user_id = $3`, [
        role,
        ctx.params.id,
        ctx.params.uid,
      ]),
    );
  });

  router.delete('/api/groups/:id/members/:uid', async (ctx) => {
    const { user } = await requireAdmin(ctx);
    if (ctx.params.uid === user.id) throw badRequest('Kendini çıkarmak için gruptan ayrıl.');
    const target = await membership(pool, ctx.params.id, uuid(ctx.params.uid));
    if (target.isOwner) throw conflict('Grubu kuran kişi çıkarılamaz.');
    return mutate(ctx, user, (c) =>
      c.query(`DELETE FROM memberships WHERE group_id = $1 AND user_id = $2`, [
        ctx.params.id,
        ctx.params.uid,
      ]),
    );
  });

  // ---------- oyuncular ----------

  function playerFields(body, { partial = false } = {}) {
    const out = {};
    if (!partial || body.name != null) out.name = publicName(body.name, { field: 'Oyuncu adı', max: 30 });
    if (!partial || body.score != null) out.score = int(body.score, { field: 'Puan', min: 1, max: 99 });
    if (!partial || body.role != null) out.role = oneOf(body.role, ROLE_IDS, 'Mevki');
    return out;
  }

  router.post('/api/groups/:id/players', async (ctx) => {
    const { user } = await requireAdmin(ctx);
    const p = playerFields(ctx.body);
    return mutate(ctx, user, async (c) => {
      const { rows } = await c.query(
        `INSERT INTO players (group_id, name, score, role) VALUES ($1, $2, $3, $4) RETURNING id`,
        [ctx.params.id, p.name, p.score, p.role],
      );
      if (ctx.body.attendMatchId) {
        const match = await matchInGroup(c, ctx.params.id, ctx.body.attendMatchId);
        if (match.status !== 'open') throw conflict('Bu maçın katılımı kapandı.');
        await c.query(`INSERT INTO match_attendance (match_id, player_id, going) VALUES ($1, $2, true)`, [
          match.id,
          rows[0].id,
        ]);
      }
    });
  });

  // Hesabı olmayan oyuncuya özel davet bağlantısı. Açan kişi bu kayıtla eşleşir, sıfırdan başlamaz.
  // Hâlâ geçerli bir bağlantı varsa yenisi açılmaz, aynısı döner.
  router.post('/api/groups/:id/players/:pid/invite', async (ctx) => {
    const { user } = await requireAdmin(ctx);
    let out;
    const view = await mutate(ctx, user, async (c) => {
      await playerInGroup(c, ctx.params.id, ctx.params.pid);
      const { rows: owner } = await c.query(`SELECT 1 FROM memberships WHERE player_id = $1`, [ctx.params.pid]);
      if (owner[0]) throw conflict('Bu oyuncu zaten bir hesaba bağlı; davet gerekmez.');
      const { rows: live } = await c.query(
        `SELECT code, expires_at FROM invites
          WHERE player_id = $1 AND revoked_at IS NULL AND expires_at > now() + interval '1 day'
            AND (max_uses IS NULL OR uses < max_uses)
          ORDER BY expires_at DESC LIMIT 1`,
        [ctx.params.pid],
      );
      if (live[0]) {
        out = { code: live[0].code, expiresAt: ms(live[0].expires_at) };
        return;
      }
      const expiresAt = new Date(Date.now() + PLAYER_INVITE_TTL_MS);
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const code = newInviteCode();
        const { rowCount } = await c.query(
          `INSERT INTO invites (code, group_id, created_by, expires_at, max_uses, player_id)
           VALUES ($1, $2, $3, $4, 1, $5) ON CONFLICT (code) DO NOTHING`,
          [code, ctx.params.id, user.id, expiresAt, ctx.params.pid],
        );
        if (rowCount) {
          out = { code, expiresAt: expiresAt.getTime() };
          return;
        }
      }
      throw new HttpError(500, 'Davet bağlantısı üretilemedi, tekrar dene.');
    });
    return [201, { ...out, group: view }];
  });

  router.patch('/api/groups/:id/players/:pid', async (ctx) => {
    const { user } = await requireAdmin(ctx);
    const p = playerFields(ctx.body, { partial: true });
    return mutate(ctx, user, async (c) => {
      await playerInGroup(c, ctx.params.id, ctx.params.pid);
      const sets = Object.keys(p).map((k, i) => `${k} = $${i + 3}`);
      if (!sets.length) return;
      await c.query(`UPDATE players SET ${sets.join(', ')} WHERE id = $1 AND group_id = $2`, [
        ctx.params.pid,
        ctx.params.id,
        ...Object.values(p),
      ]);
    });
  });

  // Silme = arşivleme. Geçmiş maçlarda adı görünmeye devam eder.
  router.delete('/api/groups/:id/players/:pid', async (ctx) => {
    const { user } = await requireAdmin(ctx);
    return mutate(ctx, user, async (c) => {
      await playerInGroup(c, ctx.params.id, ctx.params.pid);
      await c.query(`UPDATE players SET archived_at = now() WHERE id = $1`, [ctx.params.pid]);
      await c.query(`UPDATE memberships SET player_id = NULL WHERE player_id = $1`, [ctx.params.pid]);
      await c.query(`DELETE FROM rules WHERE a = $1 OR b = $1`, [ctx.params.pid]);
      await c.query(
        `DELETE FROM match_attendance WHERE player_id = $1
           AND match_id IN (SELECT id FROM matches WHERE group_id = $2 AND status = 'open')`,
        [ctx.params.pid, ctx.params.id],
      );
      await c.query(
        `DELETE FROM match_lineup WHERE player_id = $1
           AND match_id IN (SELECT id FROM matches WHERE group_id = $2 AND status = 'open')`,
        [ctx.params.pid, ctx.params.id],
      );
    });
  });

  // Hesabı olmayan oyuncunun fotoğrafı (hesabı varsa kendi selfiesi öncelikli gösterilir).
  router.put('/api/groups/:id/players/:pid/photo', async (ctx) => {
    const { user } = await requireAdmin(ctx);
    return mutate(ctx, user, async (c) => {
      await playerInGroup(c, ctx.params.id, ctx.params.pid);
      const { rows } = await c.query(`SELECT photo_id FROM players WHERE id = $1`, [ctx.params.pid]);
      const id = await storePhoto(c, ctx.body.image, user.id);
      await c.query(`UPDATE players SET photo_id = $1 WHERE id = $2`, [id, ctx.params.pid]);
      await dropPhotoIfUnused(c, rows[0].photo_id);
    });
  });

  router.delete('/api/groups/:id/players/:pid/photo', async (ctx) => {
    const { user } = await requireAdmin(ctx);
    return mutate(ctx, user, async (c) => {
      await playerInGroup(c, ctx.params.id, ctx.params.pid);
      const { rows } = await c.query(`SELECT photo_id FROM players WHERE id = $1`, [ctx.params.pid]);
      await c.query(`UPDATE players SET photo_id = NULL WHERE id = $1`, [ctx.params.pid]);
      await dropPhotoIfUnused(c, rows[0].photo_id);
    });
  });

  // ---------- şikâyet (App Store 1.2) ----------
  // Grup görünümünü değiştirmez: mutate()/hub.bump yok, başkaları şikâyet edildiğini görmesin.
  // Aynı kişi aynı oyuncuyu 24 saatte bir kez şikâyet eder; tekrarı sessizce "alındı" döner.
  router.post('/api/groups/:id/players/:pid/report', async (ctx) => {
    const { user, m } = await requireMember(ctx);
    const reason = oneOf(ctx.body.reason, REPORT_REASONS, 'Şikâyet nedeni');
    const note = String(ctx.body.note ?? '')
      .replace(/\s+/g, ' ')
      .trim();
    if (note.length > 300) throw badRequest('Not en fazla 300 karakter olabilir.');
    await playerInGroup(pool, ctx.params.id, ctx.params.pid);
    if (m.playerId === ctx.params.pid) throw badRequest('Kendini şikâyet edemezsin.');
    const created = await tx(pool, async (c) => {
      // Aynı anda gelen iki istek çift kayıt açmasın.
      await c.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`report:${user.id}:${ctx.params.pid}`]);
      const { rows } = await c.query(
        `SELECT count(*)::int AS n,
                count(*) FILTER (WHERE player_id = $2)::int AS same
           FROM reports WHERE reporter_user_id = $1 AND created_at > $3`,
        [user.id, ctx.params.pid, new Date(Date.now() - REPORT_COOLDOWN_MS)],
      );
      if (rows[0].same > 0) return null;
      if (rows[0].n >= MAX_REPORTS_PER_DAY) throw tooMany();
      const { rows: inserted } = await c.query(
        `INSERT INTO reports (group_id, player_id, reported_user_id, reporter_user_id, reason, note)
         VALUES ($1, $2, (SELECT user_id FROM memberships WHERE player_id = $2 LIMIT 1), $3, $4, $5)
         RETURNING id, reported_user_id`,
        [ctx.params.id, ctx.params.pid, user.id, reason, note],
      );
      return inserted[0];
    });
    if (created) {
      // Kişisel metin yazılmaz; yalnız kimlikler. İnceleme `reports` tablosundan yapılır.
      console.warn(
        `report: id=${created.id} group=${ctx.params.id} player=${ctx.params.pid} ` +
          `reportedUser=${created.reported_user_id ?? '-'} reporter=${user.id} reason=${reason}`,
      );
    }
    return { ok: true };
  });

  // ---------- kurallar ----------

  router.post('/api/groups/:id/rules', async (ctx) => {
    const { user } = await requireAdmin(ctx);
    const kind = oneOf(ctx.body.kind, ['together', 'apart'], 'Kural');
    if (ctx.body.a === ctx.body.b) throw badRequest('İki farklı oyuncu seç.');
    return mutate(ctx, user, async (c) => {
      await playerInGroup(c, ctx.params.id, ctx.body.a);
      await playerInGroup(c, ctx.params.id, ctx.body.b);
      await c.query(
        `INSERT INTO rules (group_id, a, b, kind) VALUES ($1, $2, $3, $4)
         ON CONFLICT (group_id, least(a, b), greatest(a, b)) DO UPDATE SET kind = EXCLUDED.kind`,
        [ctx.params.id, ctx.body.a, ctx.body.b, kind],
      );
    });
  });

  router.delete('/api/groups/:id/rules/:rid', async (ctx) => {
    const { user } = await requireAdmin(ctx);
    return mutate(ctx, user, (c) =>
      c.query(`DELETE FROM rules WHERE id = $1 AND group_id = $2`, [uuid(ctx.params.rid), ctx.params.id]),
    );
  });

  // ---------- davetler ----------

  router.post('/api/groups/:id/invites', async (ctx) => {
    const { user } = await requireAdmin(ctx);
    const parsed = parseInviteRequest(ctx.body);
    if (!parsed.ok) throw badRequest(parsed.error);
    let code;
    const view = await mutate(ctx, user, async (c) => {
      for (let attempt = 0; attempt < 5; attempt += 1) {
        code = newInviteCode();
        const { rowCount } = await c.query(
          `INSERT INTO invites (code, group_id, created_by, expires_at, max_uses)
           VALUES ($1, $2, $3, $4, $5) ON CONFLICT (code) DO NOTHING`,
          [code, ctx.params.id, user.id, new Date(parsed.expiresAt), parsed.maxUses],
        );
        if (rowCount) return;
      }
      throw new HttpError(500, 'Davet kodu üretilemedi, tekrar dene.');
    });
    return [201, { code, group: view }];
  });

  router.delete('/api/groups/:id/invites/:code', async (ctx) => {
    const { user } = await requireAdmin(ctx);
    return mutate(ctx, user, (c) =>
      c.query(
        `UPDATE invites SET revoked_at = now() WHERE code = $1 AND group_id = $2 AND revoked_at IS NULL`,
        [normalizeInviteCode(ctx.params.code), ctx.params.id],
      ),
    );
  });

  // Giriş yapmadan da önizlenebilir: "X grubuna davet edildin".
  router.get('/api/invites/:code', async (ctx) => {
    if (!inviteLimit(`inv:${ctx.ip}`)) throw tooMany();
    const code = normalizeInviteCode(ctx.params.code);
    const { rows } = await pool.query(
      `SELECT i.*, g.name AS group_name,
              (SELECT count(*) FROM memberships m WHERE m.group_id = g.id)::int AS member_count,
              p.name AS player_name, p.role AS player_role, p.photo_id AS player_photo_id,
              (p.archived_at IS NOT NULL
                 OR EXISTS (SELECT 1 FROM memberships m WHERE m.player_id = p.id)) AS player_taken
         FROM invites i JOIN groups g ON g.id = i.group_id
         LEFT JOIN players p ON p.id = i.player_id
        WHERE i.code = $1`,
      [code],
    );
    if (!rows[0]) throw notFound(STATUS_MESSAGES.not_found);
    const inv = rows[0];
    const status =
      inv.player_id && inv.player_taken ? 'claimed' : inviteStatus({ ...inv, expires_at: ms(inv.expires_at) });
    const out = {
      code,
      status,
      message: STATUS_MESSAGES[status] ?? null,
      expiresAt: ms(inv.expires_at),
      group: { name: inv.group_name, memberCount: inv.member_count },
      alreadyMember: false,
      unclaimedPlayers: [],
      player: inv.player_id
        ? { id: inv.player_id, name: inv.player_name, role: inv.player_role, photoId: inv.player_photo_id }
        : null,
    };
    const user = await currentUser(ctx, { required: false });
    if (user && status === 'active') {
      const { rows: mem } = await pool.query(
        `SELECT 1 FROM memberships WHERE group_id = $1 AND user_id = $2`,
        [inv.group_id, user.id],
      );
      out.alreadyMember = Boolean(mem[0]);
      // Oyuncuya özel bağlantıda üye olsa da kayıt bağlanabilir: grup ekranına atlamasın.
      if (out.alreadyMember && !inv.player_id) out.groupId = inv.group_id;
      const { rows: free } = await pool.query(
        `SELECT p.id, p.name, p.role FROM players p
          WHERE p.group_id = $1 AND p.archived_at IS NULL
            AND NOT EXISTS (SELECT 1 FROM memberships m WHERE m.player_id = p.id)
          ORDER BY lower(p.name)`,
        [inv.group_id],
      );
      out.unclaimedPlayers = free;
    }
    return out;
  });

  router.post('/api/invites/:code/join', async (ctx) => {
    if (!inviteLimit(`join:${ctx.ip}`)) throw tooMany();
    const user = await currentUser(ctx);
    const code = normalizeInviteCode(ctx.params.code);
    const groupId = await tx(pool, async (c) => {
      const { rows } = await c.query(`SELECT * FROM invites WHERE code = $1 FOR UPDATE`, [code]);
      if (!rows[0]) throw notFound(STATUS_MESSAGES.not_found);
      const inv = rows[0];
      const { rows: mem } = await c.query(
        `SELECT player_id FROM memberships WHERE group_id = $1 AND user_id = $2`,
        [inv.group_id, user.id],
      );
      if (inv.player_id) return claimPersonal(c, inv, user, mem[0]);
      if (mem[0]) return inv.group_id; // zaten üye: kod hakkı harcanmaz
      const status = inviteStatus({ ...inv, expires_at: ms(inv.expires_at) });
      if (status !== 'active') throw new HttpError(410, STATUS_MESSAGES[status], status);

      let playerId = null;
      if (ctx.body.playerId) {
        await playerInGroup(c, inv.group_id, ctx.body.playerId);
        const { rows: taken } = await c.query(`SELECT 1 FROM memberships WHERE player_id = $1`, [
          ctx.body.playerId,
        ]);
        if (taken[0]) throw conflict('Bu oyuncu kaydı başka bir üyeye bağlı. Listeden başka birini seç.');
        playerId = ctx.body.playerId;
      } else if (ctx.body.role) {
        const role = oneOf(ctx.body.role, ROLE_IDS, 'Mevki');
        const { rows: p } = await c.query(
          `INSERT INTO players (group_id, name, score, role) VALUES ($1, $2, 60, $3) RETURNING id`,
          [inv.group_id, user.displayName, role],
        );
        playerId = p[0].id;
      }
      await c.query(
        `INSERT INTO memberships (group_id, user_id, role, player_id) VALUES ($1, $2, 'member', $3)`,
        [inv.group_id, user.id, playerId],
      );
      await c.query(`UPDATE invites SET uses = uses + 1 WHERE code = $1`, [code]);
      await hub.bump(c, inv.group_id);
      return inv.group_id;
    });
    return { groupId };
  });

  /** Oyuncuya özel bağlantıyla katılım: hesabı bağlantının oyuncu kaydıyla eşleştirir. */
  async function claimPersonal(c, inv, user, membershipRow) {
    if (membershipRow?.player_id === inv.player_id) return inv.group_id;
    if (membershipRow?.player_id) {
      throw conflict('Bu grupta zaten başka bir oyuncu kaydın var. Yöneticiden kayıtları birleştirmesini iste.');
    }
    await playerInGroup(c, inv.group_id, inv.player_id).catch(() => {
      throw new HttpError(410, STATUS_MESSAGES.claimed, 'claimed');
    });
    const { rows: taken } = await c.query(`SELECT 1 FROM memberships WHERE player_id = $1`, [inv.player_id]);
    if (taken[0]) throw new HttpError(410, STATUS_MESSAGES.claimed, 'claimed');
    const status = inviteStatus({ ...inv, expires_at: ms(inv.expires_at) });
    if (status !== 'active') throw new HttpError(410, STATUS_MESSAGES[status], status);
    if (membershipRow) {
      await c.query(`UPDATE memberships SET player_id = $1 WHERE group_id = $2 AND user_id = $3`, [
        inv.player_id,
        inv.group_id,
        user.id,
      ]);
    } else {
      await c.query(
        `INSERT INTO memberships (group_id, user_id, role, player_id) VALUES ($1, $2, 'member', $3)`,
        [inv.group_id, user.id, inv.player_id],
      );
    }
    await c.query(`UPDATE invites SET uses = uses + 1 WHERE code = $1`, [inv.code]);
    await hub.bump(c, inv.group_id);
    return inv.group_id;
  }

  // ---------- maçlar ----------

  function matchFields(body, { partial }) {
    const out = {};
    if (!partial || body.startsAt !== undefined) out.starts_at = optionalDate(body.startsAt, 'Maç zamanı');
    if (!partial || body.place !== undefined) out.place = optionalPublicName(body.place, { field: 'Saha', max: 60 });
    if (!partial || body.capacity !== undefined) {
      out.capacity = int(body.capacity ?? 14, { field: 'Kontenjan', min: 4, max: 30 });
    }
    if (Array.isArray(body.teams)) {
      body.teams.slice(0, 2).forEach((t, i) => {
        const side = i === 0 ? 'a' : 'b';
        if (t?.name != null) out[`team_${side}_name`] = publicName(t.name, { field: 'Takım adı', max: 24 });
        if (t?.color != null) out[`team_${side}_color`] = oneOf(t.color, COLOR_IDS, 'Takım rengi');
      });
    }
    return out;
  }

  router.post('/api/groups/:id/matches', async (ctx) => {
    const { user } = await requireAdmin(ctx);
    const f = matchFields(ctx.body, { partial: false });
    return [
      201,
      await mutate(ctx, user, async (c) => {
        const { rows } = await c.query(
          `SELECT count(*)::int AS n FROM matches WHERE group_id = $1 AND status = 'open'`,
          [ctx.params.id],
        );
        if (rows[0].n >= MAX_OPEN_MATCHES) {
          throw conflict(`Aynı anda en fazla ${MAX_OPEN_MATCHES} açık maç olabilir. Oynananların sonucunu gir ya da iptal et.`);
        }
        const v = { ...(await teamBase(c, ctx.params.id)), ...f };
        await c.query(
          `INSERT INTO matches (group_id, starts_at, place, capacity,
                                team_a_name, team_a_color, team_b_name, team_b_color)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [
            ctx.params.id,
            v.starts_at,
            v.place,
            v.capacity,
            v.team_a_name,
            v.team_a_color,
            v.team_b_name,
            v.team_b_color,
          ],
        );
      }),
    ];
  });

  // ---------- düzenli maçlar ----------

  /** { startsAt } verilirse gün ve saat ondan çıkarılır; yoksa { weekday, minute }. */
  function scheduleFields(body, { partial }) {
    const out = {};
    if (body.startsAt != null) {
      const d = optionalDate(body.startsAt, 'Maç zamanı');
      Object.assign(out, weeklyPartsOf(d.getTime()));
    } else {
      if (!partial || body.weekday !== undefined) out.weekday = int(body.weekday, { field: 'Gün', min: 0, max: 6 });
      if (!partial || body.minute !== undefined) out.minute = int(body.minute, { field: 'Saat', min: 0, max: 1439 });
    }
    if (!partial || body.place !== undefined) out.place = optionalPublicName(body.place, { field: 'Saha', max: 60 });
    if (!partial || body.capacity !== undefined) {
      out.capacity = int(body.capacity ?? 14, { field: 'Kontenjan', min: 4, max: 30 });
    }
    if (body.active !== undefined) out.active = Boolean(body.active);
    return out;
  }

  async function scheduleInGroup(db, groupId, sid) {
    if (!isUuid(sid)) throw notFound('Düzenli maç bulunamadı.');
    const { rows } = await db.query(`SELECT * FROM schedules WHERE id = $1 AND group_id = $2`, [sid, groupId]);
    if (!rows[0]) throw notFound('Düzenli maç bulunamadı.');
    return rows[0];
  }

  router.post('/api/groups/:id/schedules', async (ctx) => {
    const { user } = await requireAdmin(ctx);
    const f = scheduleFields(ctx.body, { partial: false });
    return [
      201,
      await mutate(ctx, user, async (c) => {
        const { rows: n } = await c.query(`SELECT count(*)::int AS n FROM schedules WHERE group_id = $1`, [
          ctx.params.id,
        ]);
        if (n[0].n >= MAX_SCHEDULES) throw conflict(`Bir grupta en fazla ${MAX_SCHEDULES} düzenli maç olabilir.`);
        const { rows } = await c.query(
          `INSERT INTO schedules (group_id, weekday, minute, place, capacity)
           VALUES ($1, $2, $3, $4, $5) RETURNING *`,
          [ctx.params.id, f.weekday, f.minute, f.place, f.capacity],
        );
        await materialize(c, rows[0]); // bu haftanın maçı hemen açılsın
      }),
    ];
  });

  router.patch('/api/groups/:id/schedules/:sid', async (ctx) => {
    const { user } = await requireAdmin(ctx);
    const f = scheduleFields(ctx.body, { partial: true });
    return mutate(ctx, user, async (c) => {
      const s = await scheduleInGroup(c, ctx.params.id, ctx.params.sid);
      const keys = Object.keys(f);
      if (!keys.length) return;
      const { rows } = await c.query(
        `UPDATE schedules SET ${keys.map((k, i) => `${k} = $${i + 2}`).join(', ')} WHERE id = $1 RETURNING *`,
        [s.id, ...Object.values(f)],
      );
      const timeChanged = rows[0].weekday !== s.weekday || rows[0].minute !== s.minute;
      // Eski saatteki, henüz kimsenin cevap vermediği oturum kalkar; yenisi açılır.
      if (timeChanged || !rows[0].active) await dropUntouchedFuture(c, s.id);
      if (!timeChanged) {
        // Saha ve kontenjan değişikliği açık oturumlara da yansısın.
        await c.query(
          `UPDATE matches SET place = $2, capacity = $3
            WHERE schedule_id = $1 AND status = 'open' AND starts_at > now()`,
          [s.id, rows[0].place, rows[0].capacity],
        );
      }
      await materialize(c, rows[0]);
    });
  });

  router.delete('/api/groups/:id/schedules/:sid', async (ctx) => {
    const { user } = await requireAdmin(ctx);
    return mutate(ctx, user, async (c) => {
      const s = await scheduleInGroup(c, ctx.params.id, ctx.params.sid);
      await dropUntouchedFuture(c, s.id);
      await c.query(`DELETE FROM schedules WHERE id = $1`, [s.id]);
    });
  });

  router.patch('/api/groups/:id/matches/:mid', async (ctx) => {
    const { user } = await requireAdmin(ctx);
    const f = matchFields(ctx.body, { partial: true });
    return mutate(ctx, user, async (c) => {
      const match = await matchInGroup(c, ctx.params.id, ctx.params.mid);
      if (match.status === 'cancelled') throw conflict('İptal edilmiş maç değiştirilemez.');
      const keys = Object.keys(f);
      if (!keys.length) return;
      await c.query(
        `UPDATE matches SET ${keys.map((k, i) => `${k} = $${i + 2}`).join(', ')} WHERE id = $1`,
        [match.id, ...Object.values(f)],
      );
    });
  });

  router.post('/api/groups/:id/matches/:mid/cancel', async (ctx) => {
    const { user } = await requireAdmin(ctx);
    return mutate(ctx, user, async (c) => {
      const match = await matchInGroup(c, ctx.params.id, ctx.params.mid);
      if (match.status !== 'open') throw conflict('Yalnız açık maç iptal edilebilir.');
      await c.query(`UPDATE matches SET status = 'cancelled' WHERE id = $1`, [match.id]);
    });
  });

  router.put('/api/groups/:id/matches/:mid/attendance/:pid', async (ctx) => {
    const { user, m } = await requireMember(ctx);
    if (!m.isAdmin && m.playerId !== ctx.params.pid) {
      throw forbidden('Yalnız kendi katılımını değiştirebilirsin.');
    }
    return mutate(ctx, user, async (c) => {
      const match = await matchInGroup(c, ctx.params.id, ctx.params.mid);
      if (match.status !== 'open') throw conflict('Bu maçın katılımı kapandı.');
      await playerInGroup(c, ctx.params.id, ctx.params.pid);
      const going = ctx.body.going;
      if (going === null || going === undefined) {
        await c.query(`DELETE FROM match_attendance WHERE match_id = $1 AND player_id = $2`, [
          match.id,
          ctx.params.pid,
        ]);
        return;
      }
      // Fikir değiştirmeyen sırasını korur; "gelemiyorum"dan "geliyorum"a dönen sona yazılır.
      await c.query(
        `INSERT INTO match_attendance (match_id, player_id, going) VALUES ($1, $2, $3)
         ON CONFLICT (match_id, player_id) DO UPDATE
           SET going = EXCLUDED.going,
               responded_at = CASE WHEN match_attendance.going = EXCLUDED.going
                                   THEN match_attendance.responded_at ELSE now() END`,
        [match.id, ctx.params.pid, Boolean(going)],
      );
    });
  });

  // Yedekteki oyuncuyu kadroya al, seçilen kadro oyuncusunu yedeğe geçir: "geliyorum" sıraları takas edilir.
  // Takımlar kurulmuşsa gelen oyuncu gidenin yerine (aynı takım ve mevki) oturur.
  router.post('/api/groups/:id/matches/:mid/attendance/swap', async (ctx) => {
    const { user } = await requireAdmin(ctx);
    const incoming = ctx.body.in;
    const outgoing = ctx.body.out;
    if (!isUuid(incoming) || !isUuid(outgoing) || incoming === outgoing) {
      throw badRequest('Kadroya girecek ve yedeğe geçecek iki farklı oyuncu seç.');
    }
    return mutate(ctx, user, async (c) => {
      const match = await matchInGroup(c, ctx.params.id, ctx.params.mid);
      if (match.status !== 'open') throw conflict('Bu maçın katılımı kapandı.');
      const { rows } = await c.query(
        `SELECT player_id, responded_at FROM match_attendance
          WHERE match_id = $1 AND going AND player_id = ANY($2::uuid[]) FOR UPDATE`,
        [match.id, [incoming, outgoing]],
      );
      const at = Object.fromEntries(rows.map((r) => [r.player_id, r.responded_at]));
      if (!at[incoming] || !at[outgoing]) throw badRequest('İki oyuncu da bu maça "geliyorum" demiş olmalı.');
      await c.query(
        `UPDATE match_attendance SET responded_at = CASE player_id WHEN $2::uuid THEN $4::timestamptz ELSE $5::timestamptz END
          WHERE match_id = $1 AND player_id IN ($2, $3)`,
        [match.id, incoming, outgoing, at[outgoing], at[incoming]],
      );
      const incomingScore = (await scoresOf(c, ctx.params.id)).get(incoming)?.effective ?? null;
      await c.query(
        `UPDATE match_lineup SET player_id = $2, score_snapshot = COALESCE($4, (SELECT score FROM players WHERE id = $2))
          WHERE match_id = $1 AND player_id = $3
            AND NOT EXISTS (SELECT 1 FROM match_lineup WHERE match_id = $1 AND player_id = $2)`,
        [match.id, incoming, outgoing, incomingScore],
      );
    });
  });

  router.put('/api/groups/:id/matches/:mid/lineup', async (ctx) => {
    const { user } = await requireAdmin(ctx);
    return mutate(ctx, user, async (c) => {
      const match = await matchInGroup(c, ctx.params.id, ctx.params.mid);
      if (match.status !== 'open') throw conflict('Oynanmış ya da iptal edilmiş maçın kadrosu değiştirilemez.');
      await c.query(`DELETE FROM match_lineup WHERE match_id = $1`, [match.id]);
      const lineup = ctx.body.lineup;
      if (!lineup) {
        await c.query(`UPDATE matches SET lineup_meta = NULL WHERE id = $1`, [match.id]);
        return;
      }
      if (!Array.isArray(lineup.teams) || lineup.teams.length !== 2) {
        throw badRequest('Kadro iki takımdan oluşmalı.');
      }
      const { rows: players } = await c.query(
        `SELECT id FROM players WHERE group_id = $1 AND archived_at IS NULL`,
        [ctx.params.id],
      );
      // Kadrodaki puan, o günkü güncel güç (dinamik güç açıksa arkadaş puanlarıyla).
      const scores = await scoresOf(c, ctx.params.id);
      const scoreOf = Object.fromEntries(players.map((p) => [p.id, scores.get(p.id).effective]));
      const seen = new Set();
      const values = [];
      lineup.teams.forEach((team, t) => {
        for (const row of ROW_IDS) {
          const ids = team?.slots?.[row] ?? [];
          if (!Array.isArray(ids) || ids.length > 15) throw badRequest('Kadro geçersiz.');
          ids.forEach((pid, idx) => {
            if (!(pid in scoreOf)) throw badRequest('Kadroda bu gruba ait olmayan bir oyuncu var.');
            if (seen.has(pid)) throw badRequest('Bir oyuncu kadroda iki kez yer alamaz.');
            seen.add(pid);
            values.push([match.id, pid, t, row, idx, scoreOf[pid]]);
          });
        }
      });
      for (const v of values) {
        await c.query(
          `INSERT INTO match_lineup (match_id, player_id, team, row, idx, score_snapshot)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          v,
        );
      }
      const meta = lineup.meta ?? {};
      await c.query(`UPDATE matches SET lineup_meta = $2 WHERE id = $1`, [
        match.id,
        JSON.stringify({
          exact: Boolean(meta.exact),
          scoreDiff: Number(meta.scoreDiff) || 0,
          alternatives: Number(meta.alternatives) || 0,
          key: typeof meta.key === 'string' ? meta.key.slice(0, 2400) : '',
          brokenRules: Number(meta.brokenRules) || 0,
          // Elle yapılan takaslarda kura zamanı korunur: sahadaki kartlar yeniden dağıtılmaz.
          drawnAt: meta.keepDraw && Number(meta.drawnAt) ? Number(meta.drawnAt) : Date.now(),
        }),
      ]);
      // Takım adları/renkleri kadroyla birlikte güncellenebilir.
      const f = matchFields({ teams: lineup.teams }, { partial: true });
      const keys = Object.keys(f);
      if (keys.length) {
        await c.query(
          `UPDATE matches SET ${keys.map((k, i) => `${k} = $${i + 2}`).join(', ')} WHERE id = $1`,
          [match.id, ...Object.values(f)],
        );
      }
    });
  });

  router.post('/api/groups/:id/matches/:mid/result', async (ctx) => {
    const { user } = await requireAdmin(ctx);
    const scoreA = int(ctx.body.scoreA, { field: 'Skor', min: 0, max: 99 });
    const scoreB = int(ctx.body.scoreB, { field: 'Skor', min: 0, max: 99 });
    const goals = ctx.body.goals ?? {};
    return mutate(ctx, user, async (c) => {
      const match = await matchInGroup(c, ctx.params.id, ctx.params.mid);
      if (match.status === 'cancelled') throw conflict('İptal edilmiş maça sonuç girilemez.');
      const rows = await lineupOf(c, match.id);
      if (!rows.length) throw conflict('Sonuç girmeden önce takımları kur.');
      const inLineup = new Map(rows.map((r) => [r.player_id, r.team]));
      const goalSum = [0, 0];
      for (const [pid, n] of Object.entries(goals)) {
        if (!inLineup.has(pid)) throw badRequest('Gol atan oyuncu bu maçın kadrosunda değil.');
        const count = int(n, { field: 'Gol sayısı', min: 0, max: 50 });
        goalSum[inLineup.get(pid)] += count;
      }
      if (goalSum[0] > scoreA || goalSum[1] > scoreB) throw badRequest(GOALS_OVER_SCORE);
      await c.query(`UPDATE match_lineup SET goals = 0 WHERE match_id = $1`, [match.id]);
      for (const [pid, n] of Object.entries(goals)) {
        await c.query(`UPDATE match_lineup SET goals = $3 WHERE match_id = $1 AND player_id = $2`, [
          match.id,
          pid,
          Number(n),
        ]);
      }
      await c.query(
        `UPDATE matches SET score_a = $2, score_b = $3, status = 'played',
                played_at = COALESCE(played_at, now()) WHERE id = $1`,
        [match.id, scoreA, scoreB],
      );
    });
  });

  // Oyuncu kendi golünü yazar (grupta "kendi golünü yaz" açıksa, puanlama süresi içinde).
  router.put('/api/groups/:id/matches/:mid/my-goals', async (ctx) => {
    const { user, m } = await requireMember(ctx);
    if (!m.playerId) throw forbidden('Gol yazmak için gruptaki oyuncu kaydını seçmelisin.');
    const goals = int(ctx.body.goals, { field: 'Gol sayısı', min: 0, max: 50 });
    return mutate(ctx, user, async (c) => {
      const { rows: g } = await c.query(`SELECT self_goals FROM groups WHERE id = $1`, [ctx.params.id]);
      if (!g[0].self_goals) {
        throw conflict('Bu grupta golleri yönetici yazıyor. Golün eksikse yöneticiye söyle.');
      }
      const match = await matchInGroup(c, ctx.params.id, ctx.params.mid);
      if (match.status !== 'played') throw conflict('Golünü maç oynandıktan sonra yazabilirsin.');
      if (Date.now() - ms(match.played_at) > RATING_WINDOW_MS) {
        throw conflict('Bu maçın gol yazma süresi doldu (7 gün). Düzeltme için yöneticiye söyle.');
      }
      const rows = await lineupOf(c, match.id);
      const mine = rows.find((r) => r.player_id === m.playerId);
      if (!mine) throw forbidden('Yalnız bu maçın kadrosundakiler gol yazabilir.');
      const teamTotal = rows
        .filter((r) => r.team === mine.team)
        .reduce((s, r) => s + (r.player_id === m.playerId ? goals : r.goals), 0);
      const teamScore = mine.team === 0 ? match.score_a : match.score_b;
      if (teamTotal > teamScore) {
        throw badRequest(
          `${GOALS_OVER_SCORE} Takımın ${teamScore} gol attı, arkadaşların ${teamTotal - goals} gol yazdı.`,
        );
      }
      await c.query(`UPDATE match_lineup SET goals = $3 WHERE match_id = $1 AND player_id = $2`, [
        match.id,
        m.playerId,
        goals,
      ]);
    });
  });

  router.get('/api/groups/:id/matches', async (ctx) => {
    await requireMember(ctx);
    const before = ctx.url.searchParams.get('before');
    const { rows } = await pool.query(
      `SELECT * FROM matches WHERE group_id = $1 AND status = 'played'
         AND ($2::timestamptz IS NULL OR played_at < $2)
       ORDER BY played_at DESC LIMIT 20`,
      [ctx.params.id, before ? new Date(Number(before)) : null],
    );
    const ids = rows.map((r) => r.id);
    const [ratings, { rows: lineups }] = await Promise.all([
      ratingAggregates(pool, ids),
      pool.query(`SELECT * FROM match_lineup WHERE match_id = ANY($1::uuid[])`, [ids]),
    ]);
    return {
      matches: rows.map((m) =>
        matchSummary(
          m,
          lineups.filter((l) => l.match_id === m.id),
          ratings.get(m.id),
        ),
      ),
      hasMore: rows.length === 20,
    };
  });

  router.get('/api/groups/:id/matches/:mid', async (ctx) => {
    const { user, m } = await requireMember(ctx);
    const match = await matchInGroup(pool, ctx.params.id, ctx.params.mid);
    const rows = await lineupOf(pool, match.id);
    const ratings = (await ratingAggregates(pool, [match.id])).get(match.id) ?? {};
    const { rows: names } = await pool.query(
      `SELECT p.id, p.name, p.role, ${PLAYER_PHOTO_SQL}
         FROM players p ${PLAYER_PHOTO_JOINS}
        WHERE p.id = ANY($1::uuid[])`,
      [rows.map((r) => r.player_id), user.id],
    );
    const { rows: group } = await pool.query(`SELECT show_scores, self_goals, peer_rating FROM groups WHERE id = $1`, [
      ctx.params.id,
    ]);
    const showScores = m.isAdmin || group[0].show_scores;
    let myRatings = {};
    const played = m.playerId && rows.some((r) => r.player_id === m.playerId);
    if (played) {
      const { rows: mine } = await pool.query(
        `SELECT ratee_id, score FROM match_ratings WHERE match_id = $1 AND rater_id = $2`,
        [match.id, m.playerId],
      );
      myRatings = Object.fromEntries(mine.map((r) => [r.ratee_id, r.score]));
    }
    const rateUntil = match.played_at ? ms(match.played_at) + RATING_WINDOW_MS : null;
    const afterMatchOpen = Boolean(played && match.status === 'played' && Date.now() < rateUntil);
    return {
      ...matchSummary(match, rows, ratings),
      capacity: match.capacity,
      lineup: { teams: lineupToTeams(match, rows), meta: match.lineup_meta ?? {} },
      players: names.map((p) => ({
        id: p.id,
        name: p.name,
        role: p.role,
        photoId: p.photo_id,
        score: showScores ? rows.find((r) => r.player_id === p.id)?.score_snapshot ?? null : null,
      })),
      goals: Object.fromEntries(rows.filter((r) => r.goals).map((r) => [r.player_id, r.goals])),
      ratings,
      myRatings,
      myPlayerId: m.playerId ?? null,
      peerRating: group[0].peer_rating,
      canRate: Boolean(group[0].peer_rating && afterMatchOpen),
      canSetGoals: Boolean(group[0].self_goals && afterMatchOpen),
      myGoals: played ? (rows.find((r) => r.player_id === m.playerId)?.goals ?? 0) : null,
      rateUntil,
    };
  });

  router.put('/api/groups/:id/matches/:mid/ratings', async (ctx) => {
    const { user, m } = await requireMember(ctx);
    if (!m.playerId) throw forbidden('Puan vermek için gruptaki oyuncu kaydını seçmelisin.');
    const entries = Object.entries(ctx.body.ratings ?? {});
    if (!entries.length) throw badRequest('En az bir oyuncuya puan ver.');
    await tx(pool, async (c) => {
      const { rows: g } = await c.query(`SELECT peer_rating FROM groups WHERE id = $1`, [ctx.params.id]);
      if (!g[0].peer_rating) {
        throw conflict('Bu grupta maç sonrası puanlama kapalı. Açılmasını istiyorsan grubu kurana söyle.');
      }
      const match = await matchInGroup(c, ctx.params.id, ctx.params.mid);
      if (match.status !== 'played') throw conflict('Puanlama maç oynandıktan sonra açılır.');
      if (Date.now() - ms(match.played_at) > RATING_WINDOW_MS) {
        throw conflict('Bu maçın puanlama süresi doldu.');
      }
      const rows = await lineupOf(c, match.id);
      const played = new Set(rows.map((r) => r.player_id));
      if (!played.has(m.playerId)) throw forbidden('Yalnız bu maçta oynayanlar puan verebilir.');
      for (const [pid, score] of entries) {
        if (pid === m.playerId) throw badRequest('Kendine puan veremezsin.');
        if (!played.has(pid)) throw badRequest('Puan verdiğin oyuncu bu maçta oynamadı.');
        const s = int(score, { field: 'Puan', min: 1, max: 10 });
        await c.query(
          `INSERT INTO match_ratings (match_id, rater_id, ratee_id, score) VALUES ($1, $2, $3, $4)
           ON CONFLICT (match_id, rater_id, ratee_id) DO UPDATE SET score = EXCLUDED.score, created_at = now()`,
          [match.id, m.playerId, pid, s],
        );
      }
      await hub.bump(c, ctx.params.id);
    });
    return groupView(pool, ctx.params.id, user.id);
  });

  router.get('/api/groups/:id/stats', async (ctx) => {
    await requireMember(ctx);
    const { rows: matches } = await pool.query(
      `SELECT id, score_a, score_b, played_at FROM matches
        WHERE group_id = $1 AND status = 'played' ORDER BY played_at DESC`,
      [ctx.params.id],
    );
    const ids = matches.map((x) => x.id);
    const [{ rows: lineups }, ratings, { rows: players }] = await Promise.all([
      pool.query(`SELECT match_id, player_id, team, goals FROM match_lineup WHERE match_id = ANY($1::uuid[])`, [
        ids,
      ]),
      ratingAggregates(pool, ids),
      pool.query(`SELECT id, name FROM players WHERE group_id = $1`, [ctx.params.id]),
    ]);
    return computeStats(
      matches.map((x) => ({
        id: x.id,
        playedAt: ms(x.played_at),
        scoreA: x.score_a,
        scoreB: x.score_b,
        lineup: lineups
          .filter((l) => l.match_id === x.id)
          .map((l) => ({ playerId: l.player_id, team: l.team, goals: l.goals })),
        ratings: ratings.get(x.id) ?? {},
      })),
      players,
    );
  });

  // ---------- canlı güncelleme ----------

  router.get('/api/groups/:id/events', async (ctx) => {
    const { user } = await requireMember(ctx);
    const { res, req } = ctx;
    res.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-store',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    });
    res.write(`retry: 3000\n\n`);
    const unsubscribe = hub.subscribe(ctx.params.id, async (version) => {
      // Gruptan çıkarılan kullanıcıya artık olay gönderme.
      const still = await membership(pool, ctx.params.id, user.id).catch(() => null);
      if (!still) {
        res.write(`event: removed\ndata: 1\n\n`);
        res.end();
        return;
      }
      res.write(`event: version\ndata: ${version}\n\n`);
    });
    const ping = setInterval(() => res.write(`: ping\n\n`), 25_000);
    req.on('close', () => {
      clearInterval(ping);
      unsubscribe();
    });
    return null; // yanıt açık kalır
  });
}
