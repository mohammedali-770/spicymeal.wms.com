import { router, useLocalSearchParams } from 'expo-router';
import { ScrollView, View } from 'react-native';
import { Jewel, ScreenRow } from '@/components/Launcher';
import { GoldRule, Screen, SectionTitle, T, TopBar, ui } from '@/components/ui';
import { appList, trApp } from '@/lib/apps';
import { useSession } from '@/lib/session';
import { space } from '@/lib/theme';

// One application: its screens, in the website's order and sections. A screen opens inside the app.
export default function AppScreens() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user, lang } = useSession();
  const app = user ? appList(user).find((a) => a.id === id) : undefined;
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  if (!app) {
    return (
      <Screen>
        <TopBar title={trApp(lang, 'Applications')} icon="apps" onBack={back} />
        <T muted style={{ padding: space.lg }}>{trApp(lang, 'Nothing matches — try another word.')}</T>
      </Screen>
    );
  }
  return (
    <Screen>
      <TopBar title={trApp(lang, app.name)} icon="apps" onBack={back} />
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.sm, paddingBottom: space.xxl }}>
        <View style={[ui.row, { gap: space.md }]}>
          <Jewel id={app.id} icon={app.icon} size={52} />
          <View style={ui.grow}>
            <T size="xxl" weight="600">{trApp(lang, app.name)}</T>
            {app.desc ? <T muted>{trApp(lang, app.desc)}</T> : null}
          </View>
        </View>
        <GoldRule />
        {app.sections.map(([group, screens]) => (
          <View key={group ?? 'all'} style={{ gap: space.sm }}>
            {group ? <SectionTitle>{trApp(lang, group)}</SectionTitle> : null}
            {screens.map((n) => <ScreenRow key={n[0]} n={n} app={app} />)}
          </View>
        ))}
      </ScrollView>
    </Screen>
  );
}
