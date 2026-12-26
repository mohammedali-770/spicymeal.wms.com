// Call Centre (the website's #/calls): who is calling now, missed calls to ring back, phone orders, every call, the results
// (administrator and CFO) and the settings (administrator).
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { ShareCsv } from '@/components/BooksUi';
import { CallLine, Fact, OrderCard, RingButton, useWaited } from '@/components/CallsUi';
import { Choose } from '@/components/Choose';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Chips, Empty, Failed, os } from '@/components/OrdersUi';
import { DateRange, Stat, Stats } from '@/components/StockUi';
import { Badge, Button, Card, Field, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { csvOf } from '@/lib/books-core';
import { sarIn } from '@/lib/buy-core';
import { BACK_STATE, CALL_STATE, callTab, callTabs, desk, ORDER_STATE, type Call, type CallResults, type CallSettings, type CallTab, type Caller, type Extension, type Live, type MissedCalls, type MissedPerson, type PhoneMenu, type PhoneOrder, minutesSince } from '@/lib/calls-core';
import { fmtDateTime } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import { sar } from '@/lib/me-core';
import { daysBefore } from '@/lib/report-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
const NOT_READY = 'Customer numbers cannot be kept yet: the keys that protect them are not set on the server. Ask the administrator.';
type Ask = (s: SheetSpec) => void;

export default function CallCentre() {
  const p = useLocalSearchParams<{ tab?: string }>();
  const { t, user } = useSession();
  const [tab, setTab] = useState<CallTab>(callTab(p.tab, user?.role));
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const [tick, setTick] = useState(0);
  const tabs = callTabs(user?.role), Tab = { now: Now, missed: Missed, orders: Orders, log: Log, results: Results, settings: Settings }[tab];
  useEffect(() => { if (p.tab) setTab(callTab(p.tab, user?.role)); }, [p.tab, user?.role]);
  return (
    <Screen>
      <TopBar title={t('Call Centre')} icon="call" onBack={back} />
      <Tab key={tab} ask={setSheet} tick={tick} head={<>
        <PageHead title={t('Call Centre')} sub={t(tab === 'results' ? 'How calls are answered and what the phone sells. No customer names or numbers.' : 'Who is calling, orders taken on the phone, and missed calls to ring back.')} icon="call" />
        {tabs.length > 1 ? <Chips items={tabs.map(([k, l]): [CallTab, string] => [k, t(l)])} value={tab} onChange={setTab} /> : null}
      </>} />
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); setTick((n) => n + 1); if (msg) Alert.alert(t(msg)); }} />
    </Screen>
  );
}
interface TabProps { head: React.ReactNode; ask: Ask; tick: number }

