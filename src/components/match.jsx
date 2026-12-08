import { motion } from 'framer-motion';
import { BIB_BY_ID } from '../lib/constants';
import { fmtDay, fmtTime, fmtWeekday } from '../lib/format';
import { TeamBadge } from './ui';

/**
 * Referanstaki "VS" bilet kartı: üstte lime zemin üzerinde iki takım,
 * altta çentikli beyaz şerit (saha / saat / kontenjan).
 */
export function MatchTicket({ teams, startsAt, place, going, capacity, onClick, tone = 'lime' }) {
  const inSquad = Math.min(going, capacity);
  const bench = Math.max(0, going - capacity);
  const Comp = onClick ? motion.button : motion.div;
  return (
    <Comp
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      whileTap={onClick ? { scale: 0.985 } : undefined}
      className="relative block w-full text-left"
    >
      <div
        className={`relative rounded-t-[28px] px-5 pb-6 pt-5 ${
          tone === 'lime' ? 'bg-gradient-to-br from-lime-400 to-lime-500 text-ink-950' : 'bg-ink-700 text-ink-100'
        }`}
      >
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
          <TeamSide team={teams[0]} />
          <span className="grid h-12 w-12 place-items-center rounded-full bg-ink-950 font-display text-lg font-extrabold text-ink-100">
            VS
          </span>
          <TeamSide team={teams[1]} />
        </div>
      </div>
      {/* çentikler: biletin yırtılma çizgisi */}
      <div className="relative -mt-3 rounded-b-[28px] bg-paper px-3 pb-3 pt-4 text-ink-950">
        <span className="absolute -left-3 -top-3 h-6 w-6 rounded-full bg-ink-950" />
        <span className="absolute -right-3 -top-3 h-6 w-6 rounded-full bg-ink-950" />
        <div className="grid grid-cols-3 gap-2">
          <TicketCell>
            <span className="line-clamp-2 font-display text-base font-bold uppercase leading-tight">
              {place || 'Saha belirlenmedi'}
            </span>
          </TicketCell>
          <TicketCell center>
            <span className="font-display text-4xl font-extrabold leading-none">{fmtTime(startsAt)}</span>
            <span className="mt-1 text-xs font-medium text-ink-500">
              {startsAt ? `${fmtDay(startsAt)} ${fmtWeekday(startsAt)}` : 'Tarih yok'}
            </span>
          </TicketCell>
          <TicketCell>
            <span className="font-display text-3xl font-extrabold leading-none">
              {inSquad}
              <span className="text-lg text-ink-400">/{capacity}</span>
            </span>
            <span className="mt-1 text-xs font-medium text-ink-500">
              {bench ? `kadroda, +${bench} yedek` : 'kadroda'}
            </span>
          </TicketCell>
        </div>
      </div>
    </Comp>
  );
}

function TeamSide({ team }) {
  return (
    <div className="flex min-w-0 flex-col items-center text-center">
      <TeamBadge color={team.color} name={team.name} size={46} />
      <span className="mt-2 line-clamp-2 font-display text-lg font-extrabold uppercase leading-[0.95]">
        {team.name}
      </span>
    </div>
  );
}

function TicketCell({ children, center }) {
  return (
    <div
      className={`flex min-h-[84px] flex-col justify-center rounded-2xl border border-dashed border-ink-300/70 px-2 py-2 ${
        center ? 'items-center text-center' : 'items-center text-center'
      }`}
    >
      {children}
    </div>
  );
}

