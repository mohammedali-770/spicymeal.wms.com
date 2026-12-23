// "New purchase order" / "Edit" a draft (the website's #/po/new and #/po/:id/edit): supplier, expected delivery,
// items with quantity and price, then Save draft or Place order. Above the approval limit the administrator approves.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SupplierPick } from '@/components/BuyUi';
import { Choose } from '@/components/Choose';
import { DateTimeField } from '@/components/DateTimeField';
import { ActionBar, Failed, os } from '@/components/OrdersUi';
import { Button, Card, Field, Loading, Note, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { parseSar, readPoLines, sarIn, type Hints, type Po, type PoDraftLine, type Suggestions } from '@/lib/buy-core';
import { riyadhToday } from '@/lib/inbox-core';
import { poFromQuote, type Quote } from '@/lib/quotes-core';
import { sar } from '@/lib/stock-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

let key = 1;
const blank = (): PoDraftLine => ({ key: key++, item: '', qty: '', price: '' });

export default function POEditor() {
  const p = useLocalSearchParams<{ id?: string; suggest?: string; quote?: string }>();
  const { t, user } = useSession();
  const qc = useQueryClient();
  const today = user?.today ?? riyadhToday();
  const hints = useQuery({ queryKey: ['po', 'hints'], queryFn: () => api<Hints>('GET', '/api/po/hints') });
  const po = useQuery({ queryKey: ['po', 'one', p.id], queryFn: () => api<Po>('GET', '/api/po/' + p.id), enabled: !!p.id });
  const sug = useQuery({ queryKey: ['po', 'suggestions'], queryFn: () => api<Suggestions>('GET', '/api/po/suggestions'), enabled: p.suggest !== undefined && !p.id });
  // From a quotation: the supplier and the quoted prices fill the order.
  const quote = useQuery({ queryKey: ['quotes', 'one', p.quote], queryFn: () => api<Quote>('GET', '/api/quotes/' + Number(p.quote)), enabled: !!p.quote && !p.id });
  const [supplier, setSupplier] = useState('');
  const [expected, setExpected] = useState('');
  const [note, setNote] = useState('');
  const [lines, setLines] = useState<PoDraftLine[]>([blank()]);
  const [busy, setBusy] = useState('');
  const [started, setStarted] = useState(false);
  // What the form held when it opened, to ask before leaving with unsaved changes.
  const snap = () => JSON.stringify([supplier.trim(), expected, note.trim(), lines.map((l) => [l.item, l.qty, l.price]).filter((l) => l.some(Boolean))]);
  const base = useRef<string | null>(null);
  useEffect(() => { if (base.current === null && (started || (!p.id && p.suggest === undefined && !p.quote))) base.current = snap(); }); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = base.current !== null && base.current !== snap();
  const leave = () => {
    const go = () => (router.canGoBack() ? router.back() : router.replace('/buy'));
    if (!dirty) return go();
    Alert.alert(t('Leave without saving?'), t('The order you entered is not saved.'), [{ text: t('Stay'), style: 'cancel' }, { text: t('Leave'), style: 'destructive', onPress: go }]);
  };

  // Start from the draft being edited, or from a suggested order.
  useEffect(() => {
    if (started) return;
    if (p.id && po.data) {
      if (po.data.status !== 'DRAFT') { router.replace({ pathname: '/buy/po/[id]', params: { id: p.id } }); return; }
      setSupplier(po.data.supplier_name); setExpected(po.data.expected_date ?? ''); setNote(po.data.notes ?? '');
      setLines(po.data.lines.map((l) => ({ key: key++, item: String(l.item_id), qty: String(l.quantity), price: sarIn(l.unit_price_h) })));
      setStarted(true);
    } else if (!p.id && p.quote && quote.data) {
      setSupplier(quote.data.supplier_name);
      setLines(poFromQuote(quote.data).map((l) => ({ key: key++, item: l.item, qty: l.qty, price: sarIn(l.price_h) })));
      setStarted(true);
    } else if (!p.id && p.suggest !== undefined && sug.data) {
      const g = sug.data.groups.find((x) => (x.supplier_id ?? 0) === Number(p.suggest));
      if (g) { setSupplier(g.supplier_name ?? ''); setLines(g.lines.map((l) => ({ key: key++, item: String(l.item_id), qty: String(l.suggested), price: sarIn(l.price_h) }))); }
      setStarted(true);
    }
  }, [p.id, p.suggest, p.quote, po.data, sug.data, quote.data, started]);

  const h = hints.data;
  const byId = new Map((h?.items ?? []).map((i) => [String(i.id), i]));
  const opts = (h?.items ?? []).map((i) => ({ value: String(i.id), label: `${i.item_code} ${i.item_name}`, sub: i.item_name_ar ?? undefined, group: i.category }));
  const r = readPoLines(lines);
  const limit = h?.settings.approval_limit_h ?? 0;
  const over = r.total > limit;
  const setLine = (k: number, patch: Partial<PoDraftLine>) => setLines((x) => x.map((y) => {
    if (y.key !== k) return y;
    const n = { ...y, ...patch };
    // a newly chosen item gets its last purchase price (or cost price) as a starting point
    if (patch.item && patch.item !== y.item && !y.price.trim()) { const it = byId.get(patch.item); n.price = sarIn(it?.last_price_h ?? it?.cost_h); }
    return n;
  }));

  const send = async (place: boolean) => {
    setBusy(place ? 'place' : 'save');
    try {
      const body = { supplier_name: supplier.trim(), expected_date: expected || null, notes: note, place, quote_id: p.quote && !p.id ? Number(p.quote) : undefined, lines: r.lines };
      const saved = await api<{ id: number; number: string; status: string }>(p.id ? 'PUT' : 'POST', p.id ? '/api/po/' + p.id : '/api/po', body);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await qc.invalidateQueries({ queryKey: ['po'] });
      if (p.quote) await qc.invalidateQueries({ queryKey: ['quotes'] }); // the quotation is now ordered
      Alert.alert(!place ? t('Draft saved') : saved.status === 'PENDING_APPROVAL' ? t('{n} sent for approval', { n: saved.number }) : t('{n} approved — send it to the supplier', { n: saved.number }));
      router.replace({ pathname: '/buy/po/[id]', params: { id: String(saved.id) } });
    } catch (e) { Alert.alert(t('Not saved'), t((e as Error).message)); } finally { setBusy(''); }
  };
  const place = () => Alert.alert(t('Place this order with {s}?', { s: supplier.trim() }),
    t('Total SAR {v}.', { v: sar(r.total) }) + ' ' + t(over ? 'It goes to the administrator for approval first.' : 'It is approved straight away and ready to send to the supplier.'),
    [{ text: t('Cancel'), style: 'cancel' }, { text: t('Place order'), onPress: () => { void send(true); } }]);

  const loading = hints.isPending || (!!p.id && po.isPending) || (p.suggest !== undefined && !p.id && sug.isPending) || (!!p.quote && !p.id && quote.isPending);
  const err = hints.error ?? po.error ?? sug.error ?? quote.error;
  const ok = !r.bad && r.lines.length > 0 && !!supplier.trim();
  return (
    <Screen>
      <TopBar title={p.id && po.data ? t('Edit {n}', { n: po.data.number }) : t('New purchase order')} icon="document-text" onBack={leave} />
      {err ? <Failed error={err} retry={() => { void hints.refetch(); if (p.id) void po.refetch(); }} /> : loading || !h ? <Loading /> : (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 30 }]} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
            <T muted>{t('What you want the supplier to deliver')}</T>
            {quote.data && !p.id ? <Note>{t('Filled in from quotation {n}. Check the quantities before you place the order.', { n: quote.data.number })}</Note> : null}
            <Card>
              <SupplierPick value={supplier} onChange={setSupplier} suppliers={h.suppliers} />
              <View style={[os.row, { alignItems: 'center' }]}>
                <T size="sm" weight="500" color={color.ink2}>{t('Expected delivery')}</T>
                <DateTimeField mode="date" label={t('Expected delivery')} value={expected} min={today} onChange={setExpected} />
                {expected ? <Pressable onPress={() => setExpected('')} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('Clear')}><Ionicons name="close-circle" size={18} color={color.ink3} /></Pressable> : null}
              </View>
            </Card>
            <Card title={t('Items')}>
              {lines.map((l, k) => {
                const p2 = parseSar(l.price);
                const amt = /^\d+$/.test(l.qty) && p2 != null && !Number.isNaN(p2) ? Number(l.qty) * p2 : null;
                return (
                  <View key={l.key} style={s.line}>
                    <View style={[os.row, { alignItems: 'flex-end' }]}>
                      <View style={{ flex: 1 }}><Choose label={t('Item {n}', { n: k + 1 })} value={l.item} onChange={(v) => setLine(l.key, { item: v })} options={opts} placeholder={t('Choose an item')} /></View>
                      {lines.length > 1 ? <Pressable onPress={() => setLines((x) => x.filter((y) => y.key !== l.key))} hitSlop={8} style={{ paddingBottom: 12 }} accessibilityRole="button" accessibilityLabel={t('Remove')}><Ionicons name="trash-outline" size={20} color={color.ink3} /></Pressable> : null}
                    </View>
                    <View style={[os.row, { alignItems: 'flex-end' }]}>
                      <View style={{ flex: 1 }}><Field label={t('Quantity')} value={l.qty} keyboardType="number-pad" placeholder="0" onChangeText={(v) => setLine(l.key, { qty: v.replace(/[^\d]/g, '') })} /></View>
                      <View style={{ flex: 1 }}><Field label={t('Unit price SAR')} value={l.price} keyboardType="decimal-pad" placeholder="0.00" onChangeText={(v) => setLine(l.key, { price: v })} /></View>
                      <T weight="700" style={{ minWidth: 76, textAlign: 'right', paddingBottom: 12 }}>{amt == null ? '—' : sar(amt)}</T>
                    </View>
                  </View>
                );
              })}
              <Button small kind="plain" icon="add" label={t('Add line')} onPress={() => setLines((x) => [...x, blank()])} style={{ alignSelf: 'flex-start' }} />
              <Field label={t('Note to the supplier (optional)')} value={note} onChangeText={setNote} />
            </Card>
          </ScrollView>
          <ActionBar summary={r.bad ? <T size="sm" weight="600" color={color.bad}>{t('Complete or remove incomplete lines')}</T> : (
            <View style={{ gap: 2 }}>
              <T size="sm" weight="600">{t('{n} line(s) · Total SAR {v}', { n: r.lines.length, v: sar(r.total) })}</T>
              <T size="xs" color={over ? color.bad : color.ink3}>{t(over ? 'Above SAR {limit}: the administrator must approve it' : 'Within SAR {limit}: approved as soon as you place it', { limit: sar(limit) })}</T>
            </View>
          )}>
            <Button kind="plain" label={t('Save draft')} onPress={() => { void send(false); }} busy={busy === 'save'} disabled={!ok || !!busy} />
            <Button label={t('Place order')} onPress={place} busy={busy === 'place'} disabled={!ok || !!busy} style={{ flex: 1 }} />
          </ActionBar>
        </KeyboardAvoidingView>
      )}
    </Screen>
  );
}

const s = StyleSheet.create({
  line: { gap: space.sm, paddingBottom: space.md, borderBottomWidth: 1, borderBottomColor: color.line },
});
