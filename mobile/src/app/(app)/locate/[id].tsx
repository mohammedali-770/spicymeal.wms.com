// One Locate invoice (the website's #/locate/:id): what is overcharged, what to ask Locate, every charge beside the
// invoice before, the balance statement, and the follow-up. The CFO and the administrator can cancel it.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { AmtRow } from '@/components/BooksUi';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Checks, dealSheet } from '@/components/LocateUi';
import { Line } from '@/components/MaintRegUi';
import { Failed, os } from '@/components/OrdersUi';
import { Stat, Stats } from '@/components/StockUi';
import { Badge, Button, Card, Loading, Note, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { amt } from '@/lib/books-core';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { asks, lineBefore, LOC_FOLLOW, locPct, locRate, shareOf, type LocInvoice } from '@/lib/locate-core';
import { openAttachment } from '@/lib/mail-file';
import { monthName, sar } from '@/lib/me-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function LocateInvoice() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, lang } = useSession();
  const qc = useQueryClient();
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const [busy, setBusy] = useState(false);
  const url = `/api/locate/invoices/${id}`;
  const q = useQuery({ queryKey: ['locate', 'invoice', id], queryFn: () => api<LocInvoice>('GET', url) });
  useFocusEffect(useCallback(() => { void q.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const r = q.data, f = r?.figures, st = r?.statement, live = r?.status === 'SAVED';
  const over = r?.checks.filter((c) => c.level === 'OVER') ?? [], ask = r ? asks(r) : [];
  const openPdf = async () => {
    setBusy(true);
    try { await openAttachment(`${url}/file`, r?.file_name || `${r?.locate_no}.pdf`, 'application/pdf'); } catch (e) { Alert.alert(t('Something went wrong'), t((e as Error).message)); } finally { setBusy(false); }
  };
  const follow = () => setSheet({
    title: t('Follow up with Locate'), ok: t('Save'), done: 'Saved',
    fields: [{ name: 'followup', label: t('Where it stands'), kind: 'choose', value: r?.followup ?? '', options: [{ value: '', label: t('Not asked yet') }, { value: 'ASKED', label: t('Asked Locate') }, { value: 'SETTLED', label: t('Settled') }] },
      { name: 'note', label: t('Note'), kind: 'long', max: 500, value: r?.followup_note ?? '' }],
    save: async (v) => { await api('PUT', `${url}/followup`, v); },
  });
  const cancel = () => setSheet({
    title: t('Cancel this invoice'), ok: t('Cancel invoice'), danger: true, done: 'Invoice cancelled', intro: t('For an invoice added by mistake. It stays on record and can be added again.'),
    fields: [{ name: 'reason', label: t('Why'), kind: 'long', max: 300, required: true }], save: async (v) => { await api('POST', `${url}/cancel`, v); },
  });
  return (
    <Screen>
      <TopBar title={r?.locate_no ?? t('Locate invoice')} icon="receipt" onBack={() => (router.canGoBack() ? router.back() : router.replace('/locate'))} />
      <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 60 }]} refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }} tintColor={color.accent} />}>
        {q.isPending ? <Loading /> : q.isError ? <Failed error={q.error} retry={() => { void q.refetch(); }} /> : r && f ? <>
          <Card>
            <View style={os.row}>
              <T weight="700" style={{ flex: 1 }}>{r.branch_name}</T>
              {r.followup ? <Badge label={t(LOC_FOLLOW[r.followup][0])} tone={LOC_FOLLOW[r.followup][1]} /> : null}
            </View>
            <T size="sm" muted>{[monthName(r.period, lang), r.issue_date ? fmtDate(r.issue_date) : ''].filter(Boolean).join(' · ')}</T>
            {r.followup_note ? <T size="sm">{r.followup_note}</T> : null}
          </Card>
          {live ? null : <Note tone="bad">{`${t('Cancelled')}: ${r.cancel_reason ?? ''}`}</Note>}
          <View style={[os.row, { flexWrap: 'wrap' }]}>
            {live ? <Button small icon="chatbubble-ellipses-outline" label={t('Follow up')} onPress={follow} /> : null}
            {r.has_file ? <Button small kind="plain" icon="document-text-outline" label={t('Open the PDF')} busy={busy} onPress={() => { void openPdf(); }} /> : null}
            {live && r.can.keep && !r.deal && f.sales_bp !== null && f.paid_bp !== null ? <Button small kind="plain" icon="checkmark" label={t('Use these rates as the deal')} onPress={() => setSheet(dealSheet({ from_month: r.period, sales_bp: f.sales_bp!, paid_bp: f.paid_bp! }, r.period, t, lang))} /> : null}
            {live && r.can.keep ? <Button small kind="plain" icon="close-outline" label={t('Cancel invoice')} onPress={cancel} /> : null}
          </View>
          <Stats>
            <Stat value={sar(r.orders_h)} label={t('Orders through Locate, with VAT (SAR)')} />
            <Stat value={sar(f.net_h)} label={t('Orders before VAT (SAR)')} />
            <Stat value={sar(f.fees_h)} label={t('Charged by Locate, before VAT (SAR)')} />
            <Stat value={locPct(f.all_in_bp)} label={t('All charges, share of sales')} />
            <Stat value={sar(r.over_h)} label={t('Overcharged (SAR)')} hot={r.over_h > 0} />
          </Stats>
          {over.length ? <Card title={t('Overcharged')} bodyStyle={{ gap: space.sm }}><Checks list={over} /></Card> : null}
          {ask.length ? <Card title={t('To ask Locate')} bodyStyle={{ gap: space.sm }}><Checks list={ask} /></Card> : null}
          {r.checks.length ? null : <Note tone="ok">{t('Nothing to question on this invoice.')}</Note>}
          <Card title={t('What Locate charged')}>
            {r.lines.map((l, i) => {
              const was = lineBefore(l.kind, r.prev);
              return (
                <Line key={i} title={l.label} right={<><T weight="700">{amt(l.amount_h)}</T><T size="xs" muted>{locPct(shareOf(l.amount_h, f.net_h))}</T></>}
                  sub={[l.rate_bp == null ? '' : `${locRate(l.rate_bp)} × ${amt(l.base_h)}`, was == null || !r.prev ? '' : `${t('Invoice before')}: ${amt(was)} (${locPct(shareOf(was, r.prev.figures.net_h))})`].filter(Boolean).join('\n') || undefined} />
              );
            })}
            <AmtRow label={t('Total before VAT')} values={[r.subtotal_h]} bold sub={r.prev ? `${t('Invoice before')}: ${amt(r.prev.figures.fees_h)} (${locPct(r.prev.figures.all_in_bp)})` : undefined} />
            <AmtRow label={t('VAT')} values={[r.vat_h]} />
            <AmtRow label={t('Total with VAT')} values={[r.total_h]} bold />
          </Card>
          {r.can.keep || st ? (
            <Card>
              {r.can.keep ? <AmtRow label={t('Paid through Locate at our tills, with VAT')} values={[r.till ? r.till.total_h : '—']} sub={r.till ? `${r.till.orders} ${t('orders')}` : t('No complete till sales for this branch and month')} /> : null}
              {st ? <>
                <AmtRow label={t('Balance before')} values={[st.previous_h]} />
                <AmtRow label={t('Orders paid in the app')} values={[st.paid_orders_h]} />
                <AmtRow label={t('Sent to our bank')} values={[st.transferred_h]} />
                <AmtRow label={t('Still open')} values={[st.payable_h]} bold />
              </> : null}
            </Card>
          ) : null}
          {r.charges.length ? <Card title={t('Inside other charges')}>{r.charges.map((c, i) => <AmtRow key={i} label={c.label} sub={`${t('How many')}: ${c.count}`} values={[c.amount_h]} />)}</Card> : null}
          {r.transactions.length ? (
            <Card title={t('Transfers and charges Locate lists')}>
              {r.transactions.map((x, i) => <AmtRow key={i} label={x.type === 'transfer' ? t('Transfer to us') : x.type === 'charge' ? t('Charge') : x.type} sub={x.ref} values={[x.amount_h]} />)}
            </Card>
          ) : null}
          <Card title={t('History')} bodyStyle={{ gap: space.sm }}>
            <T size="sm" muted>{`${t('Added by')} ${r.created_by_name} · ${fmtDateTime(r.created_at)} · ${t(r.read_from === 'PDF' ? 'read from the PDF' : 'typed by hand')}`}</T>
            {r.history.map((x, i) => (
              <View key={i} style={{ gap: 2 }}>
                <T size="sm">{x.summary}</T>
                <T size="xs" muted>{[x.by_name, fmtDateTime(x.at)].filter(Boolean).join(' · ')}</T>
              </View>
            ))}
          </Card>
        </> : null}
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void qc.invalidateQueries({ queryKey: ['locate'] }); Alert.alert(t(msg)); }} />
    </Screen>
  );
}
