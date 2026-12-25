// Sales Intelligence tabs, part 1: Overview, Sales, Branches and Products.
import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { Failed, os } from '@/components/OrdersUi';
import { useSi, type SiTabProps } from '@/components/SiData';
import { Columns, Delta, Heat, RowList, SiCard, SiCsv, Tiles, type TileSpec } from '@/components/SiUi';
import { Badge, Loading, Note, T } from '@/components/ui';
import { useSession } from '@/lib/session';
import { SI_SEV_TONE, SI_TYPES, SI_TYPE_LABEL, SI_WD, branchName, bucketLabel, csvRate, csvSar, day, delta, exactName, granOf, hourGrid, money, month, num, pct,
  range, shareRows, siQs, triageLabel, type Bucket, type ChannelShare, type HourGrid, type Kpi, type Kpis, type SiAlert, type SiAlerts, type SiMeta, type SiPeriod, type SiRow } from '@/lib/si-core';
import { color } from '@/lib/theme';

type Tr = (p: string, v?: Record<string, string | number>) => string;
const vs = (t: Tr, k: Kpis, key: string, fmt: (v: number | null) => string, o: { pp?: boolean; invert?: boolean } = {}) =>
  k.prev ? <Delta cur={k.cur[key] as number | null} prev={k.prev[key] as number | null} pp={o.pp} invert={o.invert} vs={fmt(k.prev[key] as number | null)} /> : undefined;

/** The eight figures at the top of Overview, Sales and a branch. */
export function kpiTiles(t: Tr, k: Kpis): TileSpec[] {
  const c = k.cur;
  const refunds = (x: Kpi | null) => (x?.refunds_h == null ? null : Math.abs(x.refunds_h));
  return [
    { label: 'Net sales (SAR)', value: money(c.net_h), sub: vs(t, k, 'net_h', money), def: 'Paid orders, less refunds and void reversals, VAT included.' },
    { label: 'Paid orders', value: num(c.paid_n), sub: vs(t, k, 'paid_n', num) },
    { label: 'Average order value', value: money(c.aov_h), sub: vs(t, k, 'aov_h', money) },
    { label: 'Discount rate', value: pct(c.disc_rate), sub: vs(t, k, 'disc_rate', pct, { pp: true, invert: true }) },
    { label: 'Refunds (SAR)', value: money(refunds(c)), sub: k.prev ? <Delta cur={refunds(c)} prev={refunds(k.prev)} invert vs={money(refunds(k.prev))} /> : `${num(c.refund_records)} ${t('records')}` },
    { label: 'Cancellation rate', value: pct(c.cancel_rate), sub: vs(t, k, 'cancel_rate', pct, { pp: true, invert: true }) },
    { label: 'Delivery apps share', value: pct(c.apps_share), sub: vs(t, k, 'apps_share', pct, { pp: true }) },
    { label: 'Net sales ex VAT (SAR)', value: money(c.net_ex_vat_h), sub: vs(t, k, 'net_ex_vat_h', money) },
  ];
}

/** A trend of the period, with the comparison period as dots; a day opens its orders (one branch) or the branches of that day. */
export function Trend({ p, cur, prev, keyName = 'net_h', name = 'Net sales', money: isMoney = true, go }: {
  p: SiPeriod; cur: Bucket[]; prev?: Bucket[] | null; keyName?: string; name?: string; money?: boolean; go?: SiTabProps['go'];
}) {
  const { lang } = useSession();
  const gran = granOf(cur);
  const v = (b: Bucket | undefined) => { const x = b?.[keyName]; return x == null ? null : isMoney ? Number(x) / 100 : Number(x); };
  const open = go && gran === 'day' ? (i: number) => {
    const d = cur[i].key;
    if (p.branches?.length === 1) router.push({ pathname: '/si/day', params: { branch: p.branches[0], date: d } });
    else go({ tab: 'branches', preset: 'p_custom', from: d, to: d });
  } : undefined;
  return <Columns cats={cur.map((b) => bucketLabel(b, gran, lang))} bars={[{ name, values: cur.map(v) }]}
    line={prev ? { name: 'Comparison period', values: cur.map((_, i) => v(prev[i])) } : undefined} fmt={(x) => (x == null ? '—' : num(x, isMoney ? 2 : 0))} onOpen={open} />;
}

