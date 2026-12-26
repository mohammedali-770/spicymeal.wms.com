// Who is signed in, their language, the Face ID / fingerprint lock, and the queue of actions waiting for a signal.
import * as LocalAuthentication from 'expo-local-authentication';
import NetInfo from '@react-native-community/netinfo';
import { useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Alert, AppState } from 'react-native';
import { setAppsUser } from './apps';
import { api, ApiError, setOnSignedOut, setToken, type User } from './api';
import { translate, type Lang } from './i18n';
import { enqueue, flush, mine, type QueuedAction } from './queue';
import { clearAllAsk } from './ai-core';
import { sendBody } from './real-time';
import { steadyNow } from './steady-clock';
import { cache, prefs, queueStore, secure } from './storage';

type Status = 'loading' | 'signedOut' | 'locked' | 'signedIn';

interface Session {
  status: Status;
  user: User | null;
  lang: Lang;
  t: (phrase: string, vars?: Record<string, string | number>) => string;
  notice: string | null; // a message for the sign-in screen, such as "Your session has ended"
  biometricAvailable: boolean;
  biometricOn: boolean;
  online: boolean;
  pending: QueuedAction[];
  signIn(email: string, password: string, code?: string): Promise<void>;
  signOut(): Promise<void>;
  unlock(): Promise<boolean>;
  setLang(lang: Lang): Promise<void>;
  setBiometricOn(on: boolean): Promise<void>;
  viewAs(userId: number | null): Promise<void>; // the administrator sees the app as another user (null = stop)
  setHiddenApps(ids: string[]): void; // the administrator changed which applications the others see
  passwordChanged(): void;
  // Sends a driver action now, or keeps it on the phone when there is no signal. Returns 'queued' in that case.
  send(a: Omit<QueuedAction, 'id' | 'at'>): Promise<'sent' | 'queued'>;
  syncNow(): Promise<void>;
}

const Ctx = createContext<Session | null>(null);
export const useSession = () => {
  const s = useContext(Ctx);
  if (!s) throw new Error('useSession outside SessionProvider');
  return s;
};

