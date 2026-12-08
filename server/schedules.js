// Haftalık tekrarlanan maçlar: "her perşembe 22:00".
// Türkiye 2016'dan beri yaz saati uygulamıyor; İstanbul saati sabit UTC+3.

export const TZ_OFFSET_MS = 3 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;
/** Maç saati geçtikten sonra bu kadar süre "bu haftanın maçı" sayılır; sonra gelecek hafta açılır. */
export const SLOT_GRACE_MS = 3 * 60 * 60 * 1000;

export const WEEKDAYS = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];

const DEFAULT_TEAMS = [
  { name: 'Turuncular', color: 'turuncu' },
  { name: 'Beyazlar', color: 'beyaz' },
];

/**
 * Düzenli maçın sıradaki oturumu (UTC ms). Saati SLOT_GRACE_MS'den daha önce geçmişse gelecek hafta.
 * @param {number} weekday 0 = pazar
 * @param {number} minute gün içindeki dakika (İstanbul saati)
 */
export function nextOccurrence(weekday, minute, now = Date.now()) {
  const local = new Date(now + TZ_OFFSET_MS);
  const diff = (weekday - local.getUTCDay() + 7) % 7;
  const localMidnight = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
  let slot = localMidnight + diff * DAY_MS + minute * 60 * 1000 - TZ_OFFSET_MS;
  if (slot < now - SLOT_GRACE_MS) slot += WEEK_MS;
  return slot;
}

/** Bir zamanın İstanbul'daki gün ve dakikası: düzenli maç formunu doldurmak için. */
export function weeklyPartsOf(ms) {
  const local = new Date(ms + TZ_OFFSET_MS);
  return { weekday: local.getUTCDay(), minute: local.getUTCHours() * 60 + local.getUTCMinutes() };
}

/** Takım adları ve renkleri son oynanan (yoksa son açılan) maçtan devralınır. */
export async function teamBase(db, groupId) {
  const { rows } = await db.query(
    `SELECT team_a_name, team_a_color, team_b_name, team_b_color FROM matches
      WHERE group_id = $1 ORDER BY played_at DESC NULLS LAST, created_at DESC LIMIT 1`,
    [groupId],
  );
  return (
    rows[0] ?? {
      team_a_name: DEFAULT_TEAMS[0].name,
      team_a_color: DEFAULT_TEAMS[0].color,
      team_b_name: DEFAULT_TEAMS[1].name,
      team_b_color: DEFAULT_TEAMS[1].color,
    }
  );
}

/**
 * Düzenli maçın sıradaki oturumunu yoksa oluşturur. Oluşturduysa true.
 * İptal edilen ya da saati değiştirilen oturum yeniden üretilmez (slot_at benzersiz).
 */
export async function materialize(db, schedule, now = Date.now()) {
  if (!schedule.active) return false;
  const slot = new Date(nextOccurrence(schedule.weekday, schedule.minute, now));
  const t = await teamBase(db, schedule.group_id);
  const { rowCount } = await db.query(
    `INSERT INTO matches (group_id, starts_at, place, capacity, team_a_name, team_a_color,
                          team_b_name, team_b_color, schedule_id, slot_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $2)
     ON CONFLICT (schedule_id, slot_at) WHERE schedule_id IS NOT NULL DO NOTHING`,
    [
      schedule.group_id,
      slot,
      schedule.place,
      schedule.capacity,
      t.team_a_name,
      t.team_a_color,
      t.team_b_name,
      t.team_b_color,
      schedule.id,
    ],
  );
  return rowCount > 0;
}

/**
 * Düzenli maçın henüz kimsenin cevap vermediği gelecek oturumlarını siler.
 * Saat/gün değişince ya da düzenli maç kaldırılınca boş kalan eski oturum listede durmasın.
 */
export async function dropUntouchedFuture(db, scheduleId) {
  await db.query(
    `DELETE FROM matches m
      WHERE m.schedule_id = $1 AND m.status = 'open' AND m.starts_at > now()
        AND NOT EXISTS (SELECT 1 FROM match_attendance a WHERE a.match_id = m.id)
        AND NOT EXISTS (SELECT 1 FROM match_lineup l WHERE l.match_id = m.id)`,
    [scheduleId],
  );
}

/** Tüm (ya da tek grubun) etkin düzenli maçları için sıradaki oturumu aç. */
export async function ensureScheduled(pool, hub, { groupId = null, now = Date.now() } = {}) {
  const { rows } = await pool.query(
    `SELECT * FROM schedules WHERE active AND ($1::uuid IS NULL OR group_id = $1)`,
    [groupId],
  );
  let created = 0;
  for (const s of rows) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      if (await materialize(client, s, now)) {
        await hub.bump(client, s.group_id);
        created += 1;
      }
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }
  return created;
}
