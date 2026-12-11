import { AnimatePresence, motion } from 'framer-motion';
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from 'react';
import { BIB_BY_ID } from '../../lib/constants';
import { Icon } from './Icon';

export { Icon };

const cx = (...a) => a.filter(Boolean).join(' ');

// ---------- düğmeler ----------

const VARIANTS = {
  lime: 'bg-lime-400 text-ink-950 hover:bg-lime-300 active:bg-lime-500',
  dark: 'bg-ink-950 text-ink-100 hover:bg-ink-800 border border-ink-700',
  ghost: 'bg-ink-800 text-ink-100 hover:bg-ink-700',
  paper: 'bg-paper text-ink-950 hover:bg-white',
  danger: 'bg-live/15 text-live hover:bg-live/25',
  outline: 'border border-ink-600 text-ink-100 hover:border-ink-400',
};

export function Button({
  variant = 'lime',
  size = 'md',
  icon,
  loading,
  className,
  children,
  type = 'button',
  ...rest
}) {
  const sizes = {
    sm: 'h-10 px-4 text-sm gap-1.5', // 40 px: parmakla rahat dokunulsun
    md: 'h-12 px-5 text-base gap-2',
    lg: 'h-14 px-6 text-lg gap-2.5',
  };
  return (
    <motion.button
      type={type}
      whileTap={{ scale: 0.97 }}
      className={cx(
        'inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap rounded-full font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40',
        VARIANTS[variant],
        sizes[size],
        className,
      )}
      disabled={loading || rest.disabled}
      {...rest}
    >
      {loading ? <Spinner size={18} /> : icon && <Icon name={icon} size={size === 'sm' ? 16 : 20} />}
      {children}
    </motion.button>
  );
}

export function IconButton({ icon, label, variant = 'ghost', size = 44, className, badge, ...rest }) {
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.92 }}
      aria-label={label}
      title={label}
      className={cx(
        'relative inline-flex shrink-0 items-center justify-center rounded-full transition-colors disabled:opacity-40',
        VARIANTS[variant],
        className,
      )}
      style={{ width: size, height: size }}
      {...rest}
    >
      <Icon name={icon} size={Math.round(size * 0.45)} />
      {badge ? (
        <span className="absolute -right-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-lime-400 px-1 text-[11px] font-bold text-ink-950">
          {badge}
        </span>
      ) : null}
    </motion.button>
  );
}

export function Chip({ active, children, className, ...rest }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      className={cx(
        'h-10 shrink-0 rounded-full px-4 text-sm font-medium transition-colors',
        active ? 'bg-lime-400 text-ink-950' : 'bg-ink-800 text-ink-200 hover:bg-ink-700',
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

/** Referanstaki "Lineup / Tactics / Stats" segment sekmeleri. */
export function Segmented({ options, value, onChange, className }) {
  const id = useId();
  return (
    <div className={cx('flex rounded-full bg-ink-800 p-1', className)} role="tablist">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={cx(
            'relative h-10 flex-1 rounded-full px-3 text-sm font-medium transition-colors',
            value === o.value ? 'text-ink-950' : 'text-ink-300 hover:text-ink-100',
          )}
        >
          {value === o.value && (
            <motion.span
              layoutId={`seg-${id}`}
              className="absolute inset-0 rounded-full bg-lime-400"
              transition={{ type: 'spring', stiffness: 500, damping: 38 }}
            />
          )}
          <span className="relative">{o.label}</span>
        </button>
      ))}
    </div>
  );
}

export function Spinner({ size = 24, className }) {
  return (
    <motion.span
      className={cx('inline-block', className)}
      animate={{ rotate: 360 }}
      transition={{ repeat: Infinity, duration: 1.1, ease: 'linear' }}
      style={{ width: size, height: size }}
      aria-label="Yükleniyor"
    >
      <Icon name="ball" size={size} />
    </motion.span>
  );
}

export function LiveDot({ on = true, label }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-lime-400 px-3 py-1 text-xs font-semibold text-ink-950">
      <span className={cx('h-2 w-2 rounded-full bg-live', on && 'animate-live-pulse')} />
      {label}
    </span>
  );
}

