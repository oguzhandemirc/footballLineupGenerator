import { motion } from 'framer-motion';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../../api/client';
import { EmptyGoal, TrophyArt } from '../../components/art';
import { ScoreHero } from '../../components/match';
import { Pitch } from '../../components/Pitch';
import { Button, Empty, Icon, Segmented, Sheet, Spinner, TeamBadge, useToast } from '../../components/ui';
import { fmtDateShort, fmtDay, fmtRemaining, fmtWeekday } from '../../lib/format';
import { play } from '../../lib/sound';
import { Stepper } from './MatchTab';

export function HistoryTab({ group, openMatch }) {
  const [state, setState] = useState({ loading: true, matches: [], hasMore: false });
  const byId = useMemo(() => {
    const m = {};
    for (const p of group.archivedPlayers ?? []) m[p.id] = p.name;
    for (const p of group.players) m[p.id] = p.name;
    return m;
  }, [group]);

  const load = useCallback(
    async (before) => {
      const out = await api(`/groups/${group.id}/matches${before ? `?before=${before}` : ''}`);
      setState((s) => ({
        loading: false,
        matches: before ? [...s.matches, ...out.matches] : out.matches,
        hasMore: out.hasMore,
      }));
    },
    [group.id],
  );

  // Grup her değiştiğinde (yeni sonuç girildi vb.) listeyi tazele.
  useEffect(() => {
    load().catch(() => setState((s) => ({ ...s, loading: false })));
  }, [load, group.version]);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <p className="display-kicker">Geçmiş</p>
        <h1 className="display-xl">Maçlar</h1>
      </div>
      {state.loading ? (
        <div className="grid h-40 place-items-center text-lime-400">
          <Spinner size={32} />
        </div>
      ) : state.matches.length === 0 ? (
        <Empty art={<EmptyGoal />} title="Henüz maç oynanmadı">
          İlk maçın sonucunu girdiğinde skor, kadro ve maçın oyuncusu burada birikecek.
        </Empty>
      ) : (
        <ul className="space-y-3">
          {state.matches.map((m, i) => {
            const winner = m.scoreA === m.scoreB ? null : m.scoreA > m.scoreB ? 0 : 1;
            return (
              <motion.li key={m.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 8) * 0.04 }}>
                <button
                  type="button"
                  onClick={() => openMatch(m.id)}
                  className="w-full rounded-4xl bg-ink-900 p-4 text-left transition-colors hover:bg-ink-800"
                >
                  <div className="mb-3 flex items-center justify-between text-xs text-ink-400">
                    <span className="flex items-center gap-1.5">
                      <Icon name="calendar" size={14} />
                      {fmtDay(m.playedAt)} {fmtWeekday(m.playedAt)}
                      {m.place ? `, ${m.place}` : ''}
                    </span>
                    <span>{m.playerCount} oyuncu</span>
                  </div>
                  <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
                    {m.teams.map((t, ti) => (
                      <div
                        key={ti}
                        className={`flex min-w-0 items-center gap-2 ${ti === 1 ? 'order-3 flex-row-reverse text-right' : ''} ${
                          winner !== null && winner !== ti ? 'opacity-50' : ''
                        }`}
                      >
                        <TeamBadge color={t.color} name={t.name} size={34} />
                        <span className="truncate font-display text-lg font-extrabold uppercase leading-none">{t.name}</span>
                      </div>
                    ))}
                    <span className="order-2 font-display text-4xl font-extrabold leading-none">
                      {m.scoreA}:{m.scoreB}
                    </span>
                  </div>
                  {m.mvp && (
                    <p className="mt-3 flex items-center gap-1.5 text-sm font-semibold text-lime-400">
                      <Icon name="crown" size={16} />
                      Maçın oyuncusu: {byId[m.mvp] ?? '?'}
                    </p>
                  )}
                </button>
              </motion.li>
            );
          })}
        </ul>
      )}
      {state.hasMore && (
        <Button
          variant="ghost"
          className="w-full"
          onClick={() => load(state.matches[state.matches.length - 1].playedAt)}
        >
          Daha eski maçlar
        </Button>
      )}
    </div>
  );
}

