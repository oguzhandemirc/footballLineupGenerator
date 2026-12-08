import { motion, useReducedMotion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';

// Video: Pressmaster, Pexels (#3192082) — Pexels lisansı, ücretsiz ticari kullanım. docs/LISANSLAR.md
const SRC = { mp4: '/media/giris.mp4', webm: '/media/giris.webm', poster: '/media/giris-kapak.jpg' };

/**
 * Giriş ekranının görsel alanı: ışıklar altında ağır çekim vuruş bir kez oynar,
 * video karardığında "kadrom.com.tr" yazısı belirir ve ekranda kalır.
 */
export function LoginHero() {
  const reduce = useReducedMotion();
  const ref = useRef(null);
  const [ended, setEnded] = useState(false);

  useEffect(() => {
    if (reduce) {
      setEnded(true);
      return;
    }
    // Bazı mobil tarayıcılar autoplay özniteliğini yok sayar; elle başlat.
    // Oynatma engellenirse (düşük güç modu vb.) doğrudan bitiş haline geç.
    ref.current?.play?.().catch(() => setEnded(true));
  }, [reduce]);

  return (
    <div className="relative h-[46dvh] min-h-[300px] w-full overflow-hidden bg-ink-950 lg:aspect-[4/3] lg:h-auto lg:min-h-0 lg:rounded-4xl">
      {!reduce && (
        <motion.video
          ref={ref}
          className="absolute inset-0 h-full w-full object-cover object-[38%_60%]"
          poster={SRC.poster}
          autoPlay
          muted
          playsInline
          preload="auto"
          aria-hidden
          onEnded={() => setEnded(true)}
          animate={{ opacity: ended ? 0 : 1 }}
          transition={{ duration: 0.6 }}
        >
          <source src={SRC.webm} type="video/webm" />
          <source src={SRC.mp4} type="video/mp4" />
        </motion.video>
      )}

      {/* marka tonu: hafif lime yansıma + kenarlarda kararma; video bitince söner ki yazı düz siyahta kalsın */}
      <motion.div
        className="pointer-events-none absolute inset-0"
        animate={{ opacity: ended ? 0 : 1 }}
        transition={{ duration: 0.6 }}
      >
        <div className="absolute inset-0 bg-lime-400/10 mix-blend-overlay" />
        <div className="absolute inset-0 bg-[radial-gradient(130%_100%_at_45%_45%,transparent_60%,rgba(7,7,8,.6)_100%)]" />
        <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-ink-950 via-ink-950/60 to-transparent lg:h-1/3" />
      </motion.div>

      {ended && <Wordmark instant={reduce} />}
    </div>
  );
}

/** Video bittiğinde beliren ve kalan "kadrom.com.tr" yazısı. */
// Karanlıktan belirme: yer değiştirmez; sönük ve bulanık başlar, yavaşça netleşir.
const DARK = { opacity: 0, filter: 'blur(14px) brightness(0.2)' };
const LIT = { opacity: 1, filter: 'blur(0px) brightness(1)' };
const SLOW = [0.25, 0.1, 0.25, 1];

function Wordmark({ instant }) {
  return (
    <div className="absolute inset-0 grid place-items-center px-6" aria-label="kadrom.com.tr">
      <div className="flex flex-col items-center">
        <motion.div
          className="font-display font-extrabold uppercase leading-[0.8] text-ink-100"
          style={{ fontSize: 'clamp(4rem, 13vw, 9.5rem)' }}
          initial={instant ? false : DARK}
          animate={LIT}
          transition={{ delay: 0.3, duration: 2.2, ease: SLOW }}
          aria-hidden
        >
          kadrom
        </motion.div>
        <motion.div
          className="mt-3 flex items-center gap-3"
          initial={instant ? false : DARK}
          animate={LIT}
          transition={{ delay: 1.6, duration: 1.6, ease: SLOW }}
          aria-hidden
        >
          <span className="h-[3px] w-10 rounded-full bg-lime-400" />
          <span className="font-display text-2xl font-bold tracking-[0.2em] text-lime-400 sm:text-3xl">.com.tr</span>
          <span className="h-[3px] w-10 rounded-full bg-lime-400" />
        </motion.div>
      </div>
    </div>
  );
}
