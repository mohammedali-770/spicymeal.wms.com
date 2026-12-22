// Balance Sheet, native (the website's #/balance-sheet): what the company owns and owes on a date, with an optional
// second date to compare. Every account opens its statement.
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { AmtRow, BooksNav, RefreshBooks, ShareCsv } from '@/components/BooksUi';
import { DateTimeField } from '@/components/DateTimeField';
import { Failed, os } from '@/components/OrdersUi';
import { Button, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { accName, csvOf, firstOfMonth, sarNum, type BalanceSheet } from '@/lib/books-core';
import { fmtDate } from '@/lib/format';
import { sar } from '@/lib/me-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

export default function BalanceSheetScreen() {
  const p = useLocalSearchParams<{ date?: string; compare_date?: string }>();
  const { t, lang } = useSession();
  const [date, setDate] = useState(p.date ?? '');
  const [cmp, setCmp] = useState(p.compare_date ?? '');
  const qs = new URLSearchParams({ date, compare_date: cmp }).toString();
  const r = useQuery({ queryKey: ['books', 'bs', qs], placeholderData: keepPreviousData, queryFn: () => api<BalanceSheet>('GET', `/api/gl/balance-sheet?${qs}`) });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const d = r.data;
  const d0 = d?.dates[0] ?? date;
  const csv = () => {
    if (!d) return '';
    const rows = d.sections.flatMap((s) => [...s.rows.map((x) => [t(s.label), x.code, accName(x, lang), ...x.values.map(sarNum)]), [t(s.label), '', `${t('Total')} ${t(s.label)}`, ...s.totals.map(sarNum)]]);
    rows.push(['', '', t('Total assets'), ...d.totals.assets_h.map(sarNum)], ['', '', t('Total liabilities'), ...d.totals.liabilities_h.map(sarNum)], ['', '', t('Total equity'), ...d.totals.equity_h.map(sarNum)]);
    return csvOf([t('Section'), t('Code'), t('Account'), ...d.dates.map((x) => `SAR ${x}`)], rows);
  };
  const sec = (side: string) => (d ? d.sections.filter((s) => s.side === side).map((s) => (
    <Card key={s.key} title={t(s.label)}>
      {s.rows.length ? s.rows.map((x, i) => <AmtRow key={i} acc={x} from={firstOfMonth(d0)} to={d0} values={x.values} sub={x.virtual ? t('(worked out)') : undefined} />) : <T size="sm" muted>{t('Nothing')}</T>}
      <AmtRow label={`${t('Total')} ${t(s.label)}`} values={s.totals} bold />
    </Card>
  )) : null);
  return (
    <Screen>
      <TopBar title={t('Balance Sheet')} icon="document-text" onBack={() => (router.canGoBack() ? router.back() : router.replace('/books'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Balance Sheet')} sub={d0 ? `${t('What the company owns and owes on')} ${fmtDate(d0)}` : undefined} icon="document-text" />
        <BooksNav except="/books/balance-sheet" />
        <View style={[os.row, { flexWrap: 'wrap' }]}><RefreshBooks />{d ? <ShareCsv name={`balance-sheet-${d0}`} make={csv} /> : null}</View>
        <View style={[os.row, { flexWrap: 'wrap' }]}>
          <T size="sm" weight="500" color={color.ink2}>{t('On')}</T>
          <DateTimeField mode="date" label={t('On')} value={d0} onChange={(v) => v && setDate(v)} />
          <T size="sm" weight="500" color={color.ink2}>{t('Compare with')}</T>
          <DateTimeField mode="date" label={t('Compare with')} value={cmp} onChange={setCmp} />
          {cmp ? <Button small kind="plain" icon="close" label={t('Clear')} onPress={() => setCmp('')} /> : null}
        </View>
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : d ? (
          <>
            {d.totals.difference_h.some((v) => v) ? <Note tone="bad">{`${t('The balance sheet does not balance by')} ${sar(Math.abs(d.totals.difference_h[0]))}. ${t('Bring the books up to date; if it stays, tell the system administrator.')}`}</Note> : null}
            {d.dates.length > 1 ? <AmtRow label="" values={d.dates.map((x) => fmtDate(x))} bold /> : null}
            {sec('A')}
            <Card><AmtRow label={t('Total assets')} values={d.totals.assets_h} bold /></Card>
            {sec('L')}
            <Card><AmtRow label={t('Total liabilities')} values={d.totals.liabilities_h} bold /></Card>
            {sec('E')}
            <Card><AmtRow label={t('Total liabilities and equity')} values={d.totals.liabilities_h.map((v, i) => v + d.totals.equity_h[i])} bold /></Card>
            <T size="xs" muted>{`${t('The financial year starts on')} ${fmtDate(d.fy_start)}. ${t('Profit of earlier years is carried into equity by itself: there is no year-end closing entry to make.')}`}</T>
          </>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
