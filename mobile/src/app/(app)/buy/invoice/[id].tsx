// One supplier invoice (the website's #/invoices/:id): what arrived, the invoice number and unit prices, the
// comparison with the purchase order, and the accountant's Save / Save & mark as checked / Remove check.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { InvBadge } from '@/components/BuyUi';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { openScreen } from '@/components/Launcher';
import { ActionBar, Failed, ItemName, os } from '@/components/OrdersUi';
import { Badge, Button, Card, Field, Loading, Note, Screen, SourceTag, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { farFromCost, invState, PO_ISSUE, parseSar, readInvoice, sarIn, type Invoice } from '@/lib/buy-core';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { sar } from '@/lib/stock-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

export default function InvoiceDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, user } = useSession();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['invoices', 'one', id], queryFn: () => api<Invoice>('GET', '/api/finance/invoices/' + id) });
  const r = q.data;
  const acc = user?.role === 'ACCOUNTANT';
  const editable = !!r && acc && !r.matched_at && !r.request_status;
  const [no, setNo] = useState('');
  const [prices, setPrices] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState('');
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  useEffect(() => { if (r) { setNo(r.invoice_no ?? ''); setPrices(Object.fromEntries(r.lines.map((l) => [l.item_id, sarIn(l.unit_cost_h)]))); } }, [r]);
  const read = r ? readInvoice(r.lines, prices) : { bad: 0, total: 0 };
  const dirty = editable && (no.trim() !== (r?.invoice_no ?? '') || r!.lines.some((l) => (prices[l.item_id] ?? '').trim() !== sarIn(l.unit_cost_h)));
  const leave = () => {
    const go = () => (router.canGoBack() ? router.back() : router.replace('/buy/invoices'));
    if (!dirty) return go();
    Alert.alert(t('Leave without saving?'), t('The invoice number and prices you entered are not saved.'), [{ text: t('Stay'), style: 'cancel' }, { text: t('Leave'), style: 'destructive', onPress: go }]);
  };

  const save = async () => {
    if (read.bad) throw new Error('Use numbers like 12.50 for prices');
    await api('PUT', '/api/finance/invoices/' + id, { invoice_no: no, lines: r!.lines.map((l) => ({ item_id: l.item_id, unit_price: (prices[l.item_id] ?? '').trim() })) });
  };
  const done = async (msg: string) => {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    await qc.invalidateQueries({ queryKey: ['invoices'] });
    Alert.alert(t(msg));
  };
  const doSave = async () => { setBusy('save'); try { await save(); await done('Saved'); } catch (e) { Alert.alert(t('Not saved'), t((e as Error).message)); } finally { setBusy(''); } };
  const uncheck = async () => { setBusy('un'); try { await api('POST', `/api/finance/invoices/${id}/check`, { matched: false }); await done('Check removed'); } catch (e) { Alert.alert(t('Not saved'), t((e as Error).message)); } finally { setBusy(''); } };
  const check = () => {
    const diff = !!r?.po_match?.issues;
    setSheet({
      title: t('Mark invoice as checked'), ok: t('Mark as checked'), done: 'Invoice checked',
      intro: t(diff ? 'This invoice differs from the purchase order. Say why it is accepted.' : 'Confirm the supplier invoice matches the quantities received and the prices entered.'),
      fields: [{ name: 'note', label: t(diff ? 'Why is it accepted? (required)' : 'Note (optional)'), kind: 'long', required: diff }],
      save: async (v) => { await save(); await api('POST', `/api/finance/invoices/${id}/check`, { matched: true, note: v.note ?? '' }); await qc.invalidateQueries({ queryKey: ['invoices'] }); },
    });
  };

  return (
    <Screen>
      <TopBar title={r ? t('Receipt #{n}', { n: r.id }) : t('Supplier invoice')} icon="document-text" onBack={leave} />
      {q.isPending ? <Loading /> : q.isError ? <Failed error={q.error} retry={() => { void q.refetch(); }} /> : r ? (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 30 }]} keyboardShouldPersistTaps="handled"
            refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }} tintColor={color.accent} />}>
            <View style={os.row}>
              <View style={{ flex: 1, gap: 2 }}>
                <T size="lg" weight="700">{r.supplier_name}</T>
                <T size="sm" muted>{fmtDate(r.received_date) + ' · ' + t('received by {name}', { name: r.received_by_name })}</T>
              </View>
              <SourceTag code={r.source_code} />
            </View>
            <Card>
              <View style={os.row}><T size="sm" muted style={{ flex: 1 }}>{t('Status')}</T><InvBadge state={invState(r)} /></View>
              {editable ? <Field label={t('Invoice no.')} value={no} onChangeText={setNo} placeholder={t('Supplier invoice number')} autoCorrect={false} />
                : <View style={os.row}><T size="sm" muted style={{ flex: 1 }}>{t('Invoice no.')}</T><T weight="600">{r.invoice_no ?? '—'}</T></View>}
              <View style={os.row}><T size="sm" muted style={{ flex: 1 }}>{t('Amount (SAR)')}</T><T size="lg" weight="700">{sar(editable ? read.total : r.total_h)}</T></View>
              {r.request_number ? <View style={os.row}><T size="sm" muted style={{ flex: 1 }}>{t('Payment request')}</T>
                <Pressable onPress={() => openScreen('#/requests/' + r.request_id, user?.role)} accessibilityRole="link"><T weight="600" color={color.accent}>{r.request_number}</T></Pressable></View> : null}
              {r.matched_at ? <T size="sm" muted>{t('Checked by {name} · {at}', { name: r.matched_by_name ?? '', at: fmtDateTime(r.matched_at) }) + (r.match_note ? ' — ' + r.match_note : '')}</T> : null}
            </Card>
            {r.notes ? <Note tone="gold">{t('Receiving note: {note}', { note: r.notes })}</Note> : null}
            {r.no_po_reason ? <Note tone="warn">{t('Received without a purchase order.') + ' ' + t('Reason') + ': ' + r.no_po_reason}</Note> : null}
            {r.po_match ? (
              <Card title={t('Compared with purchase order {n}', { n: r.po_match.po_number })}
                right={r.po_match.issues ? <Badge tone="bad" label={t('{n} difference(s)', { n: r.po_match.issues })} /> : <Badge tone="ok" label={t('Matches the order')} />}>
                {r.po_match.extra_cost_h ? <T size="sm" weight="600" color={color.bad}>{t('SAR {v} more than ordered', { v: sar(r.po_match.extra_cost_h) })}</T> : null}
                {r.po_match.lines.map((l) => (
                  <View key={l.item_id} style={{ gap: 2, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: color.line }}>
                    <T weight="600" numberOfLines={1}>{l.item_code + ' ' + l.item_name}</T>
                    <T size="xs" muted>{[
                      t('Ordered {n}', { n: l.ordered ?? '—' }), t('Delivered so far {n}', { n: l.received_total }),
                      t('Order price {v}', { v: sar(l.po_price_h) }), t('Invoice price {v}', { v: sar(l.invoice_price_h) }),
                    ].join(' · ')}</T>
                    {l.issues.map((i) => <T key={i} size="sm" weight="600" color={color.bad}>{t(PO_ISSUE[i] ?? i)}</T>)}
                  </View>
                ))}
                <Button small kind="plain" label={t('Open the purchase order')} onPress={() => router.push({ pathname: '/buy/po/[id]', params: { id: String(r.po_match!.po_id) } })} style={{ alignSelf: 'flex-start' }} />
              </Card>
            ) : null}
            <Card title={t('Items')}>
              {r.lines.map((l) => {
                const v = editable ? parseSar(prices[l.item_id] ?? '') : l.unit_cost_h;
                const price = v == null || Number.isNaN(v) ? null : v;
                return (
                  <View key={l.item_id} style={{ gap: 6, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: color.line }}>
                    <View style={os.row}>
                      <ItemName name={l.item_name} ar={l.item_name_ar} code={l.item_code} />
                      <T weight="700">{price == null ? '—' : sar(price * l.quantity)}</T>
                    </View>
                    <View style={[os.row, { alignItems: 'flex-end' }]}>
                      <T size="sm" style={{ flex: 1 }}>{t('Received {n}', { n: l.quantity }) + (l.unit ? ' ' + l.unit : '')}</T>
                      {editable ? <View style={{ width: 120 }}><Field label={t('Unit price')} value={prices[l.item_id] ?? ''} keyboardType="decimal-pad" placeholder="0.00"
                        onChangeText={(x) => setPrices((o) => ({ ...o, [l.item_id]: x }))} /></View>
                        : <T size="sm" weight="600" color={l.unit_cost_h == null ? color.bad : color.ink}>{l.unit_cost_h == null ? t('no price') : '× ' + sar(l.unit_cost_h)}</T>}
                    </View>
                    <T size="xs" color={farFromCost(price, l.standard_cost_h) ? color.bad : color.ink3}>{t('Cost price {v}', { v: sar(l.standard_cost_h) }) + (farFromCost(price, l.standard_cost_h) ? ' · ' + t('more than 5% from the cost price') : '')}</T>
                  </View>
                );
              })}
            </Card>
          </ScrollView>
          {acc ? (
            <ActionBar summary={<T size="sm" weight="600" color={read.bad ? color.bad : color.ink2}>{read.bad ? t('Use numbers like 12.50 for prices')
              : r.request_status ? t(r.request_status === 'PAID' ? 'In {n} — paid' : 'In {n} — cancel or reject that request to change it', { n: r.request_number ?? '' })
                : r.matched_at ? t('Checked. Remove the check to edit.') : t('Enter the invoice number and every unit price, save, then mark as checked.')}</T>}>
              {editable ? <>
                <Button kind="plain" label={t('Save')} onPress={() => { void doSave(); }} busy={busy === 'save'} disabled={!!read.bad} />
                <Button label={t('Save & mark as checked')} onPress={check} disabled={!!read.bad} style={{ flex: 1 }} />
              </> : r.matched_at && !r.request_status ? <>
                <Button kind="plain" label={t('Remove check')} onPress={() => { void uncheck(); }} busy={busy === 'un'} />
                <Button label={t('Add to payment request')} onPress={() => openScreen('#/requests/new?supplier_id=' + r.supplier_id, user?.role)} style={{ flex: 1 }} />
              </> : null}
            </ActionBar>
          ) : null}
        </KeyboardAvoidingView>
      ) : null}
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void done(msg); }} />
    </Screen>
  );
}
