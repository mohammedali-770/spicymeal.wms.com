// Sales Intelligence tabs, part 3: Alerts (the night checks, with their follow-up) and Data quality.
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Alert, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { Failed } from '@/components/OrdersUi';
import { useSi, type SiTabProps } from '@/components/SiData';
import { AlertLine } from '@/components/SiTabs';
import { Columns, RowList, SiCard, SiCsv, Tiles } from '@/components/SiUi';
import { DateRange } from '@/components/StockUi';
import { Badge, Button, Loading, Note, T } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { useSession } from '@/lib/session';
import { SI_TRIAGE, addDays, branchName, csvRate, csvSar, day, liveBranches, money, num, pct, range, type SiAlerts, type SiRow } from '@/lib/si-core';
import { color, space } from '@/lib/theme';

const SEV = ['High', 'Medium', 'Low'];

// ── Alerts ──
export function SiAlertsTab({ params, go, onPeriod }: SiTabProps) {
  const { t, lang } = useSession();
  const status = params.status || 'active';
  const qs = `status=${status}&severity=${encodeURIComponent(params.severity ?? '')}&category=${encodeURIComponent(params.category ?? '')}&branches=${encodeURIComponent(params.branches ?? '')}`;
  const r = useSi<SiAlerts & { period?: undefined }>('alerts', qs, onPeriod);
  if (r.isPending) return <Loading />;
  if (r.isError) return <Failed error={r.error} retry={() => { void r.refetch(); }} />;
  const d = r.data;
  const bt = d.backtest ?? [];
  return <>
    <Note tone="info">{t('Alerts are checked every night after the night sync, for the last complete business day. Each compares a figure with the same branch’s own history (same weekday of the previous 8 weeks, or the previous weeks). They are signals to look at, not findings about any person.')}</Note>
    <T size="xs" muted>{d.target_biz_date ? `${t('Last check:')} ${day(d.target_biz_date, lang)} · ${d.generated_at ? fmtDateTime(d.generated_at) : ''}` : t('No check has run yet.')}</T>
    <View style={{ gap: space.sm }}>
      <Choose label={t('Status')} value={status} options={[['active', 'Open and investigating'], ['all', 'All'], ...SI_TRIAGE].map(([v, l]) => ({ value: v, label: t(l) }))} onChange={(v) => go({ status: v })} />
      <Choose label={t('Severity')} value={params.severity ?? ''} none={t('All')} options={SEV.map((s) => ({ value: s, label: t(s) }))} onChange={(v) => go({ severity: v })} />
      <Choose label={t('Category')} value={params.category ?? ''} none={t('All')} options={(d.categories ?? []).map((c) => ({ value: c, label: t(c) }))} onChange={(v) => go({ category: v })} />
    </View>
    <Tiles items={SEV.map((s) => ({ label: s, value: num(d.counts?.[s] ?? 0), hot: s === 'High' && (d.counts?.High ?? 0) > 0 }))} />
    <T size="xs" muted>{`${d.alerts.length} ${t('shown')} · ${d.counts?.total ?? 0} ${t('detected')}`}</T>
    {d.alerts.length ? <SiCard title={t('Alerts')}><View>{d.alerts.map((a) => <AlertLine key={a.alert_key} a={a} />)}</View></SiCard> : <T muted>{t('No alerts match.')}</T>}
    {bt.length ? <SiCard title={t('Alert rate check')} sub={t('The same rules run on each of the previous 14 business days, to show how many alerts a normal day raises.')}>
      <Columns cats={bt.map((b) => ({ short: b.date.slice(8), full: day(b.date, lang) }))} fmt={(v) => num(v)}
        bars={SEV.map((s) => ({ name: s, values: bt.map((b) => Number((b as Record<string, unknown>)[s] ?? 0)) }))} />
    </SiCard> : null}
  </>;
}