export function AlertLine({ a }: { a: SiAlert }) {
  const { t, lang, } = useSession();
  return (
    <Pressable onPress={() => router.push({ pathname: '/si/alert', params: { key: a.alert_key } })} style={({ pressed }) => [os.line, { alignItems: 'flex-start' }, pressed && { opacity: 0.7 }]} accessibilityRole="button">
      <View style={{ flex: 1, gap: 4 }}>
        <View style={[os.row, { flexWrap: 'wrap' }]}><Badge label={t(a.severity)} tone={SI_SEV_TONE[a.severity] ?? 'plain'} /><Badge label={t(a.category)} dot={false} /><Badge label={t(triageLabel(a.triage.status))} dot={false} /></View>
        <T weight="600">{(lang === 'ar' && a.title_ar) || a.title_en}</T>
      </View>
      <T color={color.ink4}>›</T>
    </Pressable>
  );
}

const rankCols = (meta: SiMeta, lang: string, cmp: boolean) => [
  ['Branch', (r: SiRow) => branchName(meta, String(r.lw_branch), lang)], ['Net sales (SAR)', (r: SiRow) => csvSar(r.net_h)],
  ...(cmp ? [['Change on the comparison', (r: SiRow) => csvRate(r.prev_net_h ? (Number(r.net_h) - Number(r.prev_net_h)) / Math.abs(Number(r.prev_net_h)) : null)]] : []),
  ['Paid orders', (r: SiRow) => Number(r.paid_n)], ['Average order value (SAR)', (r: SiRow) => csvSar(r.aov_h == null ? null : Math.round(Number(r.aov_h)))], ['Discount rate', (r: SiRow) => csvRate(r.disc_rate)],
  ['Cancellation rate', (r: SiRow) => csvRate(r.cancel_rate)], ['Refunds (SAR)', (r: SiRow) => csvSar(r.refunds_h == null ? null : Math.abs(Number(r.refunds_h)))],
  ['Delivery apps share', (r: SiRow) => csvRate(r.apps_share)], ['Call center share', (r: SiRow) => csvRate(r.cc_share)], ['Trading days', (r: SiRow) => Number(r.days)],
] as [string, (r: SiRow) => string | number | null][];

function Ranking({ rows, p, meta, go }: { rows: SiRow[]; p: SiPeriod; meta: SiMeta; go: SiTabProps['go'] }) {
  const { t, lang } = useSession();
  return (
    <SiCard title={t('Branch ranking')} sub={t('Tap a branch for its detail.')} right={<SiCsv name="branch_ranking" period={p} cols={rankCols(meta, lang, !!p.cmp)} rows={rows} />}>
      <RowList rows={rows} title={(r) => `${rows.indexOf(r) + 1}. ${branchName(meta, String(r.lw_branch), lang)}`} main={(r) => money(r.net_h as number)}
        figures={(r) => [['Change on the comparison', delta(r.net_h as number, r.prev_net_h as number | null)?.text ?? ''], ['Paid orders', num(r.paid_n as number)], ['Average order value', money(r.aov_h as number)],
          ['Discount rate', pct(r.disc_rate as number)], ['Cancellation rate', pct(r.cancel_rate as number)], ['Refunds', money(r.refunds_h == null ? null : Math.abs(Number(r.refunds_h)))],
          ['Delivery apps share', pct(r.apps_share as number)], ['Call center share', pct(r.cc_share as number)], ['Trading days', num(r.days as number)]]}
        onOpen={(r) => go({ tab: 'branches', focus: String(r.lw_branch) })} />
    </SiCard>
  );
}

