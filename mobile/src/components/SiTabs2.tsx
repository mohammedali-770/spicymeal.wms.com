// Sales Intelligence tabs, part 2: Discounts, Losses, Delivery, Customers, Orders and Payments.
import { router } from 'expo-router';
import { Failed } from '@/components/OrdersUi';
import { useSi, type SiTabProps } from '@/components/SiData';
import { Trend } from '@/components/SiTabs';
import { Columns, Delta, Heat, RowList, SiCard, SiCsv, Tiles } from '@/components/SiUi';
import { Loading, Note, T } from '@/components/ui';
import { useSession } from '@/lib/session';
import { PAY_KEYS, SI_STATUS, SI_WD, branchName, bucketLabel, csvRate, csvSar, day, exactName, hourGrid, money, mins, month, num, pct, payShare, range, retention,
  siQs, type Bucket, type HourGrid, type Kpi, type Kpis, type SiMeta, type SiPeriod, type SiRow } from '@/lib/si-core';

type Cols = [string, (r: SiRow) => string | number | null | undefined][];
const bn = (meta: SiMeta, lang: string) => (r: SiRow) => branchName(meta, String(r.lw_branch), lang);

// ── Discounts ──
interface Discounts { period: SiPeriod; kpis: Kpis; trend: Bucket[]; trend_prev: Bucket[] | null; by_branch: SiRow[]; by_channel: SiRow[]; by_user: SiRow[] }
export function SiDiscountsTab({ f, meta, go, onPeriod }: SiTabProps) {
  const { t, lang } = useSession();
  const r = useSi<Discounts>('discounts', siQs(f), onPeriod);
  if (r.isPending) return <Loading />;
  if (r.isError) return <Failed error={r.error} retry={() => { void r.refetch(); }} />;
  const d = r.data, P = d.period, k = d.kpis, c = k.cur;
  const avg = (x: Kpi | SiRow | null) => (x && Number(x.discounted_n) ? Number(x.disc_incl_h) / Number(x.discounted_n) : null);
  const B = bn(meta, lang);
  const brCols: Cols = [['Branch', B], ['Discounts incl. VAT (SAR)', (x) => csvSar(x.disc_incl_h)], ['Discount rate', (x) => csvRate(x.disc_rate)],
    ...(P.cmp ? [['Discount rate (comparison)', (x: SiRow) => csvRate(x.prev_disc_rate)] as Cols[number]] : []), ['Discounted orders', (x) => Number(x.discounted_n)],
    ['Share of paid orders', (x) => csvRate(Number(x.paid_n) ? Number(x.discounted_n) / Number(x.paid_n) : null)], ['Average per discounted order (SAR)', (x) => csvSar(avg(x) == null ? null : Math.round(avg(x) ?? 0))], ['Zero-total orders', (x) => Number(x.zero_n)]];
  return <>
    <Tiles items={[
      { label: 'Discounts incl. VAT (SAR)', value: money(c.disc_incl_h as number), sub: k.prev ? <Delta cur={c.disc_incl_h as number} prev={k.prev.disc_incl_h as number} invert vs={money(k.prev.disc_incl_h as number)} /> : undefined },
      { label: 'Discount rate', value: pct(c.disc_rate as number), sub: k.prev ? <Delta cur={c.disc_rate as number} prev={k.prev.disc_rate as number} pp invert vs={pct(k.prev.disc_rate as number)} /> : undefined },
      { label: 'Discounted orders', value: num(c.discounted_n as number), sub: `${pct(c.paid_n ? Number(c.discounted_n) / c.paid_n : null)} ${t('of paid orders')}` },
      { label: 'Average discount per discounted order (SAR)', value: money(avg(c)), sub: k.prev ? `${t('vs')} ${money(avg(k.prev))}` : undefined },
      { label: 'Zero-total orders', value: num(c.zero_n as number), sub: k.prev ? <Delta cur={c.zero_n as number} prev={k.prev.zero_n as number} invert vs={num(k.prev.zero_n as number)} /> : undefined },
    ]} />
    <SiCard title={t('Trend: discounts')} sub={t('Discounts including VAT (SAR)')}><Trend p={P} cur={d.trend} prev={d.trend_prev} keyName="disc_incl_h" name="Discounts incl. VAT" go={go} /></SiCard>
    <SiCard title={t('By branch')} right={<SiCsv name="discounts_by_branch" period={P} cols={brCols} rows={d.by_branch} />}>
      <RowList rows={d.by_branch} title={B} main={(x) => money(x.disc_incl_h as number)}
        figures={(x) => [['Discount rate', pct(x.disc_rate as number)], ['Comparison', P.cmp ? pct(x.prev_disc_rate as number | null) : ''], ['Discounted orders', num(x.discounted_n as number)],
          ['Share of paid orders', pct(Number(x.paid_n) ? Number(x.discounted_n) / Number(x.paid_n) : null)], ['Average per discounted order', money(avg(x))], ['Zero-total orders', num(x.zero_n as number)]]} />
    </SiCard>
    <SiCard title={t('By channel')} right={<SiCsv name="discounts_by_channel" period={P} rows={d.by_channel}
      cols={[['Channel', (x) => String(x.channel)], ['Group', (x) => String(x.channel_group)], ['Discounted orders', (x) => Number(x.discounted)], ['Paid orders', (x) => Number(x.paid)], ['Discounts incl. VAT (SAR)', (x) => csvSar(x.disc_incl_h)]]} />}>
      <RowList rows={d.by_channel} title={(x) => t(String(x.channel))} main={(x) => money(x.disc_incl_h as number)}
        figures={(x) => [['Group', t(String(x.channel_group))], ['Discounted orders', num(x.discounted as number)], ['Paid orders', num(x.paid as number)]]} />
    </SiCard>
    <SiCard title={t('Discounts by till or call-center user')} sub={t('Paid orders only')} right={<SiCsv name="discounts_by_user" period={P} rows={d.by_user}
      cols={[['User (as recorded)', (x) => String(x.cashier)], ['Branch', B], ['Paid orders', (x) => Number(x.paid)], ['Discounted orders', (x) => Number(x.discounted)], ['Discounts incl. VAT (SAR)', (x) => csvSar(x.disc_incl_h)], ['Share discounted', (x) => csvRate(x.pct_discounted)]]} />}>
      <Note tone="info">{t('User names as recorded in LazyWait. A high figure can have many causes (promotions, app orders, a branch’s customers); it is not evidence of misuse.')}</Note>
      <RowList rows={d.by_user} empty="No user names read for this period (they come with the order detail)." title={(x) => `${exactName(String(x.cashier))} · ${B(x)}`} main={(x) => money(x.disc_incl_h as number)}
        figures={(x) => [['Paid orders', num(x.paid as number)], ['Discounted orders', num(x.discounted as number)], ['Share discounted', pct(x.pct_discounted as number)]]} />
    </SiCard>
    <Note tone="info">{t('Discount names are not part of the LazyWait order data the ERP reads, so they are not shown.')}</Note>
  </>;
}

