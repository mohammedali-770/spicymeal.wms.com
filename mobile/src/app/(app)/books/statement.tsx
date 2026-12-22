// Branch Statement, native (the website's #/statement): everything issued to one branch in a month from the warehouse
// and the factory, valued at the item cost price on each order date, and what the branch sent back.
import Ionicons from '@expo/vector-icons/Ionicons';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { AmtRow, ShareCsv } from '@/components/BooksUi';
import { Choose } from '@/components/Choose';
import { Empty, Failed, ItemName, OrderBadge, os } from '@/components/OrdersUi';
import { Stat, Stats } from '@/components/StockUi';
import { Badge, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { csvOf, sarNum } from '@/lib/books-core';
import type { BranchStatement } from '@/lib/finstock-core';
import { fmtDate } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import { monthName, nextMonth, prevMonth, sar } from '@/lib/me-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

export default function BranchStatementScreen() {
  const p = useLocalSearchParams<{ branch_id?: string; month?: string }>();
  const { t, lang, user } = useSession();
  const today = user?.today ?? riyadhToday();
  const [branch, setBranch] = useState(p.branch_id ?? '');
  const [month, setMonth] = useState(p.month || today.slice(0, 7));
  const br = useQuery({ queryKey: ['branches'], queryFn: () => api<{ id: number; branch_name: string }[]>('GET', '/api/branches') });
  const qs = new URLSearchParams({ branch_id: branch, month }).toString();
  const r = useQuery({ queryKey: ['finstock', 'statement', qs], enabled: !!branch, placeholderData: keepPreviousData, queryFn: () => api<BranchStatement>('GET', `/api/finance/statement?${qs}`) });
  useFocusEffect(useCallback(() => { if (branch) void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const d = branch ? r.data : undefined, T_ = d?.totals;
  const src = (code: string) => t(code === 'FAC' ? 'Factory' : 'Warehouse');
  const csv = () => csvOf([t('Date'), t('Order'), t('From'), t('Code'), t('Item'), t('Unit'), t('Accepted'), t('Received'), t('Unit cost'), t('Value')], [
    ...d!.orders.flatMap((o) => o.lines.map((l) => [o.order_date, o.id, src(o.source_code), l.item_code, l.item_name, l.unit ?? '', l.accepted_quantity, l.received_quantity ?? '', sarNum(l.unit_cost_h), sarNum(l.value_h)])),
    ...d!.returns.map((l) => [l.adj_date, t('Returned from branch'), src(l.source_code), l.item_code, l.item_name, l.unit ?? '', -l.quantity, '', sarNum(l.unit_cost_h), sarNum(l.value_h == null ? null : -l.value_h || 0)]),
  ]);
  const arrow = (dir: 'back' | 'forward') => (lang === 'ar' ? (dir === 'back' ? 'chevron-forward' : 'chevron-back') : `chevron-${dir}`) as 'chevron-back';
  return (
    <Screen>
      <TopBar title={t('Branch Statement')} icon="document-text" onBack={() => (router.canGoBack() ? router.back() : router.replace('/books/stock-summary'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { if (branch) void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Branch Statement')} sub={t('Everything issued to one branch in a month, valued at cost')} icon="document-text" />
        <Choose label={t('Branch')} value={branch} onChange={setBranch} placeholder={t('Select branch')} options={(br.data ?? []).map((b) => ({ value: String(b.id), label: b.branch_name }))} />
        <View style={os.row}>
          <Pressable onPress={() => setMonth(prevMonth(month))} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('Previous month')}><Ionicons name={arrow('back')} size={22} color={color.ink2} /></Pressable>
          <T weight="700" style={{ flex: 1, textAlign: 'center' }}>{monthName(month, lang)}</T>
          <Pressable disabled={month >= today.slice(0, 7)} onPress={() => setMonth(nextMonth(month))} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('Next month')}><Ionicons name={arrow('forward')} size={22} color={month >= today.slice(0, 7) ? color.line : color.ink2} /></Pressable>
        </View>
        {!branch ? <Empty icon="storefront-outline" text={t('Select a branch and month.')} /> : r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : d && T_ ? <>
          <View style={[os.row, { flexWrap: 'wrap' }]}>
            <Badge label={t(d.locked ? 'Month closed' : 'Month open — figures may still change')} tone={d.locked ? 'ok' : 'warn'} />
            {d.orders.length || d.returns.length ? <ShareCsv name={`statement-${d.branch.branch_name}-${d.month}`} make={csv} /> : null}
          </View>
          {T_.missing ? <Note tone="warn">{t('{n} line(s) have no cost price and count as 0.', { n: T_.missing })}</Note> : null}
          <Stats>
            <Stat value={String(d.orders.length)} label={t('Orders')} />
            <Stat value={sar(T_.wh_h)} label={t('Warehouse')} />
            <Stat value={sar(T_.fac_h)} label={t('Factory')} />
            {d.returns.length ? <Stat value={sar(-T_.returns_h || 0)} label={t('Returned from branch')} /> : null}
            <Stat value={sar(T_.total_h)} label={t('Total SAR')} />
            <Stat value={T_.diff_lines ? `${T_.diff_lines} · ${sar(T_.diff_value_h)}` : t('None')} label={t('Receiving differences')} hot={!!T_.diff_lines} />
          </Stats>
          {d.orders.length ? d.orders.map((o) => (
              <Card key={o.id} title={`${fmtDate(o.order_date)} · ${t('Order')} #${o.id}`} right={<T weight="700">{sar(o.value_h)}</T>} bodyStyle={{ gap: 6 }}>
                <View style={[os.row, { flexWrap: 'wrap' }]}>
                  <OrderBadge status={o.status} />
                  <T size="sm" muted>{`${src(o.source_code)}${o.driver_name ? ` · ${o.driver_name}` : ''}`}</T>
                </View>
                {o.lines.map((l, i) => {
                  const diff = l.received_quantity != null && l.received_quantity !== l.accepted_quantity;
                  return (
                    <View key={i} style={os.line}>
                      <ItemName name={l.item_name} ar={l.item_name_ar} code={l.item_code} strong={false} />
                      <View style={{ alignItems: 'flex-end' }}>
                        <T weight="600">{l.value_h == null ? '—' : sar(l.value_h)}</T>
                        <T size="xs" color={diff ? color.bad : color.ink3}>{`${l.accepted_quantity}${diff ? ` → ${l.received_quantity}` : ''} × ${l.unit_cost_h == null ? t('no cost') : sar(l.unit_cost_h)}`}</T>
                      </View>
                    </View>
                  );
                })}
              </Card>
          )) : <Empty icon="cube-outline" text={t('No accepted orders in this month.')} />}
          {d.returns.length ? <Card title={t('Returned from branch')} right={<T weight="700">{sar(-T_.returns_h || 0)}</T>} bodyStyle={{ gap: 6 }}>
            {d.returns.map((l, i) => (
              <View key={i} style={os.line}>
                <ItemName name={l.item_name} ar={l.item_name_ar} code={`${fmtDate(l.adj_date)} · ${l.item_code}`} strong={false} />
                <View style={{ alignItems: 'flex-end' }}>
                  <T weight="600">{l.value_h == null ? '—' : sar(-l.value_h || 0)}</T>
                  <T size="xs" muted>{`${l.quantity} × ${l.unit_cost_h == null ? t('no cost') : sar(l.unit_cost_h)}`}</T>
                </View>
              </View>
            ))}
          </Card> : null}
          <Card bodyStyle={{ gap: 2 }}>
            <AmtRow label={t('Warehouse')} values={[T_.wh_h]} />
            <AmtRow label={t('Factory')} values={[T_.fac_h]} />
            {d.returns.length ? <AmtRow label={t('Returned from branch')} values={[-T_.returns_h || 0]} /> : null}
            <AmtRow label={t('Total (SAR, at cost)')} values={[T_.total_h]} bold />
          </Card>
          <T size="xs" muted>{t('Values use the item cost price effective on each order date.')}</T>
        </> : null}
      </ScrollView>
    </Screen>
  );
}
