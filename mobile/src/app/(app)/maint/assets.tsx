// Vehicles & Equipment, native (the website's Assets, the supervisor's register): what maintenance looks after, where
// it is, its state and warranty. Find, filter, scan a label, add, and print QR labels for what is shown.
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Alert, FlatList, RefreshControl, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Choose } from '@/components/Choose';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { AssetCard, assetSheet, ScanButton } from '@/components/MaintRegUi';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { SearchBox, Stat, Stats } from '@/components/StockUi';
import { Button, Loading, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import type { Meta } from '@/lib/maint-core';
import { A_STATE, assetCounts, assetMatch, places, type Asset } from '@/lib/maint-reg-core';
import { useSession } from '@/lib/session';
import { space } from '@/lib/theme';

type AMeta = Meta & { asset_types: { code: string; label: string }[] };

export default function Assets() {
  const p = useLocalSearchParams<{ status?: string }>();
  const { t, user } = useSession();
  const insets = useSafeAreaInsets();
  const sup = user?.role === 'MAINT_SUPERVISOR';
  const meta = useQuery({ queryKey: ['maint', 'meta'], queryFn: () => api<AMeta>('GET', '/api/maint/meta') });
  const list = useQuery({ queryKey: ['maint', 'assets'], queryFn: () => api<Asset[]>('GET', '/api/maint/assets') });
  const drivers = useQuery({ queryKey: ['drivers'], queryFn: () => api<{ id: number; name: string }[]>('GET', '/api/drivers'), enabled: sup });
  useFocusEffect(useCallback(() => { void list.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const [f, setF] = useState({ q: '', type: '', place: '', status: p.status ?? 'LIVE' });
  const set = (k: keyof typeof f) => (v: string) => setF((o) => ({ ...o, [k]: v }));
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const all = list.data ?? [];
  const rows = useMemo(() => all.filter((a) => assetMatch(a, f)), [all, f]);
  const c = assetCounts(all);
  const m = meta.data;

  const head = (
    <View style={{ gap: space.md, paddingBottom: space.sm }}>
      <T muted>{t('Everything maintenance looks after: where it is, its state, warranty and what it has cost')}</T>
      <Stats>
        <Stat value={String(c.working)} label={t('Working')} />
        <Stat value={String(c.down)} label={t('Out of order')} hot={c.down > 0} />
        <Stat value={String(c.repair)} label={t('Under repair')} />
        <Stat value={String(c.ending)} label={t('Warranty ending in 30 days')} hot={c.ending > 0} />
      </Stats>
      <View style={[os.row, { flexWrap: 'wrap' }]}>
        <ScanButton small />
        {sup ? <Button small kind="plain" icon="qr-code-outline" label={t('Print labels')} disabled={!rows.length}
          onPress={() => router.push({ pathname: '/maint/labels', params: { ids: rows.map((a) => a.id).join(',') } })} /> : null}
        {sup ? <Button small icon="add" label={t('Add')} disabled={!m}
          onPress={() => m && setSheet(assetSheet(m, drivers.data ?? [], null, t, (r) => setTimeout(() => router.push({ pathname: '/maint/asset/[id]', params: { id: String(r.id) } }), 300)))} /> : null}
      </View>
      <SearchBox value={f.q} onChange={set('q')} placeholder={t('Code, name, plate or serial, brand')} />
      <Choose label={t('Type')} value={f.type} onChange={set('type')} none={t('All types')}
        options={[{ value: 'VEHICLE', label: t('Vehicles') }, { value: 'EQUIPMENT', label: t('Equipment') }, ...(m?.asset_types ?? []).map((x) => ({ value: x.code, label: t(x.label) }))]} />
      <Choose label={t('Where')} value={f.place} onChange={set('place')} none={t('Everywhere')} options={places(all).map(([value, l]) => ({ value, label: t(l) }))} />
      <Choose label={t('Status')} value={f.status} onChange={set('status')}
        options={[{ value: 'LIVE', label: t('Not retired') }, { value: '', label: t('All') }, ...Object.entries(A_STATE).map(([value, [l]]) => ({ value, label: t(l) })), { value: 'WARRANTY', label: t('Warranty ending') }]} />
      {list.data ? <T size="sm" muted>{t('{n} shown', { n: rows.length })}</T> : null}
    </View>
  );

  return (
    <Screen>
      <TopBar title={t('Vehicles & Equipment')} icon="car" onBack={() => (router.canGoBack() ? router.back() : router.replace('/maint'))} />
      {list.isPending ? <Loading /> : list.isError ? <Failed error={list.error} retry={() => { void list.refetch(); }} /> : (
        <FlatList data={rows} keyExtractor={(a) => String(a.id)} ListHeaderComponent={head}
          contentContainerStyle={{ padding: space.lg, paddingBottom: 40 + insets.bottom, gap: space.sm }}
          refreshControl={<RefreshControl refreshing={list.isRefetching} onRefresh={() => { void list.refetch(); }} />}
          renderItem={({ item }) => <AssetCard a={item} />}
          ListEmptyComponent={<Empty icon="car-outline" text={t(all.length ? 'Nothing matches.' : 'Nothing added yet — add the delivery vans first.')} />} />
      )}
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void list.refetch(); Alert.alert(t(msg)); }} />
    </Screen>
  );
}
