import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './ui/Icon';
import { capitalize, fmtMinute } from '../lib/format';

// Tarayıcının kendi tarih seçicisi temaya uymuyor (beyaz açılır pencere, her tarayıcıda farklı).
// Bunun yerine sheet içinde açılan takvim + saat şeridi. Değerler tarayıcının yerel saatiyle (ms).

const DAY_HEAD = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];
const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const STEP = 30;
// Şeridin iki ucu yumuşakça kaybolsun: kaydırılabildiği belli olur, düğmeler kenarda kesik durmaz.
const EDGE_FADE = 'linear-gradient(to right, transparent, #000 24px, #000 calc(100% - 24px), transparent)';
const SLOTS = Array.from({ length: (24 * 60) / STEP }, (_, i) => i * STEP);

const startOfDay = (ms) => {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};
const minuteOf = (ms) => {
  const d = new Date(ms);
  return d.getHours() * 60 + d.getMinutes();
};
const withMinute = (dayMs, minute) => {
  const d = new Date(dayMs);
  d.setHours(Math.floor(minute / 60), minute % 60, 0, 0);
  return d.getTime();
};

function fmtDayLong(ms) {
  const d = new Date(ms);
  const today = startOfDay(Date.now());
  const day = startOfDay(ms);
  const near = day === today ? 'Bugün' : day === today + 86400000 ? 'Yarın' : null;
  const wd = capitalize(d.toLocaleDateString('tr-TR', { weekday: 'long' }));
  return near ? `${near}, ${d.getDate()} ${MONTHS[d.getMonth()]}` : `${wd}, ${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

/**
 * Tarih + saat alanı. Kapalıyken seçili günü ve saati gösterir, dokununca takvim ve saat şeridi açılır.
 * @param {{ value: number|null, onChange: (ms: number) => void, min?: number, defaultMinute?: number }} props
 */
export function DateTimeField({ value, onChange, min, defaultMinute = 21 * 60 }) {
  const [open, setOpen] = useState(false);
  const minute = value ? minuteOf(value) : defaultMinute;

  return (
    <div className="rounded-2xl border border-ink-600 bg-ink-800 transition-colors has-[:focus-visible]:border-lime-400">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center gap-3 px-4 py-3 text-left focus:outline-none"
      >
        <Icon name="calendar" size={20} className="shrink-0 text-lime-400" />
        <span className="min-w-0 flex-1 truncate text-base text-ink-100">{value ? fmtDayLong(value) : 'Gün seç'}</span>
        <span className="font-display text-2xl font-extrabold leading-none text-lime-400">{fmtMinute(minute)}</span>
        <Icon
          name="chevron"
          size={18}
          className={`shrink-0 text-ink-400 transition-transform ${open ? '-rotate-90' : 'rotate-90'}`}
        />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.25, 0.1, 0.25, 1] }}
            className="overflow-hidden"
          >
            <div className="border-t border-ink-700 px-3 pb-4 pt-3">
              <Calendar
                value={value}
                min={min}
                onPick={(day) => onChange(withMinute(day, minute))}
              />
              <TimeStrip
                className="mt-4"
                label="Saat"
                value={minute}
                isDisabled={(m) => min != null && value != null && withMinute(startOfDay(value), m) < min}
                onChange={(m) => onChange(withMinute(startOfDay(value ?? Date.now()), m))}
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Calendar({ value, min, onPick }) {
  const base = new Date(value ?? Date.now());
  const [view, setView] = useState({ y: base.getFullYear(), m: base.getMonth() });
  const today = startOfDay(Date.now());
  const minDay = min != null ? startOfDay(min) : null;
  const selected = value ? startOfDay(value) : null;

  const cells = useMemo(() => {
    const first = new Date(view.y, view.m, 1);
    const lead = (first.getDay() + 6) % 7; // pazartesi başlangıç
    const days = new Date(view.y, view.m + 1, 0).getDate();
    return [
      ...Array.from({ length: lead }, () => null),
      ...Array.from({ length: days }, (_, i) => new Date(view.y, view.m, i + 1).getTime()),
    ];
  }, [view]);

  const shift = (n) => setView(({ y, m }) => ({ y: m + n < 0 ? y - 1 : m + n > 11 ? y + 1 : y, m: (m + n + 12) % 12 }));
  const canBack = minDay == null || new Date(view.y, view.m, 1).getTime() > minDay;

  return (
    <div>
      <div className="mb-2 flex items-center justify-between px-1">
        <button
          type="button"
          onClick={() => shift(-1)}
          disabled={!canBack}
          aria-label="Önceki ay"
          className="grid h-9 w-9 place-items-center rounded-full text-ink-200 hover:bg-ink-700 disabled:opacity-30"
        >
          <Icon name="back" size={18} />
        </button>
        <p className="font-display text-xl font-extrabold uppercase tracking-wide">
          {MONTHS[view.m]} <span className="text-ink-400">{view.y}</span>
        </p>
        <button
          type="button"
          onClick={() => shift(1)}
          aria-label="Sonraki ay"
          className="grid h-9 w-9 place-items-center rounded-full text-ink-200 hover:bg-ink-700"
        >
          <Icon name="chevron" size={18} />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center">
        {DAY_HEAD.map((d) => (
          <span key={d} className="pb-1 text-[11px] font-semibold text-ink-400">
            {d}
          </span>
        ))}
        {cells.map((day, i) => {
          if (day == null) return <span key={`e${i}`} />;
          const past = minDay != null && day < minDay;
          const isSel = day === selected;
          const isToday = day === today;
          return (
            <button
              key={day}
              type="button"
              disabled={past}
              onClick={() => onPick(day)}
              aria-pressed={isSel}
              aria-label={fmtDayLong(day)}
              className={`relative mx-auto grid h-10 w-10 place-items-center rounded-full font-display text-lg font-bold transition-colors ${
                isSel
                  ? 'bg-lime-400 text-ink-950'
                  : past
                    ? 'text-ink-600'
                    : 'text-ink-100 hover:bg-ink-700'
              }`}
            >
              {new Date(day).getDate()}
              {isToday && !isSel && <span className="absolute bottom-1 h-1 w-1 rounded-full bg-lime-400" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Yatay kaydırılan saat şeridi (30 dakikada bir). Açılınca seçili saat ortaya gelir.
 * @param {{ value: number, onChange: (minute: number) => void, isDisabled?: (minute: number) => boolean }} props
 */
export function TimeStrip({ value, onChange, isDisabled, label, className = '' }) {
  const scroller = useRef(null);
  const slots = SLOTS.includes(value) ? SLOTS : [...SLOTS, value].sort((a, b) => a - b);

  useEffect(() => {
    const box = scroller.current;
    const el = box?.querySelector('[aria-pressed="true"]');
    if (box && el) box.scrollLeft = el.offsetLeft - box.clientWidth / 2 + el.clientWidth / 2;
  }, [value]);

  return (
    <div className={className}>
      {label && <p className="mb-2 px-1 text-[11px] font-semibold text-ink-400">{label}</p>}
      <div
        ref={scroller}
        className="relative flex snap-x gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        style={{ WebkitMaskImage: EDGE_FADE, maskImage: EDGE_FADE }}
        role="group"
        aria-label="Saat"
      >
        {slots.map((m) => {
          const sel = m === value;
          const off = isDisabled?.(m);
          return (
            <button
              key={m}
              type="button"
              aria-pressed={sel}
              disabled={off}
              onClick={() => onChange(m)}
              className={`shrink-0 snap-center rounded-full px-3.5 py-2 font-display text-lg font-bold transition-colors ${
                sel ? 'bg-lime-400 text-ink-950' : off ? 'bg-ink-800 text-ink-600' : 'bg-ink-700 text-ink-100 hover:bg-ink-600'
              }`}
            >
              {fmtMinute(m)}
            </button>
          );
        })}
      </div>
    </div>
  );
}
