// "Accepted Quantities" (the website's #/report): what the warehouse and factory accepted and issued to one branch,
// by order date. Accounts (ACCOUNTANT, CFO) also see the value at cost and can pick one source.
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { Failed, OrderBadge, os } from '@/components/OrdersUi';
import { DateRange, Stat, Stats } from '@/components/StockUi';
import { Card, Loading, Note, Screen, SourceTag, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import { srcWord, type Source } from '@/lib/orders-core';
import { acceptedQuery, monthStart, sar, subtotalsBySource, type Accepted } from '@/lib/stock-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

export default function AcceptedReport() {
  const p = useLocalSearchParams<{ branch_id?: string; source?: string; from?: string; to?: string }>();
  const { t, lang, user } = useSession();
  const today = user?.today ?? riyadhToday();
  const fin = ['ACCOUNTANT', 'CFO'].includes(user?.role ?? '');
  const [branch, setBranch] = useState(p.branch_id ?? '');
  const [source, setSource] = useState(fin ? p.source ?? '' : '');
  const [from, setFrom] = useState(p.from ?? monthStart(today));
  const [to, setTo] = useState(p.to ?? today);
  const brs = useQuery({ queryKey: ['branches'], queryFn: () => api<{ id: number; branch_name: string }[]>('GET', '/api/branches'), staleTime: 10 * 60e3 });
  const srcs = useQuery({ queryKey: ['sources'], queryFn: () => api<Source[]>('GET', '/api/sources'), staleTime: 10 * 60e3, enabled: fin });
  const q = useQuery({
    queryKey: ['accepted', branch, source, from, to],
    queryFn: () => api<Accepted>('GET', '/api/reports/accepted?' + acceptedQuery({ branch_id: branch, source, from, to })),
    enabled: !!branch,
  });
  const r = q.data;
  const name = (i: { item_name: string; item_name_ar?: string | null }) => (lang === 'ar' && i.item_name_ar ? i.item_name_ar : i.item_name);

  return (
    <Screen>
      <TopBar title={t('Accepted Quantities')} icon="checkmark-done" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 60 }]} keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { if (branch) void q.refetch(); }} tintColor={color.accent} />}>
        <T muted>{t('Quantities accepted and issued to a branch, by order date')}</T>
        <Choose label={t('Branch')} value={branch} onChange={setBranch} placeholder={t('Select branch')} required
          options={(brs.data ?? []).map((b) => ({ value: String(b.id), label: b.branch_name }))} />
        {fin ? (
          <Choose label={t('Source')} value={source} onChange={setSource}
            options={[{ value: '', label: t('Warehouse + Factory') }, ...(srcs.data ?? []).map((x) => ({ value: String(x.id), label: t('{source} only', { source: t(srcWord(x.code)) }) }))]} />
        ) : null}
        <DateRange from={from} to={to} onChange={(a, b) => { setFrom(a); setTo(b); }} />
        {!branch ? <Card><T muted>{t('Select a branch and date range, then search.')}</T></Card>
          : q.isPending ? <Loading /> : q.isError ? <Failed error={q.error} retry={() => { void q.refetch(); }} /> : r ? (<>
            <Stats>
              <Stat value={String(r.orders.length)} label={t('Orders')} />
              <Stat value={String(r.items.length)} label={t('Items')} />
              <Stat value={String(r.total_quantity)} label={t('Total accepted')} hot />
              {fin ? <Stat value={'SAR ' + sar(r.total_value_h)} label={t('Value at cost')} /> : null}
            </Stats>
            {fin && r.missing_costs ? <Note tone="warn">{t('{n} item(s) have no cost price for some dates — counted as 0.', { n: r.missing_costs })}</Note> : null}
            <Card title={t('Accepted by item')}>
              {r.items.map((i) => (
                <View key={i.item_code + ':' + i.source_name} style={{ gap: 2, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: color.line }}>
                  <View style={os.row}>
                    <T weight="600" style={{ flex: 1 }} numberOfLines={2}>{i.item_code + ' ' + name(i)}</T>
                    <T weight="700" size="md">{String(i.accepted_quantity)}</T>
                    {fin ? <T weight="600" style={{ minWidth: 76, textAlign: 'right' }} color={i.missing_cost ? color.bad : color.ink}>{i.value_h == null ? t('no cost') : sar(i.value_h) + (i.missing_cost ? ' *' : '')}</T> : null}
                  </View>
                  <View style={os.row}>
                    <SourceTag code={i.source_code} />
                    <T size="xs" muted style={{ flex: 1 }}>{i.category}</T>
                  </View>
                </View>
              ))}
              {!r.items.length ? <T muted>{t('No accepted quantities in this period.')}</T> : (
                <View style={{ gap: 2, paddingTop: 6 }}>
                  {!r.source ? subtotalsBySource(r.items).map((g) => (
                    <View key={g.source_code} style={os.row}>
                      <T size="sm" muted style={{ flex: 1 }}>{t('Subtotal — {source}', { source: t(srcWord(g.source_code)) })}</T>
                      <T size="sm" weight="600">{String(g.quantity)}</T>
                      {fin ? <T size="sm" weight="600" style={{ minWidth: 76, textAlign: 'right' }}>{sar(g.value_h)}</T> : null}
                    </View>
                  )) : null}
                  <View style={os.row}>
                    <T weight="700" style={{ flex: 1 }}>{t('Total')}</T>
                    <T weight="700">{String(r.total_quantity)}</T>
                    {fin ? <T weight="700" style={{ minWidth: 76, textAlign: 'right' }}>{sar(r.total_value_h)}</T> : null}
                  </View>
                </View>
              )}
            </Card>
            <Card title={t('Orders in this period')}>
              {r.orders.map((o) => (
                <Pressable key={o.id} onPress={() => router.push({ pathname: '/orders/[id]', params: { id: String(o.id) } })} accessibilityRole="link"
                  style={({ pressed }) => [{ gap: 4, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: color.line }, pressed && { opacity: 0.6 }]}>
                  <View style={os.row}>
                    <T weight="600" style={{ flex: 1 }}>{fmtDate(o.order_date) + ' · #' + o.id}</T>
                    <SourceTag code={o.source_code} />
                    <OrderBadge status={o.status} diffs={o.discrepancies} />
                  </View>
                  <T size="sm" muted>{[
                    t('Requested {n}', { n: o.requested_total }),
                    t('Accepted {n}', { n: o.accepted_total }),
                    o.status === 'RECEIVED' ? t('Received {n}', { n: o.received_total }) : null,
                    fin ? 'SAR ' + sar(o.value_h) : null,
                  ].filter(Boolean).join(' · ')}</T>
                </Pressable>
              ))}
              {!r.orders.length ? <T muted>{t('No orders.')}</T> : null}
            </Card>
          </>) : null}
      </ScrollView>
    </Screen>
  );
}
