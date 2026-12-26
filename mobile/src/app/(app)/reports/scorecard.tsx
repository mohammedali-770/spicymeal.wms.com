// Branch Scorecard, native (the website's #/scorecard): each branch scored out of 100 for a period, best first, with the
// points it lost and why: waste, deliveries with a difference, no stock count. Rejected orders are listed under the department that rejected them.
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { ShareCsv } from '@/components/BooksUi';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { DateRange, Stat, Stats } from '@/components/StockUi';
import { Badge, Card, Loading, PageHead, Screen, SourceTag, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { csvOf, sarNum } from '@/lib/books-core';
import { fmtDate } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import { sar } from '@/lib/me-core';
import { daysBefore, lostPoints, scoreTone, type Scorecard } from '@/lib/report-core';
import { rtAvg } from '@/lib/ratings-core';
import { useSession } from '@/lib/session';
import { signed } from '@/lib/stock-core';
import { color } from '@/lib/theme';

export default function ScorecardScreen() {
  const p = useLocalSearchParams<{ from?: string; to?: string }>();
  const { t, user } = useSession();
  const today = user?.today ?? riyadhToday();
  const [from, setFrom] = useState(p.from || daysBefore(today, 29));
  const [to, setTo] = useState(p.to || today);
  const qs = new URLSearchParams({ from, to: to > today ? today : to }).toString();
  const r = useQuery({ queryKey: ['reports', 'scorecard', qs], placeholderData: keepPreviousData, queryFn: () => api<Scorecard>('GET', `/api/scorecard?${qs}`) });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const d = r.data;
  const cmp = !!d?.branches.some((x) => x.complaints); // shown once a complaint names a branch in the period
  const rated = !!d?.branches.some((x) => x.rated); // shown once customers rated an order in the period
  const csv = () => d ? csvOf(['#', t('Branch'), t('Score'), t('Received SAR'), t('Waste SAR'), t('Waste %'), t('Deliveries'), t('With a difference'), t('Stock counts'), t('Stock use vs expected %'), t('Rejected orders'), t('Maintenance requests'), ...(cmp ? [t('Complaints'), t('Complaints at fault')] : []), ...(rated ? [t('Customer rating'), t('Ratings received')] : [])],
    d.branches.map((x, i) => [x.score == null ? '' : i + 1, x.branch_name, x.score ?? '', sarNum(x.value_h), sarNum(x.waste_h), x.waste_pct ?? '', x.deliveries, x.deliveries_with_diff, x.counts, x.use_pct ?? '', x.rejected, x.maintenance, ...(cmp ? [x.complaints ?? 0, x.complaints_fault ?? 0] : []), ...(rated ? [x.rating ?? '', x.rated ?? 0] : [])])) : '';
  return (
    <Screen>
      <TopBar title={t('Branch Scorecard')} icon="podium" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Branch Scorecard')} sub={d ? `${fmtDate(d.from)} – ${fmtDate(d.to)} · ${t('best first')}` : undefined} icon="podium" />
        <DateRange from={from} to={to} onChange={(a, b) => { setFrom(a); setTo(b); }} />
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : d ? <>
          <Stats>
            <Stat value={d.average == null ? '—' : String(d.average)} label={t('Average score')} hot />
            <Stat value={sar(d.totals.value_h)} label={t('Received by branches (SAR)')} />
            <Stat value={sar(d.totals.waste_h)} label={t('Branch waste (SAR)')} />
          </Stats>
          {d.branches.length ? <View style={os.row}><ShareCsv name={`branch-scorecard-${d.to}`} make={csv} /></View> : null}
          {d.branches.length ? d.branches.map((x, i) => {
            const lost = lostPoints(x);
            return (
              <Card key={x.branch_id} title={`${x.score == null ? '' : `${i + 1}. `}${x.branch_name}`} bodyStyle={{ gap: 4, opacity: x.score == null ? 0.6 : 1 }}
                right={x.score == null ? <Badge label={t('No activity')} tone="plain" /> : <Badge label={String(x.score)} tone={scoreTone(x.score)} dot={false} />}>
                {x.score != null ? <T size="sm" color={lost.length ? color.bad : color.ink3}>{lost.length ? lost.map(([l, n]) => `${t(l)} −${n}`).join(' · ') : '—'}</T> : null}
                <View style={os.line}><T size="sm" muted style={{ flex: 1 }}>{t('Received SAR')}</T><T size="sm">{sar(x.value_h)}</T></View>
                <View style={os.line}><T size="sm" muted style={{ flex: 1 }}>{t('Waste SAR')}</T><T size="sm">{x.waste_h ? `${sar(x.waste_h)} · ${x.waste_pct == null ? '—' : `${x.waste_pct}%`}` : '—'}</T></View>
                <View style={os.line}><T size="sm" muted style={{ flex: 1 }}>{t('Deliveries with a difference')}</T><T size="sm" color={x.deliveries_with_diff ? color.bad : undefined}>{`${x.deliveries_with_diff} / ${x.deliveries}`}</T></View>
                <View style={os.line}><T size="sm" muted style={{ flex: 1 }}>{t('Stock counts')}</T><T size="sm" color={x.counts ? undefined : color.bad}>{String(x.counts)}</T></View>
                <View style={os.line}><T size="sm" muted style={{ flex: 1 }}>{t('Stock use vs expected')}</T><T size="sm" color={x.lost.stock_use ? color.bad : undefined}>{x.use_pct == null ? '—' : `${signed(x.use_pct)}%`}</T></View>
                {d.checklist_points ? <View style={os.line}><T size="sm" muted style={{ flex: 1 }}>{t('Checklists finished')}</T><T size="sm" color={(x.checklists_done ?? 0) < (x.checklists_due ?? 0) ? color.bad : undefined}>{`${x.checklists_done ?? 0} / ${x.checklists_due ?? 0}`}</T></View> : null}
                <View style={os.line}><T size="sm" muted style={{ flex: 1 }}>{t('Rejected orders')}</T><T size="sm">{x.rejected ? String(x.rejected) : '—'}</T></View>
                <View style={os.line}><T size="sm" muted style={{ flex: 1 }}>{t('Maintenance requests')}</T><T size="sm">{x.maintenance ? String(x.maintenance) : '—'}</T></View>
                {cmp ? <View style={os.line}><T size="sm" muted style={{ flex: 1 }}>{t('Complaints at fault')}</T><T size="sm" color={x.complaints_fault ? color.bad : undefined}>{`${x.complaints_fault ?? 0} / ${x.complaints ?? 0}`}</T></View> : null}
                {rated ? <View style={os.line}><T size="sm" muted style={{ flex: 1 }}>{t('Customer rating')}</T><T size="sm">{x.rated ? `${rtAvg(x.rating)} / 5 (${x.rated})` : '—'}</T></View> : null}
              </Card>
            );
          }) : <Empty icon="podium-outline" text={t('No branches.')} />}
          {d.departments?.length ? (
            <Card title={t('Orders rejected by department')}>
              {d.departments.map((x) => (
                <View key={x.id} style={os.line}>
                  <View style={{ flex: 1 }}><SourceTag code={x.code} />{x.rejected_by.length ? <T size="sm" muted>{x.rejected_by.map((b) => `${b.name} (${b.n})`).join(', ')}</T> : null}</View>
                  <T size="sm" color={x.rejected ? color.bad : undefined}>{t('{n} of {total} orders', { n: x.rejected, total: x.orders })}</T>
                </View>
              ))}
            </Card>
          ) : null}
          <T size="xs" muted>{t('How the score works: every branch starts at 100. It loses up to 30 points for waste above {p}% of what it received, up to 30 for deliveries where it reported a difference, and 20 if it did not count its stock at least once every 30 days. Rejected orders do not lower the branch score: they are the responsibility of the department that rejected them.', { p: d.waste_free_pct })
            + (d.use_points ? ' ' + t('A branch also loses up to {n} points when it used more than {p}% above what its sales and the menu recipes explain, between its stock counts at the start and at the end of the period. This is judged only when at least 90% of the portions sold have a recipe.', { n: d.use_points, p: d.use_free_pct ?? 0 }) : '')}</T>
          {cmp ? <T size="xs" muted>{t('A branch also loses 2 points for each customer complaint it was at fault for, 10 at most.')}</T> : null}
          {rated ? <T size="xs" muted>{t('Customer rating is the average of 5 stars, with the number of ratings. It takes no points by itself: a rating of 3 stars or less opens a complaint.')}</T> : null}
          {d.checklist_points ? <T size="xs" muted>{t('A branch also loses up to {n} points for checklists it did not finish.', { n: d.checklist_points })}</T> : null}
        </> : null}
      </ScrollView>
    </Screen>
  );
}
