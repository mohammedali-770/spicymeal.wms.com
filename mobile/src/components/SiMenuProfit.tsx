// Sales Intelligence, Menu profit: what each menu item leaves after its ingredients and Locate's commission, and the map of
// popular against profitable items. The figures come from the server (src/menuprofit.js), as on the website's tab.
import { router } from 'expo-router';
import { View } from 'react-native';
import { Failed } from '@/components/OrdersUi';
import { useSi, type SiTabProps } from '@/components/SiData';
import { RowList, SiCard, SiCsv, Tiles } from '@/components/SiUi';
import { Loading, Note, T } from '@/components/ui';
import { useSession } from '@/lib/session';
import { MP_GROUPS, MP_LEFT, csvRate, csvSar, money, month, mpName, num, pct, siQs, type MenuProfit, type MpLeft, type MpRow } from '@/lib/si-core';
import { space } from '@/lib/theme';

export function SiMenuProfitTab({ f, onPeriod }: SiTabProps) {
  const { t, lang } = useSession();
  const r = useSi<MenuProfit>('menu-profit', siQs(f), onPeriod);
  if (r.isPending) return <Loading />;
  if (r.isError) return <Failed error={r.error} retry={() => { void r.refetch(); }} />;
  const d = r.data, P = d.period, cov = d.coverage, tot = d.total, c = d.commission;
  const share = cov.paid ? cov.with_items / cov.paid : null;
  const note = <Note tone={share != null && share < 0.99 ? 'warn' : 'info'}>{t('Menu lines are read from LazyWait order by order (the night pass). In this period {a} of {b} paid orders have their lines ({p}). Menu profit covers only those orders.', { a: num(cov.with_items), b: num(cov.paid), p: pct(share) })}</Note>;
  if (!cov.with_items) return <>{note}<T muted>{t('No menu lines for this period yet.')}</T></>;
  const some = d.rows.length > 0;
  const nm = (x: MpRow | MpLeft) => mpName(x, lang);
  const cat = (x: MpRow | MpLeft) => (lang === 'ar' && x.category_ar) || x.category_en || '';
  const stockItem = (i: { item_code: string; item_name: string; item_name_ar: string | null }) => (lang === 'ar' && i.item_name_ar) || i.item_name || i.item_code;
  const months = c.month_to ? (c.month_from === c.month_to ? month(c.month_to, lang) : `${month(c.month_from ?? c.month_to, lang)} – ${month(c.month_to, lang)}`) : '';
  const noRate = some && c.rate == null && tot.commission_h == null;   // Locate orders in the figures, and no share to take off
  const commission = c.rate == null ? ''
    : c.from === 'DEAL' ? t('Locate’s commission is counted on its own orders, at {p} of sales before VAT: the agreed deal, because no invoice is saved yet.', { p: pct(c.rate) })
      : t('Locate’s commission is counted on its own orders, at {p} of sales before VAT: what its invoices took in {m}.', { p: pct(c.rate), m: months });
  return <>
    {note}
    {noRate ? <Note tone="warn">{t('No Locate invoice or deal is saved, so its commission is not taken off and shows as a dash.')}</Note> : null}
    <Tiles items={[
      { label: 'Profit after ingredients and commission (SAR)', value: money(some ? tot.profit_h : null), sub: some ? `${pct(tot.margin)} ${t('of sales')}` : undefined },
      { label: 'Ingredients (SAR)', value: money(some ? tot.cost_h : null), sub: some ? `${pct(tot.cost_share)} ${t('of sales')}` : undefined },
      { label: 'Locate’s commission (SAR)', value: money(some ? tot.commission_h : null) },
      { label: 'Sales with a known profit', value: pct(d.sales_share), sub: `${money(tot.sales_h)} ${t('of')} ${money(d.all_sales_h)} ${t('SAR ex VAT')}` },
    ]} />
    <Note tone="info">{t('Sales before VAT, less the ingredients and Locate’s commission. Salaries, rent and other costs are not taken off.')}</Note>
    <SiCard title={t('Popular against profitable')} sub={t('Next to each item: its profit per portion (SAR). An item is compared with its own category, or with the whole menu when fewer than 3 items of its category have a result. Popular: at least 70% of the average number of portions. Profitable: at least the average profit per portion, and not a loss.')}>
      {d.rows.some((x) => x.group) ? <T size="xs" muted>{t('The figure on the right is the profit per portion (SAR).')}</T> : null}
      {d.rows.some((x) => x.group) ? MP_GROUPS.map(([g, name, todo]) => {
        const list = d.rows.filter((x) => x.group === g), sum = d.groups.find((x) => x.group === g);
        return <View key={g} style={{ gap: 2, paddingBottom: space.md }}>
          <T weight="700">{t(name)}</T>
          <T size="xs" muted>{t(todo)}</T>
          {list.length ? <T size="xs">{t('Items: {n} · profit {p} SAR', { n: num(list.length), p: money(sum?.profit_h) })}</T> : null}
          <RowList rows={list} empty="No item" limit={8} title={nm} main={(x) => money(x.unit_profit_h)} figures={(x) => [['Portions', num(x.portions)]]} />
        </View>;
      }) : <T muted>{t(some ? 'At least 3 menu items need a recipe and cost prices before they can be compared.' : 'No menu item can be worked out yet. Start with the best sellers in the list below: each needs a recipe, and its stock items a cost price.')}</T>}
    </SiCard>
    {some ? <SiCard title={t('Profit by menu item')} sub={`${t('Average per portion, before VAT; the totals are for the period. Ingredients % is their share of the price. Recipes and cost prices are those of the last day of the period, or the first one entered after it. Not counted: ingredients of add-ons, Locate’s other charges, and other delivery apps’ commission.')} ${commission}`}
      right={<SiCsv name="menu_profit" period={P} rows={d.rows} cols={[['Menu item', (x) => mpName(x as MpRow, 'en')], ['Group', (x) => t(MP_GROUPS.find(([g]) => g === x.group)?.[1] ?? '')], ['Portions', (x) => Number(x.portions)],
        ['Price (SAR)', (x) => csvSar(x.unit_price_h)], ['Ingredients (SAR)', (x) => csvSar(x.unit_cost_h)], ['Commission (SAR)', (x) => csvSar(x.unit_commission_h)], ['Profit (SAR)', (x) => csvSar(x.unit_profit_h)],
        ['Ingredients %', (x) => csvRate(x.cost_share)], ['Total profit (SAR)', (x) => csvSar(x.profit_h)], ['Sales ex VAT (SAR)', (x) => csvSar(x.sales_h)], ['Category', (x) => cat(x as MpRow)]]} />}>
      <T size="xs" muted>{t('The figure on the right is the total profit (SAR).')}</T>
      <RowList rows={d.rows} title={nm} main={(x) => money(x.profit_h)}
        figures={(x) => [['', x.group ? t(MP_GROUPS.find(([g]) => g === x.group)?.[1] ?? '') : ''], ['Portions', num(x.portions)], ['Price', money(x.unit_price_h)], ['Ingredients', money(x.unit_cost_h)], ['Commission', money(x.unit_commission_h)],
          ['Profit per portion', money(x.unit_profit_h)], ['Ingredients %', pct(x.cost_share)], ['Sales', money(x.sales_h)], ['Category', cat(x)]]} />
    </SiCard> : null}
    {d.left.length ? <SiCard title={t('Menu items without a result')} sub={t('Best sellers first. Tap an item to type its recipe or its cost price.')}
      right={<SiCsv name="menu_items_without_profit" period={P} rows={d.left} cols={[['Menu item', (x) => mpName(x as MpLeft, 'en')], ['Why', (x) => t(MP_LEFT[(x as MpLeft).reason])], ['Portions', (x) => Number(x.portions)], ['Sales ex VAT (SAR)', (x) => csvSar(x.sales_h)], ['Category', (x) => cat(x as MpLeft)]]} />}>
      <T size="xs" muted>{t('The figure on the right is the sales ex VAT (SAR).')}</T>
      <RowList rows={d.left} title={nm} main={(x) => money(x.sales_h)}
        onOpen={(x) => { if (x.reason === 'NO_RECIPE') router.push({ pathname: '/prod/menu-recipe', params: { item: String(x.menu_item_id), size: x.size_key ?? '' } }); else router.push('/books/costs'); }}
        canOpen={(x) => x.reason !== 'NOT_ON_MENU'}
        figures={(x) => [['', `${t(MP_LEFT[x.reason])}${x.uncosted.length ? `: ${x.uncosted.map(stockItem).join(', ')}` : ''}`], ['Portions', num(x.portions)], ['Category', cat(x)]]} />
    </SiCard> : null}
  </>;
}
