// "New sale" (the website's #/direct-sales/new): the customer, the items and the quantities. An empty price is the list
// price; any other price needs a reason and goes to the CFO first. ?from=<id> copies the lines of a stopped sale.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { useLeaveGuard } from '@/components/LeaveGuard';
import { ActionBar, Failed, os } from '@/components/OrdersUi';
import { Button, Card, Field, Loading, Note, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { sarIn } from '@/lib/buy-core';
import { readSale, type DsOptions, type DsSale, type LineProblem, type SaleDraft } from '@/lib/directsales-core';
import { sar } from '@/lib/me-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

let key = 1;
const blank = (): SaleDraft => ({ key: key++, item: '', qty: '', price: '' });
const PROBLEM: Partial<Record<NonNullable<LineProblem>, string>> = { over: 'More than can be sold', twice: 'The same item is listed twice — combine it into one line', price: 'Enter prices like 12.50' };

export default function DirectSaleNew() {
  const p = useLocalSearchParams<{ from?: string }>();
  const { t } = useSession();
  const qc = useQueryClient();
  const o = useQuery({ queryKey: ['direct', 'options'], queryFn: () => api<DsOptions>('GET', '/api/direct-sales/options'), gcTime: 0 });
  const from = useQuery({ queryKey: ['direct', 'sale', String(p.from)], queryFn: () => api<DsSale>('GET', `/api/direct-sales/${p.from}`), enabled: !!p.from });
  const [customer, setCustomer] = useState('');
  const [note, setNote] = useState('');
  const [reason, setReason] = useState('');
  const [lines, setLines] = useState<SaleDraft[]>([blank()]);
  const [started, setStarted] = useState(!p.from);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (started || !from.data) return;
    setCustomer(String(from.data.customer_id)); setNote(from.data.note ?? '');
    setLines(from.data.lines.map((l) => ({ key: key++, item: String(l.item_id), qty: String(l.quantity), price: sarIn(l.unit_price_h) })));
    setStarted(true);
  }, [started, from.data]);

  const items = o.data?.items ?? [];
  const r = readSale(lines, { items, vat_rate_bp: o.data?.vat_rate_bp ?? 1500 });
  const release = useLeaveGuard(touched && !busy, 'Leave without saving?', 'The sale you entered is not saved.');
  const setLine = (k: number, patch: Partial<SaleDraft>) => { setTouched(true); setLines((x) => x.map((y) => (y.key === k ? { ...y, ...patch } : y))); };
  const opts = items.map((i) => ({ value: String(i.id), label: `${i.item_code} ${i.item_name}`, sub: i.item_name_ar ?? undefined, group: i.category }));
  const ready = !r.bad && r.lines.length > 0 && !!customer && (!r.special || !!reason.trim());
  const save = async () => {
    setBusy(true);
    try {
      const d = await api<DsSale>('POST', '/api/direct-sales', { customer_id: Number(customer), note, price_reason: r.special ? reason : null, lines: r.lines });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await qc.invalidateQueries({ queryKey: ['direct'] });
      release();
      Alert.alert(t(d.status === 'READY' ? 'Sale recorded. Accounts will issue the invoice.' : 'Sent to the CFO to approve the price'));
      router.replace({ pathname: '/direct/[id]', params: { id: String(d.id) } });
    } catch (e) { Alert.alert(t('Not saved'), t((e as Error).message)); } finally { setBusy(false); }
  };
  const err = o.error ?? from.error;
  return (
    <Screen>
      <TopBar title={t('New sale')} icon="pricetag" onBack={() => (router.canGoBack() ? router.back() : router.replace('/direct'))} />
      {err ? <Failed error={err} retry={() => { void o.refetch(); if (p.from) void from.refetch(); }} /> : o.isPending || !started ? <Loading /> : (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 30 }]} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
            <T muted>{t('The stock goes down when accounts issue the invoice. Hand over the goods after that.')}</T>
            <Card>
              <Choose label={t('Customer')} value={customer} onChange={(v) => { setTouched(true); setCustomer(v); }} options={(o.data?.customers ?? []).map((c) => ({ value: String(c.id), label: c.name }))} placeholder={t('Choose…')} />
              <T size="xs" muted>{t('Not in the list? Ask accounts to add the customer.')}</T>
              <Field label={t('Note (optional)')} value={note} maxLength={300} onChangeText={(v) => { setTouched(true); setNote(v); }} />
            </Card>
            <Card title={t('What is sold')} right={<T size="xs" muted>{t('Prices before VAT')}</T>}>
              {lines.map((l, k) => {
                const it = items.find((i) => String(i.id) === l.item), st = r.state[k], why = st?.problem && (st.problem !== 'price' || l.price) ? PROBLEM[st.problem] : undefined;
                return (
                  <View key={l.key} style={s.line}>
                    <View style={[os.row, { alignItems: 'flex-end' }]}>
                      <View style={{ flex: 1 }}><Choose label={t('Item {n}', { n: k + 1 })} value={l.item} onChange={(v) => setLine(l.key, { item: v })} options={opts} placeholder={t('Choose an item')} /></View>
                      {lines.length > 1 ? <Pressable onPress={() => { setTouched(true); setLines((x) => x.filter((y) => y.key !== l.key)); }} hitSlop={8} style={{ paddingBottom: 12 }} accessibilityRole="button" accessibilityLabel={t('Remove')}><Ionicons name="trash-outline" size={20} color={color.ink3} /></Pressable> : null}
                    </View>
                    <View style={[os.row, { alignItems: 'flex-end' }]}>
                      <View style={{ flex: 1 }}><Field label={t('Quantity')} value={l.qty} keyboardType="number-pad" placeholder="0" onChangeText={(v) => setLine(l.key, { qty: v.replace(/[^\d]/g, '') })} /></View>
                      <View style={{ flex: 1 }}><Field label={t('Price SAR')} value={l.price} keyboardType="decimal-pad" placeholder={it?.price_h != null ? sarIn(it.price_h) : '0.00'} onChangeText={(v) => setLine(l.key, { price: v })} /></View>
                    </View>
                    {it ? (
                      <View style={os.row}>
                        <T size="xs" muted style={{ flex: 1 }}>{`${t('Can be sold')}: ${it.available} · ${it.price_h == null ? t('No list price') : `${t('List price')}: ${sar(it.price_h)}`}`}</T>
                        {st?.amount != null ? <T size="sm" weight="700">{sar(st.amount)}</T> : null}
                      </View>
                    ) : null}
                    {why ? <T size="xs" color={color.bad}>{t(why)}</T> : null}
                  </View>
                );
              })}
              <Button small kind="plain" icon="add" label={t('Add line')} onPress={() => setLines((x) => [...x, blank()])} style={{ alignSelf: 'flex-start' }} />
            </Card>
            {r.special ? (
              <Card>
                <Note tone="warn">{t('A price here is not the list price, so the CFO has to approve this sale first.')}</Note>
                <Field label={t('Why this price?')} value={reason} maxLength={300} onChangeText={(v) => { setTouched(true); setReason(v); }} />
              </Card>
            ) : null}
          </ScrollView>
          <ActionBar summary={r.bad ? <T size="sm" weight="600" color={color.bad}>{t('Complete or remove incomplete lines')}</T>
            : <T size="sm" weight="600">{`${t('Before VAT')} ${sar(r.sub)} · ${t('Total')} ${sar(r.total)}`}</T>}>
            <Button label={t(r.special ? 'Send to the CFO' : 'Record sale')} icon="checkmark" onPress={() => { void save(); }} busy={busy} disabled={!ready || busy} style={{ flex: 1 }} />
          </ActionBar>
        </KeyboardAvoidingView>
      )}
    </Screen>
  );
}
const s = StyleSheet.create({ line: { gap: space.xs, paddingBottom: space.md, borderBottomWidth: 1, borderBottomColor: color.line } });
