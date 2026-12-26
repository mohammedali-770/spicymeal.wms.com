// Branch "Urgent order" (the website's #/order/urgent): a second order on the same day when something ran out and cannot
// wait for the next order. One a day, with the reason; it goes straight to the manager, even after the ordering time.
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, FlatList, KeyboardAvoidingView, Platform, View } from 'react-native';
import { ActionBar, Empty, Failed, ItemName, Stepper, os } from '@/components/OrdersUi';
import { SearchBox } from '@/components/StockUi';
import { Button, Field, Loading, Note, Screen, SourceTag, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { riyadhToday } from '@/lib/inbox-core';
import { categoriesOf, parseQty, srcWord, type Item, type Source } from '@/lib/orders-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

type Row = { k: string; kind: 'src'; s: Source } | { k: string; kind: 'cat'; c: string } | { k: string; kind: 'item'; i: Item };

export default function UrgentOrder() {
  const { t, user } = useSession();
  const qc = useQueryClient();
  const today = user?.today ?? riyadhToday();
  const src = useQuery({ queryKey: ['sources'], queryFn: () => api<Source[]>('GET', '/api/sources'), staleTime: 30 * 60e3 });
  const lists = useQueries({ queries: (src.data ?? []).map((x) => ({ queryKey: ['items', x.id], queryFn: () => api<Item[]>('GET', '/api/items?source=' + x.id), staleTime: 10 * 60e3 })) });
  const ready = !!src.data && lists.every((l) => l.data);
  const [reason, setReason] = useState('');
  const [qty, setQty] = useState<Record<number, string>>({});
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);

  const all = useMemo(() => lists.flatMap((l) => l.data ?? []), [ready, lists.map((l) => l.dataUpdatedAt).join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = useMemo<Row[]>(() => {
    const w = search.trim().toLowerCase();
    const out: Row[] = [];
    (src.data ?? []).forEach((s, k) => {
      const shown = (lists[k]?.data ?? []).filter((i) => !w || `${i.item_code} ${i.item_name} ${i.item_name_ar ?? ''}`.toLowerCase().includes(w));
      if (!shown.length) return;
      out.push({ k: 's' + s.id, kind: 'src', s });
      for (const c of categoriesOf(shown)) {
        out.push({ k: `c${s.id}-${c}`, kind: 'cat', c });
        for (const i of shown.filter((x) => x.category === c)) out.push({ k: 'i' + i.id, kind: 'item', i });
      }
    });
    return out;
  }, [src.data, lists, search]); // eslint-disable-line react-hooks/exhaustive-deps
  const lines = all.map((i) => ({ item_id: i.id, quantity: parseQty(qty[i.id]) })).filter((l) => l.quantity !== 0);
  const bad = lines.filter((l) => Number.isNaN(l.quantity)).length;
  const good = lines.filter((l) => !Number.isNaN(l.quantity));
  const units = good.reduce((a, l) => a + l.quantity, 0);
  const dirty = !!good.length || !!reason.trim();

  const leave = () => {
    const go = () => (router.canGoBack() ? router.back() : router.replace('/orders'));
    if (!dirty) return go();
    Alert.alert(t('Leave without saving?'), t('The quantities you entered are not saved.'), [{ text: t('Stay'), style: 'cancel' }, { text: t('Leave'), style: 'destructive', onPress: go }]);
  };
  const send = () => {
    if (!reason.trim()) return Alert.alert(t('Write why this order cannot wait for tomorrow'));
    const what = good.map((l) => { const i = all.find((x) => x.id === l.item_id)!; return `${i.item_code} ${i.item_name}: ${l.quantity}`; }).join('\n');
    Alert.alert(t('Send this urgent order?'), `${reason.trim()}\n\n${what}`, [{ text: t('Cancel'), style: 'cancel' }, { text: t('Send urgent order'), onPress: () => { void (async () => {
      setBusy(true);
      try {
        await api('POST', '/api/branch/urgent-order', { date: today, reason: reason.trim(), lines: good });
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        await qc.invalidateQueries({ queryKey: ['orders'] });
        Alert.alert(t('Urgent order sent to the manager'));
        router.replace('/orders/list');
      } catch (e) { Alert.alert(t('Not saved'), t((e as Error).message)); } finally { setBusy(false); }
    })(); } }]);
  };

  const head = (
    <View style={{ gap: space.md, paddingBottom: space.sm }}>
      <Note tone="warn">{t('One urgent order a day. It goes straight to the manager, who accepts or rejects it, even after the ordering time has passed. Write why it cannot wait.')}</Note>
      <Field label={t('Why it cannot wait')} required value={reason} onChangeText={setReason} placeholder={t('e.g. Chicken ran out at 3 pm, Friday night ahead')} maxLength={300} />
      <SearchBox value={search} onChange={setSearch} placeholder={t('Search item or code…')} />
    </View>
  );
  const err = src.error ?? lists.find((l) => l.error)?.error;
  return (
    <Screen>
      <TopBar title={t('Urgent order')} icon="flash" onBack={leave} />
      {err ? <Failed error={err} retry={() => { void src.refetch(); lists.forEach((l) => { void l.refetch(); }); }} /> : !ready ? <Loading /> : (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <FlatList
            data={rows} keyExtractor={(r) => r.k} ListHeaderComponent={head} contentContainerStyle={{ padding: space.lg, paddingBottom: 30 }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
            renderItem={({ item: r }) => r.kind === 'src' ? <View style={[os.row, { paddingTop: space.lg }]}><SourceTag code={r.s.code} /><T weight="700">{t('{src} items', { src: t(srcWord(r.s.code)) })}</T></View>
              : r.kind === 'cat' ? <View style={os.cat}><T size="xs" weight="700" color={color.ink3} style={{ letterSpacing: 0.6 }}>{r.c.toUpperCase()}</T></View>
                : <View style={os.line}><ItemName name={r.i.item_name} ar={r.i.item_name_ar} code={r.i.item_code} /><Stepper value={qty[r.i.id] ?? ''} onChange={(v) => setQty((x) => ({ ...x, [r.i.id]: v }))} label={t('{item} quantity', { item: r.i.item_name })} /></View>}
            ListEmptyComponent={<Empty icon="cube-outline" text={t('No items.')} />}
          />
          <ActionBar summary={bad ? <T size="sm" weight="600" color={color.bad}>{t('Fix invalid quantities (whole numbers only)')}</T> : <T size="sm" weight="600">{good.length ? `${t('{n} item(s)', { n: good.length })} · ${t('{n} units', { n: units })}` : t('Nothing entered yet')}</T>}>
            <Button label={t('Send urgent order')} onPress={send} busy={busy} disabled={!!bad || !good.length || busy} style={{ flex: 1 }} />
          </ActionBar>
        </KeyboardAvoidingView>
      )}
    </Screen>
  );
}
