import { ROWS } from './constants.js';

// Takım kişi sayısına göre diziliş: 1 kaleci, kalanın yarısı (yukarı yuvarlanmış) defans.
export function formationFor(size) {
  if (size <= 0) return { gk: 0, def: 0, att: 0 };
  const field = size - 1;
  return { gk: 1, def: Math.ceil(field / 2), att: Math.floor(field / 2) };
}

const byScoreDesc = (a, b) => b.score - a.score;

/**
 * Bir takımın oyuncularını kaleci / defans / hücum satırlarına yerleştirir.
 * Önce oyuncunun kendi mevkisi, sonra "her yer" oyuncuları, en son kalanlar.
 * @returns {{ gk: string[], def: string[], att: string[] }} oyuncu id'leri
 */
export function arrangeTeam(players) {
  const f = formationFor(players.length);
  const pool = [...players].sort(byScoreDesc);
  const take = (predicate) => {
    const i = pool.findIndex(predicate);
    return i === -1 ? null : pool.splice(i, 1)[0];
  };

  const gk = [];
  if (f.gk) {
    // Kaleci yoksa: önce en düşük puanlı "her yer", sonra en düşük puanlı oyuncu.
    const keeper =
      take((p) => p.role === 'kaleci') ??
      [...pool].reverse().find((p) => p.role === 'her') ??
      pool[pool.length - 1];
    if (pool.includes(keeper)) pool.splice(pool.indexOf(keeper), 1);
    gk.push(keeper);
  }

  const def = [];
  const att = [];
  const fill = (row, limit, predicate) => {
    while (row.length < limit) {
      const p = take(predicate);
      if (!p) break;
      row.push(p);
    }
  };
  fill(def, f.def, (p) => p.role === 'defans');
  fill(att, f.att, (p) => p.role === 'hucum');
  fill(def, f.def, (p) => p.role === 'her');
  fill(att, f.att, (p) => p.role === 'her');
  fill(def, f.def, () => true);
  fill(att, f.att, () => true);

  const ids = (row) => row.map((p) => p.id);
  return { gk: ids(gk), def: ids(def), att: ids(att) };
}

export function isOffPosition(player, row) {
  if (!player) return false;
  if (row === 'gk') return player.role !== 'kaleci';
  if (player.role === 'kaleci') return true;
  if (row === 'def') return player.role === 'hucum';
  if (row === 'att') return player.role === 'defans';
  return false;
}

export function lineupPlayerIds(lineup) {
  if (!lineup) return [];
  return lineup.teams.flatMap((t) => ROWS.flatMap((row) => t.slots[row]));
}

export function teamPlayers(team, playersById) {
  return ROWS.flatMap((row) => team.slots[row]).map((id) => playersById[id]).filter(Boolean);
}

export function teamStats(team, playersById) {
  const list = teamPlayers(team, playersById);
  const total = list.reduce((s, p) => s + p.score, 0);
  const offPosition = ROWS.reduce(
    (n, row) => n + team.slots[row].filter((id) => isOffPosition(playersById[id], row)).length,
    0,
  );
  return { count: list.length, total, average: list.length ? total / list.length : 0, offPosition };
}

// Fark, iki takımın ortalama toplamına oranla değerlendirilir.
export function balanceVerdict(totalA, totalB) {
  const diff = Math.abs(totalA - totalB);
  const base = (totalA + totalB) / 2 || 1;
  const ratio = diff / base;
  if (ratio <= 0.02) return { level: 'iyi', label: 'Dengeli', diff };
  if (ratio <= 0.06) return { level: 'orta', label: 'Az farklı', diff };
  return { level: 'kotu', label: 'Dengesiz', diff };
}

/** a ve b: { team: 0|1, row: 'gk'|'def'|'att', index: number } */
export function swapSlots(lineup, a, b) {
  const teams = lineup.teams.map((t) => ({
    ...t,
    slots: { gk: [...t.slots.gk], def: [...t.slots.def], att: [...t.slots.att] },
  }));
  const idA = teams[a.team].slots[a.row][a.index];
  const idB = teams[b.team].slots[b.row][b.index];
  if (idA === undefined || idB === undefined) return lineup;
  teams[a.team].slots[a.row][a.index] = idB;
  teams[b.team].slots[b.row][b.index] = idA;
  return { ...lineup, teams };
}

export function removePlayerFromLineup(lineup, playerId) {
  if (!lineup) return lineup;
  return {
    ...lineup,
    teams: lineup.teams.map((t) => ({
      ...t,
      slots: Object.fromEntries(ROWS.map((row) => [row, t.slots[row].filter((id) => id !== playerId)])),
    })),
  };
}

export function slotId(ref) {
  return `${ref.team}-${ref.row}-${ref.index}`;
}

export function parseSlotId(id) {
  const [team, row, index] = String(id).split('-');
  return { team: Number(team), row, index: Number(index) };
}
