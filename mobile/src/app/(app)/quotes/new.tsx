// "Ask for a quotation" (the website's #/quotes/new): the items needed, with an optional quantity, and the suppliers
// who sell them. Each ticked supplier gets one WhatsApp message with the items they sell. Opens prefilled from
// inventory (?item=1,2), the item ledger, or a suggested order (?suggest=<supplier id>).
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { useLeaveGuard } from '@/components/LeaveGuard';
import { ActionBar, Failed, os } from '@/components/OrdersUi';
import { ItemSuppliersSheet } from '@/components/QuotesUi';
import { Button, Card, Field, Loading, Screen, T, TopBar } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import type { Suggestions } from '@/lib/buy-core';
import { onlyThis, readAsk, waText, type AskLine, type ItemSuppliers, type Quote, type SupItem } from '@/lib/quotes-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

let key = 1;
const blank = (): AskLine => ({ key: key++, item: '', qty: '' });

export default function QuoteNew() {
  const p = useLocalSearchParams<{ item?: string; suggest?: string }>();
  const { t } = useSession();
  const qc = useQueryClient();
  const d = useQuery({ queryKey: ['item-suppliers'], queryFn: () => api<ItemSuppliers>('GET', '/api/item-suppliers') });
  const wantSug = p.suggest !== undefined || !!p.item;
  const sug = useQuery({ queryKey: ['po', 'suggestions'], queryFn: () => api<Suggestions>('GET', '/api/po/suggestions'), enabled: wantSug });
  const [lines, setLines] = useState<AskLine[]>([blank()]);
  const [note, setNote] = useState('');
  const [off, setOff] = useState<Set<number>>(new Set());
  const [started, setStarted] = useState(!wantSug);
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState(false); // changed by hand since it opened
  const [edit, setEdit] = useState<SupItem | null>(null);
  const [data, setData] = useState<ItemSuppliers | null>(null);
  useEffect(() => { if (d.data) setData(d.data); }, [d.data]);

  // Start from the items in the link, with the suggested quantity when there is one.
  useEffect(() => {
    if (started || !data || !sug.data) return;
    const of = new Map(sug.data.groups.flatMap((g) => g.lines.map((l) => [l.item_id, l.suggested] as [number, number])));
    let start: AskLine[] = [];
    if (p.suggest !== undefined) {
      start = (sug.data.groups.find((g) => (g.supplier_id ?? 0) === Number(p.suggest))?.lines ?? []).map((l) => ({ key: key++, item: String(l.item_id), qty: String(l.suggested) }));
    } else if (p.item) {
      start = String(p.item).split(',').filter((x) => /^\d+$/.test(x)).map((x) => ({ key: key++, item: x, qty: of.get(Number(x)) ? String(of.get(Number(x))) : '' }));
    }
    if (start.length) {
      setLines(start);
      const r = readAsk(start, data.items, new Set());
      setOff(onlyThis(r.suppliers, Number(p.suggest ?? 0)));
    }
    setStarted(true);
  }, [started, data, sug.data, p.suggest, p.item]);

  const r = readAsk(lines, data?.items ?? [], off);
  const dirty = touched && (lines.some((l) => l.item || l.qty) || !!note.trim());
  const release = useLeaveGuard(dirty && !busy, 'Leave without saving?', 'The request you entered is not sent.');
  const byId = new Map((data?.items ?? []).map((i) => [String(i.id), i]));
  const opts = (data?.items ?? []).map((i) => ({ value: String(i.id), label: `${i.item_code} ${i.item_name}`, sub: i.item_name_ar ?? undefined, group: i.category }));
  const setLine = (k: number, patch: Partial<AskLine>) => { setTouched(true); setLines((x) => x.map((y) => (y.key === k ? { ...y, ...patch } : y))); };
  const tick = (id: number) => setOff((x) => { const n = new Set(x); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const send = async (again = false): Promise<void> => {
    setBusy(true);
    const body = { lines: r.lines.map(({ item_id, quantity }) => ({ item_id, quantity })), supplier_ids: r.to.map((s) => s.supplier_id), note, again };
    try {
      const res = await api<{ requests: Quote[] }>('POST', '/api/quotes', body);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await qc.invalidateQueries({ queryKey: ['quotes'] });
      const states = res.requests.map((q) => q.messages[0]?.status), n = states.length;
      Alert.alert(states.includes('FAILED') ? t('Some messages could not be sent. Open the request to see why.')
        : states[0] === 'BY_HAND' ? t('Request saved. Now send it from your phone.') : n === 1 ? t('Sent on WhatsApp') : t('{n} messages sent on WhatsApp', { n }));
      release();
      if (n === 1) router.replace({ pathname: '/quotes/[id]', params: { id: String(res.requests[0].id) } }); else router.replace('/quotes');
    } catch (e) {
      const reps = e instanceof ApiError ? (e.data.repeats as { number: string; supplier_name: string }[] | undefined) : undefined;
      if (reps && !again) {
        Alert.alert(t('Ask again?'), t(e instanceof Error ? e.message : '') + ':\n' + reps.map((x) => `${x.supplier_name} — ${x.number}`).join('\n'),
          [{ text: t('Cancel'), style: 'cancel' }, { text: t('Send again'), onPress: () => { void send(true); } }]);
      } else Alert.alert(t('Not sent'), t((e as Error).message));
    } finally { setBusy(false); }
  };

  const loading = d.isPending || (wantSug && sug.isPending) || !data;
  const err = d.error ?? sug.error;
  return (
    <Screen>
      <TopBar title={t('Ask for a quotation')} icon="paper-plane" onBack={() => (router.canGoBack() ? router.back() : router.replace('/quotes'))} />
      {err ? <Failed error={err} retry={() => { void d.refetch(); void sug.refetch(); }} /> : loading ? <Loading /> : (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 30 }]} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
            <T muted>{t('Each supplier gets one WhatsApp message with the items they sell')}</T>
            <Card title={t('What do you need?')}>
              {lines.map((l, k) => {
                const it = byId.get(l.item);
                return (
                  <View key={l.key} style={s.line}>
                    <View style={[os.row, { alignItems: 'flex-end' }]}>
                      <View style={{ flex: 1 }}><Choose label={t('Item {n}', { n: k + 1 })} value={l.item} onChange={(v) => setLine(l.key, { item: v })} options={opts} placeholder={t('Choose an item')} /></View>
                      <View style={{ width: 96 }}><Field label={t('Quantity')} value={l.qty} keyboardType="number-pad" placeholder="0" onChangeText={(v) => setLine(l.key, { qty: v.replace(/[^\d]/g, '') })} /></View>
                      {lines.length > 1 ? <Pressable onPress={() => setLines((x) => x.filter((y) => y.key !== l.key))} hitSlop={8} style={{ paddingBottom: 12 }} accessibilityRole="button" accessibilityLabel={t('Remove')}><Ionicons name="trash-outline" size={20} color={color.ink3} /></Pressable> : null}
                    </View>
                    {it && !it.suppliers.length ? (
                      <View style={[os.row, { alignItems: 'center' }]}>
                        <T size="sm" color={color.bad} style={{ flex: 1 }}>{t('No supplier for this item yet.')}</T>
                        <Button small kind="plain" label={t('Add its supplier')} onPress={() => setEdit(it)} />
                      </View>
                    ) : it?.item_name_ar ? <T size="xs" muted>{it.item_name_ar}</T> : null}
                  </View>
                );
              })}
              <T size="xs" muted>{t('Quantity (optional)')}</T>
              <Button small kind="plain" icon="add" label={t('Add line')} onPress={() => setLines((x) => [...x, blank()])} style={{ alignSelf: 'flex-start' }} />
              <Field label={t('Note to the supplier (optional)')} value={note} maxLength={200} onChangeText={(v) => { setTouched(true); setNote(v); }} />
            </Card>
            <Card title={t('Send to')}>
              {r.suppliers.length ? r.suppliers.map((x) => {
                const on = !!x.whatsapp && !off.has(x.supplier_id);
                return (
                  <Pressable key={x.supplier_id} disabled={!x.whatsapp} onPress={() => tick(x.supplier_id)} accessibilityRole="checkbox" accessibilityState={{ checked: on, disabled: !x.whatsapp }} style={s.sup}>
                    <Ionicons name={on ? 'checkbox' : 'square-outline'} size={22} color={x.whatsapp ? color.accent : color.ink4} />
                    <View style={{ flex: 1, gap: 2 }}>
                      <T weight="700">{x.supplier_name}</T>
                      {x.whatsapp ? <T size="sm" muted>{waText(x.whatsapp)}</T> : <T size="sm" color={color.bad}>{t('No WhatsApp number')}</T>}
                      <T size="xs" muted>{x.items.join(', ')}</T>
                    </View>
                  </Pressable>
                );
              }) : <T muted>{t('Add an item to see its suppliers.')}</T>}
            </Card>
          </ScrollView>
          <ActionBar summary={r.bad ? <T size="sm" weight="600" color={color.bad}>{t('Complete or remove incomplete lines')}</T>
            : r.left.length && r.lines.length ? <T size="sm" weight="600" color={color.bad}>{t('Nobody chosen for') + ' ' + r.left.map((l) => l.it.item_name).join(', ')}</T>
              : <T size="sm" weight="600">{t('{n} item(s) · {m} message(s)', { n: r.lines.length, m: r.to.length })}</T>}>
            <Button label={t('Send on WhatsApp')} icon="logo-whatsapp" onPress={() => { void send(); }} busy={busy} disabled={!r.ok || busy} style={{ flex: 1 }} />
          </ActionBar>
        </KeyboardAvoidingView>
      )}
      <ItemSuppliersSheet item={edit} suppliers={data?.suppliers ?? []} onClose={() => setEdit(null)}
        saved={(nd) => { setEdit(null); setData(nd); qc.setQueryData(['item-suppliers'], nd); }} />
    </Screen>
  );
}

const s = StyleSheet.create({
  line: { gap: space.xs, paddingBottom: space.md, borderBottomWidth: 1, borderBottomColor: color.line },
  sup: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start', paddingVertical: space.sm, borderBottomWidth: 1, borderBottomColor: color.line },
});
