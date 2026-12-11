import { motion } from 'framer-motion';
import { useState } from 'react';
import { useAuth } from '../api/AuthContext';
import { api } from '../api/client';
import { EmptyGoal } from '../components/art';
import { Button, Empty, Field, Icon, IconButton, Sheet, useToast } from '../components/ui';
import { navigate } from '../hooks/useHashRoute';
import { ROLES } from '../lib/constants';
import { fmtKickoff } from '../lib/format';
import { normalizeCode } from '../lib/invite';
import { DeleteAccountButton } from '../components/DeleteAccount';

export function HomeScreen() {
  const { user, groups, signOut, refresh } = useAuth();
  const [sheet, setSheet] = useState(null);

  return (
    <div className="mx-auto min-h-dvh max-w-3xl px-4 pb-16 pt-safe sm:px-6">
      <header className="flex items-center justify-between">
        <span className="grid h-12 w-12 place-items-center rounded-full bg-lime-400 text-ink-950">
          <Icon name="ball" size={26} />
        </span>
        <div className="flex gap-2">
          <IconButton icon="key" label="Davet koduyla katıl" onClick={() => setSheet('join')} />
          <IconButton icon="logout" label="Çıkış yap" onClick={signOut} />
        </div>
      </header>

      <div className="mt-8">
        <p className="display-kicker">Selam {user?.displayName}, işte</p>
        <h1 className="display-xl">Grupların</h1>
      </div>

      <div className="mt-6 flex gap-2">
        <Button icon="plus" onClick={() => setSheet('create')}>
          Grup kur
        </Button>
        <Button variant="ghost" icon="key" onClick={() => setSheet('join')}>
          Kodla katıl
        </Button>
      </div>

      {groups.length === 0 ? (
        <Empty art={<EmptyGoal />} title="Henüz grubun yok">
          Kendi halı saha grubunu kur ya da arkadaşının gönderdiği davet koduyla katıl.
        </Empty>
      ) : (
        <ul className="mt-6 space-y-3">
          {groups.map((g, i) => (
            <motion.li
              key={g.id}
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.05 }}
            >
              <button
                type="button"
                onClick={() => navigate(`/g/${g.id}/mac`)}
                className={`group flex w-full items-center gap-4 rounded-4xl p-5 text-left transition-colors ${
                  i === 0 ? 'bg-gradient-to-br from-lime-400 to-lime-500 text-ink-950' : 'bg-ink-900 hover:bg-ink-800'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate font-display text-3xl font-extrabold uppercase leading-none">{g.name}</p>
                  <p className={`mt-2 text-sm font-medium ${i === 0 ? 'text-ink-950/70' : 'text-ink-300'}`}>
                    {g.memberCount} üye
                    {g.role === 'admin' ? ', yöneticisin' : ''}
                  </p>
                  <p className={`mt-1 flex items-center gap-1.5 text-sm font-semibold ${i === 0 ? '' : 'text-lime-400'}`}>
                    <Icon name="calendar" size={16} />
                    {g.nextMatch ? `${fmtKickoff(g.nextMatch.startsAt)}${g.nextMatch.place ? `, ${g.nextMatch.place}` : ''}` : 'Planlanmış maç yok'}
                    {g.openMatches > 1 && (
                      <span className={`rounded-full px-2 py-0.5 text-xs ${i === 0 ? 'bg-ink-950/15' : 'bg-ink-800 text-ink-200'}`}>
                        +{g.openMatches - 1} maç
                      </span>
                    )}
                  </p>
                </div>
                <span
                  className={`grid h-12 w-12 shrink-0 place-items-center rounded-full transition-transform group-hover:translate-x-1 ${
                    i === 0 ? 'bg-ink-950 text-lime-400' : 'bg-ink-700'
                  }`}
                >
                  <Icon name="chevron" />
                </span>
              </button>
            </motion.li>
          ))}
        </ul>
      )}

      <section className="mt-16 border-t border-ink-800 pt-6" aria-label="Hesap">
        <p className="text-sm text-ink-400">
          <span className="text-ink-200">{user?.displayName}</span> olarak giriş yaptın (@{user?.username}).
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="outline" size="sm" icon="logout" onClick={signOut}>
            Çıkış yap
          </Button>
          <DeleteAccountButton size="sm" />
        </div>
        <p className="mt-4 text-sm text-ink-400">
          <a href="#/gizlilik" className="underline underline-offset-4 hover:text-ink-200">
            Gizlilik politikası
          </a>
        </p>
      </section>

      <CreateGroupSheet
        open={sheet === 'create'}
        onClose={() => setSheet(null)}
        onCreated={async (id) => {
          await refresh();
          navigate(`/g/${id}/mac`);
        }}
      />
      <JoinCodeSheet open={sheet === 'join'} onClose={() => setSheet(null)} />
    </div>
  );
}

function CreateGroupSheet({ open, onClose, onCreated }) {
  const toast = useToast();
  const [name, setName] = useState('');
  const [playing, setPlaying] = useState(true);
  const [role, setRole] = useState('her');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const g = await api('/groups', { method: 'POST', body: { name, playing, role } });
      toast('Grup kuruldu');
      onClose();
      onCreated(g.id);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open={open} onClose={onClose} kicker="Yeni" title="Grup kur">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Grup adı">
          <input
            className="field"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="ornek: Salı Akşamı Maçı"
            maxLength={40}
            required
          />
        </Field>
        <div>
          <span className="label">Sen de oynuyor musun?</span>
          <div className="flex gap-2">
            {[
              [true, 'Evet, oynuyorum'],
              [false, 'Sadece organize ediyorum'],
            ].map(([v, l]) => (
              <button
                key={l}
                type="button"
                onClick={() => setPlaying(v)}
                className={`h-11 flex-1 rounded-full px-3 text-sm font-medium ${playing === v ? 'bg-lime-400 text-ink-950' : 'bg-ink-800'}`}
              >
                {l}
              </button>
            ))}
          </div>
        </div>
        {playing && (
          <div>
            <span className="label">Mevkin</span>
            <div className="grid grid-cols-4 gap-2">
              {ROLES.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setRole(r.id)}
                  className={`h-11 rounded-full text-sm font-medium ${role === r.id ? 'bg-lime-400 text-ink-950' : 'bg-ink-800'}`}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>
        )}
        {error && <p className="text-sm text-live">{error}</p>}
        <Button type="submit" size="lg" className="w-full" loading={busy}>
          Grubu kur
        </Button>
      </form>
    </Sheet>
  );
}

function JoinCodeSheet({ open, onClose }) {
  const [code, setCode] = useState('');
  const clean = normalizeCode(code);
  return (
    <Sheet open={open} onClose={onClose} kicker="Davet" title="Kodla katıl">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onClose();
          navigate(`/davet/${clean}`);
        }}
        className="space-y-4"
      >
        <Field label="Davet kodu" hint="Grup yöneticisinin gönderdiği 6 karakterli kod.">
          <input
            className="field text-center font-display text-4xl font-extrabold uppercase tracking-[0.3em]"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="K7M-Q2P"
            autoCapitalize="characters"
            autoComplete="off"
            maxLength={9}
          />
        </Field>
        <Button type="submit" size="lg" className="w-full" disabled={clean.length !== 6}>
          Devam et
        </Button>
      </form>
    </Sheet>
  );
}
