// Marketing tabs, part two: the branches post, the offer check and phone orders (sales from LazyWait).
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { goOffer, useDone, useShareText, type Go } from '@/components/MktTabs';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { Heat } from '@/components/SiUi';
import { Stat, Stats } from '@/components/StockUi';
import { Badge, Button, Card, Loading, Note, T } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { PHONE_HOURS, WD, WEEK_ORDER, igNum, mkMoney, mkPct, offerBranches, phoneGrid, share,
  type IgBranch, type MkOffer, type MkOfferCheck, type MkPhone } from '@/lib/mkt-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

const day = (d?: string | null) => (d ? fmtDate(d) : '—');
const tone = (x: number | null | undefined) => (x == null ? undefined : x >= 0 ? color.ok : color.bad);
const Line = ({ label, value, c }: { label: string; value: string; c?: string }) => (
  <View style={os.line}><T size="sm" muted style={{ flex: 1 }}>{label}</T><T size="sm" weight="500" color={c}>{value}</T></View>
);

export function MktBranches() {
  const { t } = useSession();
  const shareText = useShareText();
  const done = useDone();
  const qc = useQueryClient();
  const r = useQuery({ queryKey: ['mkt', 'branches'], queryFn: () => api<{ rows: IgBranch[]; caption_ar: string; caption_en: string }>('GET', '/api/instagram/branches') });
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const [busy, setBusy] = useState(false);
  if (r.isPending) return <Loading />;
  if (r.isError) return <Failed error={r.error} retry={() => { void r.refetch(); }} />;
  const d = r.data;
  const edit = (x: IgBranch) => setSheet({
    title: x.branch_name, ok: t('Save'), done: 'Saved',
    fields: [
      { name: 'name_ar', label: t('Arabic name'), value: x.name_ar ?? '' },
      { name: 'area', label: t('Area or district'), value: x.area ?? '' },
      { name: 'hours', label: t('Opening hours'), value: x.hours ?? '', placeholder: '4 PM – 3 AM' },
      { name: 'delivery_apps', label: t('Delivery apps'), value: x.delivery_apps ?? '' },
      { name: 'map_url', label: t('Map link'), value: x.map_url ?? '', placeholder: 'https://maps.app.goo.gl/...' },
      { name: 'show', label: t('Show in the post'), kind: 'choose', required: true, value: Number(x.show_in_post) ? 'yes' : 'no', options: [{ value: 'yes', label: t('Yes') }, { value: 'no', label: t('No') }] },
    ],
    save: async (v) => { await api('PUT', `/api/instagram/branches/${x.branch_id}`, { name_ar: v.name_ar ?? '', area: v.area ?? '', hours: v.hours ?? '', delivery_apps: v.delivery_apps ?? '', map_url: v.map_url ?? '', show_in_post: v.show === 'yes' }); },
  });
  const plan = async () => {
    setBusy(true);
    try {
      await api('POST', '/api/instagram/branches/plan', {});
      await qc.invalidateQueries({ queryKey: ['mkt'] });
      Alert.alert(t('Added to the post plan'));
      router.setParams({ tab: 'plan' });
    } catch (e) { Alert.alert(t('Not sent'), t((e as Error).message)); } finally { setBusy(false); }
  };
  return <>
    {d.rows.map((b) => (
      <Pressable key={b.branch_id} accessibilityRole="button" onPress={() => edit(b)}>
        <Card title={b.branch_name} right={<Badge label={t(Number(b.show_in_post) ? 'In the post' : 'Not in the post')} tone={Number(b.show_in_post) ? 'ok' : 'plain'} />} bodyStyle={{ gap: 2 }}>
          {b.name_ar ? <T size="sm" style={{ writingDirection: 'rtl', textAlign: 'right' }}>{b.name_ar}</T> : null}
          <T size="xs" muted>{[b.area, b.hours, b.delivery_apps].filter(Boolean).join(' · ') || t('Tap to fill in')}</T>
        </Card>
      </Pressable>
    ))}
    <Card title={t('Arabic text')} right={<Button small kind="plain" icon="share-outline" label={t('Share the text')} onPress={() => shareText(d.caption_ar)} />}>
      <T size="sm" style={{ writingDirection: 'rtl', textAlign: 'right' }}>{d.caption_ar}</T>
    </Card>
    <Card title={t('English text')} right={<Button small kind="plain" icon="share-outline" label={t('Share the text')} onPress={() => shareText(d.caption_en)} />}>
      <T size="sm" style={{ writingDirection: 'ltr', textAlign: 'left' }}>{d.caption_en}</T>
    </Card>
    <Button label={t('Add to the post plan for today')} icon="calendar-outline" busy={busy} onPress={() => { void plan(); }} />
    <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); done(msg); }} />
  </>;
}