/** One tab's data: read when it opens, after a change, on a pull, and by itself every few seconds where it is live. */
function useTab<X>(name: string, path: string, tick: number, every?: number) {
  const r = useQuery({ queryKey: ['calls', name, path], placeholderData: keepPreviousData, refetchInterval: every, queryFn: () => api<X>('GET', path) });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (tick) void r.refetch(); }, [tick]); // eslint-disable-line react-hooks/exhaustive-deps
  return r;
}
function Body({ r, head, children }: { r: ReturnType<typeof useTab<unknown>>; head: React.ReactNode; children: React.ReactNode }) {
  const [pull, setPull] = useState(false);
  return (
    <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={pull} onRefresh={() => { setPull(true); void r.refetch().finally(() => setPull(false)); }} tintColor={color.accent} />}>
      {head}
      {r.isPending ? <Loading /> : r.isError && !r.data ? <Failed error={r.error as Error} retry={() => { void r.refetch(); }} /> : children}
    </ScrollView>
  );
}
async function openCaller(body: { phone?: string; call_id?: number }, t: (s: string) => string) {
  try { desk.who = await api<Caller>('POST', '/api/callers/find', body); router.push('/calls/caller'); return true; } catch (e) { Alert.alert(t('Not found'), t((e as Error).message)); return false; }
}
const newOrder = () => { desk.who = null; desk.again = null; desk.fromTill = false; router.push('/calls/order'); };
export function writeCallSheet(t: (s: string) => string, phone = '', dir: 'IN' | 'OUT' = 'IN'): SheetSpec {
  return { title: t('Write down a call'), ok: t('Save'), done: 'Call written down', fields: [
    { name: 'phone', label: t('The caller’s number'), value: phone, required: true, kind: 'number' },
    { name: 'direction', label: t('Who called'), kind: 'choose', required: true, value: dir, options: [{ value: 'IN', label: t('The customer called us') }, { value: 'OUT', label: t('We called the customer') }] },
    { name: 'answered', label: t('Did you speak?'), kind: 'choose', required: true, value: 'yes', options: [{ value: 'yes', label: t('Yes') }, { value: 'no', label: t('No, it was not answered') }] },
    { name: 'note', label: t('What it was about'), kind: 'long', max: 500 }],
  save: async (v) => { await api('POST', '/api/calls', { phone: v.phone, direction: v.direction, answered: v.answered === 'yes', note: v.note }); } };
}
/** The buttons of one order: another branch, and cancel. */
function OrderActions({ o, ask }: { o: PhoneOrder; ask: Ask }) {
  const { t } = useSession();
  const title = `${t('Phone order')} ${o.id}`;
  const move = async () => {
    try {
      const m = await api<PhoneMenu>('GET', '/api/phone-orders/menu');
      ask({ title, intro: o.status === 'REFUSED' ? `${t('Refused by')} ${o.branch_name}${o.reason ? `: ${o.reason}` : ''}` : `${t('Now with')} ${o.branch_name}`, ok: t('Send to this branch'), done: 'Sent to the branch', fields: [{ name: 'b', label: t('Send it to'), kind: 'choose', required: true, options: m.branches.filter((b) => b.id !== o.branch_id || o.status === 'REFUSED').map((b) => ({ value: String(b.id), label: b.branch_name })) }],
        save: async (v) => { await api('POST', `/api/phone-orders/${o.id}/move`, { branch_id: Number(v.b), sent_at: o.sent_at }); } });
    } catch (e) { Alert.alert(t('Not sent'), t((e as Error).message)); }
  };
  const cancel = () => ask({ title, danger: true, intro: o.status === 'IN_TILL' ? t('The branch has already typed it into its till. It is told to take it out.') : undefined, ok: t('Cancel the order'), done: 'Order cancelled',
    fields: [{ name: 'reason', label: t('Why is it cancelled?'), kind: 'long', required: true, max: 300 }], save: async (v) => { await api('POST', `/api/phone-orders/${o.id}/cancel`, { reason: v.reason, sent_at: o.sent_at }); } });
  return <>
    {o.status === 'NEW' || o.status === 'REFUSED' ? <Button small kind="plain" label={t(o.status === 'REFUSED' ? 'Send it again' : 'Send to another branch')} onPress={() => { void move(); }} /> : null}
    {o.status !== 'CANCELLED' ? <Button small kind="plain" label={t('Cancel the order')} onPress={cancel} /> : null}
  </>;
}
function OrderList({ orders, late, ask }: { orders: PhoneOrder[]; late?: number; ask: Ask }) {
  const [open, setOpen] = useState<number | null>(null);
  return <>{orders.map((o) => <OrderCard key={o.id} o={o} open={open === o.id} onToggle={() => setOpen(open === o.id ? null : o.id)} late={late != null && (o.status === 'REFUSED' || minutesSince(o.sent_at) >= late)}><OrderActions o={o} ask={ask} /></OrderCard>)}</>;
}

