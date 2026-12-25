// Take an order on the phone (the website's #/calls/order): the customer, the branch, the items; the branch types it into its till.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Choose } from '@/components/Choose';
import { DateTimeField } from '@/components/DateTimeField';
import { useLeaveGuard } from '@/components/LeaveGuard';
import { ActionBar, Failed, os, Stepper } from '@/components/OrdersUi';
import { SearchBox, Toggle } from '@/components/StockUi';
import { Button, Card, Field, Loading, Note, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { parseSar, sarIn } from '@/lib/buy-core';
import { desk, draftProblem, fold, groupsOf, linesOut, nameOf, qtyOf, sameAgain, unitOf, type Draft, type MenuItem, type PhoneMenu, type PhoneOrder } from '@/lib/calls-core';
import { fmtDate } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import { sar } from '@/lib/me-core';
import { uuid } from '@/lib/pos-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

let key = 1;
export default function TakeOrder() {
  const { t, lang, user } = useSession();
  const qc = useQueryClient(), insets = useSafeAreaInsets();
  const [who, setWho] = useState(desk.who), again = useRef(desk.again), fromTill = useRef(desk.fromTill).current, id = useRef(uuid()).current;
  const q = useQuery({ queryKey: ['calls', 'menu'], queryFn: () => api<PhoneMenu>('GET', '/api/phone-orders/menu'), gcTime: 0 }), m = q.data;
  const [f, setF] = useState({ phone: who?.phone ?? '', name: who?.name ?? '', kind: 'PICKUP', branch: '', address: who?.addresses[0] ?? '', fee: '', later: false, day: user?.today ?? riyadhToday(), time: '', note: '' });
  const [lines, setLines] = useState<Draft[]>([]), [gone, setGone] = useState<string[]>([]), [started, setStarted] = useState(false);
  const [find, setFind] = useState(''), [cat, setCat] = useState(''), [open, setOpen] = useState<Draft | null>(null);
  const [touched, setTouched] = useState(false), [busy, setBusy] = useState(false);
  const release = useLeaveGuard(touched && !busy, 'Leave without sending?', 'The order you entered is not sent.');
  useEffect(() => {
    if (!m || started) return;
    if (again.current) { const s = sameAgain(m, again.current, lang); setLines(s.lines.map((l) => ({ ...l, key: key++ }))); setGone(s.gone); if (s.lines.length) setTouched(true); desk.again = null; }
    setF((o) => ({ ...o, fee: sarIn(m.delivery_fee_h) })); setStarted(true);
  }, [m, started, lang]);
  const set = (patch: Partial<typeof f>) => { setTouched(true); setF((o) => ({ ...o, ...patch })); };
  const put = (d: Draft) => { setTouched(true); setLines((x) => (x.some((y) => y.key === d.key) ? x.map((y) => (y.key === d.key ? d : y)) : [...x, d])); };
  const cats = useMemo(() => [...new Map((m?.items ?? []).map((i) => [i.category_en ?? '', i])).entries()].map(([k, i]) => ({ value: k || '-', label: (lang === 'ar' && i.category_ar) || k || t('Other') })), [m, lang, t]);
  const words = fold(find.trim()).split(/\s+/).filter(Boolean);
  const hits = (m?.items ?? []).filter((i) => (!cat || (i.category_en || '-') === cat) && words.every((w) => fold(`${i.name_en ?? ''} ${i.name_ar ?? ''}`).includes(w))), shown = hits.slice(0, words.length || cat ? 40 : 8);
  const add = (i: MenuItem) => {
    if (!m) return;
    const d: Draft = { key: key++, item: i, size: i.sizes.length === 1 ? i.sizes[0] : null, qty: '1', addons: [], note: '' }, same = lines.find((l) => l.item === i && !l.note && !l.addons.length);
    if (i.sizes.length > 1 || groupsOf(m, i).length) setOpen(d); else if (same) put({ ...same, qty: String(Math.min(99, (qtyOf(same) ?? 0) + 1)) }); else put(d);
  };
  const deliver = f.kind === 'DELIVERY', fee = deliver ? (f.fee.trim() ? parseSar(f.fee) : 0) : 0, items = lines.reduce((a, l) => a + (qtyOf(l) ?? 0) * unitOf(l), 0);
  const bad = m ? lines.map((l) => draftProblem(m, l)).find(Boolean) : null;
  const why = fee == null ? 'Check the delivery fee' : bad ? null : !f.phone.trim() ? 'Type the customer’s number' : !f.branch ? 'Choose the branch' : deliver && !f.address.trim() ? 'Type the address' : f.later && !f.time ? 'Choose the time' : !lines.length ? 'Add items from the menu' : null;
  const ready = !why && !bad && fee != null;
  const send = async () => {
    setBusy(true);
    try {
      const o = await api<PhoneOrder>('POST', '/api/phone-orders', { uuid: id, call_id: who?.call_id ?? null, phone: f.phone, name: f.name, kind: f.kind, branch_id: Number(f.branch), address: deliver ? f.address : null, ...(deliver ? { delivery_fee: f.fee } : {}),
        wanted_for: f.later ? `${f.day}T${f.time}` : null, note: f.note, lines: linesOut(lines) });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      desk.who = null; await qc.invalidateQueries({ queryKey: ['calls'] });
      release();
      Alert.alert(`${t('Phone order')} ${o.id}`, `${t('Sent to')} ${o.branch_name}`);
      router.replace('/calls');
    } catch (e) { Alert.alert(t('Not sent'), t((e as Error).message)); } finally { setBusy(false); }
  };
  const problem = open && m ? draftProblem(m, open) : null;
  return (
    <Screen>
      <TopBar title={t('Take an order')} icon="call" onBack={() => (router.canGoBack() ? router.back() : router.replace('/calls'))} />
      {q.isError ? <Failed error={q.error} retry={() => { void q.refetch(); }} /> : !m || !started ? <Loading /> : (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 30 }]} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
            {who?.note ? <Note tone="warn">{who.note}</Note> : null}
            {gone.length ? <Note tone="warn">{`${t('No longer on the menu:')} ${gone.join(', ')}`}</Note> : null}
            {fromTill ? <Note>{t('The add-ons and notes of an order made on the till are not copied. Ask the customer for them.')}</Note> : null}
            <Card title={t('The customer')}>
              {who ? <View style={os.row}><T weight="600" style={{ flex: 1 }}>{who.phone}</T><Button small kind="plain" label={t('Another customer')} onPress={() => { desk.who = null; setWho(null); set({ phone: '', name: '', address: '' }); }} /></View> : <Field label={t('Phone number')} required value={f.phone} onChangeText={(v) => set({ phone: v })} inputMode="tel" placeholder="05XXXXXXXX" />}
              <Field label={t('Name')} value={f.name} maxLength={80} onChangeText={(v) => set({ name: v })} />
              <Choose label={t('Pickup or delivery')} value={f.kind} onChange={(v) => set({ kind: v })} options={[{ value: 'PICKUP', label: t('Pickup') }, { value: 'DELIVERY', label: t('Delivery') }]} />
              <Choose label={t('Branch')} required value={f.branch} onChange={(v) => set({ branch: v })} options={m.branches.map((b) => ({ value: String(b.id), label: b.branch_name }))} placeholder={t('Choose…')} />
              {deliver ? <>
                {(who?.addresses.length ?? 0) > 1 ? <Choose label={t('Earlier addresses')} value={f.address} onChange={(v) => set({ address: v })} options={(who?.addresses ?? []).map((a) => ({ value: a, label: a }))} placeholder={t('Choose…')} /> : null}
                <Field label={t('Address')} required value={f.address} maxLength={400} multiline onChangeText={(v) => set({ address: v })} />
                <Field label={t('Delivery fee (SAR, VAT included)')} value={f.fee} inputMode="decimal" onChangeText={(v) => set({ fee: v })} />
              </> : null}
              <Toggle on={f.later} onChange={(v) => set({ later: v })} label={t('For a later time')} />
              {f.later ? <View style={os.row}>
                <DateTimeField mode="date" value={f.day} min={user?.today ?? riyadhToday()} onChange={(v) => set({ day: v })} label={t('Day')} />
                <DateTimeField mode="time" value={f.time} onChange={(v) => set({ time: v })} label={t('Time')} />
                <T size="sm" muted>{`${fmtDate(f.day)} ${f.time}`}</T>
              </View> : null}
              <Field label={t('Note for the branch')} value={f.note} maxLength={500} onChangeText={(v) => set({ note: v })} />
            </Card>
            <Card title={t('The order')} bodyStyle={{ gap: 0 }}>
              {lines.length ? lines.map((l) => {
                const w = draftProblem(m, l);
                return (
                  <View key={l.key} style={[os.line, { alignItems: 'flex-start' }]}>
                    <View style={{ flex: 1, gap: 3 }}>
                      <T weight="600">{`${nameOf(l.item, lang)}${l.size?.size ? ` (${l.size.size})` : ''}`}</T>
                      {l.addons.length ? <T size="sm" muted>{`+ ${l.addons.map((a) => nameOf(a, lang)).join(', ')}`}</T> : null}
                      {l.note ? <T size="sm">{l.note}</T> : null}
                      {w ? <T size="sm" color={color.bad}>{t(...w)}</T> : <T size="sm">{`${sar((qtyOf(l) ?? 0) * unitOf(l))} ${t('SAR')}`}</T>}
                      <View style={os.row}>
                        <Button small kind="plain" label={t('Change')} onPress={() => setOpen(l)} />
                        <Pressable onPress={() => { setTouched(true); setLines((x) => x.filter((y) => y.key !== l.key)); }} hitSlop={8} accessibilityRole="button" accessibilityLabel={`${t('Remove')}: ${nameOf(l.item, lang)}`}><Ionicons name="trash-outline" size={20} color={color.ink3} /></Pressable>
                      </View>
                    </View>
                    <Stepper value={l.qty} onChange={(v) => put({ ...l, qty: v === '' ? '' : String(Math.min(99, Number(v) || 0)) })} label={`${t('Quantity')}: ${nameOf(l.item, lang)}`} />
                  </View>
                );
              }) : <T muted>{t('Nothing yet. Add items from the menu.')}</T>}
            </Card>
            <Card title={t('The menu')} right={<T size="xs" muted>{t('Prices include VAT')}</T>}>
              <SearchBox value={find} onChange={setFind} placeholder={t('Find an item')} />
              <Choose label={t('Category')} value={cat} onChange={setCat} none={t('All')} options={cats} />
              {!m.items.length ? <T muted>{t('The menu is empty. It is read from the tills every night.')}</T> : shown.length ? shown.map((i) => {
                const prices = i.sizes.map((s) => s.price_h), lo = Math.min(...prices);
                return (
                  <View key={i.menu_item_id} style={os.line}>
                    <View style={{ flex: 1, gap: 2 }}><T weight="600">{nameOf(i, lang)}</T><T size="sm" muted>{`${prices.some((x) => x !== lo) ? `${t('from')} ` : ''}${sar(lo)} ${t('SAR')}`}</T></View>
                    <Button small kind="plain" icon="add" label={t('Add')} onPress={() => add(i)} />
                  </View>
                );
              }) : <T muted>{t('Nothing on the menu has this name.')}</T>}
              {hits.length > shown.length ? <T size="sm" muted>{`${t('More items on the menu:')} ${hits.length - shown.length}. ${t('Type a name to find them.')}`}</T> : null}
            </Card>
          </ScrollView>
          <ActionBar summary={why || bad ? <T size="sm" weight="600" color={touched ? color.bad : color.ink3}>{bad ? t(...bad) : t(why ?? '')}</T> : <T weight="600">{`${t('Total')} ${sar(items + (fee ?? 0))} ${t('SAR')} · ${t('VAT included')}`}</T>}>
            <Button icon="send" label={t('Send to the branch')} onPress={() => { void send(); }} busy={busy} disabled={!ready || busy} style={{ flex: 1 }} />
          </ActionBar>
        </KeyboardAvoidingView>
      )}
      <Modal visible={!!open} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setOpen(null)}>
        {open && m ? (
          <View style={{ flex: 1, backgroundColor: color.bg }}>
            <View style={[os.row, { padding: space.lg, borderBottomWidth: 1, borderBottomColor: color.line }]}>
              <T size="lg" weight="700" style={{ flex: 1 }}>{nameOf(open.item, lang)}</T>
              <Pressable onPress={() => setOpen(null)} hitSlop={12} accessibilityRole="button" accessibilityLabel={t('Close')}><Ionicons name="close" size={24} color={color.ink2} /></Pressable>
            </View>
            <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: insets.bottom + 40 }]} keyboardShouldPersistTaps="handled">
              {open.item.sizes.length > 1 ? <Choose label={t('Size')} required value={open.size ? String(open.item.sizes.indexOf(open.size)) : ''} onChange={(v) => setOpen({ ...open, size: open.item.sizes[Number(v)] ?? null })}
                options={open.item.sizes.map((s, n) => ({ value: String(n), label: s.size ?? String(n + 1), sub: `${sar(s.price_h)} ${t('SAR')}` }))} placeholder={t('Choose…')} /> : null}
              {groupsOf(m, open.item).map((g) => (
                <Card key={g.id} title={nameOf(g, lang)} bodyStyle={{ gap: 8 }}>
                  {g.min_pick || g.max_pick ? <T size="sm" muted>{[g.min_pick ? t('Choose at least {n} add-ons', { n: g.min_pick }) : '', g.max_pick ? t('Choose at most {n} add-ons', { n: g.max_pick }) : ''].filter(Boolean).join(' · ')}</T> : null}
                  {g.addons.map((a) => <Toggle key={a.id} on={open.addons.includes(a)} onChange={(v) => setOpen({ ...open, addons: v ? [...open.addons, a] : open.addons.filter((x) => x !== a) })} label={`${nameOf(a, lang)}${a.price_h ? ` +${sar(a.price_h)}` : ''}`} />)}
                </Card>
              ))}
              <View style={os.row}><T style={{ flex: 1 }}>{t('Quantity')}</T><Stepper value={open.qty} onChange={(v) => setOpen({ ...open, qty: v === '' ? '' : String(Math.min(99, Number(v) || 0)) })} label={t('Quantity')} /></View>
              <Field label={t('Note')} value={open.note} maxLength={200} onChangeText={(v) => setOpen({ ...open, note: v })} />
              {problem ? <T size="sm" color={color.ink3}>{t(...problem)}</T> : null}
              <Button label={t(lines.some((l) => l.key === open.key) ? 'Save' : 'Add to the order')} disabled={!!problem} onPress={() => { put(open); setOpen(null); }} />
            </ScrollView>
          </View>
        ) : null}
      </Modal>
    </Screen>
  );
}
