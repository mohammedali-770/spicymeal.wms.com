// Schedules (the website's #/staff/schedules, administrator only): who works where on which day. A schedule is loaded
// from the owner's own plan file, or made as a draft by the schedule builder; every change after that is logged.
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { StaffNav } from '@/components/StaffUi';
import { Badge, Button, Card, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { SC_FOR, schedState, type SchedRow } from '@/lib/sched-core';
import { STATE_BADGE } from '@/components/SchedUi';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';


export default function StaffSchedules() {
  const { t } = useSession();
  const r = useQuery({ queryKey: ['staff', 'schedules'], queryFn: () => api<{ schedules: SchedRow[] }>('GET', '/api/schedules') });
  const list = r.data?.schedules ?? [];
  const web = (to: string) => router.push({ pathname: '/web', params: { to } });
  return (
    <Screen>
      <TopBar title={t('Schedules')} icon="calendar-outline" onBack={() => (router.canGoBack() ? router.back() : router.replace('/staff'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Schedules')} sub={t('Who works where on which day. A schedule is loaded from your own plan file exactly as it is, or made as a draft by the schedule builder. Every change after that is kept in its change log.')} icon="calendar-outline" />
        <StaffNav cur="/staff/schedules" />
        <View style={[os.row, { gap: space.sm, flexWrap: 'wrap' }]}>
          <Button small icon="construct-outline" label={t('Build the next schedule')} onPress={() => web('#/staff/schedules/build')} />
          <Button small kind="plain" icon="cloud-upload-outline" label={t('Load a schedule file')} onPress={() => web('#/staff/schedules/import')} />
        </View>
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : !list.length
          ? <Empty icon="calendar-outline" text={t('No schedule is loaded yet. Use "Load a schedule file" to bring in your current plan.')} /> : <>
          <Card>
            {list.map((s) => {
              const [label, tone] = STATE_BADGE[schedState(s)];
              return (
                <Pressable key={s.id} onPress={() => router.push({ pathname: '/staff/schedule/[id]', params: { id: String(s.id) } })} accessibilityRole="button"
                  style={{ paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: color.line, gap: 3 }}>
                  <View style={os.line}>
                    <T weight="700" style={{ flex: 1 }}>{s.name}</T>
                    <Badge label={t(label)} tone={tone} />
                  </View>
                  <T size="sm">{`${t(SC_FOR[s.kind] ?? s.kind)} · ${fmtDate(s.start_date)} – ${fmtDate(s.end_date)}`}</T>
                  <T size="xs" muted>{`${t('Version')} ${s.version} · ${s.people} ${t('people')} · ${s.shifts} ${t('shifts')} · ${t('Last change')} ${fmtDateTime(s.updated_at)}`}</T>
                </Pressable>
              );
            })}
          </Card>
          {list.some((s) => s.draft && s.status === 'ACTIVE') ? <T size="xs" muted>{t('A draft is not in use until it is opened and "Start using it" is pressed.')}</T> : null}
        </>}
      </ScrollView>
    </Screen>
  );
}