/** Kulüp logosu yerine yelek renginde rozet. */
export function TeamBadge({ color, name, size = 56, className }) {
  const bib = BIB_BY_ID[color] ?? BIB_BY_ID.turuncu;
  const initials = (name ?? '?')
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w.charAt(0).toLocaleUpperCase('tr-TR'))
    .join('');
  return (
    <span
      className={cx('relative inline-grid shrink-0 place-items-center', className)}
      style={{ width: size, height: size }}
      aria-hidden
    >
      <svg viewBox="0 0 56 64" width={size} height={size * (64 / 56)} className="absolute inset-0 m-auto">
        <path
          d="M28 2l22 7v20c0 15-9.5 26-22 33C15.5 55 6 44 6 29V9z"
          fill={bib.hex}
          stroke="rgba(0,0,0,.35)"
          strokeWidth="2"
        />
        <path d="M28 2l22 7v8H6V9z" fill="rgba(255,255,255,.18)" />
      </svg>
      <span
        className="relative mt-1 font-display font-extrabold leading-none"
        style={{ color: bib.ink, fontSize: size * 0.34 }}
      >
        {initials}
      </span>
    </span>
  );
}

// ---------- alt sayfa (mobilde aşağıdan, masaüstünde ortada) ----------

/**
 * Alttan açılan pencere (telefonda) / ortalanmış pencere (masaüstünde).
 * tall: içerik süzüldükçe pencere boy değiştirip zıplamasın diye yükseklik sabit.
 */
