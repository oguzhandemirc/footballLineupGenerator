import { useState } from 'react';
import { useAuth } from '../api/AuthContext';
import { navigate } from '../hooks/useHashRoute';
import { Button, Field, Sheet } from './ui';

/** "Hesabımı sil" düğmesi + şifreyle onay penceresi (App Store hesap silme kuralı). */
export function DeleteAccountButton({ className, size }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="danger" icon="trash" size={size} className={className} onClick={() => setOpen(true)}>
        Hesabımı sil
      </Button>
      <DeleteAccountSheet open={open} onClose={() => setOpen(false)} />
    </>
  );
}

function DeleteAccountSheet({ open, onClose }) {
  const { deleteAccount, user } = useAuth();
  const [password, setPassword] = useState('');
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  function close() {
    setPassword('');
    setSure(false);
    setError(null);
    onClose();
  }

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await deleteAccount(password);
      navigate('/');
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <Sheet open={open} onClose={close} kicker="Kalıcı" title="Hesabı sil">
      <form onSubmit={submit} className="space-y-4">
        <div className="space-y-2 text-sm leading-relaxed text-ink-300">
          <p>
            <strong className="text-ink-100">{user?.username}</strong> hesabın, fotoğrafın ve bildirim kayıtların hemen
            silinir. Bu geri alınamaz.
          </p>
          <p>
            Kurduğun gruplar başka üye varsa en eski yöneticiye (yoksa en eski üyeye) geçer; kimse yoksa grup silinir.
            Gruplardaki oyuncu kaydın maç geçmişi bozulmasın diye hesapsız oyuncu olarak kalır.
          </p>
          <p>
            Ayrıntılar:{' '}
            <a href="#/gizlilik" className="text-lime-400 underline underline-offset-4" onClick={close}>
              gizlilik politikası
            </a>
          </p>
        </div>
        <Field label="Şifren" hint="Onaylamak için şu anki şifreni yaz.">
          <input
            className="field"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </Field>
        <label className="flex items-center gap-3 text-sm text-ink-200">
          <input
            type="checkbox"
            className="h-5 w-5 accent-lime-400"
            checked={sure}
            onChange={(e) => setSure(e.target.checked)}
          />
          Hesabımın kalıcı olarak silineceğini anladım.
        </label>
        {error && (
          <p role="alert" className="rounded-2xl bg-live/15 px-4 py-3 text-sm text-live">
            {error}
          </p>
        )}
        <Button
          type="submit"
          variant="danger"
          size="lg"
          icon="trash"
          className="w-full"
          loading={busy}
          disabled={!sure || !password}
        >
          Hesabımı kalıcı olarak sil
        </Button>
      </form>
    </Sheet>
  );
}
