// One company we are trying to sell to (the website's #/company-sales/:id): what it needs, the next day to follow up, its
// quote with the next step, and everything said so far. The quote can be shared with the company as a PDF.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Print from 'expo-print';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useCallback, useState } from 'react';
import { Alert, Linking, Platform, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { AmtRow, custSheet } from '@/components/BooksUi';
import { leadSheet, NextDay, nextFields, plusDays } from '@/components/CompanyUi';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { Badge, Button, Card, Loading, Note, Screen, SourceTag, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { CI_REAL, CI_TYPED } from '@/lib/books-core';
import type { Customer } from '@/lib/books-core';
import { CB_KIND, CB_NOTE, CB_QUOTE, CB_STAGE, currentQuote, mealLabel, quoteHtml, quoteNote, TYPED_NOTES, type Lead, type Quote } from '@/lib/companysales-core';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import { sar } from '@/lib/me-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

// English text, dates and numbers start under their Arabic label, not at the other side.
const START = { alignSelf: 'flex-start' } as const;

/** The lines and the totals of a quote. */
function QuoteLines({ q }: { q: Quote }) {
  const { t, lang } = useSession();
  return (
    <>
      {q.lines.map((l) => (
        <View key={l.id} style={{ gap: 2, paddingBottom: space.sm, borderBottomWidth: 1, borderBottomColor: color.line }}>
          <View style={os.line}><T weight="600" style={{ flex: 1 }}>{mealLabel((lang === 'ar' && l.name_ar) || l.name)}</T><T weight="700">{sar(l.quantity * l.unit_price_h)}</T></View>
          <T size="sm" color={color.ink2} style={START}>{`${l.quantity} × ${sar(l.unit_price_h)}`}</T>
          {l.list_price_h != null && l.list_price_h !== l.unit_price_h ? <T size="sm" color={color.warn}>{`${t('List price')}: ${sar(l.list_price_h)}`}</T> : null}
        </View>
      ))}
      <AmtRow label={t('Before VAT')} values={[q.subtotal_h]} />
      <AmtRow label={t('VAT')} values={[q.vat_h]} />
      <AmtRow label={t('Total')} values={[q.total_h]} bold />
    </>
  );
}

export default function CompanyLead() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, lang, user } = useSession();
  const qc = useQueryClient();
  const today = user?.today ?? riyadhToday();
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const [busy, setBusy] = useState(false);
  const [old, setOld] = useState(0); // the earlier quote that is open
  const r = useQuery({ queryKey: ['company', 'lead', id], queryFn: () => api<Lead>('GET', `/api/company-sales/${id}`) });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const d = r.data, q = d ? currentQuote(d) : null, url = `/api/company-sales/${id}`, qurl = `${url}/quotes/${q?.id}`, can = d?.can;
  const back = () => (router.canGoBack() ? router.back() : router.replace('/company'));
  const post = (path: string, body: unknown) => api<Lead & { invoice_id?: number; sale_id?: number }>('POST', path, body);
  const reason = [{ name: 'reason', label: t('Reason (required)'), kind: 'long' as const, required: true, max: 300 }];
  const ask = (s: Omit<SheetSpec, 'fields'> & { fields?: SheetSpec['fields'] }) => setSheet({ fields: [], ...s });

  const edit = () => { if (d) setSheet({ ...leadSheet(t, d, d.owners ?? [], user?.id, today), save: async (v) => { const x = await api<{ gone?: boolean }>('PUT', url, v); if (x.gone) router.replace('/company'); } }); };
  const note = () => ask({ title: t('Add a note'), ok: t('Save'), done: 'Note saved', save: async (v) => { await post(`${url}/notes`, v); },
    fields: [{ name: 'kind', label: t('What it was'), kind: 'choose', required: true, value: 'CALL', options: TYPED_NOTES.map((k) => ({ value: k, label: t(CB_NOTE[k]) })) }, { name: 'text', label: t('What was said'), kind: 'long', required: true, max: 1000 },
      ...(d?.next_date ? nextFields(t, today, d) : [])] });
  const lose = () => ask({ title: t('Close this lead as lost?'), ok: t('Close as lost'), danger: true, done: 'Lead closed', fields: reason, save: async (v) => { await post(`${url}/lose`, v); } });
  const reopen = () => ask({ title: t('Open this lead again'), ok: t('Open again'), done: 'Lead opened again', fields: nextFields(t, today), save: async (v) => { await post(`${url}/reopen`, v); } });
  const approve = () => ask({ title: t('Approve this price?'), ok: t('Approve price'), done: 'Price approved', intro: t('The quote can then be given to the company.'), save: async () => { await post(`${qurl}/price`, { approve: true }); } });
  const reject = () => ask({ title: t('Reject this price?'), ok: t('Reject price'), danger: true, done: 'Price rejected', fields: reason, save: async (v) => { await post(`${qurl}/price`, { approve: false, note: v.reason }); } });
  const sent = () => ask({ title: t('The company has the quote'), ok: t('Save'), done: 'Saved', intro: t('Say when to ask for the answer.'), fields: nextFields(t, today, { next_date: plusDays(today, 3), next_step: '' }), save: async (v) => { await post(`${qurl}/sent`, v); } });
  const accept = () => ask({ title: t('Did the company accept this quote?'), ok: t('Yes, accepted'), done: 'Quote accepted', save: async () => { await post(`${qurl}/accept`, {}); },
    intro: `${t(q?.kind === 'GOODS' ? 'Accounts choose the customer, then the manager records the sale.' : 'Accounts choose the customer and issue the invoice.')} ${t('After this the quote changes only if you take back the answer.')}` });
  const unaccept = () => ask({ title: t('Take back the answer?'), ok: t('Take back the answer'), done: 'Answer taken back', intro: t('The quote is with the company again, and you can make a new one. Accounts are told.'), fields: nextFields(t, today), save: async (v) => { await post(`${qurl}/unaccept`, v); } });
  const customer = () => ask({ title: t('Which customer is this company?'), ok: t('Save'), done: 'Customer saved', save: async (v) => { await post(`${url}/customer`, v); },
    fields: [{ name: 'customer_id', label: t('Customer'), kind: 'choose', required: true, placeholder: t('Choose…'), options: (d?.customers ?? []).map((c) => ({ value: String(c.id), label: c.name })),
      value: String(d?.customer_id ?? d?.customers?.find((c) => c.name.toLowerCase() === d.company.toLowerCase())?.id ?? '') }] });
  const newCustomer = () => { if (d) setSheet({ ...custSheet(t, null), title: t('New customer'), save: async (v) => { await post(`${url}/customer`, v); },
    fields: custSheet(t, null).fields.map((f) => ({ ...f, value: { name: d.company, contact_name: d.contact_name ?? '', phone: d.phone ?? '', email: d.email ?? '' }[f.name] ?? f.value } as (typeof f))) }); };
  const invoice = () => ask({ title: t('Issue invoice'), ok: t('Issue invoice'), done: 'Invoice issued', save: async (v) => { await post(`${qurl}/invoice`, v); },
    intro: `${t('The lines and prices of the quote go on the invoice. No warehouse stock moves.')} ${t(d?.zatca === 'real' ? CI_REAL : CI_TYPED)}`,
    fields: [{ name: 'date', label: t('Invoice date'), kind: 'date', value: today, required: true }, { name: 'due_date', label: t("Due date (empty: from the customer's days to pay)"), kind: 'date' }, ...(d?.zatca === 'real' ? [] : [{ name: 'einvoice_no', label: t('E-invoice number') }]), { name: 'notes', label: t('Notes'), value: `Quote ${q?.number}` }] });
  const sale = () => ask({ title: t('Record this order as a sale?'), ok: t('Record sale'), done: 'Sale recorded. Accounts will issue the invoice.', intro: t('The items and prices come from the quote. The stock goes down when accounts issue the invoice.'), save: async () => { await post(`${qurl}/sale`, {}); } });
  const share = async () => {
    if (!d || !q) return;
    setBusy(true);
    try {
      const html = quoteHtml(d, q, lang === 'ar', t, (x) => fmtDate(x), fmtDateTime(q.created_at).slice(0, 10));
      if (Platform.OS === 'web') await Print.printAsync({ html });
      else {
        const f = await Print.printToFileAsync({ html, width: 595, height: 842 });
        if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(f.uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' });
        else Alert.alert(t('Sharing is not available on this device.'));
      }
    } catch (e) { Alert.alert(t('Not printed'), t((e as Error).message)); } finally { setBusy(false); }
  };
  const fact = (label: string, value: string | null | undefined, onPress?: () => void) => (value ? <View style={{ gap: 2 }}><T size="xs" muted>{t(label)}</T>{onPress ? <Button small kind="plain" label={value} onPress={onPress} style={{ alignSelf: 'flex-start' }} /> : <T style={START}>{value}</T>}</View> : null);
  const qn = q ? quoteNote(q, d!.customer_id, d!.can) : null, older = d ? d.quotes.filter((x) => x !== q) : [];
  return (
    <Screen>
      <TopBar title={d?.company ?? t('Company Sales')} icon="paper-plane" onBack={back} />
      <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 60 }]} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        {r.isPending ? <Loading /> : r.isError || !d || !can ? <Failed error={r.error as Error} retry={() => { void r.refetch(); }} /> : <>
          <View style={os.row}><T weight="600" style={{ flex: 1 }}>{d.number}</T><Badge label={t(CB_STAGE[d.stage][0])} tone={CB_STAGE[d.stage][1]} /></View>
          {d.stage === 'LOST' ? <Note tone="bad">{`${t('Lost')}: ${d.lost_reason ?? ''}`}</Note> : null}
          {d.next_date ? <Card><NextDay l={d} />{d.next_step ? <T style={START}>{d.next_step}</T> : null}</Card> : null}
          <View style={[os.row, { flexWrap: 'wrap' }]}>
            {can.reopen ? <Button small icon="refresh" label={t('Open again')} onPress={reopen} /> : null}
            {can.quote ? <Button small kind={q ? 'plain' : 'primary'} icon="document-text-outline" label={t(q ? 'New quote' : 'Make a quote')} onPress={() => router.push({ pathname: '/company/quote', params: { id: String(d.id) } })} /> : null}
            {can.note ? <Button small kind="plain" icon="chatbubble-outline" label={t('Add a note')} onPress={note} /> : null}
            {can.edit ? <Button small kind="plain" icon="create-outline" label={t('Edit')} onPress={edit} /> : null}
            {can.lose ? <Button small kind="plain" icon="close-outline" label={t('Close as lost')} onPress={lose} /> : null}
          </View>
          <Card>
            {fact('What they need', d.wants)}{fact('Contact person', d.contact_name)}
            {fact('Phone', d.phone, () => { void Linking.openURL(`tel:${d.phone!.replace(/[^+\d]/g, '')}`); })}{fact('Email', d.email, () => { void Linking.openURL(`mailto:${d.email}`); })}
            {fact('Expected value before VAT (SAR)', d.value_h == null ? null : sar(d.value_h))}{fact('How they reached us', d.source)}{fact('Who follows up', d.owner_active === 0 ? `${d.owner_name} (${t('Account switched off')})` : d.owner_name)}{fact('Customer', d.customer_name)}
          </Card>
          {q && qn ? <Card title={t('The quote')} right={<Badge label={t(CB_QUOTE[q.status][0])} tone={CB_QUOTE[q.status][1]} />}>
            <Note tone={qn.tone}>{t(qn.phrase)}</Note>
            <View style={[os.row, { flexWrap: 'wrap' }]}>
              {can.decide ? <Button small icon="checkmark" label={t('Approve price')} onPress={approve} /> : null}
              {can.decide ? <Button small kind="plain" icon="close-outline" label={t('Reject price')} onPress={reject} /> : null}
              {['READY', 'SENT', 'ACCEPTED'].includes(q.status) ? <Button small kind="plain" icon="share-outline" label={t('Share as PDF')} busy={busy} onPress={() => { void share(); }} /> : null}
              {can.send ? <Button small icon="paper-plane-outline" label={t('Given to the company')} onPress={sent} /> : null}
              {can.accept ? <Button small kind={can.send ? 'plain' : 'primary'} icon="checkmark" label={t('The company accepted')} onPress={accept} /> : null}
              {can.unaccept ? <Button small kind="plain" icon="arrow-undo-outline" label={t('Take back the answer')} onPress={unaccept} /> : null}
              {can.customer ? <Button small kind={d.customer_id ? 'plain' : 'primary'} icon="business-outline" label={t(d.customer_id ? 'Choose another customer' : 'Choose the customer')} onPress={customer} /> : null}
              {can.customer ? <Button small kind="plain" icon="add" label={t('New customer')} onPress={newCustomer} /> : null}
              {can.invoice ? <Button small icon="document-text-outline" label={t('Issue invoice')} onPress={invoice} /> : null}
              {can.sale ? <Button small icon="pricetag-outline" label={t('Record sale')} onPress={sale} /> : null}
              {can.open_invoice ? <Button small kind="plain" icon="document-text-outline" label={t('Open invoice')} onPress={() => router.push({ pathname: '/books/cust-invoice/[id]', params: { id: String(q.invoice_id) } })} /> : null}
              {can.open_sale ? <Button small kind="plain" icon="pricetag-outline" label={t('Open sale')} onPress={() => router.push({ pathname: '/direct/[id]', params: { id: String(q.sale_id) } })} /> : null}
            </View>
            <T weight="700" style={START}>{q.number}</T>
            {fact('Kind', t(CB_KIND[q.kind]))}
            {q.warehouse_code ? <View style={{ alignSelf: 'flex-start' }}><SourceTag code={q.warehouse_code} /></View> : null}
            {fact('Branch', q.branch_name)}{fact('Day of the order', q.for_date && fmtDate(q.for_date))}{q.expired ? <View style={{ gap: 2 }}><T size="xs" muted>{t('Valid until')}</T><T weight="600" color={color.bad} style={START}>{fmtDate(q.valid_until)}</T></View> : fact('Valid until', fmtDate(q.valid_until))}{fact('Why this price?', q.price_reason)}{fact('The CFO’s note', q.decision_note)}{fact('Note for the company', q.note)}
            <QuoteLines q={q} />
            <T size="xs" muted>{`${t('Made by')} ${q.created_by_name} · ${fmtDateTime(q.created_at)}`}</T>
          </Card> : <Card title={t('The quote')}><Empty icon="document-text-outline" text={t('No quote yet.')} /></Card>}
          {older.length ? <Card title={t('Earlier quotes')}>{older.map((x) => (
            <View key={x.id} style={{ gap: space.sm }}>
              <Pressable onPress={() => setOld(old === x.id ? 0 : x.id)} accessibilityRole="button" accessibilityState={{ expanded: old === x.id }} style={os.line}>
                <T weight="600" style={{ flex: 1 }}>{x.number}</T><Badge label={t(CB_QUOTE[x.status][0])} tone={CB_QUOTE[x.status][1]} /><T>{sar(x.subtotal_h)}</T><Ionicons name={old === x.id ? 'chevron-up' : 'chevron-down'} size={16} color={color.ink3} />
              </Pressable>
              {old === x.id ? <QuoteLines q={x} /> : null}
            </View>
          ))}</Card> : null}
          <Card title={t('History')}>
            {d.notes.map((n) => <View key={n.id} style={{ gap: 2 }}><T size="xs" muted style={START}>{`${fmtDateTime(n.at)} · ${n.by_name}`}</T><T weight="600">{t(CB_NOTE[n.kind] ?? n.kind)}</T>{n.text ? <T style={START}>{n.text}</T> : null}</View>)}
            <View style={{ gap: 2 }}><T size="xs" muted style={START}>{d.created_by_name ? `${fmtDateTime(d.created_at)} · ${d.created_by_name}` : fmtDateTime(d.created_at)}</T><T weight="600">{t('Lead added')}</T></View>
          </Card>
        </>}
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void qc.invalidateQueries({ queryKey: ['company'] }); Alert.alert(t(msg)); }} />
    </Screen>
  );
}
