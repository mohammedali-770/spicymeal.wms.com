// One direct sale (the website's #/direct-sales/:id): what is sold and at what price, and the next step: the CFO approves
// a price that is not the list price, accounts issue the invoice (the stock goes down then), the manager may withdraw.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { AmtRow } from '@/components/BooksUi';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Failed, ItemName, os } from '@/components/OrdersUi';
import { Badge, Button, Card, Loading, Note, Screen, SourceTag, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { CI_REAL, CI_TYPED } from '@/lib/books-core';
import { DS_STATE, profit, saleNote, type DsSale } from '@/lib/directsales-core';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import { sar } from '@/lib/me-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function DirectSale() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, user } = useSession();
  const qc = useQueryClient();
  const mgr = user?.role === 'WAREHOUSE_MANAGER', today = user?.today ?? riyadhToday();
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const r = useQuery({ queryKey: ['direct', 'sale', id], queryFn: () => api<DsSale>('GET', `/api/direct-sales/${id}`) });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const d = r.data, url = `/api/direct-sales/${id}`;
  const reason = [{ name: 'reason', label: t('Reason (required)'), kind: 'long' as const, required: true }];
  const stop = () => setSheet({ title: t('Stop this sale?'), ok: t('Stop sale'), danger: true, done: 'Sale stopped', fields: reason, save: async (v) => { await api('POST', `${url}/stop`, { reason: v.reason }); } });
  const reject = () => setSheet({ title: t('Reject this price?'), ok: t('Reject price'), danger: true, done: 'Price rejected', fields: reason, save: async (v) => { await api('POST', `${url}/price`, { approve: false, note: v.reason }); } });
  const approve = () => setSheet({ title: t('Approve this price?'), ok: t('Approve price'), done: 'Price approved', intro: t('Accounts can then issue the invoice.'), fields: [], save: async () => { await api('POST', `${url}/price`, { approve: true }); } });
  const invoice = () => setSheet({
    title: t('Issue invoice'), ok: t('Issue invoice'), done: 'Invoice issued — stock taken out',
    intro: `${t('The goods leave the stock now and their cost is booked with the sale.')} ${t(d?.zatca === 'real' ? CI_REAL : CI_TYPED)}`,
    fields: [{ name: 'date', label: t('Invoice date'), kind: 'date', value: today, required: true }, { name: 'due_date', label: t("Due date (empty: from the customer's days to pay)"), kind: 'date' },
      ...(d?.zatca === 'real' ? [] : [{ name: 'einvoice_no', label: t('E-invoice number') }]), { name: 'notes', label: t('Notes'), value: d?.note ?? '' }],
    save: async (v) => { await api('POST', `${url}/invoice`, v); },
  });
  const note = d ? saleNote(d) : null, gain = d ? profit(d) : null, waiting = d?.status === 'PRICE_APPROVAL' || d?.status === 'READY';
  return (
    <Screen>
      <TopBar title={d?.number ?? t('Direct Sales')} icon="pricetag" onBack={() => (router.canGoBack() ? router.back() : router.replace('/direct'))} />
      <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 60 }]} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : d && note ? <>
          <Card>
            <View style={os.row}>
              <T weight="700" style={{ flex: 1 }}>{d.customer_name}</T>
              <SourceTag code={d.source_code} />
            </View>
            <View style={os.row}>
              <T size="sm" muted style={{ flex: 1 }}>{[fmtDate(d.sale_date), d.invoice_number].filter(Boolean).join(' · ')}</T>
              <Badge label={t(DS_STATE[d.status][0])} tone={DS_STATE[d.status][1]} />
            </View>
          </Card>
          <Note tone={note.tone}>{[t(note.phrase), d.decision_note].filter(Boolean).join(' ')}</Note>
          {d.lines.some((l) => l.short) ? <Note tone="bad">{t('There is not enough stock for this sale now. Count the item or withdraw the sale.')}</Note> : null}
          {d.over_limit ? <Note tone="warn">{`${t('This sale takes the customer over their credit limit of SAR')} ${sar(d.credit_limit_h ?? 0)}`}</Note> : null}
          <View style={[os.row, { flexWrap: 'wrap' }]}>
            {d.can.decide ? <Button small icon="checkmark" label={t('Approve price')} onPress={approve} /> : null}
            {d.can.decide ? <Button small kind="plain" icon="close-outline" label={t('Reject price')} onPress={reject} /> : null}
            {d.can.invoice ? <Button small icon="document-text-outline" label={t('Issue invoice')} onPress={invoice} /> : null}
            {d.can.reject || d.can.withdraw ? <Button small kind="plain" icon="close-outline" label={t(mgr ? 'Withdraw sale' : 'Turn down')} onPress={stop} /> : null}
            {mgr && d.from_lead_id && (d.status === 'REJECTED' || d.status === 'CANCELLED') ? <Button small kind="plain" icon="document-text-outline" label={t('Open the quote')} onPress={() => router.push({ pathname: '/company/[id]', params: { id: String(d.from_lead_id) } })} />
              : mgr && (d.status === 'REJECTED' || d.status === 'CANCELLED') ? <Button small kind="plain" icon="refresh" label={t('Record again')} onPress={() => router.push({ pathname: '/direct/new', params: { from: String(d.id) } })} /> : null}
            {!mgr && d.invoice_id ? <Button small kind="plain" icon="document-text-outline" label={t('Open invoice')} onPress={() => router.push({ pathname: '/books/cust-invoice/[id]', params: { id: String(d.invoice_id) } })} /> : null}
          </View>
          <Card title={t('What is sold')} right={<T size="xs" muted>{t('Prices before VAT')}</T>} bodyStyle={{ gap: space.sm }}>
            {d.lines.map((l) => {
              const own = l.unit_price_h !== l.list_price_h, loss = l.unit_cost_h != null && l.unit_price_h < l.unit_cost_h;
              return (
                <View key={l.item_id} style={{ gap: 2, paddingBottom: space.sm, borderBottomWidth: 1, borderBottomColor: color.line }}>
                  <View style={os.line}><ItemName name={l.item_name} ar={l.item_name_ar} code={l.item_code} /><T weight="700">{sar(l.amount_h)}</T></View>
                  <T size="sm" color={loss ? color.bad : color.ink2}>{`${l.quantity} × ${sar(l.unit_price_h)}`}</T>
                  {own ? <T size="sm" color={color.warn}>{l.list_price_h == null ? t('No list price') : `${t('List price')}: ${sar(l.list_price_h)}`}</T> : null}
                  {l.unit_cost_h != null ? <T size="xs" muted>{`${t('Cost price')}: ${sar(l.unit_cost_h)}`}</T> : null}
                  {waiting ? <T size="xs" color={l.short ? color.bad : color.ink3}>{`${t('Stock')}: ${l.stock}`}</T> : null}
                  {l.returned ? <T size="xs" muted>{`${t('Returned')}: ${l.returned}`}</T> : null}
                </View>
              );
            })}
            <AmtRow label={t('Before VAT')} values={[d.subtotal_h]} />
            <AmtRow label={t('VAT')} values={[d.vat_h]} />
            <AmtRow label={t('Total')} values={[d.total_h]} bold />
          </Card>
          {d.price_reason ? <Card><T size="sm" weight="600">{t('Why this price?')}</T><T size="sm">{d.price_reason}</T></Card> : null}
          {!mgr ? (
            <Card bodyStyle={{ gap: space.xs }}>
              {d.cost_h != null ? <AmtRow label={t('Cost of the goods')} values={[d.cost_h]} /> : null}
              {gain ? <AmtRow label={`${t('Profit before VAT')} (${gain.pct}%)`} values={[gain.h]} bold /> : null}
              {waiting && d.customer_owed_h != null ? <AmtRow label={t('Customer owes now')} values={[d.customer_owed_h]} /> : null}
              {waiting && d.customer_overdue_h ? <AmtRow label={t('Overdue')} values={[d.customer_overdue_h]} /> : null}
            </Card>
          ) : null}
          <Card bodyStyle={{ gap: 2 }}>
            <T size="sm" muted>{`${t('Recorded by')} ${d.created_by_name} · ${fmtDateTime(d.created_at)}`}</T>
            {d.decided_by_name && d.decided_at ? <T size="sm" muted>{`${t(d.status === 'READY' || d.status === 'INVOICED' ? 'Price approved by' : 'Stopped by')} ${d.decided_by_name} · ${fmtDateTime(d.decided_at)}`}</T> : null}
            {d.note ? <T size="sm">{d.note}</T> : null}
          </Card>
        </> : null}
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void qc.invalidateQueries({ queryKey: ['direct'] }); Alert.alert(t(msg)); }} />
    </Screen>
  );
}
