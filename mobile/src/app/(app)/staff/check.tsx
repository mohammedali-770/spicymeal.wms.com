// The facts check (the website's #/staff/check): what is recorded so far, and what does not fit together.
// The system only points; it changes nothing.
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Pressable, RefreshControl, ScrollView } from 'react-native';
import { Failed, os } from '@/components/OrdersUi';
import { StaffNav } from '@/components/StaffUi';
import { Stat, Stats } from '@/components/StockUi';
import { Card, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { checkWhy, type FactsCheck } from '@/lib/staff-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

export default function StaffCheck() {
  const { t, lang } = useSession();
  const r = useQuery({ queryKey: ['staff', 'check'], queryFn: () => api<FactsCheck>('GET', '/api/staff/check') });
  const comma = lang === 'ar' ? '، ' : ', ';
  const d = r.data;
  return (
    <Screen>
      <TopBar title={t('Facts check')} icon="checkmark-done-outline" onBack={() => (router.canGoBack() ? router.back() : router.replace('/staff'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Facts check')} sub={t('What is recorded so far, and what does not fit together. The system only points; it changes nothing.')} icon="checkmark-done-outline" />
        <StaffNav cur="/staff/check" />
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : d ? <>
          <Stats>
            <Stat value={String(d.summary.active)} label={t('Working now')} />
            <Stat value={String(d.summary.recorded)} label={t('Have facts recorded')} />
            <Stat value={String(d.summary.confirmed)} label={t('Facts confirmed')} />
            <Stat value={String(d.summary.scheduled)} label={t('On the schedule')} />
            <Stat value={String(d.summary.not_recorded)} label={t('No facts yet')} hot={d.summary.not_recorded > 0} />
            <Stat value={String(d.summary.open_questions)} label={t('Questions waiting for the owner')} hot={d.summary.open_questions > 0} />
          </Stats>
          <Card title={`${t('People to look at')} · ${d.items.length}`}>
            {d.items.length ? d.items.map((i) => {
              const w = checkWhy(i);
              const why = w.missing ? `${t(w.text)}: ${w.missing.map((m) => t(m)).join(comma)}` : t(w.text, { day: w.day ? t(w.day) : '' });
              return (
                <Pressable key={`${i.staff_id}${i.kind}`} onPress={() => router.push({ pathname: '/staff/[id]', params: { id: String(i.staff_id) } })} accessibilityRole="button"
                  style={{ paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: color.line, gap: 2 }}>
                  <T size="sm" weight="600">{`${i.staff_no} · ${i.name}`}</T>
                  {i.place ? <T size="xs" muted>{i.place}</T> : null}
                  <T size="sm">{why}</T>
                </Pressable>
              );
            }) : <T muted>{t('Nothing to look at among the people on the schedule.')}</T>}
          </Card>
          <Card title={`${t('Workplaces to look at')} · ${d.places.length}`}>
            {d.places.length ? d.places.map((p, k) => (
              <Pressable key={k} disabled={!p.ref} onPress={() => { if (p.ref) router.push({ pathname: '/staff/place', params: { ref: p.ref } }); }} accessibilityRole={p.ref ? 'button' : undefined}
                style={{ paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: color.line }}>
                <T size="sm">
                  {p.kind === 'SAME_RANK' ? `${t('The same support priority')} ${p.rank} ${t('is given to')} ${(p.names ?? []).join(comma)}`
                    : `${p.label} — ${t('Not recorded yet')}: ${(p.missing ?? []).map((m) => t(m)).join(comma)}`}
                </T>
              </Pressable>
            )) : <T muted>{t('Nothing to look at.')}</T>}
          </Card>
        </> : null}
      </ScrollView>
    </Screen>
  );
}
