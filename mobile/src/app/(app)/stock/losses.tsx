// "Losses" (the website's #/losses): stock written off, valued at cost, and returns, for a period.
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { Failed, os } from '@/components/OrdersUi';
import { DateRange, GroupCard, Stat, Stats } from '@/components/StockUi';
import { Card, Loading, Note, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import { KIND_LABEL, monthStart, REASON_LABEL, sar, type Losses as L } from '@/lib/stock-core';
import { SHORT_PAID, shortLabel } from '@/lib/orders-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

export default function Losses() {
  const p = useLocalSearchParams<{ from?: string; to?: string }>();
  const { t, user } = useSession();
  const today = user?.today ?? riyadhToday();
  const [from, setFrom] = useState(p.from ?? monthStart(today));
  const [to, setTo] = useState(p.to ?? today);
  const q = useQuery({ queryKey: ['losses', from, to], queryFn: () => api<L>('GET', `/api/reports/losses?from=${from}&to=${to}`) });
  const r = q.data;
  return (
    <Screen>
      <TopBar title={t('Losses')} icon="cut" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 60 }]} refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }} tintColor={color.accent} />}>
        <T muted>{t('Stock written off, valued at cost')}</T>
        <DateRange from={from} to={to} onChange={(a, b) => { setFrom(a); setTo(b); }} />
        {q.isPending ? <Loading /> : q.isError ? <Failed error={q.error} retry={() => { void q.refetch(); }} /> : r ? (<>
          <Stats>
            <Stat value={'SAR ' + sar(r.written_off.value_h)} label={t('Written off')} hot={r.written_off.value_h > 0} />
            <Stat value={String(r.written_off.quantity)} label={t('Units written off')} />
            <Stat value={'SAR ' + sar(r.returned_to_suppliers_h)} label={t('Returned to suppliers')} />
            <Stat value={'SAR ' + sar(r.returned_from_branches_h)} label={t('Returned from branches')} />
          </Stats>
          {r.written_off.unpriced ? <Note tone="warn">{t('{n} written-off line(s) have no cost price, so they count as SAR 0. Accounts can set costs under Item Costs.', { n: r.written_off.unpriced })}</Note> : null}
          <GroupCard title={t('By reason')} rows={r.by_reason} label={(g) => t(REASON_LABEL[String(g.key)] ?? String(g.key))} empty={t('Nothing written off in this period.')} />
          <GroupCard title={t('By item')} rows={r.by_item} label={(g) => g.label} empty={t('Nothing written off in this period.')} />
          {r.short ? (<>
            <Stats>
              <Stat value={'SAR ' + sar(r.short.value_h)} label={t('Short deliveries, at cost')} hot={r.short.value_h > 0} />
              <Stat value={'SAR ' + sar(r.short.department_h)} label={t('Warehouse or factory pays')} />
              <Stat value={'SAR ' + sar(r.short.branch_h)} label={t('Branch pays')} />
            </Stats>
            <GroupCard title={t('Short deliveries by reason')} rows={r.short.by_reason} label={(g) => { const x = r.short?.by_reason.find((y) => y.key === g.key); return t(shortLabel(String(g.key))) + (x ? ' · ' + t(SHORT_PAID[x.paid_by]) : ''); }} empty={t('No short deliveries in this period.')} />
            {r.short.by_branch.length ? <GroupCard title={t('Short deliveries by branch')} rows={r.short.by_branch} label={(g) => g.label} empty={t('No short deliveries in this period.')} /> : null}
            <T size="xs" muted>{t('Loading mistakes and the driver cost the warehouse or factory that sent the goods. Damaged goods, counting mistakes and items without a reason cost the branch.')}</T>
          </>) : null}
          <Card title={t('Every entry')}>
            {r.rows.map((x) => (
              <View key={x.id} style={{ gap: 2, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: color.line }}>
                <View style={os.row}>
                  <T weight="600" style={{ flex: 1 }} numberOfLines={1}>{x.item_code + ' ' + x.item_name}</T>
                  <T weight="700">{String(x.quantity)}</T>
                  <T weight="600" style={{ minWidth: 80, textAlign: 'right' }}>{x.unit_cost_h == null ? '—' : sar(x.unit_cost_h * x.quantity)}</T>
                </View>
                <T size="xs" muted>{[fmtDate(x.adj_date), t(KIND_LABEL[x.kind]), x.supplier_name, x.branch_name, t(REASON_LABEL[x.reason] ?? x.reason), x.note, x.created_by_name].filter(Boolean).join(' · ')}</T>
              </View>
            ))}
            {!r.rows.length ? <T muted>{t('Nothing recorded in this period.')}</T> : null}
          </Card>
        </>) : null}
      </ScrollView>
    </Screen>
  );
}
