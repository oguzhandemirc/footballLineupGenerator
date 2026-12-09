import { useEffect, useState } from 'react';
import { api } from './client.js';

export const NO_STATS = { played: 0, goals: 0, mvps: 0, winRate: 0, avgRating: null, streak: 0 };

/**
 * Lig tablosu satırları oyuncu kimliğine göre (kartların alt sütunları için).
 * Grup sürümü değişince (maç sonucu, puan) yeniden çekilir.
 */
export function useGroupStats(group) {
  const [statsById, setStatsById] = useState({});
  useEffect(() => {
    let alive = true;
    api(`/groups/${group.id}/stats`)
      .then((s) => alive && setStatsById(Object.fromEntries(s.table.map((r) => [r.playerId, r]))))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [group.id, group.version]);
  return statsById;
}
