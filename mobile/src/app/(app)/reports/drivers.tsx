// Delivery Drivers (LazyWait), native (the website's #/delivery-drivers, CFO and administrator): restaurant delivery
// orders per branch and per exact driver name. One day (overview and hour by hour), a date range (branches, drivers),
// data quality, the hourly collection, and bringing in a file. Driver names are shown exactly as LazyWait has them,
// never merged or corrected; a missing hour or day is shown as missing, never as zero.
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { DateTimeField } from '@/components/DateTimeField';
import { DriverPayTab } from '@/components/DriverPay';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Chips, Empty, Failed, os } from '@/components/OrdersUi';
import { DateRange, Stat, Stats } from '@/components/StockUi';
import { Badge, Button, Card, Field, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import { pickDocument } from '@/lib/pick-file';
import { daysBefore, riyadhClock, DT_CH, DT_FLAG, DT_LEGACY, DT_OUTCOME, DT_SIMILAR, DT_STATE, DT_TABS, DT_TRIGGER, dtBranch, dtBranchChoices, dtNum, dtPct, dtSigned, dtTab, readDriversFile,
  type DtDay, type DtMetrics, type DtMonitor, type DtQuality, type DtRange, type Names } from '@/lib/report-core';
import { useSession } from '@/lib/session';
import { bytesOf } from '@/lib/sheet-read';
import { color, space } from '@/lib/theme';

const SUB: Record<string, string> = {
  day: 'One day, 00:00 to 24:00 Riyadh time. Daily figure = the day’s latest snapshot.',
  hourly: 'The 13 collections of the day (13:00 to 01:00): cumulative and new in each hour',
  drivers: 'Each driver by exact name, per branch, for the days you choose',
  range: 'Each branch for the days you choose: monthly or any range',
  pay: 'What our own drivers earn for each delivery, month by month. Nothing is paid before the CFO approves.',
  quality: 'Flags, similar driver names to look at, and checks against LazyWait’s own totals',
  monitor: 'Each collection from LazyWait: when it ran, how late, which branches answered',
  import: 'Bring in LazyWait orders from a file (history rebuild). Customer and staff details in the file are dropped before anything is saved.',
};
const API: Record<string, string> = { day: '/api/drivers/day', hourly: '/api/drivers/day', drivers: '/api/drivers/range', range: '/api/drivers/range', quality: '/api/drivers/quality', monitor: '/api/drivers/monitor' };

// a row of label and figure
function Row({ label, value, bold, tone }: { label: string; value: string; bold?: boolean; tone?: string }) {
  return <View style={os.line}><T size="sm" muted={!bold} weight={bold ? '700' : '400'} style={{ flex: 1 }}>{label}</T><T size="sm" weight={bold ? '700' : '500'} color={tone}>{value}</T></View>;
}
// an exact driver name: kept as typed (inner spaces too), in its own direction
const Name = ({ s }: { s: string }) => <T weight="600" style={{ writingDirection: /[\u0600-\u06ff]/.test(s) ? 'rtl' : 'ltr' }}>{s}</T>;

export default function DeliveryDriversScreen() {
  const p = useLocalSearchParams<{ tab?: string; date?: string; from?: string; to?: string; branch?: string; driver?: string; month?: string }>();
  const { t, lang, user } = useSession();
  const today = user?.today ?? riyadhToday();
  const [tab, setTab] = useState(dtTab(p.tab));
  const [date, setDate] = useState(p.date || '');
  const [from, setFrom] = useState(p.from || '');
  const [to, setTo] = useState(p.to || '');
  const [branch, setBranch] = useState(p.branch ?? '');
  const [driver, setDriver] = useState(p.driver ?? '');
  const [typed, setTyped] = useState(p.driver ?? '');
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const qc = useQueryClient();
  const [imported, setImported] = useState<{ op_date: string; slot?: string; outcome?: string; error?: string; orders?: number; snapshots?: number }[] | null>(null);
  const [busy, setBusy] = useState(false);
  const own = tab === 'import' || tab === 'pay'; // no report of this screen's own to read
  const isDay = tab === 'day' || tab === 'hourly', isRange = tab === 'range' || tab === 'drivers';
  const q = new URLSearchParams(isDay ? { date, branch } : isRange ? { from, to, branch, driver: tab === 'drivers' ? driver : '' } : { from, to }).toString();
  const r = useQuery({ queryKey: ['reports', 'drivers', tab, q], enabled: !own, placeholderData: keepPreviousData, queryFn: () => api<unknown>('GET', `${API[tab]}?${q}`) });
  // the branch names for the quality tab come from the day report
  const names = useQuery({ queryKey: ['reports', 'drivers', 'names'], enabled: tab === 'quality' || tab === 'import', queryFn: () => api<DtDay>('GET', '/api/drivers/day'), staleTime: 10 * 60e3 });
  useFocusEffect(useCallback(() => { if (tab === 'pay') void qc.refetchQueries({ queryKey: ['reports', 'driver-pay'], type: 'active' }); else if (!own) void r.refetch(); }, [tab])); // eslint-disable-line react-hooks/exhaustive-deps
  // placeholder data is the last tab's answer, which may have another shape
  const same = (x: unknown) => !!x && typeof x === 'object' && (isDay ? 'slots' in x : isRange ? 'days' in x && 'branches' in x : tab === 'quality' ? 'flags' in x : tab === 'monitor' ? 'runs' in x : false);
  const data = same(r.data) ? r.data : undefined;
  const nm: Names | undefined = (data as { names?: Names } | undefined)?.names ?? names.data?.names;
  const br = (id: string) => dtBranch(nm, id, lang);
  const go = (k: string, extra: { date?: string; branch?: string; from?: string; to?: string } = {}) => {
    setTab(k); if (extra.date != null) setDate(extra.date); if (extra.branch != null) setBranch(extra.branch); if (extra.from != null) setFrom(extra.from); if (extra.to != null) setTo(extra.to);
  };

  const bringIn = async () => {
    try {
      const pk = await pickDocument(true);
      if (!pk) return;
      const body = readDriversFile(new TextDecoder().decode(bytesOf(pk.data)));
      setBusy(true); setImported(null);
      const res = await api<{ results: NonNullable<typeof imported> }>('POST', '/api/drivers/import', body);
      setImported(res.results);
    } catch (e) { Alert.alert(t('Something went wrong'), e instanceof Error ? t(e.message) : String(e)); } finally { setBusy(false); }
  };
  const rebuild = () => setSheet({
    title: t('Rebuild history from LazyWait'), ok: t('Start'), done: 'Rebuild started',
    intro: t('The last 45 days are what the reports need; older days can be added the same way. Days that already have a final snapshot are skipped. Rebuilt days are marked “Recovered”.'),
    fields: [{ name: 'from', label: t('From'), kind: 'date', required: true, value: [daysBefore(today, 45), '2026-12-01'].sort()[1] }, { name: 'to', label: t('To'), kind: 'date', required: true, value: daysBefore(today, 1) }],
    save: async (v) => { await api('POST', '/api/drivers/rebuild', { from: v.from, to: v.to }); },
  });

  const filters = (
    <Card bodyStyle={{ gap: space.sm }}>
      {isDay ? <View style={os.row}><T size="sm" weight="500" color={color.ink2} style={{ flex: 1 }}>{t('Date')}</T>
        <DateTimeField mode="date" label={t('Date')} value={date || (data as DtDay | undefined)?.op_date || daysBefore(today, 1)} onChange={(v) => v && setDate(v > today ? today : v)} /></View> : null}
      {isRange || tab === 'quality' ? <DateRange from={from || (data as DtRange | undefined)?.from || `${today.slice(0, 7)}-01`} to={to || (data as DtRange | undefined)?.to || daysBefore(today, 1)} onChange={(a, b) => { setFrom(a); setTo(b); }} /> : null}
      {isDay || isRange ? <Choose label={t('Branch')} value={branch} onChange={setBranch} none={t('All branches')} options={dtBranchChoices(nm, lang)} /> : null}
      {tab === 'drivers' ? <View style={[os.row, { alignItems: 'flex-end' }]}>
        <View style={{ flex: 1 }}><Field label={t('Driver (exact name)')} value={typed} onChangeText={setTyped} onSubmitEditing={() => setDriver(typed)} /></View>
        <Button small kind="plain" label={t('Show')} onPress={() => setDriver(typed)} style={{ marginBottom: 12 }} />
      </View> : null}
    </Card>
  );
  const tiles = (m: DtMetrics) => (
    <Stats>
      <Stat value={dtNum(m.assigned)} label={t('Driver-assigned orders (paid + open)')} hot />
      <Stat value={dtNum(m.paid)} label={t('Paid driver orders (not “delivered”)')} />
      <Stat value={dtNum(m.delivery_total)} label={t('Delivery total (all channels)')} />
      <Stat value={dtNum(m.pickups)} label={t('Pickups and in store')} />
      <Stat value={dtPct(m.coverage)} label={t('Driver-name coverage')} />
    </Stats>
  );
  const branchCard = (b: DtMetrics & { lw_branch: string; dispatch?: { deliveries: number; canceled: number } | null; days?: number; complete_days?: number }, onOpen: () => void) => (
    <Pressable key={b.lw_branch} onPress={onOpen} accessibilityRole="button">
      <Card title={br(b.lw_branch)} right={<T weight="700">{dtNum(b.assigned)}</T>} bodyStyle={{ gap: 0 }}>
        <T size="xs" muted>{`${t('Paid')} ${dtNum(b.paid)} · ${t('Still open')} ${dtNum(b.open)} · ${t('Void')} ${dtNum(b.void)} · ${t('Refund')} ${dtNum(b.refund)}`}</T>
        <Row label={t('Delivery total')} value={dtNum(b.delivery_total)} />
        {DT_CH.slice(1).map(([c, l]) => (b.channels[c] ? <Row key={c} label={t(l)} value={dtNum(b.channels[c])} /> : null))}
        <Row label={t('Pickups')} value={dtNum(b.pickups)} />
        <Row label={t('Coverage')} value={dtPct(b.coverage)} />
        {b.dispatch !== undefined ? <Row label={t('LazyWait dispatch')} value={b.dispatch ? dtNum(b.dispatch.deliveries - b.dispatch.canceled) : '—'} /> : null}
        {b.days != null ? <Row label={t('Days')} value={`${b.complete_days}/${b.days}`} /> : null}
      </Card>
    </Pressable>
  );

  const body = () => {
    if (tab === 'import') return (
      <Card bodyStyle={{ gap: space.sm, alignItems: 'flex-start' }}>
        <T size="sm" muted>{t('A delivery-driver file (format spicymeal.lwdrivers.v1) with one or more days of LazyWait orders, or the old driver tracker’s hourly figures. Each day is added as new snapshots; nothing already here is changed.')}</T>
        <Button icon="document-outline" label={t('Choose a file')} busy={busy} onPress={() => { void bringIn(); }} />
        {imported ? imported.map((x, i) => (
          <View key={i} style={[os.line, { alignSelf: 'stretch' }]}>
            <T size="sm" style={{ flex: 1 }}>{`${fmtDate(x.op_date)}${x.slot ? ` · ${x.slot}` : ''}`}</T>
            {x.error ? <T size="sm" color={color.bad}>{t(x.error)}</T> : <T size="sm">{`${x.outcome ?? ''} · ${t('Orders')} ${dtNum(x.orders)} · ${t('Snapshots')} ${dtNum(x.snapshots)}`}</T>}
          </View>
        )) : null}
      </Card>
    );
    if (r.isPending || (!data && r.isFetching)) return <Loading />;
    if (r.isError) return <Failed error={r.error} retry={() => { void r.refetch(); }} />;
    if (!data) return null;

    if (isDay) {
      const d = data as DtDay;
      if (!d.total) return <Empty icon="car-outline" text={t('No snapshot for this day yet. It shows as missing, not as zero.')} />;
      const asOf = (
        <Note tone={d.complete ? 'info' : 'warn'}>
          {`${t(d.complete ? 'Day complete (final 01:00 snapshot).' : 'Day not complete yet.')} ${t('Figures as of')} ${d.as_of?.slot ?? ''} · ${t(DT_STATE[d.as_of?.kind ?? ''] ?? d.as_of?.kind ?? '')}`
            + (d.as_of?.status === 'partial' ? ` · ${t('Some branches missing')}` : '')
            + (d.branches_failed?.length ? `\n${t('Branches that did not answer (left out, not zero):')} ${d.branches_failed.map(br).join(', ')}` : '')}
        </Note>
      );
      if (tab === 'hourly') return <>
        {asOf}{tiles(d.total)}
        <Card title={t('Hour by hour')} bodyStyle={{ gap: 0 }}>
          {d.slots.map((x) => (x.state === 'missing'
            ? <View key={x.slot} style={os.line}><T weight="700" style={{ width: 56 }}>{x.slot}</T><Badge label={t('Missing')} tone="bad" /><T size="xs" muted style={{ flex: 1 }}>{t('Missing: no collection for this hour.')}</T></View>
            : <View key={x.slot} style={[os.line, { alignItems: 'flex-start' }]}>
              <T weight="700" style={{ width: 56 }}>{x.slot}</T>
              <View style={{ flex: 1, gap: 2 }}>
                <View style={[os.row, { flexWrap: 'wrap', gap: 4 }]}><Badge label={t(DT_STATE[x.state] ?? x.state)} tone={x.state === 'live' ? 'ok' : 'plain'} />{x.status === 'partial' ? <Badge label={t('Partial')} tone="bad" /> : null}</View>
                <T size="xs" muted>{`${t('Paid')} ${dtNum(x.total?.paid)} · ${t('Delivery total')} ${dtNum(x.total?.delivery_total)}${x.new ? ` (${dtSigned(x.new.delivery_total)})` : ''} · ${t('LazyWait dispatch')} ${dtNum(x.dispatched)}`}</T>
                <T size="xs" muted>{`${t('Retrieved')} ${riyadhClock(x.retrieved_at)}`}</T>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <T weight="700">{dtNum(x.total?.assigned)}</T>
                <T size="xs" color={x.new && x.new.assigned < 0 ? color.bad : color.ink3}>{x.new ? dtSigned(x.new.assigned) : '—'}</T>
              </View>
            </View>))}
          <T size="xs" muted style={{ paddingTop: space.sm }}>{`${t('Each hour is cumulative for the day. “New this hour” compares with the hour before over the same branches; a negative number is real (a void or a driver changed).')} ${t('“Recovered” hours were rebuilt later from the orders’ creation times. LazyWait dispatch is read at the hour itself and cannot be rebuilt for past hours.')}`}</T>
        </Card>
      </>;
      return <>
        {asOf}{tiles(d.total)}
        {d.branches.map((b) => branchCard(b, () => setBranch(b.lw_branch)))}
        <Card title={t('Drivers by exact name')} bodyStyle={{ gap: 0 }}>
          {d.drivers.length ? d.drivers.map((x) => (
            <View key={`${x.lw_branch}|${x.driver}`} style={os.line}>
              <View style={{ flex: 1 }}><Name s={x.driver} /><T size="xs" muted>{`${br(x.lw_branch)} · ${t('Paid')} ${x.P} · ${t('Still open')} ${x.O} · ${t('Void')} ${x.V} · ${t('Refund')} ${x.R}`}</T></View>
              <T weight="700">{dtNum(x.assigned)}</T>
            </View>
          )) : <T muted>{t('No order carries a driver name on this day.')}</T>}
        </Card>
        {d.dispatch ? <Card title={t('Dispatched in LazyWait')} right={<T size="xs" muted>{`${t('as of')} ${d.dispatch.as_of.slot}`}</T>} bodyStyle={{ gap: 0 }}>
          {d.dispatch.drivers.length ? d.dispatch.drivers.map((x) => (
            <View key={`${x.lw_branch}|${x.driver_id}`} style={os.line}>
              <View style={{ flex: 1 }}><Name s={x.driver_name || x.driver_id} /><T size="xs" muted>{`${br(x.lw_branch)} · ${t('Delivered')} ${x.delivered} · ${t('Canceled')} ${x.canceled}`}</T></View>
              <T weight="700">{dtNum(x.deliveries)}</T>
            </View>
          )) : <T muted>{t('No delivery was dispatched through LazyWait on this day.')}</T>}
        </Card> : null}
        <Card title={t('Orders by channel and status')} bodyStyle={{ gap: 0 }}>
          <View style={os.line}><View style={{ flex: 1 }} />{['Paid', 'Still open', 'Void', 'Refund'].map((h) => <T key={h} size="xs" weight="700" style={{ width: 46, textAlign: 'right' }}>{t(h)}</T>)}</View>
          {[...DT_CH, ['PCK', 'Pickup / in store']].map(([c, l]) => (
            <View key={c} style={os.line}><T size="xs" style={{ flex: 1 }}>{t(l)}</T>{['P', 'O', 'V', 'R'].map((s) => <T key={s} size="xs" style={{ width: 46, textAlign: 'right' }}>{dtNum(d.total!.matrix?.[c]?.[s] ?? 0)}</T>)}</View>
          ))}
        </Card>
        <T size="xs" muted>{t('LazyWait has no “delivered” status on orders, so paid orders are not called delivered. Driver-name coverage = named-driver orders ÷ (named-driver orders + deliveries with no driver name).')}</T>
      </>;
    }

    if (isRange) {
      const d = data as DtRange;
      const days = <Note tone={d.incomplete_days || d.missing_days ? 'warn' : 'info'}>{`${t('Complete days')}: ${d.complete_days} · ${t('Incomplete days')}: ${d.incomplete_days} · ${t('Missing days')}: ${d.missing_days}. ${t('Averages use complete days only; incomplete and missing days are never filled in.')}`}</Note>;
      if (tab === 'drivers') return <>
        {days}
        <Card title={t('Drivers by exact name and branch')} bodyStyle={{ gap: 0 }}>
          {d.drivers.length ? d.drivers.map((x) => (
            <View key={`${x.lw_branch}|${x.driver}`} style={[os.line, { alignItems: 'flex-start' }]}>
              <View style={{ flex: 1, gap: 1 }}>
                <Name s={x.driver} />
                <T size="xs" muted>{`${br(x.lw_branch)} · ${t('Paid')} ${x.P} · ${t('Still open')} ${x.O} · ${t('Void')} ${x.V} · ${t('Refund')} ${x.R}`}</T>
                <T size="xs" muted>{`${t('Days active')} ${x.days_active}${x.first_day ? ` · ${fmtDate(x.first_day)} – ${fmtDate(x.last_day ?? x.first_day)}` : ''}`}</T>
              </View>
              <T weight="700">{dtNum(x.assigned)}</T>
            </View>
          )) : <T muted>{t('No driver names in these days.')}</T>}
        </Card>
        {d.dispatch_drivers.length ? <Card title={t('Dispatched in LazyWait')} bodyStyle={{ gap: 0 }}>
          {d.dispatch_drivers.map((x) => (
            <View key={`${x.lw_branch}|${x.driver_id}`} style={os.line}>
              <View style={{ flex: 1 }}><Name s={x.driver_name || x.driver_id} /><T size="xs" muted>{`${br(x.lw_branch)} · ${t('Delivered')} ${x.delivered} · ${t('Canceled')} ${x.canceled} · ${t('Days active')} ${x.days_active}`}</T></View>
              <T weight="700">{dtNum(x.deliveries)}</T>
            </View>
          ))}
        </Card> : null}
      </>;
      return <>
        {days}
        <Stats>
          <Stat value={dtNum(d.total.assigned)} label={t('Driver-assigned orders')} hot />
          <Stat value={dtNum(d.total.paid)} label={t('Paid driver orders')} />
          <Stat value={dtNum(d.total.delivery_total)} label={t('Delivery total')} />
          <Stat value={d.average_per_complete_day ? dtNum(Math.round(d.average_per_complete_day.assigned)) : '—'} label={t('Driver-assigned per complete day')} />
          <Stat value={dtPct(d.total.coverage)} label={t('Driver-name coverage')} />
        </Stats>
        {d.branches.map((b) => branchCard(b, () => setBranch(b.lw_branch)))}
        <Card title={t('Per day')} bodyStyle={{ gap: 0 }}>
          {d.days.map((x) => (x.state === 'missing'
            ? <View key={x.op_date} style={os.line}><T size="sm" style={{ flex: 1 }}>{fmtDate(x.op_date)}</T><Badge label={t('Missing')} tone="bad" /></View>
            : <Pressable key={x.op_date} onPress={() => go('day', { date: x.op_date })} style={os.line} accessibilityRole="button">
              <View style={{ flex: 1, gap: 1 }}>
                <T size="sm" weight="600">{fmtDate(x.op_date)}</T>
                <T size="xs" muted>{`${t('Paid')} ${dtNum(x.total?.paid)} · ${t('Delivery total')} ${dtNum(x.total?.delivery_total)} · ${t('Coverage')} ${dtPct(x.total?.coverage)}`}</T>
              </View>
              {x.state === 'complete' ? null : <Badge label={`${t('Incomplete')} ${x.as_of ?? ''}`} tone="warn" />}
              <T weight="700">{dtNum(x.total?.assigned)}</T>
            </Pressable>))}
        </Card>
      </>;
    }

    if (tab === 'quality') {
      const d = data as DtQuality;
      return <>
        <Card title={t('Similar driver names to look at')} bodyStyle={{ gap: 0 }}>
          <T size="xs" muted>{t('These are only suggestions for a person to check. They are never merged or counted together: each exact name stays its own driver.')}</T>
          {d.similar_names.length ? d.similar_names.map((x, i) => (
            <View key={i} style={os.line}><View style={{ flex: 1 }}><Name s={x.a} /><Name s={x.b} /></View><T size="xs" muted style={{ maxWidth: '45%' }}>{t(DT_SIMILAR[x.reason] ?? x.reason)}</T></View>
          )) : <T muted>{t('No similar names.')}</T>}
        </Card>
        <Card title={t('Flags')} bodyStyle={{ gap: 0 }}>
          {d.flags.length ? d.flags.map((x, i) => (
            <View key={i} style={os.line}><View style={{ flex: 1 }}><T size="sm">{t(DT_FLAG[x.flag] ?? x.flag)}</T><T size="xs" muted>{`${fmtDate(x.op_date)} · ${br(x.lw_branch)}`}</T></View><T weight="700">{dtNum(x.n)}</T></View>
          )) : <T muted>{t('No flags.')}</T>}
        </Card>
        <Card title={t('Check against LazyWait’s channel sales')} bodyStyle={{ gap: 0 }}>
          {d.reconciliation.length ? d.reconciliation.map((x, i) => (
            <View key={i} style={[os.line, { alignItems: 'flex-start' }]}>
              <View style={{ flex: 1, gap: 1 }}>
                <T size="sm" weight="600">{`${fmtDate(x.op_date)} · ${br(x.lw_branch)}`}</T>
                {x.detail.slice(0, 8).map((y, k) => <T key={k} size="xs" muted>{`${y.order_type}: ${y.ours.P}-${y.ours.V}-${y.ours.R} / ${y.lazywait.P}-${y.lazywait.V}-${y.lazywait.R}`}</T>)}
              </View>
              <Badge label={t(x.ok ? 'Same' : 'Differs')} tone={x.ok ? 'ok' : 'bad'} />
            </View>
          )) : <T muted>{t('No checks yet. They run with the 01:00 collection.')}</T>}
        </Card>
        {d.legacy_vs_lazywait.length ? <Card title={t('Old tracker against LazyWait')} bodyStyle={{ gap: 0 }}>
          {d.legacy_vs_lazywait.map((x, i) => (
            <View key={i} style={{ paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: color.line }}>
              <T size="sm" weight="600">{`${fmtDate(x.op_date)} · ${br(x.lw_branch)}`}</T>
              <T size="xs" muted>{x.differences.map((y) => `${t(DT_LEGACY[y.what] ?? y.what)} ${y.legacy} / ${y.lazywait}`).join(' · ')}</T>
            </View>
          ))}
        </Card> : null}
        <Card title={t('Fulfilment states seen')} bodyStyle={{ gap: space.xs }}>
          <View style={[os.row, { flexWrap: 'wrap', gap: 4 }]}>{d.fulfillment_statuses.length ? d.fulfillment_statuses.map((x, i) => <Badge key={i} label={`${x.v ?? '—'} · ${x.n}`} tone="plain" dot={false} />) : <T muted>—</T>}</View>
          <T size="xs" muted>{t('Shown for information only; not used in any figure yet.')}</T>
        </Card>
      </>;
    }

    const d = data as DtMonitor;
    return <>
      <Note tone={d.lazywait_connected ? 'info' : 'warn'}>{t(d.lazywait_connected ? 'LazyWait is connected: the collection runs every hour from 13:00 to 01:00.' : 'LazyWait is not connected yet, so nothing is collected automatically. The administrator connects it in Settings.')}</Note>
      {d.rebuild ? <Note tone={d.rebuild.error ? 'warn' : 'info'}>{`${t('History rebuild')} ${d.rebuild.from} – ${d.rebuild.to}: ${t(d.rebuild.running ? 'running' : 'finished')} · ${d.rebuild.days.length} ${t('days')}${d.rebuild.error ? ` · ${d.rebuild.error}` : ''}`}</Note> : null}
      {user?.role === 'ADMIN' && d.lazywait_connected ? <Button icon="refresh-outline" kind="plain" label={t('Rebuild history from LazyWait')} onPress={rebuild} /> : null}
      <Card title={t('Hours collected')} bodyStyle={{ gap: 0 }}>
        {d.grid.map((g) => {
          const got = g.slots.filter((x) => x.kind !== 'missing').length, part = g.slots.filter((x) => x.status === 'partial').length;
          return (
            <View key={g.op_date} style={[os.line, { alignItems: 'flex-start' }]}>
              <T size="sm" weight="600" style={{ width: 96 }}>{fmtDate(g.op_date)}</T>
              <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 3 }}>
                {g.slots.map((x) => <View key={x.slot} accessibilityLabel={`${x.slot} ${t(DT_STATE[x.kind] ?? x.kind)}`} style={{ width: 14, height: 14, borderRadius: 3, backgroundColor: x.kind === 'missing' ? color.line : x.status === 'partial' ? color.warn : x.kind === 'live' ? color.ok : color.gold400 }} />)}
              </View>
              <T size="xs" muted>{`${got}/13${part ? ` · ${t('Partial')} ${part}` : ''}`}</T>
            </View>
          );
        })}
        <View style={[os.row, { flexWrap: 'wrap', gap: space.sm, paddingTop: space.xs }]}>
          <T size="xs" muted>13:00 → 01:00</T>
          {([['On time', color.ok], ['Late', color.gold400], ['Partial', color.warn], ['Missing', color.line]] as [string, string][]).map(([l, c]) => (
            <View key={l} style={[os.row, { gap: 4 }]}><View style={{ width: 10, height: 10, borderRadius: 2, backgroundColor: c }} /><T size="xs" muted>{t(l)}</T></View>
          ))}
        </View>
      </Card>
      <Card title={t('Runs')} bodyStyle={{ gap: 0 }}>
        {d.runs.length ? d.runs.map((x, i) => (
          <View key={i} style={[os.line, { alignItems: 'flex-start' }]}>
            <View style={{ flex: 1, gap: 1 }}>
              <T size="sm" weight="600">{`${fmtDate(x.op_date)}${x.slot ? ` · ${x.slot}` : ''} · ${t(DT_TRIGGER[x.trigger] ?? x.trigger)}`}</T>
              <T size="xs" muted>{`${t('Started')} ${String(x.started_at).slice(0, 16).replace('T', ' ')} UTC · ${t('Orders')} ${dtNum(x.orders)} · ${t('Requests')} ${dtNum(x.requests)}`}</T>
              {x.branches_failed.length ? <T size="xs" color={color.bad}>{`${t('Branches that failed')}: ${x.branches_failed.map(br).join(', ')}`}</T> : null}
            </View>
            <Badge label={`${t(DT_OUTCOME[x.outcome] ?? x.outcome)}${x.error_code ? ` ${x.error_code}` : ''}`} tone={x.outcome === 'success' ? 'ok' : x.outcome === 'partial' ? 'warn' : 'bad'} />
          </View>
        )) : <T muted>{t('No collections yet.')}</T>}
      </Card>
    </>;
  };

  return (
    <Screen>
      <TopBar title={t('Delivery Drivers (LazyWait)')} icon="bicycle" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { if (tab === 'pay') void qc.refetchQueries({ queryKey: ['reports', 'driver-pay'], type: 'active' }); else if (!own) void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Delivery Drivers (LazyWait)')} sub={t(SUB[tab])} icon="bicycle" />
        <Chips items={DT_TABS.map(([k, l]) => [k, t(l)] as [string, string])} value={tab} onChange={(k) => go(k)} />
        {own || tab === 'monitor' ? null : filters}
        {tab === 'pay' ? <DriverPayTab month={p.month} /> : body()}
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void r.refetch(); Alert.alert(t(msg)); }} />
    </Screen>
  );
}