// ── Overview ──
interface Overview { period: SiPeriod; kpis: Kpis; trend: Bucket[]; trend_prev: Bucket[] | null; ranking: SiRow[]; channels: { channel_group: string; channel: string; n: number; v: number }[] }
export function SiOverviewTab({ f, meta, go, onPeriod }: SiTabProps) {
  const { t } = useSession();
  const r = useSi<Overview>('overview', siQs(f), onPeriod);
  const al = useSi<SiAlerts & { period?: undefined }>('alerts', `status=active&branches=${encodeURIComponent(f.branches)}`, () => undefined);
  if (r.isPending) return <Loading />;
  if (r.isError) return <Failed error={r.error} retry={() => { void r.refetch(); }} />;
  const d = r.data, P = d.period, mix = d.kpis.cur;
  const tot = d.channels.reduce((s, c) => s + c.v, 0);
  const types: [string, number][] = [['Pickup and in store', Number(mix.pickup_n) || 0], ['Delivery (apps and generic)', Number(mix.delivery_n) || 0], ['Driver-named', Number(mix.driver_n) || 0]];
  const tn = types.reduce((s, [, n]) => s + n, 0);
  const alerts = al.data?.alerts.slice(0, 6) ?? [];
  return <>
    <Tiles items={kpiTiles(t, d.kpis)} />
    <SiCard title={t('Trend: net sales')} sub={t(P.days > 120 ? 'By week (Sunday to Saturday)' : 'By business day')}><Trend p={P} cur={d.trend} prev={d.trend_prev} go={go} /></SiCard>
    {al.data ? <SiCard title={t('Top alerts')} sub={al.data.target_biz_date ? `${al.data.counts?.active ?? alerts.length} ${t('open')} · ${t('business day')} ${day(al.data.target_biz_date)}` : undefined}
      right={<Pressable onPress={() => go({ tab: 'alerts' })} accessibilityRole="link"><T size="sm" weight="600" color={color.accent}>{t('See all')}</T></Pressable>}>
      {alerts.length ? <View>{alerts.map((a) => <AlertLine key={a.alert_key} a={a} />)}</View> : <T muted>{t('No open alerts.')}</T>}
    </SiCard> : null}
    <Ranking rows={d.ranking} p={P} meta={meta} go={go} />
    <SiCard title={t('Channel mix')} sub={t('Paid orders only')} right={<SiCsv name="channel_mix" period={P} rows={d.channels as unknown as SiRow[]}
      cols={[['Channel', (c) => String(c.channel)], ['Group', (c) => String(c.channel_group)], ['Paid orders', (c) => Number(c.n)], ['Gross sales (SAR)', (c) => csvSar(c.v)], ['Share of sales', (c) => csvRate(tot ? Number(c.v) / tot : null)]]} />}>
      <RowList rows={d.channels as unknown as SiRow[]} title={(c) => t(String(c.channel))} main={(c) => money(c.v as number)}
        figures={(c) => [['Group', t(String(c.channel_group))], ['Paid orders', num(c.n as number)], ['Share of sales', pct(tot ? Number(c.v) / tot : null)]]} />
    </SiCard>
    <SiCard title={t('Order type mix')} sub={t('Paid orders by order type. A driver-named order is one whose order type is a driver’s name.')}>
      {types.map(([l, n]) => <View key={l} style={{ gap: 4 }}>
        <View style={os.row}><T size="sm" style={{ flex: 1 }}>{t(l)}</T><T size="sm" weight="700">{`${num(n)} · ${pct(tn ? n / tn : null)}`}</T></View>
        <View style={{ height: 8, borderRadius: 4, backgroundColor: color.line, overflow: 'hidden' }}><View style={{ width: `${tn ? (n / tn) * 100 : 0}%`, height: 8, backgroundColor: color.accent }} /></View>
      </View>)}
    </SiCard>
  </>;
}

// ── Sales ──
interface Sales { period: SiPeriod; kpis: Kpis; trend: (Bucket & { growth: number | null; growth_partial: boolean })[]; trend_prev: Bucket[] | null; channel_share: ChannelShare;
  growth: { month: string; net_h: number | null; ly_net_h: number | null }[]; reconciliation: { branch_days: number; exact: number; from: string | null; to: string | null } }
