import Ionicons from '@expo/vector-icons/Ionicons';
import * as Linking from 'expo-linking';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ComponentType, type Ref } from 'react';
import { BackHandler, Pressable, StyleSheet, View } from 'react-native';
import { WebView as RNWebView, type WebViewNavigation, type WebViewProps } from 'react-native-webview';
import { Button, Loading, Screen, T, TopBar } from '@/components/ui';
import { api, API_URL, ApiError } from '@/lib/api';
import { navFor, trApp } from '@/lib/apps';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

// The library's class typing turns every prop into "never" (its default type parameter is undefined).
type Handle = { goBack: () => void };
const SITE = new URL(API_URL).origin;
const sameSite = (url: string) => { try { return new URL(url).origin === SITE; } catch { return false; } };
const WebView = RNWebView as unknown as ComponentType<WebViewProps & { ref?: Ref<Handle> }>;

// A screen of the website inside the app. The app asks the server for a one-time link that opens the
// website already signed in as the same person, at the screen asked for (for example "#/orders").
export default function WebScreen() {
  const { to = '#/panel' } = useLocalSearchParams<{ to?: string }>();
  const { user, lang, t } = useSession();
  const view = useRef<Handle>(null);
  const [uri, setUri] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [canGoBack, setCanGoBack] = useState(false);
  const title = user ? navFor(user).find((n) => n[0] === to)?.[1] : undefined;
  const back = useCallback(() => (router.canGoBack() ? router.back() : router.replace('/')), []);

  const open = useCallback(async () => {
    setError(null); setUri(null);
    try {
      const { path } = await api<{ path: string }>('POST', '/api/app/web-link', {});
      setUri(`${API_URL}${path}&to=${encodeURIComponent(to)}`);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t('Something went wrong'));
    }
  }, [to, t]);
  useEffect(() => { void open(); }, [open]);

  // Android's back button steps back inside the website first.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (canGoBack) { view.current?.goBack(); return true; }
      return false;
    });
    return () => sub.remove();
  }, [canGoBack]);

  return (
    <Screen>
      <TopBar title={title ? trApp(lang, title) : t('First Taste Co')} icon="globe-outline" onBack={back} />
      {error ? (
        <View style={{ padding: space.lg, gap: space.md }}>
          <T>{error}</T>
          <Button icon="refresh" label={t('Try again')} onPress={open} />
        </View>
      ) : !uri ? <Loading /> : (
        <View style={{ flex: 1 }}>
          <WebView
            ref={view}
            source={{ uri }}
            style={{ flex: 1, backgroundColor: color.bg }}
            startInLoadingState
            renderLoading={() => <View style={StyleSheet.absoluteFill}><Loading /></View>}
            sharedCookiesEnabled
            allowsBackForwardNavigationGestures
            pullToRefreshEnabled
            setSupportMultipleWindows={false}
            mediaCapturePermissionGrantType="grantIfSameHostElsePrompt"
            onNavigationStateChange={(s: WebViewNavigation) => setCanGoBack(s.canGoBack)}
            // links to other sites (a supplier's page, a map) open in the phone's browser
            onShouldStartLoadWithRequest={(r: WebViewNavigation) => {
              if (sameSite(r.url) || /^(about|blob|data):/.test(r.url)) return true;
              void Linking.openURL(r.url);
              return false;
            }}
          />
          {canGoBack ? (
            <Pressable onPress={() => view.current?.goBack()} accessibilityRole="button" accessibilityLabel={t('Back')} style={s.fab}>
              <Ionicons name={lang === 'ar' ? 'arrow-forward' : 'arrow-back'} size={20} color="#fff" />
            </Pressable>
          ) : null}
        </View>
      )}
    </Screen>
  );
}

const s = StyleSheet.create({
  fab: { position: 'absolute', bottom: 18, start: 18, width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(48,33,34,0.85)', alignItems: 'center', justifyContent: 'center' },
});
