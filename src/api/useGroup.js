import { useCallback, useEffect, useRef, useState } from 'react';
import { api, eventsUrl } from './client';

/**
 * Bir grubun güncel görünümünü yükler, başkasının yaptığı değişiklikleri (SSE)
 * dinleyip kendini tazeler. `run` ile yapılan her işlem sunucudan dönen güncel
 * görünümü doğrudan uygular.
 */
export function useGroup(groupId) {
  const [group, setGroup] = useState(null);
  const [error, setError] = useState(null);
  const [live, setLive] = useState(false);
  const versionRef = useRef(0);

  const apply = useCallback((view) => {
    if (!view) return;
    versionRef.current = view.version;
    setGroup(view);
  }, []);

  const reload = useCallback(async () => {
    try {
      apply(await api(`/groups/${groupId}`));
      setError(null);
    } catch (e) {
      setError(e);
    }
  }, [groupId, apply]);

  useEffect(() => {
    setGroup(null);
    setError(null);
    reload();
  }, [reload]);

  useEffect(() => {
    if (typeof EventSource === 'undefined') return undefined;
    const es = new EventSource(eventsUrl(groupId));
    es.onopen = () => setLive(true);
    es.onerror = () => setLive(false);
    es.addEventListener('version', (e) => {
      if (Number(e.data) > versionRef.current) reload();
    });
    es.addEventListener('removed', () => {
      es.close();
      reload();
    });
    // Sekmeye dönünce kaçırılmış olabilecek değişiklikleri al.
    const onVisible = () => document.visibilityState === 'visible' && reload();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      es.close();
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [groupId, reload]);

  /** Grup altında bir işlem yap: run('PUT', '/matches/x/lineup', body) */
  const run = useCallback(
    async (method, path, body) => {
      const out = await api(`/groups/${groupId}${path}`, { method, body });
      if (out && out.version !== undefined && out.id === groupId) apply(out);
      else if (out?.group) apply(out.group);
      return out;
    },
    [groupId, apply],
  );

  return { group, error, live, reload, run, setGroup };
}
