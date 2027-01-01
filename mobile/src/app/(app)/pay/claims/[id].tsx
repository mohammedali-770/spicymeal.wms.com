// One staff purchases settlement, native (the website's SettlementView): who is paid back and their bank details from
// the HR file, the purchases in it, totals, who prepared, approved and paid it. The CFO approves, returns, records the
// payment or pays from the bank statement; the administrator approves one with the CFO's own purchases; accounts cancel one still waiting and tie a paid one to its bank line.
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Info, Line } from '@/components/MaintRegUi';
import { Failed, os } from '@/components/OrdersUi';
import { Badge, Button, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { ecCategory, ecIban, ecPerson, ecPlace, esSay, esState, type Settlement } from '@/lib/claims-core';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { sar } from '@/lib/me-core';
import { acctLabel } from '@/lib/pay-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function SettlementScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, lang, user } = useSession();
  const r = useQuery({ queryKey: ['claims', 'settlement', id], queryFn: () => api<Settlement>('GET', `/api/claims/settlements/${id}`) });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const [busy, setBusy] = useState(false);
  const back = () => (router.canGoBack() ? router.back() : router.replace({ pathname: '/pay/claims', params: { tab: 'settlements' } }));
  const top = <TopBar title={r.data?.code ?? t('Settlement')} icon="wallet" onBack={back} />;
  if (r.isPending) return <Screen>{top}<Loading /></Screen>;
  if (r.isError) return <Screen>{top}<Failed error={r.error} retry={() => { void r.refetch(); }} /></Screen>;
  const s = r.data, can = s.can ?? { approve: false, reject: false, pay: false, cancel: false, match: false, unmatch: false }, iban = ecIban(s.pay_iban);
  const [w, tone] = esState(s.status, s.waits_admin);
  const approve = () => Alert.alert(t('Approve {n}?', { n: s.code }), `${ecPerson(s, lang)} — SAR ${sar(s.total_h)}`, [
    { text: t('Cancel'), style: 'cancel' },
    { text: t('Approve'), onPress: () => { setBusy(true); api('POST', `/api/claims/settlements/${s.id}/approve`).then(() => { Alert.alert(t('Approved')); return r.refetch(); }).catch((e: Error) => Alert.alert(t('Not sent'), t(e.message))).finally(() => setBusy(false)); } },
  ]);
  const withReason = (send: (v: Record<string, string>) => Promise<unknown>, title: string, ok: string, done: string) => setSheet({
    title: t(title), ok: t(ok), danger: true, done, fields: [{ name: 'reason', label: t('Reason (required)'), kind: 'long', required: true }],
    save: async (v) => { await send(v); },
  });
  const paid = () => {
    const accts = s.company?.bank_accounts ?? [];
    setSheet({
      title: `${t('Record the payment of')} ${s.code}`, ok: t('Mark as paid'), done: 'Marked as paid',
      intro: `SAR ${sar(s.total_h)} → ${s.pay_name ?? s.staff_name}${iban ? ` · ${iban}` : ''}`,
      fields: [
        accts.length
          ? { name: 'paid_from', label: t('Paid from (our bank account)'), kind: 'choose', required: true, value: accts.length === 1 ? acctLabel(accts[0]) : undefined, options: accts.map((a) => ({ value: acctLabel(a), label: acctLabel(a) })) }
          : { name: 'paid_from', label: t('Paid from (our bank / account)'), required: true, placeholder: 'ANB · SA03…' },
        { name: 'paid_date', label: t('Payment date'), kind: 'date', required: true, value: user?.today },
        { name: 'payment_ref', label: t('Bank transfer reference'), required: true },
      ],
      save: async (v) => { await api('POST', `/api/claims/settlements/${s.id}/paid`, v); },
    });
  };
  const match = () => setSheet({
    title: t(s.status === 'PAID' ? 'Tie to the bank line' : 'Pay from the bank statement'), ok: t('Match'), done: 'Matched',
    intro: t(s.status === 'PAID' ? 'Lines on the bank statement of exactly this amount, not matched to anything yet.' : "Lines on the bank statement of exactly this amount, not matched to anything yet. The settlement is marked paid with the bank's date and reference."),
    fields: [{ name: 'line_id', label: t('Bank line'), kind: 'choose', required: true, options: (s.bank_candidates ?? []).map((l) => ({ value: String(l.id), label: `${fmtDate(l.txn_date)} · ${l.account_name} · ${l.description.slice(0, 60)}${l.reference ? ` · ${l.reference}` : ''}` })) }],
    save: async (v) => { await api('POST', `/api/claims/settlements/${s.id}/match-bank`, v); },
  });
  const say = esSay(s, user?.role);
  const any = can.approve || can.pay || can.reject || can.cancel || can.unmatch || (can.match && s.bank_candidates?.length);
  return (
    <Screen>
      {top}
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={s.code} sub={ecPerson(s, lang)} icon="wallet" />
        <View style={[os.row, { flexWrap: 'wrap' }]}>
          <Badge label={t(w)} tone={tone} />
          <T size="xs" muted>{fmtDate(s.created_at.slice(0, 10))} · {s.claims} {t('purchases')}</T>
        </View>
        {s.status === 'REJECTED' ? <Note tone="bad">{`${t('Returned by')} ${s.rejected_by_name ?? ''} ${t('on')} ${s.rejected_at ? fmtDateTime(s.rejected_at) : ''}: ${s.reject_reason ?? ''}. ${t('The purchases are free to be settled again.')}`}</Note> : null}
        {s.status === 'CANCELLED' ? <Note tone="bad">{`${t('Cancelled')}: ${s.reject_reason ?? ''}`}</Note> : null}
        {!s.pay_iban && !['PAID', 'CANCELLED', 'REJECTED'].includes(s.status) ? <Note tone="warn">{t("No IBAN in this person's HR file. Ask HR to add it, or pay by another way and say so when marking it paid.")}</Note> : null}
        {s.hr_iban_now && s.pay_iban && s.hr_iban_now !== s.pay_iban && s.status !== 'PAID' ? <Note tone="warn">{t('The IBAN in the HR file changed since this settlement was made. Check it before paying.')}</Note> : null}
        {!any && say && s.waits_admin ? <Note>{t(say)}</Note> : null}
        {any ? (
          <Card bodyStyle={{ gap: space.sm }}>
            {say ? <T size="sm">{t(say)}</T> : null}
            <View style={[os.row, { flexWrap: 'wrap' }]}>
              {can.approve ? <Button small label={t('Approve')} busy={busy} onPress={approve} /> : null}
              {can.pay ? <Button small label={t('Mark as paid')} onPress={paid} /> : null}
              {can.match && s.bank_candidates?.length ? <Button small kind={can.pay ? 'plain' : 'primary'} label={t(s.status === 'PAID' ? 'Tie to the bank line' : 'Pay from the bank statement')} onPress={match} /> : null}
              {can.reject ? <Button small kind="plain" label={t('Return to accounts')} onPress={() => withReason((v) => api('POST', `/api/claims/settlements/${s.id}/reject`, v), 'Return this settlement to accounts?', 'Return', 'Returned to accounts')} /> : null}
              {can.cancel ? <Button small kind="plain" label={t('Cancel settlement')} onPress={() => withReason((v) => api('POST', `/api/claims/settlements/${s.id}/cancel`, v), 'Cancel this settlement?', 'Cancel settlement', 'Cancelled')} /> : null}
              {can.unmatch ? <Button small kind="plain" label={t('Untie the bank line')} onPress={() => withReason((v) => api('POST', `/api/claims/settlements/${s.id}/unmatch-bank`, v), 'Untie the bank line?', 'Untie', 'Untied')} /> : null}
            </View>
          </Card>
        ) : null}
        <Card title={t('Pay back to')}>
          <T weight="700">{ecPerson(s, lang)}</T>
          <T size="xs" muted>{[s.staff_no, s.job_title].filter(Boolean).join(' · ')}</T>
          <Info k={t('Bank details (from the HR file)')}>{iban ? `${s.pay_bank_name ?? ''}\n${iban}` : t('No IBAN on file')}</Info>
        </Card>
        <Card title={t('Purchases')} bodyStyle={{ gap: 0 }}>
          {(s.items ?? []).map((c) => (
            <Line key={c.id} title={`${fmtDate(c.purchase_date)} · ${c.code}`} sub={`${c.what}\n${c.why}\n${ecPlace(c, t)}${c.cc_code ? ` · ${c.cc_code}` : ''}${c.category_en ? ` · ${ecCategory(c, lang)}` : ''}${c.tax_invoice ? ` · ${t('Tax invoice')}` : ''}`}
              right={<><T weight="700">{sar(c.amount_h)}</T>{c.vat_h ? <T size="xs" muted>{t('VAT')} {sar(c.vat_h)}</T> : null}</>} />
          ))}
          <View style={[os.row, { justifyContent: 'space-between', paddingTop: space.sm }]}><T size="sm" muted>{t('Of which VAT (tax invoices)')}</T><T size="sm">{sar(s.vat_h)}</T></View>
          <View style={[os.row, { justifyContent: 'space-between' }]}><T weight="700">{t('To pay back (SAR)')}</T><T weight="700">{sar(s.total_h)}</T></View>
          {s.notes ? <T size="xs" muted>{t('Note')}: {s.notes}</T> : null}
        </Card>
        <Card>
          <Info k={t('Prepared by')}>{`${s.created_by_name} · ${fmtDateTime(s.created_at)}`}</Info>
          <Info k={t('Approved by')}>{s.approved_at ? `${s.approved_by_name ?? ''} · ${fmtDateTime(s.approved_at)}` : '—'}</Info>
          <Info k={t('Paid')}>{s.paid_date ? `${fmtDate(s.paid_date)} · ${s.paid_from ?? ''} · ${s.payment_ref ?? ''}` : '—'}</Info>
          <Info k={t('Bank line')}>{s.bank_line_code ? `${s.bank_line_code} · ${s.bank_line_date ? fmtDate(s.bank_line_date) : ''}` : t('Not tied to the bank statement yet')}</Info>
        </Card>
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void r.refetch(); Alert.alert(t(msg)); }} />
    </Screen>
  );
}
