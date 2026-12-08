import { describe, expect, it } from 'vitest';
import { arrangeTeam, balanceVerdict, formationFor, isOffPosition, swapSlots } from './lineup.js';

const P = (id, score, role) => ({ id, score, role });

describe('formationFor', () => {
  it('7 kişi 1-3-3, 6 kişi 1-3-2, 5 kişi 1-2-2', () => {
    expect(formationFor(7)).toEqual({ gk: 1, def: 3, att: 3 });
    expect(formationFor(6)).toEqual({ gk: 1, def: 3, att: 2 });
    expect(formationFor(5)).toEqual({ gk: 1, def: 2, att: 2 });
  });
});

describe('arrangeTeam', () => {
  it('oyuncuları mevkilerine yerleştirir', () => {
    const team = [
      P('k', 80, 'kaleci'),
      P('d1', 70, 'defans'),
      P('d2', 60, 'defans'),
      P('h1', 75, 'hucum'),
      P('h2', 65, 'hucum'),
      P('x', 50, 'her'),
      P('y', 55, 'her'),
    ];
    const r = arrangeTeam(team);
    expect(r.gk).toEqual(['k']);
    expect(r.def.slice(0, 2)).toEqual(['d1', 'd2']);
    expect(r.att.slice(0, 2)).toEqual(['h1', 'h2']);
    expect([...r.def, ...r.att]).toHaveLength(6);
  });

  it('kaleci yoksa en düşük puanlı "her yer" oyuncusunu kaleye koyar', () => {
    const team = [P('d', 70, 'defans'), P('h', 75, 'hucum'), P('x', 50, 'her'), P('y', 60, 'her')];
    expect(arrangeTeam(team).gk).toEqual(['x']);
  });

  it('kaleci ve "her yer" yoksa en düşük puanlıyı kaleye koyar', () => {
    const team = [P('d', 70, 'defans'), P('h', 45, 'hucum'), P('d2', 60, 'defans')];
    expect(arrangeTeam(team).gk).toEqual(['h']);
  });
});

describe('isOffPosition', () => {
  it('kaleci dışındaki herkes kalede mevki dışıdır; kaleci sahada mevki dışıdır', () => {
    expect(isOffPosition(P('a', 1, 'defans'), 'gk')).toBe(true);
    expect(isOffPosition(P('a', 1, 'kaleci'), 'def')).toBe(true);
    expect(isOffPosition(P('a', 1, 'hucum'), 'def')).toBe(true);
    expect(isOffPosition(P('a', 1, 'her'), 'att')).toBe(false);
  });
});

describe('swapSlots', () => {
  it('iki takım arasında oyuncu değiştirir ve diğer yerlere dokunmaz', () => {
    const lineup = {
      teams: [
        { slots: { gk: ['a'], def: ['b'], att: ['c'] } },
        { slots: { gk: ['x'], def: ['y'], att: ['z'] } },
      ],
    };
    const next = swapSlots(lineup, { team: 0, row: 'att', index: 0 }, { team: 1, row: 'def', index: 0 });
    expect(next.teams[0].slots.att).toEqual(['y']);
    expect(next.teams[1].slots.def).toEqual(['c']);
    expect(lineup.teams[0].slots.att).toEqual(['c']); // değiştirilmeden kalır
  });
});

describe('balanceVerdict', () => {
  it('fark oranına göre etiket verir', () => {
    expect(balanceVerdict(500, 505).level).toBe('iyi');
    expect(balanceVerdict(500, 525).level).toBe('orta');
    expect(balanceVerdict(500, 560).level).toBe('kotu');
  });
});
