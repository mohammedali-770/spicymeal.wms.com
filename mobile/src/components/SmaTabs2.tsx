// Spicy Meal App tabs, part two: the POS link, the sales report, promo codes, comped customers and banners.
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Linking, Share, View } from 'react-native';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { GroupList, Line, NoEdit, OnOff, useSmaDone, type Go } from '@/components/SmaTabs';
import { DateRange, Stat, Stats } from '@/components/StockUi';
import { Badge, Button, Card, Loading, Note, T } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { SMA_PAY, SMA_POS_KINDS, SMA_TYPE, couponOff, posProgress, okPhone, smaN, smaName, smaSar, smaTime, smaWhen,
  type SmaBanner, type SmaComp, type SmaCoupon, type SmaPos, type SmaLoyalty, type SmaPush, type SmaStaff, SMA_ROLE, type SmaHealth, type SmaSettings, type SmaPayment, type SmaMessaging, type SmaLegalPage, SMA_HEALTH_STATE, SMA_HEALTH_PART, smaCode, type SmaReport } from '@/lib/sma-core';
import { useSession } from '@/lib/session';
import { space } from '@/lib/theme';

export function SmaReportTab({ from, to, go }: { from: string; to: string; go: Go }) {
  const { t, lang } = useSession();
  const qs = new URLSearchParams({ from, to }).toString();
  const r = useQuery({ queryKey: ['sma', 'report', qs], queryFn: () => api<SmaReport>('GET', `/api/sma/report?${qs}`) });
  if (r.isPending) return <Loading />;
  if (r.isError) return <><DateRange from={from} to={to} onChange={(f, x) => go({ from: f, to: x })} /><Failed error={r.error} retry={() => { void r.refetch(); }} /></>;
  const d = r.data, x = d.totals;
  const text = [`${t('App Sales Report')} ${fmtDate(d.from)} – ${fmtDate(d.to)}`, `${t('Orders')}: ${smaN(x.orders)}`, `${t('Sales (SAR, with VAT)')}: ${smaSar(x.total)}`,
    `${t('VAT')}: ${smaSar(x.vat)}`, `${t('Discounts')}: ${smaSar(x.discount + x.loyalty_discount + x.comp_discount)}`, `${t('Cancelled')}: ${smaN(x.cancelled)}`,
    '', ...d.by_branch.map((g) => `${smaName(g, lang)}: ${smaSar(g.total)} (${smaN(g.orders)})`)].join('\n');
  return <>
    <DateRange from={d.from} to={d.to} onChange={(f, x2) => go({ from: f, to: x2 })} />
    <Stats>
      <Stat value={smaN(x.orders)} label={t('Orders')} />
      <Stat value={smaSar(x.total)} label={t('Sales (SAR, with VAT)')} />
      <Stat value={smaSar(x.vat)} label={t('VAT')} />
      <Stat value={smaSar(x.discount + x.loyalty_discount + x.comp_discount)} label={t('Discounts')} />
      <Stat value={smaN(x.cancelled)} label={t('Cancelled')} hot={x.cancelled > 0} />
    </Stats>
    <Card title={t('Totals')} right={<Button small kind="plain" icon="share-outline" label={t('Share the report')} onPress={() => { void Share.share({ message: text }); }} />}>
      <Line label={t('Items')} value={smaSar(x.subtotal)} />
      <Line label={t('Delivery fees')} value={smaSar(x.delivery_fee)} />
      <Line label={t('Promo code discounts')} value={smaSar(-x.discount)} />
      <Line label={t('Points discounts')} value={smaSar(-x.loyalty_discount)} />
      <Line label={t('Comped')} value={smaSar(-x.comp_discount)} />
      <Line label={t('VAT')} value={smaSar(x.vat)} />
      <Line label={t('Total')} value={smaSar(x.total)} />
    </Card>
    <T size="xs" muted>{t('Cancelled orders are left out of the money. At most 92 days, in Riyadh time.')}</T>
    <GroupList title={t('By branch')} rows={d.by_branch} label={(g) => smaName(g, lang)} />
    <GroupList title={t('Delivery or pickup')} rows={d.by_type} label={(g) => t(SMA_TYPE[g.key] ?? g.key)} />
    <GroupList title={t('How customers paid')} rows={d.by_payment} label={(g) => t(SMA_PAY[g.key] ?? g.key)} />
    <GroupList title={t('Sales by day')} rows={d.by_day} label={(g) => fmtDate(g.key)} />
    {d.best_sellers?.length ? <Card title={t('Best-selling items')}>
      {d.best_sellers.map((b) => <Line key={b.key} label={smaName(b, lang)} value={`${smaN(b.quantity)} · ${smaSar(b.total)}`} />)}
    </Card> : null}
  </>;
}

