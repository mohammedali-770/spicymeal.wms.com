import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Button, Loading, Screen, T, TopBar } from '@/components/ui';
import { api, API_URL } from '@/lib/api';
import { navFor, trApp } from '@/lib/apps';
import { useSession } from '@/lib/session';
import { space } from '@/lib/theme';

// In a desktop browser (the preview of the app) the website cannot be shown inside the page, so it opens in a new tab.
export default function WebScreen() {
  const { to = '#/panel' } = useLocalSearchParams<{ to?: string }>();
  const { user, lang, t } = useSession();
  const [uri, setUri] = useState<string | null>(null);
  const title = user ? navFor(user).find((n) => n[0] === to)?.[1] : undefined;
  useEffect(() => {
    api<{ path: string }>('POST', '/api/app/web-link', {}).then(({ path }) => setUri(`${API_URL}${path}&to=${encodeURIComponent(to)}`), () => setUri(`${API_URL}/${to}`));
  }, [to]);
  return (
    <Screen>
      <TopBar title={title ? trApp(lang, title) : t('First Taste Co')} icon="globe-outline" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <View style={{ padding: space.lg, gap: space.md }}>
        {uri ? <><T>{title ? trApp(lang, title) : ''}</T><Button icon="open-outline" label={t('Open the website')} onPress={() => window.open(uri, '_blank')} /></> : <Loading />}
      </View>
    </Screen>
  );
}
