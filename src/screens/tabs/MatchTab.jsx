import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useGroupStats } from '../../api/useGroupStats';
import { DrawOverlay, EmptyGoal } from '../../components/art';
import { MatchTicket, ScoreHero, TeamCompare } from '../../components/match';
import { DateTimeField } from '../../components/DateTimePicker';
import { Pitch } from '../../components/Pitch';
import { Button, Empty, Field, Icon, IconButton, Segmented, Sheet, TeamBadge, useToast } from '../../components/ui';
import { balanceTeams } from '../../lib/balance';
import { BIB_COLORS, ROLES, ROLE_BY_ID, ROWS } from '../../lib/constants';
import { WEEKDAYS, capitalize, fmtKickoff, fmtMinute, fmtNum, fmtSchedule, fmtWeekday } from '../../lib/format';
import { arrangeTeam, balanceVerdict, swapSlots } from '../../lib/lineup';
import { lineupText } from '../../lib/share';
import { play } from '../../lib/sound';
import { randomTeamName } from '../../lib/teamNames';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const GRACE_MS = 3 * 60 * 60 * 1000;
const isPast = (m) => m.startsAt != null && m.startsAt < Date.now() - GRACE_MS;

// Başlama düdüğü bu cihazda her maç için en çok bir kez çalar.
const KICKOFF_KEY = 'kadrom:kickoff-whistled';
const MAX_TIMEOUT = 2 ** 31 - 1; // setTimeout üst sınırı (~24 gün)
function kickoffWhistled(id) {
  try {
    return JSON.parse(window.localStorage.getItem(KICKOFF_KEY) || '[]').includes(id);
  } catch {
    return false;
  }
}
function markKickoffWhistled(id) {
  try {
    const ids = JSON.parse(window.localStorage.getItem(KICKOFF_KEY) || '[]');
    window.localStorage.setItem(KICKOFF_KEY, JSON.stringify([...ids.filter((x) => x !== id), id].slice(-20)));
  } catch {
    // depolama kapalıysa düdük yine en çok bir kez çalar (zamanlayıcı tek atımlık)
  }
}

/** Maç ekranı açıkken başlama saati gelirse hakem düdüğü. */
function useKickoffWhistle(match) {
  const { id, startsAt } = match;
  useEffect(() => {
    if (!startsAt) return undefined;
    const ms = startsAt - Date.now();
    if (ms <= 0 || ms > MAX_TIMEOUT || kickoffWhistled(id)) return undefined;
    const timer = setTimeout(() => {
      if (kickoffWhistled(id)) return;
      if (play('whistle')) markKickoffWhistled(id);
    }, ms);
    return () => clearTimeout(timer);
  }, [id, startsAt]);
}

/** Grup bir oyuncu havuzu: farklı günlerde birden çok açık maç olabilir. Varsayılan: sıradaki. */
function defaultMatch(matches) {
  return matches.find((m) => !isPast(m)) ?? matches[0] ?? null;
}

export function MatchTab(props) {
  const { group, run, headerSlot, focusMatchId } = props;
  const toast = useToast();
  const [selectedId, setSelectedId] = useState(focusMatchId ?? null);
  // "Sonucu gir" bildirimi #/g/<grup>/mac/<maç> açar: o maç seçili gelsin.
  useEffect(() => {
    if (focusMatchId) setSelectedId(focusMatchId);
  }, [focusMatchId]);
  const [newOpen, setNewOpen] = useState(false);
  const matches = group.matches ?? [];
  const match = matches.find((m) => m.id === selectedId) ?? defaultMatch(matches);

  async function create({ repeat, ...body }) {
    const view = await run('POST', repeat ? '/schedules' : '/matches', body);
    const known = new Set(matches.map((m) => m.id));
    const added = view?.matches?.find((m) => !known.has(m.id));
    if (added) setSelectedId(added.id);
    toast(repeat ? 'Düzenli maç kuruldu. Her hafta kendiliğinden açılacak.' : 'Maç oluşturuldu. Gruba haber ver!');
  }

  return (
    <>
      {matches.length > 0 &&
        (matches.length > 1 || group.me.isAdmin) &&
        // Seçici grup başlığıyla aynı satırda durur (GroupScreen yuvası); yuva yoksa sayfanın üstünde.
        portalOr(
          headerSlot,
          <MatchSwitcher
            matches={matches}
            activeId={match?.id}
            onSelect={setSelectedId}
            onAdd={group.me.isAdmin ? () => setNewOpen(true) : undefined}
            schedules={group.schedules ?? []}
            inHeader={Boolean(headerSlot)}
          />,
        )}
      {match ? (
        <MatchView key={match.id} {...props} match={match} />
      ) : (
        <NoMatch {...props} onCreate={() => setNewOpen(true)} />
      )}
      <MatchFormSheet open={newOpen} onClose={() => setNewOpen(false)} match={null} onSubmit={create} />
    </>
  );
}

const portalOr = (target, node) => (target ? createPortal(node, target) : node);

function MatchSwitcher({ matches, activeId, onSelect, onAdd, schedules, inHeader }) {
  const scheduled = new Set(schedules.map((s) => s.id));
  const stripRef = useRef(null);
  // Seçili maç şeridin dışında kaldıysa (dar ekran) görünür yere kaydır; sayfayı dikey kaydırmadan.
  useEffect(() => {
    const strip = stripRef.current;
    const pill = strip?.querySelector('[aria-selected="true"]');
    if (!pill) return;
    const left = pill.offsetLeft; // şerit 'relative': ölçü kaydırılan içeriğe göre
    const right = left + pill.offsetWidth;
    if (left < strip.scrollLeft || right > strip.scrollLeft + strip.clientWidth - 20) {
      strip.scrollTo({ left: Math.max(0, left - 8), behavior: 'smooth' });
    }
  }, [activeId]);
  // Başlıkta: dar ekranda yatay kayan şerit, sağ kenarı yumuşak geçişli (devamı olduğu sezilsin); geniş ekranda sağa yaslı.
  const outer = inHeader
    ? 'no-scrollbar relative overflow-x-auto [mask-image:linear-gradient(to_right,#000_calc(100%_-_20px),transparent)] lg:[mask-image:none]'
    : 'no-scrollbar -mx-4 mb-6 overflow-x-auto px-4 pb-1';
  return (
    <div ref={stripRef} className={outer}>
      <div
        className={`flex gap-2 ${inHeader ? 'w-max min-w-full pr-5 lg:justify-end lg:pr-0' : ''}`}
        role="tablist"
        aria-label="Açık maçlar"
      >
        {matches.map((m) => {
          const on = m.id === activeId;
          const going = m.attendance.filter((a) => a.going).length;
          return (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => onSelect(m.id)}
              className={`relative flex shrink-0 items-center gap-2 rounded-full py-2 pl-3 pr-4 text-left transition-colors ${
                on ? 'text-ink-950' : 'bg-ink-900 text-ink-200 hover:bg-ink-800'
              }`}
            >
              {on && (
                <motion.span
                  layoutId="match-pill"
                  className="absolute inset-0 rounded-full bg-lime-400"
                  transition={{ type: 'spring', stiffness: 500, damping: 36 }}
                />
              )}
              <span className="relative">
                <Icon name={m.scheduleId && scheduled.has(m.scheduleId) ? 'repeat' : 'calendar'} size={16} />
              </span>
              <span className="relative leading-tight">
                <span className="block text-sm font-semibold">{m.startsAt ? fmtKickoff(m.startsAt) : 'Zamanı belirsiz'}</span>
                <span className={`block text-xs ${on ? 'text-ink-800' : 'text-ink-400'}`}>
                  {isPast(m) ? 'Sonuç bekliyor' : `${Math.min(going, m.capacity)}/${m.capacity} kadroda`}
                </span>
              </span>
            </button>
          );
        })}
        {onAdd && (
          <button
            type="button"
            onClick={onAdd}
            className="flex shrink-0 items-center gap-2 rounded-full border border-dashed border-ink-600 px-4 text-sm font-semibold text-ink-300 hover:border-lime-400 hover:text-lime-400"
          >
            <Icon name="plus" size={16} />
            Maç ekle
          </button>
        )}
      </div>
    </div>
  );
}

