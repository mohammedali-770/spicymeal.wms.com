// Till sales and till closings from LazyWait, native (the website's #/lazywait). The CFO and the administrator see the
// branch report, the menu items, the sales by day, the till closings and the cashiers; accounts see the till closings
// (to review each one: fine, or send it to HR) and the cashiers. Bringing in a file and the setup are screens of their own.
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { AmtRow, ShareCsv } from '@/components/BooksUi';
import { Choose } from '@/components/Choose';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Chips, Empty, Failed, os } from '@/components/OrdersUi';
import { DateRange, Stat, Stats } from '@/components/StockUi';
import { Badge, Button, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { chg, csvOf, firstOfMonth, LW_GROUPS, LW_REVIEW, lwAvg, lwCanReview, lwDelivery, lwName, lwTabs, lwWarning, pct, pct1, sarNum,
  type LwCashiers, type LwClosing, type LwClosings, type LwItems, type LwName, type LwOverview, type LwPeriod, type LwReport } from '@/lib/books-core';
import { fmtDate } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import { sar } from '@/lib/me-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

type Tab = 'report' | 'items' | 'sales' | 'closings' | 'cashiers';
const API: Record<Tab, string> = { report: '/api/lazywait/report', items: '/api/lazywait/items', sales: '/api/lazywait', closings: '/api/lazywait/closings', cashiers: '/api/lazywait/cashiers' };
const SUB: Record<Tab, string> = {
  report: 'Each branch’s sales for the days you choose: how they were paid, where the orders came from, and how much was delivery',
  items: 'What sells: each menu item’s units and sales, its share, and the change against the period before',
  sales: 'Each branch’s sales by business day (04:00 to 04:00), as LazyWait recorded them',
  closings: 'Each shift closed at a till: what the system expected, what the cashier counted, and the difference. Review each one: fine, or send it to HR.',
  cashiers: 'Each cashier’s till closings: how often and by how much the cash was short or over',
};

export default function TillSalesScreen() {
  const p = useLocalSearchParams<{ tab?: string; from?: string; to?: string; branch?: string; short?: string; review?: string; cashier?: string }>();
  const { t, user } = useSession();
  const tabs = lwTabs(user?.role);
  const acc = user?.role === 'ACCOUNTANT';
  const today = user?.today ?? riyadhToday();
  const [tab, setTab] = useState<Tab>((tabs.some(([k]) => k === p.tab) ? p.tab : tabs[0]?.[0] ?? 'closings') as Tab);
  const [from, setFrom] = useState(p.from || firstOfMonth(today));
  const [to, setTo] = useState(p.to || today);
  const [branch, setBranch] = useState(p.branch ?? '');
  const [short, setShort] = useState(p.short === '1' ? '1' : '');
  const [review, setReview] = useState(p.review ?? '');
  const [cashier, setCashier] = useState(p.cashier ?? '');
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const [busy, setBusy] = useState('');
  const q = new URLSearchParams({ from, to, branch, ...(tab === 'closings' ? { short, review, cashier } : {}) }).toString();
  const r = useQuery({ queryKey: ['books', 'lazywait', tab, q], placeholderData: keepPreviousData, queryFn: () => api<LwPeriod>('GET', `${API[tab]}?${q}`) });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  // placeholder data is the last tab's answer, which has another shape: wait for this tab's own
  const d = r.isPlaceholderData && r.data && !sameTab(tab, r.data) ? undefined : r.data;
  const title = 'Till Sales (LazyWait)';
  const go = (k: Tab, extra: { branch?: string; cashier?: string } = {}) => { setTab(k); if (extra.branch != null) setBranch(extra.branch); setCashier(extra.cashier ?? ''); };
  const name = (x: LwName) => lwName(x);
  const unmatched = (x: LwName) => x.matched === false ? <Badge label={t('Not matched')} tone="bad" /> : null;
  const groupName = (g: string) => (LW_GROUPS.includes(g) ? t(g) : g);

  const reviewSend = async (x: LwClosing, status: 'OK' | null) => {
    setBusy(x.closing_id);
    try { await api('PUT', '/api/lazywait/closings/review', { closing_id: x.closing_id, status }); await r.refetch(); }
    catch (e) { Alert.alert(t('Something went wrong'), e instanceof Error ? t(e.message) : String(e)); }
    finally { setBusy(''); }
  };
  const toHr = (x: LwClosing) => setSheet({
    title: t('Send this closing to HR?'), ok: t('Send to HR'), danger: true, done: 'Saved',
    intro: `${x.cashier ?? ''} · ${name(x)} · ${fmtDate(x.business_date)} · ${sar(x.cash_diff_h ?? 0)}`,
    fields: [{ name: 'note', label: t('Why (HR reads this)'), kind: 'long', required: true }],
    save: async (v) => { await api('PUT', '/api/lazywait/closings/review', { closing_id: x.closing_id, status: 'HR', note: v.note }); },
  });

  const csv = (): string => {
    if (tab === 'sales') { const o = d as LwOverview; return csvOf([t('Day'), t('Branch'), t('Orders'), t('Net sales'), t('VAT'), t('Gross'), t('Cash short / over')], o.rows.map((x) => [x.business_date, name(x), x.order_count, sarNum(x.net_h), sarNum(x.vat_h), sarNum(x.gross_h), sarNum(x.cash_diff_h)])); }
    if (tab === 'closings') { const o = d as LwClosings; return csvOf([t('Day'), t('Branch'), t('Till'), t('Cashier'), t('Sales'), t('Cash expected'), t('Cash counted'), t('Cash short / over'), t('Cards'), t('Other payments'), t('Reason given'), t('Review')],
      o.rows.map((x) => [x.business_date, name(x), x.terminal ?? '', x.cashier ?? '', sarNum(x.sales_h), sarNum(x.cash_system_h), sarNum(x.cash_counted_h), sarNum(x.cash_diff_h), sarNum(x.cards_system_h), sarNum(x.other_system_h), x.reason ?? '', x.sales_h == null ? '' : t(LW_REVIEW[x.review ?? 'todo'][0])])); }
    if (tab === 'cashiers') { const o = d as LwCashiers; return csvOf([t('Cashier'), t('Branch'), t('Closings'), t('Sales'), t('Times short'), t('Cash short'), t('Biggest shortage'), t('Times over'), t('Cash over'), t('No reason given'), t('Sent to HR'), t('Last closing')],
      o.rows.map((x) => [x.cashier, x.branches.join(' / '), x.closings, sarNum(x.sales_h), x.short_n, sarNum(x.short_h), sarNum(x.worst_h), x.over_n, sarNum(x.over_h), x.no_reason_n, x.hr_n, x.last])); }
    if (tab === 'items') { const o = d as LwItems; return csvOf(['#', t('Item'), t('Units'), t('Net sales'), t('Share'), t('Running share'), t('Average price'), t('Difference'), t('Refunded')],
      o.items.map((x, i) => [i + 1, x.name, x.units, sarNum(x.net_h), pct1(x.share), pct1(x.cum_share), sarNum(x.avg_h), chg(x.change), x.refunded])); }
    const o = d as LwReport; return csvOf([t('Branch'), t('Days'), t('Orders'), t('Net sales'), t('VAT'), t('Gross'), t('Average order'), t('Refunds'), t('Voids')],
      o.branches.map((b) => [name(b), b.days, b.orders, sarNum(b.net_h), sarNum(b.vat_h), sarNum(b.gross_h), sarNum(lwAvg(b)), sarNum(b.refunds_h), sarNum(b.voids_h)]));
  };

  return (
    <Screen>
      <TopBar title={t(title)} icon="receipt" onBack={() => (router.canGoBack() ? router.back() : router.replace('/books'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t(title)} sub={t(SUB[tab])} icon="receipt" />
        <View style={[os.row, { flexWrap: 'wrap' }]}>
          {d ? <ShareCsv name={`till-${tab}-${from}-${to}`} make={csv} /> : null}
          {acc ? null : <>
            <Button small kind="plain" icon="cloud-upload-outline" label={t('Bring in a file')} onPress={() => router.push('/books/lazywait-import')} />
            <Button small kind="plain" icon="settings-outline" label={t('Setup')} onPress={() => router.push('/books/lazywait-setup')} />
          </>}
        </View>
        <Chips<Tab> items={tabs.map(([k, l]) => [k as Tab, t(l)])} value={tab} onChange={(k) => go(k)} />
        <DateRange from={from} to={to} onChange={(a, b) => { setFrom(a); setTo(b); }} />
        <Choose label={t('Branch')} value={branch} none={t('All branches')} onChange={setBranch}
          options={(d?.all_branches ?? []).filter((b) => !b.ignored).map((b) => ({ value: b.lw_id, label: b.branch_name || b.name_en || b.lw_id }))} />
        {tab === 'closings' ? <>
          <Chips<string> items={[['', t('All closings')], ['1', t('Only cash shortages')]]} value={short} onChange={setShort} />
          <Chips<string> items={[['', t('All')], ['todo', t('Not reviewed yet')], ['HR', t('Sent to HR')], ['OK', t('Reviewed, fine')]]} value={review} onChange={setReview} />
          {cashier ? <Note tone="info" action={<Button small kind="plain" label={t('Show all cashiers')} onPress={() => setCashier('')} />}>{`${t('Cashier')}: ${cashier}`}</Note> : null}
        </> : null}
        {r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : !d ? <Loading /> : tab === 'sales' ? (() => {
          const o = d as LwOverview, tt = o.totals;
          return <>
            {o.settings.book ? <Note tone="info">{`${t('Booked into the books from')} ${fmtDate(o.settings.book_from ?? '')}.`}</Note>
              : <Note tone="warn">{`${t('These sales are not in the books yet.')} ${t(o.can.settings ? 'Switch booking on under Setup when the branches and payment types are right.' : 'The CFO switches booking on.')}`}</Note>}
            {o.warnings.map((w, i) => <Note key={i} tone="warn">{`${t(...lwWarning(w))}${w.names ? `: ${w.names.join(', ')}` : ''}`}</Note>)}
            {o.last_import ? <T size="sm" muted>{`${t('Last brought in')}: ${fmtDate(o.last_import.imported_at.slice(0, 10))} · ${fmtDate(o.last_import.date_from)} – ${fmtDate(o.last_import.date_to)}${o.last_import.source === 'PUSH' ? ` · ${t('automatic')}` : ''}`}</T> : null}
            <Stats>
              <Stat value={sar(tt.net_h)} label={t('Net sales, before VAT (SAR)')} />
              <Stat value={sar(tt.vat_h)} label={t('VAT (SAR)')} />
              <Stat value={sar(tt.gross_h)} label={t('Gross sales (SAR)')} />
              <Stat value={tt.orders.toLocaleString('en-US')} label={t('Orders')} />
              <Stat value={sar(tt.cash_diff_h)} label={t('Cash short / over at closing (SAR)')} hot={tt.cash_diff_h < 0} />
            </Stats>
            {o.branches.length > 1 ? <Card title={t('By branch')} bodyStyle={{ gap: 2 }}>
              {o.branches.map((b) => (
                <Pressable key={b.lw_branch} onPress={() => setBranch(b.lw_branch)} accessibilityRole="button">
                  <AmtRow label={`${name(b)} · ${b.days} ${t('Days')} · ${b.orders} ${t('Orders')}`} values={[b.gross_h]} sub={b.cash_diff_h ? `${t('Cash short / over')} ${sar(b.cash_diff_h)}` : undefined} />
                </Pressable>
              ))}
            </Card> : null}
            {o.rows.length ? o.rows.map((x, i) => (
              <Card key={`${x.business_date}-${x.lw_branch}-${i}`} title={`${fmtDate(x.business_date)} · ${name(x)}`} right={<T weight="700">{sar(x.gross_h)}</T>} bodyStyle={{ gap: 2 }}>
                {unmatched(x)}
                <AmtRow label={t('Orders')} values={[String(x.order_count)]} />
                <AmtRow label={t('Net sales')} values={[x.net_h]} />
                <AmtRow label={t('VAT')} values={[x.vat_h]} />
                {Math.abs(x.gap_h) >= 100 ? <AmtRow label={t('Not net or VAT')} values={[x.gap_h]} /> : null}
                {x.closings ? <AmtRow label={`${t('Closed at the tills')} · ${x.closings} ${t('closing(s)')}`} values={[x.closed_sales_h]} /> : null}
                {x.cash_diff_h ? <AmtRow label={t('Cash short / over')} values={[x.cash_diff_h]} /> : null}
                {x.refund_count ? <AmtRow label={`${t('Refunds')} · ${x.refund_count}`} values={[Math.abs(x.refunds_h)]} /> : null}
                {x.void_count ? <AmtRow label={`${t('Voids')} · ${x.void_count}`} values={[Math.abs(x.voids_h)]} /> : null}
              </Card>
            )) : <Empty icon="receipt-outline" text={t(o.last_import ? 'No sales in this period.' : 'Nothing brought in from LazyWait yet. Use “Bring in a file”.')} />}
            <T size="xs" muted>{`${t('“Not net or VAT” is the part of gross sales that is neither the price before VAT nor the VAT (for example delivery charges). It is booked to an account of its own so it can be looked into.')} ${t('“Closed at the tills” differs from gross sales while a shift is still open, or when a shift spans more than one day.')}`}</T>
          </>;
        })() : tab === 'closings' ? (() => {
          const o = d as LwClosings, tt = o.totals;
          return <>
            <Stats>
              <Stat value={sar(tt.sales_h)} label={t('Sales on these closings (SAR)')} />
              <Stat value={sar(-tt.short_h)} label={t('Cash short (SAR)')} hot={!!tt.short_h} />
              <Stat value={sar(tt.over_h)} label={t('Cash over (SAR)')} />
              <Stat value={String(o.rows.length)} label={t('Closings')} />
              <Stat value={String(tt.todo)} label={t('Not reviewed yet')} hot={!!tt.todo} />
              <Stat value={String(tt.hr)} label={t('Sent to HR')} />
            </Stats>
            {o.rows.length ? o.rows.map((x) => {
              const rv = x.sales_h == null ? null : LW_REVIEW[x.review ?? 'todo'];
              return (
                <Card key={x.closing_id} title={`${fmtDate(x.business_date)} · ${name(x)}`} right={x.cash_diff_h ? <T weight="700" color={x.cash_diff_h < 0 ? color.bad : undefined}>{sar(x.cash_diff_h)}</T> : undefined} bodyStyle={{ gap: 4, alignItems: 'flex-start' }}>
                  {unmatched(x)}
                  <T size="sm" muted>{`${x.terminal ?? ''}${x.opened_at || x.closed_at ? ` · ${x.opened_at ?? ''} → ${x.closed_at ?? ''}` : ''}`}</T>
                  {x.cashier ? <Pressable onPress={() => setCashier(x.cashier ?? '')} accessibilityRole="button"><T size="sm" weight="600" color={color.accent}>{x.cashier}</T></Pressable> : null}
                  {x.sales_h == null ? <T size="sm" muted>{t('No amounts (moved over from the old till system)')}</T> : <View style={{ alignSelf: 'stretch', gap: 2 }}>
                    <AmtRow label={t('Sales')} values={[x.sales_h]} />
                    <AmtRow label={t('Cash expected')} values={[x.cash_system_h ?? 0]} />
                    <AmtRow label={t('Cash counted')} values={[x.cash_counted_h ?? 0]} />
                    <AmtRow label={t('Cards')} values={[x.cards_system_h ?? 0]} />
                    <AmtRow label={t('Other payments')} values={[x.other_system_h ?? 0]} sub={x.tenders.map((tn) => `${tn.name}: ${sar(tn.amount_h)}`).join(' · ') || undefined} />
                    {x.app_h ? <AmtRow label={t('Paid in our app')} values={[x.app_h]} /> : null}
                  </View>}
                  {x.reason ? <T size="sm">{`${t('Reason given')}: ${x.reason}`}</T> : null}
                  {rv ? <Badge label={t(rv[0])} tone={rv[1]} /> : null}
                  {x.hr_action ? <T size="sm" muted>{`${t('HR')}: ${x.hr_action}`}</T> : null}
                  {x.review_note ? <T size="sm" muted>{x.review_note}</T> : null}
                  {x.reviewed_by_name ? <T size="sm" muted>{`${x.reviewed_by_name} · ${fmtDate(String(x.reviewed_at).slice(0, 10))}`}</T> : null}
                  {o.can.review && lwCanReview(x) ? <View style={[os.row, { flexWrap: 'wrap' }]}>
                    {x.review !== 'OK' ? <Button small icon="checkmark" label={t('Fine')} busy={busy === x.closing_id} onPress={() => reviewSend(x, 'OK')} /> : null}
                    {x.review !== 'HR' ? <Button small kind="plain" icon="people-outline" label={t('Send to HR')} onPress={() => toHr(x)} /> : null}
                    {x.review ? <Button small kind="plain" icon="arrow-undo-outline" label={t('Undo')} busy={busy === x.closing_id} onPress={() => reviewSend(x, null)} /> : null}
                  </View> : null}
                </Card>
              );
            }) : <Empty icon="receipt-outline" text={t('No till closings in this period.')} />}
            <T size="xs" muted>{`${t('Only cash is booked as short or over. Cards and other payments are booked as the tills recorded them and are settled when the bank receives them.')} ${t('A closing sent to HR stays on HR’s list until HR records what it did.')}`}</T>
          </>;
        })() : tab === 'cashiers' ? (() => {
          const o = d as LwCashiers, watch = o.rows.filter((x) => x.watch).length;
          return <>
            {watch ? <Note tone="warn">{`${watch} ${t('cashier(s) to watch: cash short on a third or more of their closings, or short by SAR 10 or more more than once.')}`}</Note> : null}
            {o.rows.length ? o.rows.map((x) => (
              <Pressable key={x.cashier} onPress={() => go('closings', { cashier: x.cashier })} accessibilityRole="button">
                <Card title={x.cashier} right={x.watch ? <Badge label={t('Watch')} tone="bad" /> : undefined} bodyStyle={{ gap: 2 }}>
                  <T size="sm" muted>{`${x.branches.join(', ')} · ${x.closings} ${t('Closings')} · ${t('Last closing')} ${fmtDate(x.last)}`}</T>
                  <AmtRow label={t('Sales')} values={[x.sales_h]} />
                  {x.short_n ? <AmtRow label={`${t('Times short')}: ${x.short_n} (${Math.round(x.short_share * 100)}%)`} values={[-Math.abs(x.short_h)]} /> : null}
                  {x.worst_h ? <AmtRow label={t('Biggest shortage')} values={[-Math.abs(x.worst_h)]} /> : null}
                  {x.over_n ? <AmtRow label={`${t('Times over')}: ${x.over_n}`} values={[x.over_h]} /> : null}
                  {x.no_reason_n || x.hr_n ? <T size="sm" muted>{[x.no_reason_n ? `${t('No reason given')}: ${x.no_reason_n}` : '', x.hr_n ? `${t('Sent to HR')}: ${x.hr_n}` : ''].filter(Boolean).join(' · ')}</T> : null}
                </Card>
              </Pressable>
            )) : <Empty icon="people-outline" text={t('No till closings in this period.')} />}
            <T size="xs" muted>{t('The cashier is whoever closed the shift and counted the cash. Tap a cashier to see and review their closings.')}</T>
          </>;
        })() : tab === 'items' ? (() => {
          const o = d as LwItems, tt = o.totals;
          const slow = o.items.length > 15 ? o.items.slice(-10).reverse() : [];
          const item = (x: LwItems['items'][number]) => (
            <AmtRow key={x.name} label={`${o.items.indexOf(x) + 1}. ${x.name}`} values={[x.net_h]}
              sub={[`${x.units.toLocaleString('en-US')} ${t('Units')}`, pct1(x.share), `${t('Average price')} ${sar(x.avg_h)}`, o.prev.has && x.change != null ? `${t('Difference')} ${chg(x.change)}` : '', x.refunded ? `${t('Refunded')} ${x.refunded}` : ''].filter(Boolean).join(' · ')} />
          );
          return <>
            {tt.days && tt.days_with < tt.days ? <Note tone="warn">{`${tt.days - tt.days_with} ${t('branch day(s) in this period have no menu item figures yet.')}`}</Note> : null}
            {o.items.length ? <>
              <Stats>
                <Stat value={String(tt.count)} label={t('Items sold')} />
                <Stat value={tt.units.toLocaleString('en-US')} label={t('Units sold')} />
                <Stat value={sar(tt.net_h)} label={t('Net sales of these items (SAR)')} />
                <Stat value={pct1(tt.top_share)} label={t('Share of the top 5 items')} />
                <Stat value={String(tt.items_for_80)} label={t('Items that make 80% of sales')} />
              </Stats>
              <T size="sm" muted>{o.prev.has ? `${t('Change is against')} ${fmtDate(o.prev.from)} – ${fmtDate(o.prev.to)}.` : t('No figures for the period before, so no change is shown.')}</T>
              <Card title={t('All items')} bodyStyle={{ gap: 2 }}>{o.items.map(item)}</Card>
              {o.branches.length > 1 ? <Card title={t('Best sellers by branch')} bodyStyle={{ gap: 6 }}>
                {o.branches.map((b) => (
                  <Pressable key={b.lw_branch} onPress={() => setBranch(b.lw_branch)} accessibilityRole="button">
                    <AmtRow label={name(b)} values={[b.net_h]} sub={b.top.slice(0, 3).map((x, i) => `${i + 1}. ${x.name} (${pct1(x.share)})`).join(' · ')} />
                  </Pressable>
                ))}
              </Card> : null}
              {slow.length ? <Card title={t('Slowest sellers')} bodyStyle={{ gap: 2 }}>{slow.map(item)}</Card> : null}
              <T size="xs" muted>{`${t('From LazyWait’s list of the best-selling items of each branch each day. Net sales are before VAT and after discounts.')}${tt.sales_net_h ? ` ${t('These items are')} ${pct(tt.net_h, tt.sales_net_h)} ${t('of the net sales of the period.')}` : ''}`}</T>
            </> : <Empty icon="fast-food-outline" text={t('No menu item figures in this period.')} />}
          </>;
        })() : (() => {
          const o = d as LwReport, tt = o.totals, deliv = lwDelivery(tt.type), missing = tt.days - tt.detail_days;
          const split = (title: string, sub: string, kind: 'pay' | 'source' | 'type') => {
            const cols = o.columns[kind];
            if (!cols.length) return null;
            const whole = cols.reduce((s, k) => s + (tt[kind][k]?.amount_h ?? 0), 0);
            return (
              <Card title={t(title)} bodyStyle={{ gap: 2 }}>
                <T size="sm" muted>{t(sub)}</T>
                {cols.map((k) => <AmtRow key={k} label={groupName(k)} values={[tt[kind][k]?.amount_h ?? 0]} sub={`${(tt[kind][k]?.orders ?? 0).toLocaleString('en-US')} ${t('Orders')} · ${pct(tt[kind][k]?.amount_h ?? 0, whole)}`} />)}
                <AmtRow label={t('Total')} values={[whole]} bold />
              </Card>
            );
          };
          return tt.days ? <>
            {missing > 0 ? <Note tone="warn">{`${missing} ${t('branch day(s) in this period have totals only, without the split by payment, source and order type. Bring them in again to fill it.')}`}</Note> : null}
            <Stats>
              <Stat value={sar(tt.gross_h)} label={t('Gross sales (SAR)')} />
              <Stat value={sar(tt.net_h)} label={t('Net sales, before VAT (SAR)')} />
              <Stat value={sar(tt.vat_h)} label={t('VAT (SAR)')} />
              <Stat value={tt.orders.toLocaleString('en-US')} label={t('Orders')} />
              <Stat value={sar(lwAvg(tt))} label={t('Average order (SAR)')} />
              {deliv ? <Stat value={sar(deliv.amount_h)} label={`${t('Delivery sales (SAR)')} · ${pct(deliv.amount_h, tt.gross_h)}`} /> : null}
            </Stats>
            <Card title={t('Sales by branch')} bodyStyle={{ gap: 4 }}>
              {o.branches.map((b) => (
                <Pressable key={b.lw_branch} disabled={!!o.branch} onPress={() => setBranch(b.lw_branch)} accessibilityRole="button">
                  <AmtRow label={name(b)} values={[b.gross_h]}
                    sub={[`${b.orders.toLocaleString('en-US')} ${t('Orders')}`, pct(b.gross_h, tt.gross_h), `${t('Average order')} ${sar(lwAvg(b))}`, b.detail_days < b.days ? `${b.detail_days}/${b.days} ${t('days with detail')}` : '', b.refunds_h ? `${t('Refunds')} ${sar(Math.abs(b.refunds_h))}` : ''].filter(Boolean).join(' · ')} />
                </Pressable>
              ))}
              <AmtRow label={t('Total')} values={[tt.gross_h]} bold />
            </Card>
            {split('How it was paid', 'Amount paid in each way, with the number of orders under it. The groups can be changed under Setup.', 'pay')}
            {split('Where the orders came from', 'The till, the call centre, Locate and online ordering. Amounts are gross sales.', 'source')}
            {split('Delivery, pickup and other order types', 'Amounts are gross sales.', 'type')}
            {o.days.length > 1 ? <Card title={t('By day')} bodyStyle={{ gap: 2 }}>
              {o.days.map((x) => { const dv = lwDelivery(x.type); return <AmtRow key={x.date} label={fmtDate(x.date)} values={[x.gross_h]} sub={`${x.orders.toLocaleString('en-US')} ${t('Orders')}${dv ? ` · ${t('Delivery')} ${sar(dv.amount_h)}` : ''}`} />; })}
            </Card> : null}
            <T size="xs" muted>{t('Payments are as recorded on the orders. Shifts still open are included, so the amounts can differ from the till closings.')}</T>
          </> : <Empty icon="receipt-outline" text={t('No sales in this period.')} />;
        })()}
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void r.refetch(); Alert.alert(t(msg)); }} />
    </Screen>
  );
}

// each tab's answer has a field the others lack, so an answer from the tab before is not drawn as this one
function sameTab(tab: Tab, d: LwPeriod): boolean {
  const o = d as unknown as Record<string, unknown>;
  return tab === 'report' ? 'columns' in o : tab === 'items' ? 'items' in o : tab === 'sales' ? 'warnings' in o : tab === 'closings' ? 'can' in o && !('warnings' in o) : !('can' in o) && !('columns' in o) && !('items' in o) && !('warnings' in o);
}