export function SmaCouponsTab() {
  const { t } = useSession();
  const r = useQuery({ queryKey: ['sma', 'coupons'], queryFn: () => api<SmaCoupon[]>('GET', '/api/sma/coupons') });
  if (r.isPending) return <Loading />;
  if (r.isError) return <Failed error={r.error} retry={() => { void r.refetch(); }} />;
  return r.data.length ? <>{r.data.map((c) => (
    <Card key={c.id} title={c.code} right={<OnOff on={c.is_active} />} bodyStyle={{ gap: 4 }}>
      <Line label={t('Discount')} value={couponOff(c)} />
      <Line label={t('Minimum order')} value={c.min_order_amount != null ? smaSar(c.min_order_amount) : '—'} />
      <Line label={t('Most off')} value={c.max_discount_amount != null ? smaSar(c.max_discount_amount) : '—'} />
      <Line label={t('Valid')} value={smaWhen(c.starts_at, c.ends_at)} />
      <Line label={t('Times used')} value={`${smaN(c.usage_count)}${c.usage_limit ? ` / ${smaN(c.usage_limit)}` : ''}`} />
    </Card>
  ))}</> : <Empty icon="pricetag-outline" text={t('No promo codes.')} />;
}

export function SmaCompsTab({ can }: { can: boolean }) {
  const { t } = useSession();
  const done = useSmaDone();
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const r = useQuery({ queryKey: ['sma', 'comps'], queryFn: () => api<SmaComp[]>('GET', '/api/sma/comps') });
  const add = () => setSheet({
    title: t('Add a comped customer'), ok: t('Add'), done: 'Customer comped in the app',
    intro: t('Their app orders become free from the next order. They must already have an app account with this number.'),
    fields: [{ name: 'phone', label: t('Mobile number'), required: true, placeholder: '+9665XXXXXXXX' }, { name: 'note', label: t('Why (optional)'), max: 300 }],
    save: async (v) => {
      if (!okPhone(v.phone ?? '')) throw new Error('Enter the customer\'s mobile number');
      await api('POST', '/api/sma/comps', { phone: v.phone.replace(/[\s-]/g, ''), note: v.note?.trim() || undefined, active: true });
    },
  });
  const flip = (c: SmaComp) => setSheet({
    title: c.is_active ? t('Stop comping this customer?') : t('Comp this customer again?'), ok: t(c.is_active ? 'Stop comping' : 'Comp again'), danger: c.is_active, done: 'Saved in the app',
    intro: t(c.is_active ? 'Their next app orders are charged as usual.' : 'Their next app orders are free again.'), fields: [],
    save: async () => { await api('POST', '/api/sma/comps', { profile_id: c.profile_id, active: !c.is_active }); },
  });
  return <>
    {can ? <Button small icon="add" label={t('Add a customer')} onPress={add} style={{ alignSelf: 'flex-start' }} /> : <NoEdit />}
    {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : r.data.length ? r.data.map((c) => (
      <Card key={c.id} title={c.full_name || '—'} right={<OnOff on={c.is_active} />} bodyStyle={{ gap: 4 }}>
        <Line label={t('Phone')} value={c.phone || '—'} />
        {c.note ? <Line label={t('Note')} value={c.note} /> : null}
        <Line label={t('Added on')} value={smaTime(c.added_at)} />
        {can && c.profile_id ? <Button small kind="plain" label={t(c.is_active ? 'Stop comping' : 'Comp again')} onPress={() => flip(c)} style={{ alignSelf: 'flex-start', marginTop: space.sm }} /> : null}
      </Card>
    )) : <Empty icon="gift-outline" text={t('No comped customers.')} />}
    <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(m) => { setSheet(null); done(m); }} />
  </>;
}

