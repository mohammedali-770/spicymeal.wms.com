// Branch "Stock & Waste" (the website's #/stock): count what is in the branch at closing time, record waste with a
// photo, send stock to another branch or confirm what another branch sent, and see what was used between counts.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActionSheetIOS, Alert, FlatList, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { DateTimeField } from '@/components/DateTimeField';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { ActionBar, Chips, Empty, Failed, ItemName, Stepper, os } from '@/components/OrdersUi';
import { Photos, SearchBox, Toggle, TransferCard, UsageCard } from '@/components/StockUi';
import { Button, Card, Field, Loading, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import { categoriesOf, type Item, type Source } from '@/lib/orders-core';
import { pickSmallPhoto } from '@/lib/pick-file';
import {
  addDays, incomingOf, readBranchCount, readPickLines, WASTE_REASON, type BranchCount, type PickLine, type Transfer, type Usage, type WasteRow,
} from '@/lib/stock-core';
import { useSession } from '@/lib/session';
import { color, radius, space } from '@/lib/theme';

type Tab = 'count' | 'waste' | 'transfers' | 'usage';

// Both lists (warehouse and factory items), as the website's bothSources().
function useAllItems() {
  const src = useQuery({ queryKey: ['sources'], queryFn: () => api<Source[]>('GET', '/api/sources'), staleTime: 30 * 60e3 });
  const lists = useQueries({ queries: (src.data ?? []).map((x) => ({ queryKey: ['items', x.id], queryFn: () => api<Item[]>('GET', '/api/items?source=' + x.id), staleTime: 10 * 60e3 })) });
  const ready = !!src.data && lists.every((l) => l.data);
  const items = useMemo(() => (ready ? lists.flatMap((l) => l.data ?? []) : []), [ready, lists.map((l) => l.dataUpdatedAt).join()]); // eslint-disable-line react-hooks/exhaustive-deps
  return { items, ready, error: src.error ?? lists.find((l) => l.error)?.error ?? null };
}

export default function BranchStock() {
  const p = useLocalSearchParams<{ tab?: string }>();
  const { t } = useSession();
  const [tab, setTab] = useState<Tab>((['count', 'waste', 'transfers', 'usage'] as const).find((x) => x === p.tab) ?? 'count');
  return (
    <Screen>
      <TopBar title={t('Stock & Waste')} icon="cube" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <View style={{ paddingHorizontal: space.lg, paddingTop: space.md }}>
        <Chips items={[['count', t('Stock count')], ['waste', t('Waste')], ['transfers', t('Transfers')], ['usage', t('Usage')]]} value={tab} onChange={setTab} />
      </View>
      {tab === 'count' ? <Count /> : tab === 'waste' ? <Waste /> : tab === 'transfers' ? <Transfers /> : <UsageTab />}
    </Screen>
  );
}

function Count() {
  const { t, user } = useSession();
  const qc = useQueryClient();
  const today = user?.today ?? riyadhToday();
  const all = useAllItems();
  const counts = useQuery({ queryKey: ['branch-counts'], queryFn: () => api<BranchCount[]>('GET', '/api/branch-stock/counts') });
  const todays = counts.data?.find((c) => c.count_date === today);
  const have = useQuery({ queryKey: ['branch-counts', todays?.id], enabled: !!todays, queryFn: () => api<{ lines: { item_id: number; quantity: number }[] }>('GET', '/api/branch-stock/counts/' + todays!.id) });
  const [q, setQ] = useState<Record<number, string>>({});
  const [search, setSearch] = useState('');
  const [only, setOnly] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (have.data) setQ(Object.fromEntries(have.data.lines.map((l) => [l.item_id, String(l.quantity)]))); }, [have.data]);
  const r = readBranchCount(q);
  const w = search.trim().toLowerCase();
  const rows = all.items.filter((i) => (!w || `${i.item_code} ${i.item_name} ${i.item_name_ar ?? ''}`.toLowerCase().includes(w)) && (!only || (q[i.id] ?? '').trim() !== ''));
  type Row = { k: string; c?: string; i?: Item };
  const list: Row[] = categoriesOf(rows).flatMap((c) => [{ k: 'c' + c, c }, ...rows.filter((i) => i.category === c).map((i) => ({ k: 'i' + i.id, i }))]);

  const save = async () => {
    setBusy(true);
    try {
      const res = await api<{ items: number }>('POST', '/api/branch-stock/counts', { date: today, lines: r.lines });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await qc.invalidateQueries({ queryKey: ['branch-counts'] }); await qc.invalidateQueries({ queryKey: ['usage'] });
      Alert.alert(t('Count saved — {n} item(s)', { n: res.items }));
    } catch (e) { Alert.alert(t('Not saved'), t((e as Error).message)); } finally { setBusy(false); }
  };
  if (all.error) return <Failed error={all.error} retry={() => { void qc.invalidateQueries({ queryKey: ['items'] }); }} />;
  if (counts.isError) return <Failed error={counts.error} retry={() => { void counts.refetch(); }} />;
  // Today's count is replaced as a whole on save, so its quantities must be loaded before anything can be edited.
  if (todays && have.isError) return <Failed error={have.error} retry={() => { void have.refetch(); }} />;
  if (!all.ready || counts.isPending || (todays && !have.data)) return <Loading />;
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <FlatList
        data={list} keyExtractor={(x) => x.k} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
        contentContainerStyle={{ padding: space.lg, paddingBottom: 30 }}
        ListHeaderComponent={
          <View style={{ gap: space.md, marginBottom: space.sm }}>
            <T size="sm" muted>{t('Count at closing time. Enter only the items you counted; leave the others empty. A count shows how much the branch really used.')}</T>
            <SearchBox value={search} onChange={setSearch} placeholder={t('Search item or code…')} />
            <Toggle on={only} onChange={setOnly} label={t('Only items I entered')} />
          </View>
        }
        renderItem={({ item: x }) => x.c ? <View style={os.cat}><T size="xs" weight="700" color={color.ink3}>{x.c.toUpperCase()}</T></View> : (
          <View style={os.line}>
            <ItemName name={x.i!.item_name} ar={x.i!.item_name_ar} code={x.i!.item_code} />
            <Stepper value={q[x.i!.id] ?? ''} onChange={(v) => setQ((o) => ({ ...o, [x.i!.id]: v }))} label={t('{item} quantity', { item: x.i!.item_name })} placeholder="—" />
          </View>
        )}
        ListFooterComponent={
          <Card title={t('Earlier counts')} style={{ marginTop: space.md }}>
            {(counts.data ?? []).map((c) => <T key={c.id} size="sm">{`${fmtDate(c.count_date)} · ${t('{n} item(s)', { n: c.items })} · ${c.created_by_name}`}</T>)}
            {!counts.data?.length ? <T muted>{t('No counts yet.')}</T> : null}
          </Card>
        }
      />
      <ActionBar summary={r.bad ? <T size="sm" weight="600" color={color.bad}>{t('Whole numbers only')}</T> : <T size="sm" weight="600">{t('{n} item(s) counted', { n: r.lines.length })}</T>}>
        <Button label={t(todays ? 'Update today’s count' : 'Save today’s count')} onPress={() => { void save(); }} busy={busy} disabled={!!r.bad || !r.lines.length} style={{ flex: 1 }} />
      </ActionBar>
    </KeyboardAvoidingView>
  );
}

