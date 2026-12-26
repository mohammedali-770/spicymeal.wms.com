// Head office and warehouse "Branch Stock" (the website's #/branch-stock): what branches waste (by branch, reason,
// item, every entry with photos), what a branch used between its last two counts, and transfers and stock requests
// between branches (the administrator and the CFO approve the requests here).
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Chips, Empty, Failed, os } from '@/components/OrdersUi';
import { DateRange, GroupCard, Photos, RequestCard, TransferCard, UsageCard } from '@/components/StockUi';
import { Button, Card, Loading, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import { monthStart, sar, WASTE_REASON, type Group, type StockRequest, type Transfer, type Usage, type WasteRow } from '@/lib/stock-core';
import { ReturnCard } from '@/components/ReturnsUi';
import { Badge } from '@/components/ui';
import { nextMonth, prevMonth, type BranchReturn, type CountBoard } from '@/lib/orders-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

type Tab = 'waste' | 'usage' | 'transfers' | 'returns' | 'counts';
interface WasteReport { from: string; to: string; total_h: number; by_branch: Group[]; by_reason: Group[]; by_item: Group[]; rows: WasteRow[] }

export default function BranchReport() {
  const p = useLocalSearchParams<{ tab?: string; branch_id?: string; month?: string }>();
  const { t } = useSession();
  const [tab, setTab] = useState<Tab>((['usage', 'transfers', 'returns', 'counts'] as const).find((x) => x === p.tab) ?? 'waste');
  return (
    <Screen>
      <TopBar title={t('Branch Stock')} icon="grid" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <View style={{ paddingHorizontal: space.lg, paddingTop: space.md, gap: space.sm }}>
        <T muted>{t('What branches waste, use and pass to each other')}</T>
        <Chips items={[['waste', t('Branch waste')], ['usage', t('Branch usage')], ['transfers', t('Transfers')], ['returns', t('Returns')], ['counts', t('Monthly counts')]]} value={tab} onChange={setTab} />
      </View>
      {tab === 'waste' ? <Waste /> : tab === 'usage' ? <UsageTab branch={p.branch_id} /> : tab === 'returns' ? <Returns /> : tab === 'counts' ? <Counts month={p.month} /> : <Transfers />}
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
  const { t, user } = useSession();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['transfers'], queryFn: () => api<Transfer[]>('GET', '/api/branch-stock/transfers') });
  const reqs = useQuery({ queryKey: ['stock-requests'], queryFn: () => api<StockRequest[]>('GET', '/api/branch-stock/requests') });
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const [busy, setBusy] = useState(0);
  const management = user?.role === 'ADMIN' || user?.role === 'CFO';
  const waiting = (reqs.data ?? []).filter((r) => r.status === 'WAITING');
  const refresh = async () => { await qc.invalidateQueries({ queryKey: ['stock-requests'] }); await qc.invalidateQueries({ queryKey: ['transfers'] }); };

  // Management approves: picks the sending branch when the branch only asked for stock, and may approve less.
  const approve = async (r: StockRequest) => {
    setBusy(r.id);
    try {
      const options = await api<{ id: number; branch_name: string; most: Record<string, number> }[]>('GET', `/api/branch-stock/requests/${r.id}/options`);
      const first = r.lines[0]?.item_id;
      setSheet({
        title: t('Approve this request'), ok: t('Approve'),
        intro: r.from_branch_id ? `${r.from_name} ${t('asks to send this.')} ${t('Lower a quantity to approve less.')}` : t('Choose the branch that sends it. Beside each branch: the most it can have of the first item asked for.'),
        fields: [
          ...(r.from_branch_id ? [] : [{ name: 'from', label: t('Sending branch'), kind: 'choose' as const, required: true, placeholder: t('Select branch'), options: options.map((o) => ({ value: String(o.id), label: o.branch_name, sub: first != null ? `${t('Sender can have')} ${o.most[String(first)] ?? 0}` : undefined })) }]),
          ...r.lines.map((l) => ({ name: 'q' + l.item_id, label: `${l.item_code} ${l.item_name} · ${t('Asked')} ${l.quantity}`, kind: 'number' as const, value: String(l.quantity) })),
          { name: 'note', label: t('Note for the branches') },
        ],
        save: async (v) => {
          await api('POST', '/api/branch-stock/requests/' + r.id, { action: 'approve', from_branch_id: r.from_branch_id ?? Number(v.from), note: v.note?.trim() || null, lines: r.lines.map((l) => ({ item_id: l.item_id, quantity: (v['q' + l.item_id] ?? '').trim() === '' ? l.quantity : Number(v['q' + l.item_id]) })) });
          await refresh();
        },
        done: 'Approved — the sending branch is told',
      });
    } catch (e) { Alert.alert(t('Not saved'), t((e as Error).message)); } finally { setBusy(0); }
  };
  const refuse = (r: StockRequest) => setSheet({
    title: t('Refuse this request?'), ok: t('Refuse'), danger: true, fields: [{ name: 'note', label: t('Reason'), kind: 'long', required: true }],
    save: async (v) => { await api('POST', '/api/branch-stock/requests/' + r.id, { action: 'refuse', note: v.note.trim() }); await refresh(); }, done: 'Request refused',
  });
  return (
    <>
      <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 60 }]} refreshControl={<RefreshControl refreshing={q.isRefetching || reqs.isRefetching} onRefresh={() => { void q.refetch(); void reqs.refetch(); }} tintColor={color.accent} />}>
        {management && waiting.length ? <T size="md" weight="700">{t('Waiting for approval')}</T> : null}
        {management ? waiting.map((r) => (
          <RequestCard key={r.id} r={r}>
            <View style={os.row}>
              <Button small kind="plain" label={t('Refuse')} style={{ flex: 1 }} disabled={!!busy} onPress={() => refuse(r)} />
              <Button small label={t('Approve')} style={{ flex: 1 }} busy={busy === r.id} disabled={!!busy} onPress={() => { void approve(r); }} />
            </View>
          </RequestCard>
        )) : null}
        <T size="md" weight="700">{t('Transfers')}</T>
        {q.isPending ? <Loading /> : q.isError ? <Failed error={q.error} retry={() => { void q.refetch(); }} />
          : q.data?.length ? q.data.map((x) => <TransferCard key={x.id} x={x} />) : <Empty icon="swap-horizontal" text={t('No transfers yet.')} />}
        <T size="md" weight="700">{t('Requests')}</T>
        {reqs.isPending ? <Loading /> : reqs.isError ? <Failed error={reqs.error} retry={() => { void reqs.refetch(); }} />
          : reqs.data?.length ? reqs.data.map((r) => <RequestCard key={r.id} r={r} />) : <T muted>{t('No requests yet.')}</T>}
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); Alert.alert(t(msg)); }} />
    </>
  );
}

