// "Locate Invoices" (the website's #/locate): what the Locate delivery app charged each branch in a month, as a share of
// sales, where it charged too much, every month in total, and the agreed deal the invoices are checked against.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { AmtRow, ShareCsv } from '@/components/BooksUi';
import { Choose } from '@/components/Choose';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { dealSheet } from '@/components/LocateUi';
import { Line } from '@/components/MaintRegUi';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { Stat, Stats } from '@/components/StockUi';
import { Badge, Button, Card, Loading, Note, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { riyadhToday } from '@/lib/inbox-core';
import { LOC_FOLLOW, locPct, locRate, locState, monthCsv, type LocDeal, type LocMonth } from '@/lib/locate-core';
import { monthName, sar } from '@/lib/me-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function LocateInvoices() {
  const p = useLocalSearchParams<{ month?: string }>();
  const { t, lang, user } = useSession();
  const qc = useQueryClient();
  const [month, setMonth] = useState(p.month ?? '');
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const q = useQuery({ queryKey: ['locate', 'month', month], queryFn: () => api<LocMonth>('GET', `/api/locate${month ? `?month=${month}` : ''}`) });
  useFocusEffect(useCallback(() => { void q.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const o = q.data, x = o?.totals, some = !!o?.months.length;
  const open = (id: number) => router.push({ pathname: '/locate/[id]', params: { id: String(id) } });
  const editDeal = (d: Partial<LocDeal> = {}) => setSheet(dealSheet(d, (user?.today ?? riyadhToday()).slice(0, 7), t, lang));
  const withdraw = (d: LocDeal) => setSheet({ title: t('Withdraw this deal?'), ok: t('Withdraw'), danger: true, done: 'Deal withdrawn', intro: t('Invoices are no longer checked against it. It stays on record.'), fields: [], save: async () => { await api('POST', `/api/locate/deals/${d.id}/withdraw`); } });

  return (
    <Screen>
      <TopBar title={t('Locate Invoices')} icon="receipt" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 60 }]}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }} tintColor={color.accent} />}>
        <T muted>{t('What Locate charges each branch, as a share of sales, and where it charged too much')}</T>
        <Button small label={t('Add invoices')} icon="add" onPress={() => router.push('/locate/add')} />
        {q.isPending ? <Loading /> : q.isError ? <Failed error={q.error} retry={() => { void q.refetch(); }} /> : o && x ? <>
          {some ? <>
            <Choose label={t('Month')} value={o.month} onChange={setMonth} options={[...new Set([o.month, ...o.months])].map((m) => ({ value: m, label: monthName(m, lang) }))} />
            <Stats>
              <Stat value={sar(x.orders_h)} label={t('Orders through Locate, with VAT (SAR)')} />
              <Stat value={sar(x.fees_h)} label={t('Charged by Locate, before VAT (SAR)')} />
              <Stat value={locPct(x.all_in_bp)} label={t('All charges, share of sales')} />
              <Stat value={locPct(x.commission_bp)} label={t('Both commissions, share of sales')} />
              <Stat value={locPct(x.delivery_bp)} label={t('Delivery offers, share of sales')} />
              <Stat value={sar(x.over_h)} label={t('Overcharged (SAR)')} hot={x.over_h > 0} />
              <Stat value={String(x.asks)} label={t('Things to ask Locate')} hot={x.asks > 0} />
            </Stats>
            {!o.deal ? <Note tone="warn">{t('No agreed deal is saved for this month, so a rate is compared with the invoice before and with the other branches only.')}</Note> : null}
          </> : null}
          {o.rows.map((r) => {
            const st = locState(r), f = r.figures;
            return (
              <Pressable key={r.id} accessibilityRole="link" onPress={() => open(r.id)} style={({ pressed }) => pressed && { opacity: 0.6 }}>
                <Card>
                  <View style={os.row}>
                    <T weight="700" style={{ flex: 1 }}>{r.branch_name}</T>
                    <T size="xs" muted>{t('Share of sales')}</T>
                    <T weight="700" size="lg">{locPct(f.all_in_bp)}</T>
                  </View>
                  <T size="sm">{`${t('Orders, with VAT')}: ${sar(r.orders_h)} · ${t('Total before VAT')}: ${sar(f.fees_h)}`}</T>
                  <T size="sm" muted>{[`${t('Sales commission')} ${locRate(f.sales_bp)}`, `${t('Paid orders commission')} ${locRate(f.paid_bp)}`, `${t('Delivery offers')} ${locPct(f.delivery_bp)}`].join(' · ')}</T>
                  <View style={[os.row, { flexWrap: 'wrap' }]}>
                    <T size="sm" muted>{r.locate_no}</T>
                    <Badge label={[t(st.phrase), st.more].filter(Boolean).join(' ')} tone={st.tone} />
                    {r.followup ? <Badge label={t(LOC_FOLLOW[r.followup][0])} tone={LOC_FOLLOW[r.followup][1]} /> : null}
                  </View>
                </Card>
              </Pressable>
            );
          })}
          {!o.rows.length ? <Empty icon="receipt-outline" text={t('No Locate invoices yet. Press Add invoices and choose the PDFs.')} /> : <View style={os.row}><ShareCsv name={`locate-${o.month}`} make={() => monthCsv(o, t)} /></View>}
          {o.missing.length ? <Note>{`${t('No invoice this month for')}: ${o.missing.join(', ')}`}</Note> : null}
          {o.trend.length ? (
            <Card title={t('Month by month')}>
              {o.trend.map((m) => (
                <Line key={m.month} title={monthName(m.month, lang)} onPress={() => setMonth(m.month)}
                  sub={[`${t('Commissions')} ${locPct(m.commission_bp)}`, `${t('Delivery offers')} ${locPct(m.delivery_bp)}`, `${t('Invoices')}: ${m.invoices}`].join(' · ')}
                  right={<><T weight="700">{locPct(m.all_in_bp)}</T><T size="xs" muted>{sar(m.fees_h)}</T></>} />
              ))}
            </Card>
          ) : null}
          <Card title={t('The deal with Locate')} bodyStyle={{ gap: space.md }}>
            {o.deals.map((d) => (
              <View key={d.id} style={{ gap: 2 }}>
                <View style={os.row}>
                  <T weight="700" style={{ flex: 1 }}>{`${t('From')} ${monthName(d.from_month, lang)}`}</T>
                  {o.deal?.id === d.id ? <Badge label={t('Used for this month')} tone="gold" /> : null}
                </View>
                <AmtRow label={t('Sales commission')} values={[locRate(d.sales_bp)]} />
                <AmtRow label={t('Paid orders commission')} values={[locRate(d.paid_bp)]} />
                <AmtRow label={t('Delivery offers up to')} values={[d.delivery_max_bp == null ? t('No limit') : locRate(d.delivery_max_bp)]} />
                {d.note ? <T size="sm">{d.note}</T> : null}
                {o.can.keep ? (
                  <View style={os.row}>
                    <Button small kind="plain" icon="create-outline" label={t('Edit')} onPress={() => editDeal(d)} />
                    <Button small kind="plain" icon="close-outline" label={t('Withdraw')} onPress={() => withdraw(d)} />
                  </View>
                ) : null}
              </View>
            ))}
            {!o.deals.length ? <T muted>{t('No deal saved yet. When you know the agreed percentages, save them here and every invoice is checked against them.')}</T> : null}
            {o.can.keep ? <Button small kind="plain" icon="add" label={t('Add a deal')} onPress={() => editDeal()} /> : null}
          </Card>
          <T size="xs" muted>{t('Every share is of the orders before VAT. “Overcharged” is only what the invoice itself or the agreed deal proves; the rest are questions for Locate. Nothing here is booked to the books.')}</T>
        </> : null}
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void qc.invalidateQueries({ queryKey: ['locate'] }); Alert.alert(t(msg)); }} />
    </Screen>
  );
}