export function SmaBannersTab() {
  const { t, lang } = useSession();
  const r = useQuery({ queryKey: ['sma', 'banners'], queryFn: () => api<SmaBanner[]>('GET', '/api/sma/banners') });
  if (r.isPending) return <Loading />;
  if (r.isError) return <Failed error={r.error} retry={() => { void r.refetch(); }} />;
  return r.data.length ? <>{r.data.map((b, i) => (
    <Card key={b.id} title={`${i + 1}. ${(lang === 'ar' && b.title_ar) || b.title_en || '—'}`} right={<OnOff on={b.is_active} />} bodyStyle={{ gap: 4 }}>
      <Line label={t('Shown')} value={smaWhen(b.starts_at, b.ends_at)} />
      <Line label={t('Opens')} value={[b.action_type, b.action_value].filter(Boolean).join(': ') || '—'} />
      {b.image_url && /^https:\/\//.test(b.image_url)
        ? <View style={os.row}><Button small kind="plain" icon="image-outline" label={t('Open picture')} onPress={() => { void Linking.openURL(b.image_url!); }} /></View>
        : <Badge label={t('No picture')} tone="plain" />}
    </Card>
  ))}</> : <Empty icon="images-outline" text={t('No banners.')} />;
}

/** The link to the LazyWait tills, to read: the connection, readiness, and what is still to match. Changes are on the website. */
export function SmaPosTab() {
  const { t, lang } = useSession();
  const r = useQuery({ queryKey: ['sma', 'pos'], queryFn: () => api<SmaPos>('GET', '/api/sma/pos') });
  if (r.isPending) return <Loading />;
  if (r.isError) return <Failed error={r.error} retry={() => { void r.refetch(); }} />;
  const d = r.data, s = d.settings;
  const yes = (b: boolean) => <Badge label={t(b ? 'Done' : 'Not yet')} tone={b ? 'ok' : 'bad'} />;
  return <>
    <Note tone="info">{t('To change the POS link or match records, open App POS Link on the website.')}</Note>
    <Card title={t('Connection')} right={<OnOff on={s.enabled} />} bodyStyle={{ gap: 4 }}>
      <Line label={t('POS address')} value={s.base_url || '—'} />
      <Line label={t('Client ID')} value={s.client_id || '—'} />
      <Line label={t('API token')} value={t(s.keys.api_token ? 'Set' : 'Not set')} />
      <Line label={t('Last fetched')} value={d.last_pull_at ? smaTime(d.last_pull_at) : '—'} />
    </Card>
    <Card title={t('Ready to send orders')} bodyStyle={{ gap: 6 }}>
      {([[d.ready.keys, 'Address, client ID and API token are set'], [d.ready.branch, 'At least one shown branch is matched'], [d.ready.items, 'Every shown item is matched']] as [boolean, string][]).map(([b, l]) => (
        <View key={l} style={[os.row, { gap: 8, alignItems: 'center' }]}>{yes(b)}<T size="sm" style={{ flex: 1 }}>{t(l)}</T></View>
      ))}
    </Card>
    {SMA_POS_KINDS.map(([k, l]) => {
      const p = posProgress(d.kinds[k].rows);
      return <Card key={k} title={t(l)} right={<T size="sm" muted>{`${smaN(p.done)}/${smaN(p.total)}`}</T>} bodyStyle={{ gap: 2 }}>
        {p.todo.length ? <>
          <T size="xs" muted>{t('Not matched')}</T>
          {p.todo.slice(0, 20).map((x) => <T key={x.id} size="sm">{smaName(x, lang)}{x.is_active ? '' : ` (${t('Hidden')})`}</T>)}
          {p.todo.length > 20 ? <T size="xs" muted>{t('and {n} more', { n: p.todo.length - 20 })}</T> : null}
        </> : <T size="sm" muted>{t('Everything here is matched.')}</T>}
      </Card>;
    })}
  </>;
}