function Now({ head, ask, tick }: TabProps) {
  const { t } = useSession(), waited = useWaited();
  const r = useTab<Live>('now', '/api/calls/now', tick, 5000), d = r.data;
  const [phone, setPhone] = useState(''), [busy, setBusy] = useState(false);
  const find = async () => { setBusy(true); if (await openCaller({ phone }, t)) setPhone(''); setBusy(false); };
  return (
    <Body r={r} head={head}>
      {d ? <>
        {d.ready ? <View style={os.row}><Button icon="add" label={t('Take an order')} onPress={newOrder} style={{ flex: 1 }} /></View> : <Note tone="warn">{t(NOT_READY)}</Note>}
        <Stats>
          <Stat value={String(d.missed)} label={t('Callers to ring back')} hot={d.missed > 0} />
          <Stat value={String(d.orders.length)} label={t('Orders waiting')} hot={d.orders.some((o) => o.status === 'REFUSED')} />
          <Stat value={String(d.calls_today)} label={t('Calls from customers today')} />
          <Stat value={String(d.orders_today)} label={t('Phone orders today')} />
        </Stats>
        <Card title={t('Calls now')} bodyStyle={{ gap: 0 }}>
          {d.calls.length ? d.calls.map((c) => (
            <CallLine key={c.id} c={c}>
              <T size="sm" muted>{waited(c.started_at)}</T>
              {c.phone && d.ready ? <Button small kind={c.mine ? 'primary' : 'plain'} label={t('Show the caller')} onPress={() => { void openCaller({ call_id: c.id }, t); }} style={{ alignSelf: 'flex-start', marginTop: 4 }} /> : null}
            </CallLine>
          )) : <T muted>{t(d.connected ? 'Nobody is calling right now.' : 'No phone system is connected yet. Type the caller’s number below when somebody calls.')}</T>}
        </Card>
        {d.ready ? <Card>
          <Field label={t('The caller’s number')} value={phone} onChangeText={setPhone} inputMode="tel" placeholder="05XXXXXXXX" />
          <Button kind="dark" icon="search" label={t('Find the caller')} onPress={() => { void find(); }} busy={busy} disabled={!phone.trim() || busy} />
        </Card> : null}
        {d.orders.length ? <>
          <T weight="700">{t('Orders that need somebody')}</T>
          <OrderList orders={d.orders} late={d.late_min} ask={ask} />
          <T size="xs" muted>{t('After 5 minutes without an answer the branch and the call centre get a reminder. Ring the branch.')}</T>
        </> : null}
      </> : null}
    </Body>
  );
}

function Missed({ head, ask, tick }: TabProps) {
  const { t } = useSession(), waited = useWaited();
  const r = useTab<MissedCalls>('missed', '/api/calls/missed', tick, 20000), d = r.data;
  const settle = (p: MissedPerson, done: boolean) => ask({ title: t(done ? 'Rung back?' : 'Do not ring this caller back?'), intro: [p.phone, p.customer_name].filter(Boolean).join(' · '), ok: t(done ? 'Yes, rung back' : 'Do not ring back'), done: 'Saved',
    fields: [{ name: 'note', label: t(done ? 'Note (optional)' : 'Why?'), kind: 'long', required: !done, max: 300 }], save: async (v) => { await api('POST', `/api/calls/${p.id}/back`, { result: done ? 'DONE' : 'SKIPPED', note: v.note }); } });
  return (
    <Body r={r} head={head}>
      {d ? <>
        <View style={os.row}><Button small kind="plain" icon="create-outline" label={t('Write down a call')} onPress={() => ask(writeCallSheet(t))} /></View>
        {d.people.length ? d.people.map((p) => (
          <Card key={p.id} title={p.phone ?? t('Hidden number')} right={<T weight="700">{waited(p.first_at)}</T>} bodyStyle={{ gap: 6 }}>
            {p.customer_name ? <T weight="600">{p.customer_name}</T> : null}
            {p.note ? <Note tone="warn">{p.note}</Note> : null}
            <Fact label={t('Number of calls')} value={String(p.times)} />
            <Fact label={t('Last call')} value={fmtDateTime(p.last_at)} />
            <View style={[os.row, { flexWrap: 'wrap' }]}>
              <RingButton phone={p.phone} />
              <Button small label={t('Rung back')} onPress={() => settle(p, true)} />
              <Button small kind="plain" label={t('Show the caller')} onPress={() => { void openCaller({ call_id: p.id }, t); }} />
              <Button small kind="plain" label={t('Do not ring back')} onPress={() => settle(p, false)} />
            </View>
          </Card>
        )) : <Empty icon="call-outline" text={t('Nobody is waiting to be rung back.')} />}
        <T size="xs" muted>{`${t('A caller leaves this list by itself once somebody speaks to them.')}${d.hidden_week ? ` ${t('Missed calls from a hidden number in the last 7 days:')} ${d.hidden_week}` : ''}`}</T>
        {d.done.length ? <Card title={t('Taken care of in the last 7 days')} bodyStyle={{ gap: 0 }}>
          {d.done.map((c) => <CallLine key={c.id} c={c}>{c.back_at ? <T size="sm" muted>{`${t(BACK_STATE[c.back_state ?? 'DONE'][0])} · ${waited(c.started_at, c.back_at)}${c.back_by_name ? ` · ${c.back_by_name}` : ''}`}</T> : null}</CallLine>)}
        </Card> : null}
      </> : null}
    </Body>
  );
}

