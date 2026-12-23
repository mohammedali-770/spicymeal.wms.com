// Teams (the website's #/teams, administrator only): a team is a group people can send a request to. Anyone in the
// team can take it, and everyone in it sees it. Tapping a team changes it.
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { Avatar } from '@/components/PeoplePicker';
import { Badge, Button, Card, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import type { TeamsPage } from '@/lib/admin2-core';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function AdminTeams() {
  const { t } = useSession();
  const r = useQuery({ queryKey: ['admin', 'teams'], queryFn: () => api<TeamsPage>('GET', '/api/teams') });
  const teams = r.data?.teams ?? [];
  return (
    <Screen>
      <TopBar title={t('Teams')} icon="people-circle-outline" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Teams')} sub={t('A team is a group people can send a request to: for example "Procurement". Anyone in the team can take it, and everyone in it sees it.')} icon="people-circle-outline" />
        <Button icon="add" label={t('New team')} onPress={() => router.push('/admin/team')} />
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} />
          : !teams.length ? <Empty icon="people-circle-outline" text={t('No teams yet. Make one for each group people often ask things of: Procurement, Quality, IT…')} /> : teams.map((tm) => (
            <Pressable key={tm.id} onPress={() => router.push({ pathname: '/admin/team', params: { id: String(tm.id) } })} accessibilityRole="button" style={({ pressed }) => [{ opacity: pressed ? 0.85 : tm.active ? 1 : 0.6 }]}>
              <Card title={tm.name} right={tm.active ? <T size="sm" color={color.accent} weight="600">{t('Edit')}</T> : <Badge label={t('Not in use')} tone="plain" />}>
                {tm.note ? <T size="sm" muted>{tm.note}</T> : null}
                <View style={[os.row, { flexWrap: 'wrap', gap: space.sm }]}>
                  {tm.members.length ? tm.members.map((m) => (
                    <View key={m.user_id} style={[os.row, { gap: 6 }]}><Avatar name={m.name} size={24} /><T size="sm" weight="600">{m.name}</T></View>
                  )) : <T size="sm" muted>{t('Nobody yet')}</T>}
                </View>
              </Card>
            </Pressable>
          ))}
      </ScrollView>
    </Screen>
  );
}
