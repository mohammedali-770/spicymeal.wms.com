// Bank reconciliation, native (the website's BankReconcile): one month of one account — what the statement shows,
// what is matched or set aside, what is still to match, and payments recorded here that are not on a statement.
// The CFO closes the month (locking it) and reopens it with a reason.
import Ionicons from '@expo/vector-icons/Ionicons';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { BankNav } from '@/components/BankUi';
import { Choose } from '@/components/Choose';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Line } from '@/components/MaintRegUi';
import { Failed, os } from '@/components/OrdersUi';
import { Stat, Stats } from '@/components/StockUi';
import { Button, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import type { Recon } from '@/lib/bank-core';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { monthName, nextMonth, prevMonth, sar } from '@/lib/me-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function BankReconcile() {
  const p = useLocalSearchParams<{ account_id?: string; month?: string }>();
  const { t, lang } = useSession();
  const [acc, setAcc] = useState(p.account_id ?? '');
  const [month, setMonth] = useState(p.month ?? '');
  const r = useQuery({ queryKey: ['bank', 'recon', acc, month], placeholderData: keepPreviousData, queryFn: () => api<Recon>('GET', `/api/bank/reconciliation?account_id=${acc}&month=${month}`) });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const d = r.data, m = d?.month ?? month, thisMonth = d?.today.slice(0, 7) ?? '';
  const top = <TopBar title={t('Bank Reconciliation')} icon="checkmark-done" onBack={() => (router.canGoBack() ? router.back() : router.replace('/bank'))} />;
  if (d && !d.account) return <Screen>{top}<ScrollView contentContainerStyle={os.wrap}><BankNav except="/bank/reconcile" /><Note tone="warn">{t('No bank account has been added yet.')}</Note></ScrollView></Screen>;
  const f = d?.figures, c = d?.closing;
  const post = (path: string, body: object) => api('POST', path, { account_id: d!.account!.id, month: d!.month, ...body });
  const close = () => setSheet({ title: t('Close this month?'), ok: t('Close the month'), done: 'Month closed', fields: [],
    intro: `${d!.not_at_bank.length ? `${t('{n} payment(s) recorded in this month are not on a statement. You can still close.', { n: d!.not_at_bank.length })}\n\n` : ''}${t('After closing, no line of this month can be matched, set aside, voided or added until you reopen it.')}`,
    save: async () => { await post('/api/bank/reconciliation/close', {}); } });
  const reopen = () => setSheet({ title: t('Reopen this month?'), intro: t('The month can then be changed again, and must be closed again afterwards.'), ok: t('Reopen'), danger: true, done: 'Month reopened',
    fields: [{ name: 'reason', label: t('Reason'), kind: 'long', required: true }], save: async (v) => { await post('/api/bank/reconciliation/reopen', { reason: v.reason }); } });
  return (
    <Screen>
      {top}
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Bank Reconciliation')} sub={d?.account ? `${d.account.name} · ${monthName(m, lang)}` : ''} icon="checkmark-done" />
        <BankNav except="/bank/reconcile" />
        {d && d.accounts.length > 1 ? <Choose label={t('Bank account')} value={String(d.account?.id ?? '')} onChange={setAcc} options={d.accounts.map((a) => ({ value: String(a.id), label: a.name }))} /> : null}
        {m ? (
          <View style={os.row}>
            <Pressable onPress={() => setMonth(prevMonth(m))} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('Previous month')}>
              <Ionicons name={lang === 'ar' ? 'chevron-forward' : 'chevron-back'} size={22} color={color.ink2} />
            </Pressable>
            <T weight="700" style={{ flex: 1, textAlign: 'center' }}>{monthName(m, lang)}</T>
            <Pressable disabled={m >= thisMonth} onPress={() => setMonth(nextMonth(m))} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('Next month')} style={{ opacity: m >= thisMonth ? 0.3 : 1 }}>
              <Ionicons name={lang === 'ar' ? 'chevron-back' : 'chevron-forward'} size={22} color={color.ink2} />
            </Pressable>
          </View>
        ) : null}
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : f && d ? (
          <>
            {c ? <Note tone="ok">{`${t('This month is closed.')} ${c.by_name} · ${fmtDateTime(c.closed_at)}${c.note ? ` · ${c.note}` : ''}`}</Note> : null}
            <Stats>
              <Stat value={sar(f.debit_h)} label={`${t('Money out on the statement (SAR)')} · ${f.debit_count}`} />
              <Stat value={sar(f.matched_h)} label={t('Matched to payments (SAR)')} />
              <Stat value={sar(f.aside_h)} label={t('Set aside (SAR)')} />
              <Stat value={sar(f.open_h)} label={`${t('Still to match')} · ${f.open_count}`} hot={f.open_count > 0} />
              <Stat value={sar(d.not_at_bank_h)} label={`${t('Recorded as paid, not on a statement')} · ${d.not_at_bank.length}`} hot={d.not_at_bank.length > 0} />
            </Stats>
            {!f.line_count ? <Note tone="warn">{t('No bank lines in this month. Import the statement first.')}</Note> : null}
            {d.can_close || d.can_reopen ? (
              <Card bodyStyle={{ gap: space.sm }}>
                <T size="sm" muted>{t(d.can_close ? 'Every line of the month is matched or set aside. Closing locks the month so nothing in it can be changed.' : 'Reopen the month to change anything in it.')}</T>
                {d.can_close ? <Button icon="lock-closed" label={t('Close the month')} onPress={close} /> : <Button kind="plain" icon="lock-open" label={t('Reopen the month')} onPress={reopen} />}
              </Card>
            ) : !c && f.line_count ? <T size="xs" muted>{t(f.open_count ? 'The month can be closed once every line is matched or set aside.' : !d.month_over ? 'The month can be closed after it has ended.' : 'The CFO closes the month.')}</T> : null}
            <Card title={t('On the statement, still to match')} bodyStyle={{ paddingVertical: d.open.length ? 0 : undefined }}>
              {d.open.length ? d.open.map((l) => (
                <Line key={l.id} onPress={() => router.push({ pathname: '/bank/line/[id]', params: { id: String(l.id) } })} title={l.description.slice(0, 90)}
                  sub={`${l.code} · ${fmtDate(l.txn_date)}${l.reference ? ` · ${l.reference}` : ''}`} right={<T weight="700">{sar(l.available_h)}</T>} />
              )) : <T size="sm" muted>{t('Nothing. Every line of this month is matched or set aside.')}</T>}
            </Card>
            <Card title={t('Recorded as paid, not on a statement')} bodyStyle={{ paddingVertical: d.not_at_bank.length ? 0 : undefined }}>
              <T size="xs" muted style={{ paddingTop: space.sm }}>{t('Payments dated in this month that no bank line has been matched to. Cash payments are left out.')}</T>
              {d.not_at_bank.length ? d.not_at_bank.map((x) => (
                <Line key={`${x.occurrence_id}-${x.code}-${x.paid_date}`} onPress={() => router.push({ pathname: '/pay/due/[id]', params: { id: String(x.occurrence_id) } })} title={`${x.code} · ${x.name}`}
                  sub={[x.payee, `${t('Paid on')} ${fmtDate(x.paid_date)}${x.reference ? ` · ${x.reference}` : ''}`].filter(Boolean).join('\n')} right={<T weight="700">{sar(x.amount_h)}</T>} />
              )) : <T size="sm" muted>{t('Nothing. Every payment recorded in this month is matched to a bank line.')}</T>}
            </Card>
            {d.history.length ? (
              <Card title={t('Months closed before')} bodyStyle={{ gap: 4 }}>
                {d.history.map((h) => (
                  <Pressable key={`${h.month}-${h.closed_at}`} onPress={() => setMonth(h.month)}>
                    <T size="sm"><T size="sm" color={color.accent}>{monthName(h.month, lang)}</T>{` — ${h.by_name} · ${fmtDateTime(h.closed_at)}${h.reopened_at ? ` · ${t('reopened')} ${h.reopened_by_name ?? ''} · ${fmtDateTime(h.reopened_at)} · ${h.reopen_reason ?? ''}` : ''}`}</T>
                  </Pressable>
                ))}
              </Card>
            ) : null}
          </>
        ) : null}
        <View style={{ height: space.xl }} />
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void r.refetch(); Alert.alert(t(msg)); }} />
    </Screen>
  );
}