/** Maç detayı: skor, o maçın kadrosu (salt okunur saha), puanlama. */
export function MatchDetailSheet({ groupId, matchId, onClose, run, version }) {
  const toast = useToast();
  const [m, setM] = useState(null);
  const [tab, setTab] = useState('saha');
  const [draft, setDraft] = useState({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!matchId) return;
    let alive = true;
    api(`/groups/${groupId}/matches/${matchId}`)
      .then((d) => {
        if (!alive) return;
        setM(d);
        setDraft(d.myRatings ?? {});
        if (d.canRate && Object.keys(d.myRatings ?? {}).length < d.playerCount - 1) setTab('puanla');
      })
      .catch((e) => {
        toast(e.message, { tone: 'error' });
        onClose();
      });
    return () => {
      alive = false;
    };
  }, [groupId, matchId, version, toast, onClose]);

  useEffect(() => {
    if (!matchId) {
      setM(null);
      setTab('saha');
    }
  }, [matchId]);

  const playersById = useMemo(() => Object.fromEntries((m?.players ?? []).map((p) => [p.id, p])), [m]);
  const ranking = useMemo(() => {
    if (!m) return [];
    return Object.entries(m.ratings ?? {})
      .map(([pid, r]) => ({ pid, ...r }))
      .sort((a, b) => b.avg - a.avg || b.count - a.count);
  }, [m]);
  // Puanlama kapalıysa (ya da sonradan kapatıldıysa) yalnız kadro sekmesi.
  const shown = m?.peerRating === false ? 'saha' : tab;

  return (
    <Sheet open={Boolean(matchId)} onClose={onClose} kicker={m ? fmtDateShort(m.playedAt ?? m.startsAt) : 'Maç'} title="Maç özeti" wide>
      {!m ? (
        <div className="grid h-60 place-items-center text-lime-400">
          <Spinner size={32} />
        </div>
      ) : (
        <div className="space-y-5">
          <ScoreHero teams={m.teams} scoreA={m.scoreA} scoreB={m.scoreB}>
            {m.mvp && <MvpReveal key={`${m.id}-${m.mvp}`} matchId={m.id} mvpId={m.mvp} name={playersById[m.mvp]?.name} />}
          </ScoreHero>

          {m.canSetGoals && <MyGoals key={`${m.id}-${m.myGoals}`} m={m} run={run} />}

          {/* Puanlama kapalı grupta yalnız kadro görünür. */}
          {m.peerRating !== false && (
            <Segmented
              value={tab}
              onChange={setTab}
              options={[
                { value: 'saha', label: 'Kadro' },
                { value: 'puanlar', label: 'Puanlar' },
                ...(m.canRate ? [{ value: 'puanla', label: 'Puanla' }] : []),
              ]}
            />
          )}

          {shown === 'saha' && (
            <Pitch
              lineup={m.lineup}
              playersById={playersById}
              mvpId={m.mvp}
              goals={m.goals}
              drawKey={`detail-${m.id}`}
              reserve={520}
            />
          )}

          {shown === 'puanlar' &&
            (ranking.length === 0 ? (
              <p className="rounded-3xl bg-ink-800 p-4 text-sm text-ink-300">
                Henüz kimse puan vermedi. Oynayanlar maçtan sonraki 7 gün içinde birbirini puanlayabilir.
              </p>
            ) : (
              <ol className="space-y-2">
                {ranking.map((r, i) => (
                  <motion.li
                    key={r.pid}
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: i * 0.03 }}
                    className={`flex items-center gap-3 rounded-3xl px-4 py-3 ${i === 0 && r.pid === m.mvp ? 'bg-lime-400 text-ink-950' : 'bg-ink-800'}`}
                  >
                    <span className="w-6 font-display text-xl font-extrabold">{i + 1}</span>
                    <span className="flex-1 font-medium">{playersById[r.pid]?.name}</span>
                    {m.goals[r.pid] ? <span className="text-sm">{'⚽'.repeat(Math.min(3, m.goals[r.pid]))}</span> : null}
                    <span className="font-display text-2xl font-extrabold">{r.avg.toLocaleString('tr-TR')}</span>
                    <span className="w-10 text-right text-xs opacity-60">{r.count} oy</span>
                  </motion.li>
                ))}
              </ol>
            ))}

          {shown === 'puanla' && m.canRate && (
            <div className="space-y-4">
              <p className="text-sm text-ink-300">
                Bu maçta oynayan herkese 1 ile 10 arasında puan ver. Kendine puan veremezsin; verdiğin puanları kimse
                tek tek göremez, yalnız ortalama görünür. Süre: {fmtRemaining(m.rateUntil)}.
              </p>
              <ul className="space-y-3">
                {m.players
                  .filter((p) => p.id !== m.myPlayerId) // kendine puan veremezsin
                  .map((p) => (
                    <li key={p.id} className="rounded-3xl bg-ink-800 p-3">
                      <div className="flex items-center justify-between">
                        <span className="font-medium">{p.name}</span>
                        <span className="font-display text-2xl font-extrabold text-lime-400">{draft[p.id] ?? '–'}</span>
                      </div>
                      <div className="mt-2 grid grid-cols-10 gap-1">
                        {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                          <motion.button
                            key={n}
                            type="button"
                            whileTap={{ scale: 0.85 }}
                            aria-label={`${p.name}: ${n}`}
                            aria-pressed={draft[p.id] === n}
                            onClick={() => setDraft((d) => ({ ...d, [p.id]: n }))}
                            className={`h-9 rounded-xl text-sm font-bold ${
                              (draft[p.id] ?? 0) >= n ? 'bg-lime-400 text-ink-950' : 'bg-ink-700 text-ink-300'
                            }`}
                          >
                            {n}
                          </motion.button>
                        ))}
                      </div>
                    </li>
                  ))}
              </ul>
              <Button
                size="lg"
                className="w-full"
                icon="star"
                loading={busy}
                disabled={!Object.keys(draft).length}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await run('PUT', `/matches/${m.id}/ratings`, { ratings: draft });
                    play('success');
                    toast('Puanların kaydedildi');
                    setTab('puanlar');
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Puanları gönder
              </Button>
            </div>
          )}
        </div>
      )}
    </Sheet>
  );
}

