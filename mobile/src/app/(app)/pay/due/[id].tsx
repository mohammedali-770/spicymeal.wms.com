// One due payment, native (the website's DuePaymentDetail): the period's invoice, payments, adjustments, cost centers
// and documents, with record a payment, record the invoice, change, adjust, cancel / restore and reverse.
// Accounts ask the CFO for adjustments, cancelling and reversing; the CFO does them straight away.
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Info, Line } from '@/components/MaintRegUi';
import { Failed, os } from '@/components/OrdersUi';
import { CrCard, FilesCard, sendDupAware } from '@/components/PayUi';
import { Badge, Button, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { sarIn } from '@/lib/buy-core';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { monthName, sar } from '@/lib/me-core';
import { ALLOC_SOURCE, catText, CR_STATUS, CR_TYPE, crDetail, occState, pct, periodText, RC_METHOD, type OccDetail } from '@/lib/rc-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function DuePayment() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, lang, user } = useSession();
  const r = useQuery({ queryKey: ['rc', 'due', 'one', id], queryFn: () => api<OccDetail>('GET', `/api/due-payments/${id}`) });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const [busy, setBusy] = useState(false);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/pay/due'));
  const top = <TopBar title={r.data?.name ?? t('Due payment')} icon="calendar" onBack={back} />;
  if (r.isPending) return <Screen>{top}<Loading /></Screen>;
  if (r.isError) return <Screen>{top}<Failed error={r.error} retry={() => { void r.refetch(); }} /></Screen>;
  const o = r.data;
  const refresh = () => { void r.refetch(); };
  const period = periodText(o.period_key, (k) => monthName(k, lang), fmtDate);
  const [w, tone] = occState(o);
  const pending = o.requests.filter((q) => q.status === 'PENDING');
  const methods = Object.entries(RC_METHOD).map(([k, l]) => ({ value: k, label: t(l) }));
  const ask = (body: object) => api('POST', '/api/change-requests', body);
  const al = o.allocation;

  const pay = () => {
    if (o.estimated) { Alert.alert(t('Record the invoice first — the expected amount of a variable payment is only an estimate')); return; }
    setSheet({
      title: t('Record a payment'), ok: t('Record payment'), done: 'Payment recorded',
      intro: `${t('Still to pay')}: SAR ${sar(o.outstanding_h)}. ${t('A smaller amount is saved as a part payment.')}`,
      fields: [{ name: 'amount', label: t('Amount paid (SAR)'), kind: 'decimal', required: true, value: sarIn(o.outstanding_h) }, { name: 'paid_date', label: t('Paid on'), kind: 'date', required: true, value: o.today },
        { name: 'method', label: t('Payment method'), kind: 'choose', value: o.payment_method, options: methods }, { name: 'reference', label: t('Bank / transfer reference') }, { name: 'note', label: t('Note'), kind: 'long' }],
      save: async (v) => { const x = await sendDupAware<{ waiting?: boolean }>('POST', `/api/due-payments/${o.id}/payments`, v, setSheet, 'Payment recorded', t); if (x?.waiting) return t('Payment recorded. It waits for the CFO to confirm it.'); },
    });
  };
  const invoice = () => setSheet({
    title: t(o.has_invoice ? 'Change the invoice' : 'Record the invoice'), ok: t('Save'), done: 'Invoice saved',
    fields: [{ name: 'amount', label: t('Invoice amount (SAR)'), kind: 'decimal', required: true, value: sarIn(o.actual_amount_h ?? (o.payment_type === 'FIXED' ? o.expected_amount_h : null)) },
      { name: 'invoice_no', label: t('Invoice number'), value: o.invoice_no ?? '' }, { name: 'invoice_date', label: t('Invoice date'), kind: 'date', value: o.invoice_date ?? '' },
      { name: 'vat_amount', label: t('VAT inside the amount (SAR), only with a tax invoice'), kind: 'decimal', value: sarIn(o.invoice_vat_h) }, { name: 'seller_vat_no', label: t('Seller’s VAT number'), value: o.seller_vat_no ?? '' },
      { name: 'invoice_notes', label: t('Notes'), kind: 'long', value: o.invoice_notes ?? '' }],
    save: async (v) => { await sendDupAware('PUT', `/api/due-payments/${o.id}/invoice`, v, setSheet, 'Invoice saved', t); },
  });
  const voidInvoice = () => setSheet({
    title: t('Remove the invoice?'), intro: t('The period goes back to its expected amount.'), ok: t('Remove'), danger: true, done: 'Invoice removed',
    fields: [{ name: 'reason', label: t('Reason'), kind: 'long', required: true }], save: async (v) => { await api('POST', `/api/due-payments/${o.id}/invoice/void`, v); },
  });
  // Before the invoice: the expected amount and the date can change. After it: only the date.
  const change = () => setSheet({
    title: t(o.has_invoice ? 'Change the due date' : 'Change the expected amount or due date'), ok: t('Save'), done: 'Saved',
    intro: t(o.has_invoice ? 'The amount now comes from the invoice. To change it, use Change the invoice. To correct what is owed, use Adjust the amount.' : 'This changes what is expected for this period before its invoice arrives. Once the invoice is recorded, the invoice amount is used.'),
    fields: [...(o.has_invoice ? [] : [{ name: 'expected_amount', label: t(o.payment_type === 'VARIABLE' ? 'Estimated amount (SAR)' : 'Amount (SAR)'), kind: 'decimal' as const, required: true, value: sarIn(o.expected_amount_h) }]),
      { name: 'due_date', label: t('Due date'), kind: 'date', required: true, value: o.due_date }, { name: 'notes', label: t('Notes'), kind: 'long', value: o.notes ?? '' }],
    save: async (v) => { await api('PUT', `/api/due-payments/${o.id}`, v); },
  });
  const adjust = () => setSheet({
    title: t(o.can_decide ? 'Adjust the amount' : 'Ask to adjust the amount'), ok: t(o.can_decide ? 'Adjust' : 'Send to the CFO'), done: o.can_decide ? 'Amount adjusted' : 'Sent to the CFO',
    intro: `${t('Amount to pay now')}: SAR ${sar(o.payable_h)}.${o.can_decide ? '' : ` ${t('Nothing changes until the CFO approves.')}`}`,
    fields: [{ name: 'direction', label: t('Direction'), kind: 'choose', required: true, value: 'DOWN', options: [{ value: 'DOWN', label: t('Reduce — credit note or discount') }, { value: 'UP', label: t('Increase — penalty or extra charge') }] },
      { name: 'amount', label: t('By how much (SAR)'), kind: 'decimal', required: true }, { name: 'reason', label: t('Reason'), kind: 'long', required: true }],
    save: async (v) => { if (o.can_decide) await api('POST', `/api/due-payments/${o.id}/adjustments`, v); else await ask({ type: 'ADJUSTMENT', occurrence_id: o.id, ...v }); },
  });
  const cancel = () => setSheet({
    title: t(o.can_decide ? 'Cancel this due payment?' : 'Ask to cancel this due payment?'), danger: true, ok: t(o.can_decide ? 'Cancel it' : 'Send to the CFO'), done: o.can_decide ? 'Cancelled' : 'Sent to the CFO',
    intro: t(o.can_decide ? 'It stays on record as cancelled and is no longer counted as owed.' : 'The CFO decides. Nothing changes until then.'),
    fields: [{ name: 'reason', label: t('Reason'), kind: 'long', required: true }],
    save: async (v) => { if (o.can_decide) await api('POST', `/api/due-payments/${o.id}/cancel`, v); else await ask({ type: 'CANCEL', occurrence_id: o.id, reason: v.reason }); },
  });
  const restore = () => { setBusy(true); api('POST', `/api/due-payments/${o.id}/cancel`, { restore: true }).then(() => { Alert.alert(t('Restored')); refresh(); }).catch((e: Error) => Alert.alert(t('Not sent'), t(e.message))).finally(() => setBusy(false)); };
  const reverse = (pid: number) => setSheet(o.can_reverse ? {
    title: t('Reverse this payment?'), intro: t('The payment stays on record, marked as reversed, and the amount becomes owed again.'), ok: t('Reverse'), danger: true, done: 'Payment reversed',
    fields: [{ name: 'reason', label: t('Reason'), kind: 'long', required: true }], save: async (v) => { await api('POST', `/api/due-payment-entries/${pid}/reverse`, v); },
  } : {
    title: t('Ask to reverse this payment?'), intro: t('The CFO decides. Nothing changes until then.'), ok: t('Send to the CFO'), done: 'Sent to the CFO',
    fields: [{ name: 'reason', label: t('Reason'), kind: 'long', required: true }], save: async (v) => { await ask({ type: 'PAYMENT_REVERSAL', payment_id: pid, reason: v.reason }); },
  });
  const confirmPay = (pid: number) => Alert.alert(t('Confirm this payment?'), t('It enters the books with the date it was paid.'), [
    { text: t('Cancel'), style: 'cancel' },
    { text: t('Confirm'), onPress: () => { setBusy(true); api('POST', `/api/due-payment-entries/${pid}/confirm`, {}).then(() => { Alert.alert(t('Payment confirmed')); refresh(); }).catch((e: Error) => Alert.alert(t('Not sent'), t(e.message))).finally(() => setBusy(false)); } },
  ]);
  const resetSplit = () => Alert.alert(t('Follow the recurring payment again?'), t('The split set for this period is removed. The period goes back to the cost centers of the recurring payment.'), [
    { text: t('Cancel'), style: 'cancel' },
    { text: t('Remove the split'), style: 'destructive', onPress: () => { api('POST', `/api/due-payments/${o.id}/allocation/reset`, {}).then(() => { Alert.alert(t('Split removed')); refresh(); }).catch((e: Error) => Alert.alert(t('Not sent'), t(e.message))); } },
  ]);
  const editable = o.can_edit && !o.cancelled;
  return (
    <Screen>
      {top}
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={refresh} tintColor={color.accent} />}>
        <PageHead title={`${o.name} — ${period}`} sub={`${o.code} · ${o.payee}`} icon="calendar" />
        <View style={[os.row, { flexWrap: 'wrap' }]}>
          <Badge label={t(w)} tone={tone} />
          {o.overdue && o.status === 'PARTIALLY_PAID' ? <Badge label={t('Overdue')} tone="bad" /> : null}
          <Button small kind="plain" icon="repeat" label={t('The recurring payment')} onPress={() => router.push({ pathname: '/pay/recurring/[id]', params: { id: String(o.recurring_payment_id) } })} />
        </View>
        {o.cancelled ? <Note tone="warn">{`${t('Cancelled')}: ${o.cancel_reason ?? ''}`}</Note> : null}
        {o.estimated && !o.cancelled ? <Note tone="warn">{t('This is a variable payment. The amount shown is only an estimate — record this period’s invoice before recording a payment.')}</Note> : null}
        {pending.map((q) => <CrCard key={q.id} q={q} canDecide={o.can_decide} me={user?.id ?? -1} ask={setSheet} changed={refresh} />)}
        {editable || (o.can_decide && o.cancelled) ? (
          <Card bodyStyle={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {editable && o.status !== 'PAID' ? <Button small kind={o.estimated ? 'plain' : 'primary'} icon="cash-outline" label={t('Record a payment')} onPress={pay} /> : null}
            {editable ? <Button small kind={o.estimated ? 'primary' : 'plain'} icon="document-text-outline" label={t(o.has_invoice ? 'Change the invoice' : 'Record the invoice')} onPress={invoice} /> : null}
            {editable ? <Button small kind="plain" label={t(o.has_invoice ? 'Change the due date' : 'Change the expected amount or due date')} onPress={change} /> : null}
            {editable && !o.estimated ? <Button small kind="plain" label={t(o.can_decide ? 'Adjust the amount' : 'Ask to adjust the amount')} onPress={adjust} /> : null}
            {editable && !o.paid_h ? <Button small kind="plain" label={t(o.can_decide ? 'Cancel this due payment' : 'Ask to cancel')} onPress={cancel} /> : null}
            {o.can_decide && o.cancelled ? <Button small icon="refresh" label={t('Restore')} busy={busy} onPress={restore} /> : null}
          </Card>
        ) : null}

        <Card bodyStyle={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
          <Info k={t('Due date')}>{`${fmtDate(o.due_date)}${o.days_overdue ? ` · ${t('{n} day(s) late', { n: o.days_overdue })}` : ''}`}</Info>
          <Info k={t('Period')}>{period}</Info>
          <Info k={t(o.estimated ? 'Estimated amount (SAR)' : 'Amount to pay (SAR)')}>{sar(o.payable_h)}</Info>
          <Info k={t('Paid (SAR)')}>{sar(o.paid_h)}</Info>
          <Info k={t('Still to pay (SAR)')}>{sar(o.outstanding_h)}</Info>
          <Info k={t('Category')}>{catText(o.category_en, o.category_ar, lang)}</Info>
          <Info k={t(al.rows.length > 1 ? 'Cost centers' : 'Cost center')}>{al.rows.length ? (al.rows.length > 1 ? al.rows.map((x) => x.code).join(' · ') : `${al.rows[0].code} · ${al.rows[0].name}`) : null}</Info>
          <Info k={t('Payment method')}>{t(RC_METHOD[o.payment_method] ?? o.payment_method)}</Info>
          {o.notes ? <Info k={t('Notes')}>{o.notes}</Info> : null}
        </Card>

        <Card title={t('Invoice')} right={o.has_invoice && editable && !o.paid_h && !o.adjust_h ? <Button small kind="plain" label={t('Remove the invoice')} onPress={voidInvoice} /> : undefined}>
          {o.has_invoice ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
              <Info k={t('Invoice number')}>{o.invoice_no}</Info>
              <Info k={t('Invoice date')}>{o.invoice_date ? fmtDate(o.invoice_date) : null}</Info>
              <Info k={t('Invoice amount (SAR)')}>{sar(o.actual_amount_h)}</Info>
              <Info k={t('Expected was (SAR)')}>{sar(o.expected_amount_h)}</Info>
              <Info k={t('Recorded by')}>{`${o.invoice_by_name ?? ''}${o.invoice_at ? `\n${fmtDateTime(o.invoice_at)}` : ''}`}</Info>
              {o.invoice_vat_h ? <Info k={t('VAT claimed (SAR)')}>{sar(o.vat_claimed_h)}</Info> : null}
              {o.invoice_vat_h ? <Info k={t('Seller’s VAT number')}>{o.invoice_vat_no}</Info> : null}
              {o.invoice_notes ? <Info k={t('Notes')}>{o.invoice_notes}</Info> : null}
            </View>
          ) : <T size="sm" muted>{t('No invoice recorded for this period yet.')}</T>}
          {o.vat_inside_h && !o.vat_claimed_h ? <Note tone="info">{`${t('VAT inside this amount')}: SAR ${sar(o.vat_inside_h)}. ${t('Record the tax invoice to claim it. Until then the full amount is a cost.')}`}</Note> : null}
          {o.invoice_dup_reason ? <Note tone="warn">{`${t('This invoice number is also used elsewhere.')} ${t('Accepted by the CFO')}: ${o.invoice_dup_reason}`}</Note> : null}
          {o.adjustments.map((a, i) => (
            <Line key={i} title={`${t(a.amount_h < 0 ? 'Reduction' : 'Increase')} ${a.amount_h < 0 ? '−' : '+'}${sar(Math.abs(a.amount_h))}`} sub={`${a.reason}\n${a.requested_by_name} · ${a.approved_by_name} · ${fmtDateTime(a.approved_at)}`} />
          ))}
        </Card>

        <Card title={t('Payments made')}>
          {o.waiting_h ? <Note tone="warn">{`${t('A payment typed in by accounts is in the books only once the CFO confirms it or a line of an imported bank statement is matched to it.')}\n${t('Waiting')}: SAR ${sar(o.waiting_h)}`}</Note> : null}
          {o.payments.length ? o.payments.map((p) => (
            <Line key={p.id} dim={!!p.reversed_at} title={`${fmtDate(p.paid_date)} · ${t(RC_METHOD[p.method] ?? p.method)}`}
              sub={[p.reference, p.bank_code ? `${t('Bank line')} ${p.bank_code}` : '', p.note, p.dup_reason ? `${t('Duplicate warning accepted')}: ${p.dup_reason}` : '', `${p.by_name} · ${fmtDateTime(p.recorded_at)}`,
                p.reversed_at ? `${t('Reversed')} · ${p.reversed_by_name ?? ''}: ${p.reverse_reason ?? ''}` : ''].filter(Boolean).join('\n')}
              right={<>
                <T weight="700" style={p.reversed_at ? { textDecorationLine: 'line-through' } : undefined}>{sar(p.amount_h)}</T>
                {!p.reversed_at && p.confirm_state === 'WAITING' ? <Badge label={t('Waiting for the CFO')} tone="warn" /> : null}
                {!p.reversed_at && p.confirm_state === 'WAITING' && o.can_confirm ? <Button small label={t('Confirm')} busy={busy} onPress={() => confirmPay(p.id)} /> : null}
                {!p.reversed_at && (o.can_reverse || o.can_request) ? <Button small kind="plain" label={t(o.can_reverse ? 'Reverse' : 'Ask to reverse')} onPress={() => reverse(p.id)} /> : null}
              </>} />
          )) : <T size="sm" muted>{t('No payment recorded yet.')}</T>}
        </Card>

        <Card title={t('Cost centers')}>
          {al.problem ? <Note tone="warn">{`${t('The split no longer matches the amount.')} ${t(al.unallocated_h > 0 ? 'Not allocated' : 'Allocated too much')}: SAR ${sar(Math.abs(al.unallocated_h))}. ${t('Change the split so it adds up.')}`}</Note> : null}
          {al.rows.map((x) => (
            <View key={x.cost_center_id} style={os.line}>
              <T size="sm" style={{ flex: 1 }}>{x.code} · {x.name}</T>
              <T size="sm" muted>{x.share_bp == null ? '' : pct(x.share_bp)}</T>
              <T size="sm" weight="600" style={{ minWidth: 80, textAlign: 'right' }}>{sar(x.amount_h)}</T>
            </View>
          ))}
          {al.unallocated_h > 0 ? <View style={os.line}><T size="sm" color={color.bad} style={{ flex: 1 }}>{t('Not allocated')}</T><T size="sm" weight="600" color={color.bad}>{sar(al.unallocated_h)}</T></View> : null}
          <T size="xs" muted>{t(ALLOC_SOURCE[al.source] ?? '')}</T>
          {editable ? (
            <View style={[os.row, { flexWrap: 'wrap', marginTop: space.sm }]}>
              <Button small kind="plain" icon="git-branch-outline" label={t(al.rows.length ? 'Change the split' : 'Allocate to cost centers')} onPress={() => router.push({ pathname: '/pay/split', params: { due: String(o.id) } })} />
              {al.source === 'OWN' ? <Button small kind="plain" label={t('Follow the recurring payment again')} onPress={resetSplit} /> : null}
            </View>
          ) : null}
        </Card>

        <FilesCard files={o.files} canEdit={o.can_edit} kinds={['INVOICE', 'PAYMENT_PROOF', 'OTHER']} owner={{ occurrence_id: o.id }} ask={setSheet} />

        {o.requests.some((q) => q.status !== 'PENDING') ? (
          <Card title={t('Earlier requests')}>
            {o.requests.filter((q) => q.status !== 'PENDING').map((q) => {
              const [cw, ctone] = CR_STATUS[q.status] ?? [q.status, 'plain'];
              return <Line key={q.id} title={t(CR_TYPE[q.type] ?? q.type)} sub={[crDetail(q, t, sar, fmtDate), q.reason, `${q.requested_by_name} · ${fmtDateTime(q.requested_at)}`, q.decided_by_name ? `${q.decided_by_name}${q.decision_note ? `: ${q.decision_note}` : ''}` : ''].filter(Boolean).join('\n')} right={<Badge label={t(cw)} tone={ctone} />} />;
            })}
          </Card>
        ) : null}
        <View style={{ height: space.xl }} />
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg, note) => { setSheet(null); refresh(); if (note || msg) Alert.alert(note ?? t(msg)); }} />
    </Screen>
  );
}
