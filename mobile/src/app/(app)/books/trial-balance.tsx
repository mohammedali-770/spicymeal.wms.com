// Trial Balance, native (the website's #/trial-balance): every account's opening, debits, credits and closing balance
// for a period. On a phone each account is one row with its closing balance; the rest is under it.
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { AmtRow, BooksNav, RefreshBooks, ShareCsv } from '@/components/BooksUi';
import { Failed, os } from '@/components/OrdersUi';
import { DateRange, SearchBox } from '@/components/StockUi';
import { Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { accLabel, accName, amt, csvOf, drCr, firstOfMonth, sarNum, TYPE_LABEL, type TrialBalance } from '@/lib/books-core';
import { fmtDate } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

export default function TrialBalanceScreen() {
  const p = useLocalSearchParams<{ from?: string; to?: string }>();
  const { t, lang, user } = useSession();
  const today = user?.today ?? riyadhToday();
  const [from, setFrom] = useState(p.from || firstOfMonth(today));
  const [to, setTo] = useState(p.to || today);
  const [q, setQ] = useState('');
  const qs = new URLSearchParams({ from, to }).toString();
  const r = useQuery({ queryKey: ['books', 'tb', qs], placeholderData: keepPreviousData, queryFn: () => api<TrialBalance>('GET', `/api/gl/trial-balance?${qs}`) });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const d = r.data;
  const rows = d ? d.rows.filter((x) => !q || accLabel(x, lang).toLowerCase().includes(q.toLowerCase())) : [];
  const csv = () => (d ? csvOf([t('Code'), t('Account'), t('Type'), t('Opening debit'), t('Opening credit'), t('Debit'), t('Credit'), t('Closing debit'), t('Closing credit')],
    d.rows.map((x) => { const [od, oc] = drCr(x.opening_h), [cd, cc] = drCr(x.closing_h); return [x.code, accName(x, lang), t(TYPE_LABEL[x.type ?? ''] ?? ''), sarNum(od), sarNum(oc), sarNum(x.debit_h), sarNum(x.credit_h), sarNum(cd), sarNum(cc)]; })) : '');
  return (
    <Screen>
      <TopBar title={t('Trial Balance')} icon="list" onBack={() => (router.canGoBack() ? router.back() : router.replace('/books'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Trial Balance')} sub={`${fmtDate(from)} – ${fmtDate(to)}`} icon="list" />
        <BooksNav except="/books/trial-balance" />
        <View style={[os.row, { flexWrap: 'wrap' }]}><RefreshBooks />{d ? <ShareCsv name={`trial-balance-${from}-${to}`} make={csv} /> : null}</View>
        <DateRange from={from} to={to} onChange={(a, b) => { setFrom(a); setTo(b); }} />
        <SearchBox value={q} onChange={setQ} placeholder={t('Code or account')} />
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : d ? (
          <>
            <Note tone={d.balanced ? 'ok' : 'bad'}>{t(d.balanced ? 'Debits and credits are equal.' : 'Debits and credits are not equal. Bring the books up to date.')}</Note>
            <Card title={`${t('Accounts')} · ${rows.length}`}>
              <AmtRow label="" values={[t('Closing')]} bold />
              {rows.map((x, i) => <AmtRow key={i} acc={x} from={from} to={to} values={[x.closing_h]}
                sub={`${t('Opening')}: ${amt(x.opening_h)} · ${t('Debit')}: ${amt(x.debit_h)} · ${t('Credit')}: ${amt(x.credit_h)}`} />)}
            </Card>
            <Card title={t('Total')}>
              <AmtRow label={t('Opening debit')} values={[d.totals.opening_dr_h]} />
              <AmtRow label={t('Opening credit')} values={[d.totals.opening_cr_h]} />
              <AmtRow label={t('Debit')} values={[d.totals.debit_h]} />
              <AmtRow label={t('Credit')} values={[d.totals.credit_h]} />
              <AmtRow label={t('Closing debit')} values={[d.totals.closing_dr_h]} bold />
              <AmtRow label={t('Closing credit')} values={[d.totals.closing_cr_h]} bold />
            </Card>
            <T size="xs" muted>{`${t('Income and expense accounts start from zero at the beginning of each financial year')} (${fmtDate(d.fy_start)}); ${t('earlier years show as one line in equity.')}`}</T>
            <T size="xs" muted>{t('Debits are positive and credits are in brackets.')}</T>
          </>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
