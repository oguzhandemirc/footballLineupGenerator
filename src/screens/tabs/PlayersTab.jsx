import { AnimatePresence, motion } from 'framer-motion';
import { useMemo, useState } from 'react';
import { EmptyGoal } from '../../components/art';
import { PhotoSheet } from '../../components/PhotoPicker';
import { PlayerCard } from '../../components/PlayerCard';
import { Button, Chip, Empty, Field, Icon, IconButton, Sheet, useToast } from '../../components/ui';
import { ROLES, ROLE_BY_ID } from '../../lib/constants';
import { fmtRemaining } from '../../lib/format';
import { playerInviteText, shareOrCopy } from '../../lib/invite';

import { api } from '../../api/client';
import { NO_STATS, useGroupStats } from '../../api/useGroupStats';

export function PlayersTab({ group, run, reload }) {
  const toast = useToast();
  const isAdmin = group.me.isAdmin;
  const [query, setQuery] = useState('');
  const [role, setRole] = useState('all');
  const [editing, setEditing] = useState(null); // null | 'new' | player
  const [viewing, setViewing] = useState(null); // üye bir kartı açtı (salt okunur)
  const [reportFor, setReportFor] = useState(null);
  const [blockFor, setBlockFor] = useState(null); // { player, userId }
  const [ruleOpen, setRuleOpen] = useState(false);
  const [photoFor, setPhotoFor] = useState(null);
  /** Açık pencere eski bir kopyayı tutar; engel gibi değişiklikler güncel kayıttan okunsun. */
  const fresh = (p) => (p && p !== 'new' ? (group.players.find((x) => x.id === p.id) ?? p) : p);
  const isMe = (p) => p.id === group.me.playerId;

  /** Şikâyet / engelleme (App Store 1.2): kendin dışındaki her kart için. */
  function safetyFor(p) {
    if (!p || p === 'new' || isMe(p)) return null;
    const userId = group.members.find((x) => x.playerId === p.id)?.userId ?? null;
    const closeAll = () => {
      setEditing(null);
      setViewing(null);
    };
    return {
      blocked: Boolean(p.blocked),
      // Engelleme hesaba yapılır: hesabı bağlı olmayan kayıt yalnız şikâyet edilir.
      canBlock: Boolean(userId) && userId !== group.me.userId,
      onReport: () => {
        closeAll();
        setReportFor(p);
      },
      onBlock: () => {
        closeAll();
        setBlockFor({ player: p, userId });
      },
      onUnblock: async () => {
        try {
          await api(`/me/blocks/${userId}`, { method: 'DELETE' });
          await reload();
          toast(`${p.name} için engel kaldırıldı`);
        } catch (e) {
          toast(e.message, { tone: 'error' });
        }
      },
    };
  }
  // Kartların alt sütunları lig tablosundan: maç, gol, MVP, galibiyet %, arkadaş puanı, seri.
  const statsById = useGroupStats(group);

  const list = useMemo(() => {
    const q = query.trim().toLocaleLowerCase('tr-TR');
    return group.players
      .filter((p) => role === 'all' || p.role === role)
      .filter((p) => !q || p.name.toLocaleLowerCase('tr-TR').includes(q))
      .sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || a.name.localeCompare(b.name, 'tr'));
  }, [group.players, query, role]);

  const nameOf = (id) => group.players.find((p) => p.id === id)?.name ?? '?';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="display-kicker">Grubun</p>
          <h1 className="display-xl">Kadrosu</h1>
        </div>
        {isAdmin && (
          <Button icon="plus" onClick={() => setEditing('new')}>
            Oyuncu ekle
          </Button>
        )}
      </div>

      <div className="space-y-3">
        <div className="relative">
          <input
            className="field pl-11"
            placeholder="Oyuncu ara"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Oyuncu ara"
          />
          <Icon name="users" size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-ink-400" />
        </div>
        <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
          <Chip active={role === 'all'} onClick={() => setRole('all')}>
            Hepsi ({group.players.length})
          </Chip>
          {ROLES.map((r) => (
            <Chip key={r.id} active={role === r.id} onClick={() => setRole(r.id)}>
              {r.label}
            </Chip>
          ))}
        </div>
      </div>

      {list.length === 0 ? (
        <Empty art={<EmptyGoal />} title={group.players.length ? 'Kimse bulunamadı' : 'Kadro boş'}>
          {group.players.length
            ? 'Aramayı ya da mevki filtresini değiştir.'
            : isAdmin
              ? 'Oyuncuları ekle ya da Grup sekmesinden davet kodu oluşturup gruba gönder.'
              : 'Yönetici oyuncuları ekleyince burada görünecek.'}
        </Empty>
      ) : (
        <motion.ul layout className="grid grid-cols-3 gap-x-2 gap-y-4 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8">
          <AnimatePresence>
            {list.map((p) => (
              <motion.li
                layout
                key={p.id}
                initial={{ opacity: 0, scale: 0.85 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.85 }}
                className="flex flex-col items-center"
              >
                <motion.button
                  type="button"
                  whileHover={{ y: -4 }}
                  whileTap={{ scale: 0.95 }}
                  disabled={!isAdmin && isMe(p)}
                  onClick={() => (isAdmin ? setEditing(p) : setViewing(p))}
                  className="rounded-xl disabled:cursor-default"
                  aria-label={isAdmin ? `${p.name} düzenle` : p.name}
                >
                  <PlayerCard player={p} size="md" stats={statsById[p.id] ?? NO_STATS} />
                </motion.button>
                <span className="mt-1 max-w-full truncate px-1 text-center text-xs text-ink-400">
                  {p.claimedBy ? `Hesap: ${p.claimedBy}` : 'hesap bağlı değil'}
                </span>
              </motion.li>
            ))}
          </AnimatePresence>
        </motion.ul>
      )}

      {isAdmin && (
        <section className="rounded-4xl bg-ink-900 p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-3xl font-extrabold uppercase leading-none">Takım kuralları</h2>
              <p className="mt-1 text-sm text-ink-400">
                Kardeşler aynı takımda olsun, iki yıldız ayrı düşsün: kura bunlara uyar.
              </p>
            </div>
            <IconButton icon="plus" label="Kural ekle" variant="lime" onClick={() => setRuleOpen(true)} />
          </div>
          {group.rules?.length ? (
            <ul className="mt-4 space-y-2">
              {group.rules.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-2 rounded-3xl bg-ink-800 px-4 py-3">
                  <span className="text-sm">
                    <b>{nameOf(r.a)}</b> ile <b>{nameOf(r.b)}</b>{' '}
                    <span className={r.kind === 'together' ? 'text-lime-400' : 'text-live'}>
                      {r.kind === 'together' ? 'aynı takımda' : 'ayrı takımlarda'}
                    </span>
                  </span>
                  <IconButton
                    icon="trash"
                    label="Kuralı sil"
                    size={40}
                    onClick={async () => {
                      await run('DELETE', `/rules/${r.id}`);
                      toast('Kural silindi');
                    }}
                  />
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 text-sm text-ink-500">Henüz kural yok.</p>
          )}
        </section>
      )}

      <PlayerSheet
        key={editing === 'new' ? 'new' : editing?.id ?? 'none'}
        open={Boolean(editing)}
        player={editing === 'new' ? null : fresh(editing)}
        safety={safetyFor(fresh(editing))}
        onClose={() => setEditing(null)}
        onSave={async (body) => {
          if (editing === 'new') {
            await run('POST', '/players', body);
            toast(`${body.name} kadroya eklendi`);
          } else {
            await run('PATCH', `/players/${editing.id}`, body);
            toast('Oyuncu güncellendi');
          }
        }}
        onDelete={
          editing && editing !== 'new'
            ? async () => {
                await run('DELETE', `/players/${editing.id}`);
                toast(`${editing.name} kadrodan çıkarıldı`);
              }
            : undefined
        }
        onPhoto={
          editing && editing !== 'new' && !editing.claimedBy
            ? () => {
                setPhotoFor(editing);
                setEditing(null);
              }
            : undefined
        }
        invite={editing && editing !== 'new' ? group.playerInvites?.[editing.id] : undefined}
        onInvite={
          editing && editing !== 'new' && !editing.claimedBy
            ? async () => {
                const out = await run('POST', `/players/${editing.id}/invite`);
                const how = await shareOrCopy(
                  playerInviteText({ playerName: editing.name, groupName: group.name, code: out.code }),
                );
                if (how === 'copied') toast('Bağlantı kopyalandı. WhatsApp\'tan gönderebilirsin.');
              }
            : undefined
        }
      />
      {/* Hesabı olmayan oyuncunun fotoğrafını yönetici ekler; hesabı olan kendi selfiesini Grup sekmesinden koyar. */}
      <PhotoSheet
        open={Boolean(photoFor)}
        onClose={() => setPhotoFor(null)}
        title={photoFor?.name ?? 'Oyuncu'}
        player={photoFor && (group.players.find((p) => p.id === photoFor.id) ?? photoFor)}
        onSave={async (image) => {
          await run('PUT', `/players/${photoFor.id}/photo`, { image });
          toast(`${photoFor.name} kartına fotoğraf kondu`);
        }}
        onRemove={async () => {
          await run('DELETE', `/players/${photoFor.id}/photo`);
          toast('Fotoğraf kaldırıldı');
        }}
      />
      <PlayerViewSheet
        open={Boolean(viewing)}
        player={fresh(viewing)}
        stats={viewing ? (statsById[viewing.id] ?? NO_STATS) : NO_STATS}
        safety={safetyFor(fresh(viewing))}
        onClose={() => setViewing(null)}
      />
      <ReportSheet
        key={reportFor?.id ?? 'none'}
        player={reportFor}
        onClose={() => setReportFor(null)}
        onSend={async (body) => {
          await run('POST', `/players/${reportFor.id}/report`, body);
          toast('Şikâyetin alındı. 24 saat içinde incelenir.');
        }}
      />
      <BlockSheet
        target={blockFor}
        onClose={() => setBlockFor(null)}
        onConfirm={async () => {
          await api(`/me/blocks/${blockFor.userId}`, { method: 'PUT' });
          await reload();
          toast(`${blockFor.player.name} engellendi`);
        }}
        onReport={() => {
          const p = blockFor.player;
          setBlockFor(null);
          setReportFor(p);
        }}
      />
      <RuleSheet
        open={ruleOpen}
        onClose={() => setRuleOpen(false)}
        players={group.players}
        onSave={async (body) => {
          await run('POST', '/rules', body);
          toast('Kural eklendi');
        }}
      />
    </div>
  );
}

