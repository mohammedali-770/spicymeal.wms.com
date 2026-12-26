// Menu Screens for a branch account (the website's #/menu-screens for BRANCH): its own TV screens, to look at only.
// Marketing sets the screens up and chooses what they play; the branch sees what each plays and whether it is on.
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { Badge, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { STATE_LABEL, msNow, msSync, msWhy, type MsMine } from '@/lib/msc-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

export default function MyScreens() {
  const { t } = useSession();
  const r = useQuery({ queryKey: ['msc', 'mine'], queryFn: () => api<{ screens: MsMine[] }>('GET', '/api/menu-screens/mine') });
  const [refreshing, setRefreshing] = useState(false);
  const refresh = async () => { setRefreshing(true); try { await r.refetch(); } finally { setRefreshing(false); } };
  const list = r.data?.screens ?? [];
  return (
    <Screen>
      <TopBar title={t('Menu Screens')} icon="tv-outline" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { void refresh(); }} tintColor={color.accent} />}>
        <PageHead title={t('Menu Screens')} sub={t('The TV screens in your branch: what each one plays, and whether it is on. Marketing chooses what they play.')} icon="tv-outline" />
        {list.some((x) => x.state === 'offline') ? <Note tone="warn">{t('A screen is offline. Check that the TV is switched on and connected to the internet. If it stays offline, tell Marketing.')}</Note> : null}
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : list.length ? list.map((x) => {
          const [label, tone] = STATE_LABEL[x.state] ?? STATE_LABEL.never;
          const sync = msSync(x);
          const now = msNow(x);
          return (
            <Card key={x.id} title={`${t('Screen')} ${x.slot}`} right={<Badge label={t(label)} tone={tone} />} bodyStyle={{ gap: 4 }}>
              {x.name ? <T size="xs" muted>{x.name}</T> : null}
              <View style={os.line}>
                <T size="sm" muted style={{ flex: 1 }}>{t('Plays now')}</T>
                <View style={{ alignItems: 'flex-end' }}>
                  <T size="sm" weight="600">{now.name ?? t(now.say ?? 'Nothing')}</T>
                  {now.why ? <T size="xs" muted>{t(now.why)}</T> : null}
                </View>
              </View>
              {x.closed_from && x.closed_to ? <View style={os.line}><T size="sm" muted style={{ flex: 1 }}>{t('Closed hours')}</T><T size="sm">{`${x.closed_from} – ${x.closed_to}`}</T></View> : null}
              {x.state === 'offline' && x.last_seen_at ? <T size="xs" color={color.warn}>{`${t('Last seen')} ${fmtDateTime(x.last_seen_at)}`}</T> : null}
              {sync ? <T size="xs" muted>{t(sync)}</T> : null}
              {msWhy(x).map((w) => <T key={w} size="xs" color={color.warn}>{t(w)}</T>)}
            </Card>
          );
        }) : <Empty icon="tv-outline" text={t('No screens in this branch yet')} />}
        <Note tone="info">{t('You get a notification when one of these screens goes offline. A TV that is switched off shows as offline too.')}</Note>
      </ScrollView>
    </Screen>
  );
}