const VIEW_OPTIONS = [
  { value: 'saha', label: 'Saha' },
  { value: 'liste', label: 'Liste' },
  { value: 'denge', label: 'Denge' },
];

function MatchView({ group, run, setGroup, playersById, openMatch, match }) {
  const toast = useToast();
  const { me } = group;
  const [sheet, setSheet] = useState(null);
  const [drawing, setDrawing] = useState(false);
  const [history, setHistory] = useState([]);
  const [view, setView] = useState('saha');
  // Masaüstünde sol sütunu kaydırıp sahayı büyütür; dar ekranda sütunlar zaten alt alta.
  const [wideWanted, setWideWanted] = useState(false);
  const desktop = useMedia('(min-width: 1024px)');
  const wide = wideWanted && desktop;
  const leftRef = useRef(null);
  useEffect(() => {
    // React 18 `inert` özelliğini tanımıyor: gizlenen sütuna klavyeyle girilmesin.
    const el = leftRef.current;
    if (!el) return;
    if (wide) el.setAttribute('inert', '');
    else el.removeAttribute('inert');
  }, [wide]);
  const statsById = useGroupStats(group);
  useKickoffWhistle(match);
  // Yeni kadro sahaya inerken tek bir kart sesi: başka yönetici kurayı çektiğinde ya da ilk kez kurulduğunda.
  // Kurayı bu ekranda çeken için 'draw' sesi zaten açılışı çalar; ekran açılırken de ses yok.
  const drawnAt = match.lineup?.meta?.drawnAt ?? null;
  const seenDraw = useRef(drawnAt);
  useEffect(() => {
    if (!drawing && view === 'saha' && drawnAt && drawnAt !== seenDraw.current) play('cardFlip', { delay: 0.1 });
    seenDraw.current = drawnAt;
  }, [drawnAt, drawing, view]);
  const schedule = match.scheduleId ? group.schedules?.find((s) => s.id === match.scheduleId) : null;
  /** İyimser güncelleme: yalnız bu maçın kadrosunu değiştir. */
  const patchLineup = (lineup) =>
    setGroup((g) => ({ ...g, matches: g.matches.map((m) => (m.id === match.id ? { ...m, lineup } : m)) }));

  const att = useMemo(() => {
    const going = match.attendance.filter((a) => a.going).sort((x, y) => x.respondedAt - y.respondedAt);
    const squad = going.slice(0, match.capacity).map((a) => a.playerId);
    const bench = going.slice(match.capacity).map((a) => a.playerId);
    const notGoing = match.attendance.filter((a) => !a.going).map((a) => a.playerId);
    const answered = new Set(match.attendance.map((a) => a.playerId));
    const silent = group.players.filter((p) => !answered.has(p.id)).map((p) => p.id);
    return { squad, bench, notGoing, silent, goingCount: going.length };
  }, [match, group.players]);

  const myStatus = me.playerId ? match.attendance.find((a) => a.playerId === me.playerId) : null;
  const mySquadIndex = me.playerId ? att.squad.indexOf(me.playerId) : -1;
  const myBenchIndex = me.playerId ? att.bench.indexOf(me.playerId) : -1;

  async function rsvp(playerId, going) {
    await run('PUT', `/matches/${match.id}/attendance/${playerId}`, { going });
    if (playerId === me.playerId) {
      play(going === true ? 'join' : going === false ? 'leave' : 'tap');
      navigator.vibrate?.(10);
      toast(going === true ? 'Görüşürüz sahada' : going === false ? 'Gelemiyorsun, kaydettik' : 'Cevabın silindi');
    } else {
      play('tap'); // yönetici başkası adına işaretledi (katılım penceresindeki anahtar)
    }
  }

  async function saveLineup(teams, meta) {
    await run('PUT', `/matches/${match.id}/lineup`, { lineup: { teams, meta } });
  }

  async function draw() {
    const squad = att.squad.map((id) => playersById[id]).filter(Boolean);
    if (squad.length < 4) {
      toast('Takım kurmak için en az 4 kişinin "geliyorum" demesi gerekiyor', { tone: 'error' });
      return;
    }
    if (match.lineup) setHistory((h) => [...h.slice(-9), match.lineup]);
    setDrawing(true);
    // Ses kura ekranına göre ayarlı: 1.3 sn karıştırma, sonra açılış akoru.
    const stopSound = play('draw');
    const started = Date.now();
    try {
      const result = balanceTeams(squad, { rules: group.rules ?? [], avoidKey: match.lineup?.meta?.key });
      const teams = match.teams.map((t, i) => ({
        ...t,
        slots: arrangeTeam(i === 0 ? result.teamA : result.teamB),
      }));
      await saveLineup(teams, {
        exact: result.exact,
        scoreDiff: result.scoreDiff,
        alternatives: result.alternatives,
        key: result.key,
        brokenRules: result.brokenRules.length,
      });
      await wait(Math.max(0, 1300 - (Date.now() - started)));
      if (result.brokenRules.length) {
        toast(`${result.brokenRules.length} kurala uyulamadı: kurallar birbiriyle çelişiyor`, { tone: 'error', ms: 4000 });
      }
    } catch (e) {
      // Kura kaydedilemedi: açılış akoru çalmasın.
      stopSound?.();
      play('error');
      throw e;
    } finally {
      setDrawing(false);
    }
  }

  async function swap(a, b) {
    const next = swapSlots(match.lineup, a, b);
    if (next === match.lineup) return;
    setHistory((h) => [...h.slice(-9), match.lineup]);
    // İyimser güncelleme: kart hemen yer değiştirsin, sunucu arkadan onaylasın.
    patchLineup(next);
    await saveLineup(next.teams, { ...match.lineup.meta, keepDraw: true });
  }

  async function undo() {
    const prev = history[history.length - 1];
    if (!prev) return;
    setHistory((h) => h.slice(0, -1));
    patchLineup(prev);
    await saveLineup(prev.teams, { ...prev.meta, keepDraw: true });
  }

  async function share() {
    const text = lineupText(match.lineup, playersById, {
      title: `${fmtKickoff(match.startsAt)}${match.place ? `, ${match.place}` : ''}`,
    });
    try {
      if (navigator.share) {
        await navigator.share({ text });
        return;
      }
      await navigator.clipboard.writeText(text);
      toast('Kadro kopyalandı, gruba yapıştırabilirsin');
    } catch (e) {
      if (e?.name !== 'AbortError') toast('Kopyalanamadı. Metni elle seçip kopyala.', { tone: 'error' });
    }
  }

  const lineup = match.lineup;
  const canSeeScores = group.canSeeScores;

  return (
    <div
      className={`grid gap-8 lg:items-start lg:transition-[grid-template-columns,column-gap] lg:duration-500 lg:ease-[cubic-bezier(.22,.8,.24,1)] motion-reduce:transition-none ${
        wide ? 'lg:grid-cols-[minmax(0,0px)_minmax(0,1fr)] lg:gap-x-0' : 'lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)]'
      }`}
    >
      <section
        ref={leftRef}
        aria-hidden={wide || undefined}
        className={`lg:overflow-hidden lg:transition-[opacity,transform] lg:duration-300 motion-reduce:transition-none ${
          wide ? 'lg:pointer-events-none lg:-translate-x-8 lg:opacity-0' : 'lg:delay-150'
        }`}
      >
        <div className="space-y-5 lg:w-[420px]">
          {group.pendingRating && <RatingBanner pending={group.pendingRating} onOpen={() => openMatch(group.pendingRating.matchId)} />}

          <div>
            <p className="display-kicker">{match.startsAt ? capitalize(fmtWeekday(match.startsAt)) : 'Sıradaki'}</p>
            <h1 className="display-xl">Maçı</h1>
            {schedule && (
              <p className="mt-2 flex items-center gap-1.5 text-sm text-ink-300">
                <Icon name="repeat" size={16} className="text-lime-400" />
                Her {WEEKDAYS[schedule.weekday].toLocaleLowerCase('tr-TR')} {fmtMinute(schedule.minute)} tekrarlanıyor
              </p>
            )}
            {isPast(match) && me.isAdmin && (
              <p className="mt-2 rounded-2xl bg-paper px-4 py-2 text-sm font-medium text-ink-950">
                Bu maçın saati geçti. Oynandıysa sonucu gir, oynanmadıysa iptal et.
              </p>
            )}
          </div>

          <MatchTicket
            teams={match.teams}
            startsAt={match.startsAt}
            place={match.place}
            going={att.goingCount}
            capacity={match.capacity}
            onClick={me.isAdmin ? () => setSheet('edit') : undefined}
          />

          {me.playerId ? (
            <div className="rounded-4xl bg-ink-900 p-4">
              <p className="px-1 text-sm text-ink-300">
                {myStatus?.going
                  ? mySquadIndex >= 0
                    ? `Kadrodasın: ${mySquadIndex + 1}. sıradasın.`
                    : `Yedektesin: ${myBenchIndex + 1}. sıradasın. Biri vazgeçerse kadroya girersin.`
                  : myStatus
                    ? 'Bu hafta gelemiyorsun.'
                    : 'Bu maça geliyor musun?'}
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <Button
                  size="lg"
                  variant={myStatus?.going ? 'lime' : 'ghost'}
                  icon="check"
                  onClick={() => rsvp(me.playerId, myStatus?.going ? null : true)}
                >
                  Geliyorum
                </Button>
                <Button
                  size="lg"
                  variant={myStatus && !myStatus.going ? 'paper' : 'ghost'}
                  icon="x"
                  onClick={() => rsvp(me.playerId, myStatus && !myStatus.going ? null : false)}
                >
                  Gelemiyorum
                </Button>
              </div>
            </div>
          ) : (
            <div className="rounded-4xl bg-ink-900 p-4 text-sm text-ink-300">
              Gruptaki oyuncu kaydın seçili değil. Katılım bildirmek için{' '}
              <a className="font-semibold text-lime-400 underline" href={`#/g/${group.id}/grup`}>
                Grup
              </a>{' '}
              sekmesinden kendini seç.
            </div>
          )}

          <AttendanceBoard
            statsById={statsById}
            att={att}
            capacity={match.capacity}
            playersById={playersById}
            isAdmin={me.isAdmin}
            onSet={rsvp}
            onSwap={async (inId, outId) => {
              await run('POST', `/matches/${match.id}/attendance/swap`, { in: inId, out: outId });
              play('swap');
              toast(`${playersById[inId]?.name} kadroya girdi, ${playersById[outId]?.name} yedeğe geçti`);
            }}
            onAdd={async (body) => {
              await run('POST', '/players', { ...body, attendMatchId: match.id });
              toast(`${body.name} havuza eklendi ve maça yazıldı`);
            }}
          />
        </div>
      </section>

      <section className="space-y-5">
        <div className={`flex justify-between gap-3 ${wide ? 'items-center' : 'items-end'}`}>
          {/* Genişletilmiş görünümde büyük başlık yerine eylemler: saha ekrana kaydırmasız sığsın. */}
          {wide && lineup && me.isAdmin ? (
            <div className="flex gap-2">
              <Button variant="ghost" icon="dice" onClick={draw}>
                Tekrar kar
              </Button>
              <Button icon="whistle" onClick={() => setSheet('result')}>
                Sonucu gir
              </Button>
            </div>
          ) : wide ? (
            <h2 className="font-display text-3xl font-extrabold uppercase leading-none">Kadro</h2>
          ) : (
            <div>
              <p className="display-kicker">Takımlar</p>
              <h2 className="display-lg">Kadro</h2>
            </div>
          )}
          {lineup && (
            <div className="flex items-center gap-2">
              {/* Geniş ekranda görünüm seçici başlık satırında: saha ekrana sığsın diye dikey yer kazanılır. */}
              <Segmented value={view} onChange={setView} options={VIEW_OPTIONS} className="mr-1 hidden w-72 lg:flex" />
              {me.isAdmin && (
                <IconButton icon="undo" label="Geri al" onClick={undo} disabled={!history.length} />
              )}
              {view === 'saha' && (
                <IconButton
                  icon={wide ? 'collapse' : 'expand'}
                  label={wide ? 'Eski düzene dön' : 'Sahayı genişlet'}
                  aria-pressed={wide}
                  onClick={() => setWideWanted((w) => !w)}
                  className="hidden lg:inline-flex"
                  variant={wide ? 'lime' : 'ghost'}
                />
              )}
              <IconButton icon="share" label="WhatsApp'a paylaş" onClick={share} />
            </div>
          )}
        </div>

        {!lineup ? (
          <div className="rounded-4xl bg-ink-900">
            <Empty art={<EmptyGoal />} title="Takımlar kurulmadı">
              {me.isAdmin
                ? `"Geliyorum" diyen ${att.squad.length} kişiden en dengeli iki takımı kuralım.`
                : 'Yönetici kurayı çektiğinde takımlar burada görünecek.'}
            </Empty>
            {me.isAdmin && (
              <div className="px-5 pb-6">
                <Button size="lg" className="w-full" icon="dice" onClick={draw} disabled={att.squad.length < 4}>
                  Takımları kur
                </Button>
              </div>
            )}
          </div>
        ) : (
          <>
            <TeamsHeader
              match={match}
              isAdmin={me.isAdmin}
              onEdit={() => setSheet('teams')}
              averages={canSeeScores ? teamAverages(lineup, playersById) : null}
            />
            <Segmented value={view} onChange={setView} options={VIEW_OPTIONS} className="lg:hidden" />
            {view === 'saha' && (
              <>
                <Pitch
                  lineup={lineup}
                  playersById={playersById}
                  editable={me.isAdmin}
                  onSwap={swap}
                  statsById={statsById}
                  reserve={wide ? RESERVE_FIT : undefined}
                  drawKey={String(lineup.meta?.drawnAt ?? 'x')}
                />
                {me.isAdmin && !wide && (
                  <p className="flex items-center justify-center gap-2 text-center text-sm text-ink-400">
                    <Icon name="swap" size={16} />
                    Yer değiştirmek için kartı sürükle ya da iki karta sırayla dokun.
                  </p>
                )}
              </>
            )}
            {view === 'liste' && <LineupList lineup={lineup} playersById={playersById} />}
            {view === 'denge' && (
              <BalancePanel lineup={lineup} playersById={playersById} canSeeScores={canSeeScores} />
            )}
            {me.isAdmin && !wide && (
              <div className="grid grid-cols-2 gap-2">
                <Button size="lg" variant="ghost" icon="dice" onClick={draw}>
                  Tekrar kar
                </Button>
                <Button size="lg" icon="whistle" onClick={() => setSheet('result')}>
                  Sonucu gir
                </Button>
              </div>
            )}
          </>
        )}
      </section>

      <AnimatePresence>
        {drawing && <DrawOverlay names={att.squad.map((id) => playersById[id]?.name ?? '')} />}
      </AnimatePresence>

      <MatchFormSheet
        open={sheet === 'edit'}
        onClose={() => setSheet(null)}
        match={match}
        onSubmit={(body) => run('PATCH', `/matches/${match.id}`, body)}
        onCancelMatch={async () => {
          await run('POST', `/matches/${match.id}/cancel`);
          toast('Maç iptal edildi');
        }}
      />
      <TeamsSheet
        open={sheet === 'teams'}
        onClose={() => setSheet(null)}
        teams={match.teams}
        onSubmit={(teams) => run('PATCH', `/matches/${match.id}`, { teams })}
      />
      {lineup && (
        <ResultSheet
          open={sheet === 'result'}
          onClose={() => setSheet(null)}
          match={match}
          playersById={playersById}
          onSubmit={async (body) => {
            await run('POST', `/matches/${match.id}/result`, body);
            play('finalWhistle');
            if (body.scoreA + body.scoreB > 0) play('goal', { delay: 1.15 });
            toast('Sonuç kaydedildi. Oyuncular artık birbirini puanlayabilir.');
          }}
        />
      )}
    </div>
  );
}

