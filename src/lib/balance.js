// Seçilen oyuncuları iki dengeli takıma böler.
//
// Maliyet (küçük olan iyi):
//   puan toplamı farkı
// + kaleci dağılımı: kaleciler iki takıma eşit dağılmazsa ağır ceza
// + defans/hücum sayısı dağılımı
// + yıldız dağılımı: toplamlar eşit olsa bile bir takım "2 yıldız + 2 zayıf",
//   diğeri "4 orta" olmasın diye puanların standart sapma farkı
// + kullanıcı kuralları: "aynı takımda olsun" / "ayrı takımda olsun" ihlali başına çok ağır ceza
//
// 22 oyuncuya kadar tüm bölünmeler denenir (kesin en iyi). Daha fazlasında rastgele
// başlangıçlı yerel arama kullanılır. En iyiye çok yakın çözümler arasından rastgele
// biri seçilir; böylece "Yeniden kur" her seferinde farklı ama yine dengeli sonuç verir.

export const WEIGHTS = {
  goalkeeper: 40,
  role: 3,
  spread: 0.6,
  rule: 1000,
};

const EXACT_LIMIT = 22;
const MAX_CANDIDATES = 400;

function spreadPenalty(a, total) {
  // Tek sayıdaki bir rolde 1 fark kaçınılmazdır; ceza yalnız fazlasına.
  const b = total - a;
  return Math.max(0, Math.abs(a - b) - (total % 2));
}

function shuffle(list, random) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Oyuncu listesinden, bir "A takımı maskesi"nin maliyetini hesaplayan fonksiyon üretir.
 * Maske: i. bit 1 ise i. oyuncu A takımında.
 */
function makeCostFn(players, rules) {
  const n = players.length;
  const score = players.map((p) => p.score);
  const isGk = players.map((p) => (p.role === 'kaleci' ? 1 : 0));
  const isDef = players.map((p) => (p.role === 'defans' ? 1 : 0));
  const isAtt = players.map((p) => (p.role === 'hucum' ? 1 : 0));
  const totals = {
    score: score.reduce((s, x) => s + x, 0),
    sq: score.reduce((s, x) => s + x * x, 0),
    gk: isGk.reduce((s, x) => s + x, 0),
    def: isDef.reduce((s, x) => s + x, 0),
    att: isAtt.reduce((s, x) => s + x, 0),
  };

  function breakdown(mask) {
    let sA = 0;
    let qA = 0;
    let gA = 0;
    let dA = 0;
    let aA = 0;
    let nA = 0;
    for (let i = 0; i < n; i += 1) {
      if (mask & (1 << i)) {
        nA += 1;
        sA += score[i];
        qA += score[i] * score[i];
        gA += isGk[i];
        dA += isDef[i];
        aA += isAtt[i];
      }
    }
    const nB = n - nA;
    const sB = totals.score - sA;
    const qB = totals.sq - qA;
    const sd = (s, q, k) => (k ? Math.sqrt(Math.max(0, q / k - (s / k) ** 2)) : 0);

    let violations = 0;
    for (const r of rules) {
      const same = Boolean(mask & (1 << r.a)) === Boolean(mask & (1 << r.b));
      if ((r.kind === 'together') !== same) violations += 1;
    }

    const scoreDiff = Math.abs(sA - sB);
    const cost =
      scoreDiff +
      spreadPenalty(gA, totals.gk) * WEIGHTS.goalkeeper +
      (spreadPenalty(dA, totals.def) + spreadPenalty(aA, totals.att)) * WEIGHTS.role +
      Math.abs(sd(sA, qA, nA) - sd(sB, qB, nB)) * WEIGHTS.spread +
      violations * WEIGHTS.rule;

    return { cost, scoreDiff, violations, totalA: sA, totalB: sB };
  }

  return { breakdown, cost: (mask) => breakdown(mask).cost };
}

// n bit içinden tam k tanesi 1 olan tüm maskeler (Gosper yöntemi).
function* combinations(n, k) {
  if (k === 0) {
    yield 0;
    return;
  }
  let mask = (1 << k) - 1;
  const limit = 1 << n;
  while (mask < limit) {
    yield mask;
    const c = mask & -mask;
    const r = mask + c;
    mask = (((r ^ mask) >>> 2) / c) | r;
  }
}

function collectExact(n, sizeA, costFn, tolerance) {
  const even = n % 2 === 0;
  let best = Infinity;
  let list = [];
  for (const mask of combinations(n, sizeA)) {
    // Eşit takımlarda (A,B) ile (B,A) aynı bölünmedir: 0. oyuncu hep A'da olsun.
    if (even && !(mask & 1)) continue;
    const c = costFn(mask);
    if (c > best + tolerance) continue;
    if (c < best) {
      best = c;
      list = list.filter((x) => x.cost <= best + tolerance);
    }
    if (list.length < MAX_CANDIDATES) list.push({ mask, cost: c });
  }
  return list;
}