export function SiSalesTab({ f, go, onPeriod }: SiTabProps) {
  const { t, lang } = useSession();
  const r = useSi<Sales>('sales', siQs(f), onPeriod);
  if (r.isPending) return <Loading />;
  if (r.isError) return <Failed error={r.error} retry={() => { void r.refetch(); }} />;
  const d = r.data, P = d.period;
  const gl = { day: 'Day', week: 'Week', month: 'Month' }[P.gran] ?? 'Day';
  const gw = P.gran === 'month' ? 'month' : P.gran === 'week' ? 'week' : 'day';
  const cats = d.trend.map((b) => bucketLabel(b, P.gran, lang));
  const share = shareRows(d.channel_share);
  const rc = d.reconciliation;
  const label = (b: Bucket) => (P.gran === 'month' ? month(b.key, lang) : P.gran === 'week' ? range(b.from, b.to, lang) : day(b.key, lang));
  return <>
    <Tiles items={kpiTiles(t, d.kpis)} />
    <SiCard title={t('Trend: net sales')} sub={t(`By ${gw}`)}><Trend p={P} cur={d.trend} prev={d.trend_prev} go={go} /></SiCard>
    <SiCard title={t('Sales by channel')} sub={t('Gross sales of paid orders, by channel group')}>
      <Columns cats={cats} fmt={(x) => (x == null ? '—' : num(x, 2))} bars={[['In-store POS', 'pos_h'], ['Call center', 'cc_h'], ['Delivery apps', 'apps_h'], ['LazyWait API (other)', 'api_h']]
        .map(([n, k]) => ({ name: n, values: d.trend.map((b) => Number(b[k] ?? 0) / 100) }))} />
    </SiCard>
    <SiCard title={t('Channel share')} sub={t('Paid orders only. Delivery apps are listed one by one under their group.')} right={<SiCsv name="channel_share" period={P} rows={share as unknown as SiRow[]}
      cols={[['Channel', (x) => String(x.channel)], ['Level', (x) => (x.level === 'app' ? 'Delivery app' : 'Channel group')], ['Share of sales', (x) => csvRate(x.share_v)],
        ...(d.channel_share.prev ? [['Share of sales (comparison)', (x: SiRow) => csvRate(x.prev_share)] as [string, (x: SiRow) => string | number]] : []),
        ['Gross sales (SAR)', (x) => csvSar(x.v)], ['Share of orders', (x) => csvRate(x.share_n)], ['Paid orders', (x) => Number(x.n)]]} />}>
      <RowList rows={share as unknown as SiRow[]} title={(x) => (x.level === 'app' ? `   ↳ ${String(x.channel)}` : t(String(x.channel)))} main={(x) => pct(x.share_v as number)}
        figures={(x) => [['Change on the comparison', d.channel_share.prev ? delta(x.share_v as number, x.prev_share as number | null, { pp: true })?.text ?? '—' : ''], ['Gross sales', money(x.v as number)], ['Share of orders', pct(x.share_n as number)], ['Paid orders', num(x.n as number)]]} />
    </SiCard>
    <SiCard title={t(`Sales by ${gw}`)} sub={t('A partial first or last period is marked, and so is its change.')} right={<SiCsv name={`sales_${P.gran}`} period={P} rows={d.trend as unknown as SiRow[]}
      cols={[[gw === 'day' ? 'Business day' : gl, (b) => String(b.key)], ['Paid orders', (b) => Number(b.paid_n)], ['Gross sales (SAR)', (b) => csvSar(b.gross_h)], ['Discounts incl. VAT (SAR)', (b) => csvSar(b.disc_incl_h)],
        ['Refunds (SAR)', (b) => csvSar(Math.abs(Number(b.refunds_h)))], ['Net sales (SAR)', (b) => csvSar(b.net_h)], ['VAT (SAR)', (b) => csvSar(b.vat_h)], ['Net sales ex VAT (SAR)', (b) => csvSar(b.net_ex_vat_h)],
        ['Average order value (SAR)', (b) => csvSar(b.aov_h == null ? null : Math.round(Number(b.aov_h)))], ['Change on the row before', (b) => csvRate(b.growth)], ['In-store POS share', (b) => csvRate(b.pos_share)],
        ['Call center share', (b) => csvRate(b.cc_share)], ['Delivery apps share', (b) => csvRate(b.apps_share)], ['LazyWait API (other) share', (b) => csvRate(b.api_share)]]} />}>
      <RowList rows={[...d.trend].reverse() as unknown as SiRow[]} title={(b) => `${label(b as unknown as Bucket)}${b.partial ? ` · ${t('Partial')}` : ''}`} main={(b) => money(b.net_h as number)}
        figures={(b) => [['Paid orders', num(b.paid_n as number)], ['Gross sales', money(b.gross_h as number)], ['Discounts', money(b.disc_incl_h as number)], ['Refunds', money(Math.abs(Number(b.refunds_h)))],
          ['VAT', money(b.vat_h as number)], ['Average order value', money(b.aov_h as number)], ['Change on the row before', b.growth == null ? '—' : `${pct(b.growth as number)}${b.growth_partial ? ` (${t('Partial')})` : ''}`]]} />
    </SiCard>
    <SiCard title={t('Growth: complete months against the same month last year')} sub={t('The last 14 complete months, for the branches chosen; the period filter does not apply. Branches that did not trade last year make growth look larger.')}>
      <Columns cats={d.growth.map((g) => ({ short: month(g.month, lang, true), full: `${month(g.month, lang)}${g.ly_net_h && g.net_h != null ? ` · ${t('Growth')} ${pct((g.net_h - g.ly_net_h) / Math.abs(g.ly_net_h))}` : ''}` }))}
        fmt={(x) => (x == null ? '—' : num(x, 2))} bars={[{ name: 'Net sales', values: d.growth.map((g) => (g.net_h == null ? null : g.net_h / 100)) }, { name: 'Same month last year', values: d.growth.map((g) => (g.ly_net_h == null ? null : g.ly_net_h / 100)) }]} />
    </SiCard>
    <SiCard title={t('Definitions')}>
      {['Net sales = paid orders, less refunds and void reversals, VAT included.', 'Gross sales = the total of paid orders.', 'Discounts incl. VAT = the recorded discount (before VAT) × 1.15.',
        'VAT = the VAT recorded on paid, refunded and void-reversal orders.'].map((x) => <T key={x} size="sm">{`• ${t(x)}`}</T>)}
      <T size="sm">{`• ${t('Reconciliation:')} ${rc.branch_days ? t('{a} of {b} branch-days match LazyWait’s own daily totals exactly ({p}).', { a: num(rc.exact), b: num(rc.branch_days), p: range(rc.from ?? '', rc.to ?? '', lang) }) : t('No day has been checked against LazyWait’s own totals yet.')}`}</T>
    </SiCard>
  </>;
}