// ── Data quality ──
interface Quality { orders: number; reconcile: { branch_days: number; exact: number }; mismatches: SiRow[]; detail: Record<string, number>; runs: SiRow[]; golden: { at: string; ok: boolean; diffs: string | null } | null }
export function SiQualityTab({ meta, onPeriod }: SiTabProps) {
  const { t, lang, user } = useSession();
  const qc = useQueryClient();
  const admin = user?.role === 'ADMIN';
  const r = useSi<Quality & { period?: undefined }>('quality', '', onPeriod);
  const R = meta.range;
  const [from, setFrom] = useState(addDays(R.last_complete_biz_date, -1));
  const [to, setTo] = useState(R.open_biz_date);
  const [busy, setBusy] = useState('');
  if (r.isPending) return <Loading />;
  if (r.isError) return <Failed error={r.error} retry={() => { void r.refetch(); }} />;
  const d = r.data;
  const bs = liveBranches(meta);
  const fail = (e: unknown) => Alert.alert(t('Something went wrong'), e instanceof Error ? t(e.message) : String(e));
  const setCut = async (id: string, h: string) => {
    setBusy(id);
    try { await api('PUT', `/api/si/branches/${encodeURIComponent(id)}/cutoff`, { hour: Number(h) }); await qc.invalidateQueries({ queryKey: ['si'] }); }
    catch (e) { fail(e); } finally { setBusy(''); }
  };
  const sync = async () => {
    setBusy('sync');
    try { await api('POST', '/api/si/sync', { from, to }); Alert.alert(t('Started. It runs in the background.')); void r.refetch(); }
    catch (e) { fail(e); } finally { setBusy(''); }
  };
  const hh = (h: number) => `${String(h).padStart(2, '0')}:00`;
  return <>
    <Tiles items={[
      { label: 'History available', value: R.data_from ? range(R.data_from, R.data_to ?? R.data_from, lang) : '—' },
      { label: 'Order records', value: num(d.orders) },
      { label: 'Branch-days checked against LazyWait', value: num(d.reconcile.branch_days), sub: `${num(d.reconcile.exact)} ${t('match exactly')}`, hot: d.reconcile.branch_days > d.reconcile.exact },
      { label: 'Branches', value: num(bs.length) },
      { label: 'LazyWait link', value: t(meta.lazywait_connected ? 'Connected' : 'Not set up'), hot: !meta.lazywait_connected },
    ]} />
    {!meta.lazywait_connected ? <Note tone="warn">{t('LazyWait is not connected yet. Until the administrator connects it in Settings, only the archive is shown and nothing new arrives.')}</Note> : null}
    <SiCard title={t('How the data arrives')}>
      {['Archive: LazyWait orders from 11 Sep 2023 to 30 Nov 2026, brought in once and checked against its manifest (row counts, totals, checksums).',
        'Every hour (at :05): LazyWait’s order list for yesterday and today, all branches, read only.',
        'Every night (from 05:30): each new order’s detail (menu lines, payments, user), a check of the last 3 days against LazyWait’s own daily totals, the menu, then the alerts.',
        'The same orders feed Delivery Drivers and Customer insights; nothing is read twice.',
        'Customer names and phone numbers are never stored here; the phone becomes a one-way key on arrival.'].map((x, i) => <T key={x} size="sm">{`${i + 1}. ${t(x)}`}</T>)}
    </SiCard>
    <SiCard title={t('Branches and coverage')} sub={admin ? t('Changing a branch’s cut-off recalculates its business days and every figure.') : undefined}
      right={<SiCsv name="branch_coverage" rows={bs as unknown as SiRow[]} cols={[['Branch', (b) => branchName(meta, String(b.lw_id), lang)], ['City', (b) => String(b.city ?? '')], ['First trading day', (b) => String(b.first_biz_date ?? '')],
        ['Last trading day', (b) => String(b.last_biz_date ?? '')], ['Paid orders', (b) => Number(b.paid_orders)], ['Orders with detail (since detail start)', (b) => csvRate(d.detail[String(b.lw_id)] ?? null)], ['Business day ends', (b) => hh(Number(b.cutoff_hour))]]} />}>
      {bs.map((b) => (
        <View key={b.lw_id} style={{ gap: 4, paddingVertical: space.xs, borderBottomWidth: 1, borderBottomColor: color.line }}>
          <T weight="600">{branchName(meta, b.lw_id, lang)}</T>
          <T size="xs" muted>{[b.city, `${day(b.first_biz_date, lang)} – ${day(b.last_biz_date, lang)}`, `${t('Paid orders')} ${num(b.paid_orders)}`, `${t('Orders with detail (since detail start)')} ${pct(d.detail[b.lw_id] ?? null)}`].filter(Boolean).join(' · ')}</T>
          {admin ? <Choose label={t('Business day ends')} value={String(b.cutoff_hour)} options={[0, 1, 2, 3, 4, 5, 6].map((h) => ({ value: String(h), label: hh(h) }))} onChange={(v) => { void setCut(b.lw_id, v); }} />
            : <T size="xs" muted>{`${t('Business day ends')} ${hh(b.cutoff_hour)}`}</T>}
          {busy === b.lw_id ? <Loading /> : null}
        </View>
      ))}
    </SiCard>
    <SiCard title={t('Days that do not match LazyWait’s own totals')} sub={t('Paid orders by calendar day (LazyWait’s own day), the last 120 days')}>
      <RowList rows={d.mismatches} empty={d.reconcile.branch_days ? 'None: every checked day matches.' : 'No day has been checked against LazyWait yet.'}
        title={(x) => `${day(String(x.cal_date), lang)} · ${branchName(meta, String(x.lw_branch), lang)}`}
        figures={(x) => [['LazyWait orders', num(x.lw_orders as number)], ['Our orders', num(x.our_orders as number)], ['LazyWait gross (SAR)', money(x.lw_gross_h as number)], ['Our gross (SAR)', money(x.our_gross_h as number)],
          ['LazyWait VAT (SAR)', money(x.lw_vat_h as number)], ['Our VAT (SAR)', money(x.our_vat_h as number)]]} />
    </SiCard>
    <SiCard title={t('Control figures')}>
      {d.golden ? <Note tone={d.golden.ok ? 'ok' : 'bad'}>{`${d.golden.ok ? t('The archive reproduces the control figures exactly (04:00 cut-off).') : `${t('Differences found:')} ${d.golden.diffs ?? ''}`} ${t('Checked')} ${fmtDateTime(d.golden.at)}`}</Note>
        : <T muted>{t('The control check (rows, sums per status, months, branches, channels) runs with the automated tests; it has not been run on this server.')}</T>}
    </SiCard>
    <SiCard title={t('Sync runs')} sub={t('The latest 50')} right={<SiCsv name="sync_runs" rows={d.runs} cols={[['Started', (x) => String(x.started_at)], ['Run', (x) => String(x.kind)], ['Result', (x) => String(x.status)],
      ['From', (x) => String(x.date_from ?? '')], ['To', (x) => String(x.date_to ?? '')], ['Orders', (x) => Number(x.orders)], ['Order details', (x) => Number(x.details)], ['LazyWait requests', (x) => Number(x.requests)],
      ['Branches that did not answer', (x) => (x.failed_branches as string[]).map((id) => branchName(meta, id, lang)).join(', ')], ['Note', (x) => String(x.note ?? '')]]} />}>
      {admin ? <View style={{ gap: space.sm }}>
        <DateRange from={from} to={to} onChange={(a, b) => { setFrom(a); setTo(b); }} />
        <Button small kind="plain" icon="refresh" label={t('Read again from LazyWait')} busy={busy === 'sync'} disabled={!meta.lazywait_connected || from > to} onPress={() => { void sync(); }} />
      </View> : null}
      {d.runs.length ? d.runs.map((x, i) => (
        <View key={i} style={{ gap: 2, paddingVertical: space.xs, borderBottomWidth: 1, borderBottomColor: color.line }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <T weight="600" style={{ flex: 1 }}>{`${fmtDateTime(String(x.started_at))} · ${String(x.kind)}`}</T>
            <Badge label={String(x.status)} tone={x.status === 'OK' ? 'ok' : x.status === 'FAILED' || x.status === 'PARTIAL' ? 'bad' : 'plain'} />
          </View>
          <T size="xs" muted>{[x.date_from ? range(String(x.date_from), String(x.date_to ?? x.date_from), lang) : '', `${t('Orders')} ${num(x.orders as number)}`, `${t('Order details')} ${num(x.details as number)}`,
            `${t('LazyWait requests')} ${num(x.requests as number)}`, (x.failed_branches as string[]).length ? `${t('Branches that did not answer')}: ${(x.failed_branches as string[]).map((id) => branchName(meta, id, lang)).join(', ')}` : '', String(x.note ?? '')].filter(Boolean).join(' · ')}</T>
        </View>
      )) : <T muted>{t('No sync has run yet.')}</T>}
    </SiCard>
  </>;
}