// ── Losses: cancelled orders, refund records and zero-total (free) orders ──
interface Losses { period: SiPeriod; kpis: Kpis; trend: Bucket[]; trend_prev: Bucket[] | null; by_branch: SiRow[]; by_user: SiRow[]; orders_without_user: number; free_orders: SiRow[]; free_total: number }
export function SiLossesTab({ f, meta, go, onPeriod }: SiTabProps) {
  const { t, lang } = useSession();
  const r = useSi<Losses>('losses', siQs(f), onPeriod);
  if (r.isPending) return <Loading />;
  if (r.isError) return <Failed error={r.error} retry={() => { void r.refetch(); }} />;
  const d = r.data, P = d.period, k = d.kpis, c = k.cur, p = k.prev;
  const B = bn(meta, lang);
  const n = (x: unknown) => num(x as number), sar = (x: unknown) => money(x as number), share = (x: unknown) => pct(x as number | null);
  const withValue = (cnt: unknown, val: unknown, prev: unknown) => <>{`${sar(val)} ${t('SAR')} `}{p ? <Delta cur={cnt as number} prev={prev as number} invert /> : null}</>;
  return <>
    <Tiles items={[
      { label: 'Cancelled, refunded and zero-total orders', value: n(c.loss_n), sub: p ? <Delta cur={c.loss_n as number} prev={p.loss_n as number} invert vs={n(p.loss_n)} /> : undefined },
      { label: 'Value of these orders (SAR)', value: sar(c.loss_h), sub: p ? <Delta cur={c.loss_h as number} prev={p.loss_h as number} invert vs={sar(p.loss_h)} /> : undefined },
      { label: 'Share of all orders', value: share(c.loss_rate), sub: p ? <Delta cur={c.loss_rate as number} prev={p.loss_rate as number} pp invert vs={share(p.loss_rate)} /> : undefined },
      { label: 'Cancelled orders', value: n(c.cancel_n), sub: withValue(c.cancel_n, c.cancel_h, p?.cancel_n) },
      { label: 'Refund records', value: n(c.refund_n), sub: withValue(c.refund_n, c.refund_h, p?.refund_n) },
      { label: 'Zero-total orders', value: n(c.free_n), sub: withValue(c.free_n, c.free_h, p?.free_n) },
    ]} />
    <Note tone="info">{t('Paid orders with a total of zero after discounts: given free. Their value is the menu value including VAT.')}</Note>
    <SiCard title={t('Trend: cancelled and refunded value')} sub={t('Cancelled and refunded value (SAR)')}><Trend p={P} cur={d.trend} prev={d.trend_prev} keyName="lost_h" name="Cancelled and refunded value" go={go} /></SiCard>
    <SiCard title={t('By branch')} right={<SiCsv name="losses_by_branch" period={P} rows={d.by_branch}
      cols={[['Branch', B], ['Paid orders', (x) => Number(x.paid_n)], ['Cancelled', (x) => Number(x.cancel_n)], ['Cancelled value (SAR)', (x) => csvSar(x.cancel_h)], ['Refund records', (x) => Number(x.refund_n)], ['Refunds (SAR)', (x) => csvSar(x.refund_h)],
        ['Zero-total orders', (x) => Number(x.free_n)], ['Zero-total orders: menu value incl. VAT (SAR)', (x) => csvSar(x.free_h)], ['Share of all orders', (x) => csvRate(x.loss_rate)],
        ...(P.cmp ? [['Share of all orders (comparison)', (x: SiRow) => csvRate(x.prev_loss_rate)] as Cols[number]] : [])]} />}>
      <RowList rows={d.by_branch} title={B} main={(x) => sar(x.loss_h)}
        figures={(x) => [['Paid orders', n(x.paid_n)], ['Cancelled', `${n(x.cancel_n)} (${sar(x.cancel_h)})`], ['Refund records', `${n(x.refund_n)} (${sar(x.refund_h)})`], ['Zero-total orders', `${n(x.free_n)} (${sar(x.free_h)})`],
          ['Share of all orders', share(x.loss_rate)], ['Comparison', P.cmp ? share(x.prev_loss_rate) : '']]} />
    </SiCard>
    <SiCard title={t('By till or call-center user')} sub={t('The user on the order, as LazyWait recorded it')} right={<SiCsv name="losses_by_user" period={P} rows={d.by_user}
      cols={[['User (as recorded)', (x) => String(x.cashier)], ['Mark', (x) => (x.stands_out ? 'Stands out' : '')], ['Branch', B], ['Orders', (x) => Number(x.orders)], ['Cancelled', (x) => Number(x.cancel_n)], ['Refund records', (x) => Number(x.refund_n)],
        ['Zero-total orders', (x) => Number(x.free_n)], ['Value of these orders (SAR)', (x) => csvSar(x.loss_h)], ['Share of the branch’s orders', (x) => csvRate(x.order_share)],
        ['Share of the branch’s cancelled, refunded and zero-total orders', (x) => csvRate(x.loss_share)]]} />}>
      <Note tone="info">{t('User names as recorded in LazyWait. A user is marked when their share of the branch’s cancelled, refunded and zero-total orders is at least twice their share of its orders. A mark is a reason to look, with many possible causes (a shift leader who processes every cancellation, a till that takes the app orders); it is not evidence of misuse.')}</Note>
      <RowList rows={d.by_user} empty="No user names read for this period (they come with the order detail)." title={(x) => `${exactName(String(x.cashier))} · ${B(x)}${x.stands_out ? ` · ${t('Stands out')}` : ''}`} main={(x) => sar(x.loss_h)}
        figures={(x) => [['Orders', n(x.orders)], ['Cancelled', n(x.cancel_n)], ['Refund records', n(x.refund_n)], ['Zero-total orders', n(x.free_n)], ['Share of the branch’s orders', share(x.order_share)],
          ['Share of the branch’s cancelled, refunded and zero-total orders', share(x.loss_share)]]} />
      {d.orders_without_user ? <T size="xs" muted>{`${n(d.orders_without_user)} ${t('of these orders have no user name yet (it comes with the order detail).')}`}</T> : null}
    </SiCard>
    <SiCard title={t('Zero-total orders')} sub={t('Paid orders with a total of zero after discounts: given free. Tap an order for the zero-total orders of its branch that day.')} right={<SiCsv name="zero_total_orders" period={P} rows={d.free_orders}
      cols={[['Business day', (o) => String(o.biz_date)], ['Time', (o) => String(o.local_ts ?? '').slice(11, 16)], ['Invoice', (o) => String(o.order_id ?? '')], ['Branch', B], ['Channel', (o) => String(o.channel)],
        ['Order type (as recorded)', (o) => String(o.order_type_raw ?? '')], ['User (as recorded)', (o) => String(o.cashier ?? '')], ['Menu value incl. VAT (SAR)', (o) => csvSar(o.disc_incl_h)]]} />}>
      <RowList rows={d.free_orders} empty="No zero-total orders in this period." title={(o) => `${day(String(o.biz_date), lang)} ${String(o.local_ts ?? '').slice(11, 16)} · ${B(o)}`} main={(o) => sar(o.disc_incl_h)}
        onOpen={(o) => router.push({ pathname: '/si/day', params: { branch: String(o.lw_branch), date: String(o.biz_date), free: '1' } })}
        figures={(o) => [['Invoice', String(o.order_id ?? '')], ['Channel', t(String(o.channel))], ['Order type (as recorded)', exactName(String(o.order_type_raw ?? ''))], ['User', exactName(String(o.cashier ?? ''))]]} />
      {d.free_total > d.free_orders.length ? <T size="xs" muted>{`${t('Showing the latest')} ${n(d.free_orders.length)} ${t('of')} ${n(d.free_total)}`}</T> : null}
    </SiCard>
  </>;
}

