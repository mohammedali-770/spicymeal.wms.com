// Asset Register, native (the website's AssetRegister) for accounts, the CFO and the administrator: equipment and
// vehicles with where they are, their state, what they cost, their depreciation and what maintenance has spent on them.
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { openScreen } from '@/components/Launcher';
import { AssetCard, Line } from '@/components/MaintRegUi';
import { Chips, Empty, Failed, os } from '@/components/OrdersUi';
import { Stat, Stats } from '@/components/StockUi';
import { Badge, Card, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { BOOKS_FLAG, FA_PLACE, REGISTER_TABS, registerRows, type Register } from '@/lib/maint-reg-core';
import { useSession } from '@/lib/session';
import { sar } from '@/lib/stock-core';
import { color, space } from '@/lib/theme';

export default function AssetRegister() {
  const p = useLocalSearchParams<{ show?: string }>();
  const { t, user } = useSession();
  const [show, setShow] = useState(p.show ?? '');
  const r = useQuery({ queryKey: ['maint', 'register'], queryFn: () => api<Register>('GET', '/api/maint/assets/register') });
  const rows = r.data ? registerRows(r.data, show) : [];
  const tot = r.data?.totals;
  return (
    <Screen>
      <TopBar title={t('Asset Register')} icon="car" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Asset Register')} sub={t('Equipment and vehicles: where they are, their state, what they cost, their depreciation and what maintenance has spent on them')} icon="car" />
        {r.isPending ? <Loading /> : r.isError || !tot ? <Failed error={r.error ?? new Error('Not found')} retry={() => { void r.refetch(); }} /> : (
          <>
            <Stats>
              <Stat value={sar(tot.book_value_h)} label={t('Book value (SAR)')} hot />
              <Stat value={sar(tot.cost_h)} label={t('Bought for (SAR)')} />
              <Stat value={sar(tot.accumulated_h)} label={t('Depreciated so far (SAR)')} />
              <Stat value={sar(tot.maintenance_h)} label={t('Maintenance spent (SAR)')} />
              <Stat value={String(tot.not_in_books + tot.mismatched)} label={t('To look at: not in the books, or the books disagree')} hot={tot.not_in_books + tot.mismatched > 0} />
            </Stats>
            <Chips items={REGISTER_TABS.map(([v, l]) => [v, t(l)] as [string, string])} value={show} onChange={setShow} />
            {rows.length ? rows.map((a) => {
              const flag = a.books_flag ? BOOKS_FLAG[a.books_flag] : null;
              return (
                <AssetCard key={a.id} a={a} right={(
                  <View style={{ gap: 4, marginTop: 4 }}>
                    <View style={[os.row, { flexWrap: 'wrap' }]}>
                      {a.books.count ? <T size="xs" muted>{a.books.codes.join(', ')}</T> : null}
                      {flag ? <Badge label={t(flag[0])} tone={flag[1]} /> : null}
                    </View>
                    <View style={[os.row, { flexWrap: 'wrap' }]}>
                      <T size="xs" muted>{t('Book value')} <T size="xs" weight="700">{a.books.count ? sar(a.books.book_value_h) : '—'}</T></T>
                      <T size="xs" muted>· {t('Maintenance spent')} {sar(a.cost_h)}</T>
                      <T size="xs" muted>· {t('Cost of owning it so far')} {sar(a.books.cost_h + a.cost_h)}</T>
                    </View>
                  </View>
                )} />
              );
            }) : <Empty icon="car-outline" text={t('Nothing here.')} />}
            {r.data.books_only.length ? (
              <Card title={t('In Fixed Assets with no maintenance record')} bodyStyle={{ gap: 0 }}>
                <T size="sm" muted style={{ paddingBottom: space.sm }}>{t('Furniture, fit-out and the like need none. For equipment and vehicles, choose their maintenance record under Fixed Assets so their repairs show here.')}</T>
                {r.data.books_only.map((f) => (
                  <Line key={f.id} title={`${f.code} · ${f.name}`} sub={f.branch_name ?? t(FA_PLACE[f.location] ?? '')} onPress={() => openScreen(`#/fixed-assets/${f.id}`, user?.role)}
                    right={<><T weight="700">{sar(f.book_value_h)}</T><T size="xs" muted>{t('Bought for')} {sar(f.cost_h)}</T></>} />
                ))}
              </Card>
            ) : null}
          </>
        )}
        <View style={{ height: space.xl }} />
      </ScrollView>
    </Screen>
  );
}