function useDays(n: number) {
  const { user } = useSession(), today = user?.today ?? riyadhToday();
  const [d, set] = useState({ from: daysBefore(today, n - 1), to: today });
  return { ...d, picker: <DateRange from={d.from} to={d.to} onChange={(from, to) => set({ from, to })} /> };
}
function Orders({ head, ask, tick }: TabProps) {
  const { t } = useSession(), days = useDays(7);
  const [branch, setBranch] = useState(''), [status, setStatus] = useState('');
  const r = useTab<{ from: string; to: string; more: boolean; max: number; branches: { id: number; branch_name: string }[]; orders: PhoneOrder[] }>('orders', `/api/phone-orders?${new URLSearchParams({ from: days.from, to: days.to, branch_id: branch, status })}`, tick), d = r.data;
  const sold = d?.orders.filter((o) => o.status === 'NEW' || o.status === 'IN_TILL') ?? [];
  return (
    <Body r={r} head={<>{head}
      <View style={os.row}><Button icon="add" label={t('Take an order')} onPress={newOrder} style={{ flex: 1 }} /></View>
      {days.picker}
      <Choose label={t('Branch')} value={branch} onChange={setBranch} none={t('All branches')} options={(d?.branches ?? []).map((b) => ({ value: String(b.id), label: b.branch_name }))} />
      <Choose label={t('Status')} value={status} onChange={setStatus} none={t('All')} options={Object.entries(ORDER_STATE).map(([k, [l]]) => ({ value: k, label: t(l) }))} />
    </>}>
      {d ? <>
        <Stats>
          <Stat value={String(sold.length)} label={t('Orders sent or in the till')} />
          <Stat value={sar(sold.reduce((a, o) => a + o.total_h, 0))} label={t('Their value (SAR, VAT included)')} />
        </Stats>
        {d.more ? <Note tone="warn">{`${t('Only the newest are shown:')} ${d.max}. ${t('Choose fewer days.')}`}</Note> : null}
        {d.orders.length ? <OrderList orders={d.orders} ask={ask} /> : <Empty icon="receipt-outline" text={t('No phone orders in these days.')} />}
        <T size="xs" muted>{t('A phone order becomes a sale when the branch types it into its till, so it is counted there and never twice.')}</T>
      </> : null}
    </Body>
  );
}

function Log({ head, ask, tick }: TabProps) {
  const { t } = useSession(), days = useDays(7);
  const [state, setState] = useState('');
  const r = useTab<{ more: boolean; max: number; calls: Call[] }>('log', `/api/calls/log?${new URLSearchParams({ from: days.from, to: days.to, state })}`, tick), d = r.data;
  return (
    <Body r={r} head={<>{head}
      <View style={os.row}><Button small kind="plain" icon="create-outline" label={t('Write down a call')} onPress={() => ask(writeCallSheet(t))} /></View>
      {days.picker}
      <Choose label={t('Result')} value={state} onChange={setState} none={t('All')} options={['ANSWERED', 'MISSED', 'NO_ANSWER'].map((k) => ({ value: k, label: t(CALL_STATE[k][0]) }))} />
    </>}>
      {d ? <>
        {d.more ? <Note tone="warn">{`${t('Only the newest are shown:')} ${d.max}. ${t('Choose fewer days.')}`}</Note> : null}
        {d.calls.length ? <Card title={t('All calls')} bodyStyle={{ gap: 0 }}>{d.calls.map((c) => <CallLine key={c.id} c={c}>{c.by_hand ? <T size="sm" muted>{t('Written by hand')}</T> : null}</CallLine>)}</Card>
          : <Empty icon="call-outline" text={t('No calls in these days.')} />}
      </> : null}
    </Body>
  );
}

