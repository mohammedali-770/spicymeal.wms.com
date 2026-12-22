// Spicy Meal App tabs, part one: the day's overview, the order list, the menu (what is closed at a branch) and the branches.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { DateTimeField } from '@/components/DateTimeField';
import { FormSheet, type SheetField, type SheetSpec } from '@/components/FormSheet';
import { Chips, Empty, Failed, os } from '@/components/OrdersUi';
import { SearchBox, Stat, Stats } from '@/components/StockUi';
import { Badge, Button, Card, Loading, Note, T } from '@/components/ui';
import { api } from '@/lib/api';
import { SMA_DELIVERY_REASONS, SMA_ITEM_REASONS, SMA_MINUTES, SMA_PAY, SMA_STATUS, SMA_TONE, SMA_TYPE, menuItems, smaBranch, smaN, smaName, smaPaid, smaSar, smaTime,
  type SmaBranch, type SmaClosed, type SmaGroup, type SmaMenu, type SmaOrders, type SmaOverview } from '@/lib/sma-core';
import { useSession } from '@/lib/session';
import { color, radius, space } from '@/lib/theme';

export type Go = (x: Record<string, string>) => void;
export interface SmaStatus { connected: boolean; can_edit: boolean }

/** Whether the server has the app's address and key, and its ERP account for changes. */
export function useSmaStatus() {
  return useQuery({ queryKey: ['sma', 'status'], queryFn: () => api<SmaStatus>('GET', '/api/sma/status') });
}
export function NoEdit() {
  const { t } = useSession();
  return <Note tone="info">{t('Changes are not set up yet: the server needs the app\'s ERP account (SMA_ERP_EMAIL, SMA_ERP_PASSWORD, SMA_ERP_TOTP_SECRET).')}</Note>;
}
export function useSmaDone() {
  const { t } = useSession();
  const qc = useQueryClient();
  return (msg: string) => { void qc.invalidateQueries({ queryKey: ['sma'] }); if (msg) Alert.alert(t(msg)); };
}
export const Line = ({ label, value, c }: { label: string; value: ReactNode; c?: string }) => (
  <View style={os.line}><T size="sm" muted style={{ flex: 1 }}>{label}</T>{typeof value === 'string' ? <T size="sm" weight="500" color={c} style={{ flexShrink: 1, textAlign: 'right' }}>{value}</T> : value}</View>
);
export const StatusBadge = ({ s }: { s: string }) => {
  const { t } = useSession();
  return <Badge label={t(SMA_STATUS[s] ?? s)} tone={SMA_TONE[s] ?? 'plain'} />;
};
export const OnOff = ({ on }: { on: boolean }) => {
  const { t } = useSession();
  return <Badge label={t(on ? 'Turned on' : 'Turned off')} tone={on ? 'ok' : 'plain'} />;
};

/** Totals grouped by branch, order type, payment or day. */
export function GroupList({ title, rows, label }: { title: string; rows: SmaGroup[]; label: (g: SmaGroup) => string }) {
  const { t } = useSession();
  if (!rows.length) return null;
  return (
    <Card title={title}>
      {rows.map((g) => (
        <View key={g.key || '-'} style={[os.line, { paddingVertical: 6 }]}>
          <View style={{ flex: 1 }}>
            <T size="sm" weight="500" numberOfLines={2}>{label(g)}</T>
            <T size="xs" muted>{t('{n} orders', { n: smaN(g.orders) })}{g.cancelled ? ` · ${t('{n} cancelled', { n: smaN(g.cancelled) })}` : ''} · {t('Average')} {smaSar(g.average)}</T>
          </View>
          <T weight="700">{smaSar(g.total)}</T>
        </View>
      ))}
    </Card>
  );
}

/** The "close for a while" fields: how long, why, and a note. */
export const pauseFields = (t: (s: string) => string, reasons: [string, string][]): SheetField[] => [
  { name: 'minutes', label: t('How long'), kind: 'choose', required: true, value: '60', options: SMA_MINUTES.map(([v, l]) => ({ value: v, label: t(l) })) },
  { name: 'reason', label: t('Reason'), kind: 'choose', required: true, value: reasons[0][0], options: reasons.map(([v, l]) => ({ value: v, label: t(l) })) },
  { name: 'note', label: t('Note (optional)'), max: 300 },
];

