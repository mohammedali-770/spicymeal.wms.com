// One order from the customer app (the website's #/sma-orders/:id): the customer, payment and POS, the items and totals,
// and the changes the app allows next (move it on, cancel it, or fix a POS send that got stuck).
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Linking, RefreshControl, ScrollView, View } from 'react-native';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Failed, os } from '@/components/OrdersUi';
import { Line, NoEdit, StatusBadge, useSmaStatus } from '@/components/SmaTabs';
import { Badge, Button, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { SMA_NEXT, SMA_STATUS, SMA_TYPE, addressLine, posStuck, smaBranch, smaN, smaPaid, smaSar, smaTime, type SmaItem, type SmaOrder } from '@/lib/sma-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function SmaOrderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, lang } = useSession();
  const qc = useQueryClient();
  const s = useSmaStatus();
  const r = useQuery({ queryKey: ['sma', 'order', id], queryFn: () => api<{ order: SmaOrder; items: SmaItem[] }>('GET', `/api/sma/orders/${encodeURIComponent(id)}`) });
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const o = r.data?.order;
  const base = `/api/sma/orders/${encodeURIComponent(id)}`;
  const move = (to: string) => {
    if (!o) return;
    const cancel = to === 'cancelled', paidCard = o.payment_status === 'paid' && o.payment_method !== 'cash';
    setSheet({
      title: cancel ? t('Cancel this order?') : `${t('Move the order to')} ${t(SMA_STATUS[to])}?`, ok: t(cancel ? 'Cancel order' : 'Move'), danger: cancel, done: 'Order updated in the app',
      intro: cancel ? `${t('The customer is told the order is cancelled. This cannot be undone.')}${paidCard ? `\n\n${t('It was paid by card: the app refunds it automatically. Do not refund it by hand as well.')}` : ''}`
        : t('The customer gets the matching notification from the app.'),
      fields: [],
      save: async () => { await api('POST', `${base}/status`, { status: to, order_number: o.order_number }); },
    });
  };
  const retry = () => setSheet({
    title: t('Send this order to the POS again?'), ok: t('Send again'), done: 'Sent to the POS again', intro: t('The kitchen gets a new ticket if the POS accepts it.'), fields: [],
    save: async () => { await api('POST', `${base}/pos-retry`); },
  });
  const handled = () => setSheet({
    title: t('Mark as handled by hand at the POS?'), ok: t('Mark as handled'), done: 'Marked as handled',
    intro: t('Use this when the order was entered at the till by hand. The app stops warning about it.'),
    fields: [{ name: 'note', label: t('What was done'), kind: 'long', required: true, max: 300 }],
    save: async (v) => { await api('POST', `${base}/pos-handled`, { note: v.note.trim() }); },
  });
  const next = o ? SMA_NEXT[o.status] ?? [] : [];
  const stuck = o ? posStuck(o) : false;
  const items = r.data?.items ?? [];
  const money = (label: string, v: number, bold?: boolean) => (
    <View style={os.line}><T size="sm" weight={bold ? '700' : '400'} style={{ flex: 1 }}>{label}</T><T size="sm" weight={bold ? '700' : '500'}>{smaSar(v)}</T></View>
  );
  return (
    <Screen>
      <TopBar title={t('App Order')} icon="receipt-outline" onBack={() => (router.canGoBack() ? router.back() : router.replace({ pathname: '/sma', params: { tab: 'orders' } }))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : o ? <>
          <PageHead title={o.order_number || '—'} sub={`${t(SMA_TYPE[o.order_type] ?? o.order_type)} · ${smaBranch(o, lang)} · ${smaTime(o.created_at)}`} icon="receipt-outline" />
          <View style={[os.row, { gap: 6 }]}><StatusBadge s={o.status} />{o.is_comped ? <Badge label={t('Comped')} tone="plain" /> : null}</View>
          <Card title={t('Customer')} bodyStyle={{ gap: 4 }}>
            <T weight="600">{o.customer_name || '—'}</T>
            {o.customer_phone ? <Button small kind="plain" icon="call-outline" label={o.customer_phone} onPress={() => { void Linking.openURL(`tel:${o.customer_phone}`); }} style={{ alignSelf: 'flex-start' }} /> : null}
            {addressLine(o.address_snapshot) ? <T size="sm" muted>{addressLine(o.address_snapshot)}</T> : null}
            {o.notes ? <T size="sm">{o.notes}</T> : null}
          </Card>
          <Card title={t('Payment and POS')} bodyStyle={{ gap: 4 }}>
            <Line label={t('Payment')} value={<View style={[os.row, { gap: 6 }]}><T size="sm" weight="500">{t(smaPaid(o))}</T><Badge label={t(o.payment_status === 'paid' ? 'Paid' : 'Not paid')} tone={o.payment_status === 'paid' ? 'ok' : 'plain'} /></View>} />
            {o.paid_at ? <Line label={t('Paid at')} value={smaTime(o.paid_at)} /> : null}
            {o.refund_state ? <Line label={t('Refund')} value={o.refund_state} /> : null}
            <Line label={t('POS (LazyWait)')} value={`${o.lazywait_sync_state || o.sync_status || '—'}${o.lazywait_order_number ? ` · #${o.lazywait_order_number}` : ''}`} />
            {o.sync_last_error ? <Line label={t('Last POS error')} value={o.sync_last_error} c={color.bad} /> : null}
            {o.coupon_code ? <Line label={t('Promo code')} value={o.coupon_code} /> : null}
            {o.loyalty_points_earned || o.loyalty_points_redeemed
              ? <Line label={t('Loyalty points')} value={`${t('Earned')} ${smaN(o.loyalty_points_earned)} · ${t('Used')} ${smaN(o.loyalty_points_redeemed)}`} /> : null}
          </Card>
          {next.length || stuck ? (
            <Card title={t('Change this order')} bodyStyle={{ gap: space.sm }}>
              {!s.data?.can_edit ? <NoEdit /> : <>
                <View style={[os.row, { flexWrap: 'wrap', gap: space.sm }]}>
                  {next.map((to) => <Button key={to} small kind={to === 'cancelled' ? 'plain' : 'primary'} label={to === 'cancelled' ? t('Cancel order') : `${t('Move to')} ${t(SMA_STATUS[to])}`} onPress={() => move(to)} />)}
                </View>
                {stuck ? <>
                  <Note tone="warn">{t('This order did not reach the POS.')}</Note>
                  <View style={[os.row, { flexWrap: 'wrap', gap: space.sm }]}>
                    <Button small kind="plain" label={t('Send to the POS again')} onPress={retry} />
                    <Button small kind="plain" label={t('Handled by hand at the POS')} onPress={handled} />
                  </View>
                </> : null}
              </>}
            </Card>
          ) : null}
          <Card title={t('Items')}>
            {items.map((i) => (
              <View key={i.id} style={[os.line, { paddingVertical: 6, alignItems: 'flex-start' }]}>
                <View style={{ flex: 1 }}>
                  <T size="sm" weight="500">{smaN(i.quantity)} × {(lang === 'ar' && i.name_ar) || i.name_en}{i.variant_name_en ? ` · ${(lang === 'ar' && i.variant_name_ar) || i.variant_name_en}` : ''}</T>
                  {i.note ? <T size="xs" muted>{i.note}</T> : null}
                  <T size="xs" muted>{smaSar(i.unit_price)}</T>
                </View>
                <T size="sm" weight="600">{smaSar(i.line_total)}</T>
              </View>
            ))}
            <View style={{ gap: 4, marginTop: space.sm }}>
              {money(t('Subtotal'), o.subtotal)}
              {+o.delivery_fee ? money(t('Delivery fee'), o.delivery_fee) : null}
              {+o.discount_amount ? money(t('Discount'), -o.discount_amount) : null}
              {+o.loyalty_discount_amount ? money(t('Points discount'), -o.loyalty_discount_amount) : null}
              {+o.comp_discount_amount ? money(t('Comped'), -o.comp_discount_amount) : null}
              {money(t('VAT'), o.vat_amount)}
              {money(t('Total'), o.total, true)}
            </View>
          </Card>
        </> : null}
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(m) => { setSheet(null); void qc.invalidateQueries({ queryKey: ['sma'] }); Alert.alert(t(m)); }} />
    </Screen>
  );
}
