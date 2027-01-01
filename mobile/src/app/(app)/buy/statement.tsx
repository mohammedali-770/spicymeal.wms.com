// "Supplier Statement Check" (the website's #/statement-check): paste the lines of a statement a supplier sent and
// compare them with what the system has. Nothing is saved.
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { StBadge } from '@/components/BuyUi';
import { Choose } from '@/components/Choose';
import { os } from '@/components/OrdersUi';
import { DateRange, Stat, Stats, Toggle } from '@/components/StockUi';
import { Button, Card, Field, Note, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { lastMonth, parseStatement, stProblems, type StResult } from '@/lib/buy-core';
import { fmtDate } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import { sar } from '@/lib/stock-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

export default function StatementCheck() {
  const { t, user } = useSession();
  const today = user?.today ?? riyadhToday();
  const sups = useQuery({ queryKey: ['finance-suppliers'], queryFn: () => api<{ id: number; supplier_name: string; active: number }[]>('GET', '/api/finance/suppliers'), staleTime: 10 * 60e3 });
  const m = lastMonth(today);
  const [sup, setSup] = useState('');
  const [from, setFrom] = useState(m.from);
  const [to, setTo] = useState(m.to);
  const [text, setText] = useState('');
  const [vat, setVat] = useState(true);
  const [busy, setBusy] = useState(false);
  const [r, setR] = useState<StResult | null>(null);

  const compare = async () => {
    const { lines, bad } = parseStatement(text);
    if (bad.length) return Alert.alert(t('Could not read this line: {line}', { line: bad[0] }));
    if (!lines.length) return Alert.alert(t('Enter at least one line from the statement'));
    setBusy(true);
    try { setR(await api<StResult>('POST', '/api/finance/statement-check', { supplier_id: sup, from, to, includes_vat: vat, lines })); }
    catch (e) { Alert.alert(t('Not saved'), t((e as Error).message)); } finally { setBusy(false); }
  };
  const pay = (x: { paid?: boolean; request_number?: string | null }) => (x.paid ? t('Paid') : x.request_number ? x.request_number : t('Not paid'));

  return (
    <Screen>
      <TopBar title={t('Supplier Statement Check')} icon="document-text" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 60 }]} keyboardShouldPersistTaps="handled">
          <T muted>{t('Compare a statement a supplier sent you with what the system has')}</T>
          <Card>
            <Choose label={t('Supplier')} required value={sup} onChange={setSup} placeholder={t('Select supplier')}
              options={(sups.data ?? []).filter((x) => x.active !== 0).map((x) => ({ value: String(x.id), label: x.supplier_name }))} />
            <DateRange from={from} to={to} onChange={(a, b) => { setFrom(a); setTo(b > today ? today : b); }} />
            <Field label={t('Statement lines — one per row: invoice number or date, amount')} value={text} onChangeText={setText} multiline
              placeholder={'INV-1001, 1150.00\nINV-1002, 2300.00\n05/12/2026, 480.00'} autoCapitalize="none" autoCorrect={false} style={{ minHeight: 130, textAlignVertical: 'top', writingDirection: 'ltr' }} />
            <Toggle on={vat} onChange={setVat} label={t('The statement amounts include VAT')} />
            <T size="xs" muted>{t('You can paste two columns straight from Excel. Nothing is saved — this only compares.')}</T>
            <Button label={t('Compare')} icon="git-compare-outline" onPress={() => { void compare(); }} busy={busy} disabled={!sup || !text.trim()} />
          </Card>
          {r ? (<>
            <Note tone={r.clean ? 'ok' : 'bad'}>{(r.clean ? t('The statement agrees with our records.') : t('{n} line(s) need a look', { n: stProblems(r) })) + ' · ' + r.supplier.supplier_name + ' · ' + fmtDate(r.from) + ' – ' + fmtDate(r.to)}</Note>
            <Stats>
              <Stat value={sar(r.totals.statement_h)} label={t('Statement total (SAR)')} />
              <Stat value={sar(r.totals.ours_h)} label={t('Our records (SAR)')} />
              <Stat value={sar(r.totals.statement_h - r.totals.ours_h)} label={t('Difference (SAR)')} hot={r.totals.statement_h !== r.totals.ours_h} />
              <Stat value={sar(r.totals.unpaid_h)} label={t('We still owe, by our records (SAR)')} />
            </Stats>
            <Card title={t('Statement lines')}>
              {r.lines.map((l, k) => (
                <View key={k} style={{ gap: 3, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: color.line }}>
                  <View style={os.row}><T weight="700" style={{ flex: 1 }}>{l.invoice_no || (l.statement_date ? fmtDate(l.statement_date) : '')}</T><StBadge result={l.result} /></View>
                  <T size="sm">{[t('Statement {v}', { v: sar(l.statement_h) }), t('Ours {v}', { v: sar(l.ours_h) }), l.diff_h ? t('Difference {v}', { v: sar(l.diff_h) }) : null].filter(Boolean).join(' · ')}</T>
                  {l.ref ? <T size="xs" muted>{[l.ref, l.date ? fmtDate(l.date) : null, pay(l)].filter(Boolean).join(' · ')}</T> : null}
                </View>
              ))}
            </Card>
            {r.missing.length ? (
              <Card title={t('In our records, not on the statement')}>
                {r.missing.map((x, k) => (
                  <View key={k} style={{ gap: 3, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: color.line }}>
                    <View style={os.row}><T weight="700" style={{ flex: 1 }}>{x.invoice_no ?? '—'}</T><T weight="700">{sar(x.amount_h)}</T></View>
                    <View style={os.row}><T size="xs" muted style={{ flex: 1 }}>{[fmtDate(x.date), x.ref, pay(x)].join(' · ')}</T><StBadge result={x.result} /></View>
                  </View>
                ))}
              </Card>
            ) : null}
            {r.payments.length ? (
              <Card title={t('Payments we made in these dates')} right={<T size="sm" muted>{'SAR ' + sar(r.totals.paid_h)}</T>}>
                {r.payments.map((x, k) => (
                  <View key={k} style={[os.row, { paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: color.line }]}>
                    <T size="sm" style={{ flex: 1 }}>{[fmtDate(x.paid_date), x.number, x.payment_ref].filter(Boolean).join(' · ')}</T>
                    <T weight="700">{sar(x.total_h)}</T>
                  </View>
                ))}
              </Card>
            ) : null}
            <T size="xs" muted>{(r.includes_vat ? t('Our amounts are shown with {n}% VAT added to compare like with like.', { n: r.vat_rate_bp / 100 }) : t('Amounts are compared before VAT.')) + ' ' + t('Differences of up to SAR 0.10 count as agreeing.') + ' ' + t('A line without an invoice number is matched by its amount, to one of our records within 3 days of its date.')}</T>
          </>) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}
