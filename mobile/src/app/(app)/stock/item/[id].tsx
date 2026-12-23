// One item's stock ledger (the website's #/inventory/:id): every movement with its source and running balance,
// and the item's unit and reorder level.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { Failed, os } from '@/components/OrdersUi';
import { Stat, Stats } from '@/components/StockUi';
import { Button, Card, Field, Loading, Note, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { needsReorder, parseLevel, txLabel, txRef, UNITS, type Ledger } from '@/lib/stock-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function ItemLedger() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, lang, user } = useSession();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['inventory', id], queryFn: () => api<Ledger>('GET', '/api/inventory/' + id) });
  const l = q.data;
  const [level, setLevel] = useState('');
  const [unit, setUnit] = useState('');
  const [busy, setBusy] = useState('');
  const [more, setMore] = useState(50);
  useEffect(() => { if (l) { setLevel(l.item.reorder_level === null ? '' : String(l.item.reorder_level)); setUnit(l.item.unit); } }, [l]);

  const saveLevel = async () => {
    const v = parseLevel(level);
    if (v === undefined) return Alert.alert(t('Reorder level must be a whole number'));
    setBusy('rl');
    try {
      const r = await api<{ reorder_level: number | null }>('PUT', `/api/items/${id}/reorder`, { reorder_level: level.trim() });
      await qc.invalidateQueries({ queryKey: ['inventory'] });
      Alert.alert(r.reorder_level === null ? t('Reorder alert removed') : t('Alert when stock ≤ {n}', { n: r.reorder_level }));
    } catch (e) { Alert.alert(t('Not saved'), t((e as Error).message)); } finally { setBusy(''); }
  };
  const saveUnit = async (u: string) => {
    setUnit(u); setBusy('unit');
    try { await api('PUT', `/api/items/${id}/unit`, { unit: u }); await qc.invalidateQueries({ queryKey: ['inventory'] }); await qc.invalidateQueries({ queryKey: ['items'] }); Alert.alert(t('Unit saved')); }
    catch (e) { Alert.alert(t('Not saved'), t((e as Error).message)); } finally { setBusy(''); }
  };

  return (
    <Screen>
      <TopBar title={l ? l.item.item_code : t('Item')} icon="cube" onBack={() => (router.canGoBack() ? router.back() : router.replace('/stock'))} />
      {q.isPending ? <Loading /> : q.isError ? <Failed error={q.error} retry={() => { void q.refetch(); }} /> : l ? (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 60 }]} keyboardShouldPersistTaps="handled"
            refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }} tintColor={color.accent} />}>
            <View style={{ gap: 2 }}>
              <T size="lg" weight="700">{lang === 'ar' && l.item.item_name_ar ? l.item.item_name_ar : l.item.item_name}</T>
              <T size="sm" muted>{[lang === 'ar' ? l.item.item_name : l.item.item_name_ar, l.item.category].filter(Boolean).join(' · ')}</T>
            </View>
            <Stats>
              <Stat value={String(l.stock)} label={t('Current stock') + ' · ' + l.item.unit} hot={needsReorder(l.stock, l.item.reorder_level)} />
              <Stat value={String(l.transactions.length)} label={t('Transactions')} />
            </Stats>
            {needsReorder(l.stock, l.item.reorder_level) ? <Note tone="warn">{t('Reorder now: stock {n} is at or below the reorder level ({level}).', { n: l.stock, level: l.item.reorder_level ?? 0 })}</Note> : null}
            {user?.role === 'WAREHOUSE_MANAGER' ? <Button small label={t('Ask for a quotation')} icon="paper-plane" style={{ alignSelf: 'flex-start' }} onPress={() => router.push({ pathname: '/quotes/new', params: { item: String(l.item.id) } })} /> : null}
            <Card>
              <View style={[os.row, { alignItems: 'flex-end' }]}>
                <View style={{ flex: 1 }}><Field label={t('Reorder at')} value={level} onChangeText={setLevel} keyboardType="number-pad" placeholder={t('no alert')} /></View>
                <Button small label={t('Save')} onPress={() => { void saveLevel(); }} busy={busy === 'rl'} />
              </View>
              <Choose label={t('Unit')} value={unit} onChange={(u) => { void saveUnit(u); }} options={[...new Set([...UNITS, l.item.unit])].map((u) => ({ value: u, label: u }))} />
            </Card>
            <Card title={t('Stock ledger')}>
              <T size="sm" muted>{t('Newest first · every change and its source')}</T>
              {l.transactions.slice(0, more).map((x) => {
                const ref = txRef(x);
                return (
                  <View key={x.id} style={s.tx}>
                    <View style={os.row}>
                      <T weight="600" style={{ flex: 1 }}>{t(txLabel(x))}</T>
                      <T weight="700" color={x.direction > 0 ? color.ok : color.bad}>{(x.direction > 0 ? '+' : '−') + x.quantity}</T>
                      <T weight="700" style={{ minWidth: 56, textAlign: 'right' }}>{String(x.balance)}</T>
                    </View>
                    {ref.order
                      ? <Pressable onPress={() => router.push({ pathname: '/orders/[id]', params: { id: String(ref.order) } })} accessibilityRole="link"><T size="sm" weight="600" color={color.accent}>{t(ref.phrase, ref.vars)}</T></Pressable>
                      : ref.phrase ? <T size="sm">{t(ref.phrase, ref.vars)}</T> : null}
                    <T size="xs" muted>{fmtDateTime(x.created_at) + ' · ' + x.created_by_name + (x.note && !ref.phrase.includes(x.note) ? ' · ' + x.note : '')}</T>
                  </View>
                );
              })}
              {!l.transactions.length ? <T muted>{t('No movements yet.')}</T> : null}
              {l.transactions.length > more ? <Button small kind="plain" label={t('Show more')} onPress={() => setMore(more + 100)} /> : null}
            </Card>
          </ScrollView>
        </KeyboardAvoidingView>
      ) : null}
    </Screen>
  );
}

const s = StyleSheet.create({
  tx: { gap: 2, paddingVertical: space.sm, borderBottomWidth: 1, borderBottomColor: color.line },
});
