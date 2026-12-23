// Profit & Loss, native (the website's #/profit-loss): a period in one column, month by month or branch by branch,
// optionally next to the period before or the same period last year, for one branch or all.
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { AmtRow, BooksNav, RefreshBooks, SalesNote, ShareCsv } from '@/components/BooksUi';
import { Choose } from '@/components/Choose';
import { Failed, os } from '@/components/OrdersUi';
import { DateRange } from '@/components/StockUi';
import { Button, Card, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { accName, csvOf, firstOfMonth, pct, PL_ORDER, sarNum, type Options, type ProfitLoss } from '@/lib/books-core';
import { fmtDate } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import { monthName } from '@/lib/me-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

export default function ProfitLossScreen() {
  const p = useLocalSearchParams<Record<string, string>>();
  const { t, lang, user } = useSession();
  const today = user?.today ?? riyadhToday();
  const [from, setFrom] = useState(p.from || firstOfMonth(today));
  const [to, setTo] = useState(p.to || today);
  const [by, setBy] = useState(p.by ?? '');
  const [compare, setCompare] = useState(p.compare ?? '');
  const [branch, setBranch] = useState(p.branch_id ?? '');
  const qs = new URLSearchParams({ from, to, by, compare: by ? '' : compare, branch_id: branch }).toString();
  const r = useQuery({ queryKey: ['books', 'pl', qs], placeholderData: keepPreviousData, queryFn: () => api<ProfitLoss>('GET', `/api/gl/profit-loss?${qs}`) });
  const o = useQuery({ queryKey: ['books', 'options'], queryFn: () => api<Options>('GET', '/api/gl/options') });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const d = r.data;
  const colName = (c: ProfitLoss['columns'][number]) => (c.key === 'none' ? t(c.label) : d?.by === 'month' ? monthName(c.key, lang) : d?.by === 'branch' ? c.label : `${fmtDate(c.from)} – ${fmtDate(c.to)}`);
  const csv = () => (d ? csvOf([t('Section'), t('Code'), t('Account'), ...d.columns.map(colName)], PL_ORDER.flatMap((x) => {
    if ('line' in x) return [['', '', t(x.label), ...d.lines[x.line].map(sarNum)]];
    const s = d.sections.find((y) => y.key === x.sec);
    return s ? [...s.rows.map((y) => [t(s.label), y.code, accName(y, lang), ...y.values.map(sarNum)]), [t(s.label), '', `${t('Total')} ${t(s.label)}`, ...s.totals.map(sarNum)]] : [];
  })) : '');
  return (
    <Screen>
      <TopBar title={t('Profit & Loss')} icon="bar-chart" onBack={() => (router.canGoBack() ? router.back() : router.replace('/books'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Profit & Loss')} sub={`${fmtDate(from)} – ${fmtDate(to)}`} icon="bar-chart" />
        <BooksNav except="/books/profit-loss" />
        <View style={[os.row, { flexWrap: 'wrap' }]}><RefreshBooks />{d ? <ShareCsv name={`profit-loss-${from}-${to}`} make={csv} /> : null}</View>
        <DateRange from={from} to={to} onChange={(a, b) => { setFrom(a); setTo(b); }} />
        <Choose label={t('Show')} value={by} onChange={setBy} options={[{ value: '', label: t('One column') }, { value: 'month', label: t('Month by month') }, { value: 'branch', label: t('Branch by branch') }]} />
        {by ? null : <Choose label={t('Compare with')} value={compare} onChange={setCompare} options={[{ value: '', label: t('Nothing') }, { value: 'previous', label: t('The period before') }, { value: 'last_year', label: t('The same period last year') }]} />}
        <Choose label={t('Branch')} value={branch} onChange={setBranch} options={[{ value: '', label: t('All branches') }, { value: 'none', label: t('Head office and not by branch') }, ...(o.data?.branches ?? []).map((b) => ({ value: String(b.id), label: b.branch_name }))]} />
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : d ? (() => {
          const n = d.columns.length, single = !d.by;
          const showPct = single && n === 1 && d.sales_link;
          const sales = d.sections.find((s) => s.key === 'SALES')?.totals ?? [];
          const two = n === 2 && single;
          // month by month or branch by branch: one card per column, the subtotals only, each opening that column
          if (!single) {
            return (
              <>
                <SalesNote on={d.sales_link} />
                {d.columns.map((c, i) => (
                  <Card key={c.key} title={colName(c)}>
                    {PL_ORDER.map((x) => ('line' in x ? <AmtRow key={x.line} label={t(x.label)} values={[d.lines[x.line][i]]} bold={x.line === 'net_profit'} /> : null))}
                    <Button small kind="plain" icon="open-outline" label={t('Open its Profit & Loss')} onPress={() => router.push({ pathname: '/books/profit-loss', params: { from: c.from, to: c.to, branch_id: d.by === 'branch' ? String(c.branch_id ?? '') : branch } })} />
                  </Card>
                ))}
              </>
            );
          }
          const vals = (v: number[]) => [...v.flatMap((x, i) => (showPct ? [x, pct(x, sales[i])] : [x])), ...(two ? [v[0] - v[1]] : [])];
          return (
            <>
              <SalesNote on={d.sales_link} />
              {two ? <AmtRow label="" values={[...d.columns.map(colName), t('Difference')]} bold /> : null}
              {PL_ORDER.map((x) => {
                if ('line' in x) return <Card key={x.line}><AmtRow label={t(x.label)} values={vals(d.lines[x.line])} bold /></Card>;
                const s = d.sections.find((y) => y.key === x.sec);
                if (!s || (!s.rows.length && !['SALES', 'COGS', 'OPEX'].includes(s.key))) return null;
                return (
                  <Card key={s.key} title={t(s.label)}>
                    {s.rows.length ? s.rows.map((y, i) => <AmtRow key={i} acc={y} from={from} to={to} values={vals(y.values)} />) : <T size="sm" muted>{t('Nothing')}</T>}
                    <AmtRow label={`${t('Total')} ${t(s.label)}`} values={vals(s.totals)} bold />
                  </Card>
                );
              })}
              <T size="xs" muted>{`${t("Every amount opens the account's statement for the period.")} ${t("The cost of food is booked when the warehouse accepts a branch's order; the month-end branch count moves what is still on the shelves back into stock.")}`}</T>
            </>
          );
        })() : null}
      </ScrollView>
    </Screen>
  );
}
