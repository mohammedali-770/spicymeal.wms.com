// Driver pay (the website's #/delivery-drivers?tab=pay): the month's paid deliveries of our own drivers, the rate for each,
// and what the CFO approves. The CFO says who each name typed on the till is; the administrator only sees. Names from the
// till are shown exactly as typed.
import Ionicons from '@expo/vector-icons/Ionicons';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { FormSheet, type SheetField, type SheetSpec } from '@/components/FormSheet';
import { Failed, os } from '@/components/OrdersUi';
import { Stat, Stats } from '@/components/StockUi';
import { Badge, Button, Card, Loading, Note, T } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { monthName, nextMonth, prevMonth, sar } from '@/lib/me-core';
import { catText, RC_METHOD } from '@/lib/rc-core';
import { adjustAmount, daysBefore, deliveriesOf, driverStaff, dtBranch, dtNum, PAY_STATE, type DriverPay, type PayDriver, type PayLine, type TillName } from '@/lib/report-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

const BASE = '/api/drivers/pay';
type Editable = Pick<PayLine, 'payee_id' | 'name' | 'names' | 'adjust_h' | 'adjust_reason'>;
const money = (h: number) => (h / 100).toFixed(2);

export function DriverPayTab({ month }: { month?: string }) {
  const { t, lang, user } = useSession();
  const [m, setM] = useState(month || prevMonth((user?.today ?? '').slice(0, 7)));
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const q = useQuery({ queryKey: ['reports', 'driver-pay', m], placeholderData: keepPreviousData, queryFn: () => api<DriverPay>('GET', `${BASE}?month=${m}`) });
  useFocusEffect(useCallback(() => { void q.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const thisMonth = (user?.today ?? '').slice(0, 7), name = monthName(m, lang);
  const back = lang === 'ar' ? 'chevron-forward' : 'chevron-back', on = lang === 'ar' ? 'chevron-back' : 'chevron-forward';
  const picker = (
    <View style={os.row}>
      <Pressable onPress={() => setM(prevMonth(m))} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('Previous month')}><Ionicons name={back} size={22} color={color.ink2} /></Pressable>
      <T weight="700" style={{ flex: 1, textAlign: 'center' }}>{name}</T>
      <Pressable disabled={m >= thisMonth} onPress={() => setM(nextMonth(m))} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('Next month')} style={{ opacity: m >= thisMonth ? 0.3 : 1 }}><Ionicons name={on} size={22} color={color.ink2} /></Pressable>
    </View>
  );
  if (q.isError) return <>{picker}<Failed error={q.error} retry={() => { void q.refetch(); }} /></>;
  const r = q.data;
  if (!r || r.month !== m) return <>{picker}<Loading /></>;

  const s = r.sheet, tot = r.totals, cfo = user?.role === 'CFO';
  const where = (x: TillName) => dtBranch(r.names, x.lw_branch, lang), till = (x: TillName) => ({ lw_branch: x.lw_branch, driver_name: x.driver_name });
  const saidOf = (x: TillName) => `${x.driver_name} · ${where(x)} · ${t('Deliveries')}: ${dtNum(x.n)}`;
  const setName = (x: TillName, body: object, done: string) => { api('PUT', `${BASE}/names`, { ...body, ...till(x) }).then(() => { Alert.alert(t(done)); void q.refetch(); }).catch((e: Error) => Alert.alert(t(e.message))); };
  const fields = (p?: PayDriver, first = ''): SheetField[] => [
    { name: 'name', label: t('Driver’s name'), required: true, value: p?.name ?? first, max: 120 },
    { name: 'rate', label: t('SAR for each delivery'), kind: 'decimal', required: true, value: p ? money(p.rate_h) : r.usual_rate_h ? money(r.usual_rate_h) : '' },
    { name: 'staff_id', label: t('Employee (their driver pay is added to the salary)'), kind: 'choose', value: p?.staff_id ? String(p.staff_id) : '',
      options: [{ value: '', label: t('Not an employee: paid through the due payment') }, ...driverStaff(r, p).map((x) => ({ value: String(x.id), label: x.name, sub: x.staff_no }))] },
  ];
  const add = (x: TillName) => setSheet({ title: t('New driver'), ok: t('Add driver'), done: 'Driver added', intro: saidOf(x), fields: fields(undefined, x.driver_name.trim().replace(/\s+/g, ' ')),
    save: async (v) => { await api('POST', `${BASE}/drivers`, { ...v, ...till(x) }); } });
  const which = (x: TillName) => setSheet({ title: t('Which driver is this?'), ok: t('Save'), done: 'Saved', intro: saidOf(x),
    fields: [{ name: 'payee_id', label: t('Driver'), kind: 'choose', required: true, options: r.payees.map((p) => ({ value: String(p.id), label: p.name })) }],
    save: async (v) => { await api('PUT', `${BASE}/names`, { payee_id: Number(v.payee_id), ...till(x) }); } });
  const leave = (x: TillName) => Alert.alert(t('Leave this name out of driver pay?'), `${saidOf(x)}\n\n${t('Its deliveries are not paid here, this month or later. You can bring it back at any time.')}`,
    [{ text: t('Cancel'), style: 'cancel' }, { text: t('Leave out'), onPress: () => setName(x, { leave_out: true }, 'Left out') }]);
  const missed = s ? s.open_names : r.open_names; // an approved month keeps the names that were not in it
  const idle: Editable[] = cfo && r.can.edit ? r.payees.filter((p) => !r.lines.some((l) => l.payee_id === p.id)).map((p) => ({ payee_id: p.id, name: p.name, names: [], adjust_h: 0, adjust_reason: null })) : [];
  const change = (l: Editable) => {
    const p = r.payees.find((x) => x.id === l.payee_id);
    if (!p) return;
    setSheet({ title: t('Change the driver'), ok: t('Save'), done: 'Saved', intro: `${p.name}\n${t('The rate counts for every month that is not approved yet.')}`,
      fields: [...fields(p), ...(l.names.length ? [{ name: 'off', label: t('Take a name away from this driver'), kind: 'choose' as const, value: '',
        options: [{ value: '', label: t('None') }, ...l.names.map((x, i) => ({ value: String(i), label: x.driver_name, sub: where(x) }))] }] : [])],
      save: async ({ off, ...v }) => { await api('PUT', `${BASE}/drivers/${p.id}`, v); if (off) await api('PUT', `${BASE}/names`, till(l.names[Number(off)])); } });
  };
  const adjust = (l: Editable) => setSheet({ title: t('Add or take off an amount'), ok: t('Save'), done: 'Saved', intro: `${l.name} · ${name}`,
    fields: [{ name: 'way', label: t('Add or take off'), kind: 'choose', value: l.adjust_h < 0 ? '-' : '+', options: [{ value: '+', label: t('Add to the pay') }, { value: '-', label: t('Take off the pay') }] },
      { name: 'amount', label: t('SAR (0 for none)'), kind: 'decimal', required: true, value: l.adjust_h ? money(Math.abs(l.adjust_h)) : '' }, { name: 'reason', label: t('Reason'), value: l.adjust_reason ?? '', max: 200 }],
    save: async (v) => { await api('PUT', `${BASE}/adjust`, { month: r.month, payee_id: l.payee_id, amount: adjustAmount(v.way, v.amount), reason: v.reason }); } });
  const openText = `${t('Names')}: ${missed.length} · ${t('Deliveries')}: ${dtNum(deliveriesOf(missed))}`;
  const approve = () => setSheet({ title: t('Approve driver pay'), ok: t('Approve'), done: 'Driver pay approved',
    intro: [`${name} · ${t('Deliveries')}: ${dtNum(tot.deliveries)} · ${sar(tot.amount_h)} ${t('SAR')}`, r.open_names.length ? `${t('Names not set up are left out')}: ${r.open_names.length} · ${t('Deliveries')}: ${dtNum(deliveriesOf(r.open_names))}` : '',
      tot.payroll_h ? `${sar(tot.payroll_h)} ${t('SAR goes into the draft payroll, or the next one HR prepares, for you to approve as always.')}` : '', tot.payment_h ? `${sar(tot.payment_h)} ${t('SAR becomes one due payment for the accountant.')}` : ''].filter(Boolean).join('\n\n'),
    fields: tot.payment_h ? [{ name: 'due_date', label: t('Pay by'), kind: 'date', required: true, value: daysBefore(r.today, -5), min: r.today },
      ...(r.payment ? [{ name: 'category_id', label: t('Category of the due payment'), kind: 'choose' as const, required: true, options: r.payment.categories.map((c) => ({ value: String(c.id), label: catText(c.name_en, c.name_ar, lang) })) },
        { name: 'payment_method', label: t('Payment method'), kind: 'choose' as const, required: true, value: 'BANK_TRANSFER', options: r.payment.methods.map((x) => ({ value: x, label: t(RC_METHOD[x] ?? x) })) }] : [])] : [],
    save: async (v) => { await api('POST', `${BASE}/approve`, { ...v, ...(v.category_id ? { category_id: Number(v.category_id) } : {}), month: r.month, amount_h: tot.amount_h }); } });
  const reopen = () => setSheet({ title: t('Open driver pay again'), ok: t('Open again'), done: 'Opened again', intro: `${name}\n${t(!s?.due ? 'Its amounts are taken out of the draft payroll, until you approve it again.' : tot.payroll_h ? 'Its due payment is cancelled and its amounts are taken out of the draft payroll, until you approve it again.' : 'Its due payment is cancelled, until you approve it again.')}`,
    fields: [{ name: 'reason', label: t('Reason'), required: true, max: 200 }], save: async (v) => { await api('POST', `${BASE}/reopen`, { month: r.month, reason: v.reason }); } });
  const lockedText = !s?.locked ? '' : s.due?.paid_h ? t('Money is already paid against the due payment. Reverse the payment first.') : t('A payroll that has left HR already holds part of this driver pay, so the month cannot be opened again.');
  const tillLine = (x: TillName, buttons: React.ReactNode) => (
    <View key={`${x.lw_branch}|${x.driver_name}`} style={{ paddingVertical: space.sm, borderBottomWidth: 1, borderBottomColor: color.line, gap: space.xs }}>
      <View style={os.row}><View style={{ flex: 1 }}><T weight="600">{x.driver_name}</T><T size="xs" muted>{where(x)}</T></View><T weight="700">{dtNum(x.n)}</T></View>
      {cfo ? <View style={[os.row, { flexWrap: 'wrap' }]}>{buttons}</View> : null}
    </View>
  );

  return <>
    {picker}
    {s ? <Note tone="info">{`${t('Approved by')} ${s.approved_by_name ?? ''} · ${fmtDateTime(s.approved_at)}`
      + (s.due ? `\n${t('Due payment')} ${s.due.code} · ${s.due.cancelled ? t('It was cancelled, so nobody pays it. Open this month again to approve it anew.') : `${t('to pay by')} ${fmtDate(s.due.due_date)}`}${s.due.paid_h ? ` · ${t('paid so far')}: ${sar(s.due.paid_h)}` : ''}` : '') + (cfo && s.locked ? `\n${lockedText}` : '')}</Note>
      : !r.over ? <Note tone="info">{t('This month is not over yet, so the figures still grow. It can be approved from the first day of the next month.')}</Note> : null}
    {r.empty_days.length ? <Note tone="warn">{`${t('There are no orders from the tills for these days, so the count may be too low')}: ${r.empty_days.map((d) => fmtDate(d)).join(', ')}`}</Note> : null}
    {r.stop ? <Note tone="warn">{t(r.stop)}</Note> : null}
    {missed.length ? <Note tone="warn">{`${t(s ? 'Names that were not set up when this month was approved are not in the figures.' : 'Some names are not set up yet, so their deliveries are not in the figures.')} ${openText}`}</Note> : null}
    <Stats>
      <Stat value={dtNum(tot.deliveries)} label={t('Deliveries counted')} />
      <Stat value={sar(tot.amount_h)} label={t('Driver pay (SAR)')} />
      <Stat value={sar(tot.payroll_h)} label={t('Goes with the salaries (SAR)')} />
      <Stat value={sar(tot.payment_h)} label={t('Goes into one due payment (SAR)')} />
    </Stats>
    {r.can.approve ? <Button label={t('Approve')} icon="checkmark-outline" onPress={approve} /> : null}
    {s?.due ? <Button kind="plain" label={`${t('Due payment')} ${s.due.code}`} icon="open-outline" onPress={() => router.push(`/pay/due/${s.due!.id}`)} /> : null}
    {r.can.reopen ? <Button kind="plain" label={t('Open again')} onPress={reopen} /> : null}
    {r.lines.length ? r.lines.map((l) => (
      <Card key={l.payee_id} title={l.name} right={<T weight="700">{sar(l.amount_h)}</T>} bodyStyle={{ gap: space.xs }}>
        <T size="sm">{`${dtNum(l.deliveries)} × ${sar(l.rate_h)}${l.adjust_h ? ` ${l.adjust_h > 0 ? '+' : '−'} ${sar(Math.abs(l.adjust_h))}` : ''}`}</T>
        {l.adjust_h ? <T size="xs" muted>{`${t('Added or taken off')}: ${l.adjust_reason ?? ''}`}</T> : null}
        {l.names.map((x) => <T key={`${x.lw_branch}|${x.driver_name}`} size="xs" muted style={{ writingDirection: lang === 'ar' ? 'rtl' : 'ltr' }}>{`${x.driver_name} · ${where(x)} · ${dtNum(x.n)}`}</T>)}
        <T size="xs" muted>{l.staff_id ? `${t('With the salary')} · ${l.staff_no ?? ''} ${l.staff_name ?? ''}` : t('Due payment')}</T>
        {l.pay ? <View style={os.row}><Badge label={`${t(PAY_STATE[l.pay.state][0])}${l.pay.month ? ` · ${monthName(l.pay.month, lang)}` : ''}`} tone={PAY_STATE[l.pay.state][1]} /></View> : null}
        {cfo && r.can.edit ? <View style={[os.row, { flexWrap: 'wrap' }]}><Button small kind="plain" label={t('Change##edit')} onPress={() => change(l)} /><Button small kind="plain" label={t('Add or take off')} onPress={() => adjust(l)} /></View> : null}
      </Card>
    )) : <Card><T muted>{t(r.open_names.length ? 'No driver is set up for this month yet. Start with the names below.' : 'No order of this month carries a driver name.')}</T></Card>}
    {idle.length ? <Card title={t('Drivers with no deliveries this month')} bodyStyle={{ gap: 0 }}>
      {idle.map((l) => (
        <View key={l.payee_id} style={{ paddingVertical: space.sm, borderBottomWidth: 1, borderBottomColor: color.line, gap: space.xs }}>
          <T weight="600">{l.name}</T>
          <View style={[os.row, { flexWrap: 'wrap' }]}><Button small kind="plain" label={t('Change##edit')} onPress={() => change(l)} /><Button small kind="plain" label={t('Add or take off')} onPress={() => adjust(l)} /></View>
        </View>
      ))}
    </Card> : null}
    {r.open_names.length ? <Card title={t('Names not set up')} bodyStyle={{ gap: 0 }}>
      <T size="xs" muted>{t('Each name is written here exactly as it was typed on the till. Say who it is once, and the next months count by themselves.')}</T>
      {r.open_names.map((x) => tillLine(x, <>
        <Button small kind="plain" label={t('New driver')} onPress={() => add(x)} />
        {r.payees.length ? <Button small kind="plain" label={t('Already on the list')} onPress={() => which(x)} /> : null}
        <Button small kind="plain" label={t('Not paid here')} onPress={() => leave(x)} />
      </>))}
    </Card> : null}
    {r.left_out.length ? <Card title={t('Names not paid here')} bodyStyle={{ gap: 0 }}>
      {r.left_out.map((x) => tillLine(x, <Button small kind="plain" label={t('Bring back')} onPress={() => setName(x, {}, 'Brought back')} />))}
    </Card> : null}
    <T size="xs" muted>{`${t('A delivery is a paid order with a driver’s name on it. Refunded, cancelled and unpaid orders are not counted, nor are orders the delivery apps carry themselves.')} ${t('Days are business days, so the figures can differ a little from the other tabs, which count from midnight to midnight.')}`}</T>
    <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void q.refetch(); Alert.alert(t(msg)); }} />
  </>;
}