function NoMatch({ group, onCreate, openMatch }) {
  const last = group.lastMatch;
  return (
    <div className="mx-auto max-w-xl space-y-6">
      {group.pendingRating && <RatingBanner pending={group.pendingRating} onOpen={() => openMatch(group.pendingRating.matchId)} />}
      <div>
        <p className="display-kicker">Şu an açık</p>
        <h1 className="display-xl">Maç yok</h1>
      </div>
      {last && (
        <button type="button" className="block w-full text-left" onClick={() => openMatch(last.id)}>
          <ScoreHero teams={last.teams} scoreA={last.scoreA} scoreB={last.scoreB}>
            <p className="text-center text-sm text-ink-300">Son maç. Kadroyu ve puanları görmek için dokun.</p>
          </ScoreHero>
        </button>
      )}
      <div className="rounded-4xl bg-ink-900">
        <Empty art={<EmptyGoal />} title={group.me.isAdmin ? 'Maç planla' : 'Maç planlanmadı'}>
          {group.me.isAdmin
            ? 'Tarihi ve sahayı gir; her hafta aynı gün oynuyorsanız "Her hafta" seç, maç kendiliğinden açılsın.'
            : 'Yönetici yeni maçı oluşturduğunda burada göreceksin.'}
        </Empty>
        {group.me.isAdmin && (
          <div className="px-5 pb-6">
            <Button size="lg" className="w-full" icon="plus" onClick={onCreate}>
              Maç oluştur
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

function RatingBanner({ pending, onOpen }) {
  return (
    <motion.button
      type="button"
      onClick={onOpen}
      initial={{ y: -10, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      whileTap={{ scale: 0.98 }}
      className="flex w-full items-center gap-3 rounded-4xl bg-paper p-4 text-left text-ink-950"
    >
      <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-ink-950 text-lime-400">
        <Icon name="star" />
      </span>
      <span className="flex-1">
        <span className="block font-display text-2xl font-extrabold uppercase leading-none">Son maçı puanla</span>
        <span className="text-sm text-ink-500">
          {pending.remaining} oyuncu puanını bekliyor. Maçın oyuncusu puanlarla seçilir.
        </span>
      </span>
      <Icon name="chevron" />
    </motion.button>
  );
}

// "Gelmiyor" ve "Cevap yok" listeleri bundan uzunsa ilk birkaç ad + "+N kişi" gösterilir.
// Genişletilmiş saha: üstü ölçülür, altta yalnız sabit alt menü payı; uzun kenar en çok kısa kenarın 2,1 katı.
const RESERVE_FIT = { bottom: 112, maxRatio: 2.1 };

/** CSS medya sorgusu eşleşiyor mu; pencere boyutu değişince güncellenir. */
function useMedia(query) {
  const [hit, setHit] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setHit(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [query]);
  return hit;
}

// Katılım penceresinde gelmeyenlerin sırası (gelenler her zaman üstte).
const SORT_OPTIONS = [
  { id: 'name', label: 'Ad' },
  { id: 'score', label: 'Güç' },
  { id: 'avg', label: 'Ort' },
];

const COLLAPSE_AT = 8;
const COLLAPSED_SHOW = 6;

function AttendanceBoard({ att, capacity, playersById, isAdmin, onSet, onAdd, onSwap, statsById }) {
  const [open, setOpen] = useState(false);
  const [swapIn, setSwapIn] = useState(null);
  const [expanded, setExpanded] = useState({});
  const fill = Math.min(1, att.squad.length / capacity);
  const groups = [
    { key: 'squad', label: 'Kadroda', ids: att.squad, tone: 'bg-lime-400 text-ink-950' },
    { key: 'bench', label: 'Yedekte', ids: att.bench, tone: 'bg-paper text-ink-950' },
    { key: 'not', label: 'Gelmiyor', ids: att.notGoing, tone: 'bg-ink-700 text-ink-300 line-through' },
    { key: 'silent', label: 'Cevap yok', ids: att.silent, tone: 'bg-ink-800 text-ink-400' },
  ];
  return (
    <div className="rounded-4xl bg-ink-900 p-5">
      <div className="flex items-baseline justify-between">
        <h3 className="font-display text-2xl font-extrabold uppercase">Katılım</h3>
        <span className="font-display text-2xl font-bold">
          {att.squad.length}
          <span className="text-ink-400">/{capacity}</span>
        </span>
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-ink-700">
        <motion.div
          className="h-full rounded-full bg-lime-400"
          initial={{ width: 0 }}
          animate={{ width: `${fill * 100}%` }}
          transition={{ type: 'spring', stiffness: 120, damping: 20 }}
        />
      </div>
      <div className="mt-4 space-y-3">
        {groups
          .filter((g) => g.ids.length)
          .map((g) => {
            const collapsible = (g.key === 'not' || g.key === 'silent') && g.ids.length > COLLAPSE_AT;
            const shown = collapsible && !expanded[g.key] ? g.ids.slice(0, COLLAPSED_SHOW) : g.ids;
            return (
              <div key={g.key}>
                <p className="mb-1.5 text-xs font-semibold text-ink-400">
                  {g.label} ({g.ids.length})
                </p>
                {g.key === 'bench' && (
                  <p className="-mt-1 mb-2 text-xs text-ink-400">
                    “Geliyorum” sırasına göre: kontenjan dolduktan sonra yazanlar yedekte.
                    {isAdmin ? ' Kadroya almak için yedekteki oyuncuya dokun.' : ''}
                  </p>
                )}
                <div className="flex flex-wrap gap-1.5">
                  <AnimatePresence>
                    {shown.map((id, i) => {
                      const swappable = isAdmin && g.key === 'bench';
                      const Tag = swappable ? motion.button : motion.span;
                      return (
                        <Tag
                          layout
                          key={id}
                          {...(swappable ? { type: 'button', onClick: () => setSwapIn(id) } : {})}
                          initial={{ scale: 0.6, opacity: 0 }}
                          animate={{ scale: 1, opacity: 1 }}
                          exit={{ scale: 0.6, opacity: 0 }}
                          className={`rounded-full px-3 py-1.5 text-sm font-medium ${g.tone} ${
                            swappable ? 'inline-flex items-center gap-1.5 hover:bg-white' : ''
                          }`}
                        >
                          {g.key === 'squad' || g.key === 'bench' ? `${i + 1}. ` : ''}
                          {playersById[id]?.name ?? '?'}
                          {swappable && <Icon name="swap" size={14} />}
                        </Tag>
                      );
                    })}
                  </AnimatePresence>
                  {collapsible && (
                    <button
                      type="button"
                      aria-expanded={Boolean(expanded[g.key])}
                      onClick={() => setExpanded((e) => ({ ...e, [g.key]: !e[g.key] }))}
                      className="rounded-full border border-dashed border-ink-600 px-3 py-1.5 text-sm font-medium text-ink-300 hover:border-lime-400 hover:text-lime-400"
                    >
                      {expanded[g.key] ? 'Daralt' : `+${g.ids.length - COLLAPSED_SHOW} kişi daha`}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
      </div>
      {isAdmin && (
        <>
          <Button variant="outline" size="sm" className="mt-4" icon="edit" onClick={() => setOpen(true)}>
            Katılımı düzenle
          </Button>
          <Sheet open={Boolean(swapIn)} onClose={() => setSwapIn(null)} kicker="Yedekten" title="Kadroya al">
            <p className="mb-4 text-sm text-ink-300">
              <span className="font-semibold text-ink-100">{playersById[swapIn]?.name}</span> kadroya girsin. Yerine kim
              yedeğe geçsin? Takımlar kurulduysa {playersById[swapIn]?.name} onun yerine oynar.
            </p>
            <div className="grid grid-cols-2 gap-2">
              {att.squad.map((id, i) => (
                <button
                  key={id}
                  type="button"
                  onClick={async () => {
                    const inId = swapIn;
                    setSwapIn(null);
                    await onSwap(inId, id);
                  }}
                  className="flex h-12 items-center gap-2 rounded-full bg-ink-800 px-4 text-left text-sm font-medium hover:bg-ink-700"
                >
                  <span className="text-ink-400">{i + 1}.</span>
                  <span className="truncate">{playersById[id]?.name ?? '?'}</span>
                </button>
              ))}
            </div>
          </Sheet>
          <AttendanceEditor
            open={open}
            onClose={() => setOpen(false)}
            att={att}
            playersById={playersById}
            onSet={onSet}
            onAdd={onAdd}
            statsById={statsById}
          />
        </>
      )}
    </div>
  );
}

/**
 * Yönetici katılımı herkes adına işaretler: telefonla haber veren, uygulamaya hiç girmemiş biri de olur.
 * Arama kutusuna havuzda olmayan bir ad yazılırsa mevki ve puanla havuza eklenip maça "geliyor" yazılır.
 */
function AttendanceEditor({ open, onClose, att, playersById, onSet, onAdd, statsById = {} }) {
  const [q, setQ] = useState('');
  const [draft, setDraft] = useState({ role: 'her', score: 65 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  useEffect(() => {
    if (!open) {
      setQ('');
      setError(null);
    }
  }, [open]);

  const norm = (s) => s.toLocaleLowerCase('tr-TR').trim();
  const query = norm(q);
  const players = Object.values(playersById).filter((p) => !p.archived);

  // Sıra pencere açılırken (ya da sıralama değişince) bir kez kurulur: gelenler üstte, sonra seçilen ölçüte göre.
  // Pencere açıkken birini işaretlemek sırayı oynatmaz; satır yerinde kalır.
  const [sortBy, setSortBy] = useState('name');
  const [order, setOrder] = useState([]);
  const latest = useRef({ players, att, statsById });
  latest.current = { players, att, statsById };
  useEffect(() => {
    if (!open) return;
    const { players: ps, att: a, statsById: st } = latest.current;
    const going = new Set([...a.squad, ...a.bench]);
    const key = (p) =>
      sortBy === 'score' ? -(p.score ?? -1) : sortBy === 'avg' ? -(st[p.id]?.avgRating ?? -1) : 0;
    const sorted = [...ps].sort(
      (x, y) =>
        Number(going.has(y.id)) - Number(going.has(x.id)) ||
        key(x) - key(y) ||
        x.name.localeCompare(y.name, 'tr'),
    );
    setOrder(sorted.map((p) => p.id));
  }, [open, sortBy]);
  const rank = new Map(order.map((id, i) => [id, i]));
  // Pencere açıkken eklenen yeni oyuncu en üstte görünsün.
  const ordered = [...players].sort((x, y) => (rank.get(x.id) ?? -1) - (rank.get(y.id) ?? -1));
  const shown = query ? ordered.filter((p) => norm(p.name).includes(query)) : ordered;
  const canAdd = query.length >= 2 && !players.some((p) => norm(p.name) === query);
  // Benzer adlar varken yazan kişi büyük ihtimalle arıyor: form ancak istenince açılır.
  const [adding, setAdding] = useState(false);
  useEffect(() => setAdding(false), [query]);
  const showForm = canAdd && (shown.length === 0 || adding);

  async function add(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onAdd({ name: q.trim(), role: draft.role, score: draft.score });
      setQ('');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      kicker="Yönetici"
      title="Katılım"
      tall
      actions={
        <div className="flex rounded-full bg-ink-800 p-1" role="radiogroup" aria-label="Sıralama">
          {SORT_OPTIONS.map((o) => (
            <button
              key={o.id}
              type="button"
              role="radio"
              aria-checked={sortBy === o.id}
              onClick={() => setSortBy(o.id)}
              className={`h-8 rounded-full px-3 text-xs font-semibold transition-colors ${
                sortBy === o.id ? 'bg-paper text-ink-950' : 'text-ink-300 hover:text-ink-100'
              }`}
            >
              {o.label}
            </button>
          ))}
        </div>
      }
    >
      <p className="mb-3 text-sm text-ink-300">
        Telefonla haber veren arkadaşları sen işaretle; listede yoksa adını yaz, havuza ekle. Yeşil nokta uygulamada, kırmızı nokta uygulamada değil demek.
      </p>
      {/* arama ve ekleme formu liste kayarken üstte kalır */}
      <div className="sticky -top-2 z-10 -mx-6 bg-ink-900 px-6 pb-2 pt-2">
      <label className="relative block">
        <Icon name="search" size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-400" />
        <input
          className="field pl-11"
          value={q}
          maxLength={30}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Ara ya da yeni ad yaz"
          aria-label="Oyuncu ara ya da yeni ad yaz"
        />
      </label>

      <AnimatePresence initial={false}>
        {canAdd && !showForm && (
          <motion.button
            key="ac"
            type="button"
            onClick={() => setAdding(true)}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="mt-3 flex h-11 w-full items-center gap-2 rounded-full border border-dashed border-ink-600 px-4 text-sm font-medium text-ink-200 hover:border-lime-400 hover:text-lime-400"
          >
            <Icon name="userPlus" size={18} />
            <span className="truncate">“{q.trim()}” adıyla yeni oyuncu ekle</span>
          </motion.button>
        )}
        {showForm && (
          <motion.form
            key="yeni"
            onSubmit={add}
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className="mt-3 space-y-3 rounded-3xl bg-ink-800 p-4">
              <p className="text-sm">
                <span className="font-semibold">{q.trim()}</span>
                <span className="text-ink-300"> havuzda yok. Mevkisini ve gücünü seç, maça yazalım.</span>
              </p>
              <div className="grid grid-cols-4 gap-2">
                {ROLES.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setDraft((d) => ({ ...d, role: r.id }))}
                    className={`h-10 rounded-full text-sm font-medium ${draft.role === r.id ? 'bg-lime-400 text-ink-950' : 'bg-ink-700'}`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-3">
                <input
                  type="range"
                  min="1"
                  max="99"
                  value={draft.score}
                  onChange={(e) => setDraft((d) => ({ ...d, score: Number(e.target.value) }))}
                  className="w-full accent-lime-400"
                  aria-label="Güç"
                />
                <span className="w-9 text-right font-display text-2xl font-extrabold leading-none text-lime-400">
                  {draft.score}
                </span>
              </div>
              {error && <p className="text-sm text-live">{error}</p>}
              <Button type="submit" icon="userPlus" className="w-full" loading={busy}>
                Havuza ekle, geliyor yaz
              </Button>
            </div>
          </motion.form>
        )}
      </AnimatePresence>

      </div>
      <ul className="divide-y divide-ink-700">
        {shown.map((p) => {
          const going = att.squad.includes(p.id) || att.bench.includes(p.id);
          const saidNo = att.notGoing.includes(p.id);
          return (
            <li key={p.id}>
              {/* Bir kişi ya geliyor ya gelmiyor: tek anahtar. Kapatınca cevabı silinir. */}
              <button
                type="button"
                role="switch"
                aria-checked={going}
                onClick={() => onSet(p.id, going ? null : true)}
                className="flex w-full items-center justify-between gap-3 py-3 text-left"
              >
                <span className="min-w-0">
                  <span className="flex items-center gap-2">
                    {/* yeşil: uygulamada hesabı var; kırmızı: hesabı yok, sen işaretliyorsun */}
                    <span
                      className={`h-2 w-2 shrink-0 rounded-full ${p.claimedBy ? 'bg-lime-400 shadow-[0_0_8px_rgba(210,255,60,.7)]' : 'bg-live'}`}
                      title={p.claimedBy ? 'Uygulamada' : 'Uygulamada değil'}
                      aria-label={p.claimedBy ? 'Uygulamada' : 'Uygulamada değil'}
                    />
                    <span className={`truncate font-medium ${going ? '' : 'text-ink-300'}`}>{p.name}</span>
                  </span>
                  <PlayerFacts player={p} stats={statsById[p.id]} saidNo={saidNo} />
                </span>
                {/* Anahtar yazısız: açıkken içinde tik, kapalıyken boş. */}
                <span
                  aria-hidden
                  className={`relative h-8 w-14 shrink-0 rounded-full transition-colors ${going ? 'bg-lime-400' : 'bg-ink-700'}`}
                >
                  <motion.span
                    className={`absolute top-1 grid h-6 w-6 place-items-center rounded-full ${going ? 'bg-ink-950 text-lime-400' : 'bg-ink-400'}`}
                    animate={{ left: going ? 28 : 4 }}
                    transition={{ type: 'spring', stiffness: 600, damping: 36 }}
                  >
                    {going && <Icon name="check" size={14} strokeWidth={3} />}
                  </motion.span>
                </span>
              </button>
            </li>
          );
        })}
        {!shown.length && !canAdd && <li className="py-4 text-sm text-ink-400">Bu adla oyuncu yok.</li>}
      </ul>
    </Sheet>
  );
}

/** Takımların ortalama gücü (puanı bilinmeyen oyuncu sayılmaz). */
function teamAverages(lineup, playersById) {
  return lineup.teams.map((t) => {
    const scores = ROWS.flatMap((r) => t.slots[r])
      .map((id) => playersById[id]?.score)
      .filter((x) => x != null);
    return scores.length ? scores.reduce((s, x) => s + x, 0) / scores.length : null;
  });
}

/** Katılım satırının alt bilgisi: mevki (kaleci öne çıkar), güç, arkadaş puanı ortalaması. */
function PlayerFacts({ player, stats, saidNo }) {
  const role = ROLE_BY_ID[player.role];
  const avg = stats?.avgRating;
  return (
    <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 pl-4 text-xs text-ink-400">
      <span className={player.role === 'kaleci' ? 'font-semibold text-lime-400' : ''}>{role?.label ?? 'Her yer'}</span>
      {player.score != null && (
        <span>
          Güç <span className="font-display text-sm font-bold text-ink-100">{player.score}</span>
        </span>
      )}
      <span>
        Ort <span className="font-display text-sm font-bold text-ink-100">{avg != null ? fmtNum(avg, 1) : '–'}</span>
      </span>
      {saidNo && <span className="text-live">Gelemem dedi</span>}
    </span>
  );
}

function TeamsHeader({ match, isAdmin, onEdit, averages }) {
  return (
    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 rounded-4xl bg-ink-900 p-3">
      {match.teams.map((t, i) => (
        <div key={i} className={`flex min-w-0 items-center gap-2 ${i === 1 ? 'order-3 flex-row-reverse text-right' : ''}`}>
          <TeamBadge color={t.color} name={t.name} size={36} />
          <span className="min-w-0">
            <span className="block truncate font-display text-lg font-extrabold uppercase leading-none">{t.name}</span>
            {averages?.[i] != null && (
              <span className="mt-0.5 block text-xs text-ink-400">
                Ortalama güç{' '}
                <span className="font-display text-sm font-extrabold text-lime-400">{fmtNum(averages[i], 1)}</span>
              </span>
            )}
          </span>
        </div>
      ))}
      <div className="order-2">
        {isAdmin ? (
          <IconButton icon="edit" label="Takım adlarını ve renklerini değiştir" size={40} onClick={onEdit} />
        ) : (
          <span className="font-display text-lg font-extrabold text-ink-400">VS</span>
        )}
      </div>
    </div>
  );
}

function LineupList({ lineup, playersById }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {lineup.teams.map((t, i) => (
        <div key={i} className="rounded-4xl bg-ink-900 p-4">
          <div className="mb-3 flex items-center gap-2">
            <TeamBadge color={t.color} name={t.name} size={30} />
            <span className="font-display text-xl font-extrabold uppercase">{t.name}</span>
          </div>
          {ROWS.map((row) =>
            t.slots[row].map((id) => {
              const p = playersById[id];
              return (
                <div key={id} className="flex items-center justify-between border-t border-ink-700 py-2 text-sm">
                  <span className="font-medium">{p?.name}</span>
                  <span className="text-ink-400">
                    {row === 'gk' ? 'Kaleci' : row === 'def' ? 'Defans' : 'Hücum'}
                    {p?.score != null ? `, ${p.score}` : ''}
                  </span>
                </div>
              );
            }),
          )}
        </div>
      ))}
    </div>
  );
}

function BalancePanel({ lineup, playersById, canSeeScores }) {
  if (!canSeeScores) {
    return (
      <div className="rounded-4xl bg-ink-900 p-5 text-sm text-ink-300">
        Puanlar yalnız yöneticiye açık. Takımlar puanlara göre dengelendi
        {lineup.meta?.exact ? '; tüm olası bölünmeler denenerek en dengeli olanı seçildi.' : '.'}
      </div>
    );
  }
  const stats = lineup.teams.map((t) => {
    const score = (ids) => ids.map((id) => playersById[id]?.score ?? 0);
    const avg = (arr) => (arr.length ? arr.reduce((s, x) => s + x, 0) / arr.length : null);
    const all = score(ROWS.flatMap((r) => t.slots[r]));
    return {
      total: all.reduce((s, x) => s + x, 0),
      avg: avg(all),
      def: avg(score([...t.slots.gk, ...t.slots.def])),
      att: avg(score(t.slots.att)),
    };
  });
  const verdict = balanceVerdict(stats[0].total, stats[1].total);
  const tone = { iyi: 'bg-lime-400 text-ink-950', orta: 'bg-paper text-ink-950', kotu: 'bg-live text-white' }[verdict.level];
  return (
    <div className="space-y-4 rounded-4xl bg-ink-900 p-5">
      <div className="flex items-center justify-between">
        <span className={`rounded-full px-4 py-1.5 text-sm font-bold ${tone}`}>{verdict.label}</span>
        <span className="text-sm text-ink-300">
          {verdict.diff} puan fark{lineup.meta?.exact ? ', kesin en iyi bölünme' : ''}
        </span>
      </div>
      <TeamCompare
        teams={lineup.teams}
        rows={[
          { label: 'Toplam', a: stats[0].total, b: stats[1].total, fmt: (n) => n },
          { label: 'Ortalama', a: stats[0].avg, b: stats[1].avg, fmt: (n) => fmtNum(n) },
          { label: 'Defans', a: stats[0].def, b: stats[1].def, fmt: (n) => fmtNum(n) },
          { label: 'Hücum', a: stats[0].att, b: stats[1].att, fmt: (n) => fmtNum(n) },
        ]}
      />
      {lineup.meta?.alternatives > 1 && (
        <p className="text-xs text-ink-400">
          Bu kadar dengeli {lineup.meta.alternatives} farklı bölünme var; “Tekrar kar” her seferinde başka birini seçer.
        </p>
      )}
    </div>
  );
}

// ---------- formlar ----------

function MatchFormSheet({ open, onClose, match, onSubmit, onCancelMatch }) {
  const nextWeek = () => {
    const d = new Date();
    d.setDate(d.getDate() + ((2 - d.getDay() + 7) % 7 || 7));
    d.setHours(21, 0, 0, 0);
    return d.getTime();
  };
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const f = form ?? {
    startsAt: match?.startsAt ?? nextWeek(),
    place: match?.place ?? '',
    capacity: match?.capacity ?? 14,
    repeat: false,
  };
  const set = (k, v) => setForm({ ...f, [k]: v });
  const startsAtMs = f.startsAt;

  async function submit(e) {
    e.preventDefault();
    if (f.repeat && !startsAtMs) {
      setError('Her hafta tekrarlanacak maç için gün ve saat seç.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onSubmit({
        startsAt: startsAtMs,
        place: f.place,
        capacity: Number(f.capacity),
        ...(match ? {} : { repeat: f.repeat }),
      });
      setForm(null);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open={open}
      onClose={() => {
        setForm(null);
        onClose();
      }}
      kicker={match ? 'Düzenle' : 'Yeni'}
      title="Maç"
    >
      <form onSubmit={submit} className="space-y-4">
        <div>
          <span className="label">Gün ve saat</span>
          {/* Yeni maç geçmişe kurulamaz; düzenlemede (sonucu bekleyen maç) kısıt yok. */}
          <DateTimeField value={f.startsAt} min={match ? undefined : Date.now()} onChange={(v) => set('startsAt', v)} />
        </div>
        <Field label="Saha">
          <input
            className="field"
            value={f.place}
            onChange={(e) => set('place', e.target.value)}
            placeholder="ornek: Yıldız Halı Saha, 2 numara"
            maxLength={60}
          />
        </Field>
        <Field label="Kontenjan" hint="Bundan fazlası yedek listesine düşer.">
          <Stepper value={Number(f.capacity)} min={4} max={30} step={2} onChange={(v) => set('capacity', v)} suffix="kişi" />
        </Field>
        {!match && (
          <div>
            <span className="label">Tekrar</span>
            <Segmented
              value={f.repeat ? 'weekly' : 'once'}
              onChange={(v) => set('repeat', v === 'weekly')}
              options={[
                { value: 'once', label: 'Tek sefer' },
                { value: 'weekly', label: 'Her hafta' },
              ]}
            />
            <p className="mt-2 text-xs text-ink-400">
              {f.repeat && startsAtMs
                ? `${fmtSchedule({ weekday: new Date(startsAtMs).getDay(), minute: new Date(startsAtMs).getHours() * 60 + new Date(startsAtMs).getMinutes() })}: her haftanın maçı kendiliğinden açılır, gruptakiler o maça ayrıca "geliyorum" der. Grup sekmesinden durdurabilirsin.`
                : 'Gruptaki herkes oyuncu havuzunda; bu maça kimin geleceğini "geliyorum" diyenler belirler.'}
            </p>
          </div>
        )}
        {match?.scheduleId && (
          <p className="flex items-start gap-2 rounded-2xl bg-ink-800 px-4 py-3 text-xs text-ink-300">
            <Icon name="repeat" size={16} className="mt-0.5 shrink-0 text-lime-400" />
            Bu maç düzenli maçtan açıldı. Burada yaptığın değişiklik yalnız bu haftayı etkiler; her haftayı değiştirmek için
            Grup sekmesindeki Düzenli maçlar bölümünü kullan.
          </p>
        )}
        {error && <p className="text-sm text-live">{error}</p>}
        <Button type="submit" size="lg" className="w-full" loading={busy}>
          {match ? 'Kaydet' : f.repeat ? 'Düzenli maçı kur' : 'Maçı oluştur'}
        </Button>
        {match && onCancelMatch && (
          <Button
            variant="danger"
            className="w-full"
            onClick={async () => {
              if (!window.confirm('Bu maç iptal edilsin mi? Katılım ve kadro silinmez ama maç kapanır.')) return;
              await onCancelMatch();
              onClose();
            }}
          >
            Maçı iptal et
          </Button>
        )}
      </form>
    </Sheet>
  );
}

function TeamsSheet({ open, onClose, teams, onSubmit }) {
  const [draft, setDraft] = useState(null);
  const d = draft ?? teams.map((t) => ({ name: t.name, color: t.color }));
  const set = (i, patch) => setDraft(d.map((t, j) => (j === i ? { ...t, ...patch } : t)));
  const [busy, setBusy] = useState(false);

  return (
    <Sheet
      open={open}
      onClose={() => {
        setDraft(null);
        onClose();
      }}
      kicker="Bu haftanın"
      title="Takımları"
    >
      <div className="space-y-6">
        {d.map((t, i) => (
          <div key={i} className="space-y-3">
            <div className="flex items-center gap-3">
              <TeamBadge color={t.color} name={t.name} size={44} />
              <input
                className="field flex-1 font-display text-xl font-bold uppercase"
                value={t.name}
                maxLength={24}
                onChange={(e) => set(i, { name: e.target.value })}
                aria-label={`${i + 1}. takımın adı`}
              />
              <IconButton
                icon="dice"
                label="Rastgele isim"
                onClick={() => set(i, { name: randomTeamName(Math.random, d.map((x) => x.name)) })}
              />
            </div>
            <div className="flex gap-2">
              {BIB_COLORS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  aria-label={c.label}
                  aria-pressed={t.color === c.id}
                  disabled={d[1 - i].color === c.id}
                  onClick={() => set(i, { color: c.id })}
                  className={`h-10 w-10 rounded-full border-2 transition-transform disabled:opacity-20 ${
                    t.color === c.id ? 'scale-110 border-lime-400' : 'border-ink-600'
                  }`}
                  style={{ background: c.hex }}
                />
              ))}
            </div>
          </div>
        ))}
        <Button
          size="lg"
          className="w-full"
          loading={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await onSubmit(d);
              setDraft(null);
              onClose();
            } finally {
              setBusy(false);
            }
          }}
        >
          Kaydet
        </Button>
      </div>
    </Sheet>
  );
}

function ResultSheet({ open, onClose, match, playersById, onSubmit }) {
  const [score, setScore] = useState([0, 0]);
  const [goals, setGoals] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const teamOf = (t) => ROWS.flatMap((r) => match.lineup.teams[t].slots[r]);
  const goalSum = (t) => teamOf(t).reduce((s, id) => s + (goals[id] ?? 0), 0);

  return (
    <Sheet open={open} onClose={onClose} kicker="Maç bitti" title="Sonuç" wide>
      <div className="grid grid-cols-2 gap-3">
        {match.teams.map((t, i) => (
          <div key={i} className="flex flex-col items-center rounded-3xl bg-ink-800 p-4">
            <TeamBadge color={t.color} name={t.name} size={40} />
            <span className="mt-2 line-clamp-1 font-display text-lg font-extrabold uppercase">{t.name}</span>
            <div className="mt-2 flex items-center gap-3">
              <IconButton icon="minus" label="Azalt" size={40} onClick={() => setScore((s) => s.map((x, j) => (j === i ? Math.max(0, x - 1) : x)))} />
              <motion.span key={score[i]} initial={{ scale: 1.4 }} animate={{ scale: 1 }} className="w-14 text-center font-display text-6xl font-extrabold leading-none">
                {score[i]}
              </motion.span>
              <IconButton icon="plus" label="Artır" variant="lime" size={40} onClick={() => setScore((s) => s.map((x, j) => (j === i ? Math.min(99, x + 1) : x)))} />
            </div>
          </div>
        ))}
      </div>

      <h3 className="mt-6 font-display text-2xl font-extrabold uppercase">Golcüler</h3>
      <p className="text-sm text-ink-400">İsteğe bağlı. Gol krallığı tablosu buradan hesaplanır.</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {[0, 1].map((t) => (
          <div key={t} className="rounded-3xl bg-ink-800 p-3">
            <p className="mb-2 text-xs font-semibold text-ink-400">
              {match.teams[t].name}: {goalSum(t)}/{score[t]} gol yazıldı
            </p>
            {teamOf(t).map((id) => (
              <div key={id} className="flex items-center justify-between py-0.5">
                <span className="truncate text-sm font-medium">{playersById[id]?.name}</span>
                <span className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label="Gol azalt"
                    className="grid h-10 w-10 place-items-center rounded-full bg-ink-700"
                    onClick={() => setGoals((g) => ({ ...g, [id]: Math.max(0, (g[id] ?? 0) - 1) }))}
                  >
                    <Icon name="minus" size={14} />
                  </button>
                  <span className="w-5 text-center font-display text-xl font-bold">{goals[id] ?? 0}</span>
                  <button
                    type="button"
                    aria-label="Gol ekle"
                    disabled={goalSum(t) >= score[t]}
                    className="grid h-10 w-10 place-items-center rounded-full bg-lime-400 text-ink-950 disabled:opacity-30"
                    onClick={() => setGoals((g) => ({ ...g, [id]: (g[id] ?? 0) + 1 }))}
                  >
                    <Icon name="plus" size={14} />
                  </button>
                </span>
              </div>
            ))}
          </div>
        ))}
      </div>
      {error && <p className="mt-3 text-sm text-live">{error}</p>}
      <Button
        size="lg"
        className="mt-5 w-full"
        icon="whistle"
        loading={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            const g = Object.fromEntries(Object.entries(goals).filter(([, n]) => n > 0));
            await onSubmit({ scoreA: score[0], scoreB: score[1], goals: g });
            onClose();
          } catch (e) {
            setError(e.message);
          } finally {
            setBusy(false);
          }
        }}
      >
        Maçı bitir
      </Button>
    </Sheet>
  );
}

export function Stepper({ value, min, max, step = 1, onChange, suffix }) {
  return (
    <div className="flex items-center justify-between rounded-2xl border border-ink-600 bg-ink-800 p-1.5">
      <IconButton icon="minus" label="Azalt" size={40} onClick={() => onChange(Math.max(min, value - step))} />
      <span className="font-display text-3xl font-extrabold">
        {value} <span className="text-base font-medium text-ink-400">{suffix}</span>
      </span>
      <IconButton icon="plus" label="Artır" variant="lime" size={40} onClick={() => onChange(Math.min(max, value + step))} />
    </div>
  );
}