export function SmaOverviewTab({ date, go }: { date: string; go: Go }) {
  const { t, lang } = useSession();
  const r = useQuery({ queryKey: ['sma', 'overview', date], queryFn: () => api<SmaOverview>('GET', `/api/sma/overview?date=${encodeURIComponent(date)}`) });
  if (r.isPending) return <Loading />;
  if (r.isError) return <Failed error={r.error} retry={() => { void r.refetch(); }} />;
  const d = r.data, x = d.totals;
  const openTotal = Object.values(d.open_now).reduce((a, b) => a + b, 0);
  const peak = Math.max(1, ...d.hours.map((h) => h.orders));
  const hours = d.hours.filter((h) => h.orders);
  return <>
    <View style={[os.row, { alignItems: 'center', gap: space.sm }]}>
      <T size="sm" weight="500" color={color.ink2}>{t('Date')}</T>
      <DateTimeField mode="date" label={t('Date')} value={d.date} onChange={(v) => v && go({ date: v })} />
      {d.date !== d.today ? <Button small kind="plain" label={t('Today')} onPress={() => go({ date: '' })} /> : null}
    </View>
    <Stats>
      <Stat value={smaN(x.orders)} label={t('Orders')} />
      <Stat value={smaSar(x.total)} label={t('Sales (SAR, with VAT)')} />
      <Stat value={smaSar(x.average)} label={t('Average order (SAR)')} />
      <Stat value={smaN(x.cancelled)} label={t('Cancelled')} hot={x.cancelled > 0} />
    </Stats>
    <Card title={t('Open right now')} right={<Button small kind="plain" label={`${t('Open orders')} (${smaN(openTotal)})`} onPress={() => go({ tab: 'orders', status: 'active', date: '' })} />}>
      <View style={[os.row, { flexWrap: 'wrap', gap: space.sm }]}>
        {Object.entries(d.open_now).map(([s, n]) => (
          <Pressable key={s} onPress={() => go({ tab: 'orders', status: s, date: '' })} style={st.chip} accessibilityRole="button">
            <StatusBadge s={s} /><T weight="700">{smaN(n)}</T>
          </Pressable>
        ))}
      </View>
    </Card>
    <GroupList title={t('By branch')} rows={d.by_branch} label={(g) => smaName(g, lang)} />
    <GroupList title={t('Delivery or pickup')} rows={d.by_type} label={(g) => t(SMA_TYPE[g.key] ?? g.key)} />
    <GroupList title={t('How customers paid')} rows={d.by_payment} label={(g) => t(SMA_PAY[g.key] ?? g.key)} />
    <Card title={t('Hour by hour')}>
      {hours.length ? hours.map((h) => (
        <View key={h.hour} style={[os.line, { gap: space.sm }]}>
          <T size="sm" style={{ width: 48 }}>{`${String(h.hour).padStart(2, '0')}:00`}</T>
          <View style={{ flex: 1, height: 8, borderRadius: 4, backgroundColor: color.line }}>
            <View style={{ width: `${Math.round((h.orders / peak) * 100)}%`, height: 8, borderRadius: 4, backgroundColor: color.accent }} />
          </View>
          <T size="sm" style={{ width: 36, textAlign: 'right' }}>{smaN(h.orders)}</T>
          <T size="sm" weight="600" style={{ width: 84, textAlign: 'right' }}>{smaSar(h.total)}</T>
        </View>
      )) : <T muted>{t('No orders on this day.')}</T>}
    </Card>
  </>;
}

