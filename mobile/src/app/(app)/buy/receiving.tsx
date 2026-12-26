// "Supplier Receiving" (the website's #/supplier; "Purchases" for the factory): goods that arrived without a purchase
// order. Stock goes up when it is confirmed. Recent receipts underneath.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { InLineEdit, SupplierPick, useSendReceipt } from '@/components/BuyUi';
import { DateTimeField } from '@/components/DateTimeField';
import { ActionBar, Failed, os } from '@/components/OrdersUi';
import { Button, Card, Field, Loading, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { isFactory, readInLines, receiptTotal, type InLine, type Receipt } from '@/lib/buy-core';
import { fmtDate } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import type { Item } from '@/lib/orders-core';
import { sar } from '@/lib/stock-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

let key = 1;
const blank = (): InLine => ({ key: key++, item: '', qty: '', price: '', expiry: '', lot: '', kg: '' });

export default function SupplierReceiving() {
  const { t, user } = useSession();
  const qc = useQueryClient();
  const today = user?.today ?? riyadhToday();
  const fac = isFactory(user);
  const items = useQuery({ queryKey: ['items', 'own'], queryFn: () => api<Item[]>('GET', '/api/items'), staleTime: 10 * 60e3 });
  const sups = useQuery({ queryKey: ['suppliers'], queryFn: () => api<{ id: number; supplier_name: string }[]>('GET', '/api/suppliers'), staleTime: 10 * 60e3 });
  const recent = useQuery({ queryKey: ['supplier-receipts'], queryFn: () => api<Receipt[]>('GET', '/api/supplier-receipts') });
  const [supplier, setSupplier] = useState('');
  const [date, setDate] = useState(today);
  const [inv, setInv] = useState('');
  const [note, setNote] = useState('');
  const [why, setWhy] = useState('');
  const [lines, setLines] = useState<InLine[]>([blank()]);
  const [busy, setBusy] = useState(false);
  const [send, dupSheet] = useSendReceipt();
  const dirty = !!supplier.trim() || !!inv.trim() || !!note.trim() || !!why.trim() || lines.some((l) => l.item || l.qty || l.price || l.expiry || l.lot || l.kg);
  const leave = () => {
    const go = () => (router.canGoBack() ? router.back() : router.replace('/'));
    if (!dirty) return go();
    Alert.alert(t('Leave without saving?'), t('The delivery you entered is not saved.'), [{ text: t('Stay'), style: 'cancel' }, { text: t('Leave'), style: 'destructive', onPress: go }]);
  };
  const r = readInLines(lines);
  const opts = (items.data ?? []).map((i) => ({ value: String(i.id), label: `${i.item_code} ${i.item_name}`, sub: i.item_name_ar ?? undefined, group: i.category }));
  const byId = new Map((items.data ?? []).map((i) => [String(i.id), i]));

  const confirm = () => Alert.alert(t(fac ? 'Confirm purchase from {s}?' : 'Confirm receipt from {s}?', { s: supplier.trim() }),
    r.lines.map((l) => { const i = byId.get(String(l.item_id)); return `${i?.item_code} ${i?.item_name}: +${l.quantity}${l.unit_price ? ' × ' + l.unit_price : ''}`; }).join('\n'), [
      { text: t('Cancel'), style: 'cancel' },
      { text: t('Confirm & add to stock'), onPress: async () => {
        setBusy(true);
        try {
          await send('/api/supplier-receipts', { supplier_name: supplier.trim(), date, notes: note, invoice_no: inv, no_po_reason: why, lines: r.lines }, () => {
            void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            setLines([blank()]); setInv(''); setNote(''); setWhy('');
            void qc.invalidateQueries({ queryKey: ['supplier-receipts'] }); void qc.invalidateQueries({ queryKey: ['inventory'] });
            Alert.alert(t('Receipt recorded — stock increased'));
          });
        } catch (e) { Alert.alert(t('Not saved'), t((e as Error).message)); } finally { setBusy(false); }
      } },
    ]);

  return (
    <Screen>
      <TopBar title={t(fac ? 'Purchases' : 'Supplier Receiving')} icon="file-tray-full" onBack={leave} />
      {items.isPending || sups.isPending ? <Loading /> : items.isError || sups.isError ? <Failed error={(items.error ?? sups.error)!} retry={() => { void items.refetch(); void sups.refetch(); }} /> : (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 30 }]} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
            <T muted>{t(fac ? 'Record raw chicken and other goods bought — stock increases on confirm' : 'Record goods received — stock increases on confirm')}</T>
            <Card>
              <SupplierPick value={supplier} onChange={setSupplier} suppliers={sups.data ?? []} />
              <View style={[os.row, { alignItems: 'center' }]}><T size="sm" weight="500" color={color.ink2}>{t('Date received')}</T><DateTimeField mode="date" label={t('Date received')} value={date} onChange={(v) => v && setDate(v > today ? today : v)} /></View>
              <Field label={t('Supplier invoice no.')} value={inv} onChangeText={setInv} placeholder={t('If you have it')} autoCorrect={false} />
            </Card>
            <Card title={t('Items')}>
              {lines.map((l) => (
                <InLineEdit key={l.key} line={l} items={opts} kg={fac}
                  onChange={(n) => setLines((x) => x.map((y) => (y.key === l.key ? n : y)))}
                  onRemove={lines.length > 1 ? () => setLines((x) => x.filter((y) => y.key !== l.key)) : undefined} />
              ))}
              <Button small kind="plain" icon="add" label={t('Add line')} onPress={() => setLines((x) => [...x, blank()])} style={{ alignSelf: 'flex-start' }} />
              <Field label={t('Note (optional)')} value={note} onChangeText={setNote} placeholder={t('Delivery note number, remarks')} />
              <Field label={t('Why is there no purchase order?')} value={why} onChangeText={setWhy} maxLength={300} placeholder={t('e.g. Urgent, bought the same day')} />
              <T size="xs" muted>{t('The CFO is told each time goods arrive without a purchase order. If there is one, use Receive delivery on that order.')}</T>
            </Card>
            <Card title={t('Recent receipts')}>
              {(recent.data ?? []).map((x) => {
                const tot = receiptTotal(x);
                return (
                  <View key={x.id} style={{ gap: 3, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: color.line }}>
                    <View style={os.row}>
                      <T weight="700" style={{ flex: 1 }}>{x.supplier_name}</T>
                      <T weight="700">{tot == null ? '—' : 'SAR ' + sar(tot)}</T>
                    </View>
                    {x.lines.map((l, k) => <T key={k} size="sm">{`${l.item_code} ${l.item_name} — ${l.quantity}${l.unit_cost_h != null ? ' × ' + sar(l.unit_cost_h) : ''}`}</T>)}
                    <T size="xs" muted>{[fmtDate(x.received_date), x.invoice_no ? t('Invoice {n}', { n: x.invoice_no }) : null, x.notes, x.received_by_name].filter(Boolean).join(' · ')}</T>
                    {x.no_po_reason ? <T size="xs" muted>{t('No purchase order:') + ' ' + x.no_po_reason}</T> : null}
                  </View>
                );
              })}
              {recent.data && !recent.data.length ? <T muted>{t('No receipts yet.')}</T> : null}
            </Card>
          </ScrollView>
          <ActionBar summary={r.bad ? <T size="sm" weight="600" color={color.bad}>{t('Complete or remove incomplete lines')}</T>
            : r.lines.length && supplier.trim() && !why.trim() ? <T size="sm" weight="600" color={color.bad}>{t('Say why there is no purchase order')}</T>
            : <T size="sm" weight="600">{t('{n} line(s) · {m} units', { n: r.lines.length, m: r.units })}</T>}>
            <Button label={t('Confirm receipt')} onPress={confirm} busy={busy} disabled={!!r.bad || !r.lines.length || !supplier.trim() || !why.trim()} style={{ flex: 1 }} />
          </ActionBar>
        </KeyboardAvoidingView>
      )}
      {dupSheet}
    </Screen>
  );
}