function Waste() {
  const { t, user } = useSession();
  const qc = useQueryClient();
  const today = user?.today ?? riyadhToday();
  const all = useAllItems();
  const rows = useQuery({ queryKey: ['branch-waste-mine'], queryFn: () => api<WasteRow[]>('GET', '/api/branch-stock/waste') });
  const [item, setItem] = useState('');
  const [qty, setQty] = useState('');
  const [reason, setReason] = useState('EXPIRED');
  const [date, setDate] = useState(today);
  const [note, setNote] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const ok = !!item && /^\d+$/.test(qty) && Number(qty) > 0;

  const addPhoto = () => {
    const run = async (camera: boolean) => { try { const p = await pickSmallPhoto(camera); if (p) setPhotos((x) => [...x, p].slice(0, 3)); } catch (e) { Alert.alert(t((e as Error).message)); } };
    if (Platform.OS === 'ios') ActionSheetIOS.showActionSheetWithOptions({ options: [t('Take a photo'), t('Choose a photo'), t('Cancel')], cancelButtonIndex: 2 }, (i) => { if (i < 2) void run(i === 0); });
    else if (Platform.OS === 'web') void run(false);
    else Alert.alert(t('Add photo'), '', [{ text: t('Take a photo'), onPress: () => { void run(true); } }, { text: t('Choose a photo'), onPress: () => { void run(false); } }, { text: t('Cancel'), style: 'cancel' }]);
  };
  const save = async () => {
    setBusy(true);
    try {
      const r = await api<{ id: number }>('POST', '/api/branch-stock/waste', { date, item_id: Number(item), quantity: qty, reason, note });
      let failed = 0;
      for (const data of photos) { try { await api('POST', '/api/photos', { kind: 'WASTE', ref_id: r.id, data }); } catch { failed++; } }
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setItem(''); setQty(''); setNote(''); setPhotos([]);
      await qc.invalidateQueries({ queryKey: ['branch-waste-mine'] });
      Alert.alert(t('Waste recorded'), failed ? t('{n} photo(s) could not be saved', { n: failed }) : undefined);
    } catch (e) { Alert.alert(t('Not saved'), t((e as Error).message)); } finally { setBusy(false); }
  };
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 60 }]} keyboardShouldPersistTaps="handled">
        <Card title={t('Record waste')}>
          <Choose label={t('Item')} required value={item} onChange={setItem} placeholder={t('Choose an item')}
            options={all.items.map((i) => ({ value: String(i.id), label: `${i.item_code} ${i.item_name}`, sub: i.item_name_ar ?? undefined, group: i.category }))} />
          <View style={os.row}>
            <View style={{ width: 110 }}><Field label={t('Quantity')} required value={qty} onChangeText={(v) => setQty(v.replace(/[^\d]/g, ''))} keyboardType="number-pad" /></View>
            <View style={{ flex: 1 }}><Choose label={t('Reason')} value={reason} onChange={setReason} options={Object.entries(WASTE_REASON).map(([k, l]) => ({ value: k, label: t(l) }))} /></View>
          </View>
          <View style={os.row}><T size="sm" weight="500" color={color.ink2}>{t('Date')}</T><DateTimeField mode="date" label={t('Date')} value={date} min={addDays(today, -7)} onChange={(v) => v && setDate(v > today ? today : v)} /></View>
          <Field label={t('Note')} value={note} onChangeText={setNote} placeholder={t('What happened')} />
          <View style={[os.row, { flexWrap: 'wrap' }]}>
            {photos.map((ph, k) => (
              <View key={k}>
                <Image source={{ uri: ph }} style={s.thumb} />
                <Pressable onPress={() => setPhotos((x) => x.filter((_, i) => i !== k))} style={s.x} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('Remove photo')}><Ionicons name="close" size={14} color="#fff" /></Pressable>
              </View>
            ))}
            {photos.length < 3 ? <Pressable onPress={addPhoto} style={s.add} accessibilityRole="button"><Ionicons name="camera" size={20} color={color.ink2} /><T size="xs" weight="600" color={color.ink2}>{t('Add photo')}</T></Pressable> : null}
          </View>
          <Button label={t('Save waste')} onPress={() => { void save(); }} busy={busy} disabled={!ok} />
        </Card>
        <Card title={t('Last 30 days')}>
          {(rows.data ?? []).map((w) => (
            <View key={w.id} style={{ gap: 4, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: color.line }}>
              <View style={os.row}><T weight="600" style={{ flex: 1 }} numberOfLines={1}>{w.item_code + ' ' + w.item_name}</T><T weight="700">{String(w.quantity)}</T></View>
              <T size="xs" muted>{[fmtDate(w.waste_date), t(WASTE_REASON[w.reason] ?? w.reason), w.note, w.created_by_name].filter(Boolean).join(' · ')}</T>
              <Photos ids={w.photo_ids} />
            </View>
          ))}
          {rows.data && !rows.data.length ? <T muted>{t('No waste recorded.')}</T> : null}
        </Card>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