export function SmaOrdersTab({ q, go }: { q: Record<string, string>; go: Go }) {
  const { t, lang } = useSession();
  const [words, setWords] = useState(q.q ?? '');
  const page = Math.max(0, parseInt(q.page ?? '', 10) || 0);
  const qs = new URLSearchParams({ status: q.status ?? '', branch: q.branch ?? '', type: q.type ?? '', date: q.date ?? '', q: q.q ?? '', page: page ? String(page) : '' }).toString();
  const r = useQuery({ queryKey: ['sma', 'orders', qs], queryFn: () => api<SmaOrders>('GET', `/api/sma/orders?${qs}`) });
  const statusChips: [string, string][] = [['', t('All')], ['active', t('Still open')], ...Object.entries(SMA_STATUS).map(([k, l]) => [k, t(l)] as [string, string])];
  const set = (x: Record<string, string>) => go({ ...x, page: '' });
  return <>
    <SearchBox value={words} onChange={setWords} placeholder={t('Order number, name or phone')} />
    {words !== (q.q ?? '') ? <Button small label={t('Find')} onPress={() => set({ q: words.trim() })} style={{ alignSelf: 'flex-start' }} /> : null}
    <Chips items={statusChips} value={q.status ?? ''} onChange={(v) => set({ status: v })} />
    <Chips items={[['', t('Delivery and pickup')], ['delivery', t('Delivery')], ['pickup', t('Pickup')]]} value={q.type ?? ''} onChange={(v) => set({ type: v })} />
    <Choose label={t('Branch')} value={q.branch ?? ''} none={t('All branches')} onChange={(v) => set({ branch: v })}
      options={(r.data?.branches ?? []).map((b) => ({ value: b.id, label: smaName(b, lang) }))} />
    <View style={[os.row, { alignItems: 'center', gap: space.sm }]}>
      <T size="sm" weight="500" color={color.ink2}>{t('Date')}</T>
      <DateTimeField mode="date" label={t('Date')} value={q.date ?? ''} onChange={(v) => set({ date: v })} />
      {q.date ? <Button small kind="plain" label={t('Any day')} onPress={() => set({ date: '' })} /> : null}
    </View>
    {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : <>
      {r.data.orders.length ? r.data.orders.map((o) => (
        <Pressable key={o.id} onPress={() => router.push({ pathname: '/sma/order/[id]', params: { id: o.id } })} accessibilityRole="button">
          <Card bodyStyle={{ gap: 4 }}>
            <View style={os.line}>
              <T weight="700">{o.order_number || '—'}</T>
              <View style={[os.row, { gap: 6 }]}>{o.is_comped ? <Badge label={t('Comped')} tone="plain" /> : null}<StatusBadge s={o.status} /></View>
            </View>
            <View style={os.line}>
              <T size="sm" style={{ flex: 1 }} numberOfLines={1}>{o.customer_name || '—'}</T>
              <T weight="700">{smaSar(o.total)}</T>
            </View>
            <T size="xs" muted>{smaTime(o.created_at)} · {smaBranch(o, lang)} · {t(SMA_TYPE[o.order_type] ?? o.order_type)} · {t(smaPaid(o))} · {t(o.payment_status === 'paid' ? 'Paid' : 'Not paid')}</T>
          </Card>
        </Pressable>
      )) : <Empty icon="receipt-outline" text={t('No orders match.')} />}
      <View style={[os.line, { paddingVertical: space.sm }]}>
        {page > 0 ? <Button small kind="plain" label={t('Newer')} onPress={() => go({ page: String(page - 1) })} /> : <View />}
        <T size="sm" muted>{t('{n} orders', { n: smaN(r.data.total) })} · {page + 1} / {Math.max(1, Math.ceil(r.data.total / r.data.page_size))}</T>
        {(page + 1) * r.data.page_size < r.data.total ? <Button small kind="plain" label={t('Older')} onPress={() => go({ page: String(page + 1) })} /> : <View />}
      </View>
    </>}
  </>;
}

