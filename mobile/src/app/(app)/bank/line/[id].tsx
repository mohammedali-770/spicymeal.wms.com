// One bank line, native (the website's BankLine): what the bank did, what it is matched to, and suggested matches.
// Accounts and the CFO match it to a payment, a payment request or money from a customer, set it aside, or undo a match.
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Info, Line } from '@/components/MaintRegUi';
import { Failed, os } from '@/components/OrdersUi';
import { sendDupAware } from '@/components/PayUi';
import { SearchBox } from '@/components/StockUi';
import { Badge, Button, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { BK_HOW, BK_KIND, BK_STATUS, sugText, type BankLine, type Suggestion } from '@/lib/bank-core';
import { sarIn } from '@/lib/buy-core';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { sar } from '@/lib/me-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function BankLineScreen() {
  const p = useLocalSearchParams<{ id: string; search?: string }>();
  const { t } = useSession();
  const [typed, setTyped] = useState(p.search ?? '');
  const [search, setSearch] = useState(p.search ?? '');
  const r = useQuery({ queryKey: ['bank', 'line', p.id, search], queryFn: () => api<BankLine>('GET', `/api/bank/lines/${p.id}?search=${encodeURIComponent(search)}`) });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/bank'));
  const top = <TopBar title={r.data ? `${t('Bank line')} ${r.data.code}` : t('Bank line')} icon="business" onBack={back} />;
  if (r.isPending) return <Screen>{top}<Loading /></Screen>;
  if (r.isError) return <Screen>{top}<Failed error={r.error} retry={() => { void r.refetch(); }} /></Screen>;
  const l = r.data;
  const out = l.direction === 'DEBIT';
  const live = l.matches.filter((m) => !m.undone_at), undone = l.matches.filter((m) => m.undone_at);
  const [w, tone] = BK_STATUS[l.status] ?? [l.status, 'plain'];
  const reasonSheet = (title: string, intro: string, ok: string, done: string, path: string, danger = true, label = 'Reason') => setSheet({
    title: t(title), intro: intro.split('\n').map((x) => t(x)).join('\n'), ok: t(ok), danger, done, fields: [{ name: 'reason', label: t(label), kind: 'long', required: true }],
    save: async (v) => { await api('POST', path, { reason: v.reason }); },
  });
  const confirm = (title: string, body: string, ok: string, done: string, path: string, data: object) => setSheet({
    title: t(title), intro: body, ok: t(ok), done, fields: [], save: async () => { const x = await sendDupAware<{ waiting?: boolean }>('POST', path, data, setSheet, done, t); if (x?.waiting) return t('Saved. The payment waits for the CFO to confirm it.'); },
  });
  const match = (s: Suggestion) => {
    if (s.kind === 'REQUEST' || s.kind === 'REQUEST_PAID') {
      const more = s.kind === 'REQUEST' ? `${t('The request will be marked paid on')} ${fmtDate(l.txn_date)}${t(', from this bank account, with the bank\'s reference. Its invoices show as paid.')}` : t('The request is already marked paid. This only ties it to the bank line.');
      confirm('Match to this payment request?', `${s.number} · ${s.payee} · SAR ${sar(s.total_h ?? 0)}\n\n${more}`, 'Match', s.kind === 'REQUEST' ? 'Matched — request marked paid' : 'Matched', `/api/bank/lines/${l.id}/match-request`, { pr_id: s.pr_id });
    } else if (s.kind === 'TRANSFER') {
      confirm('The same money, moved between our accounts?', `${s.code} · ${s.account_name} · SAR ${sar(s.amount_h)} · ${fmtDate(s.date ?? '')}\n\n${t('Both lines are finished, and the books get one entry: from the one bank account to the other.')}`, 'Pair them', 'Paired', '/api/bank/transfers',
        out ? { out_line_id: l.id, in_line_id: s.line_id } : { out_line_id: s.line_id, in_line_id: l.id });
    } else if (s.kind === 'GOV_FEE') {
      confirm('This line paid this government fee?', `${s.code} · ${s.category} · ${s.description} · SAR ${sar(s.amount_h)} · ${fmtDate(s.date ?? '')}\n\n${t('The fee is posted to the books as paid from this bank account, and the line is finished.')}`, 'Match', 'Matched — fee posted', `/api/bank/lines/${l.id}/match-fee`, { fee_id: s.fee_id });
    } else if (s.kind === 'RECEIPT') {
      confirm('Match to this money received?', `${s.number} · ${s.customer_name} · SAR ${sar(s.amount_h)} · ${fmtDate(s.receipt_date ?? '')}\n\n${t('It is already recorded. It moves into this bank account in the books.')}`, 'Match', 'Matched', `/api/bank/lines/${l.id}/match-customer`, { receipt_id: s.receipt_id });
    } else if (s.kind === 'INVOICE' || s.kind === 'CUSTOMER') {
      setSheet({ title: t('Record the money received'), ok: t('Match'), done: 'Matched — money received recorded',
        intro: `${s.customer_name} · ${s.number}\n${t('Money received dated')} ${fmtDate(l.txn_date)} ${t('is recorded for this customer. It pays the chosen invoice first, then their oldest open invoices.')}\n${t('They owe on this (SAR)')}: ${sar(s.open_h ?? 0)}`,
        fields: [{ name: 'amount', label: t('Amount (SAR)'), kind: 'decimal', required: true, value: sarIn(s.kind === 'CUSTOMER' ? s.amount_h : l.available_h) }],
        save: async (v) => { await sendDupAware('POST', `/api/bank/lines/${l.id}/match-customer`, { customer_id: s.customer_id, invoice_ids: s.invoice_ids, amount: v.amount }, setSheet, 'Matched — money received recorded', t); } });
    } else if (s.kind === 'PAYMENT') {
      confirm('Match to this payment?', `${s.code} · ${s.name} · SAR ${sar(s.amount_h)} · ${fmtDate(s.paid_date ?? '')}\n\n${t('The payment is already recorded. This only links it to the bank line.')}`, 'Match', 'Matched', `/api/bank/lines/${l.id}/match`, { payment_id: s.payment_id });
    } else {
      setSheet({ title: t('Match and record the payment'), ok: t('Match'), done: 'Matched — payment recorded',
        intro: `${s.code} · ${s.name}${s.payee ? ` · ${s.payee}` : ''}\n${t('A payment dated')} ${fmtDate(l.txn_date)} ${t('will be recorded on this due payment.')}\n${t('Still to pay on the due payment (SAR)')}: ${sar(s.outstanding_h ?? 0)}`,
        fields: [{ name: 'amount', label: t('Amount (SAR)'), kind: 'decimal', required: true, value: sarIn(s.amount_h) }],
        save: async (v) => { const x = await sendDupAware<{ waiting?: boolean }>('POST', `/api/bank/lines/${l.id}/match`, { occurrence_id: s.occurrence_id, amount: v.amount }, setSheet, 'Matched — payment recorded', t); if (x?.waiting) return t('Saved. The payment waits for the CFO to confirm it.'); } });
    }
  };
  const canMatch = l.can_edit && !l.aside_at && !l.booked_kind && l.available_h > 0;
  return (
    <Screen>
      {top}
      <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={`${t('Bank line')} ${l.code}`} sub={`${l.account_name} · ${fmtDate(l.txn_date)}`} icon="business" />
        <View style={os.row}><Badge label={t(w)} tone={tone} /></View>
        {l.closed ? <Note tone="warn">{t('This month of the bank statement is closed. Nothing on this line can be changed until the CFO reopens the month.')}</Note> : null}
        {l.void_at ? <Note tone="bad">{`${t('Voided.')} ${l.void_by_name ?? ''} · ${fmtDateTime(l.void_at)} · ${l.void_reason ?? ''}`}</Note> : null}
        {l.aside_at && !l.void_at ? <Note>{`${t('Set aside')} — ${t('not one of the recurring payments.')} ${l.aside_by_name ?? ''} · ${fmtDateTime(l.aside_at)} · ${l.aside_reason ?? ''}`}</Note> : null}
        <Card bodyStyle={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
          <Info k={t(out ? 'Out of the account (SAR)' : 'Into the account (SAR)')}><T weight="700">{sar(l.amount_h)}</T></Info>
          {out ? <>
            <Info k={t('Matched (SAR)')}>{sar(l.matched_h)}</Info>
            <Info k={t('Still to match (SAR)')}><T weight="700" color={l.available_h ? color.bad : undefined}>{sar(l.available_h)}</T></Info>
          </> : <>
            <Info k={t('Received from customers (SAR)')}>{sar(l.matched_h)}</Info>
            {l.booked_kind ? <Info k={t('In the books')}>{t('Booked in Bank Lines to Book')}</Info> : <Info k={t('Not matched yet (SAR)')}><T weight="700">{sar(l.available_h)}</T></Info>}
          </>}
          {l.reference ? <Info k={t('Bank reference')}>{l.reference}</Info> : null}
          {l.beneficiary ? <Info k={t('Beneficiary')}>{l.beneficiary}</Info> : null}
          <Info k={t('Came from')}>{l.source === 'IMPORT' ? `${l.import_file ?? ''} · ${t('row')} ${l.import_row}` : `${t('Typed in')} · ${l.created_by_name ?? ''}`}</Info>
          {l.kept_duplicate ? <Info k={t('Duplicate warning accepted')}>{l.dup_reason ?? ''}</Info> : null}
          <Info k={t('Description')}>{l.description}</Info>
        </Card>
        {l.source === 'IMPORT' && l.import_id ? <Button small kind="plain" icon="document-text-outline" label={t('Open the import')} onPress={() => router.push({ pathname: '/bank/imports', params: { id: String(l.import_id) } })} /> : null}
        {l.transfer ? (
          <Card title={t('Transfer between our accounts')} bodyStyle={{ paddingVertical: 0 }}>
            <Line onPress={() => router.push({ pathname: '/bank/line/[id]', params: { id: String(l.transfer!.other.id) } })} title={`${l.transfer.other.code} · ${l.transfer.other.account_name}`}
              sub={[`${t(l.transfer.side === 'OUT' ? 'This money arrived in' : 'This money left')} ${l.transfer.other.account_name} · ${fmtDate(l.transfer.other.txn_date)}`, l.transfer.other.description.slice(0, 80), `${t(BK_HOW[l.transfer.how] ?? l.transfer.how)} · ${l.transfer.made_by_name ?? ''} ${fmtDateTime(l.transfer.made_at)}`].join('\n')}
              right={l.can_edit ? <Button small kind="plain" label={t('Undo')} onPress={() => reasonSheet('Undo this pairing?', 'Both lines go back to waiting, and the entry in the books is removed.', 'Undo', 'Pairing undone', `/api/bank/transfers/${l.transfer!.id}/undo`)} /> : undefined} />
          </Card>
        ) : null}
        {live.length ? (
          <Card title={t('Matched to')} bodyStyle={{ paddingVertical: 0 }}>
            {live.map((m) => (
              <Line key={m.id} onPress={() => router.push({ pathname: '/pay/due/[id]', params: { id: String(m.occurrence_id) } })} title={`${m.occ_code} · ${m.name}`}
                sub={[m.payee, `${t('Paid on')} ${fmtDate(m.paid_date)}`, `${m.by_name} · ${fmtDateTime(m.matched_at)}${m.created_payment ? ` · ${t('payment recorded from this line')}` : ''}`].filter(Boolean).join('\n')}
                right={<>
                  <T weight="700">{sar(m.amount_h)}</T>
                  {l.can_edit ? <Button small kind="plain" label={t('Undo the match')} onPress={() => reasonSheet('Undo this match?', 'Only the link is removed. The payment itself stays recorded — if it was wrong, it is reversed on the due payment.\nA payment that was in the books only because of this bank line waits for the CFO again.', 'Undo the match', 'Match undone', `/api/bank/matches/${m.id}/undo`)} /> : null}
                </>} />
            ))}
          </Card>
        ) : null}
        {l.request ? (
          <Card title={t('Pays this payment request')} bodyStyle={{ paddingVertical: 0 }}>
            <Line onPress={() => router.push({ pathname: '/pay/request/[id]', params: { id: String(l.request!.id) } })} title={`${l.request.number} · ${l.request.payee}`}
              sub={[`${t('Paid on')} ${fmtDate(l.request.paid_date)}`, l.request.payment_ref, `${l.request.by_name ?? ''} · ${fmtDateTime(l.request.at)}`].filter(Boolean).join('\n')}
              right={<>
                <T weight="700">{sar(l.request.total_h)}</T>
                {l.can_edit ? <Button small kind="plain" label={t('Undo the match')} onPress={() => reasonSheet('Undo this match?', 'Only the link is removed. The payment request stays paid, because the money did leave the bank.', 'Undo the match', 'Match undone', `/api/bank/lines/${l.id}/unmatch-request`)} /> : null}
              </>} />
          </Card>
        ) : null}
        {l.receipts.length ? (
          <Card title={t('Money received from')} bodyStyle={{ paddingVertical: 0 }}>
            {l.receipts.map((x) => (
              <Line key={x.id} title={`${x.number} · ${x.customer_name}`} sub={`${fmtDate(x.receipt_date)}\n${x.by_name} · ${t(x.bank_made ? 'recorded from this line' : 'typed in by hand, then matched')}`}
                right={<>
                  <T weight="700">{sar(x.amount_h)}</T>
                  {l.can_edit ? <Button small kind="plain" label={t('Undo the match')} onPress={() => reasonSheet('Undo this match?', x.bank_made ? 'The receipt recorded from this line is cancelled, and its invoices are open again.' : 'The receipt stays recorded and goes back to the account it had before.', 'Undo the match', 'Match undone', `/api/bank/receipts/${x.id}/undo`)} /> : null}
                </>} />
            ))}
          </Card>
        ) : null}
        {canMatch ? (
          <Card title={t(l.search ? 'Search results' : 'Suggested matches')} bodyStyle={{ gap: space.sm }}>
            <T size="xs" muted>{t('A suggestion is only a suggestion. Nothing is matched until you press “Match”.')}</T>
            <SearchBox value={typed} onChange={setTyped} placeholder={t(out ? 'Search by payment, payment request, supplier, reference or invoice number' : 'Search by customer, invoice number or receipt')} />
            <View style={[os.row, { flexWrap: 'wrap' }]}>
              <Button small kind="plain" icon="search" label={t('Search')} onPress={() => setSearch(typed.trim())} />
              {l.search ? <Button small kind="plain" label={t('Back to suggestions')} onPress={() => { setTyped(''); setSearch(''); }} /> : null}
            </View>
            {l.suggestions.length ? l.suggestions.map((s, i) => {
              const v = sugText(s), [kw, kt] = BK_KIND[s.kind] ?? [s.kind, 'plain'];
              return (
                <View key={i} style={{ gap: 4, paddingVertical: space.sm, borderTopWidth: i ? 1 : 0, borderTopColor: color.line }}>
                  <View style={os.row}><Badge label={t(kw)} tone={kt} /><T weight="700" style={{ flex: 1, textAlign: 'right' }}>{sar(s.amount_h)}</T></View>
                  <T weight="600">{[v.code, t(v.what)].filter(Boolean).join(' · ')}</T>
                  <T size="xs" muted>{[v.who, s.date ? `${fmtDate(s.date)}${v.when ? ` · ${t(v.when)}` : ''}` : '',
                    s.kind === 'DUE' && s.outstanding_h !== s.amount_h ? `${t('of')} ${sar(s.outstanding_h ?? 0)}` : '', (s.kind === 'INVOICE' || s.kind === 'CUSTOMER') && s.open_h !== s.amount_h ? `${t('owed')} ${sar(s.open_h ?? 0)}` : '',
                    s.kind === 'NEEDS_INVOICE' ? t('estimate') : ''].filter(Boolean).join(' · ')}</T>
                  {s.reasons.map((x, j) => <T key={j} size="xs" muted>{t(x)}</T>)}
                  {s.matchable ? <Button small icon="link" label={t('Match')} onPress={() => match(s)} />
                    : s.kind === 'NEEDS_INVOICE' ? <Button small kind="plain" label={t('Record the invoice')} onPress={() => router.push({ pathname: '/pay/due/[id]', params: { id: String(s.occurrence_id) } })} />
                    : <T size="xs" muted>{t(s.why || 'More than is left on this line')}</T>}
                </View>
              );
            }) : <T size="sm" muted>{t(l.search ? 'Nothing found.' : out ? 'No suggestion. Search for the payment, or set the line aside if it is not one of the payments here.' : 'No suggestion. Search for the customer, or book the line in Bank Lines to Book if it is not money from a customer.')}</T>}
          </Card>
        ) : null}
        {undone.length ? (
          <Card title={t('Matches that were undone')} bodyStyle={{ gap: 4 }}>
            {undone.map((m) => <T key={m.id} size="xs" muted>{`${m.occ_code} · ${m.name} · SAR ${sar(m.amount_h)} — ${m.undone_by_name ?? ''} · ${fmtDateTime(m.undone_at!)} · ${m.undo_reason ?? ''}`}</T>)}
          </Card>
        ) : null}
        <View style={[os.row, { flexWrap: 'wrap' }]}>
          {l.can_edit && out && !l.aside_at && l.available_h > 0 && !l.booked_kind ? <Button small kind="plain" icon="archive-outline" label={t(l.matched_h ? 'Set the rest aside' : 'Set it aside')}
            onPress={() => setSheet({ title: t('Set this money aside?'), ok: t('Set aside'), done: 'Set aside',
              intro: `SAR ${sar(l.available_h)} ${t('will be marked as not one of the recurring payments — bank charges, a supplier purchase, a transfer between accounts and the like.')}`,
              fields: [{ name: 'reason', label: t('What it was for'), kind: 'long', required: true }], save: async (v) => { await api('POST', `/api/bank/lines/${l.id}/aside`, { reason: v.reason }); } })} /> : null}
          {l.can_edit && l.aside_at ? <Button small kind="plain" icon="arrow-undo" label={t('Bring back for matching')}
            onPress={() => setSheet({ title: t('Bring this line back for matching?'), intro: t('It will wait to be matched again.'), ok: t('Bring back'), done: 'Brought back', fields: [], save: async () => { await api('POST', `/api/bank/lines/${l.id}/aside`, { restore: true }); } })} /> : null}
          {l.can_void ? <Button small kind="plain" icon="close-circle-outline" label={t('Void this line')}
            onPress={() => reasonSheet('Void this bank line?', 'Use this only for a line that should not be here at all, such as one typed in by mistake. It stays on record as voided.', 'Void##bank line', 'Bank line voided', `/api/bank/lines/${l.id}/void`)} /> : null}
        </View>
        <View style={{ height: space.xl }} />
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg, note) => { setSheet(null); void r.refetch(); Alert.alert(note ?? t(msg)); }} />
    </Screen>
  );
}