// What branches sent back to the warehouse or factory, and what arrived. Read-only here.
function Returns() {
  const { t } = useSession();
  const q = useQuery({ queryKey: ['branch-returns'], queryFn: () => api<BranchReturn[]>('GET', '/api/branch-stock/returns') });
  return (
    <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 60 }]} refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }} tintColor={color.accent} />}>
      {q.isPending ? <Loading /> : q.isError ? <Failed error={q.error} retry={() => { void q.refetch(); }} /> : (<>
        {(q.data ?? []).map((r) => <ReturnCard key={r.id} r={r} branch />)}
        {q.data && !q.data.length ? <Empty icon="return-up-back" text={t('No returns yet.')} /> : null}
      </>)}
    </ScrollView>
  );
}

// Every branch counts its stock once a month: who did, and who did not.
function Counts({ month: start }: { month?: string }) {
  const { t, user } = useSession();
  const today = user?.today ?? riyadhToday();
  const [month, setMonth] = useState(start && /^\d{4}-\d{2}$/.test(start) ? start : today.slice(0, 7));
  const q = useQuery({ queryKey: ['count-board', month], queryFn: () => api<CountBoard>('GET', '/api/branch-stock/count-board?month=' + month) });
  const b = q.data;
  return (
    <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 60 }]} refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }} tintColor={color.accent} />}>
      <View style={os.row}>
        <Button small kind="plain" icon="chevron-back" label={t('Earlier')} onPress={() => setMonth(prevMonth(month))} />
        <T weight="700" style={{ flex: 1, textAlign: 'center' }}>{month}</T>
        <Button small kind="plain" icon="chevron-forward" label={t('Later')} onPress={() => setMonth(nextMonth(month))} disabled={month >= today.slice(0, 7)} />
      </View>
      <T size="sm" muted>{t('Every branch counts its stock once a month. Branches are reminded in the last 3 days of the month; on the 1st, the warehouse manager and the administrator are told who did not count.')}</T>
      {q.isPending ? <Loading /> : q.isError ? <Failed error={q.error} retry={() => { void q.refetch(); }} /> : b ? (
        <Card title={`${t('{n} counted', { n: b.counted })} · ${t('{n} did not count', { n: b.missing })}`}>
          {b.branches.map((r) => (
            <View key={r.id} style={{ gap: 2, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: color.line }}>
              <View style={os.row}>
                <T weight="600" style={{ flex: 1 }}>{r.branch_name}</T>
                {r.count_id ? <Badge tone="ok" label={t('Counted')} /> : <Badge tone="bad" label={t('Not counted')} />}
              </View>
              {r.count_id ? <T size="xs" muted>{[fmtDate(r.count_date!), t('{n} item(s)', { n: r.items ?? 0 }), r.created_by_name].filter(Boolean).join(' · ')}</T> : null}
            </View>
          ))}
        </Card>
      ) : null}
    </ScrollView>
  );
}
