import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, getToken, onUnauthorized, setToken } from './client';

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
    await api('/auth/logout', { method: 'POST' }).catch(() => {});
    setToken(null);
    setState({ loading: false, user: null, groups: [] });
  }, []);

  const value = useMemo(() => ({ ...state, refresh, signIn, signOut }), [state, refresh, signIn, signOut]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  return useContext(AuthContext);
}