function Results({ head, tick }: TabProps) {
  const { t } = useSession(), days = useDays(7);
  const r = useTab<CallResults>('results', `/api/calls/results?${new URLSearchParams({ from: days.from, to: days.to })}`, tick), d = r.data, x = d?.totals;
  const min = (n: number | null) => (n == null ? '—' : t('{n} min', { n }));
  return (
    <Body r={r} head={<>{head}{days.picker}</>}>
      {d && x ? <>
        <Stats>
          <Stat value={String(x.incoming)} label={t('Calls from customers')} />
          <Stat value={x.incoming ? `${Math.round((x.answered / x.incoming) * 100)}%` : '—'} label={t('Answered')} />
          <Stat value={String(x.missed)} label={t('Missed')} />
          <Stat value={String(x.still_open)} label={t('Still to ring back')} hot={x.still_open > 0} />
          <Stat value={min(x.back_min)} label={t('Average time to ring back')} />
          <Stat value={String(x.orders)} label={t('Phone orders')} />
          <Stat value={sar(x.orders_h)} label={t('Their value (SAR, VAT included)')} />
          <Stat value={String(x.refused)} label={t('Times a branch refused an order')} />
          <Stat value={String(x.cancelled)} label={t('Orders cancelled')} />
        </Stats>
        <View style={os.row}><ShareCsv name={`call-centre-${d.from}-${d.to}`} make={() => csvOf([t('Person'), t('Calls answered'), t('Talk minutes'), t('Rung back'), t('Orders'), t('Value SAR')], [
          ...d.people.map((p) => [p.name, p.answered, Math.round(p.talk_s / 6) / 10, p.rung_back, p.orders, sarIn(p.orders_h)]),
          [], [t('Branch'), t('Orders'), t('Value SAR'), t('Refused'), t('Average minutes to answer')], ...d.branches.map((b) => [b.branch_name, b.orders, sarIn(b.orders_h), b.refused, b.answer_min]),
          [], [t('Hour'), t('Number of calls'), t('Missed')], ...d.hours.map((h) => [`${String(h.hour).padStart(2, '0')}:00`, h.calls, h.missed])])} /></View>
        <T weight="700">{t('By person')}</T>
        {d.people.length ? d.people.map((p) => (
          <Card key={p.name} title={p.name} right={<T weight="700">{sar(p.orders_h)}</T>} bodyStyle={{ gap: 4 }}>
            <Fact label={t('Calls answered')} value={String(p.answered)} />
            <Fact label={t('Average talk')} value={min(p.talk_min)} />
            <Fact label={t('Rung back')} value={String(p.rung_back)} />
            <Fact label={t('Orders')} value={String(p.orders)} />
          </Card>
        )) : <T muted>{t('Nothing in these days.')}</T>}
        <T weight="700">{t('By branch')}</T>
        {d.branches.length ? d.branches.map((b) => (
          <Card key={b.branch_name} title={b.branch_name} right={<T weight="700">{sar(b.orders_h)}</T>} bodyStyle={{ gap: 4 }}>
            <Fact label={t('Orders')} value={String(b.orders)} />
            <Fact label={t('Refused')} value={String(b.refused)} tone={b.refused ? color.bad : undefined} />
            <Fact label={t('Average time to answer')} value={min(b.answer_min)} />
          </Card>
        )) : <T muted>{t('No phone orders in these days.')}</T>}
        <Card title={t('Calls by hour')} bodyStyle={{ gap: 4 }}>
          {d.hours.length ? d.hours.map((h) => <Fact key={h.hour} label={`${String(h.hour).padStart(2, '0')}:00`} value={`${h.calls}${h.missed ? ` · ${t('Missed')} ${h.missed}` : ''}`} tone={h.missed ? color.bad : undefined} />) : <T muted>{t('No calls in these days.')}</T>}
        </Card>
      </> : null}
    </Body>
  );
}