export function SmaMenuTab({ branch, can, go }: { branch: string; can: boolean; go: Go }) {
  const { t, lang } = useSession();
  const done = useSmaDone();
  const [words, setWords] = useState('');
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const [busy, setBusy] = useState('');
  const r = useQuery({ queryKey: ['sma', 'menu', branch], queryFn: () => api<SmaMenu>('GET', `/api/sma/menu?branch=${encodeURIComponent(branch)}`) });
  if (r.isPending) return <Loading />;
  if (r.isError) return <Failed error={r.error} retry={() => { void r.refetch(); }} />;
  const d = r.data, at = !!d.branch, edit = at && can;
  const target = (x: { variant?: string; product?: string }) => ({ branch_id: d.branch, ...(x.variant ? { variant_id: x.variant } : { product_id: x.product }) });
  const close = (name: string, x: { variant?: string; product?: string }) => setSheet({
    title: `${t('Close for a while')}: ${name}`, ok: t('Close'), danger: true, done: 'Closed in the app', intro: t('It opens again by itself when the time is up.'),
    fields: pauseFields(t, SMA_ITEM_REASONS),
    save: async (v) => { await api('POST', '/api/sma/menu/close', { ...target(x), minutes: Number(v.minutes), reason: v.reason, note: v.note?.trim() || undefined }); },
  });
  const reopen = (key: string, x: { variant?: string; product?: string }) => {
    setBusy(key);
    api('POST', '/api/sma/menu/reopen', target(x)).then(() => done('Reopened in the app'), (e: Error) => Alert.alert(t('Not sent'), t(e.message))).finally(() => setBusy(''));
  };
  const Closed = ({ c }: { c: SmaClosed | null }) => (c ? <Badge label={c.untimed || !c.until ? t('Closed') : `${t('Closed until')} ${smaTime(c.until).slice(11)}`} tone="bad" /> : null);
  const Act = ({ c, name, x, k }: { c: SmaClosed | null; name: string; x: { variant?: string; product?: string }; k: string }) => (!edit ? null
    : c ? <Button small kind="plain" label={t('Reopen')} busy={busy === k} onPress={() => reopen(k, x)} />
      : <Button small kind="plain" label={t('Close for a while')} onPress={() => close(name, x)} />);
  const cats = d.categories.map((c) => ({ c, items: menuItems(d.products, c.id, words) })).filter((x) => x.items.length);
  return <>
    <Choose label={t('Branch')} value={branch} none={t('All branches (the menu itself)')} onChange={(v) => go({ branch: v })}
      options={d.branches.map((b) => ({ value: b.id, label: smaName(b, lang) }))} />
    <Note tone="info">{at ? t('Showing what is closed at this branch now. A closed item or size cannot be ordered there until it opens again by itself, or you reopen it.')
      : t('Choose a branch to see and change what is closed there now.')}</Note>
    {at && !can ? <NoEdit /> : null}
    <SearchBox value={words} onChange={setWords} placeholder={t('Search')} />
    {cats.length ? cats.map(({ c, items }) => (
      <Card key={c.id} title={smaName(c, lang)} right={c.is_active ? undefined : <Badge label={t('Hidden')} tone="plain" />}>
        {items.map((p) => (
          <View key={p.id} style={st.item}>
            <View style={os.line}>
              <T weight="600" style={{ flex: 1 }}>{smaName(p, lang)}</T>
              <T weight="600">{smaSar(p.price)}</T>
            </View>
            <View style={[os.row, { flexWrap: 'wrap', gap: 6, alignItems: 'center' }]}>
              {p.is_active ? null : <Badge label={t('Hidden')} tone="plain" />}
              {p.earns_loyalty_points ? <Badge label={t('Earns points')} tone="info" dot={false} /> : null}
              {p.calories != null ? <T size="xs" muted>{t('{n} calories', { n: p.calories })}</T> : null}
              <Closed c={p.closed} />
              <Act c={p.closed} name={smaName(p, lang)} x={{ product: p.id }} k={`p${p.id}`} />
            </View>
            {p.variants.map((v) => (
              <View key={v.id} style={[os.line, { paddingStart: space.md, gap: 6 }]}>
                <T size="sm" style={{ flex: 1 }}>{smaName(v, lang)} · {smaSar(v.price)}{v.is_active ? '' : ` (${t('Hidden')})`}</T>
                <Closed c={v.closed} />
                <Act c={v.closed} name={smaName(v, lang)} x={{ variant: v.id }} k={`v${v.id}`} />
              </View>
            ))}
          </View>
        ))}
      </Card>
    )) : <Empty icon="restaurant-outline" text={t('No items match.')} />}
    <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(m) => { setSheet(null); done(m); }} />
  </>;
}

