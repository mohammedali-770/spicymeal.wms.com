// One payment request, native (the website's RequestDetail): who to pay and their bank details, the invoices and
// maintenance bills in it, the products received, totals, who prepared, approved and paid it, and the history.
// The CFO approves, returns or records the payment; the administrator approves one above the limit; accounts cancel.
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { openScreen } from '@/components/Launcher';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Info, Line } from '@/components/MaintRegUi';
import { Failed, os } from '@/components/OrdersUi';
import { Badge, Button, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { sar } from '@/lib/me-core';
import { acctLabel, ibanSpaced, prActions, prState, waitOwner, type Pr } from '@/lib/pay-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function PayRequest() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, lang, user } = useSession();
  const role = user?.role;
  const r = useQuery({ queryKey: ['pay', 'request', id], queryFn: () => api<Pr>('GET', `/api/finance/requests/${id}`) });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/pay'));
  const top = <TopBar title={r.data?.number ?? t('Payment request')} icon="cash" onBack={back} />;
  if (r.isPending) return <Screen>{top}<Loading /></Screen>;
  if (r.isError) return <Screen>{top}<Failed error={r.error} retry={() => { void r.refetch(); }} /></Screen>;
  const p = r.data, s = p.supplier, c = p.company, jobs = p.jobs ?? [], assets = p.assets ?? [], old = p.opening ?? [], returns = p.returns ?? [];
  const can = prActions(p, role), wo = waitOwner(p);
  const [w, tone] = prState(p.status);
  const go = (key: string, path: string, body: Record<string, unknown>, done: string) => {
    setBusy(key);
    api('POST', `/api/finance/requests/${p.id}/${path}`, body).then(() => { Alert.alert(t(done)); return r.refetch(); })
      .catch((e: Error) => Alert.alert(t('Not sent'), t(e.message))).finally(() => setBusy(null));
  };
  const sure = (title: string, ok: string, fn: () => void, danger = false) => Alert.alert(title, `${s.supplier_name} — SAR ${sar(p.total_h)}`, [
    { text: t('Cancel'), style: 'cancel' }, { text: ok, style: danger ? 'destructive' : 'default', onPress: fn },
  ]);
  const reject = () => setSheet({
    title: t('Return {n} to accounts?', { n: p.number }), ok: t('Return'), done: 'Returned to accounts', danger: true,
    fields: [{ name: 'reason', label: t('Reason'), kind: 'long', required: true }],
    save: async (v) => { await api('POST', `/api/finance/requests/${p.id}/reject`, { reason: v.reason }); },
  });
  const paid = () => {
    const accts = c.bank_accounts ?? [];
    setSheet({
      title: t('Record payment for {n}', { n: p.number }), ok: t('Mark as paid'), done: 'Marked as paid',
      intro: `SAR ${sar(p.total_h)} → ${s.supplier_name}${s.iban ? ` · ${s.iban}` : ''}${accts.length ? '' : `\n${t('Tip: accounts can save the company bank accounts in Company & Suppliers so you can pick one here.')}`}`,
      fields: [
        accts.length
          ? { name: 'paid_from', label: t('Paid from (our bank account)'), kind: 'choose', required: true, value: accts.length === 1 ? acctLabel(accts[0]) : undefined, options: accts.map((a) => ({ value: acctLabel(a), label: acctLabel(a) })) }
          : { name: 'paid_from', label: t('Paid from (our bank / account)'), required: true, placeholder: 'Al Rajhi Bank · SA03…' },
        { name: 'paid_date', label: t('Payment date'), kind: 'date', required: true, value: user?.today },
        { name: 'payment_ref', label: t('Bank transfer reference'), required: true },
      ],
      save: async (v) => { await api('POST', `/api/finance/requests/${p.id}/paid`, v); },
    });
  };
  const units = p.receipts.reduce((a, x) => a + x.lines.reduce((b, l) => b + l.quantity, 0), 0);
  const say = role === 'ADMIN' ? 'This payment is above the limit. The CFO has approved it — it needs your approval before it can be paid.'
    : role === 'CFO' ? (p.status === 'SUBMITTED' ? 'Review the invoices below, then approve or return.' : 'Approved. After the bank transfer, record the payment reference.') : 'Waiting for the CFO.';
  const any = can.approve || can.ownerApprove || can.paid || can.reject || can.cancel;
  return (
    <Screen>
      {top}
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={p.number} sub={s.supplier_name} icon="cash" />
        <View style={[os.row, { flexWrap: 'wrap' }]}>
          <Badge label={t(w)} tone={tone} />
          <T size="xs" muted>{fmtDate(p.created_at.slice(0, 10))}{p.due_date ? ` · ${t('Due')} ${fmtDate(p.due_date)}` : ''}</T>
        </View>
        {p.status === 'REJECTED' ? <Note tone="bad">{t('Returned by {name} on {when}: {why}. The invoices are free to be requested again.', { name: p.rejected_by_name ?? '', when: p.rejected_at ? fmtDateTime(p.rejected_at) : '', why: p.reject_reason ?? '' })}</Note> : null}
        {wo && role !== 'ADMIN' ? <Note tone="warn">{t('This payment is above the limit. It is waiting for the administrator’s approval before it can be paid.')}</Note> : null}
        {any ? (
          <Card bodyStyle={{ gap: space.sm }}>
            <T size="sm">{t(say)}</T>
            <View style={[os.row, { flexWrap: 'wrap' }]}>
              {can.approve ? <Button small icon="checkmark" label={t('Approve')} busy={busy === 'ap'} disabled={!!busy} onPress={() => sure(t('Approve {n}?', { n: p.number }), t('Approve'), () => go('ap', 'approve', {}, 'Approved'))} /> : null}
              {can.ownerApprove ? <Button small icon="checkmark-done" label={t('Approve payment')} busy={busy === 'oa'} disabled={!!busy} onPress={() => sure(t('Approve {n}?', { n: p.number }), t('Approve payment'), () => go('oa', 'owner-approve', {}, 'Approved'))} /> : null}
              {can.paid ? <Button small icon="cash-outline" label={t('Mark as paid')} onPress={paid} /> : null}
              {can.reject ? <Button small kind="plain" label={t('Return to accounts')} onPress={reject} /> : null}
              {can.cancel ? <Button small kind="plain" label={t('Cancel request')} busy={busy === 'cx'} disabled={!!busy}
                onPress={() => Alert.alert(t('Cancel {n}?', { n: p.number }), t('The invoices become free to request again.'), [{ text: t('Keep'), style: 'cancel' }, { text: t('Cancel request'), style: 'destructive', onPress: () => go('cx', 'cancel', {}, 'Request cancelled') }])} /> : null}
            </View>
          </Card>
        ) : null}

        <Card title={t('Pay to')} bodyStyle={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
          <Info k={t('Supplier')}>{s.supplier_name}</Info>
          <Info k={t('Contact')}>{[s.contact_name, s.phone, s.email].filter(Boolean).join(' · ')}</Info>
          <Info k={t('Address')}>{s.address}</Info>
          <Info k={t('VAT number')}>{[s.cr_number ? `CR ${s.cr_number}` : '', s.vat_number ? `VAT ${s.vat_number}` : ''].filter(Boolean).join(' · ')}</Info>
          <Info k={t('Bank details')}>{s.iban ? `${s.bank_name ?? ''}\n${ibanSpaced(s.iban)}` : t('No IBAN on file')}</Info>
          <Info k={t('Payment terms (days)')}>{s.payment_terms_days != null ? String(s.payment_terms_days) : null}</Info>
        </Card>

        <Card title={t('Invoices')}>
          {p.receipts.map((x) => (
            <Line key={`r${x.id}`} onPress={() => openScreen(`#/invoices/${x.id}`, role)} title={x.invoice_no || '—'}
              sub={`${fmtDate(x.received_date)} · #${x.id} · ${x.received_by_name} · ${x.source_name}`} right={<T weight="700">{sar(x.amount_h)}</T>} />
          ))}
          {jobs.map((j) => (
            <Line key={`j${j.id}`} onPress={role === 'ADMIN' ? undefined : () => openScreen(`#/maintenance/${j.id}`, role)} title={`${j.invoice_no || '—'} · ${j.number}`}
              sub={`${t('Maintenance')} · ${j.title} · ${j.location_name}${j.asset_name ? ` · ${j.asset_name}` : ''}${j.done_at ? ` · ${fmtDate(j.done_at.slice(0, 10))}` : ''}`} right={<T weight="700">{sar(j.amount_h)}</T>} />
          ))}
          {old.map((o) => (
            <Line key={`o${o.id}`} title={o.invoice_no} sub={`${fmtDate(o.invoice_date)} · ${t('Owed from before the books started')} · ${t('with VAT')}`} right={<T weight="700">{sar(o.amount_h)}</T>} />
          ))}
          {assets.map((a) => (
            <Line key={`a${a.id}`} title={`${a.invoice_no || '—'} · ${a.code}`} sub={`${t('Equipment')} · ${a.name} · ${fmtDate(a.acquired_date)} · ${t('VAT included')}`} right={<T weight="700">{sar(a.amount_h)}</T>} />
          ))}
          {returns.map((x) => (
            <Line key={`b${x.id}`} title={t('Goods returned')} sub={`${lang === 'ar' && x.item_name_ar ? x.item_name_ar : x.item_name} × ${x.quantity} · ${fmtDate(x.adj_date)}`} right={<T weight="700" color={color.bad}>{`−${sar(x.amount_h)}`}</T>} />
          ))}
        </Card>

        {p.receipts.length ? (
          <Card title={t('Products received')}>
            {p.receipts.map((x) => (
              <View key={x.id} style={{ gap: 4, marginBottom: space.sm }}>
                <T size="xs" muted>{t('Invoice')} {x.invoice_no || '—'} · {fmtDate(x.received_date)}</T>
                {x.lines.map((l, i) => (
                  <View key={i} style={os.line}>
                    <T size="sm" style={{ flex: 1 }}>{lang === 'ar' && l.item_name_ar ? l.item_name_ar : l.item_name}  <T size="xs" muted>{l.item_code}</T></T>
                    <T size="sm" muted>{l.quantity} {l.unit ?? ''} × {sar(l.unit_cost_h)}</T>
                    <T size="sm" weight="600" style={{ minWidth: 80, textAlign: 'right' }}>{sar(l.amount_h)}</T>
                  </View>
                ))}
              </View>
            ))}
          </Card>
        ) : null}

        <Card>
          <View style={os.line}><T muted style={{ flex: 1 }}>{t('Invoices')}</T><T>{p.receipts.length + jobs.length + assets.length + old.length}</T></View>
          {p.receipts.length ? <View style={os.line}><T muted style={{ flex: 1 }}>{t('Units received')}</T><T>{units}</T></View> : null}
          <View style={os.line}><T muted style={{ flex: 1 }}>{t('Subtotal')}</T><T>{sar(p.subtotal_h)}</T></View>
          {old.length || assets.length ? <View style={os.line}><T muted style={{ flex: 1 }}>{t('Of which already include VAT')}</T><T>{sar([...old, ...assets].reduce((a, o) => a + o.amount_h, 0))}</T></View> : null}
          <View style={os.line}><T muted style={{ flex: 1 }}>{t('VAT')} {p.add_vat ? `${p.vat_rate_bp / 100}%` : t('(not added)')}</T><T>{sar(p.vat_h)}</T></View>
          <View style={os.line}><T weight="700" style={{ flex: 1 }}>{t('Total to pay (SAR)')}</T><T weight="700">{sar(p.total_h)}</T></View>
          {p.notes ? <Note tone="info">{`${t('Note')}: ${p.notes}`}</Note> : null}
        </Card>

        <Card title={t('Sign-offs')} bodyStyle={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
          <Info k={t('Prepared by (Accounts)')}>{`${p.created_by_name}\n${fmtDateTime(p.created_at)}`}</Info>
          <Info k={t('Approved by (CFO)')}>{p.approved_at ? `${p.approved_by_name ?? ''}\n${fmtDateTime(p.approved_at)}` : '—'}</Info>
          {p.needs_owner ? <Info k={t('Approved by (Administrator)')}>{p.owner_approved_at ? `${p.owner_approved_by_name ?? ''}\n${fmtDateTime(p.owner_approved_at)}` : '—'}</Info> : null}
          <Info k={t('Paid')}>{p.status === 'PAID' ? `${p.paid_date ? fmtDate(p.paid_date) : ''}\n${t('From')} ${p.paid_from || '—'}\n${t('Ref')} ${p.payment_ref ?? ''} · ${p.paid_by_name ?? ''}` : '—'}</Info>
        </Card>

        <Card title={t('History')}>
          {p.history.map((h, i) => <Line key={i} title={t(h.summary)} sub={`${fmtDateTime(h.at)} · ${h.user_name ?? ''}`} />)}
        </Card>
        <View style={{ height: space.xl }} />
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void r.refetch(); Alert.alert(t(msg)); }} />
    </Screen>
  );
}
