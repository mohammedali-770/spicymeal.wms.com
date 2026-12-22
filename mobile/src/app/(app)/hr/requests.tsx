// Requests, native (the website's HrRequests): leave, attendance fixes, overtime, advances and letters waiting for
// this person, their team's, their own or all. A manager plans overtime for someone in their team.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Chips, Empty, Failed, os } from '@/components/OrdersUi';
import { Badge, Button, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { requestTabs, type People, type ReqRow } from '@/lib/hr-core';
import { hrStatus, requestWhat } from '@/lib/me-core';
import { useSession } from '@/lib/session';
import { color, radius, space } from '@/lib/theme';

export default function HrRequests() {
  const p = useLocalSearchParams<{ box?: string }>();
  const { t, lang, user } = useSession();
  const [box, setBox] = useState(p.box ?? '');
  const r = useQuery({ queryKey: ['hr', 'requests', box], queryFn: () => api<{ requests: ReqRow[] }>('GET', `/api/hr/requests?box=${box}`) });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const tabs = requestTabs(user ?? {});
  const overtime = async () => {
    try {
      const people = (await api<People>('GET', '/api/hr/people')).employees.filter((x) => x.id !== user?.staff_id);
      setSheet({
        title: t('Plan overtime'), ok: t('Send to HR'), done: 'Sent',
        fields: [
          { name: 'staff_id', label: t('Person'), kind: 'choose', required: true, options: people.map((x) => ({ value: String(x.id), label: `${x.staff_no} · ${x.name}` })) },
          { name: 'day', label: t('Day'), kind: 'date', required: true, value: user?.today },
          { name: 'minutes', label: t('Minutes'), kind: 'number', required: true, value: '60' },
          { name: 'reason', label: t('Reason'), kind: 'long', required: true },
        ],
        save: async (v) => (await api<{ warning?: string }>('POST', '/api/hr/overtime', { ...v, minutes: Number(v.minutes) })).warning,
      });
    } catch (e) { Alert.alert(t((e as Error).message)); }
  };
  return (
    <Screen>
      <TopBar title={t('Requests')} icon="checkmark-done" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Requests')} sub={t('Leave, attendance fixes, overtime, advances and letters')} icon="checkmark-done" />
        {user?.team_size ? <Button kind="plain" icon="time-outline" label={t('Plan overtime')} onPress={() => { void overtime(); }} /> : null}
        <Chips items={tabs.map(([v, l]) => [v, t(l)] as [string, string])} value={box} onChange={setBox} />
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : r.data.requests.length ? r.data.requests.map((x) => {
          const [w, tone] = hrStatus(x.status);
          const what = requestWhat(x);
          return (
            <Pressable key={x.id} onPress={() => router.push({ pathname: '/me/request/[id]', params: { id: String(x.id) } })} style={({ pressed }) => [s.card, pressed && { opacity: 0.75 }]} accessibilityRole="button">
              <View style={{ flex: 1, gap: 3 }}>
                <View style={os.row}><T weight="700" style={{ flex: 1 }} numberOfLines={1}>{x.name ?? ''}</T><T size="xs" muted>#{x.id}</T></View>
                <T size="sm">{t(x.label)} · <T size="sm" muted>{t(what.phrase, what.vars)}</T></T>
                <View style={os.row}><Badge label={t(w)} tone={tone} /><T size="xs" muted>{fmtDateTime(x.created_at)}</T></View>
              </View>
              <Ionicons name={lang === 'ar' ? 'chevron-back' : 'chevron-forward'} size={18} color={color.ink4} style={{ alignSelf: 'center' }} />
            </Pressable>
          );
        }) : <Empty icon="checkmark-done-outline" text={t(box ? 'No requests.' : 'Nothing is waiting for you.')} />}
        <View style={{ height: space.xl }} />
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg, warning) => { setSheet(null); void r.refetch(); Alert.alert(t(msg), warning ? t(warning) : undefined); }} />
    </Screen>
  );
}

const s = StyleSheet.create({
  card: { flexDirection: 'row', gap: space.md, padding: space.md, borderRadius: radius.lg, backgroundColor: color.panel, borderWidth: 1, borderColor: color.line },
});
