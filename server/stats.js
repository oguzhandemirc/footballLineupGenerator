// Oynanmış maçlardan lig tablosu ve eğlenceli istatistikler. Saf fonksiyonlar.

export const MVP_MIN_RATINGS = 2;

/**
 * Bir maçın oyuncusu: en yüksek ortalama puanı alan (en az MVP_MIN_RATINGS oy).
 * Eşitlikte daha çok oy alan, sonra daha çok gol atan.
 * @param {Record<string,{avg:number,count:number}>} ratings
 * @param {Record<string,number>} goals
 */
export function pickMvp(ratings, goals = {}) {
  let best = null;
  for (const [pid, r] of Object.entries(ratings)) {
    if (r.count < MVP_MIN_RATINGS) continue;
    if (
      !best ||
      r.avg > best.avg ||
      (r.avg === best.avg && r.count > best.count) ||
      (r.avg === best.avg && r.count === best.count && (goals[pid] ?? 0) > (goals[best.pid] ?? 0))
    ) {
      best = { pid, ...r };
    }
  }
  return best?.pid ?? null;
}

/** Dinamik güçte bakılan son oynanan maç sayısı ve sayılan maç için gereken en az oy. */
export const DYNAMIC_WINDOW = 8;
export const DYNAMIC_MIN_VOTES = 2;

/**
 * Arkadaş puanlarıyla oynayan güç. `base` yöneticinin verdiği puan (1-99).
 * `recent`: oyuncunun oynadığı maçlar, en yeniden eskiye, her biri o maçta aldığı
 * puanların ortalaması ve oy sayısı ({avg, count}; oy yoksa avg null olabilir).
 * Son DYNAMIC_WINDOW maçtan en az DYNAMIC_MIN_VOTES oy alınanlar sayılır (n tane),
 * r = ortalamaların ortalaması (1-10), w = min(0.5, 0.1·n),
 * sonuç = round(base·(1−w) + r·10·w), 1-99 arasında. n = 0 ise base döner.
 * @param {number} base
 * @param {Array<{avg:number|null,count:number}>} recent
 */
export function effectiveScore(base, recent = []) {
  const counted = recent
    .slice(0, DYNAMIC_WINDOW)
    .filter((x) => x && x.count >= DYNAMIC_MIN_VOTES && Number.isFinite(x.avg));
  const n = counted.length;
  if (!n) return base;
  const r = counted.reduce((s, x) => s + x.avg, 0) / n;
  const w = Math.min(0.5, 0.1 * n);
  const value = Math.round(base * (1 - w) + r * 10 * w);
  return Math.min(99, Math.max(1, value));
}

export function resultFor(team, scoreA, scoreB) {
  if (scoreA === scoreB) return 'B';
  const won = team === 0 ? scoreA > scoreB : scoreB > scoreA;
  return won ? 'G' : 'M';
}

/**
 * @param {Array<{id, playedAt:number, scoreA, scoreB, lineup:Array<{playerId,team,goals}>, ratings:Record<string,{avg,count}>}>} matches
 *   oynanmış maçlar, en yeniden eskiye
 * @param {Array<{id,name}>} players
 */
export function computeStats(matches, players) {
  const rows = new Map(
    players.map((p) => [
      p.id,
      {
        playerId: p.id,
        name: p.name,
        played: 0,
        wins: 0,
        draws: 0,
        losses: 0,
        points: 0,
        goals: 0,
        mvps: 0,
        ratingSum: 0,
        ratingCount: 0,
        form: [],
        streak: 0,
      },
    ]),
  );

  const chronological = [...matches].sort((a, b) => a.playedAt - b.playedAt);
  const pairs = new Map();

  for (const m of chronological) {
    const mvp = pickMvp(m.ratings, Object.fromEntries(m.lineup.map((l) => [l.playerId, l.goals])));
    for (const l of m.lineup) {
      const row = rows.get(l.playerId);
      if (!row) continue;
      const res = resultFor(l.team, m.scoreA, m.scoreB);
      row.played += 1;
      row.goals += l.goals;
      if (res === 'G') {
        row.wins += 1;
        row.points += 3;
      } else if (res === 'B') {
        row.draws += 1;
        row.points += 1;
      } else row.losses += 1;
      row.form.push(res);
      if (mvp === l.playerId) row.mvps += 1;
      const r = m.ratings[l.playerId];
      if (r) {
        row.ratingSum += r.avg * r.count;
        row.ratingCount += r.count;
      }
    }

    // Aynı takımda oynayan her ikili.
    for (const team of [0, 1]) {
      const ids = m.lineup.filter((l) => l.team === team).map((l) => l.playerId).sort();
      const res = resultFor(team, m.scoreA, m.scoreB);
      for (let i = 0; i < ids.length; i += 1) {
        for (let j = i + 1; j < ids.length; j += 1) {
          const key = `${ids[i]}|${ids[j]}`;
          const p = pairs.get(key) ?? { a: ids[i], b: ids[j], together: 0, wins: 0 };
          p.together += 1;
          if (res === 'G') p.wins += 1;
          pairs.set(key, p);
        }
      }
    }
  }

  // Katılım serisi: en son maçtan geriye doğru kesintisiz oynanan maç sayısı.
  const newestFirst = [...chronological].reverse();
  for (const row of rows.values()) {
    let streak = 0;
    for (const m of newestFirst) {
      if (m.lineup.some((l) => l.playerId === row.playerId)) streak += 1;
      else break;
    }
    row.streak = streak;
  }

  const table = [...rows.values()]
    .filter((r) => r.played > 0)
    .map((r) => ({
      playerId: r.playerId,
      name: r.name,
      played: r.played,
      wins: r.wins,
      draws: r.draws,
      losses: r.losses,
      points: r.points,
      winRate: r.played ? r.wins / r.played : 0,
      goals: r.goals,
      mvps: r.mvps,
      avgRating: r.ratingCount ? r.ratingSum / r.ratingCount : null,
      form: r.form.slice(-5).reverse(),
      streak: r.streak,
    }))
    .sort(
      (a, b) =>
        b.points - a.points ||
        b.winRate - a.winRate ||
        b.goals - a.goals ||
        a.name.localeCompare(b.name, 'tr'),
    );

  const bestDuo =
    [...pairs.values()]
      .filter((p) => p.together >= 3 && rows.has(p.a) && rows.has(p.b))
      .map((p) => ({ ...p, winRate: p.wins / p.together }))
      .sort((x, y) => y.winRate - x.winRate || y.together - x.together)[0] ?? null;

  const topScorer = [...table].filter((r) => r.goals > 0).sort((a, b) => b.goals - a.goals)[0] ?? null;
  const ironMan = [...table].filter((r) => r.streak >= 2).sort((a, b) => b.streak - a.streak)[0] ?? null;

  return {
    table,
    highlights: {
      bestDuo: bestDuo && { a: bestDuo.a, b: bestDuo.b, together: bestDuo.together, wins: bestDuo.wins },
      topScorer: topScorer && { playerId: topScorer.playerId, goals: topScorer.goals },
      mostMvp:
        [...table].filter((r) => r.mvps > 0).sort((a, b) => b.mvps - a.mvps)[0]?.playerId ?? null,
      ironMan: ironMan && { playerId: ironMan.playerId, streak: ironMan.streak },
    },
    matchCount: matches.length,
  };
}
