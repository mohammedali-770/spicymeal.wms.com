// Warehouse or factory "Stock Count" (the website's #/count): type what is physically there; the variance against
// the system figure is posted only when you confirm. "Today's list" shows the items counted longest ago.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, FlatList, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { DateTimeField } from '@/components/DateTimeField';
import { ActionBar, Empty, Failed, ItemName, Stepper, os } from '@/components/OrdersUi';
import { SearchBox, Toggle } from '@/components/StockUi';
import { Button, Card, Field, Loading, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import { categoriesOf } from '@/lib/orders-core';
import { COUNT_REASONS, filterInv, readCount, type CountRow, type InvRow } from '@/lib/stock-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function StockCount() {
  const { t, user } = useSession();
  const qc = useQueryClient();
  const today = user?.today ?? riyadhToday();
  const inv = useQuery({ queryKey: ['inventory'], queryFn: () => api<InvRow[]>('GET', '/api/inventory') });
  const hist = useQuery({ queryKey: ['stock-counts'], queryFn: () => api<CountRow[]>('GET', '/api/stock-counts') });
  const sugg = useQuery({ queryKey: ['stock-counts', 'suggest'], queryFn: () => api<{ item_id: number }[]>('GET', '/api/stock-counts/suggest?n=10') });
  const [date, setDate] = useState(today);
  const [reason, setReason] = useState('');
  const [search, setSearch] = useState('');
  const [cat, setCat] = useState('');
  const [only, setOnly] = useState(false);
  const [todays, setTodays] = useState(false);
  const [phys, setPhys] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false);
  const [showHist, setShowHist] = useState(false);
  const dirty = Object.values(phys).some((v) => v.trim() !== '');
  const want = new Set((sugg.data ?? []).map((x) => x.item_id));
  const rows = useMemo(() => filterInv(inv.data ?? [], { q: search, cat }).filter((r) => (!only || (phys[r.id] ?? '').trim() !== '') && (!todays || want.has(r.id))),
    [inv.data, search, cat, only, todays, phys, sugg.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const r = readCount(inv.data ?? [], phys);

  const leave = () => {
    const go = () => (router.canGoBack() ? router.back() : router.replace('/stock'));
    if (!dirty) return go();
    Alert.alert(t('Leave without saving?'), t('The quantities you entered are not saved.'), [{ text: t('Stay'), style: 'cancel' }, { text: t('Leave'), style: 'destructive', onPress: go }]);
  };
  const confirm = () => {
    if (!reason.trim()) return Alert.alert(t('Enter a reason for this count'));
    const adj = r.lines.filter((l) => l.d);
    const body = t('Reason: {reason}. System quantities are re-checked at confirmation.', { reason: reason.trim() }) + '\n\n'
      + (adj.length ? adj.slice(0, 15).map((l) => `${l.row.item_code} ${l.row.item_name}: ${l.sys} → ${l.physical_quantity} (${l.d > 0 ? '+' : ''}${l.d})`).join('\n') + (adj.length > 15 ? `\n+ ${adj.length - 15}` : '')
        : t('All counted items match the system.'));
    Alert.alert(t('Confirm stock count?'), body, [{ text: t('Cancel'), style: 'cancel' }, {
      text: adj.length ? t(adj.length > 1 ? 'Confirm & post {n} adjustments' : 'Confirm & post {n} adjustment', { n: adj.length }) : t('Confirm count'), onPress: async () => {
        setBusy(true);
        try {
          const res = await api<{ counted: number; adjusted: number }>('POST', '/api/stock-counts', { date, reason: reason.trim(), lines: r.lines.map(({ item_id, physical_quantity }) => ({ item_id, physical_quantity })) });
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          setPhys({});
          await qc.invalidateQueries({ queryKey: ['inventory'] }); await qc.invalidateQueries({ queryKey: ['stock-counts'] });
          Alert.alert(t('{n} counted · {m} adjusted', { n: res.counted, m: res.adjusted }));
        } catch (e) { Alert.alert(t('Not saved'), t((e as Error).message)); } finally { setBusy(false); }
      },
    }]);
  };

  const head = (
    <View style={{ gap: space.md, marginBottom: space.sm }}>
      <T muted>{t('Enter physical counts — adjustments are posted only when you confirm')}</T>
      <View style={os.row}><T size="sm" weight="500" color={color.ink2}>{t('Count date')}</T><DateTimeField mode="date" label={t('Count date')} value={date} onChange={(v) => v && setDate(v > today ? today : v)} /></View>
      <Field label={t('Reason (required)')} value={reason} onChangeText={setReason} placeholder={t('e.g. Monthly count')} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        {COUNT_REASONS.map((x) => (
          <Pressable key={x} onPress={() => setReason(t(x))} style={s.chip} accessibilityRole="button"><T size="sm" weight="600" color={color.ink2}>{t(x)}</T></Pressable>
        ))}
      </ScrollView>
      <SearchBox value={search} onChange={setSearch} placeholder={t('Search code or name…')} />
      <Choose label={t('Category')} value={cat} onChange={setCat} options={[{ value: '', label: t('All categories') }, ...categoriesOf(inv.data ?? []).map((c) => ({ value: c, label: c }))]} />
      <View style={[os.row, { flexWrap: 'wrap' }]}>
        <Toggle on={only} onChange={setOnly} label={t('Only counted')} />
        <Toggle on={todays} onChange={(v) => { setTodays(v); if (v && !reason) setReason(t('Daily count')); }} label={t('Today’s list ({n})', { n: sugg.data?.length ?? 0 })} />
      </View>
    </View>
  );
  const foot = (
    <Card title={t('Recent counts')} right={<Button small kind="plain" label={t(showHist ? 'Hide' : 'Show')} onPress={() => setShowHist(!showHist)} />} style={{ marginTop: space.md }}>
      {showHist ? (hist.data ?? []).slice(0, 30).map((h) => (
        <View key={h.id} style={s.hist}>
          <View style={os.row}>
            <T weight="600" style={{ flex: 1 }} numberOfLines={1}>{h.item_code + ' ' + h.item_name}</T>
            <T weight="700" color={h.variance < 0 ? color.bad : h.variance > 0 ? color.ok : color.ink}>{(h.variance > 0 ? '+' : '') + h.variance}</T>
          </View>
          <T size="xs" muted>{`${fmtDate(h.count_date)} · ${h.system_quantity} → ${h.physical_quantity} · ${h.reason} · ${h.created_by_name}`}</T>
        </View>
      )) : <T size="sm" muted>{t('{n} count line(s)', { n: hist.data?.length ?? 0 })}</T>}
    </Card>
  );

  return (
    <Screen>
      <TopBar title={t('Stock Count')} icon="calculator" onBack={leave} />
      {inv.isPending ? <Loading /> : inv.isError ? <Failed error={inv.error} retry={() => { void inv.refetch(); }} /> : (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <FlatList
            data={rows} keyExtractor={(x) => String(x.id)} ListHeaderComponent={head} ListFooterComponent={foot}
            contentContainerStyle={{ padding: space.lg, paddingBottom: 30 }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
            renderItem={({ item: x }) => {
              const v = phys[x.id] ?? '';
              const sys = x.stock + x.awaiting_dispatch;
              const d = /^\d+$/.test(v.trim()) ? Number(v) - sys : null;
              return (
                <View style={[os.line, d ? { backgroundColor: color.warnSoft } : null]}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <ItemName name={x.item_name} ar={x.item_name_ar} code={x.item_code} />
                    <T size="xs" muted>{t('System') + ' ' + sys + (x.awaiting_dispatch ? ' · ' + t('incl. {n} not yet dispatched', { n: x.awaiting_dispatch }) : '') + (d !== null ? ' · ' : '')}
                      {d !== null ? <T size="xs" weight="700" color={d < 0 ? color.bad : d > 0 ? color.ok : color.ink2}>{(d > 0 ? '+' : '') + d}</T> : null}</T>
                  </View>
                  <Stepper value={v} onChange={(n) => setPhys((p) => ({ ...p, [x.id]: n }))} label={t('Physical: {item}', { item: x.item_name })} placeholder="—" />
                </View>
              );
            }}
            ListEmptyComponent={<Empty icon="cube-outline" text={t('No items match.')} />}
          />
          <ActionBar summary={r.bad ? <T size="sm" weight="600" color={color.bad}>{t('Whole numbers only')}</T>
            : <T size="sm" weight="600">{t('{n} counted · {m} with variance', { n: r.lines.length, m: r.adjusted })}</T>}>
            <Button label={t('Review & confirm')} onPress={confirm} busy={busy} disabled={!!r.bad || !r.lines.length} style={{ flex: 1 }} />
          </ActionBar>
        </KeyboardAvoidingView>
      )}
    </Screen>
  );
}

const s = StyleSheet.create({
  chip: { paddingHorizontal: 12, height: 30, borderRadius: 15, justifyContent: 'center', backgroundColor: color.chip },
  hist: { gap: 2, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: color.line },
});
