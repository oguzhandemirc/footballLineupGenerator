import { motion } from 'framer-motion';

export function Ball({ r = 12 }) {
  return (
    <g>
      <circle r={r} fill="#F4F4F0" stroke="#070708" strokeWidth="1.2" />
      <path
        d={`M0 ${-r * 0.42}L${r * 0.4} ${-r * 0.13}L${r * 0.25} ${r * 0.34}H${-r * 0.25}L${-r * 0.4} ${-r * 0.13}z`}
        fill="#070708"
      />
      <path
        d={`M0 ${-r * 0.42}V${-r}M${r * 0.4} ${-r * 0.13}L${r * 0.95} ${-r * 0.3}M${r * 0.25} ${r * 0.34}L${r * 0.6} ${r * 0.8}M${-r * 0.25} ${r * 0.34}L${-r * 0.6} ${r * 0.8}M${-r * 0.4} ${-r * 0.13}L${-r * 0.95} ${-r * 0.3}`}
        stroke="#070708"
        strokeWidth="1"
      />
    </g>
  );
}

/** Kura çekilirken tam ekran kısa animasyon: dönen top, havada karışan kartlar. */
export function DrawOverlay({ names = [] }) {
  return (
    <motion.div
      className="fixed inset-0 z-40 grid place-items-center bg-ink-950/85 backdrop-blur-sm"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
    >
      <div className="relative flex flex-col items-center">
        <div className="relative h-44 w-64">
          {names.slice(0, 8).map((n, i) => (
            <motion.div
              key={n + i}
              className="absolute left-1/2 top-1/2 grid h-20 w-14 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-lg border border-lime-400/40 bg-ink-800 px-1 text-center font-display text-[11px] font-bold uppercase leading-none"
              initial={{ x: 0, y: 0, rotate: 0 }}
              animate={{
                x: [0, (i % 2 ? 1 : -1) * (40 + i * 8), 0],
                y: [0, -30 + (i % 3) * 20, 0],
                rotate: [0, (i % 2 ? 1 : -1) * 18, 0],
              }}
              transition={{ duration: 0.9, repeat: Infinity, delay: i * 0.05, ease: 'easeInOut' }}
            >
              {n}
            </motion.div>
          ))}
          <motion.svg
            viewBox="-14 -14 28 28"
            className="absolute left-1/2 top-1/2 h-16 w-16 -translate-x-1/2 -translate-y-1/2"
            animate={{ rotate: 360, y: [0, -24, 0] }}
            transition={{ rotate: { repeat: Infinity, duration: 0.8, ease: 'linear' }, y: { repeat: Infinity, duration: 0.45 } }}
          >
            <Ball r={12} />
          </motion.svg>
        </div>
        <p className="display-lg mt-6 text-lime-400">Kura çekiliyor</p>
        <p className="mt-2 text-ink-300">En dengeli bölünme aranıyor</p>
      </div>
    </motion.div>
  );
}

/** Boş durumlar için: boş kale ve file. */
export function EmptyGoal({ className = 'h-28 w-40' }) {
  return (
    <svg viewBox="0 0 160 110" className={className} aria-hidden>
      <defs>
        <pattern id="net2" width="8" height="8" patternUnits="userSpaceOnUse">
          <path d="M0 0L8 8M8 0L0 8" stroke="#45454C" strokeWidth="0.8" />
        </pattern>
      </defs>
      <path d="M20 95V20H140V95" fill="url(#net2)" />
      <path d="M20 95V20H140V95" fill="none" stroke="#EDEDEA" strokeWidth="4" strokeLinejoin="round" />
      <path d="M4 96H156" stroke="#2E2E33" strokeWidth="2" />
      <motion.g
        initial={{ x: 120, y: 86 }}
        animate={{ x: [120, 112, 120], y: [86, 70, 86] }}
        transition={{ repeat: Infinity, duration: 1.4, ease: 'easeInOut' }}
      >
        <Ball r={9} />
      </motion.g>
    </svg>
  );
}

/** Kupa (lig tablosu ve maçın oyuncusu için). */
export function TrophyArt({ className = 'h-24 w-24' }) {
  return (
    <svg viewBox="0 0 96 96" className={className} aria-hidden>
      <path d="M30 14h36v22a18 18 0 01-36 0z" fill="#D2FF3C" />
      <path d="M30 20H18v6a12 12 0 0012 12M66 20h12v6a12 12 0 01-12 12" fill="none" stroke="#D2FF3C" strokeWidth="5" />
      <path d="M42 54h12v12H42z" fill="#BDF01E" />
      <rect x="30" y="66" width="36" height="12" rx="3" fill="#EDEDEA" />
      <path d="M40 22l4 8 9 1-6.5 6 1.5 9-8-4.5-8 4.5 1.5-9-6.5-6 9-1z" fill="#070708" opacity="0.25" />
    </svg>
  );
}
