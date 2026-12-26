// Pieces shared by the call centre's screens and the branch's phone orders.
import { Linking, View } from 'react-native';
import { os } from '@/components/OrdersUi';
import { Badge, Button, Card, Note, T } from '@/components/ui';
import { BACK_STATE, CALL_STATE, canRing, lineText, nameOf, ORDER_KIND, ORDER_STATE, type Call, type OrderLine, type PhoneOrder, waited } from '@/lib/calls-core';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { sar } from '@/lib/me-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

export const ring = (phone: string) => { void Linking.openURL(`tel:${phone}`); };
export function RingButton({ phone }: { phone: string | null }) {
  return canRing(phone) ? <Button small kind="plain" icon="call-outline" label={phone} onPress={() => ring(phone)} /> : phone ? <T muted>{phone}</T> : null;
}
export function Fact({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <View style={[os.row, { alignItems: 'flex-start' }]}>
      <T size="sm" muted style={{ flex: 1 }}>{label}</T>
      <T size="sm" weight="600" color={tone} style={{ flexShrink: 1, maxWidth: '62%' }}>{value}</T>
    </View>
  );
}
export const useWanted = () => { const { t } = useSession(); return (o: PhoneOrder) => (o.wanted_for ? `${fmtDate(o.wanted_for.slice(0, 10))} ${o.wanted_for.slice(11, 16)}` : t('As soon as possible')); };

export function Lines({ lines }: { lines: OrderLine[] }) {
  const { lang } = useSession();
  return <>{lines.map((l, k) => (
    <View key={k} style={os.line}>
      <View style={{ flex: 1, gap: 2 }}>
        <T weight="600">{`${l.qty} × ${nameOf(l, lang)}${l.size ? ` (${l.size})` : ''}`}</T>
        {l.addons.length ? <T size="sm" muted>{`+ ${l.addons.map((a) => nameOf(a, lang)).join(', ')}`}</T> : null}
        {l.note ? <T size="sm">{l.note}</T> : null}
      </View>
      <T>{sar(l.qty * l.unit_h)}</T>
    </View>
  ))}</>;
}

/** Everything about one phone order, with its lines and its total. */
export function OrderFacts({ o, branch }: { o: PhoneOrder; branch?: boolean }) {
  const { t } = useSession(), wanted = useWanted();
  return (
    <View style={{ gap: 6 }}>
      {branch ? <Fact label={t('Branch')} value={o.branch_name} /> : null}
      <Fact label={t('Customer')} value={o.customer_name || '—'} />
      <Fact label={t('Pickup or delivery')} value={t(ORDER_KIND[o.kind])} />
      <Fact label={t('Wanted')} value={wanted(o)} />
      {o.address ? <Fact label={t('Address')} value={o.address} /> : null}
      {o.till_no ? <Fact label={t('Order number on the till')} value={o.till_no} /> : null}
      {o.phone ? <View style={os.row}><RingButton phone={o.phone} /></View> : null}
      {o.note ? <Note tone="warn">{o.note}</Note> : null}
      {o.reason ? <Note tone="bad">{o.reason}</Note> : null}
      <Lines lines={o.lines} />
      {o.delivery_h ? <Fact label={t('Delivery fee')} value={sar(o.delivery_h)} /> : null}
      <View style={os.row}><T weight="700" style={{ flex: 1 }}>{t('Total, VAT included')}</T><T weight="700">{`${sar(o.total_h)} ${t('SAR')}`}</T></View>
    </View>
  );
}

/** One order in a list; a press shows or hides the rest. */
export function OrderCard({ o, late, open, onToggle, children }: { o: PhoneOrder; late?: boolean; open: boolean; onToggle: () => void; children?: React.ReactNode }) {
  const { t, lang } = useSession(), st = ORDER_STATE[o.status] ?? [o.status, 'plain'];
  return (
    <Card title={`${t('Phone order')} ${o.id}`} right={<Badge label={t(st[0])} tone={st[1]} />} edge={late ? color.bad : undefined} bodyStyle={{ gap: 6 }}>
      <T size="sm" muted>{[o.branch_name, fmtDateTime(o.created_at), o.created_by_name].filter(Boolean).join(' · ')}</T>
      {open ? <OrderFacts o={o} /> : <>
        <T weight="600">{[o.customer_name, o.phone].filter(Boolean).join(' · ') || '—'}</T>
        <T size="sm">{o.lines.map((l) => lineText(l, lang)).join('\n')}</T>
        {o.reason ? <T size="sm" color={color.bad}>{o.reason}</T> : null}
        <T weight="700">{`${sar(o.total_h)} ${t('SAR')}`}</T>
      </>}
      <View style={[os.row, { flexWrap: 'wrap' }]}><Button small kind="plain" label={t(open ? 'Hide details' : 'Details')} onPress={onToggle} />{children}</View>
    </Card>
  );
}

export function CallLine({ c, children }: { c: Call; children?: React.ReactNode }) {
  const { t } = useSession(), st = CALL_STATE[c.state] ?? [c.state, 'plain'], bk = c.back_state ? BACK_STATE[c.back_state] : null, by = c.user_name || c.branch_name || c.ext;
  return (
    <View style={[os.line, { alignItems: 'flex-start', flexWrap: 'wrap' }]}>
      <View style={{ flex: 1, gap: 2, minWidth: 180 }}>
        <T weight="600">{c.phone || t('Hidden number')}</T>
        {c.customer_name ? <T>{c.customer_name}</T> : null}
        <T size="sm" muted>{[fmtDateTime(c.started_at), c.direction === 'OUT' ? t('We called') : '', c.state !== 'MISSED' && by ? by : '', c.talk_s ? `${Math.floor(c.talk_s / 60)}:${String(c.talk_s % 60).padStart(2, '0')}` : ''].filter(Boolean).join(' · ')}</T>
        {c.note || c.back_note ? <T size="sm">{c.note || c.back_note}</T> : null}
        {children}
      </View>
      <View style={{ gap: 4, alignItems: 'flex-end' }}><Badge label={t(st[0])} tone={st[1]} />{bk ? <Badge label={t(bk[0])} tone={bk[1]} /> : null}</View>
    </View>
  );
}
export const useWaited = () => { const { t } = useSession(); return (from: string, to?: string) => t(...waited(from, to)); };
