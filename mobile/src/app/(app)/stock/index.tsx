// Warehouse or factory "Inventory" (the website's #/inventory): stock worked out from every movement, reorder
// alerts, search, category and "Only items to reorder"; tap an item to see its ledger and set its reorder level.
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Choose } from '@/components/Choose';
import { Empty, Failed, ItemName, os } from '@/components/OrdersUi';
import { SearchBox, Toggle } from '@/components/StockUi';
import { Badge, Button, Loading, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { categoriesOf } from '@/lib/orders-core';
import { ALERT, filterInv, invAlert, type InvRow } from '@/lib/stock-core';
import { useSession } from '@/lib/session';
import { color, radius, space } from '@/lib/theme';

export default function Inventory() {
  const p = useLocalSearchParams<{ filter?: string; q?: string; cat?: string }>();
  const { t, user } = useSession();
  const insets = useSafeAreaInsets();
  const q = useQuery({ queryKey: ['inventory'], queryFn: () => api<InvRow[]>('GET', '/api/inventory') });
  useFocusEffect(useCallback(() => { void q.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const [search, setSearch] = useState(p.q ?? '');
  const [cat, setCat] = useState(p.cat ?? '');
  const [reorder, setReorder] = useState(p.filter === 'reorder');
  const rows = useMemo(() => filterInv(q.data ?? [], { q: search, cat, reorder }), [q.data, search, cat, reorder]);
  const nRe = (q.data ?? []).filter((r) => r.needs_reorder).length;

  const head = (
    <View style={{ gap: space.md, marginBottom: space.xs }}>
      <T muted>{t('Calculated from transactions — tap an item to see why. Set “Reorder at” to be alerted before an item runs out.')}</T>
      <View style={os.row}>
        <Button small kind="plain" label={t('Stock count')} icon="calculator" onPress={() => router.push('/stock/count')} style={{ flex: 1 }} />
        <Button small kind="plain" label={t('Expiry Dates')} icon="time" onPress={() => router.push('/stock/expiry')} style={{ flex: 1 }} />
        <Button small kind="plain" label={t('Write-offs')} icon="pricetag" onPress={() => router.push('/stock/adjust')} style={{ flex: 1 }} />
      </View>
      {nRe && user?.role === 'WAREHOUSE_MANAGER' ? (
        <Button small label={t('Ask for a quotation')} icon="paper-plane" style={{ alignSelf: 'flex-start' }}
          onPress={() => router.push({ pathname: '/quotes/new', params: { item: (q.data ?? []).filter((r) => r.needs_reorder).slice(0, 40).map((r) => r.id).join(',') } })} />
      ) : null}
      <SearchBox value={search} onChange={setSearch} placeholder={t('Search code or name…')} />
      <Choose label={t('Category')} value={cat} onChange={setCat} options={[{ value: '', label: t('All categories') }, ...categoriesOf(q.data ?? []).map((c) => ({ value: c, label: c }))]} />
      <View style={os.row}>
        <Toggle on={reorder} onChange={setReorder} label={t('Only items to reorder') + ` (${nRe})`} tone={color.warn} />
        <View style={{ flex: 1 }} />
        {q.data ? <T size="sm" muted>{t('{n} item(s)', { n: rows.length })}</T> : null}
      </View>
    </View>
  );

  return (
    <Screen>
      <TopBar title={t('Inventory')} icon="cube" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      {q.isPending ? <Loading /> : q.isError ? <Failed error={q.error} retry={() => { void q.refetch(); }} /> : (
        <FlatList
          data={rows} keyExtractor={(r) => String(r.id)} ListHeaderComponent={head} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
          contentContainerStyle={{ padding: space.lg, gap: space.sm, paddingBottom: insets.bottom + 40 }}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }} tintColor={color.accent} />}
          renderItem={({ item: r }) => {
            const a = invAlert(r);
            return (
              <Pressable onPress={() => router.push({ pathname: '/stock/item/[id]', params: { id: String(r.id) } })} accessibilityRole="button"
                style={({ pressed }) => [s.row, (r.needs_reorder || r.stock < 0) && s.warn, pressed && { opacity: 0.75 }]}>
                <View style={{ flex: 1, gap: 4 }}>
                  <ItemName name={r.item_name} ar={r.item_name_ar} code={r.item_code} />
                  <View style={[os.row, { flexWrap: 'wrap' }]}>
                    {a ? <Badge tone={ALERT[a][1]} label={t(ALERT[a][0])} /> : null}
                    {!r.orderable ? <Badge label={t('Internal — not orderable')} /> : null}
                    <T size="xs" muted>{r.category + (r.last_movement ? ' · ' + fmtDateTime(r.last_movement) : '')}</T>
                  </View>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <T size="lg" weight="700" color={r.stock <= 0 ? color.bad : color.ink}>{String(r.stock)}</T>
                  <T size="xs" muted>{r.unit + (r.reorder_level !== null ? ' · ' + t('reorder at {n}', { n: r.reorder_level }) : '')}</T>
                </View>
              </Pressable>
            );
          }}
          ListEmptyComponent={<Empty icon="cube-outline" text={t('No items match.')} />}
        />
      )}
    </Screen>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md, borderRadius: radius.lg, borderWidth: 1, borderColor: color.line, backgroundColor: color.panel },
  warn: { borderColor: color.warn, backgroundColor: color.warnSoft },
});