/** Büyük skor: "3:2" iki takım adıyla. */
export function ScoreHero({ teams, scoreA, scoreB, children }) {
  const winner = scoreA === scoreB ? null : scoreA > scoreB ? 0 : 1;
  return (
    <div className="relative overflow-hidden rounded-4xl bg-ink-900 px-5 pb-5 pt-6">
      <div
        className="pointer-events-none absolute -top-24 left-1/2 h-48 w-72 -translate-x-1/2 rounded-full opacity-30 blur-3xl"
        style={{ background: BIB_BY_ID[teams[winner ?? 0].color]?.hex }}
      />
      <div className="relative grid grid-cols-[1fr_auto_1fr] items-center gap-3">
        {teams.map((t, i) => (
          <div key={i} className={`flex min-w-0 flex-col items-center text-center ${i === 1 ? 'order-3' : ''}`}>
            <TeamBadge color={t.color} name={t.name} size={52} />
            <span className="mt-2 line-clamp-2 font-display text-lg font-extrabold uppercase leading-[0.95]">
              {t.name}
            </span>
            {winner === i && <span className="mt-1 text-xs font-semibold text-lime-400">Kazandı</span>}
          </div>
        ))}
        <motion.div
          className="order-2 font-display text-[64px] font-extrabold leading-none tracking-tight sm:text-[80px]"
          initial={{ scale: 0.6, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: 'spring', stiffness: 300, damping: 18 }}
        >
          {scoreA ?? '–'}:{scoreB ?? '–'}
        </motion.div>
      </div>
      {children && <div className="relative mt-5">{children}</div>}
    </div>
  );
}

/** Son maçların sonucu: G (lime), B (beyaz), M (gri). */
export function FormSquares({ form = [], size = 14 }) {
  const map = {
    G: { bg: 'bg-lime-400', label: 'Galibiyet' },
    B: { bg: 'bg-paper', label: 'Beraberlik' },
    M: { bg: 'bg-ink-500', label: 'Mağlubiyet' },
  };
  return (
    <span className="inline-flex gap-1" aria-label={`Son maçlar: ${form.map((f) => map[f].label).join(', ')}`}>
      {form.map((f, i) => (
        <span key={i} title={map[f].label} className={`rounded-[3px] ${map[f].bg}`} style={{ width: size, height: size }} />
      ))}
    </span>
  );
}

/** Referanstaki yüzde kutucukları: lime / beyaz / lime. */
export function StatTiles({ items }) {
  const tones = ['bg-lime-400 text-ink-950', 'bg-paper text-ink-950', 'bg-lime-300 text-ink-950'];
  return (
    <div className="grid grid-cols-3 gap-2">
      {items.map((it, i) => (
        <motion.div
          key={it.label}
          className={`flex min-h-[88px] flex-col justify-end rounded-3xl p-3 ${tones[i % 3]}`}
          initial={{ y: 12, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ delay: i * 0.06 }}
        >
          <span className="font-display text-3xl font-extrabold leading-none">{it.value}</span>
          <span className="mt-1 text-xs font-semibold leading-tight opacity-70">{it.label}</span>
        </motion.div>
      ))}
    </div>
  );
}

/** İki takımın defans / hücum / genel ortalama karşılaştırması. */
export function TeamCompare({ teams, rows }) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-sm font-semibold">
        <span className="flex items-center gap-2">
          <span className="h-3 w-3 rounded-full" style={{ background: BIB_BY_ID[teams[0].color]?.hex }} />
          {teams[0].name}
        </span>
        <span className="flex items-center gap-2">
          {teams[1].name}
          <span className="h-3 w-3 rounded-full" style={{ background: BIB_BY_ID[teams[1].color]?.hex }} />
        </span>
      </div>
      {rows.map((r) => {
        const total = (r.a ?? 0) + (r.b ?? 0) || 1;
        const pa = ((r.a ?? 0) / total) * 100;
        return (
          <div key={r.label}>
            <div className="mb-1 flex justify-between font-display text-lg font-bold leading-none">
              <span>{r.a == null ? '–' : r.fmt(r.a)}</span>
              <span className="text-sm font-medium text-ink-400">{r.label}</span>
              <span>{r.b == null ? '–' : r.fmt(r.b)}</span>
            </div>
            <div className="flex h-2 gap-1 overflow-hidden rounded-full">
              <motion.span
                className="rounded-full"
                style={{ background: BIB_BY_ID[teams[0].color]?.hex }}
                initial={{ width: '50%' }}
                animate={{ width: `${pa}%` }}
                transition={{ type: 'spring', stiffness: 120, damping: 20 }}
              />
              <span className="flex-1 rounded-full" style={{ background: BIB_BY_ID[teams[1].color]?.hex }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}