function Settings({ head, ask, tick }: TabProps) {
  const { t } = useSession();
  const r = useTab<CallSettings>('settings', '/api/calls/settings', tick), d = r.data;
  const [fee, setFee] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const saveFee = async () => { setBusy(true); try { await api('PUT', '/api/calls/settings', { delivery_fee: fee }); setFee(null); await r.refetch(); Alert.alert(t('Saved')); } catch (e) { Alert.alert(t('Not saved'), t((e as Error).message)); } finally { setBusy(false); } };
  const edit = (x: Extension | null) => d && ask({ title: t(x ? 'Edit extension' : 'Add an extension'), ok: t('Save'), done: 'Saved', fields: [
    { name: 'ext', label: t('Extension number'), kind: 'number', required: true, value: x?.ext },
    { name: 'name', label: t('Name'), required: true, value: x?.name },
    { name: 'whose', label: t('Whose phone is it?'), kind: 'choose', value: x?.user_id ? `u${x.user_id}` : x?.branch_id ? `b${x.branch_id}` : 'n', options: [{ value: 'n', label: t('Nobody’s') }, ...d.users.map((u) => ({ value: `u${u.id}`, label: u.name })), ...d.branches.map((b) => ({ value: `b${b.id}`, label: b.branch_name }))] },
    ...(x ? [{ name: 'active', label: t('State'), kind: 'choose' as const, required: true, value: x.active ? 'on' : 'off', options: [{ value: 'on', label: t('Active') }, { value: 'off', label: t('Inactive') }] }] : [])],
  save: async (v) => { const w = v.whose ?? 'n'; await api(x ? 'PUT' : 'POST', `/api/calls/extensions${x ? `/${x.id}` : ''}`, { ext: v.ext, name: v.name, user_id: w[0] === 'u' ? Number(w.slice(1)) : null, branch_id: w[0] === 'b' ? Number(w.slice(1)) : null, active: !x || v.active === 'on' }); } });
  return (
    <Body r={r} head={head}>
      {d ? <>
        {d.keys ? null : <Note tone="warn">{t(NOT_READY)}</Note>}
        <Card title={t('The phone system')} right={<Badge label={t(d.phone_system.last_event ? 'Connected' : 'Not connected yet')} tone={d.phone_system.last_event ? 'ok' : 'plain'} />}>
          {d.phone_system.last_event ? <T>{`${t('Last message from it:')} ${fmtDateTime(d.phone_system.last_event)}`}</T> : null}
          {d.phone_system.last_event ? (minutesSince(d.phone_system.last_event) > 1440 ? <Note tone="warn">{t('Nothing has come from it for more than a day. Check the webhook in the phone system.')}</Note> : null) : <>
            <T>{t('The ERP reads calls from a Yeastar P-Series phone system. Until it is connected, calls are written down by hand and everything else works.')}</T>
            <T size="sm" muted>{t('The steps to connect it are on the website, in Call Centre, Settings.')}</T>
          </>}
        </Card>
        <Card title={t('Delivery fee')}>
          <Field label={t('Added to a delivery order (SAR, VAT included)')} value={fee ?? sarIn(d.delivery_fee_h)} onChangeText={setFee} inputMode="decimal" />
          <Button label={t('Save')} onPress={() => { void saveFee(); }} busy={busy} disabled={fee == null || busy} />
        </Card>
        <Card title={t('Extensions')} right={<Button small icon="add" label={t('Add an extension')} onPress={() => edit(null)} />} bodyStyle={{ gap: 0 }}>
          {d.extensions.length ? d.extensions.map((x) => (
            <View key={x.id} style={os.line}>
              <View style={{ flex: 1, gap: 2 }}><T weight="600">{`${x.ext} · ${x.name}`}</T><T size="sm" muted>{x.user_name || x.branch_name || t('Nobody’s')}</T></View>
              <Badge label={t(x.active ? 'Active' : 'Inactive')} tone={x.active ? 'ok' : 'plain'} />
              <Button small kind="plain" label={t('Edit')} onPress={() => edit(x)} />
            </View>
          )) : <T muted>{t('No extensions yet. Add one for each phone, so a call opens by itself on the website of the person it rings.')}</T>}
        </Card>
        <T size="xs" muted>{t('People with the call centre role are added in Administration, Users.')}</T>
      </> : null}
    </Body>
  );
}