export function Sheet({ open, onClose, title, kicker, children, footer, wide, tall, actions }) {
  // Aşağı çekip kapatma yalnız telefonda; masaüstünde fareyle tutunca pencere yerinden oynamasın.
  const [phone] = useState(() => !window.matchMedia('(min-width: 640px)').matches);
  const panelRef = useRef(null);
  // onClose her çizimde yeni fonksiyon olabilir; efekt ona bağlı olursa her tuş vuruşunda yeniden
  // çalışır ve odağı ilk alana geri atar. Bu yüzden ref üzerinden okunur, efekt yalnız `open`a bağlı.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && closeRef.current?.();
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const t = setTimeout(() => panelRef.current?.querySelector('input,select,textarea,button')?.focus(), 60);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
      clearTimeout(t);
    };
  }, [open]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <motion.div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-label={title}
            className={cx(
              'relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-4xl border border-ink-700 bg-ink-900 sm:rounded-4xl',
              wide ? 'sm:max-w-2xl' : 'sm:max-w-md',
              tall && 'h-[92dvh] sm:h-[min(760px,92dvh)]',
            )}
            initial={{ y: 60, opacity: 0.6 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 80, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 420, damping: 38 }}
            drag={phone ? 'y' : false}
            dragSnapToOrigin
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.4 }}
            onDragEnd={(_, info) => info.offset.y > 120 && onClose?.()}
          >
            <div className="mx-auto mt-3 h-1.5 w-12 rounded-full bg-ink-600 sm:hidden" />
            <div className="flex items-start justify-between gap-3 px-6 pb-2 pt-4">
              <div>
                {kicker && <p className="display-kicker text-2xl sm:text-2xl">{kicker}</p>}
                <h2 className="font-display text-4xl font-extrabold uppercase leading-none">{title}</h2>
              </div>
              {/* actions: başlık satırının sağında, kapatma düğmesinin solunda (ör. sıralama) */}
              <div className="flex items-center gap-2 self-end">
                {actions}
                <IconButton icon="x" label="Kapat" onClick={onClose} size={40} />
              </div>
            </div>
            <div
              className={cx(
                'flex-1 overflow-y-auto px-6 pt-2',
                footer ? 'pb-6' : 'pb-[max(1.5rem,env(safe-area-inset-bottom))]',
              )}
              onPointerDownCapture={(e) => e.stopPropagation()}
            >
              {children}
            </div>
            {footer && (
              <div className="border-t border-ink-700 px-6 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4">{footer}</div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// ---------- bildirimler ----------

const ToastContext = createContext(() => {});

export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const push = useCallback((message, { tone = 'ok', ms = 2600 } = {}) => {
    const id = Math.random().toString(36).slice(2);
    setItems((l) => [...l.slice(-2), { id, message, tone }]);
    setTimeout(() => setItems((l) => l.filter((t) => t.id !== id)), ms);
  }, []);
  return (
    <ToastContext.Provider value={push}>
      {children}
      <div
        className="pointer-events-none fixed inset-x-0 top-[calc(0.75rem+env(safe-area-inset-top))] z-[60] flex flex-col items-center gap-2 px-4"
        aria-live="polite"
      >
        <AnimatePresence>
          {items.map((t) => (
            <motion.div
              key={t.id}
              layout
              initial={{ y: -30, opacity: 0, scale: 0.95 }}
              animate={{ y: 0, opacity: 1, scale: 1 }}
              exit={{ y: -20, opacity: 0 }}
              className={cx(
                'pointer-events-auto flex max-w-md items-center gap-2.5 rounded-full px-5 py-3 text-sm font-semibold shadow-2xl',
                t.tone === 'error' ? 'bg-live text-white' : 'bg-lime-400 text-ink-950',
              )}
            >
              <Icon name={t.tone === 'error' ? 'x' : 'check'} size={18} />
              {t.message}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useToast() {
  return useContext(ToastContext);
}

// ---------- boş durum ----------

export function Empty({ art, title, children, action }) {
  return (
    <div className="flex flex-col items-center px-6 py-10 text-center">
      {art}
      <h3 className="mt-5 font-display text-3xl font-extrabold uppercase leading-none">{title}</h3>
      {children && <p className="mt-2 max-w-xs text-ink-300">{children}</p>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

export function Field({ label, hint, error, children }) {
  return (
    <label className="block">
      {label && <span className="label">{label}</span>}
      {children}
      {error ? (
        <span className="mt-1.5 block text-sm text-live">{error}</span>
      ) : hint ? (
        <span className="mt-1.5 block text-sm text-ink-400">{hint}</span>
      ) : null}
    </label>
  );
}

/**
 * Açma/kapama satırı (lime hat, `role="switch"`). `readOnly`: yetkisi olmayana yalnız
 * durumu gösterir. `disabled`: şimdilik değiştirilemez; nedenini `note` söyler.
 */
export function Toggle({ checked, onChange, label, description, disabled = false, readOnly = false, note }) {
  const text = (
    <span className="min-w-0">
      <span className="block font-medium">{label}</span>
      {description && <span className="mt-0.5 block text-sm text-ink-400">{description}</span>}
      {note && <span className="mt-1 block text-xs font-medium text-ink-300">{note}</span>}
    </span>
  );
  if (readOnly) {
    return (
      <div className="flex w-full items-center justify-between gap-4 rounded-3xl bg-ink-800 px-5 py-4">
        {text}
        <span
          className={cx(
            'shrink-0 rounded-full px-3 py-1 text-xs font-semibold',
            checked ? 'bg-lime-400 text-ink-950' : 'bg-ink-600 text-ink-200',
          )}
        >
          {checked ? 'Açık' : 'Kapalı'}
        </span>
      </div>
    );
  }
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cx(
        'flex w-full items-center justify-between gap-4 rounded-3xl bg-ink-800 px-5 py-4 text-left',
        disabled && 'cursor-not-allowed opacity-50',
      )}
    >
      {text}
      <span
        aria-hidden
        className={cx(
          'relative h-7 w-12 shrink-0 rounded-full transition-colors',
          checked ? 'bg-lime-400' : 'bg-ink-600',
        )}
      >
        <motion.span
          className={cx('absolute top-1 h-5 w-5 rounded-full', checked ? 'bg-ink-950' : 'bg-ink-300')}
          animate={{ left: checked ? 24 : 4 }}
          transition={{ type: 'spring', stiffness: 600, damping: 36 }}
        />
      </span>
    </button>
  );
}