// Maçın oyuncusu bu cihazda ilk kez görüldüğünde kupa sahneye çıkar ve fanfar çalar; sonra sessiz.
const MVP_SEEN_KEY = 'kadrom:mvp-seen';
function mvpSeenList() {
  try {
    const list = JSON.parse(window.localStorage.getItem(MVP_SEEN_KEY) || '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}
function markMvpSeen(key) {
  try {
    window.localStorage.setItem(MVP_SEEN_KEY, JSON.stringify([...mvpSeenList().filter((k) => k !== key), key].slice(-50)));
  } catch {
    // depolama kapalıysa her açılışta yeniden gösterilir; zararsız
  }
}

function MvpReveal({ matchId, mvpId, name }) {
  const seenKey = `${matchId}:${mvpId}`;
  const [fresh] = useState(() => !mvpSeenList().includes(seenKey));
  useEffect(() => {
    if (fresh && play('mvp', { delay: 0.3 })) markMvpSeen(seenKey);
  }, [fresh, seenKey]);
  return (
    <motion.div
      className="flex items-center justify-center gap-3 rounded-3xl bg-ink-800 p-3"
      initial={fresh ? { opacity: 0, scale: 0.8, y: 8 } : false}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={{ type: 'spring', stiffness: 260, damping: 16, delay: 0.3 }}
    >
      <motion.div
        initial={fresh ? { rotate: -18, scale: 0.4 } : false}
        animate={{ rotate: 0, scale: 1 }}
        transition={{ type: 'spring', stiffness: 300, damping: 10, delay: 0.4 }}
      >
        <TrophyArt className="h-12 w-12" />
      </motion.div>
      <div>
        <p className="text-xs text-ink-400">Maçın oyuncusu</p>
        <p className="font-display text-2xl font-extrabold uppercase leading-none text-lime-400">{name}</p>
      </div>
    </motion.div>
  );
}

/** "Kaç gol attın?": grupta kendi golünü yazma açıksa, maçta oynayan kendi golünü girer. */
function MyGoals({ m, run }) {
  const toast = useToast();
  const [value, setValue] = useState(m.myGoals ?? 0);
  const [busy, setBusy] = useState(false);
  const myTeam = m.lineup.teams.findIndex((t) => Object.values(t.slots).some((ids) => ids.includes(m.myPlayerId)));
  const teamScore = myTeam === 1 ? m.scoreB : m.scoreA;
  const teamIds = new Set(myTeam >= 0 ? Object.values(m.lineup.teams[myTeam].slots).flat() : []);
  const others = Object.entries(m.goals ?? {})
    .filter(([pid]) => pid !== m.myPlayerId && teamIds.has(pid))
    .reduce((s, [, n]) => s + n, 0);
  const max = Math.max(0, teamScore - others);

  async function save() {
    setBusy(true);
    try {
      await run('PUT', `/matches/${m.id}/my-goals`, { goals: value });
      play(value ? 'goal' : 'success');
      toast(value ? `${value} golün kaydedildi` : 'Gol yok olarak kaydedildi');
    } catch {
      // hata mesajını run zaten gösterdi
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3 rounded-3xl bg-ink-800 p-4">
      <div>
        <p className="font-display text-2xl font-extrabold uppercase leading-none">Kaç gol attın?</p>
        <p className="mt-1 text-xs text-ink-400">
          Takımın {teamScore} gol attı{others ? `, arkadaşların ${others} gol yazdı` : ''}.
          {max === 0 && !value ? ' Takımın gollerinin hepsi yazılmış; yanlışsa yöneticiye söyle.' : ''} Süre:{' '}
          {fmtRemaining(m.rateUntil)}.
        </p>
      </div>
      <Stepper
        value={value}
        min={0}
        max={Math.max(max, value)}
        onChange={(v) => {
          if (v !== value) play('tap');
          setValue(v);
        }}
        suffix="gol"
      />
      <Button className="w-full" icon="ball" loading={busy} disabled={value === (m.myGoals ?? 0)} onClick={save}>
        Golümü kaydet
      </Button>
    </div>
  );
}
