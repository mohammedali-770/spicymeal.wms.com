// Sales Intelligence, native (the website's #/sales-intel; CFO, administrator and accountants): sales, branches, products, discounts,
// delivery, customers, orders, payments, alerts and data quality, read from the shared LazyWait orders store.
// The tab, the period, the comparison and the branches live in the link, like the website's.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { Chips, Failed, os } from '@/components/OrdersUi';
import { type SiTabProps } from '@/components/SiData';
import { SiAlertsTab, SiQualityTab } from '@/components/SiAlerts';
import { SiBranchesTab, SiOverviewTab, SiProductsTab, SiSalesTab } from '@/components/SiTabs';
import { SiMenuProfitTab } from '@/components/SiMenuProfit';
import { SiCustomersTab, SiDeliveryTab, SiDiscountsTab, SiLossesTab, SiOrdersTab, SiPaymentsTab } from '@/components/SiTabs2';
import { DateRange, Toggle } from '@/components/StockUi';
import { Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { SI_CMP, SI_GRAN, SI_GRAN_TABS, SI_PRESETS, SI_TABS, addDays, branchList, branchName, day, filterOf, liveBranches, range, toggleBranch,
  type SiMeta, type SiPeriod, type SiTab } from '@/lib/si-core';
import { color, space } from '@/lib/theme';

export default function SalesIntel() {
  const { t, lang } = useSession();
  const raw = useLocalSearchParams<Record<string, string>>();
  const params: Record<string, string> = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, Array.isArray(v) ? v[0] ?? '' : v ?? '']));
  const tab: SiTab = SI_TABS.some(([k]) => k === params.tab) ? (params.tab as SiTab) : 'overview';
  const f = filterOf(params);
  const qc = useQueryClient();
  const meta = useQuery({ queryKey: ['si', 'meta'], queryFn: () => api<SiMeta>('GET', '/api/si/meta') });
  const [period, setPeriod] = useState<SiPeriod | null>(null);
  const [pickB, setPickB] = useState(false);
  const go = (patch: Record<string, string>) => router.setParams({ ...params, ...patch });
  const withPeriod = tab !== 'alerts' && tab !== 'quality';
  const m = meta.data;
  const R = m?.range;
  const custom = f.preset === 'p_custom';
  const L = R?.last_complete_biz_date ?? '';
  const sel = branchList(f.branches);
  const props: SiTabProps | null = m ? { f, meta: m, params, go, onPeriod: setPeriod } : null;
  const cuts = new Set(liveBranches(m).map((b) => b.cutoff_hour));
  return (
    <Screen>
      <TopBar title={t('Sales Intelligence')} icon="analytics-outline" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={meta.isRefetching} onRefresh={() => { void qc.invalidateQueries({ queryKey: ['si'] }); }} tintColor={color.accent} />}>
        <PageHead title={t('Sales Intelligence')} sub={t('From LazyWait (read only). Figures per business day; missing data shows as —, never as zero.')} icon="analytics-outline" />
        <Chips items={SI_TABS.map(([k, l]) => [k, t(l)] as [SiTab, string])} value={tab} onChange={(v) => { setPeriod(null); go({ tab: v, focus: '', item: '', day: '' }); }} />
        {meta.isPending ? <Loading /> : meta.isError ? <Failed error={meta.error} retry={() => { void meta.refetch(); }} /> : m && props ? <>
          {!R?.data_to && tab !== 'quality' ? <Note tone="info">{t('No LazyWait orders yet. Bring in the archive or wait for the first sync (see Data quality).')}</Note> : <>
            {withPeriod ? (
              <Card bodyStyle={{ gap: space.sm }}>
                <Choose label={t('Period')} value={f.preset || 'p_30'} options={SI_PRESETS.map(([v, l]) => ({ value: v, label: t(l) }))}
                  onChange={(v) => go(v === 'p_custom' ? { preset: v, from: period?.from ?? addDays(L, -29), to: period?.to ?? L } : { preset: v, from: '', to: '' })} />
                {custom ? <DateRange from={f.from || addDays(L, -29)} to={f.to || L} onChange={(a, b) => go({ from: a, to: b })} /> : null}
                <Choose label={t('Compare with')} value={f.compare || 'c_prev'} options={SI_CMP.map(([v, l]) => ({ value: v, label: t(l) }))} onChange={(v) => go({ compare: v })} />
                {SI_GRAN_TABS.includes(tab) ? <Choose label={t('Group by')} value={f.gran || period?.gran || 'day'} options={SI_GRAN.map(([v, l]) => ({ value: v, label: t(l) }))} onChange={(v) => go({ gran: v })} /> : null}
                <Pressable onPress={() => setPickB(!pickB)} accessibilityRole="button" accessibilityState={{ expanded: pickB }} style={[os.row, { paddingVertical: 4 }]}>
                  <T size="sm" weight="500" color={color.ink2} style={{ flex: 1 }}>{t('Branches')}</T>
                  <T size="sm" weight="600">{sel.length ? `${sel.length} ${t('branches')}` : t('All branches')}</T>
                  <T color={color.ink4}>{pickB ? '▴' : '▾'}</T>
                </Pressable>
                {pickB ? <View style={{ gap: 4 }}>
                  <Toggle on={!sel.length} label={t('All branches')} onChange={() => go({ branches: '', focus: '' })} />
                  {liveBranches(m).map((b) => <Toggle key={b.lw_id} on={sel.includes(b.lw_id)} label={branchName(m, b.lw_id, lang)} onChange={() => go({ branches: toggleBranch(f.branches, b.lw_id), focus: '' })} />)}
                </View> : null}
              </Card>
            ) : null}
            {withPeriod && period ? <View style={{ gap: 2 }}>
              <T size="xs" muted>{`${t('Period:')} ${range(period.from, period.to, lang)} (${period.days} ${t('days')})${period.cmp ? ` · ${t('compared with')} ${range(period.cmp.from, period.cmp.to, lang)}` : ''}`}</T>
              <T size="xs" muted>{`${cuts.size > 1 ? t('Business day cut-off differs by branch') : t('Business day ends at {h}:00', { h: String(m.branches[0]?.cutoff_hour ?? 4).padStart(2, '0') })} · ${t('Last complete business day:')} ${day(R?.last_complete_biz_date, lang)}`}</T>
              {R?.lagging ? <Note tone="warn">{t('LazyWait data reaches only {d}. The days after it are missing, not zero.', { d: day(R.last_complete_biz_date, lang) })}</Note> : null}
            </View> : null}
            {tab === 'overview' ? <SiOverviewTab {...props} /> : tab === 'sales' ? <SiSalesTab {...props} /> : tab === 'branches' ? <SiBranchesTab {...props} />
              : tab === 'products' ? <SiProductsTab {...props} /> : tab === 'menu_profit' ? <SiMenuProfitTab {...props} /> : tab === 'discounts' ? <SiDiscountsTab {...props} /> : tab === 'losses' ? <SiLossesTab {...props} /> : tab === 'delivery' ? <SiDeliveryTab {...props} />
              : tab === 'customers' ? <SiCustomersTab {...props} /> : tab === 'orders' ? <SiOrdersTab {...props} /> : tab === 'payments' ? <SiPaymentsTab {...props} />
              : tab === 'alerts' ? <SiAlertsTab {...props} /> : null}
          </>}
          {tab === 'quality' ? <SiQualityTab {...props} /> : null}
        </> : null}
      </ScrollView>
    </Screen>
  );
}

