// Head office and warehouse "Branch Stock" (the website's #/branch-stock): what branches waste (by branch, reason,
// item, every entry with photos), what a branch used between its last two counts, and transfers between branches.
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { Chips, Empty, Failed, os } from '@/components/OrdersUi';
import { DateRange, GroupCard, Photos, TransferCard, UsageCard } from '@/components/StockUi';
import { Card, Loading, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import { monthStart, sar, WASTE_REASON, type Group, type Transfer, type Usage, type WasteRow } from '@/lib/stock-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

type Tab = 'waste' | 'usage' | 'transfers';
interface WasteReport { from: string; to: string; total_h: number; by_branch: Group[]; by_reason: Group[]; by_item: Group[]; rows: WasteRow[] }

export default function BranchReport() {
  const p = useLocalSearchParams<{ tab?: string; branch_id?: string }>();
  const { t } = useSession();
  const [tab, setTab] = useState<Tab>(p.tab === 'usage' || p.tab === 'transfers' ? p.tab : 'waste');
  return (
    <Screen>
      <TopBar title={t('Branch Stock')} icon="grid" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <View style={{ paddingHorizontal: space.lg, paddingTop: space.md, gap: space.sm }}>
        <T muted>{t('What branches waste, use and pass to each other')}</T>
        <Chips items={[['waste', t('Branch waste')], ['usage', t('Branch usage')], ['transfers', t('Transfers')]]} value={tab} onChange={setTab} />
      </View>
      {tab === 'waste' ? <Waste /> : tab === 'usage' ? <UsageTab branch={p.branch_id} /> : <Transfers />}
    </Screen>
  );
}

function Waste() {
  const { t, user } = useSession();
  const today = user?.today ?? riyadhToday();
  const [from, setFrom] = useState(monthStart(today));
  const [to, setTo] = useState(today);
  const q = useQuery({ queryKey: ['branch-waste', from, to], queryFn: () => api<WasteReport>('GET', `/api/reports/branch-waste?from=${from}&to=${to}`) });
  const r = q.data;
  return (
    <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 60 }]} refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }} tintColor={color.accent} />}>
      <DateRange from={from} to={to} onChange={(a, b) => { setFrom(a); setTo(b); }} />
      {q.isPending ? <Loading /> : q.isError ? <Failed error={q.error} retry={() => { void q.refetch(); }} /> : r ? (<>
        <T size="lg" weight="700">{t('Total SAR {v}', { v: sar(r.total_h) })}</T>
        <GroupCard title={t('By branch')} rows={r.by_branch} label={(g) => g.label} empty={t('No waste recorded in this period.')} entries />
        <GroupCard title={t('By reason')} rows={r.by_reason} label={(g) => t(WASTE_REASON[String(g.key)] ?? String(g.key))} empty={t('No waste recorded in this period.')} entries />
        <GroupCard title={t('By item')} rows={r.by_item} label={(g) => g.label} empty={t('No waste recorded in this period.')} entries />
        <Card title={t('Every entry')}>
          {r.rows.map((w) => (
            <View key={w.id} style={{ gap: 4, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: color.line }}>
              <View style={os.row}>
                <T weight="600" style={{ flex: 1 }} numberOfLines={1}>{w.item_code + ' ' + w.item_name}</T>
                <T weight="700">{String(w.quantity)}</T>
                <T style={{ minWidth: 70, textAlign: 'right' }}>{w.unit_cost_h == null ? '—' : sar(w.unit_cost_h * w.quantity)}</T>
              </View>
              <T size="xs" muted>{[fmtDate(w.waste_date), w.branch_name, t(WASTE_REASON[w.reason] ?? w.reason), w.note].filter(Boolean).join(' · ')}</T>
              <Photos ids={w.photo_ids} />
            </View>
          ))}
          {!r.rows.length ? <T muted>{t('No waste recorded in this period.')}</T> : null}
        </Card>
      </>) : null}
    </ScrollView>
  );
}

function UsageTab({ branch: start }: { branch?: string }) {
  const { t } = useSession();
  const [branch, setBranch] = useState(start ?? '');
  const [count, setCount] = useState('');
  const brs = useQuery({ queryKey: ['branch-list'], queryFn: () => api<{ id: number; branch_name: string }[]>('GET', '/api/branch-list'), staleTime: 10 * 60e3 });
  const q = useQuery({ queryKey: ['usage', branch, count], enabled: !!branch, queryFn: () => api<Usage>('GET', `/api/branch-stock/usage?branch_id=${branch}${count ? '&count_id=' + count : ''}`) });
  return (
    <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 60 }]}>
      <Choose label={t('Branch')} value={branch} onChange={(v) => { setBranch(v); setCount(''); }} placeholder={t('Select branch')} options={(brs.data ?? []).map((b) => ({ value: String(b.id), label: b.branch_name }))} />
      {q.data && q.data.counts.length > 1 ? (
        <Choose label={t('Up to the count of')} value={count || String(q.data.count_id ?? '')} onChange={setCount} options={q.data.counts.slice(0, -1).map((c) => ({ value: String(c.id), label: fmtDate(c.count_date) }))} />
      ) : null}
      {!branch ? <Empty icon="grid-outline" text={t('Select a branch to see what it used between its last two stock counts.')} />
        : q.isPending ? <Loading /> : q.isError ? <Failed error={q.error} retry={() => { void q.refetch(); }} /> : q.data ? <UsageCard u={q.data} money /> : null}
    </ScrollView>
  );
}

function Transfers() {
  const { t } = useSession();
  const q = useQuery({ queryKey: ['transfers'], queryFn: () => api<Transfer[]>('GET', '/api/branch-stock/transfers') });
  return (
    <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 60 }]} refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }} tintColor={color.accent} />}>
      {q.isPending ? <Loading /> : q.isError ? <Failed error={q.error} retry={() => { void q.refetch(); }} />
        : q.data?.length ? q.data.map((x) => <TransferCard key={x.id} x={x} />) : <Empty icon="swap-horizontal" text={t('No transfers yet.')} />}
    </ScrollView>
  );
}