// ── Branches ──
interface Branches { period: SiPeriod; ranking: SiRow[]; weeks: { from: string; to: string; last_week_partial: boolean; net_h: Record<string, Record<string, number>> };
  mix: { lw_branch: string; pickup_n: number; delivery_n: number; driver_n: number }[];
  focus?: { lw_branch: string; kpis: Kpis; trend: Bucket[]; channels: { channel: string; n: number; v: number }[]; products: SiRow[]; drivers: { driver_name: string; n: number; v: number }[]; hours: HourGrid } }
export function SiBranchesTab({ f, meta, params, go, onPeriod }: SiTabProps) {
  const { t, lang } = useSession();
  const r = useSi<Branches>('branches', siQs(f, { focus: params.focus ?? '' }), onPeriod);
  if (r.isPending) return <Loading />;
  if (r.isError) return <Failed error={r.error} retry={() => { void r.refetch(); }} />;
  const d = r.data, P = d.period, F = d.focus;
  const weeks: string[] = [];
  for (let w = d.weeks.from; w <= d.weeks.to; w = new Date(Date.parse(`${w}T00:00:00Z`) + 7 * 864e5).toISOString().slice(0, 10)) weeks.push(w);
  const ids = Object.keys(d.weeks.net_h).filter((id) => meta.branches.some((b) => b.lw_id === id && !b.ignored)).sort((a, b) => branchName(meta, a, lang).localeCompare(branchName(meta, b, lang)));
  const b = F ? meta.branches.find((x) => x.lw_id === F.lw_branch) : undefined;
  const cut = b?.cutoff_hour ?? meta.branches[0]?.cutoff_hour ?? 4;
  const hg = F ? hourGrid(F.hours, cut) : null;
  const mix = [...d.mix].sort((a, c) => (c.pickup_n + c.delivery_n + c.driver_n) - (a.pickup_n + a.delivery_n + a.driver_n));
  return <>
    {F ? <SiCard title={branchName(meta, F.lw_branch, lang)} sub={[b?.city, `${t('Trading since')} ${day(b?.first_biz_date, lang)}`, t('Business day ends at {h}:00', { h: String(cut).padStart(2, '0') })].filter(Boolean).join(' · ')}
      right={<Pressable onPress={() => go({ focus: '' })} accessibilityRole="button"><T size="sm" weight="600" color={color.accent}>{t('Close')}</T></Pressable>}>
      {b?.previous_names?.length ? <Note tone="info">{`${t('This branch was renamed. Earlier names:')} ${b.previous_names.map((p) => [p.name_en, p.name_ar].filter(Boolean).join(' / ')).join('; ')}`}</Note> : null}
      <Tiles items={kpiTiles(t, F.kpis)} />
      <Trend p={P} cur={F.trend} go={(x) => { if (x.from) router.push({ pathname: '/si/day', params: { branch: F.lw_branch, date: x.from } }); }} />
      <T weight="700">{t('Channel mix')}</T>
      <RowList rows={F.channels as unknown as SiRow[]} title={(c) => t(String(c.channel))} main={(c) => money(c.v as number)} figures={(c) => [['Paid orders', num(c.n as number)]]} />
      <T weight="700">{t('Drivers')}</T>
      <RowList rows={F.drivers as unknown as SiRow[]} empty="No driver-named orders in this period." title={(x) => exactName(String(x.driver_name))} main={(x) => money(x.v as number)} figures={(x) => [['Paid orders', num(x.n as number)]]}
        onOpen={(x) => router.push({ pathname: '/si/driver', params: { name: String(x.driver_name), ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)), branches: F.lw_branch } })} />
      <T weight="700">{t('Best-selling products')}</T>
      <RowList rows={F.products} empty="No menu lines read for this period yet." title={(x) => String((lang === 'ar' && x.name_ar) || x.name)} main={(x) => money(x.sales_ex_vat_h as number)}
        figures={(x) => [['Units', num(Number(x.qty_m) / 1000)], ['Share', pct(x.share as number)], ['Orders', num(x.orders as number)]]} />
      <T weight="700">{t('Orders by weekday and hour')}</T>
      <T size="xs" muted>{`${t('Average paid orders per weekday,')} ${range(F.hours.from, F.hours.to, lang)}. ${t('A night order after midnight counts on the business day it belongs to.')}`}</T>
      {hg ? <Heat rows={SI_WD.map((w) => t(w))} cols={hg.hours.map((h) => String(h).padStart(2, '0'))} vals={hg.vals} fmt={(v) => num(v, 1)} /> : null}
    </SiCard> : null}
    <Ranking rows={d.ranking} p={P} meta={meta} go={go} />
    <SiCard title={t('Branch comparison: the last 8 weeks')} sub={`${t('Net sales (SAR) per week, Sunday to Saturday, up to')} ${day(d.weeks.to, lang)}. ${d.weeks.last_week_partial ? t('* The last week is not complete.') : ''} ${t('The period filter does not apply.')}`}>
      <Heat rows={ids.map((id) => branchName(meta, id, lang))} cols={weeks.map((w, i) => `${day(w, lang).split(' ').slice(0, 2).join(' ')}${i === weeks.length - 1 && d.weeks.last_week_partial ? '*' : ''}`)}
        vals={ids.map((id) => weeks.map((w) => d.weeks.net_h[id]?.[w] ?? null))} fmt={(v) => num(v / 100)} head={t('Branch')} />
    </SiCard>
    <SiCard title={t('Order type mix by branch')} sub={t('Paid orders by order type')} right={<SiCsv name="order_type_mix" period={P} rows={mix as unknown as SiRow[]}
      cols={[['Branch', (x) => branchName(meta, String(x.lw_branch), lang)], ['Pickup and in store', (x) => Number(x.pickup_n)], ['Delivery (apps and generic)', (x) => Number(x.delivery_n)], ['Driver-named', (x) => Number(x.driver_n)]]} />}>
      <RowList rows={mix as unknown as SiRow[]} title={(x) => branchName(meta, String(x.lw_branch), lang)}
        main={(x) => { const n = Number(x.pickup_n) + Number(x.delivery_n) + Number(x.driver_n); return pct(n ? (Number(x.delivery_n) + Number(x.driver_n)) / n : null); }}
        figures={(x) => [['Pickup and in store', num(x.pickup_n as number)], ['Delivery (apps and generic)', num(x.delivery_n as number)], ['Driver-named', num(x.driver_n as number)]]} />
      <T size="xs" muted>{t('The figure on the right is the delivery share.')}</T>
    </SiCard>
  </>;
}