export function MktOffers({ offer, go }: { offer: string; go: Go }) {
  const { t } = useSession();
  const r = useQuery({ queryKey: ['mkt', 'offers'], queryFn: () => api<{ offers: MkOffer[]; last_day: string | null }>('GET', '/api/marketing/offers') });
  const id = offer || (r.data?.offers[0] ? String(r.data.offers[0].id) : '');
  const c = useQuery({ queryKey: ['mkt', 'offer-check', id], enabled: !!id, queryFn: () => api<MkOfferCheck>('GET', `/api/marketing/offers/${encodeURIComponent(id)}/check`) });
  if (r.isPending) return <Loading />;
  if (r.isError) return <Failed error={r.error} retry={() => { void r.refetch(); }} />;
  const k = c.data;
  return <>
    <View style={os.row}><View style={{ flex: 1 }} /><Button small label={t('Record an offer')} icon="add" onPress={() => goOffer()} /></View>
    {r.data.offers.length ? r.data.offers.map((o) => {
      const n = offerBranches(o).length;
      const on = String(o.id) === id;
      return (
        <Pressable key={o.id} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => go({ offer: String(o.id) })}>
          <Card title={o.name} right={on ? <Badge label={t('Shown below')} tone="info" /> : undefined} style={on ? { borderColor: color.accent, borderWidth: 1.5 } : undefined} bodyStyle={{ gap: 2 }}>
            <T size="xs" muted>{`${day(o.start_day)} – ${day(o.end_day)} · ${n ? `${n} ${t('branches')}` : t('Every branch')}${o.code ? ` · ${o.code}` : ''}${o.web_show ? ` · ${t('Shown to customers')}` : ''}`}</T>
            <View style={[os.row, { marginTop: 4 }]}><Button small kind="plain" icon="create-outline" label={t('Edit')} onPress={() => goOffer(o.id)} /></View>
          </Card>
        </Pressable>
      );
    }) : <Empty icon="pricetags-outline" text={t('No offers recorded yet')} />}
    {id ? c.isPending ? <Loading /> : c.isError ? <Failed error={c.error} retry={() => { void c.refetch(); }} /> : k ? <>
      {k.last_day ? null : <Note tone="warn">{t('No LazyWait sales in the ERP yet. Connect LazyWait in Settings first.')}</Note>}
      {k.during_complete ? null : <Note tone="warn">{`${t('The offer is not over, or its days are not in the ERP yet. Sales are in up to')} ${day(k.last_day)}.`}</Note>}
      <Card title={k.offer.name} bodyStyle={{ gap: space.sm }}>
        <T size="xs" muted>{`${t('Before')}: ${day(k.before.from)} – ${day(k.before.to)} · ${t('During')}: ${day(k.during.from)} – ${day(k.during.to)} · ${t('After')}: ${day(k.after.from)} – ${day(k.after.to)}${k.after_ready ? '' : ` ${t('(not in yet)')}`}`}</T>
        <Stats>
          <Stat value={mkPct(k.total.sales_change)} label={t('Sales change, offer branches')} hot />
          <Stat value={mkPct(k.total.orders_change)} label={t('Orders change, offer branches')} />
          {k.others ? <Stat value={mkPct(k.others.sales_change)} label={t('Sales change, other branches')} /> : null}
          {k.others ? <Stat value={mkPct(k.lift)} label={t('Difference made by the offer')} /> : null}
          {k.after_ready ? <Stat value={mkPct(k.total.after_sales_change)} label={t('Sales after the offer, against before')} /> : null}
        </Stats>
        {k.links?.length ? <T size="xs" muted>{t('Visits to this offer’s links on its days')}</T> : null}
        {(k.links ?? []).map((l) => (
          <Pressable key={l.id} accessibilityRole="link" onPress={() => go({ tab: 'links', link: String(l.id) })}>
            <Line label={`${l.name} ›`} value={`${igNum(l.visits)}${l.scans ? ` · ${t('From the QR code')}: ${igNum(l.scans)}` : ''}`} />
          </Pressable>
        ))}
        {k.all_branches ? <T size="xs" muted>{t('Every branch had this offer, so there is nothing to compare it with. A season or holiday can look like an offer effect.')}</T> : null}
      </Card>
      {k.branches.length ? k.branches.map((b) => (
        <Card key={b.lw_branch} title={b.name_en || b.lw_branch} right={b.new_branch ? <Badge label={t('New')} tone="info" /> : undefined} bodyStyle={{ gap: 4 }}>
          <Line label={t('Orders a day, before → during')} value={`${b.before.orders_per_day.toFixed(1)} → ${b.during.orders_per_day.toFixed(1)}`} />
          <Line label={t('Orders change')} value={mkPct(b.orders_change)} c={tone(b.orders_change)} />
          <Line label={t('Sales a day (SAR), before → during')} value={`${mkMoney(b.before.sales_per_day_h)} → ${mkMoney(b.during.sales_per_day_h)}`} />
          <Line label={t('Sales change')} value={mkPct(b.sales_change)} c={tone(b.sales_change)} />
          <Line label={t('Average order during (SAR)')} value={mkMoney(b.during.avg_ticket_h)} />
          <Line label={t('Discounted orders during')} value={share(b.during.discounted_share)} />
          {k.after_ready ? <Line label={t('Sales after, against before')} value={mkPct(b.after_sales_change)} c={tone(b.after_sales_change)} /> : null}
        </Card>
      )) : <T size="sm" muted>{t('No sales in these days')}</T>}
    </> : null : null}
  </>;
}

