// One order for a day, factory and warehouse items in one list (the website's DayOrderEditor):
// /orders/day?isNew=1[&date=] starts a new one, /orders/day?date= opens that day's order.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, FlatList, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { ActionBar, Empty, Failed, ItemName, OrderBadge, Stepper, os } from '@/components/OrdersUi';
import { Button, Loading, Note, Screen, SourceTag, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import {
  categoriesOf, dayWord, fillFrom, readDay, sentAllOf, srcWord, startQty, type DayDates, type DayOrder, type DayPart, type Item, type Suggest,
} from '@/lib/orders-core';
import { useSession } from '@/lib/session';
import { color, font, radius, space, text } from '@/lib/theme';

type Row = { k: string; kind: 'part'; p: DayPart } | { k: string; kind: 'cat'; c: string } | { k: string; kind: 'item'; i: Item; p: DayPart } | { k: string; kind: 'none'; p: DayPart };

export default function DayOrderScreen() {
  const prm = useLocalSearchParams<{ date?: string; isNew?: string }>();
  const isNew = prm.isNew === '1';
  const { t, lang, user } = useSession();
  const qc = useQueryClient();
  const today = user?.today ?? riyadhToday();
  const dates = useQuery({ queryKey: ['orders', 'free-dates'], queryFn: () => api<DayDates>('GET', '/api/branch/day-order-dates'), enabled: isNew });
  const [picked, setPicked] = useState<string | undefined>(undefined);
  const startDate = dates.data ? (dates.data.free_dates.includes(prm.date ?? '') ? prm.date : dates.data.suggested_date ?? undefined) : undefined;
  const date = isNew ? (picked ?? startDate) : prm.date;
  const day = useQuery({ queryKey: ['orders', 'day', date], queryFn: () => api<DayOrder>('GET', '/api/branch/day-order?date=' + date), enabled: !!date });
  const parts = day.data?.parts ?? [];
  const lists = useQueries({ queries: parts.map((p) => ({ queryKey: ['items', p.source.id], queryFn: () => api<Item[]>('GET', '/api/items?source=' + p.source.id), staleTime: 10 * 60e3 })) });
  const sugs = useQueries({ queries: parts.map((p) => ({ queryKey: ['orders', 'suggest', p.source.id, date], enabled: p.editable, queryFn: () => api<Suggest>('GET', `/api/branch/suggest?source=${p.source.id}&date=${date}`).catch(() => ({ last: null, usual: null })) })) });
  const itemLists = lists.map((l) => l.data ?? []);
  const ready = !!day.data && lists.every((l) => l.data);

  const [qty, setQty] = useState<Record<number, string>>({});
  const [dirty, setDirty] = useState(false);
  const [search, setSearch] = useState('');
  const [only, setOnly] = useState(false);
  const [busy, setBusy] = useState('');
  const listRef = useRef<FlatList<Row>>(null);
  useEffect(() => { if (day.data) { setQty(startQty(day.data.parts)); setDirty(false); } }, [day.data]);

  const editParts = parts.filter((p) => p.editable);
  // Nothing on this day can change any more: show the order itself.
  useEffect(() => {
    if (!isNew && day.data && !editParts.length) {
      const o = parts.find((p) => p.order)?.order;
      if (o) router.replace({ pathname: '/orders/[id]', params: { id: String(o.id) } });
    }
  }, [day.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const sentAll = sentAllOf(parts);
  const sum = readDay(parts, itemLists, qty);
  const set = (id: number, v: string) => { setQty((q) => ({ ...q, [id]: v })); setDirty(true); };

  const rows = useMemo<Row[]>(() => {
    const w = search.trim().toLowerCase();
    const out: Row[] = [];
    parts.forEach((p, k) => {
      const list = itemLists[k] ?? [];
      const shown = list.filter((i) => (p.editable || Number(qty[i.id]) > 0)
        && (!w || `${i.item_code} ${i.item_name} ${i.item_name_ar ?? ''}`.toLowerCase().includes(w))
        && (!only || Number(qty[i.id]) > 0));
      out.push({ k: 'p' + p.source.id, kind: 'part', p });
      if (!shown.length) { out.push({ k: 'n' + p.source.id, kind: 'none', p }); return; }
      for (const c of categoriesOf(shown)) {
        out.push({ k: `c${p.source.id}-${c}`, kind: 'cat', c });
        for (const i of shown.filter((x) => x.category === c)) out.push({ k: 'i' + i.id, kind: 'item', i, p });
      }
    });
    return out;
  }, [parts, itemLists, search, only, qty]); // eslint-disable-line react-hooks/exhaustive-deps

  const leave = () => {
    const go = () => (router.canGoBack() ? router.back() : router.replace('/orders'));
    if (!dirty) return go();
    Alert.alert(t('Leave without saving?'), t('The quantities you entered are not saved.'), [{ text: t('Stay'), style: 'cancel' }, { text: t('Leave'), style: 'destructive', onPress: go }]);
  };

  const fill = (kind: 'last' | 'usual') => {
    const sug = sugs.map((x) => x.data ?? { last: null, usual: null });
    const apply = () => {
      const r = fillFrom(parts, itemLists, sug, kind, qty);
      if (!r) return Alert.alert(t(kind === 'usual' ? 'Not enough earlier orders on this weekday yet to work out a usual order' : 'No earlier order to copy'));
      setQty(r.qty); setDirty(true);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Alert.alert(t('{n} items filled — check and send', { n: r.n }));
    };
    if (sum.lines.length) Alert.alert(t('Replace the quantities you entered?'), '', [{ text: t('Cancel'), style: 'cancel' }, { text: t('Replace'), onPress: apply }]);
    else apply();
  };

  const save = async (submit: boolean) => {
    if (!date) return;
    const run = async () => {
      setBusy(submit ? 'submit' : 'save');
      try {
        await api('PUT', '/api/branch/day-order', { date, submit, lines: sum.lines.map(({ item_id, quantity }) => ({ item_id, quantity })) });
        setDirty(false);
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        await qc.invalidateQueries({ queryKey: ['orders'] });
        if (submit) {
          const went = [...new Set(sum.per.map((x) => t(srcWord(x.source.code)).toLowerCase()))].join(t(' and '));
          Alert.alert(sentAll ? t('Changes saved') : t('Order sent to the {to}', { to: went }));
          router.replace('/orders');
        } else {
          Alert.alert(t('Draft saved — not sent yet'));
          if (isNew) router.replace({ pathname: '/orders/day', params: { date } });
        }
      } catch (e) { Alert.alert(t('Not saved'), t((e as Error).message)); } finally { setBusy(''); }
    };
    if (!submit) return run();
    const lines = sum.per.map((x) => t('To the {src} manager · {n} item(s)', { src: t(srcWord(x.source.code)).toLowerCase(), n: x.n })).join('\n');
    Alert.alert(t(sentAll ? 'Save changes to this order?' : 'Send this order?'), `${fmtDate(date)} · ${t('Each part can still be changed until its manager accepts it.')}\n\n${lines}`,
      [{ text: t('Cancel'), style: 'cancel' }, { text: t(sentAll ? 'Save changes' : 'Send order'), onPress: () => { void run(); } }]);
  };

  const title = t(isNew ? 'Start new order' : sentAll ? 'Edit order' : 'New order');
  if (isNew && dates.data && !dates.data.free_dates.length) {
    return (
      <Screen><TopBar title={title} icon="cart" onBack={leave} />
        <View style={os.wrap}><Note tone="warn">{t('There is no day you can start a new order for: every day in the next 7 days already has an order, or an order is still waiting for approval. Change that order instead.')}</Note></View>
      </Screen>
    );
  }
  const err = dates.error || day.error || lists.find((l) => l.error)?.error;
  const dw = (d: string) => { const w = dayWord(d, today, lang); return (w.phrase ? t(w.phrase) : w.word) + ' · ' + fmtDate(d); };

  const head = (
    <View style={{ gap: space.md, paddingBottom: space.sm }}>
      {isNew && dates.data ? (
        <View style={{ gap: 6 }}>
          <T size="sm" weight="500" color={color.ink2}>{t('Order date')}</T>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {dates.data.free_dates.map((d) => {
              const on = d === date;
              return (
                <Pressable key={d} onPress={() => { if (d === date) return; const go = () => { setPicked(d); setDirty(false); }; if (dirty) Alert.alert(t('Leave without saving?'), t('The quantities you entered are not saved.'), [{ text: t('Stay'), style: 'cancel' }, { text: t('Leave'), style: 'destructive', onPress: go }]); else go(); }}
                  style={[s.date, on && s.dateOn]} accessibilityRole="tab" accessibilityState={{ selected: on }}>
                  <T size="sm" weight="600" color={on ? '#fff' : color.ink2}>{dw(d)}</T>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      ) : date ? <T size="md" weight="700">{dw(date)}</T> : null}
      {day.data?.deadline ? <T size="sm" muted>{t('Ordering for this day closes {at}', { at: fmtDateTime(day.data.deadline) })}</T> : null}
      {sugs.some((x) => x.data?.last) ? (
        <View style={{ gap: 6 }}>
          <T size="sm" weight="600">{t('Quick fill')}</T>
          <View style={os.row}>
            <Button small kind="plain" label={t('Same as last order')} onPress={() => fill('last')} style={{ flex: 1 }} />
            <Button small kind="plain" label={t('Usual for this weekday')} onPress={() => fill('usual')} style={{ flex: 1 }} />
          </View>
        </View>
      ) : null}
      {ready && !editParts.length ? <Note tone="warn">{t('Nothing on this day can be changed any more.')}</Note> : null}
      <View style={s.search}>
        <Ionicons name="search" size={17} color={color.ink3} />
        <TextInput value={search} onChangeText={setSearch} placeholder={t('Search item or code…')} placeholderTextColor={color.ink4} autoCorrect={false}
          style={[s.searchIn, { fontFamily: font(lang), textAlign: lang === 'ar' ? 'right' : 'left' }]} />
        {search ? <Pressable onPress={() => setSearch('')} hitSlop={10}><Ionicons name="close-circle" size={17} color={color.ink3} /></Pressable> : null}
      </View>
      <View style={os.row}>
        <Pressable onPress={() => setOnly(!only)} style={[s.flag, only && s.flagOn]} accessibilityRole="checkbox" accessibilityState={{ checked: only }}>
          <Ionicons name={only ? 'checkbox' : 'square-outline'} size={16} color={only ? color.accent : color.ink3} />
          <T size="sm" weight="600" color={only ? color.accent : color.ink2}>{t('Only items I entered')}</T>
        </Pressable>
        <View style={{ flex: 1 }} />
        {parts.length > 1 ? parts.map((p) => (
          <Pressable key={p.source.id} onPress={() => { const i = rows.findIndex((r) => r.kind === 'part' && r.p.source.id === p.source.id); if (i >= 0) listRef.current?.scrollToIndex({ index: i, animated: true }); }} hitSlop={6} accessibilityRole="button">
            <SourceTag code={p.source.code} />
          </Pressable>
        )) : null}
      </View>
    </View>
  );

  const render = ({ item: r }: { item: Row }) => {
    if (r.kind === 'part') {
      const p = r.p;
      return (
        <View style={s.partHead}>
          <View style={os.row}><SourceTag code={p.source.code} /><T weight="700">{t('{src} items', { src: t(srcWord(p.source.code)) })}</T>{p.order ? <OrderBadge status={p.order.status} /> : null}</View>
          <T size="sm" muted>{p.editable ? t(p.order?.status === 'SUBMITTED' ? 'Sent — you can still change it' : 'Goes to the {src} manager', { src: t(srcWord(p.source.code)).toLowerCase() }) : t(p.reason ?? '')}</T>
        </View>
      );
    }
    if (r.kind === 'cat') return <View style={os.cat}><T size="xs" weight="700" color={color.ink3} style={{ letterSpacing: 0.6 }}>{r.c.toUpperCase()}</T></View>;
    if (r.kind === 'none') return <T muted style={{ paddingVertical: space.md }}>{t(r.p.editable ? 'No items.' : 'Nothing ordered.')}</T>;
    const i = r.i;
    return (
      <View style={os.line}>
        <ItemName name={i.item_name} ar={i.item_name_ar} code={i.item_code} />
        {r.p.editable
          ? <Stepper value={qty[i.id] ?? ''} onChange={(v) => set(i.id, v)} label={t('{item} quantity', { item: i.item_name })} />
          : <T weight="700">{qty[i.id] || '0'}</T>}
      </View>
    );
  };

  return (
    <Screen>
      <TopBar title={title} icon="cart" onBack={leave} />
      {err ? <Failed error={err} retry={() => { void dates.refetch(); void day.refetch(); lists.forEach((l) => { void l.refetch(); }); }} /> : !ready ? <Loading /> : (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <FlatList
            ref={listRef} data={rows} keyExtractor={(r) => r.k} renderItem={render} ListHeaderComponent={head}
            contentContainerStyle={{ padding: space.lg, paddingBottom: 30 }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
            onScrollToIndexFailed={(x) => listRef.current?.scrollToOffset({ offset: x.averageItemLength * x.index, animated: true })}
            ListEmptyComponent={<Empty icon="cube-outline" text={t('No items.')} />}
          />
          {editParts.length ? (
            <ActionBar summary={
              sum.bad ? <T size="sm" weight="600" color={color.bad}>{t('Fix invalid quantities (whole numbers only)')}</T>
                : <T size="sm" weight="600">{[...sum.per.map((x) => t('{src}: {n} item(s)', { src: t(srcWord(x.source.code)), n: x.n })), t('{n} units', { n: sum.units })].join('  ·  ') || t('Nothing entered yet')}</T>
            }>
              {sentAll
                ? <Button label={t('Save changes')} onPress={() => { void save(true); }} busy={busy === 'submit'} disabled={!!sum.bad || !sum.lines.length || !!busy} style={{ flex: 1 }} />
                : (<>
                  <Button kind="plain" label={t('Save draft')} onPress={() => { void save(false); }} busy={busy === 'save'} disabled={!!sum.bad || !!busy} style={{ flex: 1 }} />
                  <Button label={t('Send order')} onPress={() => { void save(true); }} busy={busy === 'submit'} disabled={!!sum.bad || !sum.lines.length || !!busy} style={{ flex: 1 }} />
                </>)}
            </ActionBar>
          ) : null}
        </KeyboardAvoidingView>
      )}
    </Screen>
  );
}

const s = StyleSheet.create({
  date: { paddingHorizontal: 14, height: 36, borderRadius: 18, justifyContent: 'center', backgroundColor: color.panel, borderWidth: 1, borderColor: color.line2 },
  dateOn: { backgroundColor: color.accent, borderColor: color.accent },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, height: 40, borderRadius: radius.lg, backgroundColor: color.panel, borderWidth: 1, borderColor: color.line2 },
  searchIn: { flex: 1, fontSize: text.base, color: color.ink },
  flag: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, height: 32, borderRadius: 16, borderWidth: 1, borderColor: color.line2, backgroundColor: color.panel },
  flagOn: { borderColor: color.accent, backgroundColor: color.goldTint },
  partHead: { gap: 4, paddingTop: space.lg, paddingBottom: space.sm, borderBottomWidth: 2, borderBottomColor: color.line2 },
});
