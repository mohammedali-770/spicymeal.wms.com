// Books dashboard, native (the website's #/books): cash, what customers owe and what we owe, VAT, stock, assets and
// equity worked out from the books, this month against last month, the biggest costs, the last 12 months and each
// bank and cash account.
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { openScreen } from '@/components/Launcher';
import { AmtRow, BooksNav, LedgerNav, ResultsNav, RefreshBooks, SalesNote } from '@/components/BooksUi';
import { Failed, os } from '@/components/OrdersUi';
import { Stat } from '@/components/StockUi';
import { Card, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { amt, firstOfMonth, monthEnd, type BooksDash } from '@/lib/books-core';
import { fmtDate } from '@/lib/format';
import { monthName } from '@/lib/me-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function BooksHome() {
  const { t, lang, user } = useSession();
  const r = useQuery({ queryKey: ['books', 'dashboard'], queryFn: () => api<BooksDash>('GET', '/api/gl/dashboard') });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const d = r.data;
  const tile = (v: string, l: string, href: string, hot?: boolean) => (
    <Pressable key={l} style={{ flexBasis: '45%', flexGrow: 1 }} onPress={() => openScreen(href, user?.role)} accessibilityRole="button"><Stat value={v} label={l} hot={hot} /></Pressable>
  );
  return (
    <Screen>
      <TopBar title={t('Books Dashboard')} icon="speedometer" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Books Dashboard')} sub={d ? `${t('Worked out from the books')} · ${fmtDate(d.today)}` : t('Worked out from the books')} icon="speedometer" />
        <BooksNav except="/books" />
        <RefreshBooks />
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : d ? (() => {
          const k = d.kpi, tm = d.this_month, lm = d.last_month, mFrom = firstOfMonth(d.today);
          return (
            <>
              <SalesNote on={d.sales_link} />
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                {tile(amt(k.cash_h), t('Cash and bank (SAR)'), '#/cash-flow', k.cash_h < 0)}
                {tile(amt(k.receivables_h), t('Customers owe us (SAR)'), '#/receivables')}
                {tile(amt(k.payables_h), t('We owe suppliers (SAR)'), '#/parties')}
                {tile(amt(k.vat_h), t(k.vat_h < 0 ? 'VAT to reclaim (SAR)' : 'VAT to pay (SAR)'), '#/vat')}
                {tile(amt(k.stock_h), t('Stock (SAR)'), '#/stock-value')}
                {tile(amt(k.fixed_assets_h), t('Fixed assets, after depreciation (SAR)'), '#/fixed-assets')}
                {tile(amt(k.equity_h), t('Equity (SAR)'), '#/balance-sheet')}
                {k.clearing_h ? tile(amt(-k.clearing_h), t('Paid from a bank the books do not know (SAR)'), '#/gl-mappings', true) : null}
                {d.pending.journals ? tile(String(d.pending.journals), t('Journals waiting for the CFO'), '#/journals?status=PENDING', true) : null}
                {d.pending.petty ? tile(String(d.pending.petty), t('Petty cash waiting for accounts'), '#/petty?status=PENDING', true) : null}
                {d.health ? tile(d.health.open ? String(d.health.open) : '✓', `${t('Books check')} · ${monthName(d.health.month, lang)}`, `#/books-check?month=${d.health.month}`, d.health.open > 0) : null}
              </View>
              <Card title={t('This month and last month')}>
                <AmtRow label="" values={[monthName(tm.month, lang), monthName(lm.month, lang)]} bold />
                {([['Sales', 'sales_h'], ['Other income', 'other_income_h'], ['Cost of sales', 'cost_h'], ['Expenses', 'expenses_h']] as const).map(([l, f]) => <AmtRow key={f} label={t(l)} values={[tm[f], lm[f]]} />)}
                <AmtRow label={t('Result')} values={[tm.profit_h, lm.profit_h]} bold />
              </Card>
              <Card title={t('Biggest costs this month')}>
                {d.top_costs.length ? d.top_costs.map((c) => <AmtRow key={c.id} acc={{ ...c, account_id: c.id }} from={mFrom} to={d.today} values={[c.s]} />) : <T size="sm" muted>{t('No costs booked this month yet.')}</T>}
              </Card>
              <Card title={t('The last 12 months')}>
                <T size="xs" muted>{t('Tap a month to open its Profit & Loss.')}</T>
                <AmtRow label={t('Month')} values={[t('Income'), t('Result')]} bold />
                {[...d.trend].reverse().map((m) => (
                  <Pressable key={m.month} onPress={() => router.push({ pathname: '/books/profit-loss', params: { from: `${m.month}-01`, to: monthEnd(m.month) } })} accessibilityRole="button">
                    <AmtRow label={monthName(m.month, lang)} sub={`${t('Costs and expenses')}: ${amt(m.cost_h + m.expenses_h)}`} values={[m.sales_h + m.other_income_h, m.profit_h]} />
                  </Pressable>
                ))}
              </Card>
              <Card title={t('Cash and bank accounts')}>
                {d.cash.length ? d.cash.map((c) => <AmtRow key={c.account_id} acc={c} from={mFrom} to={d.today} values={[c.balance_h]} bold />) : <T size="sm" muted>{t('No money recorded in any bank or cash account yet.')}</T>}
              </Card>
              <Card title={t('Results and balances')}><ResultsNav except="" /></Card>
              <Card title={t('Bookkeeping')}><LedgerNav except="" /></Card>
              <T size="xs" muted>{t('The books are kept up to date by themselves from every record in the system. Closed months never change; anything changed later is booked as a correction in the first open month.')}</T>
            </>
          );
        })() : null}
      </ScrollView>
    </Screen>
  );
}
