// VAT Return, native (the website's #/vat): the boxes of a period's return worked out from the books (sales,
// zero-rated, purchases, adjustments, to pay or to reclaim), the documents it is made of, and the returns recorded.
// The CFO records a return as filed, as paid, or cancels it, and chooses monthly or quarterly returns.
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { AmtRow, ResultsNav, SalesNote, ShareCsv } from '@/components/BooksUi';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Line } from '@/components/MaintRegUi';
import { Failed, os } from '@/components/OrdersUi';
import { DateRange } from '@/components/StockUi';
import { Badge, Button, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { accLabel, amt, csvOf, sarNum, type Options, type Vat } from '@/lib/books-core';
import { fmtDate } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import { sar } from '@/lib/me-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function VatScreen() {
  const p = useLocalSearchParams<{ from?: string; to?: string }>();
  const { t, lang, user } = useSession();
  const cfo = user?.role === 'CFO';
  const today = user?.today ?? riyadhToday();
  const [from, setFrom] = useState(p.from ?? '');
  const [to, setTo] = useState(p.to ?? '');
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const qs = new URLSearchParams({ from, to }).toString();
  const r = useQuery({ queryKey: ['books', 'vat', qs], placeholderData: keepPreviousData, queryFn: () => api<Vat>('GET', `/api/vat?${qs}`) });
  const o = useQuery({ queryKey: ['books', 'options'], queryFn: () => api<Options>('GET', '/api/gl/options') });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const d = r.data;
  const cash = (o.data?.accounts ?? []).filter((x) => x.active && x.grp === 'CASH' && x.sys_key !== 'CLEARING').map((x) => ({ value: String(x.id), label: accLabel(x, lang) }));
  const ask = (title: string, label: string) => (path: string, done: string, ok: string) => setSheet({ title: t(title), ok: t(ok), danger: true, done, fields: [{ name: 'reason', label: t(label), kind: 'long', required: true }], save: async (v) => { await api('POST', path, v); } });
  const csv = () => {
    if (!d) return '';
    const f = d.figures;
    return csvOf(['', t('Amount (SAR)'), t('VAT (SAR)')], [[t('Standard-rated sales'), sarNum(f.sales_std_base_h), sarNum(f.sales_std_vat_h)], [t('Zero-rated sales'), sarNum(f.sales_zero_base_h), '0.00'], [t('Adjustments to VAT on sales'), '', sarNum(f.sales_adj_vat_h)],
      [t('Standard-rated purchases'), sarNum(f.purch_std_base_h), sarNum(f.purch_std_vat_h)], [t('Adjustments to VAT on purchases'), '', sarNum(f.purch_adj_vat_h)], [t(f.net_h >= 0 ? 'VAT to pay' : 'VAT to reclaim'), '', sarNum(Math.abs(f.net_h))],
      [], ...d.docs.map((x) => [`${x.date} ${x.ref ?? ''} ${t(x.side === 'SALES' ? 'Sales' : 'Purchases')} ${x.memo ?? ''}`, x.base_h == null ? '' : sarNum(x.base_h), sarNum(x.vat_h)])]);
  };
  return (
    <Screen>
      <TopBar title={t('VAT Return')} icon="receipt" onBack={() => (router.canGoBack() ? router.back() : router.replace('/books'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('VAT Return')} sub={d ? `${fmtDate(d.period.from)} – ${fmtDate(d.period.to)} · ${t('Due by')} ${fmtDate(d.period.due_date)}` : undefined} icon="receipt" />
        <ResultsNav except="/books/vat" />
        <View style={[os.row, { flexWrap: 'wrap' }]}>
          {d?.can.file ? <Button small icon="checkmark-done" label={t('Record as filed')} onPress={() => setSheet({
            title: t('Record the return as filed'), ok: t('Save'), done: 'Recorded',
            intro: `${fmtDate(d.period.from)} – ${fmtDate(d.period.to)}: ${t(d.figures.net_h >= 0 ? 'VAT to pay' : 'VAT to reclaim')} ${sar(Math.abs(d.figures.net_h))}`,
            fields: [{ name: 'filed_date', label: t('Filed on'), kind: 'date', required: true, value: today, min: d.period.to }, { name: 'reference', label: t('ZATCA reference') }],
            save: async (v) => { await api('POST', '/api/vat/returns', { ...v, from: d.period.from, to: d.period.to }); },
          })} /> : null}
          {cfo && d ? <Button small kind="plain" icon="calendar-outline" label={t('Monthly or quarterly')} onPress={() => setSheet({
            title: t('VAT returns are'), ok: t('Save'), done: 'Saved',
            fields: [{ name: 'kind', label: t('Period'), kind: 'choose', value: d.period.kind, options: [{ value: 'QUARTER', label: t('Quarterly') }, { value: 'MONTH', label: t('Monthly') }] }],
            save: async (v) => { await api('PUT', '/api/vat/period', v); setFrom(''); setTo(''); },
          })} /> : null}
          {d ? <ShareCsv name={`vat-${d.period.from}-${d.period.to}`} make={csv} /> : null}
        </View>
        <DateRange from={from || d?.period.from || ''} to={to || d?.period.to || ''} onChange={(a, b) => { setFrom(a); setTo(b); }} />
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : d ? (() => {
          const f = d.figures;
          return (
            <>
              <SalesNote on={d.sales_link} />
              {d.filed ? <Note tone="info">{`${t('Recorded as filed on')} ${fmtDate(d.filed.filed_date)}${d.filed.reference ? ` · ${d.filed.reference}` : ''}. ${t('The figures below are worked out from the books now.')}`}</Note> : null}
              <Card title={t('Sales')}>
                <AmtRow label="" values={[t('Amount (SAR)'), t('VAT (SAR)')]} bold />
                <AmtRow label={`1 · ${t('Standard-rated sales')}`} values={[f.sales_std_base_h, f.sales_std_vat_h]} />
                <AmtRow label={`4 · ${t('Zero-rated sales')}`} values={[f.sales_zero_base_h, 0]} />
                <AmtRow label={t('Adjustments to VAT on sales')} values={['', f.sales_adj_vat_h]} />
                <AmtRow label={t('Total VAT on sales')} values={['', f.output_h]} bold />
              </Card>
              <Card title={t('Purchases')}>
                <AmtRow label={`7 · ${t('Standard-rated purchases')}`} values={[f.purch_std_base_h, f.purch_std_vat_h]} />
                <AmtRow label={t('Adjustments to VAT on purchases')} values={['', f.purch_adj_vat_h]} />
                <AmtRow label={t('Total VAT on purchases')} values={['', f.input_h]} bold />
              </Card>
              <Card><AmtRow label={t(f.net_h >= 0 ? 'VAT to pay' : 'VAT to reclaim')} values={[Math.abs(f.net_h)]} bold /></Card>
              <Card title={`${t('What it is made of')} · ${d.docs.length}`} bodyStyle={{ paddingVertical: d.docs.length ? 0 : undefined }}>
                {d.docs.length ? d.docs.map((x, i) => (
                  <Line key={i} onPress={() => router.push({ pathname: '/books/entry/[id]', params: { id: String(x.entry_id) } })} title={x.memo || x.ref || '—'}
                    sub={`${fmtDate(x.date)}${x.ref ? ` · ${x.ref}` : ''} · ${t(x.side === 'SALES' ? 'Sales' : 'Purchases')}`}
                    right={<><T weight="700">{amt(x.vat_h)}</T>{x.base_h != null ? <T size="xs" muted>{amt(x.base_h)}</T> : null}</>} />
                )) : <T size="sm" muted>{t('No VAT in this period.')}</T>}
              </Card>
              <Card title={t('Returns recorded')} bodyStyle={{ gap: space.sm }}>
                {d.returns.length ? d.returns.map((v) => (
                  <View key={v.id} style={{ gap: 6, paddingBottom: space.sm, borderBottomWidth: 1, borderBottomColor: color.line, opacity: v.status === 'CANCELLED' ? 0.6 : 1 }}>
                    <View style={os.row}>
                      <T weight="600" style={{ flex: 1 }} >{`${fmtDate(v.period_from)} – ${fmtDate(v.period_to)}`}</T>
                      <T weight="700">{amt(v.net_h)}</T>
                    </View>
                    <T size="xs" muted>{`${t('Filed')} ${fmtDate(v.filed_date)}${v.reference ? ` · ${v.reference}` : ''}`}</T>
                    {v.status === 'CANCELLED' ? <View style={[os.row, { flexWrap: 'wrap' }]}><Badge label={t('Cancelled')} tone="plain" /><T size="xs" muted>{v.cancel_reason ?? ''}</T></View>
                      : v.paid_date ? <T size="xs" muted>{`${t('Paid')} ${fmtDate(v.paid_date)} · ${accLabel({ code: v.paid_code ?? '', name_en: v.paid_en ?? '', name_ar: v.paid_ar }, lang)}`}</T>
                      : v.net_h > 0 ? <T size="xs" weight="600" color={v.due_date < today ? color.bad : color.ink2}>{`${t('Due by')} ${fmtDate(v.due_date)}`}</T> : null}
                    <View style={[os.row, { flexWrap: 'wrap' }]}>
                      <Button small kind="plain" icon="open-outline" label={t('Open##link')} onPress={() => { setFrom(v.period_from); setTo(v.period_to); }} />
                      {cfo && v.status === 'FILED' && !v.paid_date && v.net_h !== 0 ? <Button small icon="cash-outline" label={t(v.net_h > 0 ? 'Paid' : 'Refund received')} onPress={() => setSheet({
                        title: t(v.net_h > 0 ? 'VAT paid' : 'VAT refund received'), ok: t('Save'), done: 'Saved',
                        fields: [{ name: 'date', label: t(v.net_h > 0 ? 'Paid on' : 'Received on'), kind: 'date', required: true, value: today }, { name: 'account_id', label: t(v.net_h > 0 ? 'From' : 'Into'), kind: 'choose', required: true, options: cash }, { name: 'reference', label: t('SADAD or bank reference') }],
                        save: async (x) => { await api('POST', `/api/vat/returns/${v.id}/pay`, x); },
                      })} /> : null}
                      {cfo && v.status === 'FILED' && !v.paid_date ? <Button small kind="plain" icon="close-outline" label={t('Cancel')} onPress={() => ask('Cancel this return?', 'Reason (required)')(`/api/vat/returns/${v.id}/cancel`, 'Return cancelled', 'Cancel return')} /> : null}
                    </View>
                  </View>
                )) : <T size="sm" muted>{t('No returns recorded yet.')}</T>}
              </Card>
              <T size="xs" muted>{t('Worked out from the VAT booked on supplier payment requests, recurring bills, petty cash and customer invoices. The return itself is filed on the ZATCA portal; record it here so the VAT moves to “VAT due” and then to the bank when paid.')}</T>
            </>
          );
        })() : null}
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void r.refetch(); Alert.alert(t(msg)); }} />
    </Screen>
  );
}