/** Offer notifications: how many phones they reach and what was sent lately. Sending is on the website, where the text is checked. */
export function SmaPushTab() {
  const { t, lang } = useSession();
  const r = useQuery({ queryKey: ['sma', 'push'], queryFn: () => api<SmaPush>('GET', '/api/sma/push') });
  if (r.isPending) return <Loading />;
  if (r.isError) return <Failed error={r.error} retry={() => { void r.refetch(); }} />;
  const d = r.data;
  return <>
    <Stats>
      <Stat value={smaN(d.active_devices)} label={t('Phones with the app')} />
      <Stat value={smaN(d.offers_on)} label={t('Phones with offers on')} />
    </Stats>
    <T size="xs" muted>{t('To send an offer, open App Notifications on the website.')}</T>
    {d.recent.length ? <Card title={t('Sent lately')}>
      {d.recent.map((x) => <Line key={x.id} label={`${fmtDate(x.created_at)} · ${(lang === 'ar' && x.title_ar) || x.title_en || t('Test')}`} value={`${smaN(x.sent)} / ${smaN(x.targeted)}`} />)}
    </Card> : <Empty icon="notifications-outline" text={t('Nothing sent yet.')} />}
  </>;
}

export function SmaLoyaltyTab() {
  const { t, lang } = useSession();
  const r = useQuery({ queryKey: ['sma', 'loyalty'], queryFn: () => api<SmaLoyalty>('GET', '/api/sma/loyalty') });
  if (r.isPending) return <Loading />;
  if (r.isError) return <Failed error={r.error} retry={() => { void r.refetch(); }} />;
  const d = r.data, s = d.settings;
  const nm = (x: { name_en: string; name_ar: string }) => (lang === 'ar' && x.name_ar) || x.name_en;
  return <>
    <Stats>
      <Stat value={d.stats ? smaN(d.stats.members) : '—'} label={t('Customers')} />
      <Stat value={d.stats ? smaN(d.stats.points) : '—'} label={t('Points held')} />
    </Stats>
    {s ? <Card title={t('Rules')}>
      <Line label={t('Loyalty programme')} value={t(s.loyalty_enabled ? 'Switched on' : 'Switched off')} />
      <Line label={t('Points per riyal spent')} value={smaN(s.points_per_riyal)} />
      <Line label={t('Value of one point (SAR)')} value={String(s.discount_per_point)} />
      <Line label={t('Points needed before they can be used')} value={smaN(s.min_points_to_redeem)} />
      <Line label={t('Pickup orders only')} value={t(s.loyalty_pickup_only ? 'Yes' : 'No')} />
      <Line label={t('Points expire')} value={s.loyalty_expiry_enabled ? `${t('Next reset')}: ${s.loyalty_expiry_next_run_on ?? '—'}` : t('No')} />
    </Card> : null}
    {d.campaigns.length ? <Card title={t('Double points campaigns')}>
      {d.campaigns.map((x) => <Line key={x.id} label={`${nm(x)} · ${x.product ? nm(x.product) : x.category ? nm(x.category) : t('The whole menu')}${x.branch ? ` · ${nm(x.branch)}` : ''}`}
        value={`×${smaN(x.multiplier)}${x.is_active ? '' : ` · ${t('Switched off')}`}`} />)}
    </Card> : <Empty icon="star-outline" text={t('No campaigns.')} />}
    <T size="xs" muted>{t('To change loyalty, open App Loyalty on the website.')}</T>
  </>;
}

export function SmaStaffTab() {
  const { t, lang } = useSession();
  const r = useQuery({ queryKey: ['sma', 'staff'], queryFn: () => api<SmaStaff>('GET', '/api/sma/staff') });
  if (r.isPending) return <Loading />;
  if (r.isError) return <Failed error={r.error} retry={() => { void r.refetch(); }} />;
  const d = r.data;
  const who = (p: { full_name: string | null; email: string | null }) => p.full_name || p.email || '—';
  const branch = (id: string | null) => { const b = d.branches.find((x) => x.id === id); return b ? ((lang === 'ar' && b.name_ar) || b.name_en) : '—'; };
  return <>
    <Card title={t('Administrators and accountants')}>
      {d.office.length ? d.office.map((p) => <Line key={p.id} label={`${who(p)}${p.erp ? ` · ${t('ERP account')}` : ''}`}
        value={`${t(SMA_ROLE[p.role] ?? p.role)} · ${t(p.mfa_confirmed ? 'Authenticator confirmed' : p.verified_factors ? 'Authenticator not confirmed' : 'No authenticator yet')}`} />)
        : <T muted>{t('No administrators or accountants.')}</T>}
    </Card>
    <Card title={t('Branch accounts')}>
      {d.ops.length ? d.ops.map((a) => <Line key={a.id} label={who(a)} value={`${t('Branch account')} · ${branch(a.branch_id)}`} />)
        : <T muted>{t('No branch accounts.')}</T>}
    </Card>
    <T size="xs" muted>{t('To change staff, open App Staff on the website.')}</T>
  </>;
}