export function MktPhone() {
  const { t } = useSession();
  const r = useQuery({ queryKey: ['mkt', 'phone'], queryFn: () => api<MkPhone>('GET', '/api/marketing/phone-orders') });
  if (r.isPending) return <Loading />;
  if (r.isError) return <Failed error={r.error} retry={() => { void r.refetch(); }} />;
  const d = r.data;
  if (!d.last_day) return <Note tone="warn">{t('No LazyWait sales in the ERP yet. Connect LazyWait in Settings first.')}</Note>;
  return <>
    <Stats>
      <Stat value={igNum(d.orders)} label={t('Phone orders in the last 28 days')} hot />
      <Stat value={share(d.share)} label={t('Share of all sales')} />
      <Stat value={day(d.last_day)} label={t('Sales in up to')} />
    </Stats>
    <Note tone="info">{t('Missed calls: LazyWait has a call-centre module that sends a WhatsApp menu to every missed call, but it records no calls for SpicyMeal yet. Ask LazyWait to connect the 920031495 line to it; then missed calls and orders won back appear in LazyWait.')}</Note>
    <Card title={t('Average phone orders by day and hour')} bodyStyle={{ gap: space.sm }}>
      <Heat rows={WEEK_ORDER.map((w) => t(WD[w]))} cols={PHONE_HOURS.map(String)} vals={phoneGrid(d.grid)} fmt={(v) => v.toFixed(v < 1 ? 1 : 0)} />
      <T size="xs" muted>{t('Staff the phones for the darkest hours. Business days start at the branch cut-off hour.')}</T>
    </Card>
    <Card title={t('Phone orders by branch')} bodyStyle={{ gap: space.sm }}>
      {d.branches.length ? d.branches.map((b) => (
        <View key={b.lw_branch} style={{ gap: 2 }}>
          <View style={os.line}><T size="sm" weight="600" style={{ flex: 1 }}>{b.name_en || b.lw_branch}</T><T size="sm" weight="600">{igNum(b.orders)}</T></View>
          <T size="xs" muted>{`${t('28 days before')} ${igNum(b.prev_orders)} · ${t('Sales (SAR)')} ${mkMoney(b.sales_h)} · ${t('Share of the branch’s sales')} ${share(b.share_of_sales)}`}</T>
          <T size="xs" weight="600" color={tone(b.change)}>{`${t('Change on the 28 days before')}: ${mkPct(b.change)}`}</T>
        </View>
      )) : <T size="sm" muted>{t('No phone orders')}</T>}
    </Card>
  </>;
}
