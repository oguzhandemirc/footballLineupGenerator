import { motion } from 'framer-motion';
import { useEffect, useMemo, useState } from 'react';
import { api } from '../../api/client';
import { TrophyArt } from '../../components/art';
import { FormSquares, StatTiles } from '../../components/match';
import { Empty, Icon, Segmented, Spinner } from '../../components/ui';
import { fmtNum } from '../../lib/format';

const SORTS = {
  puan: { label: 'Puan', key: (r) => [r.points, r.winRate, r.goals] },
  gol: { label: 'Gol', key: (r) => [r.goals, r.points] },
  mvp: { label: 'Maçın oyuncusu', key: (r) => [r.mvps, r.avgRating ?? 0] },
  oy: { label: 'Oy ortalaması', key: (r) => [r.avgRating ?? -1, r.played] },
};

export function TableTab({ group }) {
  const [stats, setStats] = useState(null);
  const [sort, setSort] = useState('puan');

  useEffect(() => {
    api(`/groups/${group.id}/stats`)
      .then(setStats)
      .catch(() => setStats({ table: [], highlights: {}, matchCount: 0 }));
  }, [group.id, group.version]);

  const nameOf = useMemo(() => {
    const m = {};
    for (const p of group.archivedPlayers ?? []) m[p.id] = p.name;
    for (const p of group.players) m[p.id] = p.name;
    return (id) => m[id] ?? '?';
  }, [group]);

  const rows = useMemo(() => {
    if (!stats) return [];
    const k = SORTS[sort].key;
    return [...stats.table].sort((a, b) => {
      const ka = k(a);
      const kb = k(b);
      for (let i = 0; i < ka.length; i += 1) if (kb[i] !== ka[i]) return kb[i] - ka[i];
      return a.name.localeCompare(b.name, 'tr');
    });
  }, [stats, sort]);

  if (!stats) {
    return (
      <div className="grid h-60 place-items-center text-lime-400">
        <Spinner size={32} />
      </div>
    );
  }

  const h = stats.highlights;
  const meId = group.me.playerId;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <p className="display-kicker">{stats.matchCount} maç sonra</p>
        <h1 className="display-xl">Lig tablosu</h1>
      </div>

      {stats.table.length === 0 ? (
        <Empty art={<TrophyArt />} title="Tablo boş">
          Maç sonuçları girildikçe galibiyetler, goller ve maçın oyuncuları burada sıralanır.
        </Empty>
      ) : (
        <>
          <StatTiles
            items={[
              { value: h.topScorer ? `${h.topScorer.goals}` : '–', label: h.topScorer ? `Gol kralı: ${nameOf(h.topScorer.playerId)}` : 'Gol kralı yok' },
              { value: h.mostMvp ? nameOf(h.mostMvp) : '–', label: 'En çok maçın oyuncusu' },
              { value: h.ironMan ? `${h.ironMan.streak}` : '–', label: h.ironMan ? `Seri: ${nameOf(h.ironMan.playerId)} hiç kaçırmadı` : 'Katılım serisi' },
            ]}
          />

          {h.bestDuo && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="flex items-center gap-4 rounded-4xl bg-ink-900 p-5"
            >
              <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-lime-400 text-ink-950">
                <Icon name="handshake" size={28} />
              </span>
              <div>
                <p className="text-sm text-ink-400">En iyi ikili</p>
                <p className="font-display text-2xl font-extrabold uppercase leading-none">
                  {nameOf(h.bestDuo.a)} ve {nameOf(h.bestDuo.b)}
                </p>
                <p className="mt-1 text-sm text-ink-300">
                  Aynı takımda {h.bestDuo.together} maçın {h.bestDuo.wins} tanesini kazandılar.
                </p>
              </div>
            </motion.div>
          )}

          <Segmented
            value={sort}
            onChange={setSort}
            options={Object.entries(SORTS).map(([value, s]) => ({ value, label: s.label }))}
          />

          <div className="overflow-hidden rounded-4xl bg-ink-900">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-ink-400">
                  <th className="py-3 pl-4 pr-1 font-medium">#</th>
                  <th className="px-1 py-3 font-medium">Oyuncu</th>
                  <th className="px-1 py-3 text-center font-medium" title="Oynadığı maç">O</th>
                  <th className="hidden px-1 py-3 text-center font-medium sm:table-cell" title="Galibiyet-beraberlik-mağlubiyet">G-B-M</th>
                  <th className="px-1 py-3 text-center font-medium" title="Gol">Gol</th>
                  <th className="hidden px-1 py-3 text-center font-medium sm:table-cell" title="Oy ortalaması">Oy</th>
                  <th className="hidden px-1 py-3 font-medium md:table-cell">Form</th>
                  <th className="py-3 pl-1 pr-4 text-right font-medium">P</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <motion.tr
                    layout
                    key={r.playerId}
                    className={`border-t border-ink-700 ${r.playerId === meId ? 'bg-lime-400/10' : ''}`}
                  >
                    <td className="py-3 pl-4 pr-1">
                      <span
                        className={`grid h-7 w-7 place-items-center rounded-full font-display text-base font-extrabold ${
                          i === 0 ? 'bg-lime-400 text-ink-950' : i < 3 ? 'bg-paper text-ink-950' : 'text-ink-300'
                        }`}
                      >
                        {i + 1}
                      </span>
                    </td>
                    <td className="max-w-[9rem] px-1 py-3">
                      <span className="flex items-center gap-1.5 truncate font-semibold">
                        {r.name}
                        {r.mvps > 0 && (
                          <span className="inline-flex items-center text-lime-400" title={`${r.mvps} kez maçın oyuncusu`}>
                            <Icon name="crown" size={14} />
                            {r.mvps > 1 ? <span className="text-xs">{r.mvps}</span> : null}
                          </span>
                        )}
                        {r.streak >= 3 && (
                          <span className="text-live" title={`${r.streak} maçtır kaçırmadı`}>
                            <Icon name="flame" size={14} />
                          </span>
                        )}
                      </span>
                      <span className="mt-1 block md:hidden">
                        <FormSquares form={r.form} size={9} />
                      </span>
                    </td>
                    <td className="px-1 py-3 text-center">{r.played}</td>
                    <td className="hidden px-1 py-3 text-center sm:table-cell">
                      {r.wins}-{r.draws}-{r.losses}
                    </td>
                    <td className="px-1 py-3 text-center">{r.goals}</td>
                    <td className="hidden px-1 py-3 text-center sm:table-cell">{fmtNum(r.avgRating)}</td>
                    <td className="hidden px-1 py-3 md:table-cell">
                      <FormSquares form={r.form} size={12} />
                    </td>
                    <td className="py-3 pl-1 pr-4 text-right font-display text-xl font-extrabold">{r.points}</td>
                  </motion.tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-ink-500">
            Galibiyet 3, beraberlik 1 puan. Oy: oyuncuların maç sonrası birbirine verdiği puanların ortalaması (1-10).
          </p>
        </>
      )}
    </div>
  );
}