export function SmaBranchesTab({ can }: { can: boolean }) {
  const { t, lang } = useSession();
  const done = useSmaDone();
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const r = useQuery({ queryKey: ['sma', 'branches'], queryFn: () => api<SmaBranch[]>('GET', '/api/sma/branches') });
  if (r.isPending) return <Loading />;
  if (r.isError) return <Failed error={r.error} retry={() => { void r.refetch(); }} />;
  const pause = (b: SmaBranch) => setSheet({
    title: `${t('Pause delivery')}: ${smaName(b, lang)}`, ok: t('Pause delivery'), danger: true, done: 'Delivery paused in the app',
    intro: `${t('Customers cannot order delivery from this branch until it opens again. Pickup stays open.')} ${t('It opens again by itself when the time is up.')}`,
    fields: pauseFields(t, SMA_DELIVERY_REASONS),
    save: async (v) => { await api('POST', `/api/sma/branches/${encodeURIComponent(b.id)}/delivery-pause`, { minutes: Number(v.minutes), reason: v.reason, note: v.note?.trim() || undefined }); },
  });
  const resume = (b: SmaBranch) => setSheet({
    title: `${t('Resume delivery')}: ${smaName(b, lang)}`, ok: t('Resume delivery'), done: 'Delivery resumed in the app',
    intro: t('Customers can order delivery from this branch again right away.'), fields: [],
    save: async () => { await api('POST', `/api/sma/branches/${encodeURIComponent(b.id)}/delivery-resume`); },
  });
  return <>
    {can ? null : <NoEdit />}
    {r.data.length ? r.data.map((b) => (
      <Card key={b.id} title={smaName(b, lang)} right={<Badge label={t(b.is_active ? 'Shown' : 'Hidden')} tone={b.is_active ? 'ok' : 'plain'} />} bodyStyle={{ gap: 4 }}>
        {(lang === 'ar' && b.address_ar) || b.address_en ? <T size="xs" muted>{(lang === 'ar' && b.address_ar) || b.address_en}</T> : null}
        <Line label={t('Pickup')} value={<OnOff on={b.pickup_enabled} />} />
        <Line label={t('Delivery')} value={<View style={[os.row, { gap: 6 }]}><OnOff on={b.delivery_enabled} />{b.delivery_temporarily_closed ? <Badge label={t('Paused')} tone="bad" /> : null}</View>} />
        {b.delivery_temporarily_closed && b.delivery_closed_until ? <Line label={t('Paused until')} value={smaTime(b.delivery_closed_until)} /> : null}
        <Line label={t('Delivery fee')} value={smaSar(b.delivery_fee)} />
        <Line label={t('Minimum order')} value={smaSar(b.min_delivery_order)} />
        <Line label={t('Delivery minutes')} value={b.estimated_delivery_minutes == null ? '—' : String(b.estimated_delivery_minutes)} />
        {b.phone ? <Line label={t('Phone')} value={b.phone} /> : null}
        {can && b.delivery_enabled ? (b.delivery_temporarily_closed
          ? <Button small label={t('Resume delivery')} onPress={() => resume(b)} style={{ alignSelf: 'flex-start', marginTop: space.sm }} />
          : <Button small kind="plain" label={t('Pause delivery')} onPress={() => pause(b)} style={{ alignSelf: 'flex-start', marginTop: space.sm }} />) : null}
      </Card>
    )) : <Empty icon="storefront-outline" text={t('No branches.')} />}
    <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(m) => { setSheet(null); done(m); }} />
  </>;
}

const st = {
  chip: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 8, paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.lg, borderWidth: 1, borderColor: color.line, backgroundColor: color.panel },
  item: { gap: 4, paddingVertical: space.sm, borderBottomWidth: 1, borderBottomColor: color.line },
};
