// The selling screen of the POS till: the menu on one side, the basket on the other (stacked on a phone), then pay
// by cash (with change) or card (the branch's separate card machine; the cashier records it). Also the till's
// recent sales (with void), sending now, and closing the shift with a blind count.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useMemo, useState, type ReactNode } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Badge, Button, Card, Field, Note, T, ui } from '@/components/ui';
import { fmtDateTime } from '@/lib/format';
import {
  addToBasket, basketTotals, cashPayment, categories, itemName, ORDER_TYPES, parseSar, sar, setQty,
  type BasketLine, type OrderType, type PosItem, type PosOrder, type PosPayment,
} from '@/lib/pos-core';
import type { PosTill } from '@/lib/pos';
import type { Printing } from '@/lib/print';
import { stuckJobs } from '@/lib/print-core';
import { useSession } from '@/lib/session';
import { color, radius, shadow, space } from '@/lib/theme';
import { AmountField, Chip, TillStrip } from './PosParts';
import { PrintersSheet } from './PrintersSheet';
import { ZatcaSheet } from './ZatcaSheet';

const TYPE_LABEL: Record<OrderType, string> = { PICKUP: 'Pickup', DINE_IN: 'Dine-in', DELIVERY: 'Delivery', CALL_CENTER: 'Call centre', APP: 'Spicy Meal app', AGGREGATOR: 'Delivery app' };
const CARD_BRANDS = ['Mada', 'Visa', 'Mastercard', 'Other'];