// ── Delivery ──
interface Delivery { period: SiPeriod; kpis: Kpis; drivers: SiRow[]; whitespace_variant_groups: number; apps: SiRow[]; sources: SiRow[] }
export function SiDeliveryTab({ f, meta, onPeriod }: SiTabProps) {
  const { t, lang } = useSession();
  const r = useSi<Delivery>('delivery', siQs(f), onPeriod);
  if (r.isPending) return <Loading />;
  if (r.isError) return <Failed error={r.error} retry={() => { void r.refetch(); }} />;
  const d = r.data, P = d.period, k = d.kpis, c = k.cur;
  const appsN = d.apps.reduce((s, a) => s + Number(a.paid), 0);
  const v = (key: string, pp = false) => (k.prev ? <Delta cur={c[key] as number} prev={k.prev[key] as number} pp={pp} vs={(pp ? pct : num)(k.prev[key] as number)} /> : undefined);
  const brs = (x: SiRow) => (x.branches as string[]).map((id) => branchName(meta, id, lang)).join(', ');
  return <>
    <Tiles items={[
      { label: 'Driver-named orders', value: num(c.driver_n as number), sub: v('driver_n') },
      { label: 'Delivery (apps and generic) orders', value: num(c.delivery_n as number), sub: v('delivery_n') },
      { label: 'Pickup and in-store orders', value: num(c.pickup_n as number), sub: v('pickup_n') },
      { label: 'Delivery share', value: pct(c.delivery_share as number), sub: v('delivery_share', true), def: 'Driver-named plus delivery orders over paid orders, by order type.' },
      { label: 'Delivery-app orders (by channel)', value: num(appsN) },
    ]} />
    <Note tone="info">{t('The first four tiles count by order type; delivery-app orders count by channel, so they overlap with delivery orders.')}</Note>
    <SiCard title={t('Drivers')} sub={t('Paid orders whose order type is a driver’s name. First and last seen cover all history. Tap a driver for the days.')} right={<SiCsv name="drivers" period={P} rows={d.drivers}
      cols={[['Driver (exact name)', (x) => String(x.driver_name)], ['Branches', brs], ['Paid orders', (x) => Number(x.paid)], ['Sales (SAR)', (x) => csvSar(x.v)], ['Cash collected (SAR)', (x) => csvSar(x.cash_h)],
        ['Active days', (x) => Number(x.days)], ['Median order to payment (min)', (x) => (x.o2p_med == null ? '' : Number(x.o2p_med))], ['Refund records', (x) => Number(x.refunds)], ['Cancelled', (x) => Number(x.cancelled)],
        ['First seen', (x) => String(x.first_seen ?? '')], ['Last seen', (x) => String(x.last_seen ?? '')]]} />}>
      {d.whitespace_variant_groups ? <Note tone="warn">{t('{n} names differ only by spaces. They are kept apart, exactly as typed in LazyWait (␣ marks a space at the start or end, ⎵ a doubled space).', { n: d.whitespace_variant_groups })}</Note> : null}
      <RowList rows={d.drivers} empty="No driver-named orders in this period." title={(x) => exactName(String(x.driver_name))} main={(x) => money(x.v as number)}
        figures={(x) => [['Branches', brs(x)], ['Paid orders', num(x.paid as number)], ['Cash collected', money(x.cash_h as number)], ['Active days', num(x.days as number)],
          ['Median order to payment (min)', mins(x.o2p_med as number | null)], ['Refund records', num(x.refunds as number)], ['Cancelled', num(x.cancelled as number)],
          ['First and last seen', `${day(x.first_seen as string, lang)} – ${day(x.last_seen as string, lang)}`]]}
        onOpen={(x) => router.push({ pathname: '/si/driver', params: { ...Object.fromEntries(Object.entries(f).filter(([, val]) => val)), name: String(x.driver_name) } })} />
    </SiCard>
    <SiCard title={t('Delivery apps')} right={<SiCsv name="delivery_apps" period={P} rows={d.apps} cols={[['App', (x) => String(x.channel)], ['Paid orders', (x) => Number(x.paid)], ['Gross sales (SAR)', (x) => csvSar(x.v)], ['Branches', (x) => Number(x.branches)]]} />}>
      <RowList rows={d.apps} title={(x) => String(x.channel)} main={(x) => money(x.v as number)} figures={(x) => [['Paid orders', num(x.paid as number)], ['Branches', num(x.branches as number)]]} />
    </SiCard>
    <SiCard title={t('Where orders came from')} sub={t('LAZYWAITPOS = till; LWAPI = LazyWait app and call center; DELIVERECT = delivery apps; Spicy Meal App = our own app')}>
      <RowList rows={d.sources} title={(x) => String(x.source ?? '—')} main={(x) => num(x.n as number)} figures={() => []} />
    </SiCard>
    <Note tone="info">{t('Not available: delivery times, routes and driver ratings. LazyWait’s order list has no driver ID, timeline or location.')}</Note>
  </>;
}

