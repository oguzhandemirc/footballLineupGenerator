import { motion, useReducedMotion } from 'framer-motion';

/**
 * Giriş ekranının sahnesi: gece stadyumu. Projektörler sırayla yanar,
 * top sahanın ucundaki kaleye doğru yuvarlanıp fileye gider.
 */
export function StadiumScene({ className = '' }) {
  const reduce = useReducedMotion();
  const lamps = [
    { x: 46, y: 46, d: 0.2 },
    { x: 354, y: 46, d: 0.5 },
    { x: 128, y: 70, d: 0.8 },
    { x: 272, y: 70, d: 1.0 },
  ];
  return (
    <svg viewBox="0 0 400 300" className={className} role="img" aria-label="Işıkları yanan gece halı sahası">
      <defs>
        <radialGradient id="glow" cx="50%" cy="0%" r="80%">
          <stop offset="0%" stopColor="#D2FF3C" stopOpacity="0.35" />
          <stop offset="100%" stopColor="#D2FF3C" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="beam" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#F2FFD0" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#F2FFD0" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="turf" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#11160B" />
          <stop offset="100%" stopColor="#1A240C" />
        </linearGradient>
        <pattern id="net" width="4" height="4" patternUnits="userSpaceOnUse">
          <path d="M0 0L4 4M4 0L0 4" stroke="#EDEDEA" strokeOpacity="0.35" strokeWidth="0.5" />
        </pattern>
        <clipPath id="pitchClip">
          <path d="M20 300L380 300 300 158 100 158z" />
        </clipPath>
      </defs>

      {/* gökyüzü parıltısı */}
      <motion.rect
        width="400"
        height="300"
        fill="url(#glow)"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 1.1, duration: 1.2 }}
      />

      {/* tribünler */}
      <g fill="#141416" stroke="#222226" strokeWidth="1">
        <path d="M0 175L100 120H300L400 175V200H0z" />
      </g>
      <g stroke="#26262B" strokeWidth="1">
        {Array.from({ length: 6 }, (_, i) => (
          <path key={i} d={`M${8 + i * 6} ${172 - i * 9}L${100 + i * 0} ${128 - i * 0}`} opacity="0" />
        ))}
        {Array.from({ length: 7 }, (_, i) => (
          <line key={`r${i}`} x1={12 + i * 13} y1={170 - i * 7} x2={388 - i * 13} y2={170 - i * 7} />
        ))}
      </g>

      {/* ışık hüzmeleri */}
      {lamps.map((l, i) => (
        <motion.path
          key={`b${i}`}
          d={`M${l.x - 10} ${l.y + 4}L${l.x + 10} ${l.y + 4}L${l.x < 200 ? 300 : 260} 300L${l.x < 200 ? 140 : 100} 300z`}
          fill="url(#beam)"
          initial={{ opacity: 0 }}
          animate={{ opacity: [0, 0.9, 0.3, 1] }}
          transition={{ delay: l.d, duration: 0.5, times: [0, 0.3, 0.5, 1] }}
        />
      ))}

      {/* saha */}
      <path d="M20 300L380 300 300 158 100 158z" fill="url(#turf)" />
      <g clipPath="url(#pitchClip)">
        {Array.from({ length: 7 }, (_, i) => (
          <rect key={i} x="0" y={158 + i * 22} width="400" height="11" fill="#D2FF3C" opacity="0.035" />
        ))}
      </g>
      <g fill="none" stroke="#D2FF3C" strokeOpacity="0.55" strokeWidth="1.2">
        <path d="M20 300L380 300 300 158 100 158z" />
        <path d="M57 233H343" />
        <ellipse cx="200" cy="233" rx="44" ry="11" />
        <path d="M150 158l-4 14h108l-4-14" />
      </g>

      {/* kale */}
      <rect x="182" y="146" width="36" height="12" fill="url(#net)" />
      <path d="M182 158V146H218V158" fill="none" stroke="#EDEDEA" strokeWidth="1.6" />

      {/* projektör direkleri ve lambalar */}
      {lamps.map((l, i) => (
        <g key={`t${i}`}>
          <line x1={l.x} y1={l.y + 6} x2={l.x} y2={l.y < 60 ? 200 : 140} stroke="#2E2E33" strokeWidth="2.5" />
          <rect x={l.x - 12} y={l.y - 6} width="24" height="12" rx="2" fill="#18181B" stroke="#2E2E33" />
          <motion.g
            initial={{ opacity: 0.1 }}
            animate={{ opacity: [0.1, 1, 0.4, 1] }}
            transition={{ delay: l.d, duration: 0.5, times: [0, 0.3, 0.5, 1] }}
          >
            {[0, 1, 2].map((c) =>
              [0, 1].map((r) => (
                <rect
                  key={`${c}${r}`}
                  x={l.x - 10 + c * 7}
                  y={l.y - 4 + r * 4.5}
                  width="6"
                  height="3.5"
                  rx="1"
                  fill="#F7FFE0"
                />
              )),
            )}
            <circle cx={l.x} cy={l.y} r="22" fill="#D2FF3C" opacity="0.12" />
          </motion.g>
        </g>
      ))}

      {/* top: ön taraftan kaleye */}
      {!reduce && (
        <motion.g
          initial={{ x: 120, y: 285, scale: 1, opacity: 0 }}
          animate={{
            x: [120, 160, 196, 200],
            y: [285, 230, 175, 152],
            scale: [1, 0.7, 0.45, 0.35],
            opacity: [0, 1, 1, 1],
            rotate: [0, 220, 420, 540],
          }}
          transition={{ delay: 1.6, duration: 1.5, ease: 'easeOut', repeat: Infinity, repeatDelay: 3.5 }}
        >
          <Ball />
        </motion.g>
      )}
    </svg>
  );
}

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
