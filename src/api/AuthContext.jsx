import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api, getToken, onUnauthorized, setToken } from './client';
import { registerPush, unregisterPush } from './native';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [state, setState] = useState({ loading: Boolean(getToken()), user: null, groups: [] });

  const refresh = useCallback(async () => {
    if (!getToken()) {
      setState({ loading: false, user: null, groups: [] });
      return;
    }
    try {
      const me = await api('/me');
      setState({ loading: false, user: me.user, groups: me.groups });
    } catch {
      setState({ loading: false, user: null, groups: [] });
    }
  }, []);

  useEffect(() => {
    refresh();
    return onUnauthorized(() => {
      setToken(null);
      setState({ loading: false, user: null, groups: [] });
    });
  }, [refresh]);

  const signIn = useCallback(
    async (mode, payload) => {
      const out = await api(mode === 'register' ? '/auth/register' : '/auth/login', {
        method: 'POST',
        body: payload,
      });
      setToken(out.token);
      await refresh();
      return out.user;
    },
    [refresh],
  );

  const signOut = useCallback(async () => {
    // Oturum belirteci hâlâ geçerliyken cihazı sil: bu telefona artık bildirim gitmesin.
    await unregisterPush();
    await api('/auth/logout', { method: 'POST' }).catch(() => {});
    setToken(null);
    setState({ loading: false, user: null, groups: [] });
  }, []);

  /** Hesabı kalıcı siler (şifre onayıyla). Hata fırlatırsa oturum açık kalır. */
  const deleteAccount = useCallback(async (password) => {
    await api('/me', { method: 'DELETE', body: { password } });
    await unregisterPush({ server: false }); // sunucu cihaz kayıtlarını hesapla birlikte sildi
    setToken(null);
    setState({ loading: false, user: null, groups: [] });
  }, []);

  // Mobil uygulamada: oturum açık ve en az bir grup varken bildirim izni istenir (bir kez).
  const hasGroups = state.groups.length > 0;
  useEffect(() => {
    if (state.user && hasGroups) registerPush();
  }, [state.user, hasGroups]);

  const value = useMemo(
    () => ({ ...state, refresh, signIn, signOut, deleteAccount }),
    [state, refresh, signIn, signOut, deleteAccount],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/**
 * Oturumlu ekranları sarar. Çıkışta ekran geçiş animasyonu bitene kadar eski ekran bir süre daha çizilir;
 * o arada son oturum bilgisini görsün ki kullanıcı boşken çöküp sayfayı siyah bırakmasın.
 */
export function SessionScope({ children }) {
  const auth = useContext(AuthContext);
  const last = useRef(auth);
  if (auth.user) last.current = auth;
  return <AuthContext.Provider value={auth.user ? auth : last.current}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  return useContext(AuthContext);
}