function PlayerSheet({ open, player, safety, onClose, onSave, onDelete, onPhoto, invite, onInvite }) {
  const [form, setForm] = useState({
    name: player?.name ?? '',
    role: player?.role ?? 'her',
    // Kaydırıcı yöneticinin verdiği temel puanı düzenler; dinamik güç onun üstüne hesaplanır.
    score: player?.baseScore ?? player?.score ?? 65,
  });
  const dynamic = player && player.baseScore != null && player.score != null && player.score !== player.baseScore;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [inviting, setInviting] = useState(false);

  async function sendInvite() {
    setInviting(true);
    setError(null);
    try {
      await onInvite();
    } catch (err) {
      setError(err.message);
    } finally {
      setInviting(false);
    }
  }

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onSave({ ...form, score: Number(form.score) });
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open={open} onClose={onClose} kicker={player ? 'Düzenle' : 'Yeni'} title="Oyuncu" wide>
      {/* Masaüstünde iki sütun (kart | form) ki pencere kaydırma istemesin; telefonda alt alta. */}
      <form onSubmit={submit} className="grid gap-5 sm:grid-cols-[200px_1fr] sm:gap-8">
        {/* Kart önizlemesi: puan değiştikçe kartın bandı değişir */}
        <div className="flex flex-col items-center gap-3 sm:pt-1">
          <motion.div key={`${form.score >= 90}${form.score >= 85}${form.score >= 80}${form.score >= 75}${form.score >= 70}`} initial={{ rotateY: 90 }} animate={{ rotateY: 0 }} transition={{ type: 'spring', stiffness: 200, damping: 18 }}>
            <PlayerCard player={{ ...form, photoId: player?.photoId, name: form.name || 'Oyuncu' }} size="lg" />
          </motion.div>
          {player &&
            (onPhoto ? (
              <Button size="sm" variant="ghost" icon="camera" onClick={onPhoto}>
                {player.photoId ? 'Fotoğrafı değiştir' : 'Fotoğraf ekle'}
              </Button>
            ) : (
              <p className="max-w-[220px] text-center text-xs text-ink-400">
                Fotoğrafını {player.claimedBy} kendi hesabından ekler (Grup sekmesi, Kartın).
              </p>
            ))}
          {/* Havuzdaki ama uygulamaya girmemiş oyuncu: kişisel bağlantıyla bu karta kavuşur. */}
          {player && onInvite && (
            <div className="w-full rounded-3xl bg-ink-800 p-4">
              <p className="text-sm font-semibold">Uygulamada değil</p>
              <p className="mt-1 text-xs leading-relaxed text-ink-300">
                Bağlantıyı gönder. {player.name} girince bu kartla eşleşir; geçmiş maçları, golleri ve puanı onunla gelir.
              </p>
              <Button size="sm" icon="link" className="mt-3 w-full" onClick={sendInvite} loading={inviting}>
                {invite ? 'Bağlantıyı tekrar gönder' : 'Davet bağlantısı gönder'}
              </Button>
              {invite && (
                <p className="mt-2 text-center text-xs text-ink-400">{fmtRemaining(invite.expiresAt)} daha geçerli</p>
              )}
            </div>
          )}
          {safety && <SafetyActions {...safety} />}
        </div>
        <div className="space-y-5">
          <Field label="Ad">
            <input
              className="field"
              value={form.name}
              maxLength={30}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="ornek: Burak"
              required
            />
          </Field>
          <div>
            <span className="label">Mevki</span>
            <div className="grid grid-cols-4 gap-2">
              {ROLES.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setForm({ ...form, role: r.id })}
                  className={`h-11 rounded-full text-sm font-medium ${form.role === r.id ? 'bg-lime-400 text-ink-950' : 'bg-ink-800'}`}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>
          <div>
            <div className="flex items-baseline justify-between">
              <span className="label">{dynamic ? 'Temel puan' : 'Puan'}</span>
              <span className="font-display text-3xl font-extrabold leading-none text-lime-400">{form.score}</span>
            </div>
            <input
              type="range"
              min="1"
              max="99"
              value={form.score}
              onChange={(e) => setForm({ ...form, score: Number(e.target.value) })}
              className="w-full accent-lime-400"
              aria-label={dynamic ? 'Temel puan' : 'Puan'}
            />
            {dynamic && (
              <p className="mt-1 text-sm font-medium text-ink-200">
                Maç puanlarıyla güncel güç: <span className="text-lime-400">{player.score}</span> (temel {player.baseScore})
              </p>
            )}
            <p className="mt-1 text-xs text-ink-400">
              Puanı yalnız yöneticiler görür. Maç sonrası oyuncuların birbirine verdiği puanlar Tablo sekmesinde.
            </p>
          </div>
          {error && <p className="text-sm text-live">{error}</p>}
          <div className="flex gap-3">
            {onDelete && (
              <Button
                variant="danger"
                icon="trash"
                className="flex-1"
                onClick={async () => {
                  if (!window.confirm(`${player.name} kadrodan çıkarılsın mı? Geçmiş maçlarda adı kalır.`)) return;
                  await onDelete();
                  onClose();
                }}
              >
                Kadrodan çıkar
              </Button>
            )}
            <Button type="submit" className="flex-[1.4]" loading={busy}>
              {player ? 'Kaydet' : 'Kadroya ekle'}
            </Button>
          </div>
        </div>
      </form>
    </Sheet>
  );
}