// ── Customers ──
interface Customers { period: SiPeriod; tiles: { coverage: number | null; customers: number; new_customers: number; repeat_rate: number | null; avg_spend_h: number | null; orders_per_customer: number | null };
  monthly: { m: string; customers: number; new_customers: number }[]; cohorts: { fm: string; m: string; n: number }[]; by_branch: SiRow[]; partial_month: string | null }
export function SiCustomersTab({ f, meta, onPeriod }: SiTabProps) {
  const { t, lang } = useSession();
  const r = useSi<Customers>('customers', siQs(f), onPeriod);
  if (r.isPending) return <Loading />;
  if (r.isError) return <Failed error={r.error} retry={() => { void r.refetch(); }} />;
  const d = r.data, P = d.period, x = d.tiles;
  const ret = retention(d.cohorts, P.range.last_complete_biz_date.slice(0, 7));
  const B = bn(meta, lang);
  return <>
    <Note tone="info">{t('Customers are counted only by a key made from their mobile number on the server (a one-way code). No names or phone numbers are stored in these figures or shown here. Orders without a valid Saudi mobile have no key; one test number sent by a delivery app is left out.')}</Note>
    <Tiles items={[
      { label: 'Phone coverage', value: pct(x.coverage), def: 'Paid orders with a customer key over all paid orders.' },
      { label: 'Customers', value: num(x.customers), def: 'Different customer keys with a paid order in the period.' },
      { label: 'New customers', value: num(x.new_customers), def: 'First paid order anywhere in the chain fell in the period.' },
      { label: 'Repeat rate', value: pct(x.repeat_rate), def: 'Customers with two or more paid orders in the period.' },
      { label: 'Average spend per customer (SAR)', value: money(x.avg_spend_h == null ? null : Math.round(x.avg_spend_h)) },
      { label: 'Orders per customer', value: num(x.orders_per_customer, 2) },
    ]} />
    <SiCard title={t('Customers by month')} sub={`${t('New and returning, the last 18 months.')} ${d.partial_month ? t('* Month in progress.') : ''}`}>
      <Columns cats={d.monthly.map((m) => ({ short: `${month(m.m, lang, true)}${m.m === d.partial_month ? '*' : ''}`, full: `${month(m.m, lang)}${m.m === d.partial_month ? ' *' : ''}` }))} fmt={(v) => num(v)}
        bars={[{ name: 'New customers', values: d.monthly.map((m) => m.new_customers) }, { name: 'Returning customers', values: d.monthly.map((m) => m.customers - m.new_customers) }]} />
    </SiCard>
    <SiCard title={t('Retention by first-order month')} sub={t('Share of each month’s new customers who bought again in later months (M0 = the first month), in the branches chosen')}>
      <Heat rows={ret.months.map((m) => month(m, lang, true))} cols={Array.from({ length: 12 }, (_, i) => `M${i}`)} vals={ret.vals} max={0.6} fmt={(v) => `${num(v * 100)}%`} />
    </SiCard>
    <SiCard title={t('By branch')} right={<SiCsv name="customers_by_branch" period={P} rows={d.by_branch}
      cols={[['Branch', B], ['Customers', (y) => Number(y.customers)], ['Average spend (SAR)', (y) => csvSar(y.avg_spend_h == null ? null : Math.round(Number(y.avg_spend_h)))], ['Orders with a customer key', (y) => Number(y.identified)], ['Phone coverage', (y) => csvRate(y.coverage)]]} />}>
      <RowList rows={d.by_branch} title={B} main={(y) => num(y.customers as number)}
        figures={(y) => [['Average spend', money(y.avg_spend_h == null ? null : Math.round(Number(y.avg_spend_h)))], ['Orders with a customer key', num(y.identified as number)], ['Phone coverage', pct(y.coverage as number)]]} />
    </SiCard>
  </>;
}

