// Items (the website's #/items, administrator only): what the warehouse and the factory stock and supply. Add an item
// or edit one; a code never changes and items are never deleted, only switched off.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { FormSheet, type SheetField, type SheetSpec } from '@/components/FormSheet';
import { Chips, Empty, Failed, os } from '@/components/OrdersUi';
import { SearchBox } from '@/components/StockUi';
import { Badge, Button, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { categoriesFor, itemBody, matches, type AdminItem } from '@/lib/admin-core';
import { api } from '@/lib/api';
import { srcWord, type Source } from '@/lib/orders-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function AdminItems() {
  const { t, lang } = useSession();
  const qc = useQueryClient();
  const p = useLocalSearchParams<{ source?: string }>();
  const r = useQuery({ queryKey: ['admin', 'items'], queryFn: () => api<AdminItem[]>('GET', '/api/admin/items') });
  const srcs = useQuery({ queryKey: ['sources'], queryFn: () => api<Source[]>('GET', '/api/sources'), staleTime: 10 * 60e3 });
  const [q, setQ] = useState('');
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const first = srcs.data?.[0];
  const src = Number(p.source) || first?.id || 0;
  const rows = useMemo(() => (r.data ?? []).filter((i) => i.warehouse_id === src), [r.data, src]);
  const shown = rows.filter((i) => matches(q, i.item_code, i.item_name, i.item_name_ar));
  const cats = categoriesFor(rows);
  const yesNo = [{ value: '1', label: t('Yes') }, { value: '0', label: t('No') }];

  const fields = (it: AdminItem | null): SheetField[] => [
    ...(it ? [] : [{ name: 'item_code', label: t('Code'), required: true, placeholder: src === first?.id ? 'W0090' : 'F0040', max: 20 }]),
    { name: 'item_name', label: t('English name'), required: true, value: it?.item_name, max: 80 },
    { name: 'item_name_ar', label: t('Arabic name'), value: it?.item_name_ar ?? '', max: 80 },
    { name: 'category', label: t('Category'), kind: 'choose', value: it?.category ?? cats[0] ?? '', options: cats.map((c) => ({ value: c, label: c })) },
    { name: 'new_category', label: t('…or a new category'), placeholder: t('Leave empty to use the list'), max: 40 },
    { name: 'unit', label: t('Unit'), value: it?.unit ?? 'unit', placeholder: t('carton, kg, bag…'), max: 20 },
    { name: 'barcode', label: t('Barcode on the carton (optional)'), value: it?.barcode ?? '', placeholder: t('Scan or type it'), max: 60 },
    { name: 'orderable', label: t('Branches can order it'), kind: 'choose', required: true, value: it ? String(it.orderable) : '1', options: yesNo },
    ...(it ? [{ name: 'active', label: t('In use'), kind: 'choose' as const, required: true, value: String(it.active), options: yesNo }] : []),
  ];
  const add = () => setSheet({
    title: `${t('Add item')} · ${t(srcWord(srcs.data?.find((s) => s.id === src)?.code))}`, ok: t('Add item'), done: 'Item added', fields: fields(null),
    save: async (v) => { await api('POST', '/api/admin/items', { ...itemBody(v, true), warehouse_id: src }); },
  });
  const edit = (it: AdminItem) => setSheet({
    title: `${t('Edit')} ${it.item_code}`, ok: t('Save'), done: 'Saved', fields: fields(it),
    save: async (v) => { await api('PUT', `/api/admin/items/${it.id}`, itemBody(v, false)); },
  });

  return (
    <Screen>
      <TopBar title={t('Items')} icon="cube-outline" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Items')} sub={t('What the warehouse and the factory stock and supply')} icon="cube-outline" />
        {srcs.data && srcs.data.length > 1 ? (
          <Chips items={srcs.data.map((s) => [String(s.id), t(srcWord(s.code))] as [string, string])} value={String(src)} onChange={(v) => router.setParams({ source: v })} />
        ) : null}
        <Button icon="add" label={t('Add item')} onPress={add} disabled={!src} />
        <SearchBox value={q} onChange={setQ} placeholder={t('Search code or name…')} />
        {r.isPending || srcs.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} />
          : !shown.length ? <Empty icon="cube-outline" text={t(rows.length ? 'Nothing matches your search.' : 'No items yet.')} /> : (
          <Card>
            {shown.map((i) => (
              <View key={i.id} style={{ paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: color.line, gap: 4, opacity: i.active ? 1 : 0.6 }}>
                <View style={os.row}>
                  <T size="sm" weight="700" color={color.ink3}>{i.item_code}</T>
                  <T weight="700" style={{ flex: 1 }}>{lang === 'ar' && i.item_name_ar ? i.item_name_ar : i.item_name}</T>
                  <Badge label={t(i.active ? 'In use' : 'Not in use')} tone={i.active ? 'ok' : 'plain'} />
                </View>
                <T size="sm" muted>{[i.category, i.unit, t(i.orderable ? 'Branches order it' : 'Branches cannot order it'), i.barcode ? `${t('Barcode')} ${i.barcode}` : ''].filter(Boolean).join(' · ')}</T>
                <View style={[os.row, { gap: space.xs }]}><Button small kind="plain" icon="create-outline" label={t('Edit')} onPress={() => edit(i)} /></View>
              </View>
            ))}
          </Card>
        )}
        <Note tone="info">{t('An item\'s code cannot be changed, and items are never deleted: switch one off instead so its history stays. Cost prices are set by accounts under Item Costs.')}</Note>
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void qc.invalidateQueries({ queryKey: ['admin', 'items'] }); void qc.invalidateQueries({ queryKey: ['items'] }); Alert.alert(t(msg)); }} />
    </Screen>
  );
}