// ── Products ──
interface Product extends SiRow { item: string; name: string; name_ar: string | null; category_en: string | null; category_ar: string | null; qty_m: number; sales_ex_vat_h: number; share: number | null; orders: number; branches: number }
interface Products { period: SiPeriod; coverage: { paid: number; with_items: number; first_day: string | null }; top: { rows: Product[] }; lowest: { rows: Product[] };
  by_branch: { item: string; lw_branch: string; qty_m: number }[]; categories: { m: string; cat: string; v: number }[]; by_type: { item: string; t: string; qty_m: number }[]; item: string | null; item_daily: { d: string; qty_m: number }[] }
export function SiProductsTab({ f, meta, params, go, onPeriod }: SiTabProps) {
  const { t, lang } = useSession();
  const r = useSi<Products>('products', siQs(f, { item: params.item ?? '' }), onPeriod);
  if (r.isPending) return <Loading />;
  if (r.isError) return <Failed error={r.error} retry={() => { void r.refetch(); }} />;
  const d = r.data, P = d.period, cov = d.coverage;
  const share = cov.paid ? cov.with_items / cov.paid : null;
  const note = <Note tone={share != null && share < 0.99 ? 'warn' : 'info'}>{t('Menu lines are read from LazyWait order by order (the night pass). In this period {a} of {b} paid orders have their lines ({p}). Products figures cover only those orders. The archive before December 2026 has no menu lines. Cost and profit are on the Menu profit tab.', { a: num(cov.with_items), b: num(cov.paid), p: pct(share) })}</Note>;
  if (!cov.with_items) return <>{note}<T muted>{t('No menu lines for this period yet.')}</T></>;
  const nm = (x: { name: string; name_ar: string | null }) => (lang === 'ar' && x.name_ar) || x.name;
  const cols: [string, (x: SiRow) => string | number | null][] = [['Product', (x) => String(x.name)], ['Units', (x) => Number(x.qty_m) / 1000], ['Sales ex VAT (SAR)', (x) => csvSar(x.sales_ex_vat_h)],
    ['Share', (x) => csvRate(x.share)], ['Orders', (x) => Number(x.orders)], ['Branches', (x) => Number(x.branches)], ['Category', (x) => String((lang === 'ar' && x.category_ar) || x.category_en || '')]];
  const list = (rows: Product[]) => <RowList rows={rows} title={(x) => nm(x as Product)} main={(x) => money(x.sales_ex_vat_h as number)}
    figures={(x) => [['Units', num(Number(x.qty_m) / 1000)], ['Share', pct(x.share as number)], ['Orders', num(x.orders as number)], ['Branches', num(x.branches as number)], ['Category', String((lang === 'ar' && x.category_ar) || x.category_en || '')]]} />;
  const top = d.top.rows.slice(0, 12);
  const brIds = [...new Set(d.by_branch.map((x) => x.lw_branch))].sort((a, b) => branchName(meta, a, lang).localeCompare(branchName(meta, b, lang)));
  const bb = new Map(d.by_branch.map((x) => [`${x.item}|${x.lw_branch}`, x.qty_m / 1000]));
  const months = [...new Set(d.categories.map((c) => c.m))].sort();
  const catTot = new Map<string, number>();
  d.categories.forEach((c) => catTot.set(c.cat, (catTot.get(c.cat) || 0) + c.v));
  const cats = [...catTot.keys()].sort((a, b) => (catTot.get(b) ?? 0) - (catTot.get(a) ?? 0));
  const cm = new Map(d.categories.map((c) => [`${c.m}|${c.cat}`, c.v]));
  const L = P.range.last_complete_biz_date;
  const partial = P.to.slice(0, 7) === L.slice(0, 7) && new Date(Date.parse(`${P.to}T00:00:00Z`) + 864e5).toISOString().slice(0, 7) === P.to.slice(0, 7) ? P.to.slice(0, 7) : null;
  const bt = new Map(d.by_type.map((x) => [`${x.item}|${x.t}`, x.qty_m / 1000]));
  const t10 = top.slice(0, 10);
  return <>
    {note}
    <SiCard title={t('Best-selling products')} sub={t('By sales before VAT; refunded lines left out')} right={<SiCsv name="top_products" period={P} cols={cols} rows={d.top.rows} />}>{list(d.top.rows)}</SiCard>
    <SiCard title={t('Lowest-selling products')} sub={t('Fewest units, among products sold in at least 3 of the branches chosen (or all of them, if fewer)')} right={<SiCsv name="lowest_products" period={P} cols={cols} rows={d.lowest.rows} />}>{list(d.lowest.rows)}</SiCard>
    <SiCard title={t('Units by branch')} sub={t('The top 12 products')}>
      <Heat rows={top.map(nm)} cols={brIds.map((id) => branchName(meta, id, lang))} vals={top.map((x) => brIds.map((id) => bb.get(`${x.item}|${id}`) ?? null))} fmt={(v) => num(v)} />
    </SiCard>
    <SiCard title={t('Category mix by month')} sub={`${t('Sales before VAT (SAR).')} ${partial ? t('* Month in progress.') : ''}`}>
      <Heat rows={cats.map((c) => t(c))} cols={months.map((m) => `${month(m, lang, true)}${m === partial ? '*' : ''}`)} vals={cats.map((c) => months.map((m) => { const v = cm.get(`${m}|${c}`); return v == null ? null : v / 100; }))} fmt={(v) => num(v)} />
    </SiCard>
    <SiCard title={t('Daily units of one product')}>
      <Choose label={t('Product')} value={d.item ?? ''} options={d.top.rows.map((x) => ({ value: x.item, label: nm(x) }))} onChange={(v) => go({ item: v })} />
      <Columns cats={d.item_daily.map((x) => ({ short: x.d.slice(8), full: day(x.d, lang) }))} bars={[{ name: 'Units', values: d.item_daily.map((x) => x.qty_m / 1000) }]} fmt={(x) => num(x)} />
    </SiCard>
    <SiCard title={t('Products by order type')} sub={t('Units, top 10 products')}>
      <Heat rows={t10.map(nm)} cols={SI_TYPES.map((x) => t(SI_TYPE_LABEL[x]))} vals={t10.map((x) => SI_TYPES.map((ty) => bt.get(`${x.item}|${ty}`) ?? null))} fmt={(v) => num(v)} />
    </SiCard>
  </>;
}