let key = 1;
const blank = (): PickLine => ({ key: key++, item: '', qty: '' });

function Transfers() {
  const { t, user } = useSession();
  const qc = useQueryClient();
  const all = useAllItems();
  const rows = useQuery({ queryKey: ['transfers'], queryFn: () => api<Transfer[]>('GET', '/api/branch-stock/transfers') });
  const brs = useQuery({ queryKey: ['branch-list'], queryFn: () => api<{ id: number; branch_name: string }[]>('GET', '/api/branch-list'), staleTime: 10 * 60e3 });
  const [to, setTo] = useState('');
  const [note, setNote] = useState('');
  const [lines, setLines] = useState<PickLine[]>([blank()]);
  const [busy, setBusy] = useState('');
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const me = user?.branch_id;
  const incoming = incomingOf(rows.data ?? [], me);
  const r = readPickLines(lines);
  const opts = all.items.map((i) => ({ value: String(i.id), label: `${i.item_code} ${i.item_name}`, sub: i.item_name_ar ?? undefined, group: i.category }));
  const refresh = () => qc.invalidateQueries({ queryKey: ['transfers'] });

  const act = async (id: number, action: 'receive' | 'refuse' | 'cancel', n: string | null = null) => {
    setBusy(action + id);
    try {
      await api('POST', '/api/branch-stock/transfers/' + id, { action, note: n });
      await refresh();
      Alert.alert(t({ receive: 'Marked as received', refuse: 'Transfer refused', cancel: 'Transfer cancelled' }[action]));
    } catch (e) { Alert.alert(t('Not saved'), t((e as Error).message)); } finally { setBusy(''); }
  };
  const send = async () => {
    setBusy('send');
    try {
      await api('POST', '/api/branch-stock/transfers', { to_branch_id: to, note, lines: r.lines });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setLines([blank()]); setNote(''); setTo('');
      await refresh();
      Alert.alert(t('Transfer sent — the other branch must confirm it'));
    } catch (e) { Alert.alert(t('Not saved'), t((e as Error).message)); } finally { setBusy(''); }
  };
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 60 }]} keyboardShouldPersistTaps="handled">
        {incoming.length ? <T size="md" weight="700">{t('Coming to you')}</T> : null}
        {incoming.map((x) => (
          <TransferCard key={x.id} x={x}>
            <View style={os.row}>
              <Button small kind="plain" label={t('Refuse')} style={{ flex: 1 }} disabled={!!busy} onPress={() => setSheet({
                title: t('Refuse this transfer?'), ok: t('Refuse'), danger: true, fields: [{ name: 'note', label: t('Reason'), kind: 'long', required: true }],
                save: async (v) => { await api('POST', '/api/branch-stock/transfers/' + x.id, { action: 'refuse', note: v.note.trim() }); await refresh(); }, done: 'Transfer refused',
              })} />
              <Button small label={t('Received')} style={{ flex: 1 }} busy={busy === 'receive' + x.id} disabled={!!busy} onPress={() => { void act(x.id, 'receive'); }} />
            </View>
          </TransferCard>
        ))}
        <Card title={t('Send stock to another branch')}>
          <Choose label={t('To branch')} required value={to} onChange={setTo} placeholder={t('Select branch')} options={(brs.data ?? []).filter((b) => b.id !== me).map((b) => ({ value: String(b.id), label: b.branch_name }))} />
          <Field label={t('Note')} value={note} onChangeText={setNote} placeholder={t('e.g. Who is carrying it')} />
          {lines.map((l, k) => (
            <View key={l.key} style={s.line}>
              <View style={{ flex: 1 }}><Choose label={t('Item {n}', { n: k + 1 })} value={l.item} onChange={(v) => setLines((x) => x.map((y) => (y.key === l.key ? { ...y, item: v } : y)))} options={opts} placeholder={t('Choose an item')} /></View>
              <View style={{ width: 84 }}><Field label={t('Quantity')} value={l.qty} keyboardType="number-pad" onChangeText={(v) => setLines((x) => x.map((y) => (y.key === l.key ? { ...y, qty: v.replace(/[^\d]/g, '') } : y)))} /></View>
              {lines.length > 1 ? <Pressable onPress={() => setLines((x) => x.filter((y) => y.key !== l.key))} hitSlop={8} style={{ paddingBottom: 12 }} accessibilityRole="button" accessibilityLabel={t('Remove')}><Ionicons name="trash-outline" size={20} color={color.ink3} /></Pressable> : null}
            </View>
          ))}
          <View style={os.row}>
            <Button small kind="plain" icon="add" label={t('Add line')} onPress={() => setLines((x) => [...x, blank()])} />
            <View style={{ flex: 1 }} />
            <Button small label={t('Send transfer')} onPress={() => { void send(); }} busy={busy === 'send'} disabled={!to || !!r.bad || !r.lines.length || !!busy} />
          </View>
          {r.bad ? <T size="sm" color={color.bad}>{t('Complete or remove incomplete lines')}</T> : null}
        </Card>
        <T size="md" weight="700">{t('Transfers')}</T>
        {(rows.data ?? []).map((x) => (
          <TransferCard key={x.id} x={x}>
            {x.status === 'SENT' && x.from_branch_id === me ? (
              <Button small kind="plain" label={t('Cancel transfer')} busy={busy === 'cancel' + x.id} disabled={!!busy} style={{ alignSelf: 'flex-start' }}
                onPress={() => Alert.alert(t('Cancel this transfer?'), '', [{ text: t('Keep'), style: 'cancel' }, { text: t('Cancel transfer'), style: 'destructive', onPress: () => { void act(x.id, 'cancel'); } }])} />
            ) : null}
          </TransferCard>
        ))}
        {rows.data && !rows.data.length ? <Empty icon="swap-horizontal" text={t('No transfers yet.')} /> : null}
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); Alert.alert(t(msg)); }} />
    </KeyboardAvoidingView>
  );
}

function UsageTab() {
  const q = useQuery({ queryKey: ['usage', 'mine'], queryFn: () => api<Usage>('GET', '/api/branch-stock/usage') });
  return (
    <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 60 }]}>
      {q.isPending ? <Loading /> : q.isError ? <Failed error={q.error} retry={() => { void q.refetch(); }} /> : q.data ? <UsageCard u={q.data} /> : null}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm, paddingBottom: space.sm, borderBottomWidth: 1, borderBottomColor: color.line },
  thumb: { width: 64, height: 64, borderRadius: radius.md, backgroundColor: color.chip },
  x: { position: 'absolute', top: -6, end: -6, width: 22, height: 22, borderRadius: 11, backgroundColor: color.ink, alignItems: 'center', justifyContent: 'center' },
  add: { width: 64, height: 64, borderRadius: radius.md, borderWidth: 1, borderStyle: 'dashed', borderColor: color.line3, alignItems: 'center', justifyContent: 'center', gap: 2 },
});