/** Weekday × hour heat of average paid orders. */
export function HourHeat({ h, meta }: { h: HourGrid; meta: SiMeta }) {
  const { t } = useSession();
  const g = hourGrid(h, meta.branches[0]?.cutoff_hour ?? 4);
  return <Heat rows={SI_WD.map((w) => t(w))} cols={g.hours.map((x) => String(x).padStart(2, '0'))} vals={g.vals} fmt={(v) => num(v, 1)} />;
}

// ── Orders ──
interface Orders { period: SiPeriod; kpis: Kpis; trend: Bucket[]; hours: HourGrid; by_branch: SiRow[] }
export function SiOrdersTab({ f, meta, go, onPeriod }: SiTabProps) {
  const { t, lang } = useSession();
  const r = useSi<Orders>('orders', siQs(f), onPeriod);
  if (r.isPending) return <Loading />;
  if (r.isError) return <Failed error={r.error} retry={() => { void r.refetch(); }} />;
  const d = r.data, P = d.period, k = d.kpis, c = k.cur;
  const B = bn(meta, lang);
  const v = (key: string, pp = false) => (k.prev ? <Delta cur={c[key] as number} prev={k.prev[key] as number} pp={pp} invert vs={(pp ? pct : num)(k.prev[key] as number)} /> : undefined);
  return <>
    <Tiles items={[
      { label: 'Paid orders', value: num(c.paid_n), sub: k.prev ? <Delta cur={c.paid_n} prev={k.prev.paid_n} vs={num(k.prev.paid_n)} /> : undefined },
      { label: 'Orders per day', value: num(c.paid_n / P.days, 1), sub: k.prev ? <Delta cur={c.paid_n / P.days} prev={k.prev.paid_n / P.days} /> : undefined },
      { label: 'Cancelled orders', value: num(c.cancel_n as number), sub: `${money(c.cancel_h as number)} ${t('SAR')}` },
      { label: 'Cancellation rate', value: pct(c.cancel_rate as number), sub: v('cancel_rate', true) },
      { label: 'Refund records', value: num(c.refund_records as number), sub: v('refund_records') },
      { label: 'Zero-total orders', value: num(c.zero_n as number), sub: v('zero_n') },
    ]} />
    <SiCard title={t('Trend: paid orders')}><Trend p={P} cur={d.trend} keyName="paid_n" name="Paid orders" money={false} go={go} /></SiCard>
    <SiCard title={t('Cancelled orders and refund records')}>
      <Columns cats={d.trend.map((b) => bucketLabel(b, P.gran, lang))} fmt={(x) => num(x)} bars={[{ name: 'Cancelled orders', values: d.trend.map((b) => Number(b.cancel_n ?? 0)) }, { name: 'Refund records', values: d.trend.map((b) => Number(b.refund_records ?? 0)) }]} />
    </SiCard>
    <SiCard title={t('Orders by weekday and hour')} sub={`${t('Average paid orders per weekday,')} ${range(d.hours.from, d.hours.to, lang)}. ${t('A night order after midnight counts on the business day it belongs to.')}`}>
      <HourHeat h={d.hours} meta={meta} />
    </SiCard>
    <SiCard title={t('Cancellations, refunds and order-to-payment time by branch')} sub={t('Order to payment is the minutes between the order and its payment, a stand-in for how long an order takes. Kitchen preparation time is not available.')}
      right={<SiCsv name="orders_by_branch" period={P} rows={d.by_branch} cols={[['Branch', B], ['Paid orders', (x) => Number(x.paid_n)], ['Cancelled', (x) => Number(x.cancel_n)], ['Cancellation rate', (x) => csvRate(x.cancel_rate)],
        ['Cancelled value (SAR)', (x) => csvSar(x.cancel_h)], ['Refund records', (x) => Number(x.refund_records)], ['Zero-total orders', (x) => Number(x.zero_n)],
        ['Driver orders: order to payment (min)', (x) => (x.o2p_driver_med == null ? '' : Number(x.o2p_driver_med))], ['Call-center pickups: order to payment (min)', (x) => (x.o2p_ccpick_med == null ? '' : Number(x.o2p_ccpick_med))]]} />}>
      <RowList rows={d.by_branch} title={B} main={(x) => pct(x.cancel_rate as number)}
        figures={(x) => [['Paid orders', num(x.paid_n as number)], ['Cancelled', num(x.cancel_n as number)], ['Cancelled value', money(x.cancel_h as number)], ['Refund records', num(x.refund_records as number)],
          ['Zero-total orders', num(x.zero_n as number)], ['Driver orders: order to payment (min)', mins(x.o2p_driver_med as number | null)], ['Call-center pickups: order to payment (min)', mins(x.o2p_ccpick_med as number | null)]]} />
      <T size="xs" muted>{t('The figure on the right is the cancellation rate.')}</T>
    </SiCard>
  </>;
}