export function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [user, setUser] = useState<User | null>(null);
  const [lang, setLangState] = useState<Lang>('en');
  const [notice, setNotice] = useState<string | null>(null);
  const [biometricAvailable, setBioAvail] = useState(false);
  const [biometricOn, setBioOn] = useState(false);
  const [online, setOnline] = useState(true);
  const [pending, setPending] = useState<QueuedAction[]>([]);
  const syncing = useRef(false);
  const langRef = useRef<Lang>('en');
  langRef.current = lang;
  const userRef = useRef<number | undefined>(undefined);
  userRef.current = user?.id;
  const viewRef = useRef<number | undefined>(undefined);
  viewRef.current = user?.viewing?.id;
  setAppsUser(user);
  const qc = useQueryClient();

  const t = useCallback((p: string, v?: Record<string, string | number>) => translate(lang, p, v), [lang]);

  const clearLocal = useCallback(async () => {
    setToken(null);
    await secure.clearToken();
    await cache.clear();
    await prefs.set('user', '');
    clearAllAsk(); // nor their conversations with Ask the ERP and Ask the handbook
    qc.clear(); // the next person to sign in on this phone must not see this person's screens
    setPending([]);
    setUser(null);
  }, [qc]);

  const loadMe = useCallback(async () => {
    const me = await api<User>('GET', '/api/me');
    if (me.needs_authenticator) { // signed in before this login needed one: the website sets it up, then they sign in here again
      await api('POST', '/api/logout', {}).catch(() => undefined);
      await clearLocal();
      setNotice('Set up your authenticator on the website first, then sign in here.');
      setStatus('signedOut');
      throw new ApiError(401, 'Set up your authenticator on the website first, then sign in here.');
    }
    if (me.viewing?.id !== viewRef.current) { // seen as another user from here on: nothing read as the last one is kept
      viewRef.current = me.viewing?.id;
      await cache.clear();
      clearAllAsk();
      qc.clear();
    }
    setUser(me);
    await prefs.set('user', JSON.stringify(me)); // shown when the app opens with no signal
    if (me.lang === 'ar' || me.lang === 'en') { setLangState(me.lang); await prefs.set('lang', me.lang); }
    return me;
  }, [qc, clearLocal]);

  // Start: language and lock settings, then the saved token.
  useEffect(() => {
    setOnSignedOut(() => {
      void clearLocal().then(() => { setNotice('Your session has ended. Please sign in again.'); setStatus('signedOut'); });
    });
    (async () => {
      const savedLang = await prefs.get('lang');
      if (savedLang === 'ar' || savedLang === 'en') setLangState(savedLang);
      const avail = (await LocalAuthentication.hasHardwareAsync()) && (await LocalAuthentication.isEnrolledAsync());
      setBioAvail(avail);
      const on = avail && (await prefs.get('biometric')) === '1';
      setBioOn(on);
      const saved = await secure.getToken();
      if (!saved) return setStatus('signedOut');
      setToken(saved);
      const cachedUser = await prefs.get('user');
      const who = cachedUser ? (JSON.parse(cachedUser) as User) : null;
      if (who) setUser(who);
      setPending(mine(await queueStore.get(), who?.id));
      if (on) return setStatus('locked');
      try { await loadMe(); } catch (e) { if (!(e instanceof ApiError && e.offline)) return; }
      setStatus('signedIn');
    })();
    return () => setOnSignedOut(null);
  }, [clearLocal, loadMe]);

  // Lock again when the app comes back after more than 5 minutes in the background.
  useEffect(() => {
    let leftAt = 0;
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'background') leftAt = Date.now();
      if (s === 'active' && biometricOn && status === 'signedIn' && leftAt && Date.now() - leftAt > 5 * 60e3) setStatus('locked');
    });
    return () => sub.remove();
  }, [biometricOn, status]);

  // Back in the app after a minute or more: read the person again, so an application the administrator has just
  // hidden or shown changes here without signing in again. With no signal it stays as it was.
  useEffect(() => {
    let leftAt = 0;
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'background') leftAt = Date.now();
      if (s === 'active' && status === 'signedIn' && leftAt && Date.now() - leftAt > 60e3) { leftAt = 0; void loadMe().catch(() => undefined); }
    });
    return () => sub.remove();
  }, [status, loadMe]);

  const syncNow = useCallback(async () => {
    if (syncing.current || viewRef.current) return; // while viewing as another user nothing is sent; it waits
    syncing.current = true;
    try {
      const r = await flush(queueStore, (a) => api(a.method, a.path, sendBody(a.path, a.body, steadyNow())).then(() => undefined), userRef.current);
      if (r.sent.length || r.refused.length) await qc.invalidateQueries();
      if (r.refused.length) {
        Alert.alert(translate(langRef.current, 'Not sent'), r.refused.map((x) => `${x.action.label}: ${translate(langRef.current, x.message)}`).join('\n'));
      }
    } finally {
      setPending(mine(await queueStore.get(), userRef.current));
      syncing.current = false;
    }
  }, [qc]);

  // Send waiting actions as soon as the phone is back online.
  useEffect(() => NetInfo.addEventListener((s) => {
    const up = s.isConnected !== false && s.isInternetReachable !== false;
    setOnline(up);
    if (up && status === 'signedIn') void syncNow();
  }), [status, syncNow]);

  const value = useMemo<Session>(() => ({
    status, user, lang, t, notice, biometricAvailable, biometricOn, online, pending,
    async signIn(email, password, code) {
      const r = await api<{ token: string; user: User }>('POST', '/api/app/login', { email, password, ...(code ? { code } : {}) }, { auth: false });
      // someone who needs an authenticator and has none yet sets it up on the website (it shows the QR code to scan)
      if (r.user.needs_authenticator) {
        setToken(r.token);
        await api('POST', '/api/logout', {}).catch(() => undefined);
        setToken(null);
        throw new ApiError(403, 'Set up your authenticator on the website first, then sign in here.');
      }
      setToken(r.token);
      await secure.setToken(r.token);
      setNotice(null);
      const me = await loadMe().catch(() => { setUser(r.user); return r.user; });
      setPending(mine(await queueStore.get(), me.id)); // what this person did before their session ended; sent below, once signed in
      setStatus('signedIn');
    },
    async signOut() {
      const waiting = mine(await queueStore.get(), user?.id).length;
      if (waiting) {
        const go = await new Promise<boolean>((done) => Alert.alert(translate(lang, 'Not sent yet'),
          translate(lang, '{n} action(s) are still waiting to be sent. They stay on this phone and are sent when you sign in here again.', { n: waiting }),
          [{ text: translate(lang, 'Cancel'), style: 'cancel', onPress: () => done(false) }, { text: translate(lang, 'Sign out'), onPress: () => done(true) }], { onDismiss: () => done(false) }));
        if (!go) return;
      }
      await api('POST', '/api/logout', {}).catch(() => undefined);
      await clearLocal();
      setStatus('signedOut');
    },
    async unlock() {
      const r = await LocalAuthentication.authenticateAsync({ promptMessage: translate(lang, 'Unlock First Taste Co'), cancelLabel: translate(lang, 'Use password instead') });
      if (!r.success) return false;
      try { await loadMe(); } catch (e) { if (!(e instanceof ApiError && e.offline)) return false; }
      setStatus('signedIn');
      return true;
    },
    async setLang(l) {
      setLangState(l);
      await prefs.set('lang', l);
      await api('PUT', '/api/me/lang', { lang: l }).catch(() => undefined);
    },
    async setBiometricOn(on) {
      if (on) {
        const r = await LocalAuthentication.authenticateAsync({ promptMessage: translate(lang, 'Unlock with Face ID or fingerprint') });
        if (!r.success) return;
      }
      setBioOn(on);
      await prefs.set('biometric', on ? '1' : '0');
    },
    async viewAs(userId) {
      await api('POST', userId ? '/api/view-as' : '/api/view-as/stop', userId ? { user_id: userId } : {});
      await loadMe();
      if (!userId) void syncNow();
    },
    setHiddenApps(ids) { setUser((u) => (u ? { ...u, hidden_apps: ids } : u)); },
    passwordChanged() { setUser((u) => (u ? { ...u, must_change_password: 0 } : u)); },
    async send(a) {
      if (user?.viewing) { await api(a.method, a.path, a.body); return 'sent'; } // refused by the server, and never kept for later
      // Keep order: when something is already waiting, this waits behind it.
      if (mine(await queueStore.get(), user?.id).length === 0) {
        try { await api(a.method, a.path, sendBody(a.path, a.body, steadyNow())); return 'sent'; } catch (e) {
          if (!(e instanceof ApiError && (e.offline || e.status >= 500))) throw e;
        }
      }
      await enqueue(queueStore, { ...a, user: user?.id });
      setPending(mine(await queueStore.get(), user?.id));
      return 'queued';
    },
    syncNow,
  }), [status, user, lang, t, notice, biometricAvailable, biometricOn, online, pending, loadMe, clearLocal, syncNow]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