/** Üyenin açtığı kart: düzenleme yok, yalnız şikâyet / engelleme. */
function PlayerViewSheet({ open, player, stats, safety, onClose }) {
  return (
    <Sheet open={open} onClose={onClose} kicker="Oyuncu" title={player?.name ?? ''}>
      {player && (
        <div className="flex flex-col items-center gap-4">
          <PlayerCard player={player} size="lg" stats={stats} />
          <p className="text-sm text-ink-400">
            {ROLE_BY_ID[player.role]?.label}
            {' · '}
            {player.claimedBy ? `Hesap: ${player.claimedBy}` : 'hesap bağlı değil'}
          </p>
          {safety && <SafetyActions {...safety} />}
        </div>
      )}
    </Sheet>
  );
}

function SafetyActions({ blocked, canBlock, onReport, onBlock, onUnblock }) {
  const [busy, setBusy] = useState(false);
  return (
    <div className="w-full rounded-3xl bg-ink-800 p-4">
      <p className="text-sm font-semibold">Uygunsuz bir şey mi var?</p>
      <p className="mt-1 text-xs leading-relaxed text-ink-300">
        Fotoğraf, ad ya da davranış kurallara aykırıysa bildir; 24 saat içinde incelenir.
        {blocked && ' Bu kişiyi engelledin; fotoğrafını görmüyorsun.'}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" variant="danger" className="flex-1" onClick={onReport}>
          Şikâyet et
        </Button>
        {canBlock &&
          (blocked ? (
            <Button
              size="sm"
              variant="outline"
              className="flex-1"
              loading={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await onUnblock();
                } finally {
                  setBusy(false);
                }
              }}
            >
              Engeli kaldır
            </Button>
          ) : (
            <Button size="sm" variant="outline" icon="lock" className="flex-1" onClick={onBlock}>
              Engelle
            </Button>
          ))}
      </div>
    </div>
  );
}

