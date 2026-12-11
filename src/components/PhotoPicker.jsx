import { AnimatePresence, motion } from 'framer-motion';
import { useRef, useState } from 'react';
import { looksLikeFrontCamera, processSelfie, warmUpSegmenter } from '../lib/photo';
import { PlayerCard } from './PlayerCard';
import { Button, Sheet, Spinner } from './ui';

const STEPS = {
  model: 'Arka plan silici hazırlanıyor',
  cutout: 'Arka plan siliniyor',
  compress: 'Karta sığdırılıyor',
};

/**
 * Selfie seç → arka planı sil → kartta önizle → kaydet.
 * @param {{ open, onClose, player, title?, onSave: (dataUrl) => Promise, onRemove?: () => Promise }} props
 */
export function PhotoSheet({ open, onClose, player, title = 'Kartın', onSave, onRemove }) {
  const input = useRef(null);
  const [step, setStep] = useState(null);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState(null);
  const [mirror, setMirror] = useState(false);

  function reset() {
    setStep(null);
    setResult(null);
    setFile(null);
    setMirror(false);
    setError(null);
    setBusy(false);
  }

  async function pick(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const front = await looksLikeFrontCamera(file);
    setFile(file);
    setMirror(front);
    await run(file, front);
  }

  async function run(f, mir) {
    setError(null);
    setResult(null);
    try {
      setResult(await processSelfie(f, setStep, { mirror: mir }));
    } catch (err) {
      setError(err.message || 'Fotoğraf işlenemedi. Başka bir fotoğraf dene.');
    } finally {
      setStep(null);
    }
  }

  /** Fotoğrafı yatayda çevir (ayna). Kişi kendini nasıl tanıyorsa öyle kalsın. */
  function flip() {
    const next = !mirror;
    setMirror(next);
    run(file, next);
  }

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await onSave(result.dataUrl);
      reset();
      onClose();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  const preview = result ? { ...player, photoSrc: result.dataUrl } : player;
  const hasPhoto = Boolean(player?.photoId);

  return (
    <Sheet
      open={open}
      onClose={() => {
        reset();
        onClose();
      }}
      kicker="Fotoğraf"
      title={title}
    >
      <div className="flex flex-col items-center gap-5">
        <div className="relative grid place-items-center">
          <PlayerCard player={preview} size="lg" />
          <AnimatePresence>
            {step && (
              <motion.div
                className="absolute inset-0 grid place-items-center rounded-2xl bg-ink-950/70 text-lime-400 backdrop-blur-[2px]"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
              >
                <Spinner size={32} />
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <p className="min-h-[2.5rem] max-w-xs text-center text-sm text-ink-300" aria-live="polite">
          {step
            ? `${STEPS[step]}…`
            : result
              ? result.cutout
                ? `Arka plan silindi. Fotoğraf ${Math.max(1, Math.round(result.bytes / 1024))} KB.`
                : 'Arka plan silinemedi; fotoğraf olduğu gibi kırpıldı. Düz bir duvar önünde çekilmiş selfie daha iyi sonuç verir.'
              : 'Yüzün ve omuzların görünsün, telefonu göz hizasında tut. Arka plan telefonunda silinir, fotoğraf yalnız kartın için küçültülüp kaydedilir.'}
        </p>
        {error && (
          <p role="alert" className="w-full rounded-2xl bg-live/15 px-4 py-3 text-sm text-live">
            {error}
          </p>
        )}

        <input
          ref={input}
          type="file"
          accept="image/*"
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={pick}
        />
        <div className="grid w-full gap-2">
          {result ? (
            <>
              <Button size="lg" icon="check" loading={busy} onClick={save}>
                Kartıma koy
              </Button>
              <div className="grid grid-cols-2 gap-2">
                <Button variant="ghost" icon="swap" disabled={busy || Boolean(step)} onClick={flip}>
                  Aynala
                </Button>
                <Button variant="ghost" icon="camera" disabled={busy} onClick={() => input.current?.click()}>
                  Başka fotoğraf
                </Button>
              </div>
            </>
          ) : (
            <Button
              size="lg"
              icon="camera"
              disabled={Boolean(step)}
              onPointerEnter={warmUpSegmenter}
              onFocus={warmUpSegmenter}
              onClick={() => {
                warmUpSegmenter();
                input.current?.click();
              }}
            >
              {hasPhoto ? 'Fotoğrafı değiştir' : 'Selfie çek ya da seç'}
            </Button>
          )}
          {hasPhoto && !result && onRemove && (
            <Button
              variant="danger"
              disabled={Boolean(step) || busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await onRemove();
                  reset();
                  onClose();
                } catch (err) {
                  setError(err.message);
                  setBusy(false);
                }
              }}
            >
              Fotoğrafı kaldır
            </Button>
          )}
        </div>
      </div>
    </Sheet>
  );
}
