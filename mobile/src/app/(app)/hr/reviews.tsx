// Reviews and warnings, native (the website's HrReviews): HR sees everyone working now, a manager sees their team.
// Each line shows the last review with its score and the warnings of the last 12 months, and opens the person.
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { Line } from '@/components/MaintRegUi';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { SearchBox, Stat, Stats } from '@/components/StockUi';
import { Badge, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { period, personMatches, score, type ReviewList } from '@/lib/review-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function HrReviews() {
  const { t } = useSession();
  const [q, setQ] = useState('');
  const r = useQuery({ queryKey: ['hr', 'reviews'], queryFn: () => api<ReviewList>('GET', '/api/hr/reviews') });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const title = t('Reviews and warnings');
  const list = (r.data?.people ?? []).filter((p) => personMatches(p, q));
  return (
    <Screen>
      <TopBar title={title} icon="ribbon" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={title} icon="ribbon"
          sub={r.data ? t(r.data.hr ? 'Performance reviews and written warnings. Only HR and the direct manager see them.' : 'Performance reviews and written warnings of your team. Only you and HR see them.') : undefined} />
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : (
          <>
            <Stats>
              <Stat value={String(r.data.summary.people)} label={t('People')} />
              <Stat value={String(r.data.summary.not_reviewed)} label={t('Not reviewed')} hot={r.data.summary.not_reviewed > 0} />
              <Stat value={String(r.data.summary.with_warnings)} label={t('With a written warning in the last 12 months')} hot={r.data.summary.with_warnings > 0} />
            </Stats>
            <SearchBox value={q} onChange={setQ} placeholder={t('Number or name')} />
            <T size="sm" muted>{t('People')} · {list.length}</T>
            {list.length ? list.map((p) => (
              <Line key={p.id}
                onPress={() => router.push({ pathname: '/hr/review/[id]', params: { id: String(p.id) } })}
                title={<>{p.name}  <T size="xs" muted>{p.staff_no}</T></>}
                sub={[p.job_title, p.place].filter(Boolean).join(' · ') + (p.last_review ? `\n${t('Last review')}: ${period(p.last_review)} · ${t('Overall score')} ${score(p.last_review.overall)}` : '')}
                right={(
                  <>
                    {p.last_review ? null : <Badge label={t('Not reviewed')} tone="plain" />}
                    {p.warnings_year ? <Badge label={t('Written warnings in 12 months: {n}', { n: p.warnings_year })} tone="bad" /> : null}
                  </>
                )} />
            )) : <Empty icon="person-outline" text={t('Nobody to show.')} />}
          </>
        )}
        <View style={{ height: space.xl }} />
      </ScrollView>
    </Screen>
  );
}