export function SmaHealthTab() {
  const { t } = useSession();
  const r = useQuery({ queryKey: ['sma', 'health'], queryFn: () => api<SmaHealth>('GET', '/api/sma/health') });
  if (r.isPending) return <Loading />;
  if (r.isError) return <Failed error={r.error} retry={() => { void r.refetch(); }} />;
  const d = r.data, s = d.summary;
  const state = (x: string) => t(SMA_HEALTH_STATE[x] ?? 'Cannot tell');
  const part = (x: string) => (SMA_HEALTH_PART[x] ? t(SMA_HEALTH_PART[x]) : smaCode(x));
  return <>
    <Stats>
      <Stat value={s ? state(s.overall_state) : '—'} label={t('Overall')} />
      <Stat value={s ? smaN(s.critical_attention_count) : '—'} label={t('Urgent')} />
      <Stat value={d.incidents_error ? '—' : smaN(d.incidents.length)} label={t('Order problems')} />
      <Stat value={d.alerts_error ? '—' : smaN(d.alerts.length)} label={t('Open alerts')} />
      <Stat value={d.deletions_error ? '—' : smaN(d.deletions?.length ?? 0)} label={t('Deletions waiting')} />
    </Stats>
    {s?.attention.length ? <Card title={t('Needs attention')}>
      {s.attention.map((a, i) => <Line key={i} label={`${part(a.subsystem)} · ${smaCode(a.code)}`} value={`${t(a.severity === 'critical' ? 'Urgent' : 'Warning')} · ${smaN(a.count)}`} />)}
    </Card> : null}
    {s ? <Card title={t('Parts of the app')}>{s.systems.map((x) => <Line key={x.id} label={part(x.id)} value={state(x.state)} />)}</Card> : null}
    {d.incidents.length ? <Card title={t('Order problems')}>
      {d.incidents.map((i) => <Line key={i.id} label={`${smaCode(i.rule_code)}${i.order_number ? ` · ${i.order_number}` : ''}`} value={t(i.status === 'acknowledged' ? 'Someone is on it' : 'Open')} />)}
    </Card> : d.incidents_error ? null : <Empty icon="checkmark-circle-outline" text={t('No order problems.')} />}
    {[d.summary_error, d.incidents_error, d.alerts_error, d.deletions_error].some(Boolean)
      ? <T size="xs" muted>{t('The app did not give this part')}: {[d.summary_error, d.incidents_error, d.alerts_error, d.deletions_error].filter(Boolean).join(' · ')}</T> : null}
    <T size="xs" muted>{t('To act on a problem, open App Health on the website.')}</T>
  </>;
}

export function SmaSettingsTab() {
  const { t } = useSession();
  const r = useQuery({ queryKey: ['sma', 'settings'], queryFn: () => api<SmaSettings>('GET', '/api/sma/settings') });
  if (r.isPending) return <Loading />;
  if (r.isError) return <Failed error={r.error} retry={() => { void r.refetch(); }} />;
  const s = r.data.settings;
  const on = (v: boolean) => t(v ? 'Switched on' : 'Switched off');
  const shown = (v: string | null, e: boolean) => (v ? `${v}${e ? '' : ` · ${t('Hidden')}`}` : '—');
  return <>
    <Card title={t('How customers pay')}>
      <Line label={t('Card payment (Moyasar)')} value={on(s.online_payment_enabled)} />
      <Line label={t('Cash payment')} value={on(s.cash_payment_enabled)} />
      <Line label={t('Chosen first at checkout')} value={s.default_payment_method === 'online' ? t('Card') : s.default_payment_method === 'cash' ? t('Cash') : '—'} />
      {s.payment_outage_mode_enabled ? <Line label={t('Card payment outage')} value={t('Switched on')} /> : null}
    </Card>
    <Card title={t('Support contacts')}>
      <Line label={t('Support phone')} value={shown(s.support_phone, s.support_phone_enabled)} />
      <Line label={t('WhatsApp number')} value={shown(s.support_whatsapp, s.support_whatsapp_enabled)} />
      <Line label={t('Support email')} value={shown(s.support_email, s.support_email_enabled)} />
    </Card>
    <Card title={t('Order limits')}>
      <Line label={t('Open orders at once')} value={smaN(s.order_limit_open)} />
      <Line label={t('Orders in an hour')} value={smaN(s.order_limit_per_hour)} />
      <Line label={t('VAT')} value={`${s.vat_percentage}%`} />
    </Card>
    <T size="xs" muted>{t('To change these, open App Settings on the website.')}</T>
  </>;
}

