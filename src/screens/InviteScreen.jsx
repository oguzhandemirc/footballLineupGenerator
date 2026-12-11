import { motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { useAuth } from '../api/AuthContext';
import { api } from '../api/client';
import { EmptyGoal } from '../components/art';
import { PlayerCard } from '../components/PlayerCard';
import { Button, Empty, Icon, IconButton, Spinner, useToast } from '../components/ui';
import { navigate } from '../hooks/useHashRoute';
import { ROLES, ROLE_BY_ID } from '../lib/constants';
import { fmtRemaining, formatCode } from '../lib/format';

export function InviteScreen({ code }) {
  const { refresh } = useAuth();
  const toast = useToast();
  const [invite, setInvite] = useState(null);
  const [choice, setChoice] = useState({ kind: 'new', role: 'her' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    api(`/invites/${code}`)
      .then((inv) => {
        if (inv.alreadyMember && inv.groupId) navigate(`/g/${inv.groupId}/mac`);
        setInvite(inv);
      })
      .catch((e) => setInvite({ status: 'not_found', message: e.message }));
  }, [code]);

  async function join() {
    setBusy(true);
    setError(null);
    try {
      const body = invite.player
        ? {}
        : choice.kind === 'claim'
          ? { playerId: choice.playerId }
          : choice.kind === 'new'
            ? { role: choice.role }
            : {};
      const out = await api(`/invites/${code}/join`, { method: 'POST', body });
      await refresh();
      toast(invite.player ? `Kartın hesabına bağlandı: ${invite.player.name}` : `${invite.group.name} grubuna katıldın`);
      navigate(`/g/${out.groupId}/mac`);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto min-h-dvh max-w-xl px-4 pb-16 pt-safe sm:px-6">
      <IconButton icon="back" label="Geri" onClick={() => navigate('/')} />
      {!invite ? (
        <div className="grid h-64 place-items-center text-lime-400">
          <Spinner size={36} />
        </div>
      ) : invite.status !== 'active' ? (
        <Empty
          art={<EmptyGoal />}
          title={invite.status === 'claimed' ? 'Bağlantı kullanılmış' : 'Kod geçersiz'}
          action={
            <Button variant="ghost" onClick={() => navigate('/')}>
              Gruplarıma dön
            </Button>
          }
        >
          {invite.message}
        </Empty>
      ) : invite.player ? (
        <PersonalInvite invite={invite} busy={busy} error={error} onJoin={join} />
      ) : (
        <>
          <div className="mt-8">
            <p className="display-kicker">Davet edildin</p>
            <h1 className="display-xl break-words">{invite.group.name}</h1>
          </div>
          <div className="mt-5 grid grid-cols-3 gap-2">
            <Info value={invite.group.memberCount} label="üye" />
            <Info value={formatCode(invite.code)} label="kod" small />
            <Info value={fmtRemaining(invite.expiresAt)} label="kaldı" small />
          </div>

          <h2 className="mt-8 font-display text-2xl font-extrabold uppercase">Gruptaki oyuncun</h2>
          <p className="mt-1 text-sm text-ink-300">
            Yönetici seni listeye önceden eklediyse adını seç. Yoksa yeni oyuncu olarak katıl; puanını yönetici belirler.
          </p>

          {invite.unclaimedPlayers.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2">
              {invite.unclaimedPlayers.map((p) => {
                const active = choice.kind === 'claim' && choice.playerId === p.id;
                return (
                  <motion.button
                    key={p.id}
                    whileTap={{ scale: 0.95 }}
                    type="button"
                    onClick={() => setChoice({ kind: 'claim', playerId: p.id })}
                    className={`flex h-11 items-center gap-2 rounded-full px-4 text-sm font-medium ${
                      active ? 'bg-lime-400 text-ink-950' : 'bg-ink-800'
                    }`}
                  >
                    {active && <Icon name="check" size={16} />}
                    {p.name}
                    <span className={active ? 'text-ink-950/60' : 'text-ink-400'}>{ROLE_BY_ID[p.role]?.short}</span>
                  </motion.button>
                );
              })}
            </div>
          )}

          <div
            className={`mt-4 rounded-3xl p-4 ${choice.kind === 'new' ? 'bg-ink-800 ring-2 ring-lime-400' : 'bg-ink-900'}`}
          >
            <button type="button" className="w-full text-left font-semibold" onClick={() => setChoice({ kind: 'new', role: choice.role ?? 'her' })}>
              Yeni oyuncu olarak katıl
            </button>
            {choice.kind === 'new' && (
              <div className="mt-3 grid grid-cols-4 gap-2">
                {ROLES.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setChoice({ kind: 'new', role: r.id })}
                    className={`h-10 rounded-full text-sm font-medium ${choice.role === r.id ? 'bg-lime-400 text-ink-950' : 'bg-ink-700'}`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setChoice({ kind: 'watch' })}
            className={`mt-2 w-full rounded-3xl px-4 py-3 text-left text-sm ${choice.kind === 'watch' ? 'bg-ink-800 ring-2 ring-lime-400' : 'text-ink-300'}`}
          >
            Oynamıyorum, sadece takip edeceğim
          </button>

          {error && <p className="mt-4 rounded-2xl bg-live/15 px-4 py-3 text-sm text-live">{error}</p>}
          <Button size="lg" className="mt-6 w-full" onClick={join} loading={busy}>
            Gruba katıl
          </Button>
        </>
      )}
    </div>
  );
}

/** Yöneticinin havuza eklediği oyuncuya özel bağlantı: seçim yok, kart zaten hazır. */
function PersonalInvite({ invite, busy, error, onJoin }) {
  const p = invite.player;
  return (
    <>
      <div className="mt-8">
        <p className="display-kicker">{invite.group.name}</p>
        <h1 className="display-xl break-words">Kartın hazır</h1>
      </div>
      <div className="mt-6 flex items-center gap-5 rounded-4xl bg-ink-900 p-5">
        <motion.div
          initial={{ rotateY: 90, opacity: 0 }}
          animate={{ rotateY: 0, opacity: 1 }}
          transition={{ type: 'spring', stiffness: 160, damping: 16, delay: 0.15 }}
          className="shrink-0"
        >
          <PlayerCard player={{ name: p.name, role: p.role, photoId: p.photoId, score: null }} size="md" />
        </motion.div>
        <div className="min-w-0">
          <p className="font-display text-2xl font-extrabold uppercase leading-tight">{p.name}</p>
          <p className="mt-1 text-sm text-ink-300">{ROLE_BY_ID[p.role]?.label}</p>
          <p className="mt-3 text-sm leading-relaxed text-ink-300">
            Yönetici seni bu adla gruba eklemiş. Katıldığında oynadığın maçlar, gollerin ve aldığın puanlar seninle gelir.
          </p>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Info value={invite.group.memberCount} label="üye" />
        <Info value={fmtRemaining(invite.expiresAt)} label="kaldı" small />
      </div>
      {error && <p className="mt-4 rounded-2xl bg-live/15 px-4 py-3 text-sm text-live">{error}</p>}
      <Button size="lg" className="mt-6 w-full" onClick={onJoin} loading={busy}>
        {invite.alreadyMember ? 'Kartı hesabıma bağla' : 'Kartımı al, gruba katıl'}
      </Button>
      <p className="mt-3 text-center text-xs text-ink-400">Bu sen değilsen bağlantıyı kullanma; yöneticiye haber ver.</p>
    </>
  );
}

function Info({ value, label, small }) {
  return (
    <div className="rounded-3xl bg-ink-900 p-3 text-center">
      <p className={`font-display font-extrabold leading-none ${small ? 'text-xl' : 'text-3xl'}`}>{value}</p>
      <p className="mt-1 text-xs text-ink-400">{label}</p>
    </div>
  );
}