export function Sell({ till, printing }: { till: PosTill; printing: Printing }) {
  const { t, lang } = useSession();
  const { width } = useWindowDimensions();
  const wide = width >= 760;
  const cats = useMemo(() => categories(till.boot?.menu.items ?? [], lang), [till.boot, lang]);
  const [cat, setCat] = useState(0);
  const [basket, setBasket] = useState<BasketLine[]>([]);
  const [orderType, setOrderType] = useState<OrderType>('PICKUP');
  const [sizeOf, setSizeOf] = useState<PosItem | null>(null);
  const [paying, setPaying] = useState<'CASH' | 'CARD' | null>(null);
  const [done, setDone] = useState<{ no: string; change_h: number } | null>(null);
  const [panel, setPanel] = useState<'sales' | 'close' | 'printers' | 'zatca' | null>(null);
  // slips that stopped trying on their own and wait for the cashier
  const notPrinted = stuckJobs(printing.queue).filter((j) => !j.next_at).length;
  const totals = basketTotals(basket);
  const items = cats[Math.min(cat, cats.length - 1)]?.items ?? [];

  const tap = (i: PosItem) => {
    setDone(null);
    if (i.sizes.length === 1) setBasket((b) => addToBasket(b, i, i.sizes[0]));
    else setSizeOf(i);
  };

  const pay = async (payment: PosPayment, change_h: number) => {
    try {
      const o = await till.sell({ basket, orderType, payments: [payment] });
      setBasket([]); setPaying(null); setOrderType('PICKUP');
      setDone({ no: till.receiptNo(o), change_h });
      void printing.afterSale(o, change_h);
    } catch (e) { Alert.alert(t('Something went wrong'), t((e as Error).message)); }
  };

  const strip = (
    <TillStrip till={till} actions={
      <View style={[ui.row, { flexWrap: 'wrap' }]}>
        <Button small kind="plain" icon="sync" label={t('Send now')} onPress={() => { void till.sync(true); }} />
        <Button small kind="plain" icon="receipt" label={t('Sales')} onPress={() => setPanel('sales')} />
        <Button small kind="plain" icon="print" label={t('Printers')} onPress={() => setPanel('printers')} />
        <Button small kind="plain" icon={till.signs ? 'shield-checkmark' : 'document-text'} label={t('ZATCA')} onPress={() => setPanel('zatca')} />
        <Button small kind="plain" icon="lock-closed" label={t('Close shift')} onPress={() => setPanel('close')} />
        <Button small kind="plain" icon="log-out" label={t('Switch cashier')} onPress={till.signOut} />
      </View>
    } />
  );

  const menu = (
    <View style={{ flex: wide ? 3 : undefined, gap: space.md }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
        {cats.map((c, i) => <Chip key={c.name} label={c.name} on={i === cat} onPress={() => setCat(i)} />)}
      </ScrollView>
      {!cats.length ? <Note tone="info">{t('No menu yet. The menu comes from LazyWait every night; tap Send now when online.')}</Note> : null}
      <View style={s.grid}>
        {items.map((i) => (
          <Pressable key={i.menu_item_id} onPress={() => tap(i)} accessibilityRole="button" accessibilityLabel={itemName(i, lang)}
            style={({ pressed }) => [s.item, pressed && { transform: [{ scale: 0.97 }], backgroundColor: color.goldTint }]}>
            <T weight="600" numberOfLines={3}>{itemName(i, lang)}</T>
            <T size="sm" muted style={{ marginTop: 'auto' }}>{i.sizes.length > 1 ? `${sar(Math.min(...i.sizes.map((z) => z.price_h)))}+` : sar(i.sizes[0].price_h)}</T>
          </Pressable>
        ))}
      </View>
    </View>
  );

  const side = (
    <Card title={t('Order')} right={totals.items ? <Badge tone="gold" dot={false} label={totals.items === 1 ? t('1 item') : t('{n} items', { n: totals.items })} /> : null} style={{ flex: wide ? 2 : undefined, alignSelf: 'flex-start', width: wide ? undefined : '100%' }}>
      <View style={[ui.row, { flexWrap: 'wrap' }]}>
        {ORDER_TYPES.map((ot) => <Chip key={ot} label={t(TYPE_LABEL[ot])} on={orderType === ot} onPress={() => setOrderType(ot)} />)}
      </View>
      {done ? <Note tone="ok">{t('Sale saved, receipt {n}', { n: done.no })}{done.change_h ? ` · ${t('Change')} ${sar(done.change_h)}` : ''}</Note> : null}
      {basket.length ? basket.map((l) => (
        <View key={l.key} style={[ui.row, s.line]}>
          <View style={ui.grow}>
            <T weight="600">{itemName(l.item, lang)}</T>
            <T size="sm" muted>{[l.size.size, sar(l.size.price_h)].filter(Boolean).join(' · ')}</T>
          </View>
          <Pressable onPress={() => setBasket((b) => setQty(b, l.key, l.qty - 1))} accessibilityLabel={t('Less')} hitSlop={8} style={s.qtyBtn}><Ionicons name="remove" size={18} color={color.ink} /></Pressable>
          <T weight="700" style={{ minWidth: 26, textAlign: 'center' }}>{l.qty}</T>
          <Pressable onPress={() => setBasket((b) => setQty(b, l.key, l.qty + 1))} accessibilityLabel={t('More')} hitSlop={8} style={s.qtyBtn}><Ionicons name="add" size={18} color={color.ink} /></Pressable>
          <T weight="600" style={{ minWidth: 64, textAlign: 'right' }}>{sar(l.qty * l.size.price_h)}</T>
        </View>
      )) : <T muted style={{ textAlign: 'center', paddingVertical: space.lg }}>{t('Tap items on the menu to add them.')}</T>}
      <View style={s.totals}>
        <View style={ui.row}><T style={ui.grow} weight="700" size="lg">{t('Total, VAT included')}</T><T weight="700" size="xl">{sar(totals.total_h)}</T></View>
        <View style={ui.row}><T style={ui.grow} muted>{t('VAT 15% included')}</T><T muted>{sar(totals.vat_h)}</T></View>
      </View>
      <View style={ui.row}>
        <Button icon="cash" label={t('Cash')} onPress={() => setPaying('CASH')} disabled={!basket.length} style={ui.grow} />
        <Button icon="card" kind="dark" label={t('Card')} onPress={() => setPaying('CARD')} disabled={!basket.length} style={ui.grow} />
      </View>
      {basket.length ? <Button kind="plain" label={t('Clear order')} onPress={() => setBasket([])} /> : null}
    </Card>
  );

  return (
    <View style={{ flex: 1 }}>
      {strip}
      {notPrinted ? (
        <View style={{ paddingHorizontal: space.lg, paddingTop: space.md }}>
          <Note tone="bad" action={<Button small kind="plain" icon="print" label={t('Print again')} onPress={() => { void printing.retry(); }} />}>
            {notPrinted === 1 ? t('1 slip did not print. Check the printer.') : t('{n} slips did not print. Check the printer.', { n: notPrinted })}
          </Note>
        </View>
      ) : null}
      <ScrollView contentContainerStyle={[s.body, wide && { flexDirection: 'row', alignItems: 'flex-start' }]} keyboardShouldPersistTaps="handled">
        {menu}
        {side}
      </ScrollView>

      <Sheet visible={!!sizeOf} onClose={() => setSizeOf(null)} title={sizeOf ? itemName(sizeOf, lang) : ''}>
        {sizeOf?.sizes.map((z) => (
          <Button key={`${z.price_id}${z.size}`} kind="plain" label={`${z.size ?? '—'} · ${sar(z.price_h)}`}
            onPress={() => { setBasket((b) => addToBasket(b, sizeOf, z)); setSizeOf(null); }} />
        ))}
      </Sheet>

      {paying ? <PaySheet kind={paying} totalH={totals.total_h} onClose={() => setPaying(null)} onPay={pay} /> : null}
      {panel === 'sales' ? <SalesSheet till={till} printing={printing} onClose={() => setPanel(null)} /> : null}
      {panel === 'printers' ? <PrintersSheet printing={printing} onClose={() => setPanel(null)} /> : null}
      {panel === 'zatca' ? <ZatcaSheet till={till} onClose={() => setPanel(null)} /> : null}
      {panel === 'close' ? <CloseShiftSheet till={till} onClose={() => setPanel(null)} /> : null}
    </View>
  );
}

export function Sheet({ visible, onClose, title, children }: { visible: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const { lang, t } = useSession();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} supportedOrientations={['portrait', 'landscape']}>
      <View style={s.scrim}>
        <View style={[s.sheet, { direction: lang === 'ar' ? 'rtl' : 'ltr' }]}>
          <View style={[ui.row, { paddingBottom: space.sm, borderBottomWidth: 1, borderBottomColor: color.line }]}><T size="lg" weight="700" style={ui.grow}>{title}</T>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={t('Close')} hitSlop={10}><Ionicons name="close" size={24} color={color.ink3} /></Pressable></View>
          <ScrollView contentContainerStyle={{ gap: space.md }} keyboardShouldPersistTaps="handled">{children}</ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function PaySheet({ kind, totalH, onClose, onPay }: { kind: 'CASH' | 'CARD'; totalH: number; onClose: () => void; onPay: (p: PosPayment, change_h: number) => Promise<void> }) {
  const { t } = useSession();
  const [given, setGiven] = useState('');
  const [brand, setBrand] = useState('Mada');
  const [ref, setRef] = useState('');
  const [busy, setBusy] = useState(false);
  const givenH = given.trim() === '' ? totalH : parseSar(given);
  const cash = givenH == null ? null : cashPayment(totalH, givenH);
  const quick = [...new Set([totalH, ...[5000, 10000, 20000, 50000].filter((x) => x > totalH)])].slice(0, 4);
  const go = async (p: PosPayment, change: number) => { setBusy(true); try { await onPay(p, change); } finally { setBusy(false); } };
  return (
    <Sheet visible onClose={onClose} title={`${kind === 'CASH' ? t('Cash') : t('Card')} · ${sar(totalH)}`}>
      {kind === 'CASH' ? (
        <>
          <AmountField label={t('Cash given (SAR)')} value={given} onChange={setGiven} />
          <View style={[ui.row, { flexWrap: 'wrap' }]}>{quick.map((q) => <Chip key={q} label={q === totalH ? t('Exact') : sar(q)} on={givenH === q} onPress={() => setGiven(sar(q))} />)}</View>
          {cash ? <Note tone="ok">{t('Change')}: {sar(cash.change_h)}</Note> : <Note tone="bad">{t('Not enough cash')}</Note>}
          <Button icon="checkmark" label={t('Paid')} busy={busy} disabled={!cash} onPress={() => { if (cash) void go(cash.payment, cash.change_h); }} />
        </>
      ) : (
        <>
          <T muted>{t('Take the card on the branch’s card machine first, then record it here.')}</T>
          <View style={[ui.row, { flexWrap: 'wrap' }]}>{CARD_BRANDS.map((b) => <Chip key={b} label={t(b)} on={brand === b} onPress={() => setBrand(b)} />)}</View>
          <Field label={t('Approval number (optional)')} value={ref} onChangeText={setRef} maxLength={40} />
          <Button icon="checkmark" label={t('Paid by card')} busy={busy}
            onPress={() => { void go({ method: 'CARD', brand, amount_h: totalH, reference: ref.trim() || null }, 0); }} />
        </>
      )}
    </Sheet>
  );
}

function SalesSheet({ till, printing, onClose }: { till: PosTill; printing: Printing; onClose: () => void }) {
  const { t, lang } = useSession();
  const [voiding, setVoiding] = useState<PosOrder | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const waiting = new Set([...till.outbox.orders.map((o) => o.uuid), ...(till.outbox.invoices ?? []).map((i) => i.order_uuid)]);
  return (
    <Sheet visible onClose={onClose} title={t('Sales on this till')}>
      {till.outbox.refused.length ? (
        <Card title={t('Refused by the server')} edge={color.bad}>
          {till.outbox.refused.slice(0, 10).map((r) => <T key={r.uuid + r.at} size="sm">{r.label} · {t(r.error)}</T>)}
        </Card>
      ) : null}
      {till.recent.length ? till.recent.map((o) => (
        <View key={o.uuid} style={[ui.row, s.line]}>
          <View style={ui.grow}>
            <T weight="700">{till.receiptNo(o)} · {sar(o.total_h)}</T>
            <T size="sm" muted>{fmtDateTime(o.created_at)} · {t(TYPE_LABEL[o.order_type])} · {o.lines.map((l) => `${l.qty}× ${itemName(l, lang)}`).join(', ')}</T>
          </View>
          {o.status !== 'PAID' ? <Badge tone="bad" label={t('Voided')} /> : waiting.has(o.uuid) ? <Badge tone="warn" label={t('Waiting')} /> : <Badge tone="ok" label={t('Sent')} />}
          {printing.settings.receipt ? <Button small kind="plain" icon="print" label={t('Receipt')} onPress={() => { void printing.reprint(o, 'receipt'); }} /> : null}
          {printing.settings.kitchen ? <Button small kind="plain" icon="restaurant" label={t('Kitchen')} onPress={() => { void printing.reprint(o, 'kitchen'); }} /> : null}
          {o.status === 'PAID' && o.cashier_id === till.cashier?.id ? <Button small kind="plain" label={t('Void')} onPress={() => { setReason(''); setVoiding(o); }} /> : null}
        </View>
      )) : <T muted>{t('No sales on this till yet.')}</T>}
      {voiding ? (
        <Card title={t('Void receipt {n}?', { n: till.receiptNo(voiding) })} edge={color.accent}>
          <Field label={t('Why?')} required value={reason} onChangeText={setReason} maxLength={300} />
          <View style={ui.row}>
            <Button kind="plain" label={t('Cancel')} onPress={() => setVoiding(null)} style={ui.grow} />
            <Button label={t('Void')} busy={busy} disabled={!reason.trim() || busy} style={ui.grow}
              onPress={() => { setBusy(true); void till.voidOrder(voiding, reason.trim()).then(() => setVoiding(null)).finally(() => setBusy(false)); }} />
          </View>
        </Card>
      ) : null}
    </Sheet>
  );
}

function CloseShiftSheet({ till, onClose }: { till: PosTill; onClose: () => void }) {
  const { t } = useSession();
  const [counted, setCounted] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const h = parseSar(counted);
  return (
    <Sheet visible onClose={onClose} title={t('Close shift')}>
      <T muted>{t('Count all the cash in the drawer and type it. The till does not show what it expects; the office compares the two.')}</T>
      <AmountField label={t('Cash counted (SAR)')} value={counted} onChange={setCounted} />
      <Field label={t('Note (optional)')} value={note} onChangeText={setNote} maxLength={500} />
      <Button icon="lock-closed" label={t('Close shift')} busy={busy} disabled={h == null}
        onPress={() => { if (h == null) return; setBusy(true); void till.closeShift(h, note.trim() || null).then(onClose).finally(() => setBusy(false)); }} />
    </Sheet>
  );
}

const s = StyleSheet.create({
  body: { padding: space.lg, gap: space.lg, paddingBottom: space.xxl },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  item: { width: 150, minHeight: 96, backgroundColor: '#fff', borderRadius: radius.lg, padding: space.md, gap: 6, borderWidth: 1, borderColor: color.line, ...shadow.card },
  line: { paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: color.line },
  qtyBtn: { width: 34, height: 34, borderRadius: 17, borderWidth: 1, borderColor: color.line2, alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff' },
  totals: { gap: 4, paddingTop: space.sm },
  scrim: { flex: 1, backgroundColor: 'rgba(13,11,10,0.74)', alignItems: 'center', justifyContent: 'center', padding: space.lg },
  // the sheet stands out clearly from the dimmed till behind it: dark backdrop, gold edge, deep shadow
  sheet: { width: '100%', maxWidth: 560, maxHeight: '90%', backgroundColor: color.panel, borderRadius: radius.xl, padding: space.xl, gap: space.md, borderTopWidth: 4, borderTopColor: color.gold, boxShadow: '0 24px 60px -12px rgba(0,0,0,0.6)' },
});
