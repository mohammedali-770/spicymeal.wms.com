// Bank Lines to Book, native (the website's #/bank-book): bank lines that are not a recurring payment (charges, money
// received, transfers, supplier payments). Each is booked to an account or a paid payment request, or left out with a
// reason; rules book matching lines by themselves; recent bookings can be undone.
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { LedgerNav } from '@/components/BooksUi';
import { Choose } from '@/components/Choose';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Line } from '@/components/MaintRegUi';
import { Failed, os } from '@/components/OrdersUi';
import { Badge, Button, Card, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { accLabel, amt, bookable, canBook, RULE_DIR, type BankBook, type Options } from '@/lib/books-core';
import { fmtDate } from '@/lib/format';
import { sar } from '@/lib/me-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function BankBookScreen() {
  const { t, lang, user } = useSession();
  const can = canBook(user?.role);
  const r = useQuery({ queryKey: ['books', 'bank-book'], queryFn: () => api<BankBook>('GET', '/api/gl/bank') });
  const o = useQuery({ queryKey: ['books', 'options'], queryFn: () => api<Options>('GET', '/api/gl/options') });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const [pick, setPick] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(0);
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const d = r.data;
  const accounts = (o.data?.accounts ?? []).filter((a) => a.active && bookable(a)).map((a) => ({ value: `A${a.id}`, label: accLabel(a, lang) }));
  const send = async (lineId: number, body: object) => {
    setBusy(lineId);
    try { await api('POST', `/api/gl/bank/${lineId}/book`, body); setPick((p) => ({ ...p, [lineId]: '' })); await r.refetch(); Alert.alert(t('Booked')); }
    catch (e) { Alert.alert(t('Something went wrong'), e instanceof Error ? t(e.message) : String(e)); }
    finally { setBusy(0); }
  };
  const book = (lineId: number) => {
    const v = pick[lineId];
    if (!v) return Alert.alert(t('Choose where to book the line'));
    if (v === 'I') return setSheet({ title: t('Leave this line out of the books?'), ok: t('Leave out'), done: 'Booked', fields: [{ name: 'note', label: t('Reason (required)'), kind: 'long', required: true }],
      save: async (x) => { await api('POST', `/api/gl/bank/${lineId}/book`, { kind: 'IGNORE', note: x.note }); } });
    void send(lineId, v[0] === 'A' ? { kind: 'ACCOUNT', account_id: v.slice(1) } : { kind: 'REQUEST', pr_id: v.slice(1) });
  };
  const unbook = async (lineId: number) => {
    setBusy(lineId);
    try { await api('POST', `/api/gl/bank/${lineId}/unbook`); await r.refetch(); Alert.alert(t('Taken back out of the books')); }
    catch (e) { Alert.alert(t('Something went wrong'), e instanceof Error ? t(e.message) : String(e)); }
    finally { setBusy(0); }
  };
  const ruleForm = (x: BankBook['rules'][number] | null) => setSheet({
    title: t(x ? 'Change rule' : 'New rule'), ok: t('Save'), done: 'Rule saved',
    fields: [{ name: 'contains', label: t('Description contains'), required: true, value: x?.contains ?? '' },
      { name: 'direction', label: t('Direction'), kind: 'choose', value: x?.direction ?? 'ANY', options: Object.entries(RULE_DIR).map(([k, l]) => ({ value: k, label: t(l) })) },
      { name: 'account_id', label: t('Book to'), kind: 'choose', required: true, value: x ? String(x.account_id) : '', options: accounts.map((a) => ({ value: a.value.slice(1), label: a.label })) },
      ...(x ? [{ name: 'active', label: t('In use'), kind: 'choose' as const, value: x.active ? '1' : '0', options: [{ value: '1', label: t('Yes') }, { value: '0', label: t('No') }] }] : [])],
    save: async (v) => {
      const res = await api<{ booked?: number }>(x ? 'PUT' : 'POST', x ? `/api/gl/bank-rules/${x.id}` : '/api/gl/bank-rules', { ...v, active: v.active === undefined ? true : v.active === '1' });
      return res.booked ? t('Rule saved: {n} line(s) booked', { n: res.booked }) : undefined;
    },
  });
  return (
    <Screen>
      <TopBar title={t('Bank Lines to Book')} icon="checkmark-done" onBack={() => (router.canGoBack() ? router.back() : router.replace('/books'))} />
      <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Bank Lines to Book')} sub={t('Bank lines that are not a recurring payment: bank charges, money received, transfers, supplier payments')} icon="checkmark-done" />
        <LedgerNav except="/books/bank-book" />
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : d ? (
          <>
            <Card title={`${t('Waiting##to book')} · ${d.lines.length}`} bodyStyle={{ gap: space.md }}>
              {d.lines.length ? d.lines.map((l) => (
                <View key={l.id} style={{ gap: 6, paddingBottom: space.md, borderBottomWidth: 1, borderBottomColor: color.line }}>
                  <View style={os.row}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <T weight="600">{l.description}</T>
                      <T size="xs" muted>{[`${fmtDate(l.txn_date)} · ${l.account_name}`, l.reference,
                        l.full_h && l.full_h > l.amount_h ? `${t('What is left after matching. Whole line (SAR)')}: ${sar(l.full_h)}` : null].filter(Boolean).join('\n')}</T>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <T weight="700" color={l.direction === 'CREDIT' ? color.ok : color.bad}>{`${l.direction === 'CREDIT' ? '+' : '−'}${sar(l.amount_h)}`}</T>
                      <T size="xs" muted>{t(l.direction === 'CREDIT' ? 'Money in' : 'Money out')}</T>
                    </View>
                  </View>
                  {can ? (
                    <>
                      <Choose label={t('Book to')} value={pick[l.id] ?? ''} onChange={(v) => setPick((p) => ({ ...p, [l.id]: v }))} placeholder={t('Choose…')}
                        options={[...accounts, ...(l.direction === 'DEBIT' ? d.requests.map((p) => ({ value: `R${p.id}`, label: `${t('Payment request')} ${p.number} · ${p.pay_supplier_name ?? ''} · ${sar(p.total_h)}` })) : []),
                          { value: 'I', label: t('Leave out of the books…') }]} />
                      <Button small icon="checkmark" busy={busy === l.id} label={t('Book')} onPress={() => book(l.id)} />
                    </>
                  ) : null}
                </View>
              )) : <T size="sm" muted>{t('Every bank line is in the books.')}</T>}
            </Card>
            <Card title={t('Rules')} right={can ? <Button small kind="plain" icon="add" label={t('New rule')} onPress={() => ruleForm(null)} /> : null} bodyStyle={{ gap: space.sm }}>
              <T size="sm" muted>{t('A rule books every new bank line whose description contains its words, by itself (lines in closed months are left for you).')}</T>
              {d.rules.length ? d.rules.map((x) => (
                <Line key={x.id} dim={!x.active} onPress={can ? () => ruleForm(x) : undefined} title={`“${x.contains}”`}
                  sub={`${t(RULE_DIR[x.direction] ?? x.direction)} → ${accLabel({ code: x.acc_code, name_en: x.name_en, name_ar: x.name_ar }, lang)}`}
                  right={x.active ? null : <Badge label={t('Switched off')} tone="plain" />} />
              )) : <T size="sm" muted>{t('No rules yet.')}</T>}
            </Card>
            <Card title={t('Booked recently')} bodyStyle={{ gap: space.sm }}>
              {d.booked.length ? d.booked.map((b) => (
                <Line key={b.line_id} title={b.description}
                  sub={[fmtDate(b.txn_date), b.kind === 'ACCOUNT' ? accLabel({ code: b.acc_code ?? '', name_en: b.name_en ?? '', name_ar: b.name_ar }, lang) : b.kind === 'REQUEST' ? `${t('Payment request')} ${b.pr_number ?? ''}` : `${t('Left out')}: ${b.note ?? ''}`,
                    b.rule_id ? t('Rule') : b.by_name].filter(Boolean).join('\n')}
                  right={<>
                    <T weight="700">{amt(b.direction === 'DEBIT' ? -b.amount_h : b.amount_h)}</T>
                    {can ? <Button small kind="plain" icon="arrow-undo-outline" busy={busy === b.line_id} label={t('Undo')} onPress={() => { void unbook(b.line_id); }} /> : null}
                  </>} />
              )) : <T size="sm" muted>{t('Nothing booked yet.')}</T>}
            </Card>
            <T size="xs" muted>{t('Lines matched to recurring payments on the Bank Statement screen are already in the books and do not show here.')}</T>
          </>
        ) : null}
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg, warn) => { setSheet(null); void r.refetch(); Alert.alert(t(msg), warn); }} />
    </Screen>
  );
}
