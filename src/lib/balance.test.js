import { describe, expect, it } from 'vitest';
import { balanceTeams, splitKey } from './balance.js';

// Tekrarlanabilir testler için basit tohumlu rastgele sayı üreteci.
function seeded(seed = 1) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

const P = (id, score, role = 'her') => ({ id, score, role });
const sum = (t) => t.reduce((s, p) => s + p.score, 0);

describe('balanceTeams', () => {
  it('tüm oyuncuları bir kez dağıtır, takımlar en fazla 1 kişi farklı olur', () => {
    const players = Array.from({ length: 13 }, (_, i) => P(`p${i}`, 40 + i * 3));
    const r = balanceTeams(players, { random: seeded() });
    const ids = [...r.teamA, ...r.teamB].map((p) => p.id).sort();
    expect(ids).toEqual(players.map((p) => p.id).sort());
    expect(Math.abs(r.teamA.length - r.teamB.length)).toBeLessThanOrEqual(1);
  });

  it('kesin çözüm: bilinen en iyi bölünmeyi bulur', () => {
    // 90+60+50 = 200, 80+70+50 = 200 → fark 0 mümkün.
    const players = [P('a', 90), P('b', 80), P('c', 70), P('d', 60), P('e', 50), P('f', 50)];
    const r = balanceTeams(players, { random: seeded(3), tolerance: 0 });
    expect(r.exact).toBe(true);
    expect(r.scoreDiff).toBe(0);
  });

  it('iki kaleciyi ayrı takımlara koyar', () => {
    const players = [
      P('k1', 90, 'kaleci'),
      P('k2', 85, 'kaleci'),
      ...Array.from({ length: 10 }, (_, i) => P(`o${i}`, 50 + i * 4, i % 2 ? 'defans' : 'hucum')),
    ];
    for (let seed = 1; seed < 20; seed += 1) {
      const r = balanceTeams(players, { random: seeded(seed) });
      const gkA = r.teamA.filter((p) => p.role === 'kaleci').length;
      expect(gkA).toBe(1);
    }
  });

  it('defans ve hücum oyuncularını dengeli dağıtır', () => {
    const players = [
      ...Array.from({ length: 6 }, (_, i) => P(`d${i}`, 60 + i, 'defans')),
      ...Array.from({ length: 6 }, (_, i) => P(`h${i}`, 60 + i, 'hucum')),
    ];
    const r = balanceTeams(players, { random: seeded(5) });
    const defA = r.teamA.filter((p) => p.role === 'defans').length;
    expect(defA).toBe(3);
  });

  it('yıldızları tek takıma yığmaz (toplam eşit olsa bile)', () => {
    // A: 95+95+30+30 = 250, B: 63+62+63+62 = 250 eşit toplamlı ama dengesiz bir bölünme vardır.
    const players = [P('y1', 95), P('y2', 95), P('z1', 30), P('z2', 30), P('m1', 63), P('m2', 62), P('m3', 63), P('m4', 62)];
    const r = balanceTeams(players, { random: seeded(9), tolerance: 0 });
    const starsInA = r.teamA.filter((p) => p.score === 95).length;
    expect(starsInA).toBe(1);
  });

  it('"ayrı takımda olsun" ve "aynı takımda olsun" kurallarına uyar', () => {
    const players = Array.from({ length: 10 }, (_, i) => P(`p${i}`, 50 + i * 5));
    const rules = [
      { a: 'p0', b: 'p1', kind: 'together' },
      { a: 'p8', b: 'p9', kind: 'apart' },
    ];
    for (let seed = 1; seed < 15; seed += 1) {
      const r = balanceTeams(players, { random: seeded(seed), rules });
      const inA = (id) => r.teamA.some((p) => p.id === id);
      expect(inA('p0')).toBe(inA('p1'));
      expect(inA('p8')).not.toBe(inA('p9'));
      expect(r.brokenRules).toHaveLength(0);
    }
  });

  it('çelişen kuralları raporlar', () => {
    const players = [P('a', 50), P('b', 50), P('c', 50), P('d', 50)];
    const rules = [
      { a: 'a', b: 'b', kind: 'together' },
      { a: 'a', b: 'c', kind: 'together' },
      { a: 'a', b: 'd', kind: 'together' },
    ];
    const r = balanceTeams(players, { random: seeded(1), rules });
    expect(r.brokenRules.length).toBeGreaterThan(0);
  });

  it('"Yeniden kur" alternatif varsa bir önceki bölünmeyi tekrarlamaz', () => {
    const players = Array.from({ length: 12 }, (_, i) => P(`p${i}`, 60 + (i % 4)));
    const first = balanceTeams(players, { random: seeded(2) });
    expect(first.alternatives).toBeGreaterThan(1);
    for (let seed = 3; seed < 10; seed += 1) {
      const next = balanceTeams(players, { random: seeded(seed), avoidKey: first.key });
      expect(next.key).not.toBe(first.key);
    }
  });

  it('22 kişiden fazlasında yerel arama ile yine dengeli sonuç verir', () => {
    const rnd = seeded(11);
    const players = Array.from({ length: 26 }, (_, i) => P(`p${i}`, 40 + Math.floor(rnd() * 55)));
    const r = balanceTeams(players, { random: seeded(4) });
    expect(r.exact).toBe(false);
    expect(Math.abs(sum(r.teamA) - sum(r.teamB))).toBeLessThanOrEqual(3);
  });

  it('splitKey takım sırasından bağımsızdır', () => {
    const a = [P('x', 1), P('y', 1)];
    const b = [P('z', 1)];
    expect(splitKey(a, b)).toBe(splitKey(b, a));
  });
});
