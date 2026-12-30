// One payroll, native (the website's HrPayrun): totals, notes to look at, each person's line with their payslip, and
// bonuses and deductions. HR works it out again and adds items; HR sends it to the CFO, who approves it or sends it back;
// HR or accounts mark it paid; the bank file (WPS) is shared once it is approved.
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Line } from '@/components/MaintRegUi';
import { Failed, os } from '@/components/OrdersUi';
import { Stat, Stats } from '@/components/StockUi';
import { withPaySource } from '@/components/PaySource';
import { Badge, Button, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { deductions, lateChoice, type Payrun } from '@/lib/hr-core';
import { hrStatus, monthName, sar } from '@/lib/me-core';
import { useSession } from '@/lib/session';
import { shareText } from '@/lib/share-html';
import { color, space } from '@/lib/theme';

export default function HrPayrun() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, lang, user } = useSession();
  const r = useQuery({ queryKey: ['hr', 'payrun', id], queryFn: () => api<Payrun>('GET', `/api/hr/payroll/${id}`) });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/hr/payroll'));
  const top = <TopBar title={t('Payroll')} icon="cash" onBack={back} />;
  if (r.isPending) return <Screen>{top}<Loading /></Screen>;
  if (r.isError) return <Screen>{top}<Failed error={r.error} retry={() => { void r.refetch(); }} /></Screen>;
  const { run: x, totals: tt, can: c } = r.data;
  const month = monthName(x.month, lang);
  const run = (key: string, fn: () => Promise<unknown>, done?: string) => {
    setBusy(key);
    fn().then(() => { if (done) Alert.alert(t(done)); return r.refetch(); }).catch((e: Error) => Alert.alert(t(e.message))).finally(() => setBusy(null));
  };
  const step = (body: Record<string, unknown>) => api('POST', `/api/hr/payroll/${x.id}/step`, body);
  const sure = (title: string, body: string, ok: string, go: () => void) => Alert.alert(title, body, [{ text: t('Cancel'), style: 'cancel' }, { text: ok, onPress: go }]);
  const item = () => setSheet({
    title: t('Add bonus or deduction'), ok: t('Add'), done: 'Added',
    fields: [
      { name: 'staff_id', label: t('Person'), kind: 'choose', required: true, options: r.data.lines.map((l) => ({ value: String(l.staff_id), label: `${l.staff_no} · ${l.name}` })) },
      { name: 'kind', label: t('Kind'), kind: 'choose', required: true, options: [{ value: 'ADD', label: t('Addition (bonus…)') }, { value: 'DEDUCT', label: t('Deduction (penalty…)') }] },
      { name: 'amount', label: t('Amount (SAR)'), kind: 'decimal', required: true }, { name: 'reason', label: t('Reason'), kind: 'long', required: true },
    ],
    save: async (v) => { await api('POST', `/api/hr/payroll/${x.id}/items`, v); },
  });
  const sendBack = () => setSheet({
    title: t('Send back to HR'), ok: t('Send back'), done: 'Sent back',
    fields: [{ name: 'note', label: t('What needs changing'), kind: 'long', required: true }],
    save: async (v) => { await step({ action: 'send_back', note: v.note }); },
  });
  const paid = () => withPaySource(t, ['BANK'], setSheet, (from) => ({
    title: t('Mark paid'), ok: t('Mark paid'), done: 'Marked paid',
    fields: [{ name: 'paid_date', label: t('Date the bank paid'), kind: 'date', required: true, value: user?.today }, ...from],
    save: async (v) => { await step({ action: 'paid', ...v }); },
  }));
  // the server keeps the reason with the cancelled payroll
  const cancel = () => setSheet({
    title: t('Cancel payroll {m}?', { m: month }), ok: t('Cancel payroll'), done: 'Cancelled', danger: true,
    fields: [{ name: 'reason', label: t('Reason'), kind: 'long', required: true }],
    save: async (v) => { await step({ action: 'cancel', reason: v.reason }); },
  });
  const bank = () => run('bank', async () => {
    const out = await api<{ text: string }>('GET', `/api/hr/payroll/${x.id}/bank-file`);
    await shareText(out.text, `wps-${x.month}.csv`, 'text/csv', 'public.comma-separated-values-text');
  });
  // lateness: who was late, and HR's choice for each (until then the HR setting decides)
  const late = r.data.lines.filter((l) => (l.detail.late_worth_h ?? 0) > 0);
  const setLate = (ids: number[], deduct: boolean, key: string) => run(key, () => api('POST', `/api/hr/payroll/${x.id}/late`, { staff_ids: ids, deduct }), deduct ? 'Lateness deducted' : 'Lateness not deducted');
  const [w, tone] = hrStatus(x.status);
  const by = [`${t('Made by')} ${x.created_by_name}`, x.checked_by_name ? `${t('sent to the CFO by')} ${x.checked_by_name}` : '', x.approved_by_name ? `${t('approved by')} ${x.approved_by_name}` : '', x.paid_date ? `${t('paid')} ${fmtDate(x.paid_date)}` : ''].filter(Boolean).join(' · ');
  return (
    <Screen>
      {top}
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={`${t('Payroll')} ${month}`} sub={`${x.people} ${t('people')}`} icon="cash" />
        <View style={os.row}><Badge label={t(w)} tone={tone} /><T size="xs" muted style={{ flex: 1 }}>{by}</T></View>
        <View style={[os.row, { flexWrap: 'wrap' }]}>
          {c.edit ? <Button small kind="plain" icon="refresh" label={t('Work out again')} busy={busy === 'recalc'} disabled={!!busy} onPress={() => run('recalc', () => api('POST', `/api/hr/payroll/${x.id}/recalc`), 'Worked out again')} /> : null}
          {c.edit ? <Button small kind="plain" icon="add" label={t('Add bonus or deduction')} onPress={item} /> : null}
          {c.bank_file ? <Button small kind="plain" icon="share-outline" label={t('Bank file (WPS)')} busy={busy === 'bank'} disabled={!!busy} onPress={bank} /> : null}
          {c.check ? <Button small icon="checkmark" label={t('Send to the CFO')} busy={busy === 'check'} disabled={!!busy} onPress={() => run('check', () => step({ action: 'check' }), 'Sent to the CFO')} /> : null}
          {c.send_back ? <Button small kind="plain" label={t(c.approve ? 'Send back' : 'Take it back')} onPress={sendBack} /> : null}
          {r.data.redo ? <Note tone="warn">{t('Something changed since this payroll was worked out. HR works it out again first.')}</Note> : null}
          {c.approve ? <Button small icon="checkmark-done" label={t('Approve')} busy={busy === 'approve'} disabled={!!busy}
            onPress={() => sure(t('Approve payroll {m}?', { m: month }), t('Net SAR {n}. After approval it can no longer change; payslips go to everyone.', { n: sar(tt.net_h) }), t('Approve'), () => run('approve', () => step({ action: 'approve' }), 'Approved'))} /> : null}
          {c.paid ? <Button small icon="cash-outline" label={t('Mark paid')} onPress={paid} /> : null}
          {c.cancel ? <Button small kind="plain" label={t('Cancel payroll')} onPress={cancel} /> : null}
        </View>
        <Stats>
          <Stat value={sar(tt.gross_h)} label={t('Gross (SAR)')} />
          <Stat value={sar(tt.gross_h - tt.net_h)} label={t('Deductions (SAR)')} />
          <Stat value={sar(tt.net_h)} label={t('Net to pay (SAR)')} />
          <Stat value={sar(tt.gosi_emp_h + tt.gosi_er_h)} label={t('GOSI to pay (SAR)')} />
          <Stat value={sar(tt.overtime_h)} label={t('Overtime (SAR)')} />
        </Stats>
        {r.data.notes.length ? (
          <Note tone="warn">{`${t('To look at')}\n${r.data.notes.map((n) => `${n.staff_no} ${n.name}: ${n.notes.join('; ')}`).join('\n')}`}</Note>
        ) : null}
        <Card title={t('People')}>
          {r.data.lines.map((l) => (
            <Line key={l.id} onPress={() => router.push({ pathname: '/me/payslips', params: { run: String(x.id), staff: String(l.staff_id) } })}
              title={<>{l.name}  <T size="xs" muted>{l.staff_no}</T></>}
              sub={`${t('Days')} ${l.detail.paid_days} · ${t('Gross')} ${sar(l.gross_h)} · ${t('Deductions')} ${sar(deductions(l))}`}
              right={<T weight="700">{sar(l.net_h)}</T>} />
          ))}
        </Card>
        {late.length ? (
          <Card title={t('Lateness')} right={c.edit ? <View style={[os.row, { gap: 6 }]}>
            <Button small kind="plain" label={t('Deduct for everyone')} busy={busy === 'late-all-1'} disabled={!!busy} onPress={() => setLate(late.map((l) => l.staff_id), true, 'late-all-1')} />
            <Button small kind="plain" label={t('Deduct for nobody')} busy={busy === 'late-all-0'} disabled={!!busy} onPress={() => setLate(late.map((l) => l.staff_id), false, 'late-all-0')} />
          </View> : undefined}>
            <T size="sm" muted>{t('Choose for each person whether their lateness is taken from this month’s pay.')} {t('Taken in this payroll (SAR):')} {sar(late.reduce((a, l) => a + l.late_h, 0))}</T>
            {late.map((l) => (
              <Line key={l.id} title={<>{l.name}  <T size="xs" muted>{l.staff_no}</T></>}
                sub={`${t('Days late')} ${l.detail.late_days ?? 0} · ${t('Minutes late')} ${l.detail.late_min ?? 0} · ${t('Would take (SAR)')} ${sar(l.detail.late_worth_h ?? 0)} · ${t(lateChoice(l, !!r.data.late?.on))}`}
                right={c.edit ? <View style={[os.row, { gap: 6 }]}>
                  {l.detail.late_choice === true ? null : <Button small kind="plain" label={t('Deduct')} busy={busy === `late${l.staff_id}1`} disabled={!!busy} onPress={() => setLate([l.staff_id], true, `late${l.staff_id}1`)} />}
                  {l.detail.late_choice === false ? null : <Button small kind="plain" label={t('Don’t deduct')} busy={busy === `late${l.staff_id}0`} disabled={!!busy} onPress={() => setLate([l.staff_id], false, `late${l.staff_id}0`)} />}
                </View> : <T weight="600">{sar(l.late_h)}</T>} />
            ))}
          </Card>
        ) : null}
        {r.data.items.length ? (
          <Card title={t('Bonuses and deductions')}>
            {r.data.items.map((i) => (
              <Line key={i.id} title={`${i.staff_no} ${i.name}`} sub={`${t(i.kind === 'ADD' ? 'Addition' : 'Deduction')} · ${i.reason}`}
                right={<>
                  <T weight="600">{i.kind === 'ADD' ? '+' : '−'}{sar(i.amount_h)}</T>
                  {c.edit ? <Button small kind="plain" label={t('Remove')} busy={busy === `rm${i.id}`} disabled={!!busy} onPress={() => run(`rm${i.id}`, () => api('DELETE', `/api/hr/payroll/${x.id}/items/${i.id}`))} /> : null}
                </>} />
            ))}
          </Card>
        ) : null}
        <View style={{ height: space.xl }} />
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void r.refetch(); Alert.alert(t(msg)); }} />
    </Screen>
  );
}