// ── Payments ──
interface Payments { period: SiPeriod; kpis: Kpis; trend: Bucket[]; status: SiRow[]; methods: SiRow[]; closings: SiRow[] }
export function SiPaymentsTab({ f, meta, onPeriod }: SiTabProps) {
  const { t, lang } = useSession();
  const r = useSi<Payments>('payments', siQs(f), onPeriod);
  if (r.isPending) return <Loading />;
  if (r.isError) return <Failed error={r.error} retry={() => { void r.refetch(); }} />;
  const d = r.data, P = d.period, k = d.kpis, c = k.cur;
  const B = bn(meta, lang);
  return <>
    <Tiles items={PAY_KEYS.map(([key, l]) => ({ label: `${l} (SAR)`, value: money(c[key] as number),
      sub: <><T size="xs" muted>{`${pct(payShare(c, key))} ${t('of payments')}`}</T>{k.prev ? <Delta cur={payShare(c, key)} prev={payShare(k.prev, key)} pp /> : null}</> }))} />
    <SiCard title={t('Payment mix')} sub={t(P.days > 120 ? 'By week' : 'By business day')}>
      <Columns cats={d.trend.map((b) => bucketLabel(b, P.days > 120 ? 'week' : 'day', lang))} fmt={(x) => (x == null ? '—' : num(x, 2))}
        bars={[['Cash', 'pay_cash_h'], ['Card / terminal', 'pay_card_h'], ['Online', 'pay_online_h'], ['Coupons', 'pay_coupon_h']].map(([n, key]) => ({ name: n, values: d.trend.map((b) => Number(b[key] ?? 0) / 100) }))} />
    </SiCard>
    <SiCard title={t('Order status')} sub={t('Orders left unpaid in LazyWait are kept but not shown here.')}>
      <RowList rows={d.status} title={(x) => t(SI_STATUS[String(x.status)]?.[0] ?? String(x.status))} main={(x) => money(x.v as number)}
        figures={(x) => [['Records', num(x.n as number)], ['', t(SI_STATUS[String(x.status)]?.[1] ?? '')]]} />
    </SiCard>
    <SiCard title={t('Payment methods (as recorded)')} sub={t('Names exactly as typed in LazyWait, never merged.')} right={<SiCsv name="payment_methods" period={P} rows={d.methods}
      cols={[['Method', (x) => String(x.method ?? '')], ['Class', (x) => String(x.pay_class)], ['Payment lines', (x) => Number(x.lines)], ['Amount (SAR)', (x) => csvSar(x.v)], ['Branches', (x) => Number(x.branches)]]} />}>
      <RowList rows={d.methods} title={(x) => exactName(String(x.method ?? ''))} main={(x) => money(x.v as number)} figures={(x) => [['Class', t(String(x.pay_class))], ['Payment lines', num(x.lines as number)], ['Branches', num(x.branches as number)]]} />
    </SiCard>
    <SiCard title={t('Till closings')} sub={t('By business day, from the Till Sales (LazyWait) screen')} right={<SiCsv name="closings" period={P} rows={d.closings}
      cols={[['Business day', (x) => String(x.business_date)], ['Closed at', (x) => String(x.closed_at ?? '')], ['Branch', B], ['User', (x) => String(x.closed_by ?? '')], ['Sales (SAR)', (x) => csvSar(x.sales_h)],
        ['Cash expected (SAR)', (x) => csvSar(x.cash_system_h)], ['Cash counted (SAR)', (x) => csvSar(x.cash_counted_h)], ['Difference (SAR)', (x) => csvSar(x.difference_h)], ['Paid in our app (SAR)', (x) => csvSar(x.app_h)], ['Difference without it (SAR)', (x) => csvSar(x.left_h)]]} />}>
      <RowList rows={d.closings} empty="No till closings brought in for this period (Till Sales screen)." title={(x) => `${day(String(x.business_date), lang)} · ${B(x)}`} main={(x) => money(x.difference_h as number | null)}
        figures={(x) => [['User', exactName(String(x.closed_by ?? ''))], ['Sales', money(x.sales_h as number | null)], ['Cash expected', money(x.cash_system_h as number | null)], ['Cash counted', money(x.cash_counted_h as number | null)], ...(x.app_h ? [['Paid in our app', money(x.app_h as number)], ['Difference without it', money(x.left_h as number | null)]] as [string, string][] : [])]} />
      <T size="xs" muted>{t('The figure on the right is the difference.')}</T>
    </SiCard>
  </>;
}
