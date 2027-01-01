// Delivery Control Tower, native (the website's #/tower, CFO and administrator): every customer delivery still open
// across the branches (late ones first, from LazyWait), our trucks from the warehouse and the factory (the orders
// module), and how the days went. The orders are the ones the ERP already reads from LazyWait once an hour.
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Chips, Empty, Failed, os } from '@/components/OrdersUi';
import { DateRange, Stat, Stats } from '@/components/StockUi';
import { Badge, Button, Card, Loading, Note, PageHead, Screen, SourceTag, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';
import { CT_DID, CT_FROM, CT_LEVEL, CT_STAGE, CT_TABS, CT_TRUCK, CT_WHO, ctActions, ctBranch, ctBranchChoices, ctClock, ctDefaultRange, ctLimitsBody, ctMoney, ctNoteBody, ctNum, ctSplit, ctTab,
  type CtGroup, type CtLive, type CtOrder, type CtResults, type CtSettings, type CtStop, type CtTrucks } from '@/lib/tower-core';

// a row of label and figure
function Row({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return <View style={os.line}><T size="sm" muted style={{ flex: 1 }}>{label}</T><T size="sm" weight="500" color={tone}>{value}</T></View>;
}
const SUB: Record<string, string> = { live: 'Every customer delivery still open, late ones first', trucks: 'Our trucks from the warehouse and the factory to the branches, today', results: 'Deliveries per branch and hour, and the ones never closed' };

export default function DeliveryTowerScreen() {
  const p = useLocalSearchParams<{ tab?: string; branch?: string }>();
  const { t, lang, user } = useSession();
  const today = user?.today ?? riyadhToday();
  const [tab, setTab] = useState(ctTab(p.tab));
  const [branch, setBranch] = useState(p.branch ?? '');
  const [range, setRange] = useState<[string, string]>(ctDefaultRange(today));
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const min = (m: number | null | undefined) => (m == null ? '—' : `${Math.round(m)} ${t('min')}`);
  const level = (l: string | null) => { const x = l ? CT_LEVEL[l] : null; return x ? <Badge label={t(x[0])} tone={x[1]} /> : <Badge label={t('Not timed')} />; };

  const live = useQuery({ queryKey: ['reports', 'tower', 'live'], enabled: tab === 'live', refetchInterval: 60e3, queryFn: () => api<CtLive>('GET', '/api/tower') });
  const trucks = useQuery({ queryKey: ['reports', 'tower', 'trucks'], enabled: tab === 'trucks', refetchInterval: 60e3, queryFn: () => api<CtTrucks>('GET', '/api/tower/trucks') });
  const rq = new URLSearchParams({ from: range[0], to: range[1], branch }).toString();
  const results = useQuery({ queryKey: ['reports', 'tower', 'results', rq], enabled: tab === 'results', placeholderData: keepPreviousData, queryFn: () => api<CtResults>('GET', `/api/tower/results?${rq}`) });
  const r = tab === 'live' ? live : tab === 'trucks' ? trucks : results;
  useFocusEffect(useCallback(() => { void r.refetch(); }, [tab])); // eslint-disable-line react-hooks/exhaustive-deps
  const names = live.data?.names ?? results.data?.names;
  const br = (id: string) => ctBranch(names, id, lang);

  const limits = (s: CtSettings) => setSheet({
    title: t('Time limits'), ok: t('Save'), done: 'Saved', intro: t('Minutes since the order was made.'),
    fields: ([['own_watch', 'Our driver: watch after (minutes)'], ['own_late', 'Our driver: late after (minutes)'], ['locate_watch', 'Locate: watch after (minutes)'], ['locate_late', 'Locate: late after (minutes)'],
      ['truck_watch', 'Truck: watch after (minutes on the road)'], ['truck_late', 'Truck: late after (minutes on the road)']] as [keyof CtSettings, string][])
      .map(([name, label]) => ({ name, label: t(label), kind: 'number' as const, required: true, value: String(s[name]) })),
    save: async (v) => { await api('PUT', '/api/tower/settings', ctLimitsBody(v)); },
  });
  const record = (o: CtOrder) => setSheet({
    title: t('What was done about this order'), ok: t('Save'), done: 'Saved', intro: `${o.order_number ?? ''} · ${br(o.lw_branch)} · ${min(o.minutes)}`,
    fields: [{ name: 'action', label: t('What was done'), kind: 'choose', required: true, value: '', options: ctActions(o.fleet).map((x) => ({ value: x.value, label: t(x.label) })) },
      { name: 'note', label: t('Note'), kind: 'long', value: '', max: 300 }],
    save: async (v) => { await api('POST', `/api/tower/orders/${encodeURIComponent(o.order_ref)}/notes`, ctNoteBody(v)); },
  });

  const orderCard = (o: CtOrder) => {
    const st = CT_STAGE[o.stage];
    return (
      <Card key={o.order_ref} bodyStyle={{ gap: 4 }}>
        <View style={os.row}>{level(o.level)}<T weight="700" style={{ flex: 1, textAlign: 'right' }}>{min(o.minutes)}</T><T size="xs" muted>{ctClock(o.created_at)}</T></View>
        <View style={os.row}><T weight="600" style={{ flex: 1 }}>{`${o.order_number ?? '—'} · ${br(o.lw_branch)}`}</T>{st ? <Badge label={t(st[0])} tone={st[1]} /> : null}</View>
        <T size="sm" muted>{[t(CT_FROM[o.channel] ?? o.channel), o.driver ? o.driver : t(CT_WHO[o.fleet]), `${ctMoney(o.total_h)} ${t('SAR')}`, o.fleet === 'OWN' && !o.paid ? t('Not paid yet') : ''].filter(Boolean).join(' · ')}</T>
        {o.handled ? <T size="sm">{`${t(CT_DID[o.handled.action] ?? o.handled.action)}${o.handled.note ? `: ${o.handled.note}` : ''} · ${o.handled.by_name} · ${ctClock(o.handled.created_at)}`}</T> : null}
        {o.level === 'late' || o.level === 'watch' ? <View style={os.row}><Button small kind="plain" icon="create-outline" label={t(o.handled ? 'Add more' : 'Record what was done')} onPress={() => record(o)} /></View> : null}
      </Card>
    );
  };

  const liveBody = (d: CtLive) => {
    const { attention, rest } = ctSplit(d.orders, branch);
    const tt = d.total;
    return <>
      {!d.connected ? <Note tone="warn">{t('LazyWait is not connected, so no orders arrive here. The administrator connects it in Settings.')}</Note>
        : !d.as_of ? <Note tone={d.failed ? 'bad' : 'info'}>{t(d.failed ? 'The last hourly reading of LazyWait did not work. It is tried again every hour.' : 'The first reading of today’s orders is on its way. This page fills by itself within the hour.')}</Note>
        : d.stale ? <Note tone="warn">{`${t('These figures are old: LazyWait was last read at')} ${ctClock(d.as_of)}. ${t('Orders finished since then still show as open.')}`}</Note>
        : <Note tone="info">{`${t('The orders were last read from LazyWait at')} ${ctClock(d.as_of)}. ${t('They are read once an hour, so this page shows how things stood then.')}`}</Note>}
      <Stats>
        <Stat value={ctNum(tt.open)} label={t('Deliveries still open')} hot />
        <Stat value={ctNum(tt.late)} label={t('Late')} hot={tt.late > 0} />
        <Stat value={ctNum(tt.unhandled)} label={t('Late, nothing done yet')} hot={tt.unhandled > 0} />
        <Stat value={ctNum(tt.watch)} label={t('To watch')} />
        <Stat value={ctMoney(tt.unsettled_h)} label={t('Not collected yet, our drivers (SAR)')} />
        <Stat value={`${ctNum(tt.done)} / ${ctNum(tt.today)}`} label={t('Finished of today’s deliveries')} />
      </Stats>
      <Card bodyStyle={{ gap: space.sm }}><Choose label={t('Branch')} value={branch} onChange={setBranch} none={t('All branches')} options={ctBranchChoices(d.names, lang)} /></Card>
      <T weight="700">{t('Needs attention')}</T>
      {attention.length ? attention.map(orderCard) : <Empty icon="checkmark-circle-outline" text={t(d.orders.length ? 'No late deliveries.' : 'No deliveries yet today.')} />}
      {!branch && d.branches.length ? <Card title={t('Branches')}>
        {d.branches.map((b) => (
          <Pressable key={b.lw_branch} onPress={() => setBranch(b.lw_branch)} accessibilityRole="button" style={{ paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: color.line, gap: 2 }}>
            <View style={os.row}><T weight="700" style={{ flex: 1 }}>{br(b.lw_branch)}</T>{b.late ? <Badge label={`${t('Late')} ${b.late}`} tone="bad" /> : null}{b.watch ? <Badge label={`${t('Watch')} ${b.watch}`} tone="gold" /> : null}</View>
            <T size="xs" muted>{[`${t('Open')} ${b.open}`, b.oldest != null ? `${t('Oldest')} ${min(b.oldest)}` : '', `${t('With our drivers')} ${b.own_open}`, b.unsettled_h ? `${t('Not collected yet (SAR)')} ${ctMoney(b.unsettled_h)}` : '', `${t('Finished today')} ${b.done} / ${b.today}`, b.behind ? `${t('Last read')} ${ctClock(b.read_at)}` : ''].filter(Boolean).join(' · ')}</T>
          </Pressable>
        ))}
      </Card> : null}
      {rest.length ? <Card title={t('Other open deliveries')} right={<T weight="700">{ctNum(rest.length)}</T>} bodyStyle={{ gap: 0 }}>
        {rest.map((o) => <Row key={o.order_ref} label={`${o.order_number ?? '—'} · ${br(o.lw_branch)} · ${o.driver || t(CT_WHO[o.fleet])}`} value={o.level ? min(o.minutes) : t('Not timed')} />)}
      </Card> : null}
      <T size="xs" muted>{`${t('The minutes run from the order to the last reading. A late delivery was still open then; it may have been delivered since.')} ${t('Our drivers: LazyWait records no delivery time, so a delivery counts as finished when it is paid in LazyWait. A driver who returns late makes the delivery look late.')} ${t('Orders paid in our app: LazyWait shows nothing after the payment, so they are not timed. They leave this page after 90 minutes.')} ${t('Locate: finished when LazyWait shows the order as delivered.')}\n${t('Late after:')} ${t('Our driver')} ${min(d.settings.own_late)} · ${t('Locate driver')} ${min(d.settings.locate_late)}`}</T>
    </>;
  };

  const stopCard = (o: CtStop) => {
    const st = CT_TRUCK[o.stage];
    return (
      <Pressable key={o.order_id} onPress={() => router.push({ pathname: '/orders/[id]', params: { id: String(o.order_id) } })} accessibilityRole="button">
        <Card bodyStyle={{ gap: 4 }}>
          <View style={os.row}>{o.level ? level(o.level) : <Badge label={t('Not loaded')} />}{o.old ? <T size="xs" color={color.bad}>{t('From an earlier day')}</T> : null}<T weight="700" style={{ flex: 1, textAlign: 'right' }}>{o.since ? min(o.minutes) : o.old ? fmtDate(o.order_date) : '—'}</T>{o.since ? <T size="xs" muted>{ctClock(o.since)}</T> : null}</View>
          <View style={os.row}><T weight="600" style={{ flex: 1 }}>{o.branch_name}</T><SourceTag code={o.source_code} /><Badge label={t(st[0])} tone={st[1]} /></View>
          <T size="sm" muted>{[`${t('Car')}: ${o.cars.length ? o.cars.join(' · ') : '—'}`, `${t('Sections')}: ${o.parts.map((x) => x.section).join(' · ')}`, `${t('Items')} ${ctNum(o.items)}`].join(' · ')}</T>
        </Card>
      </Pressable>
    );
  };
  const trucksBody = (d: CtTrucks) => {
    const tt = d.total;
    return <>
      <Stats>
        <Stat value={ctNum(tt.open)} label={t('Stops still to deliver')} hot />
        <Stat value={ctNum(tt.on_road)} label={t('On the road now')} />
        <Stat value={ctNum(tt.late)} label={t('Late')} hot={tt.late > 0} />
        <Stat value={ctNum(tt.to_load)} label={t('Not loaded yet')} />
        <Stat value={ctNum(tt.done)} label={t('Delivered today')} />
      </Stats>
      <T weight="700">{t('Stops still to deliver')}</T>
      {d.stops.length ? d.stops.map(stopCard) : <Empty icon="car-outline" text={t('Nothing on the road. Every order of today was delivered, or none was accepted yet.')} />}
      <Card title={t('Cars')} bodyStyle={{ gap: 0 }}>
        {d.cars.length ? d.cars.map((c, i) => (
          <View key={c.driver_name ?? `none${i}`} style={{ paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: color.line, gap: 2 }}>
            <View style={os.row}><T weight="700" style={{ flex: 1 }}>{c.driver_name ?? t('No car yet')}</T>{c.late ? <Badge label={`${t('Late')} ${c.late}`} tone="bad" /> : null}</View>
            <T size="xs" muted>{[`${t('To load')} ${c.to_load}`, `${t('On the road')} ${c.on_road}`, c.oldest != null ? `${t('Oldest')} ${min(c.oldest)}` : '', `${t('Delivered today')} ${c.done}`].filter(Boolean).join(' · ')}</T>
          </View>
        )) : <T size="sm" muted>{t('No deliveries today')}</T>}
      </Card>
      {d.done.length ? <Card title={t('Delivered today')} right={<T weight="700">{ctNum(d.done.length)}</T>} bodyStyle={{ gap: 0 }}>
        {d.done.map((o) => <Row key={o.order_id} label={`${o.branch_name} · ${o.cars.join(' · ') || '—'} · ${ctClock(o.since)}`} value={`${t('Took')} ${min(o.minutes)}`} />)}
      </Card> : null}
      <T size="xs" muted>{`${t('A stop is on the road from the moment its first section is loaded until the driver marks it delivered or the branch confirms receiving. The warehouse and the factory load the same stop separately.')}\n${t('Late after:')} ${min(d.settings.truck_late)} · ${t('Watch after:')} ${min(d.settings.truck_watch)}. ${t('These are starting values: change them under Time limits. An order from an earlier day that was not delivered is always late.')}\n${t('The cars, loading and stop order are managed in Drivers & Picking.')}`}</T>
    </>;
  };

  const groupCard = (title: string, g: CtGroup, key: string) => (
    <Card key={key} title={title} right={<T weight="700">{ctNum(g.orders)}</T>} bodyStyle={{ gap: 0 }}>
      <Row label={t('Our drivers')} value={ctNum(g.own)} /><Row label={t('Locate')} value={ctNum(g.locate)} />
      <Row label={t('From our app')} value={ctNum(g.app)} /><Row label={t('From the call centre')} value={ctNum(g.call)} />
      <Row label={t('Cancelled')} value={ctNum(g.cancelled)} /><Row label={t('Never closed')} value={ctNum(g.never_closed)} tone={g.never_closed ? color.bad : undefined} />
      {g.unpaid_h ? <Row label={t('Never entered as paid (SAR)')} value={ctMoney(g.unpaid_h)} /> : null}
    </Card>
  );
  const resultsBody = (d: CtResults) => <>
    <Card bodyStyle={{ gap: space.sm }}>
      <DateRange from={range[0]} to={range[1]} onChange={(a, b) => setRange([a, b])} />
      <Choose label={t('Branch')} value={branch} onChange={setBranch} none={t('All branches')} options={ctBranchChoices(d.names, lang)} />
    </Card>
    <Stats>
      <Stat value={ctNum(d.total.orders)} label={t('Deliveries')} hot />
      <Stat value={ctNum(d.total.own)} label={t('Our drivers')} />
      <Stat value={ctNum(d.total.locate)} label={t('Locate')} />
      <Stat value={ctNum(d.total.never_closed)} label={t('Never closed')} hot={d.total.never_closed > 0} />
      <Stat value={ctMoney(d.total.unpaid_h)} label={t('Never entered as paid (SAR)')} />
    </Stats>
    {d.total.orders || d.total.cancelled ? <>
      <T weight="700">{t('Branches')}</T>
      {d.branches.map((b) => groupCard(br(b.lw_branch), b, b.lw_branch))}
      <T weight="700">{t('By hour of the order')}</T>
      {d.hours.map((h) => groupCard(`${String(h.hour).padStart(2, '0')}:00`, h, `h${h.hour}`))}
    </> : <Empty icon="time-outline" text={t('No deliveries are stored for these days.')} />}
    <T size="xs" muted>{`${t('Days run from 04:00 to 04:00. Cancelled orders are not counted as deliveries.')} ${t('Never closed: still open in LazyWait 12 hours after the order. For our drivers that means the money was never entered; the amount is shown beside it.')} ${t('How long a delivery took is not shown: the orders are read once an hour, which is too far apart to time them.')}`}</T>
  </>;

  const settings = (live.data ?? trucks.data)?.settings;
  return (
    <Screen>
      <TopBar title={t('Delivery Control Tower')} icon="car-outline" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Delivery Control Tower')} sub={t(SUB[tab])} icon="car-outline" />
        <View style={os.row}><View style={{ flex: 1 }}><Chips items={CT_TABS.map(([k, l]) => [k, t(l)])} value={tab} onChange={setTab} /></View>
          {settings ? <Button small kind="plain" icon="options-outline" label={t('Time limits')} onPress={() => limits(settings)} /> : null}</View>
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} />
          : tab === 'live' && live.data ? liveBody(live.data) : tab === 'trucks' && trucks.data ? trucksBody(trucks.data) : tab === 'results' && results.data ? resultsBody(results.data) : null}
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void r.refetch(); Alert.alert(t(msg)); }} />
    </Screen>
  );
}
