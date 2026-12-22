// Fixed Assets, native (the website's #/fixed-assets): the equipment, vehicles and fit-out the company owns, their
// book value by kind, and each one's cost, depreciation so far and monthly charge. Accounts add a new asset.
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { faSheet, LedgerNav, ShareCsv } from '@/components/BooksUi';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Chips, Empty, Failed, os } from '@/components/OrdersUi';
import { Stat } from '@/components/StockUi';
import { Badge, Button, Card, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { amt, csvOf, FA_CAT, FA_LOC, FA_STATE, sarNum, type FaList, type Options } from '@/lib/books-core';
import { fmtDate } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

type St = '' | 'IN_USE' | 'DISPOSED';
export default function FixedAssetsScreen() {
  const p = useLocalSearchParams<{ status?: string }>();
  const { t, lang, user } = useSession();
  const acc = user?.role === 'ACCOUNTANT';
  const [st, setSt] = useState<St>((['IN_USE', 'DISPOSED'].includes(p.status ?? '') ? p.status : '') as St);
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const r = useQuery({ queryKey: ['books', 'assets', st], placeholderData: keepPreviousData, queryFn: () => api<FaList>('GET', `/api/assets?status=${st}`) });
  const o = useQuery({ queryKey: ['books', 'options'], queryFn: () => api<Options>('GET', '/api/gl/options') });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const d = r.data;
  const where = (a: FaList['assets'][number]) => a.branch_name || t(FA_LOC[a.location ?? ''] ?? '');
  const csv = () => csvOf([t('Code'), t('Asset'), t('Kind'), t('Where'), t('In use since'), t('Useful life (months)'), t('Cost (SAR)'), t('Depreciated (SAR)'), t('Book value (SAR)'), t('Each month'), t('Status')],
    (d?.assets ?? []).map((a) => [a.code, a.name, t(FA_CAT[a.category] ?? a.category), where(a), a.acquired_date, a.life_months, sarNum(a.cost_h), sarNum(a.accumulated_h), sarNum(a.book_value_h), sarNum(a.monthly_h), t(FA_STATE[a.status]?.[0] ?? a.status)]));
  return (
    <Screen>
      <TopBar title={t('Fixed Assets')} icon="car" onBack={() => (router.canGoBack() ? router.back() : router.replace('/books'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Fixed Assets')} sub={t('Equipment, vehicles and fit-out the company owns, with their monthly depreciation')} icon="car" />
        <LedgerNav except="/books/fixed-assets" />
        <View style={[os.row, { flexWrap: 'wrap' }]}>
          {acc && o.data && d ? <Button small icon="add" label={t('New asset')} onPress={() => setSheet(faSheet(t, lang, o.data, d.maint_assets, null, user?.today ?? riyadhToday(), (id) => router.push({ pathname: '/books/asset/[id]', params: { id: String(id) } })))} /> : null}
          {d?.assets.length ? <ShareCsv name="fixed-assets" make={csv} /> : null}
        </View>
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : d ? (
          <>
            {d.by_category.some((c) => c.count) ? <View style={[os.row, { flexWrap: 'wrap' }]}>
              {d.by_category.filter((c) => c.count).map((c) => <View key={c.category} style={{ flexBasis: '45%', flexGrow: 1 }}><Stat value={amt(c.book_value_h)} label={`${t(FA_CAT[c.category] ?? c.category)} · ${c.count}`} /></View>)}
            </View> : null}
            <Chips<St> items={[['', t('All')], ['IN_USE', t('In use')], ['DISPOSED', t('Sold or written off')]]} value={st} onChange={setSt} />
            {d.assets.length ? d.assets.map((a) => (
              <Pressable key={a.id} onPress={() => router.push({ pathname: '/books/asset/[id]', params: { id: String(a.id) } })} accessibilityRole="button">
                <Card title={`${a.code} · ${a.name}`} right={<T weight="700">{amt(a.book_value_h)}</T>} bodyStyle={{ gap: 4 }}>
                  <View style={[os.row, { flexWrap: 'wrap' }]}>
                    <T size="sm" muted>{`${t(FA_CAT[a.category] ?? a.category)} · ${where(a)} · ${t('In use since')} ${fmtDate(a.acquired_date)}`}</T>
                    {a.status !== 'IN_USE' ? <Badge label={t(FA_STATE[a.status]?.[0] ?? a.status)} tone={FA_STATE[a.status]?.[1] ?? 'plain'} /> : null}
                  </View>
                  <T size="sm" muted>{`${t('Cost (SAR)')} ${amt(a.cost_h)} · ${t('Depreciated (SAR)')} ${amt(a.accumulated_h)}`}</T>
                  {a.status === 'IN_USE' && !a.fully_depreciated ? <T size="sm" muted>{`${t('Each month')} ${amt(a.monthly_h)}`}</T> : null}
                </Card>
              </Pressable>
            )) : <Empty icon="car-outline" text={t('No fixed assets yet.')} />}
          </>
        ) : null}
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void r.refetch(); Alert.alert(t(msg)); }} />
    </Screen>
  );
}
