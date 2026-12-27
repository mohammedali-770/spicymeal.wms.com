// A customer invoice or credit note, native (the website's #/cust-invoices/:id): the lines, totals, what has been
// paid or credited and what is still owed. Shared as a printable page; when ZATCA accepts invoices from here, as the
// tax invoice, once it is accepted. Accounts write a credit note against an
// invoice; the CFO cancels one with nothing paid or credited on it.
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { AmtRow, custSheet } from '@/components/BooksUi';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { HtmlPreview } from '@/components/HtmlPreview';
import { Line } from '@/components/MaintRegUi';
import { Failed, os } from '@/components/OrdersUi';
import { Badge, Button, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api, API_URL, authHeaders } from '@/lib/api';
import { amt, arabic, custAddress, invoiceHtml, taxPage, ziState, type CustInvoice, type Customer } from '@/lib/books-core';
import { returnable, returnBody } from '@/lib/directsales-core';
import { fmtDate } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import { sar } from '@/lib/me-core';
import { shareHtml, sharePdf, shareText } from '@/lib/share-html';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function CustInvoiceScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, lang, user } = useSession();
  const today = user?.today ?? riyadhToday();
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const r = useQuery({ queryKey: ['books', 'ar', 'invoice', id], queryFn: () => api<CustInvoice>('GET', `/api/ar/invoices/${id}`) });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const i = r.data, sale = i?.sale;
  const credit = i?.kind === 'CREDIT';
  const acc = user?.role === 'ACCOUNTANT', z = i?.zatca, zs = i ? ziState(i, acc) : null, here = z?.mode === 'real' && !z.elsewhere; // here: its credit note goes to ZATCA from here too
  const words = (list: string[]) => list.map((w) => t(w)).join(lang === 'ar' ? '، ' : ', ');
  const [busy, setBusy] = useState('');
  const run = async (what: string, fn: () => Promise<void>) => { setBusy(what); try { await fn(); } catch (e) { Alert.alert(t('Something went wrong'), t((e as Error).message)); } finally { setBusy(''); } };
  const send = () => run('send', async () => { await api('POST', `/api/ar/invoices/${id}/zatca`); await r.refetch(); Alert.alert(t(z?.mode === 'real' ? 'Sent to ZATCA' : 'Sent to ZATCA’s test system')); });
  const xml = () => run('xml', async () => {
    let f: Response;
    try { f = await fetch(`${API_URL}/api/ar/invoices/${id}/zatca.xml`, { headers: authHeaders() }); } catch { throw new Error('Could not reach the server. Check the internet and try again.'); }
    if (!f.ok) throw new Error('Something went wrong');
    await shareText(await f.text(), `${i?.number ?? id}.xml`, 'application/xml', 'public.xml');
  });
  const details = () => run('cust', async () => { const c = (await api<Customer[]>('GET', '/api/ar/customers')).find((x) => x.id === i?.customer_id); if (c) setSheet(custSheet(t, c)); });
  const share = async () => { if (i && zs?.official && z?.html) return run('share', () => sharePdf(taxPage(i.number, z.html!), `${i.number}.pdf`)); if (i) try { await shareHtml(invoiceHtml(i, t, lang === 'ar'), `${i.number}.html`); } catch (e) { Alert.alert(t((e as Error).message)); } };
  return (
    <Screen>
      <TopBar title={i?.number ?? t('Invoice')} icon="document-text" onBack={() => (router.canGoBack() ? router.back() : router.replace({ pathname: '/books/customers', params: { tab: 'invoices' } }))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : i ? (
          <>
            <PageHead title={i.number} sub={`${t(credit ? 'Credit note' : 'Customer invoice')} · ${i.customer_name}`} icon="document-text" />
            <View style={[os.row, { flexWrap: 'wrap' }]}>
              {zs?.waits ? null : <Button small icon="share-outline" label={t(zs?.official ? 'Share as PDF' : 'Share or print')} busy={busy === 'share'} onPress={() => { void share(); }} />}
              <Button small kind="plain" icon="person-outline" label={t('Statement')} onPress={() => router.push({ pathname: '/books/customer/[id]', params: { id: String(i.customer_id) } })} />
              {i.can.return_goods && sale ? <Button small kind="plain" icon="cube-outline" label={t('Return goods')} onPress={() => setSheet({
                title: t('Return goods'), ok: t('Save credit note'), done: 'Goods back in stock',
                intro: t('The goods go back into stock and the customer owes less, at the price they were sold for. Record damaged goods as a write-off after that.'),
                fields: [...returnable(sale).map((l) => ({ name: `q${l.item_id}`, label: `${l.item_name} · ${t('Can be returned')}: ${l.quantity - l.returned}`, kind: 'number' as const, placeholder: '0' })),
                  { name: 'date', label: t('Date'), kind: 'date', required: true, value: today }, ...(here ? [] : [{ name: 'einvoice_no', label: t('E-invoice number'), required: z?.mode === 'real' }]), { name: 'reason', label: t('Why'), kind: 'long', required: true }],
                save: async (v) => {
                  const cn = await api<{ id: number }>('POST', `/api/ar/invoices/${i.id}/credit`, returnBody(sale, v));
                  router.push({ pathname: '/books/cust-invoice/[id]', params: { id: String(cn.id) } });
                },
              })} /> : null}
              {i.can.credit ? <Button small kind="plain" icon="return-down-back-outline" label={t('Credit note')} onPress={() => setSheet({
                title: t('Credit note'), ok: t('Save'), done: 'Saved', intro: `${t('Lowers what is owed on')} ${i.number} (${t('at most')} ${sar(i.creditable_h ?? i.open_h)}).${here ? ` ${t('15% VAT is added.')}` : ''}`,
                fields: [{ name: 'date', label: t('Date'), kind: 'date', required: true, value: today }, { name: 'description', label: t('Description'), required: true, value: t('Returned / discount') },
                  { name: 'quantity', label: t('Quantity'), kind: 'decimal', value: '1' }, { name: 'unit_price', label: t('Amount before VAT (SAR)'), kind: 'decimal', required: true },
                  ...(here ? [] : [{ name: 'vat_rate', label: t('VAT %'), kind: 'decimal' as const, value: String((i.lines[0]?.vat_rate_bp ?? 1500) / 100) }, { name: 'einvoice_no', label: t('E-invoice number'), required: z?.mode === 'real' }]), { name: 'reason', label: t('Why'), kind: 'long', required: true }],
                save: async (v) => {
                  const cn = await api<{ id: number }>('POST', `/api/ar/invoices/${i.id}/credit`, { date: v.date, reason: v.reason, einvoice_no: v.einvoice_no, lines: [{ description: v.description, quantity: v.quantity, unit_price: v.unit_price, vat_rate: here ? '15' : v.vat_rate }] });
                  router.push({ pathname: '/books/cust-invoice/[id]', params: { id: String(cn.id) } });
                },
              })} /> : null}
              {i.can.cancel ? <Button small kind="plain" icon="close-outline" label={t('Cancel')} onPress={() => setSheet({
                title: t('Cancel this invoice?'), ok: t('Cancel invoice'), danger: true, done: 'Cancelled', fields: [{ name: 'reason', label: t('Reason (required)'), kind: 'long', required: true }],
                save: async (v) => { await api('POST', `/api/ar/invoices/${i.id}/cancel`, v); },
              })} /> : null}
            </View>
            {zs?.note && z ? <>
              <Note tone={zs.note.tone}>{[zs.note.next ? `${t(zs.note.phrase)} ${t(zs.note.next)}` : t(zs.note.phrase), z.messages.join(' · '), z.missing ? `${t('Add to the customer:')} ${words(z.missing)}` : '', z.late && zs.waits ? `${t('ZATCA wants the tax invoice at the latest by')} ${fmtDate(z.last_day)}` : ''].filter(Boolean).join('\n')}</Note>
              <View style={[os.row, { flexWrap: 'wrap' }]}>
                {(z.missing || (z.status === 'REJECTED' && z.can_send)) && acc ? <Button small kind="plain" icon="create-outline" label={t('Change customer')} busy={busy === 'cust'} onPress={() => { void details(); }} /> : null}
                {z.can_send && acc ? <Button small kind="plain" icon="refresh" label={t(z.status ? 'Send again' : z.mode === 'real' ? 'Send to ZATCA' : 'Send to ZATCA’s test system')} busy={busy === 'send'} onPress={() => { void send(); }} /> : null}
                {z.status ? <Button small kind="plain" icon="share-outline" label={t('Share XML')} busy={busy === 'xml'} onPress={() => { void xml(); }} /> : null}
              </View>
            </> : null}
            {sale ? <Line title={sale.number} sub={t('Goods sold from stock:')} onPress={() => router.push({ pathname: '/direct/[id]', params: { id: String(sale.id) } })} /> : null}
            {i.status === 'CANCELLED' ? <Note tone="bad">{`${t('Cancelled')}: ${i.cancel_reason ?? ''}`}</Note> : null}
            <Card bodyStyle={{ gap: 4, alignItems: 'flex-start' }}>
              <T weight="600">{i.customer_name}</T>
              {i.customer?.vat_number ? <T size="sm">{`${t('VAT number')} ${i.customer.vat_number}`}</T> : null}
              {i.customer && custAddress(i.customer) ? <T size="sm" muted style={{ writingDirection: arabic(custAddress(i.customer)) ? 'rtl' : 'ltr' }}>{custAddress(i.customer)}</T> : null}
              <T size="sm" muted>{`${t('Date')} ${fmtDate(i.invoice_date)}`}</T>
              {credit ? <Line title={i.credit_of_number ?? ''} sub={t('Against invoice')} onPress={i.credit_of ? () => router.push({ pathname: '/books/cust-invoice/[id]', params: { id: String(i.credit_of) } }) : undefined} />
                : i.due_date ? <T size="sm" weight="600">{`${t('Due')} ${fmtDate(i.due_date)}`}</T> : null}
              {i.einvoice_no ? <T size="sm" muted>{`${t('E-invoice number')} ${i.einvoice_no}`}</T> : null}
              {i.branch_name ? <T size="sm" muted>{`${t('Branch')} ${i.branch_name}`}</T> : null}
            </Card>
            <Card bodyStyle={{ gap: space.sm }}>
              {i.lines.map((l, k) => (
                <View key={k} style={{ gap: 2, paddingBottom: space.sm, borderBottomWidth: 1, borderBottomColor: color.line }}>
                  <View style={os.row}><T weight="600" style={{ flex: 1 }}>{l.description}</T><T weight="700">{amt(l.amount_h)}</T></View>
                  <T size="sm" muted>{`${l.quantity} × ${sar(l.unit_price_h)} · ${t('VAT')} ${l.vat_rate_bp / 100}% ${sar(l.vat_h)}`}</T>
                </View>
              ))}
              <AmtRow label={t('Before VAT')} values={[i.subtotal_h]} />
              <AmtRow label={t('VAT')} values={[i.vat_h]} />
              <AmtRow label={t('Total')} values={[i.total_h]} bold />
            </Card>
            {i.notes ? <Card><T size="sm">{i.notes}</T></Card> : null}
            {credit ? null : (
              <Card title={t('Paid and credited')} bodyStyle={{ paddingVertical: i.receipts.length || i.credits.length ? 0 : undefined }}>
                {i.receipts.map((x) => <Line key={`r${x.id}`} dim={x.status === 'CANCELLED'} title={`${t('Money received')} · ${x.number}`} sub={`${fmtDate(x.receipt_date)}${x.status === 'CANCELLED' ? ` · ${t('Cancelled')}` : ''}`} right={<T weight="600">{amt(x.amount_h)}</T>} />)}
                {i.credits.map((x) => <Line key={`c${x.id}`} dim={x.status === 'CANCELLED'} title={`${t('Credit note')} · ${x.number}`} sub={`${fmtDate(x.invoice_date)}${x.status === 'CANCELLED' ? ` · ${t('Cancelled')}` : ''}`} right={<T weight="600">{amt(x.total_h)}</T>}
                  onPress={() => router.push({ pathname: '/books/cust-invoice/[id]', params: { id: String(x.id) } })} />)}
                <View style={{ paddingVertical: space.sm }}><AmtRow label={t('Still owed')} values={[i.open_h]} bold /></View>
              </Card>
            )}
            {i.status === 'CANCELLED' ? <Badge label={t('Cancelled')} tone="plain" /> : null}
            {z?.html ? <Card title={t(zs?.official ? (credit ? 'Credit note' : 'Tax invoice') : credit ? 'How the credit note will look' : 'How the tax invoice will look')} bodyStyle={{ height: 520, padding: 0, overflow: 'hidden' }}><HtmlPreview html={taxPage(i.number, z.html)} /></Card> : null}
            {here || zs?.official ? null : <T size="xs" muted>{t("The official e-invoice (ZATCA) comes from the e-invoicing system; this is the company's record of it.")}</T>}
          </>
        ) : null}
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void r.refetch(); Alert.alert(t(msg)); }} />
    </Screen>
  );
}