export function SmaPaymentTab() {
  const { t } = useSession();
  const r = useQuery({ queryKey: ['sma', 'payment'], queryFn: () => api<SmaPayment>('GET', '/api/sma/payment') });
  if (r.isPending) return <Loading />;
  if (r.isError) return <Failed error={r.error} retry={() => { void r.refetch(); }} />;
  const d = r.data;
  const set = (k: string) => t(d.secrets_set[k] ? 'Set' : 'Not set');
  return <>
    <Card title={t('Connection')}>
      <Line label={t('Connection')} value={t(d.enabled ? 'Switched on' : 'Switched off')} />
      <Line label={t('Mode')} value={t(d.mode === 'live' ? 'Live (real payments)' : 'Test')} />
      <Line label={t('Customers pay by card')} value={t(d.card_payment_on ? 'Switched on' : 'Switched off')} />
    </Card>
    <Card title={t('Secret keys')}>
      <Line label={t('Test secret key')} value={set('moyasar_test_secret_key')} />
      <Line label={t('Live secret key')} value={set('moyasar_live_secret_key')} />
    </Card>
    <T size="xs" muted>{t('To change the connection, open App Card Payment on the website.')}</T>
  </>;
}

export function SmaMessagingTab() {
  const { t } = useSession();
  const r = useQuery({ queryKey: ['sma', 'messages'], queryFn: () => api<SmaMessaging>('GET', '/api/sma/messaging') });
  if (r.isPending) return <Loading />;
  if (r.isError) return <Failed error={r.error} retry={() => { void r.refetch(); }} />;
  const { whatsapp: w, email: m } = r.data;
  return <>
    <Card title={t('WhatsApp sign-in codes')}>
      <Line label={t('WhatsApp connection switched on')} value={t(w.enabled ? 'Yes' : 'No')} />
      <Line label={t('Customers sign in with a WhatsApp code')} value={t(w.config.whatsapp_login_enabled === true ? 'Yes' : 'No')} />
      <Line label={t('Access token')} value={t(w.secrets_set.access_token ? 'Set' : 'Not set')} />
    </Card>
    <Card title={t('Email server')}>
      <Line label={t('Email switched on')} value={t(m.enabled ? 'Yes' : 'No')} />
      <Line label={t('Mail server')} value={String(m.config.host || '—')} />
      <Line label={t('Password')} value={t(m.secrets_set.password ? 'Set' : 'Not set')} />
    </Card>
    <T size="xs" muted>{t('To change them or send a test, open App Messages on the website.')}</T>
  </>;
}

export function SmaLegalTab() {
  const { t, lang } = useSession();
  const r = useQuery({ queryKey: ['sma', 'legal'], queryFn: () => api<{ pages: SmaLegalPage[] }>('GET', '/api/sma/legal') });
  if (r.isPending) return <Loading />;
  if (r.isError) return <Failed error={r.error} retry={() => { void r.refetch(); }} />;
  return <>
    <Card title={t('Legal pages')}>
      {r.data.pages.map((p) => <Line key={p.id} label={(lang === 'ar' && p.title_ar) || p.title_en} value={`${p.version} · ${t(p.is_active ? 'Shown' : 'Hidden')}`} />)}
    </Card>
    <T size="xs" muted>{t('To change a legal page, open App Legal Pages on the website.')}</T>
  </>;
}
