// One account's statement, native (the website's #/gl-account): balance at the start, every line in the period with
// the running balance, and the balance at the end, for one branch or all. A line opens its whole entry.
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { AmtRow, BooksNav, ShareCsv } from '@/components/BooksUi';
import { Choose } from '@/components/Choose';
import { Line } from '@/components/MaintRegUi';
import { Failed, os } from '@/components/OrdersUi';
import { DateRange } from '@/components/StockUi';
import { Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { accLabel, amt, csvOf, firstOfMonth, GRP_LABEL, sarNum, TYPE_LABEL, type Ledger, type Options } from '@/lib/books-core';
import { fmtDate } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

export default function AccountScreen() {
  const p = useLocalSearchParams<Record<string, string>>();
  const { t, lang, user } = useSession();
  const today = user?.today ?? riyadhToday();
  const [acc, setAcc] = useState(p.account_id ?? '');
  const [from, setFrom] = useState(p.from || firstOfMonth(today));
  const [to, setTo] = useState(p.to || today);
  const [branch, setBranch] = useState(p.branch_id ?? '');
  const o = useQuery({ queryKey: ['books', 'options'], queryFn: () => api<Options>('GET', '/api/gl/options') });
  const accId = acc || String(o.data?.accounts[0]?.id ?? '');
  const qs = new URLSearchParams({ account_id: accId, from, to, branch_id: branch, party: p.party ?? '' }).toString();
  const r = useQuery({ queryKey: ['books', 'account', qs], enabled: !!accId, placeholderData: keepPreviousData, queryFn: () => api<Ledger>('GET', `/api/gl/account?${qs}`) });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const d = r.data;
  const csv = () => (d ? csvOf([t('Date'), t('Reference'), t('What'), t('Supplier or customer'), t('Branch'), t('Debit'), t('Credit'), t('Balance')],
    [['', '', t('Balance at the start'), '', '', '', '', sarNum(d.opening_h)], ...d.rows.map((x) => [x.d, x.ref ?? '', x.memo ?? '', x.party_name ?? '', x.branch_name ?? '', x.amount_h > 0 ? sarNum(x.amount_h) : '', x.amount_h < 0 ? sarNum(-x.amount_h) : '', sarNum(x.balance_h)])]) : '');
  const a = d?.account;
  return (
    <Screen>
      <TopBar title={t('Account statement')} icon="reader" onBack={() => (router.canGoBack() ? router.back() : router.replace('/books/trial-balance'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={a ? accLabel(a, lang) : t('Account statement')} sub={a ? [t(TYPE_LABEL[a.type ?? ''] ?? ''), t(GRP_LABEL[a.grp ?? ''] ?? ''), `${fmtDate(from)} – ${fmtDate(to)}`].filter(Boolean).join(' · ') : undefined} icon="reader" />
        <BooksNav except="" />
        {d && a ? <View style={os.row}><ShareCsv name={`account-${a.code}-${from}-${to}`} make={csv} /></View> : null}
        <Choose label={t('Account')} value={accId} onChange={setAcc} options={(o.data?.accounts ?? []).filter((x) => x.active || String(x.id) === accId).map((x) => ({ value: String(x.id), label: accLabel(x, lang) }))} />
        <DateRange from={from} to={to} onChange={(x, y) => { setFrom(x); setTo(y); }} />
        <Choose label={t('Branch')} value={branch} onChange={setBranch} options={[{ value: '', label: t('All branches') }, { value: 'none', label: t('Head office and not by branch') }, ...(o.data?.branches ?? []).map((b) => ({ value: String(b.id), label: b.branch_name }))]} />
        {r.isPending && accId ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : d ? (
          <>
            <Card>
              <AmtRow label={t('Balance at the start')} values={[d.opening_h]} bold />
              {d.rows.length ? d.rows.map((x, i) => (
                <Line key={i} onPress={() => router.push({ pathname: '/books/entry/[id]', params: { id: String(x.entry_id) } })}
                  title={x.memo || x.ref || '—'} sub={[`${fmtDate(x.d)}${x.ref ? ` · ${x.ref}` : ''}`, x.party_name, x.line_memo, [x.branch_name, x.cc_code].filter(Boolean).join(' ')].filter(Boolean).join('\n')}
                  right={<><T weight="700" color={x.amount_h < 0 ? color.bad : undefined}>{`${x.amount_h > 0 ? t('Dr') : t('Cr')} ${amt(Math.abs(x.amount_h))}`}</T><T size="xs" muted>{amt(x.balance_h)}</T></>} />
              )) : <T size="sm" muted>{t('No entries in this period.')}</T>}
              <AmtRow label={t('Debit')} values={[d.totals.debit_h]} />
              <AmtRow label={t('Credit')} values={[d.totals.credit_h]} />
              <AmtRow label={t('Balance at the end')} values={[d.closing_h]} bold />
            </Card>
            {d.more ? <Note tone="warn">{t('Only the first 5,000 lines are shown. Choose a shorter period.')}</Note> : null}
            <T size="xs" muted>{`${t('Debits are positive and credits are in brackets.')} ${t('Tap a line to see the whole entry and the record it came from.')}`}</T>
          </>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
