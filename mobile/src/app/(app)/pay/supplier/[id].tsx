// One supplier's account, native (the website's SupplierAccount): what we owe, contact and bank, open invoices,
// payment requests, recurring bills, the statement from the books and the invoices paid, for a date range.
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { DateTimeField } from '@/components/DateTimeField';
import { openScreen } from '@/components/Launcher';
import { Info, Line } from '@/components/MaintRegUi';
import { Failed, os } from '@/components/OrdersUi';
import { Stat, Stats } from '@/components/StockUi';
import { Badge, Card, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { INV_STATE } from '@/lib/buy-core';
import { fmtDate } from '@/lib/format';
import { sar } from '@/lib/me-core';
import { ibanSpaced, openingState, prState, RC_STATUS, type SupplierAccount } from '@/lib/pay-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function SupplierAcc() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, user } = useSession();
  const role = user?.role;
  const q = useLocalSearchParams<{ from?: string; to?: string }>();
  const [from, setFrom] = useState(q.from ?? '');
  const [to, setTo] = useState(q.to ?? '');
  const r = useQuery({ queryKey: ['pay', 'supplier', id, from, to], placeholderData: keepPreviousData, queryFn: () => api<SupplierAccount>('GET', `/api/supplier-accounts/${id}?from=${from}&to=${to}`) });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const back = () => (router.canGoBack() ? router.back() : router.replace('/pay/suppliers'));
  const top = <TopBar title={r.data?.supplier.supplier_name ?? t('Supplier account')} icon="business" onBack={back} />;
  if (r.isPending) return <Screen>{top}<Loading /></Screen>;
  const dates = (
    <View style={[os.row, { flexWrap: 'wrap' }]}>
      <T size="sm" color={color.ink2}>{t('From')}</T><DateTimeField mode="date" label={t('From')} value={from || r.data?.from || ''} onChange={setFrom} />
      <T size="sm" color={color.ink2}>{t('To')}</T><DateTimeField mode="date" label={t('To')} value={to || r.data?.to || ''} onChange={setTo} />
    </View>
  );
  // a wrong range (From after To) is refused by the server: keep the dates on screen so they can be put right
  if (r.isError) return <Screen>{top}<View style={os.wrap}>{from || to ? dates : null}<Failed error={r.error} retry={() => { void r.refetch(); }} /></View></Screen>;
  const a = r.data, s = a.supplier, m = a.summary;
  const open = a.invoices.filter((x) => x.state !== 'PAID'), paidInv = a.invoices.filter((x) => x.state === 'PAID');
  const inv = (x: SupplierAccount['invoices'][number]) => {
    const [w, tone] = INV_STATE[x.state as keyof typeof INV_STATE] ?? [x.state, 'plain'];
    return (
      <Line key={x.id} onPress={() => openScreen(`#/invoices/${x.id}`, role)} title={x.invoice_no || '—'}
        sub={`${fmtDate(x.received_date)} · ${x.source_name}${x.request_number ? ` · ${x.request_number}` : ''}${x.unpriced ? `\n${t('some prices missing')}` : ''}`}
        right={<><T weight="700">{sar(x.total_h)}</T><Badge label={t(w)} tone={tone} /></>} />
    );
  };
  return (
    <Screen>
      {top}
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={s.supplier_name} sub={t('Supplier account')} icon="business" />
        <Stats>
          <Stat value={sar(m.owed_h)} label={t('We owe them now (SAR)')} hot={m.owed_h > 0} />
          <Stat value={sar(m.to_check_h)} label={t('Invoices to check (SAR)')} />
          <Stat value={sar(m.ready_h)} label={t('Checked, not in a request (SAR)')} />
          <Stat value={sar(m.waiting_h)} label={t('In requests not paid yet (SAR)')} hot={m.overdue_h > 0} />
          {m.bills_due_h ? <Stat value={sar(m.bills_due_h)} label={t('Recurring bills still to pay (SAR)')} /> : null}
          <Stat value={sar(m.paid_in_range_h)} label={t('Paid in these dates (SAR)')} />
        </Stats>
        <Card bodyStyle={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
          <Info k={t('Contact')}>{[s.contact_name, s.phone, s.email].filter(Boolean).join(' · ')}</Info>
          <Info k={t('Payment terms (days)')}>{s.payment_terms_days != null ? String(s.payment_terms_days) : null}</Info>
          <Info k={t('Bank')}>{[s.bank_name, s.iban ? ibanSpaced(s.iban) : ''].filter(Boolean).join('\n')}</Info>
          <Info k={t('VAT number')}>{s.vat_number}</Info>
        </Card>
        {dates}

        <Card title={t('Invoices not paid yet')}>
          <T size="xs" muted>{t('Every one, whatever its date. Amounts without VAT.')}</T>
          {open.length ? open.map(inv) : <T muted>{t('Nothing waiting.')}</T>}
        </Card>

        {a.opening?.length ? (
          <Card title={t('Owed from before the books started')}>
            <T size="xs" muted>{t('Amounts with VAT.')}</T>
            {a.opening.map((o) => {
              const [w, tone] = openingState(o.state);
              return (
                <Line key={o.id} title={o.invoice_no} sub={`${fmtDate(o.invoice_date)}${o.due_date ? ` · ${t('Due')} ${fmtDate(o.due_date)}` : ''}${o.request_number ? ` · ${o.request_number}` : ''}`}
                  right={<><T weight="700">{sar(o.amount_h)}</T><Badge label={t(w)} tone={tone} /></>} />
              );
            })}
          </Card>
        ) : null}

        <Card title={t('Payment requests')}>
          <T size="xs" muted>{t('Waiting or approved, and those paid in these dates.')}</T>
          {a.requests.length ? a.requests.map((p) => {
            const [w, tone] = prState(p.status);
            const late = !!p.due_date && p.due_date < a.today && ['SUBMITTED', 'APPROVED'].includes(p.status);
            return (
              <Line key={p.id} onPress={() => router.push({ pathname: '/pay/request/[id]', params: { id: String(p.id) } })} title={p.number}
                sub={[p.due_date ? `${t('Due')} ${fmtDate(p.due_date)}${late ? ` · ${t('overdue')}` : ''}` : '',
                  p.paid_date ? `${t('Paid on')} ${fmtDate(p.paid_date)}${p.payment_ref ? ` · ${p.payment_ref}` : ''}` : '',
                  p.bank_line_code ? `${t('Bank line')} ${p.bank_line_code}` : p.status === 'PAID' ? t('not matched yet') : ''].filter(Boolean).join('\n')}
                right={<><T weight="700" color={late ? color.bad : undefined}>{sar(p.total_h)}</T><Badge label={t(w)} tone={tone} /></>} />
            );
          }) : <T muted>{t('Nothing to show.')}</T>}
        </Card>

        {a.bills.length ? (
          <Card title={t('Recurring bills')}>
            {a.bills.map((b) => {
              const [w, tone] = RC_STATUS[b.status] ?? [b.status, 'plain'];
              return (
                <Line key={b.id} onPress={() => openScreen(`#/due-payments/${b.id}`, role)} title={`${b.name} · ${b.period_key}`}
                  sub={`${b.code} · ${t('Due')} ${fmtDate(b.due_date)}${b.invoice_no ? ` · ${b.invoice_no}` : ''}\n${t('Amount')} ${sar(b.amount_h)}${b.estimated ? ` (${t('estimate')})` : ''}`}
                  right={<><T weight="700">{sar(b.outstanding_h)}</T><Badge label={t(w)} tone={tone} /></>} />
              );
            })}
          </Card>
        ) : null}

        <Card title={t('Statement')}>
          <T size="xs" muted>{t('From the books, VAT included. A positive balance is owed by us to the supplier.')}</T>
          <View style={os.line}><T weight="600" style={{ flex: 1 }}>{t('Balance at the start')}</T><T weight="700">{sar(a.statement.opening_h)}</T></View>
          {a.statement.rows.map((x) => (
            <Line key={`${x.entry_id}-${x.d}-${x.balance_h}`} title={x.memo || x.ref || '—'}
              sub={`${fmtDate(x.d)}${x.ref ? ` · ${x.ref}` : ''}\n${x.charged_h ? `${t('Charged')} ${sar(x.charged_h)}` : `${t('Paid')} ${sar(x.paid_h)}`}`}
              right={<T weight="600">{sar(x.balance_h)}</T>} />
          ))}
          <View style={os.line}><T weight="700" style={{ flex: 1 }}>{t('Balance at the end')}</T><T weight="700">{sar(a.statement.closing_h)}</T></View>
        </Card>

        {paidInv.length ? (
          <Card title={t('Invoices paid')}>
            <T size="xs" muted>{t('Received in these dates.')}</T>
            {paidInv.map(inv)}
          </Card>
        ) : null}
        <T size="xs" muted>{t('Supplier details are changed in Company & Suppliers.')}</T>
        <View style={{ height: space.xl }} />
      </ScrollView>
    </Screen>
  );
}
