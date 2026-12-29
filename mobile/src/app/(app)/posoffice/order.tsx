// One POS receipt (the website's order window on #/pos): the lines with their add-ons, the totals, how it was paid,
// and any void or refund with who gave it and why.
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { RefreshControl, ScrollView, View } from 'react-native';
import { Failed, os } from '@/components/OrdersUi';
import { Badge, Card, CardDivider, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { sar } from '@/lib/me-core';
import { itemName, POS_METHODS, POS_STATUS, POS_TYPES, type PosReceipt } from '@/lib/posoffice-core';
import { useSession } from '@/lib/session';
import { TAX_STATE } from '@/lib/tax-core';
import { color } from '@/lib/theme';

function Line({ label, value, strong, muted }: { label: string; value: string; strong?: boolean; muted?: boolean }) {
  return (
    <View style={[os.row, { paddingVertical: 3 }]}>
      <T size="sm" muted={muted} weight={strong ? '700' : '400'} style={{ flex: 1 }}>{label}</T>
      <T size="sm" muted={muted} weight={strong ? '700' : '400'}>{value}</T>
    </View>
  );
}

export default function PosReceiptScreen() {
  const { t, lang } = useSession();
  const { id } = useLocalSearchParams<{ id: string }>();
  const r = useQuery({ queryKey: ['posoffice', 'order', id], queryFn: () => api<PosReceipt>('GET', `/api/pos/orders/${id}`), enabled: !!id });
  const d = r.data;
  const o = d?.order;
  const back = () => (router.canGoBack() ? router.back() : router.replace('/posoffice'));
  return (
    <Screen>
      <TopBar title={o ? `${t('Receipt')} ${o.order_no}` : t('Receipt')} icon="receipt-outline" onBack={back} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        {r.isPending ? <Loading /> : r.isError || !d || !o ? <Failed error={r.error ?? new Error(t('Not found'))} retry={() => { void r.refetch(); }} /> : <>
          <PageHead title={`${t('Receipt')} ${o.order_no}`} sub={`${o.branch_name} · ${o.till_name} · ${fmtDateTime(o.created_at)}`} icon="receipt-outline" />
          <View style={[os.row, { flexWrap: 'wrap' }]}>
            <Badge label={t((POS_STATUS[o.status] ?? [o.status])[0])} tone={(POS_STATUS[o.status] ?? [o.status, 'bad'])[1]} />
            <Badge label={t(POS_TYPES[o.order_type] ?? o.order_type)} tone="plain" dot={false} />
            {o.cashier ? <T size="sm" muted>{o.cashier}</T> : null}
          </View>
          {o.status !== 'PAID' ? <Note tone="warn">{`${t((POS_STATUS[o.status] ?? [o.status])[0])}: ${[o.status_reason, o.status_by_name, o.status_at ? fmtDateTime(o.status_at) : ''].filter(Boolean).join(' · ')}`}</Note> : null}
          {o.customer_name || o.customer_phone ? <T size="sm">{`${t('Customer')}: ${[o.customer_name, o.customer_phone].filter(Boolean).join(' · ')}`}</T> : null}
          <Card title={t('Items')}>
            {d.lines.map((l) => (
              <View key={l.id} style={{ paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: color.line, gap: 2 }}>
                <View style={os.row}>
                  <T size="sm" weight="600" style={{ flex: 1 }}>{`${l.qty} × ${itemName(l, lang)}`}</T>
                  <T size="sm" weight="600">{sar(l.total_h)}</T>
                </View>
                <T size="xs" muted>{`${t('Price')} ${sar(l.unit_price_h)}`}</T>
                {l.addons.length ? <T size="xs" muted>{`+ ${l.addons.map((a) => `${a.name} ${sar(a.price_h)}`).join(', ')}`}</T> : null}
              </View>
            ))}
            <View style={{ paddingTop: 8 }}>
              <Line label={t('Subtotal')} value={sar(o.subtotal_h)} />
              {o.discount_h ? <Line label={t('Discount')} value={`-${sar(o.discount_h)}`} /> : null}
              <Line label={t('Total, VAT included')} value={sar(o.total_h)} strong />
              <Line label={t('VAT 15% included')} value={sar(o.vat_h)} muted />
            </View>
          </Card>
          <Card title={t('Paid with')}>
            {d.payments.map((p, i) => <Line key={i} label={`${t(POS_METHODS[p.method] ?? p.method)}${p.brand ? ` (${p.brand})` : ''}`} value={sar(p.amount_h)} />)}
          </Card>
          {d.tax ? (
            <Card title={t('Tax invoice to a company')}>
              <T size="sm">{d.tax.buyer.name}</T>
              {d.tax.docs.map((x) => {
                const [word, tone] = TAX_STATE[x.state] ?? [x.state, 'plain'];
                return (
                  <View key={x.id} style={[os.row, { flexWrap: 'wrap', paddingVertical: 3 }]}>
                    <T size="sm" style={{ flex: 1 }}>{`${t(x.kind === 'CREDIT' ? 'Credit note' : 'Tax invoice')} ${x.number}`}</T>
                    <Badge label={t(word)} tone={tone} />
                    {x.test ? <Badge label={t('Test')} dot={false} /> : null}
                  </View>
                );
              })}
            </Card>
          ) : null}
          {d.refunds.map((f) => (
            <Card key={f.id} title={`${t('Refund')} ${f.number}`}>
              <Line label={[fmtDateTime(f.created_at), f.cashier].filter(Boolean).join(' · ')} value={sar(f.amount_h)} strong />
              <T size="sm">{f.reason}</T>
              <CardDivider />
              {f.lines.map((l, i) => <T key={i} size="xs" muted>{`${l.qty} × ${itemName(l, lang)}`}</T>)}
              <T size="xs" muted>{`${t('Given back')}: ${f.payments.map((p) => `${t(POS_METHODS[p.method] ?? p.method)} ${sar(p.amount_h)}`).join(' · ')}`}</T>
            </Card>
          ))}
        </>}
      </ScrollView>
    </Screen>
  );
}