const REPORT_REASONS = [
  { id: 'photo', label: 'Uygunsuz fotoğraf' },
  { id: 'name', label: 'Uygunsuz isim' },
  { id: 'abuse', label: 'Taciz veya hakaret' },
  { id: 'other', label: 'Diğer' },
];
const NOTE_MAX = 300;

function ReportSheet({ player, onClose, onSend }) {
  const [reason, setReason] = useState(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  async function send() {
    setBusy(true);
    setError(null);
    try {
      await onSend({ reason, note: note.trim() });
      onClose();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open={Boolean(player)} onClose={onClose} kicker={player?.name} title="Şikâyet et">
      <div className="space-y-4">
        <p className="text-sm text-ink-300">
          Neden şikâyet ediyorsun? Şikâyet edilen kişiye kimin bildirdiği söylenmez.
        </p>
        <div className="grid grid-cols-2 gap-2">
          {REPORT_REASONS.map((r) => (
            <button
              key={r.id}
              type="button"
              aria-pressed={reason === r.id}
              onClick={() => setReason(r.id)}
              className={`min-h-12 rounded-3xl px-3 py-2 text-sm font-medium ${reason === r.id ? 'bg-lime-400 text-ink-950' : 'bg-ink-800'}`}
            >
              {r.label}
            </button>
          ))}
        </div>
        <Field label="Not (isteğe bağlı)" hint={`${note.length}/${NOTE_MAX}`}>
          <textarea
            className="field min-h-24 resize-none"
            value={note}
            maxLength={NOTE_MAX}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Kısaca ne olduğunu yaz"
          />
        </Field>
        {error && <p className="text-sm text-live">{error}</p>}
        <Button size="lg" className="w-full" disabled={!reason} loading={busy} onClick={send}>
          Şikâyeti gönder
        </Button>
      </div>
    </Sheet>
  );
}

function BlockSheet({ target, onClose, onConfirm, onReport }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const name = target?.player.name;
  return (
    <Sheet open={Boolean(target)} onClose={onClose} kicker={name} title="Engelle">
      <div className="space-y-4">
        <p className="leading-relaxed text-ink-200">
          {name} engellensin mi? Bu kişinin fotoğrafını artık görmezsin; şikâyet etmek istersen ayrıca bildir.
        </p>
        <p className="text-sm text-ink-400">Engeli istediğin an kartından kaldırabilirsin.</p>
        {error && <p className="text-sm text-live">{error}</p>}
        <div className="flex flex-wrap gap-3">
          <Button variant="ghost" className="flex-1" onClick={onReport}>
            Şikâyet et
          </Button>
          <Button
            variant="danger"
            icon="lock"
            className="flex-1"
            loading={busy}
            onClick={async () => {
              setBusy(true);
              setError(null);
              try {
                await onConfirm();
                onClose();
              } catch (e) {
                setError(e.message);
              } finally {
                setBusy(false);
              }
            }}
          >
            Engelle
          </Button>
        </div>
      </div>
    </Sheet>
  );
}

function RuleSheet({ open, onClose, players, onSave }) {
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [kind, setKind] = useState('apart');
  const [busy, setBusy] = useState(false);
  const sorted = [...players].sort((x, y) => x.name.localeCompare(y.name, 'tr'));
  return (
    <Sheet open={open} onClose={onClose} kicker="Yeni" title="Kural">
      <div className="space-y-4">
        <Field label="Birinci oyuncu">
          <select className="field" value={a} onChange={(e) => setA(e.target.value)}>
            <option value="">Seç</option>
            {sorted.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({ROLE_BY_ID[p.role]?.label})
              </option>
            ))}
          </select>
        </Field>
        <Field label="İkinci oyuncu">
          <select className="field" value={b} onChange={(e) => setB(e.target.value)}>
            <option value="">Seç</option>
            {sorted
              .filter((p) => p.id !== a)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({ROLE_BY_ID[p.role]?.label})
                </option>
              ))}
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-2">
          {[
            ['together', 'Aynı takımda'],
            ['apart', 'Ayrı takımlarda'],
          ].map(([k, l]) => (
            <button
              key={k}
              type="button"
              onClick={() => setKind(k)}
              className={`h-12 rounded-full text-sm font-semibold ${kind === k ? 'bg-lime-400 text-ink-950' : 'bg-ink-800'}`}
            >
              {l}
            </button>
          ))}
        </div>
        <Button
          size="lg"
          className="w-full"
          disabled={!a || !b}
          loading={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await onSave({ a, b, kind });
              setA('');
              setB('');
              onClose();
            } finally {
              setBusy(false);
            }
          }}
        >
          Kuralı ekle
        </Button>
      </div>
    </Sheet>
  );
}