function collectHeuristic(n, sizeA, costFn, tolerance, random, restarts) {
  const found = new Map();
  const indices = [...Array(n).keys()];
  for (let r = 0; r < restarts; r += 1) {
    let mask = 0;
    for (const i of shuffle(indices, random).slice(0, sizeA)) mask |= 1 << i;
    let cost = costFn(mask);
    let improved = true;
    while (improved) {
      improved = false;
      for (let i = 0; i < n && !improved; i += 1) {
        if (!(mask & (1 << i))) continue;
        for (let j = 0; j < n; j += 1) {
          if (mask & (1 << j)) continue;
          const next = (mask & ~(1 << i)) | (1 << j);
          const c = costFn(next);
          if (c < cost) {
            mask = next;
            cost = c;
            improved = true;
            break;
          }
        }
      }
    }
    const key = n % 2 === 0 && !(mask & 1) ? ~mask & ((1 << n) - 1) : mask;
    found.set(key, { mask: key, cost });
  }
  const all = [...found.values()];
  const best = Math.min(...all.map((x) => x.cost));
  return all.filter((x) => x.cost <= best + tolerance);
}

export function splitKey(teamA, teamB) {
  const a = teamA.map((p) => p.id).sort().join(',');
  const b = teamB.map((p) => p.id).sort().join(',');
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/**
 * @param {Array<{id:string,score:number,role:string}>} players
 * @param {object} [options]
 * @param {() => number} [options.random]
 * @param {number} [options.tolerance] en iyiden bu kadar kötü çözümler de seçilebilir
 * @param {string} [options.avoidKey] bu bölünmeyi (ör. bir önceki sonuç) mümkünse tekrar verme
 * @param {Array<{a:string,b:string,kind:'together'|'apart'}>} [options.rules]
 * @returns {{ teamA, teamB, key, cost, scoreDiff, violations, brokenRules, exact, alternatives }}
 */
export function balanceTeams(players, options = {}) {
  const { random = Math.random, tolerance = 2, avoidKey, rules = [], restarts = 300 } = options;
  const n = players.length;
  if (n < 2) {
    return {
      teamA: [...players],
      teamB: [],
      key: '',
      cost: 0,
      scoreDiff: 0,
      violations: 0,
      brokenRules: [],
      exact: true,
      alternatives: 1,
    };
  }
  if (n > 30) throw new Error('En fazla 30 oyuncu bölünebilir');

  const index = Object.fromEntries(players.map((p, i) => [p.id, i]));
  const activeRules = rules
    .filter((r) => r.a in index && r.b in index && r.a !== r.b)
    .map((r) => ({ ...r, a: index[r.a], b: index[r.b] }));

  const sizeA = Math.ceil(n / 2);
  const { breakdown, cost } = makeCostFn(players, activeRules);
  const exact = n <= EXACT_LIMIT;
  let pool = exact
    ? collectExact(n, sizeA, cost, tolerance)
    : collectHeuristic(n, sizeA, cost, tolerance, random, restarts);

  const toTeams = (mask) => {
    const teamA = [];
    const teamB = [];
    players.forEach((p, i) => (mask & (1 << i) ? teamA : teamB).push(p));
    return { teamA, teamB };
  };

  const alternatives = pool.length;
  if (avoidKey && pool.length > 1) {
    const filtered = pool.filter((x) => {
      const t = toTeams(x.mask);
      return splitKey(t.teamA, t.teamB) !== avoidKey;
    });
    if (filtered.length) pool = filtered;
  }

  // En iyi çözümlere daha yüksek olasılık: ağırlık = 1 / (1 + fark).
  const bestCost = Math.min(...pool.map((x) => x.cost));
  const weights = pool.map((x) => 1 / (1 + x.cost - bestCost));
  let r = random() * weights.reduce((s, w) => s + w, 0);
  let pick = pool[pool.length - 1];
  for (let i = 0; i < pool.length; i += 1) {
    r -= weights[i];
    if (r <= 0) {
      pick = pool[i];
      break;
    }
  }

  let { teamA, teamB } = toTeams(pick.mask);
  if (teamA.length === teamB.length && random() < 0.5) [teamA, teamB] = [teamB, teamA];

  const info = breakdown(pick.mask);
  const brokenRules = rules.filter((rule) => {
    if (!(rule.a in index) || !(rule.b in index)) return false;
    const inA = (id) => teamA.some((p) => p.id === id);
    const same = inA(rule.a) === inA(rule.b);
    return (rule.kind === 'together') !== same;
  });

  return {
    teamA,
    teamB,
    key: splitKey(teamA, teamB),
    cost: info.cost,
    scoreDiff: info.scoreDiff,
    violations: info.violations,
    brokenRules,
    exact,
    alternatives,
  };
}
