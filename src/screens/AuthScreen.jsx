import { motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { useAuth } from '../api/AuthContext';
import { api } from '../api/client';
import { LegalLinks } from '../components/LegalLinks';
import { LoginHero } from '../components/LoginHero';
import { Button, Field, Icon, Segmented } from '../components/ui';
import { fmtRemaining } from '../lib/format';

export function AuthScreen({ inviteCode }) {
  const { signIn } = useAuth();
  const [mode, setMode] = useState(inviteCode ? 'register' : 'login');
  const [form, setForm] = useState({ username: '', password: '', displayName: '' });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [invite, setInvite] = useState(null);

  useEffect(() => {
    if (!inviteCode) return;
    api(`/invites/${inviteCode}`)
      .then(setInvite)
      .catch((e) => setInvite({ status: 'not_found', message: e.message }));
  }, [inviteCode]);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await signIn(mode, {
        username: form.username.trim(),
        password: form.password,
        ...(mode === 'register' ? { displayName: form.displayName.trim() || form.username.trim() } : {}),
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-6xl flex-col lg:grid lg:grid-cols-2 lg:items-center lg:gap-10 lg:px-8">
      <div className="relative lg:py-8">
        <LoginHero />
      </div>

      <div className="relative z-10 -mt-6 px-4 pb-10 sm:px-6 lg:mt-0">
        {/* Marka sol taraftaki videoda; burada yalnız formun ne yaptığı yazar. */}
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.3, duration: 0.6 }}>
          <h1 className="sr-only">Kadrom</h1>
          <p className="text-center font-display text-4xl font-extrabold uppercase leading-none sm:text-5xl">
            {mode === 'register' ? 'Kadroya katıl' : 'Sahaya dön'}
          </p>
        </motion.div>

        {invite && (
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            className={`mt-6 rounded-3xl p-4 ${invite.status === 'active' ? 'bg-lime-400 text-ink-950' : 'bg-ink-800'}`}
          >
            {invite.status === 'active' ? (
              <div className="flex items-center gap-3">
                <Icon name="ball" size={28} />
                <div>
                  <p className="font-display text-2xl font-extrabold uppercase leading-none">{invite.group.name}</p>
                  <p className="text-sm font-medium">
                    Gruba davet edildin. Katılmak için hesap aç ya da giriş yap. Kodun {fmtRemaining(invite.expiresAt)} içinde
                    geçerliliği bitiyor.
                  </p>
                </div>
              </div>
            ) : (
              <p className="text-sm text-ink-200">{invite.message}</p>
            )}
          </motion.div>
        )}

        <form onSubmit={submit} className="mt-6 space-y-4 rounded-4xl bg-ink-900 p-5 sm:p-6">
          <Segmented
            value={mode}
            onChange={(m) => {
              setMode(m);
              setError(null);
            }}
            options={[
              { value: 'login', label: 'Giriş yap' },
              { value: 'register', label: 'Hesap aç' },
            ]}
          />
          <Field label="Kullanıcı adı">
            <input
              className="field"
              autoComplete="username"
              autoCapitalize="none"
              value={form.username}
              onChange={set('username')}
              placeholder="ornek: kaptan10"
              required
            />
          </Field>
          {mode === 'register' && (
            <Field label="Görünen ad" hint="Grupta herkes seni bu adla görür.">
              <input
                className="field"
                autoComplete="name"
                value={form.displayName}
                onChange={set('displayName')}
                placeholder="ornek: Oğuz"
                maxLength={30}
              />
            </Field>
          )}
          <Field label="Şifre" hint={mode === 'register' ? 'En az 6 karakter.' : undefined}>
            <input
              className="field"
              type="password"
              autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
              value={form.password}
              onChange={set('password')}
              required
              minLength={mode === 'register' ? 6 : undefined}
            />
          </Field>
          {error && (
            <p role="alert" className="rounded-2xl bg-live/15 px-4 py-3 text-sm text-live">
              {error}
            </p>
          )}
          <Button type="submit" size="lg" className="w-full" loading={busy}>
            {mode === 'register' ? 'Hesap aç' : 'Giriş yap'}
          </Button>
          {mode === 'register' && (
            <p className="text-center text-xs leading-relaxed text-ink-400">
              Hesap açarak{' '}
              <a href="#/kosullar" className="text-ink-200 underline underline-offset-4">
                Kullanım koşullarını
              </a>{' '}
              ve{' '}
              <a href="#/gizlilik" className="text-ink-200 underline underline-offset-4">
                Gizlilik politikasını
              </a>{' '}
              kabul edersin.
            </p>
          )}
        </form>
        <LegalLinks className="mt-4 justify-center text-center" />
      </div>
    </div>
  );
}
