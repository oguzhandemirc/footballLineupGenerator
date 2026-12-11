import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { useAuth } from '../../api/AuthContext';
import { api } from '../../api/client';
import { DateTimeField } from '../../components/DateTimePicker';
import { DeleteAccountButton } from '../../components/DeleteAccount';
import { PhotoSheet } from '../../components/PhotoPicker';
import { Schedules } from './Schedules';
import { PlayerCard } from '../../components/PlayerCard';
import { Button, Chip, Field, Icon, IconButton, Sheet, Toggle, useToast } from '../../components/ui';
import { navigate } from '../../hooks/useHashRoute';
import { fmtDay, fmtRemaining, fmtTime, formatCode } from '../../lib/format';
import { TTL_PRESETS, USE_PRESETS, inviteLink } from '../../lib/invite';

const STATUS_LABEL = {
  active: { label: 'Aktif', tone: 'bg-lime-400 text-ink-950' },
  expired: { label: 'Süresi doldu', tone: 'bg-ink-700 text-ink-300' },
  revoked: { label: 'İptal edildi', tone: 'bg-ink-700 text-ink-300' },
  used_up: { label: 'Hakkı doldu', tone: 'bg-ink-700 text-ink-300' },
};

function useNow(ms = 30000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

export function GroupTab({ group, run, reload }) {
  const { signOut, refresh, user } = useAuth();
  const toast = useToast();
  const now = useNow();
  const [inviteOpen, setInviteOpen] = useState(false);
  const [fresh, setFresh] = useState(null);
  const [name, setName] = useState(group.name);
  const [showOld, setShowOld] = useState(false);
  const isAdmin = group.me.isAdmin;

  const invites = group.invites ?? [];
  const activeInvites = invites.filter((i) => i.status === 'active');
  const oldInvites = invites.filter((i) => i.status !== 'active');

  async function shareInvite(code) {
    const link = inviteLink(code);
    const text = `${group.name} halı saha grubuna katıl: ${link} (kod: ${formatCode(code)})`;
    try {
      if (navigator.share) await navigator.share({ text });
      else {
        await navigator.clipboard.writeText(text);
        toast('Davet bağlantısı kopyalandı');
      }
    } catch (e) {
      if (e?.name !== 'AbortError') toast('Kopyalanamadı', { tone: 'error' });
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <div>
        <p className="display-kicker">Ayarlar ve</p>
        <h1 className="display-xl">Grup</h1>
      </div>

      <MyPlayer group={group} run={run} reload={reload} />

      {isAdmin && (
        <section className="space-y-3">
          <div className="flex items-end justify-between">
            <div>
              <h2 className="font-display text-3xl font-extrabold uppercase leading-none">Davet kodları</h2>
              <p className="mt-1 text-sm text-ink-400">Kodun süresini ve kaç kişinin kullanabileceğini sen seç.</p>
            </div>
            <Button size="sm" icon="plus" onClick={() => setInviteOpen(true)}>
              Yeni kod
            </Button>
          </div>

          <AnimatePresence>
            {fresh && (
              <motion.div
                initial={{ opacity: 0, scale: 0.9, y: -10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="rounded-4xl bg-gradient-to-br from-lime-400 to-lime-500 p-5 text-center text-ink-950"
              >
                <p className="text-sm font-semibold">Yeni davet kodun hazır</p>
                <p className="mt-1 font-display text-6xl font-extrabold tracking-[0.12em]">{formatCode(fresh)}</p>
                <div className="mt-4 flex justify-center gap-2">
                  <Button variant="dark" icon="share" onClick={() => shareInvite(fresh)}>
                    Gruba gönder
                  </Button>
                  <IconButton icon="x" label="Kapat" variant="dark" onClick={() => setFresh(null)} />
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {activeInvites.length === 0 && !fresh && (
            <p className="rounded-3xl bg-ink-900 p-4 text-sm text-ink-300">
              Aktif davet kodu yok. Yeni kod oluşturup WhatsApp grubuna gönder; arkadaşların kodla ya da bağlantıyla katılsın.
            </p>
          )}
          <ul className="space-y-2">
            {activeInvites.map((inv) => (
              <InviteRow key={inv.code} inv={inv} now={now} onShare={() => shareInvite(inv.code)} onRevoke={async () => {
                if (!window.confirm(`${formatCode(inv.code)} kodu iptal edilsin mi? Bu kodla artık kimse katılamaz.`)) return;
                await run('DELETE', `/invites/${inv.code}`);
                toast('Kod iptal edildi');
              }} />
            ))}
          </ul>
          {oldInvites.length > 0 && (
            <button
              type="button"
              className="inline-flex min-h-10 items-center text-sm text-ink-400 underline"
              onClick={() => setShowOld((s) => !s)}
            >
              {showOld ? 'Eski kodları gizle' : `Eski kodları göster (${oldInvites.length})`}
            </button>
          )}
          {showOld && (
            <ul className="space-y-2 opacity-70">
              {oldInvites.map((inv) => (
                <InviteRow key={inv.code} inv={inv} now={now} />
              ))}
            </ul>
          )}
        </section>
      )}

      <Schedules group={group} run={run} />

      <MatchRules group={group} run={run} />

      <section className="space-y-3">
        <h2 className="font-display text-3xl font-extrabold uppercase leading-none">Üyeler ({group.members.length})</h2>
        <ul className="divide-y divide-ink-700 overflow-hidden rounded-4xl bg-ink-900">
          {group.members.map((m) => (
            <li key={m.userId} className="flex items-center gap-3 px-4 py-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-ink-700 font-display text-lg font-bold">
                {m.displayName.charAt(0).toLocaleUpperCase('tr-TR')}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">
                  {m.displayName}
                  {m.userId === user?.id && <span className="text-ink-400"> (sen)</span>}
                </p>
                <p className="text-xs text-ink-400">
                  {m.isOwner ? 'Kurucu' : m.role === 'admin' ? 'Yönetici' : 'Üye'}
                  {m.username ? `, @${m.username}` : ''}
                  {!m.playerId ? ', oyuncu kaydı yok' : ''}
                </p>
              </div>
              {isAdmin && !m.isOwner && m.userId !== user?.id && (
                <div className="flex gap-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => run('PATCH', `/members/${m.userId}`, { role: m.role === 'admin' ? 'member' : 'admin' })}
                  >
                    {m.role === 'admin' ? 'Yöneticiliği al' : 'Yönetici yap'}
                  </Button>
                  <IconButton
                    icon="x"
                    label="Gruptan çıkar"
                    size={40}
                    onClick={async () => {
                      if (!window.confirm(`${m.displayName} gruptan çıkarılsın mı?`)) return;
                      await run('DELETE', `/members/${m.userId}`);
                      toast(`${m.displayName} gruptan çıkarıldı`);
                    }}
                  />
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>

      {isAdmin && (
        <section className="space-y-3">
          <h2 className="font-display text-3xl font-extrabold uppercase leading-none">Ayarlar</h2>
          <form
            className="flex gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              await run('PATCH', '', { name });
              await refresh();
              toast('Grup adı güncellendi');
            }}
          >
            <input className="field" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} aria-label="Grup adı" />
            <Button type="submit" variant="ghost" disabled={name.trim() === group.name}>
              Kaydet
            </Button>
          </form>
          <Toggle
            checked={group.showScores}
            onChange={(v) => run('PATCH', '', { showScores: v })}
            label="Puanları herkes görsün"
            description="Kapalıyken oyuncu puanlarını ve takım toplamlarını yalnız yöneticiler görür."
          />
        </section>
      )}

      <section className="space-y-2">
        {!group.me.isOwner && (
          <Button
            variant="danger"
            className="w-full"
            onClick={async () => {
              if (!window.confirm(`${group.name} grubundan ayrılmak istiyor musun?`)) return;
              await run('POST', '/leave');
              await refresh();
              navigate('/');
            }}
          >
            Gruptan ayrıl
          </Button>
        )}
        {group.me.isOwner && (
          <Button
            variant="danger"
            className="w-full"
            icon="trash"
            onClick={async () => {
              if (!window.confirm(`${group.name} grubu, tüm maç geçmişiyle birlikte kalıcı olarak silinsin mi?`)) return;
              await api(`/groups/${group.id}`, { method: 'DELETE' });
              await refresh();
              navigate('/');
            }}
          >
            Grubu sil
          </Button>
        )}
        <Button variant="outline" className="w-full" icon="logout" onClick={signOut}>
          Çıkış yap
        </Button>
        <DeleteAccountButton className="w-full" />
        <p className="pt-2 text-center text-sm text-ink-400">
          <a href="#/gizlilik" className="underline underline-offset-4 hover:text-ink-200">
            Gizlilik politikası
          </a>
        </p>
      </section>

      <InviteSheet
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        onCreate={async (body) => {
          const out = await run('POST', '/invites', body);
          setFresh(out.code);
          reload();
        }}
      />
    </div>
  );
}

/** Grubun maç kuralları: herkes görür, yalnız kurucu değiştirir. */
function MatchRules({ group, run }) {
  const toast = useToast();
  const s = group.settings ?? { selfGoals: false, peerRating: true, dynamicScore: false };
  const isOwner = group.me.isOwner;
  const owner = group.members.find((x) => x.isOwner)?.displayName;

  async function set(key, value, done) {
    try {
      await run('PATCH', '', { [key]: value });
      toast(done);
    } catch {
      // hata mesajını run zaten gösterdi
    }
  }

  return (
    <section className="space-y-3">
      <div>
        <h2 className="font-display text-3xl font-extrabold uppercase leading-none">Maç kuralları</h2>
        <p className="mt-1 text-sm text-ink-400">
          {isOwner
            ? 'Grubu sen kurdun; bu kuralları yalnız sen değiştirebilirsin.'
            : `Bu kuralları grubu kuran kişi${owner ? ` (${owner})` : ''} belirler.`}
        </p>
      </div>
      <div className="space-y-2">
        <Toggle
          checked={s.selfGoals}
          readOnly={!isOwner}
          onChange={(v) => set('selfGoals', v, v ? 'Oyuncular kendi golünü yazabilir' : 'Golleri yalnız yönetici yazar')}
          label="Herkes kendi golünü yazsın"
          description="Maçtan sonraki 7 gün içinde oynayan herkes kendi gol sayısını girer; yönetici yine düzeltebilir."
        />
        <Toggle
          checked={s.peerRating}
          readOnly={!isOwner}
          onChange={(v) => set('peerRating', v, v ? 'Maç sonrası puanlama açıldı' : 'Maç sonrası puanlama kapandı')}
          label="Maç sonrası puanlama"
          description="Oynayanlar maçtan sonraki 7 gün içinde birbirine 1-10 arası puan verir."
        />
        <Toggle
          checked={s.peerRating && s.dynamicScore}
          readOnly={!isOwner}
          disabled={!s.peerRating}
          note={!s.peerRating ? 'Bunun için önce maç sonrası puanlamayı aç.' : null}
          onChange={(v) => set('dynamicScore', v, v ? 'Güç artık puanlarla güncellenecek' : 'Güç yalnız yöneticinin puanı')}
          label="Puanlar gücü güncellesin"
          description="Arkadaş puanları oyuncunun gücünü haftadan haftaya azar azar yükseltir ya da düşürür; kura buna göre kurulur."
        />
      </div>
    </section>
  );
}

function InviteRow({ inv, now, onShare, onRevoke }) {
  const s = STATUS_LABEL[inv.status];
  return (
    <li className="flex items-center gap-3 rounded-3xl bg-ink-900 p-4">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="font-display text-3xl font-extrabold tracking-[0.08em]">{formatCode(inv.code)}</span>
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${s.tone}`}>{s.label}</span>
        </div>
        <p className="mt-1 text-xs text-ink-400">
          {inv.status === 'active' ? `${fmtRemaining(inv.expiresAt, now)} kaldı` : `Bitiş: ${fmtDay(inv.expiresAt)} ${fmtTime(inv.expiresAt)}`}
          {', '}
          {inv.maxUses ? `${inv.uses}/${inv.maxUses} kullanıldı` : `${inv.uses} kişi katıldı`}
          {inv.createdBy ? `, ${inv.createdBy} oluşturdu` : ''}
        </p>
      </div>
      {onShare && <IconButton icon="share" label="Paylaş" onClick={onShare} />}
      {onRevoke && <IconButton icon="trash" label="İptal et" onClick={onRevoke} />}
    </li>
  );
}

/** Saat şeridi yarım saatlik: varsayılan bitiş de yarım saate yuvarlansın. */
function roundHalfHour(ms) {
  const step = 30 * 60000;
  return Math.ceil(ms / step) * step;
}

function InviteSheet({ open, onClose, onCreate }) {
  const [ttl, setTtl] = useState(10080);
  const [custom, setCustom] = useState(null);
  const [uses, setUses] = useState(null);
  const [customUses, setCustomUses] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const isCustomTtl = ttl === 'custom';
  const isCustomUses = uses === 'custom';

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const body = isCustomTtl ? { expiresAt: custom } : { ttlMinutes: ttl };
      body.maxUses = isCustomUses ? Number(customUses) : uses;
      await onCreate(body);
      onClose();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open={open} onClose={onClose} kicker="Yeni" title="Davet kodu">
      <div className="space-y-5">
        <div>
          <span className="label">Ne kadar geçerli olsun?</span>
          <div className="flex flex-wrap gap-2">
            {TTL_PRESETS.map((p) => (
              <Chip key={p.minutes} active={ttl === p.minutes} onClick={() => setTtl(p.minutes)}>
                {p.label}
              </Chip>
            ))}
            <Chip
              active={isCustomTtl}
              onClick={() => {
                setTtl('custom');
                if (!custom) setCustom(roundHalfHour(Date.now() + 2 * 86400000));
              }}
            >
              Tarih seç
            </Chip>
          </div>
          {isCustomTtl && (
            <Field hint="En az 5 dakika, en fazla 90 gün.">
              <div className="mt-3">
                <DateTimeField value={custom} min={Date.now() + 5 * 60000} onChange={setCustom} />
              </div>
            </Field>
          )}
        </div>
        <div>
          <span className="label">Kaç kişi kullanabilsin?</span>
          <div className="flex flex-wrap gap-2">
            {USE_PRESETS.map((p) => (
              <Chip key={p.label} active={uses === p.value} onClick={() => setUses(p.value)}>
                {p.label}
              </Chip>
            ))}
            <Chip active={isCustomUses} onClick={() => setUses('custom')}>
              Özel
            </Chip>
          </div>
          {isCustomUses && (
            <input
              type="number"
              min="1"
              max="500"
              className="field mt-3"
              placeholder="Kişi sayısı"
              value={customUses}
              onChange={(e) => setCustomUses(e.target.value)}
            />
          )}
        </div>
        <p className="flex items-start gap-2 rounded-3xl bg-ink-800 p-4 text-sm text-ink-300">
          <Icon name="lock" size={18} className="mt-0.5 shrink-0 text-lime-400" />
          Süresi dolan ya da iptal ettiğin kodla kimse katılamaz. Zaten üye olanlar etkilenmez.
        </p>
        {error && <p className="text-sm text-live">{error}</p>}
        <Button size="lg" className="w-full" icon="key" loading={busy} onClick={submit}>
          Kodu oluştur
        </Button>
      </div>
    </Sheet>
  );
}

function MyPlayer({ group, run, reload }) {
  const toast = useToast();
  const { refresh } = useAuth();
  const claimed = group.players.find((p) => p.id === group.me.playerId);
  const free = group.players.filter((p) => !p.claimedBy);
  const [pick, setPick] = useState('');
  const [photoOpen, setPhotoOpen] = useState(false);

  async function afterPhoto(msg) {
    await Promise.all([reload(), refresh()]);
    toast(msg);
  }

  return (
    <section className="space-y-3">
      <h2 className="font-display text-3xl font-extrabold uppercase leading-none">Kartın</h2>
      <div className="rounded-4xl bg-ink-900 p-4">
        {claimed ? (
          <div className="flex items-center gap-4">
            <button
              type="button"
              className="shrink-0 rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime-400"
              onClick={() => setPhotoOpen(true)}
              aria-label="Kartının fotoğrafını değiştir"
            >
              <PlayerCard player={claimed} size="md" />
            </button>
            <div className="min-w-0 flex-1 space-y-3">
              <p className="text-sm text-ink-300">
                Gruptaki kaydın: <b className="text-ink-100">{claimed.name}</b>. Fotoğrafın üye olduğun her grupta aynı;
                puanın her grupta ayrı.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" icon="camera" onClick={() => setPhotoOpen(true)}>
                  {claimed.photoId ? 'Fotoğrafı değiştir' : 'Selfie ekle'}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => run('PUT', '/me/player', { playerId: null })}>
                  Bağı kaldır
                </Button>
              </div>
            </div>
            <PhotoSheet
              open={photoOpen}
              onClose={() => setPhotoOpen(false)}
              player={claimed}
              onSave={async (image) => {
                await api('/me/photo', { method: 'PUT', body: { image } });
                await afterPhoto('Fotoğrafın kartına kondu');
              }}
              onRemove={async () => {
                await api('/me/photo', { method: 'DELETE' });
                await afterPhoto('Fotoğrafın kaldırıldı');
              }}
            />
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-ink-300">
              Kendini listeden seç ya da yeni oyuncu olarak ekle. Böylece “geliyorum” diyebilir, maç sonrası puan verebilirsin.
            </p>
            {free.length > 0 && (
              <div className="flex gap-2">
                <select className="field" value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Oyuncu kaydı seç">
                  <option value="">Listeden seç</option>
                  {free.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <Button
                  variant="ghost"
                  disabled={!pick}
                  onClick={async () => {
                    await run('PUT', '/me/player', { playerId: pick });
                    toast('Oyuncu kaydın bağlandı');
                  }}
                >
                  Bu benim
                </Button>
              </div>
            )}
            <Button
              variant="outline"
              size="sm"
              icon="plus"
              onClick={async () => {
                await run('PUT', '/me/player', { create: { role: 'her' } });
                toast('Kadroya eklendin');
              }}
            >
              Beni yeni oyuncu olarak ekle
            </Button>
          </div>
        )}
      </div>
    </section>
  );
}
