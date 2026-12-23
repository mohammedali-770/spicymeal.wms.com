// Attendance today / My team today, native (the website's HrBoard): who is scheduled, in, late, absent or on leave on
// a day. Tapping a person opens their month.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { DateTimeField } from '@/components/DateTimeField';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { Stat, Stats } from '@/components/StockUi';
import { Badge, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { statusOf } from '@/lib/clock-core';
import { fmtDate } from '@/lib/format';
import { hrFiles, type Board } from '@/lib/hr-core';
import { useSession } from '@/lib/session';
import { color, radius, space } from '@/lib/theme';

export default function HrBoard() {
  const p = useLocalSearchParams<{ day?: string }>();
  const { t, lang, user } = useSession();
  const [day, setDay] = useState(p.day ?? '');
  const r = useQuery({ queryKey: ['hr', 'board', day], queryFn: () => api<Board>('GET', `/api/hr/board?day=${day}`) });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const title = t(hrFiles(user?.role) ? 'Attendance today' : 'My team today');
  const x = r.data;
  return (
    <Screen>
      <TopBar title={title} icon="people" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={title} sub={x ? fmtDate(x.day) : undefined} icon="people" />
        <View style={os.row}><T size="sm" weight="500" color={color.ink2}>{t('Day')}</T><DateTimeField mode="date" label={t('Day')} value={day || x?.day || ''} onChange={(v) => v && setDay(v)} /></View>
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : x ? (
          <>
            <Stats>
              <Stat value={String(x.totals.scheduled)} label={t('Scheduled')} />
              <Stat value={String(x.totals.in)} label={t('Clocked in')} />
              <Stat value={String(x.totals.late)} label={t('Late')} hot={x.totals.late > 0} />
              <Stat value={String(x.totals.absent)} label={t('Absent')} hot={x.totals.absent > 0} />
              <Stat value={String(x.totals.not_in_yet)} label={t('Not in yet')} />
              <Stat value={String(x.totals.leave)} label={t('On leave')} />
              <Stat value={String(x.totals.missing)} label={t('Missing punch')} hot={x.totals.missing > 0} />
            </Stats>
            {x.rows.length ? x.rows.map((p) => (
              <Pressable key={p.staff_id} onPress={() => router.push({ pathname: '/me/attendance', params: { staff: String(p.staff_id), month: x.day.slice(0, 7) } })}
                style={({ pressed }) => [s.card, pressed && { opacity: 0.75 }]} accessibilityRole="button">
                <View style={{ flex: 1, gap: 3 }}>
                  <View style={os.row}><T weight="700" style={{ flex: 1 }} numberOfLines={1}>{p.name}</T><T size="xs" muted>{p.staff_no}</T></View>
                  <T size="sm" muted numberOfLines={1}>{[p.place, p.shift ? `${p.shift.label} ${p.shift.from ?? ''}–${p.shift.to ?? ''}` : ''].filter(Boolean).join(' · ')}</T>
                  <T size="sm" weight="600">{p.in || '—'} – {p.out || '—'}{p.late_min ? <T size="sm" muted>  +{p.late_min}m</T> : null}</T>
                  <View style={[os.row, { flexWrap: 'wrap', gap: 6 }]}>{p.status.map((k) => { const [w, tone] = statusOf(k); return <Badge key={k} label={t(w)} tone={tone} />; })}</View>
                </View>
                <Ionicons name={lang === 'ar' ? 'chevron-back' : 'chevron-forward'} size={18} color={color.ink4} style={{ alignSelf: 'center' }} />
              </Pressable>
            )) : <Empty icon="people-outline" text={t('Nobody is scheduled.')} />}
          </>
        ) : null}
        <View style={{ height: space.xl }} />
      </ScrollView>
    </Screen>
  );
}

const s = StyleSheet.create({
  card: { flexDirection: 'row', gap: space.md, padding: space.md, borderRadius: radius.lg, backgroundColor: color.panel, borderWidth: 1, borderColor: color.line },
});
