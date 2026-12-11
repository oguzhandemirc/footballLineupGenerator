import { AnimatePresence, motion } from 'framer-motion';
import { SoundToggle } from '../components/SoundToggle';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useGroup } from '../api/useGroup';
import { EmptyGoal } from '../components/art';
import { Button, Empty, Icon, IconButton, Spinner, useToast } from '../components/ui';
import { navigate } from '../hooks/useHashRoute';
import { GroupTab } from './tabs/GroupTab';
import { HistoryTab, MatchDetailSheet } from './tabs/HistoryTab';
import { MatchTab } from './tabs/MatchTab';
import { PlayersTab } from './tabs/PlayersTab';
import { TableTab } from './tabs/TableTab';

const TABS = [
  { id: 'mac', label: 'Maç', icon: 'ball' },
  { id: 'kadro', label: 'Kadro', icon: 'users' },
  { id: 'gecmis', label: 'Geçmiş', icon: 'clock' },
  { id: 'tablo', label: 'Tablo', icon: 'trophy' },
  { id: 'grup', label: 'Grup', icon: 'cog' },
];

export function GroupScreen({ groupId, tab, item }) {
  const { group, error, live, run, setGroup, reload } = useGroup(groupId);
  const toast = useToast();
  const [detailId, setDetailId] = useState(null);
  /** Başlık satırındaki yuva: Maç sekmesi maç seçicisini buraya çizer. */
  const [headerSlot, setHeaderSlot] = useState(null);
  const active = TABS.some((t) => t.id === tab) ? tab : 'mac';

  // #/g/<id>/gecmis/<maç> (ör. puanlama bildirimi) maç ayrıntısını açar.
  useEffect(() => {
    if (active === 'gecmis' && item) setDetailId(item);
  }, [active, item]);
  const closeDetail = useCallback(() => {
    setDetailId(null);
    // Adresteki maç kimliğini geçmişe yeni kayıt eklemeden sil: aynı bağlantı yeniden açılabilsin.
    if (active === 'gecmis' && item) window.location.replace(`#/g/${groupId}/gecmis`);
  }, [active, item, groupId]);

  /** Hata mesajını bildirim olarak göster, sonra sunucudaki hale dön. */
  const safeRun = useCallback(
    async (...args) => {
      try {
        return await run(...args);
      } catch (e) {
        toast(e.message, { tone: 'error' });
        reload();
        throw e;
      }
    },
    [run, toast, reload],
  );

  const playersById = useMemo(() => {
    if (!group) return {};
    const map = {};
    for (const p of group.archivedPlayers ?? []) map[p.id] = { ...p, role: 'her', score: null, archived: true };
    for (const p of group.players) map[p.id] = p;
    return map;
  }, [group]);

  if (error) {
    return (
      <div className="mx-auto max-w-xl px-4 pt-safe">
        <IconButton icon="back" label="Gruplarım" onClick={() => navigate('/')} />
        <Empty
          art={<EmptyGoal />}
          title="Gruba ulaşılamadı"
          action={
            <Button variant="ghost" onClick={() => navigate('/')}>
              Gruplarıma dön
            </Button>
          }
        >
          {error.message}
        </Empty>
      </div>
    );
  }

  if (!group) {
    return (
      <div className="grid min-h-dvh place-items-center text-lime-400">
        <Spinner size={40} />
      </div>
    );
  }

  const ctx = { group, run: safeRun, setGroup, reload, playersById, openMatch: setDetailId };

  return (
    <div className="mx-auto min-h-dvh max-w-6xl px-4 pb-36 pt-safe sm:px-6">
      <header className="flex items-center gap-3">
        <IconButton icon="back" label="Gruplarım" onClick={() => navigate('/')} />
        <SoundToggle size={40} />
        {/* Maç sekmesinde maç seçici aynı satıra gelir; grup adı o zaman daralır. */}
        <div className={`min-w-0 ${active === 'mac' ? 'max-w-[38%] shrink-0 sm:max-w-xs' : 'flex-1'}`}>
          <p className="truncate font-display text-xl font-bold uppercase leading-none" title={group.name}>
            {group.name}
          </p>
          <p className="mt-0.5 flex items-center gap-1.5 whitespace-nowrap text-xs text-ink-400">
            <span
              className={`h-1.5 w-1.5 shrink-0 rounded-full ${live ? 'bg-lime-400 animate-live-pulse' : 'bg-ink-500'}`}
            />
            {live ? (
              <span className="truncate">
                Canlı
                <span className={active === 'mac' ? 'hidden lg:inline' : 'hidden sm:inline'}>
                  : değişiklikler anında gelir
                </span>
              </span>
            ) : (
              'Bağlanıyor'
            )}
          </p>
        </div>
        {active === 'mac' && <div ref={setHeaderSlot} className="min-w-0 flex-1" />}
        {group.pendingRating && (
          <IconButton
            icon="star"
            label="Puan vermeyi bekleyen maç"
            variant="lime"
            badge={group.pendingRating.remaining}
            onClick={() => setDetailId(group.pendingRating.matchId)}
          />
        )}
      </header>

      <AnimatePresence mode="wait">
        <motion.main
          key={active}
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -10 }}
          transition={{ duration: 0.2 }}
          className="mt-6"
        >
          {active === 'mac' && <MatchTab {...ctx} headerSlot={headerSlot} focusMatchId={item} />}
          {active === 'kadro' && <PlayersTab {...ctx} />}
          {active === 'gecmis' && <HistoryTab {...ctx} />}
          {active === 'tablo' && <TableTab {...ctx} />}
          {active === 'grup' && <GroupTab {...ctx} />}
        </motion.main>
      </AnimatePresence>

      <MatchDetailSheet
        groupId={group.id}
        matchId={detailId}
        onClose={closeDetail}
        run={safeRun}
        version={group.version}
      />

      <BottomNav groupId={group.id} active={active} />
    </div>
  );
}

/** Referanstaki yüzen hap biçimli alt menü. */
function BottomNav({ groupId, active }) {
  return (
    <motion.nav
      // layoutRoot: sabit menüdeki seçili hap, sayfa kaydırılınca kaymış konumdan animasyon yapmasın
      layoutRoot
      className="fixed inset-x-0 bottom-0 z-30 flex justify-center px-3"
      style={{ paddingBottom: 'max(12px, env(safe-area-inset-bottom))' }}
      aria-label="Grup menüsü"
    >
      <div className="flex items-center gap-1 rounded-full border border-ink-700 bg-ink-900/90 p-1.5 shadow-2xl backdrop-blur-md">
        {TABS.map((t) => {
          const on = t.id === active;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => navigate(`/g/${groupId}/${t.id}`)}
              aria-current={on ? 'page' : undefined}
              className={`relative flex h-12 items-center justify-center gap-2 rounded-full transition-colors ${
                on ? 'px-5 text-ink-950' : 'w-12 text-ink-300 hover:text-ink-100 sm:w-auto sm:px-4'
              }`}
            >
              {on && (
                <motion.span
                  layoutId="nav-pill"
                  className="absolute inset-0 rounded-full bg-lime-400"
                  transition={{ type: 'spring', stiffness: 500, damping: 36 }}
                />
              )}
              <span className="relative">
                <Icon name={t.icon} size={21} />
              </span>
              <span className={`relative text-sm font-semibold ${on ? '' : 'hidden sm:inline'}`}>{t.label}</span>
            </button>
          );
        })}
      </div>
    </motion.nav>
  );
}
