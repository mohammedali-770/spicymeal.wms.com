// Branch POS, Reports (the website's #/pos?tab=report): sales less refunds per business day (04:00 to 04:00 Riyadh
// time), by payment, order type and cashier, the top items and each shift's cash. Share sends it all as one CSV
// for Excel (the website downloads one sheet per part).
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { RefreshControl, ScrollView, View } from 'react-native';
import { ShareCsv } from '@/components/BooksUi';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { PosPeriod, PosTabs } from '@/components/PosOfficeUi';
import { Stat, Stats } from '@/components/StockUi';
import { Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { sar } from '@/lib/me-core';
import { itemName, POS_METHODS, POS_TYPES, posFilter, posQuery, reportCsv, type PosReport } from '@/lib/posoffice-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

function Row({ label, sub, value, extra, tone }: { label: string; sub?: string; value: string; extra?: string; tone?: string }) {
  return (
    <View style={{ paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: color.line, gap: 2 }}>
      <View style={os.row}>
        <T size="sm" weight="600" style={{ flex: 1 }}>{label}</T>
        <T size="sm" weight="700" color={tone}>{value}</T>
      </View>
      {sub || extra ? <View style={os.row}>
        <T size="xs" muted style={{ flex: 1 }}>{sub ?? ''}</T>
        {extra ? <T size="xs" muted>{extra}</T> : null}
      </View> : null}
    </View>
  );
}

export default function PosReportScreen() {
  const { t, lang } = useSession();
  const applied = posFilter(useLocalSearchParams());
  const r = useQuery({ queryKey: ['posoffice', 'report', applied], queryFn: () => api<PosReport>('GET', `/api/pos/report?${posQuery(applied)}`) });
  const d = r.data;
  const tt = d?.totals;
  const none = t('No sales in this period.');
  return (
    <Screen>
      <TopBar title={t('Branch POS')} icon="cash-outline" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Reports')} sub={t('A business day runs from 04:00 to 04:00 Riyadh time. Refunds count on the day they were given.')} icon="bar-chart-outline" />
        <PosTabs on="report" f={applied} />
        <PosPeriod applied={applied} shown={d} branches={d?.branches} />
        {r.isPending ? <Loading /> : r.isError || !d || !tt ? <Failed error={r.error ?? new Error(t('Not found'))} retry={() => { void r.refetch(); }} /> : <>
          {applied.training === '1' ? <Note tone="warn">{t('Training tills only: these sales are practice and are never counted.')}</Note> : null}
          <Stats>
            <Stat value={sar(tt.net_h)} label={t('Net sales after refunds (SAR)')} />
            <Stat value={sar(tt.sales_h)} label={t('Sales, VAT included (SAR)')} />
            <Stat value={sar(tt.refunds_h)} label={t('Refunds (SAR)')} hot={tt.refunds > 0} />
            <Stat value={sar(tt.discount_h)} label={t('Discounts (SAR)')} />
            <Stat value={sar(tt.net_vat_h)} label={t('VAT after refunds (SAR)')} />
            <Stat value={String(tt.orders)} label={t('Orders')} />
            <Stat value={sar(tt.average_h)} label={t('Average order (SAR)')} />
            <Stat value={String(tt.voids)} label={t('Voided')} hot={tt.voids > 0} />
          </Stats>
          <View style={os.row}><ShareCsv name={`pos-report-${d.from}-${d.to}`} make={() => reportCsv(d, t, lang)} /></View>
          <Card title={t('By day')}>
            {!d.days.length ? <Empty icon="calendar-outline" text={none} /> : d.days.map((x) => (
              <Row key={x.day} label={fmtDate(x.day)} value={sar(x.net_h)}
                sub={`${t('Orders')} ${x.orders} · ${t('Sales')} ${sar(x.sales_h)}${x.discount_h ? ` · ${t('Discounts')} ${sar(x.discount_h)}` : ''}`}
                extra={[x.refunds_h ? `${t('Refunds')} ${sar(x.refunds_h)}` : '', `${t('VAT')} ${sar(x.vat_h)}`, x.voids ? `${t('Voided')} ${x.voids}` : ''].filter(Boolean).join(' · ')} />
            ))}
          </Card>
          <Card title={t('By payment')}>
            <T size="xs" muted>{t('Refunds went back the way the sale was paid.')}</T>
            {d.by_method.map((m) => <Row key={m.method} label={t(POS_METHODS[m.method] ?? m.method)} value={sar(m.net_h)} sub={`${t('Sales')} ${sar(m.sales_h)}`} extra={m.refunds_h ? `${t('Refunds')} ${sar(m.refunds_h)}` : undefined} />)}
          </Card>
          <Card title={t('By order type')}>
            {!d.by_type.length ? <Empty icon="list-outline" text={none} /> : d.by_type.map((x) => <Row key={x.order_type} label={t(POS_TYPES[x.order_type] ?? x.order_type)} value={sar(x.sales_h)} sub={`${t('Orders')} ${x.orders}`} />)}
          </Card>
          <Card title={t('By cashier')}>
            <T size="xs" muted>{t('Refunds and voids are counted for the cashier who gave them.')}</T>
            {!d.by_cashier.length ? <Empty icon="person-outline" text={none} /> : d.by_cashier.map((c, i) => (
              <Row key={i} label={`${c.cashier}${c.branch_name && !applied.branch_id ? ` · ${c.branch_name}` : ''}`} value={sar(c.sales_h)} sub={`${t('Orders')} ${c.orders}`}
                extra={[c.refunds ? `${t('Refunds')} ${c.refunds} · ${sar(c.refunds_h)}` : '', c.voids ? `${t('Voided')} ${c.voids}` : ''].filter(Boolean).join(' · ') || undefined} />
            ))}
          </Card>
          <Card title={t('Top items')}>
            <T size="xs" muted>{t('The 30 items that sold most, with how many were given back.')}</T>
            {!d.top_items.length ? <Empty icon="fast-food-outline" text={none} /> : d.top_items.map((x, i) => (
              <Row key={i} label={itemName(x, lang)} value={sar(x.sales_h)} sub={`${t('Sold')} ${x.qty}`} extra={x.qty_back ? `${t('Returned')} ${x.qty_back}` : undefined} />
            ))}
          </Card>
          <Card title={t('Shift cash')}>
            <T size="xs" muted>{t('Expected = opening cash + cash sales − cash refunds; counted blind by the cashier.')}</T>
            {!d.shifts.length ? <Empty icon="time-outline" text={t('No shifts in this period.')} /> : d.shifts.map((s, i) => (
              <Row key={i} label={[s.branch_name, s.till_name, s.opened_by].filter(Boolean).join(' · ')} sub={`${fmtDateTime(s.opened_at)} · ${t('Cash expected')} ${sar(s.cash_expected_h)}`}
                value={s.diff_h == null ? '—' : sar(s.diff_h)} tone={s.diff_h != null && s.diff_h < 0 ? color.bad : undefined}
                extra={`${t('Cash counted')} ${s.cash_counted_h == null ? '—' : sar(s.cash_counted_h)}`} />
            ))}
          </Card>
        </>}
      </ScrollView>
    </Screen>
  );
}
