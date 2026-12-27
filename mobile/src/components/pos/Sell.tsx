// The selling screen of the POS till: the menu on one side, the basket on the other (stacked on a phone), then pay
// by cash (with change) or card (the branch's separate card machine; the cashier records it). Also the till's
// recent sales (with void and refund), sending now, and closing the shift with a blind count. An item with sizes or add-ons opens a
// sheet to pick them; a discount is picked from the office's list (stage 5).
import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Badge, Button, Card, Field, Note, T, ui } from '@/components/ui';
import { fmtDateTime } from '@/lib/format';
import {
  addToBasket, basketTotals, cashPayment, categories, discountAmount, discountProblem, groupsFor, itemName, leftToRefund, ORDER_TYPES, parseSar, pickProblem, refundPlan, refundProblem, sar, setQty, toggleAddon, unitOf,
  type BasketLine, type OrderType, type PosAddon, type PosBuyer, type PosDiscount, type PosItem, type PosOrder, type PosPayment, type PosSize,
} from '@/lib/pos-core';
import type { PosTill } from '@/lib/pos';
import type { Printing } from '@/lib/print';
import { stuckJobs } from '@/lib/print-core';
import { useSession } from '@/lib/session';
import { isCompanySale, mustAsk, saleState, TAX_STATE, type TaxState } from '@/lib/tax-core';
import { color, radius, shadow, space } from '@/lib/theme';
import { BuyerSheet, TaxInvoiceSheet, WhoSheet } from './CompanySheets';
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
  const [itemOf, setItemOf] = useState<PosItem | null>(null);
  const [discount, setDiscount] = useState<PosDiscount | null>(null);
  const [paying, setPaying] = useState<'CASH' | 'CARD' | null>(null);
  // the company buying this order, and whether the cashier said it is a person (asked once, on a big sale)
  const [buyer, setBuyer] = useState<PosBuyer | null>(null);
  const [person, setPerson] = useState(false);
  const [asking, setAsking] = useState<'CASH' | 'CARD' | null>(null); // how it is paid, once who is buying is known
  const [taxOf, setTaxOf] = useState<PosOrder | null>(null);
  const [done, setDone] = useState<{ no: string; change_h: number } | null>(null);
  const [panel, setPanel] = useState<'sales' | 'close' | 'printers' | 'zatca' | 'discount' | 'buyer' | null>(null);
  // slips that stopped trying on their own and wait for the cashier
  const notPrinted = stuckJobs(printing.queue).filter((j) => !j.next_at).length;
  const subtotal = basketTotals(basket).subtotal_h;
  // a discount that no longer fits the order (the basket went under its minimum) is not given; the cashier sees why
  const discountWhy = discount ? discountProblem(discount, subtotal, new Date()) : null;
  const given = discount && !discountWhy ? discount : null;
  const totals = basketTotals(basket, discountAmount(given, subtotal));
  const discountLabel = (d: PosDiscount) => `${lang === 'ar' && d.name_ar ? d.name_ar : d.name_en} · ${d.kind === 'PERCENT' ? `${(d.percent_bp ?? 0) / 100}%` : sar(d.amount_h ?? 0)}`;
  const items = cats[Math.min(cat, cats.length - 1)]?.items ?? [];

  const tap = (i: PosItem) => {
    setDone(null);
    if (i.sizes.length === 1 && !groupsFor(till.boot, i).length) setBasket((b) => addToBasket(b, i, i.sizes[0]));
    else setItemOf(i);
  };

  // the last item taken off ends the order: the next customer is asked again who is buying
  const less = (l: BasketLine) => {
    const next = setQty(basket, l.key, l.qty - 1);
    setBasket(next);
    if (!next.length) { setBuyer(null); setPerson(false); }
  };

  const pay = async (payment: PosPayment, change_h: number) => {
    try {
      const o = await till.sell({ basket, orderType, payments: [payment], discount: given, buyer });
      setBasket([]); setPaying(null); setOrderType('PICKUP'); setDiscount(null); setBuyer(null); setPerson(false);
      setDone({ no: till.receiptNo(o), change_h });
      void printing.afterSale(o, change_h);
      if (isCompanySale(o)) setTaxOf(o);
    } catch (e) { Alert.alert(t('Something went wrong'), t((e as Error).message)); }
  };

  const big = mustAsk(totals.total_h), takesCompany = till.company !== 'off';
  const startPay = (kind: 'CASH' | 'CARD') => { if (big && takesCompany && !buyer && !person) setAsking(kind); else setPaying(kind); };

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
      {till.signs && (till.zatcaError || till.clockOff) ? <Note tone="warn" action={<Button small kind="plain" icon="open-outline" label={t('Open ZATCA')} onPress={() => setPanel('zatca')} />}>
        {t(till.zatcaError ? 'The last sale was saved without a tax invoice' : 'This iPad’s clock is wrong, and so is the time on its tax invoices')}</Note> : null}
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
            <T size="sm" muted>{[l.size.size, sar(unitOf(l))].filter(Boolean).join(' · ')}</T>
            {l.addons?.length ? <T size="sm" color={color.ink2}>+ {l.addons.map((a) => itemName(a, lang)).join(', ')}</T> : null}
          </View>
          <Pressable onPress={() => less(l)} accessibilityLabel={t('Less')} hitSlop={8} style={s.qtyBtn}><Ionicons name="remove" size={18} color={color.ink} /></Pressable>
          <T weight="700" style={{ minWidth: 26, textAlign: 'center' }}>{l.qty}</T>
          <Pressable onPress={() => setBasket((b) => setQty(b, l.key, l.qty + 1))} accessibilityLabel={t('More')} hitSlop={8} style={s.qtyBtn}><Ionicons name="add" size={18} color={color.ink} /></Pressable>
          <T weight="600" style={{ minWidth: 64, textAlign: 'right' }}>{sar(l.qty * unitOf(l))}</T>
        </View>
      )) : <T muted style={{ textAlign: 'center', paddingVertical: space.lg }}>{t('Tap items on the menu to add them.')}</T>}
      <View style={s.totals}>
        {given ? <View style={ui.row}><T style={ui.grow} muted>{t('Subtotal')}</T><T muted>{sar(totals.subtotal_h)}</T></View> : null}
        {given ? <View style={ui.row}><T style={ui.grow} color={color.accent}>{lang === 'ar' && given.name_ar ? given.name_ar : given.name_en}</T><T color={color.accent}>-{sar(totals.discount_h)}</T></View> : null}
        {discount && discountWhy ? <Note tone="warn">{t('{name} is not given: {why}', { name: discountLabel(discount), why: t(WHY[discountWhy], { n: sar(discount.min_spend_h) }) })}</Note> : null}
        <View style={ui.row}><T style={ui.grow} weight="700" size="lg">{t('Total, VAT included')}</T><T weight="700" size="xl">{sar(totals.total_h)}</T></View>
        <View style={ui.row}><T style={ui.grow} muted>{t('VAT 15% included')}</T><T muted>{sar(totals.vat_h)}</T></View>
      </View>
      <View style={ui.row}>
        <Button icon="cash" label={t('Cash')} onPress={() => startPay('CASH')} disabled={!basket.length} style={ui.grow} />
        <Button icon="card" kind="dark" label={t('Card')} onPress={() => startPay('CARD')} disabled={!basket.length} style={ui.grow} />
      </View>
      {basket.length && takesCompany ? <Button kind="plain" icon="business" label={buyer ? `${t('Tax invoice for')}: ${buyer.name}` : t('Tax invoice for a company')} onPress={() => setPanel('buyer')} /> : null}
      {basket.length && !takesCompany && big && till.signs ? <Note tone="warn">{t('A company needs a full tax invoice for this sale, and the till cannot make one yet: the office has not linked the invoices to companies to ZATCA. For a person this is fine.')}</Note> : null}
      {basket.length && till.boot?.discounts?.length ? (
        <Button kind="plain" icon="pricetag" label={discount ? `${t('Discount')}: ${discountLabel(discount)}` : t('Give a discount')} onPress={() => setPanel('discount')} />
      ) : null}
      {basket.length ? <Button kind="plain" label={t('Clear order')} onPress={() => { setBasket([]); setDiscount(null); setBuyer(null); setPerson(false); }} /> : null}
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

      {itemOf ? <ItemSheet item={itemOf} till={till} onClose={() => setItemOf(null)}
        onAdd={(z, adds) => { setBasket((b) => addToBasket(b, itemOf, z, 1, adds)); setItemOf(null); }} /> : null}
      {panel === 'discount' ? (
        <Sheet visible onClose={() => setPanel(null)} title={t('Give a discount')}>
          <T muted>{t('Only the discounts set in the office can be given.')}</T>
          {(till.boot?.discounts ?? []).map((d) => {
            const why = discountProblem(d, subtotal, new Date());
            return (
              <View key={d.id} style={{ gap: 4 }}>
                <Button kind={discount?.id === d.id ? 'dark' : 'plain'} label={`${discountLabel(d)}${why ? '' : ` · -${sar(discountAmount(d, subtotal))}`}`} disabled={!!why}
                  onPress={() => { setDiscount(d); setPanel(null); }} />
                {why ? <T size="sm" muted>{t(WHY[why], { n: sar(d.min_spend_h) })}</T> : null}
              </View>
            );
          })}
          {discount ? <Button kind="plain" icon="close" label={t('No discount')} onPress={() => { setDiscount(null); setPanel(null); }} /> : null}
        </Sheet>
      ) : null}

      {asking && panel !== 'buyer' ? <WhoSheet onClose={() => setAsking(null)} onPerson={() => { setPerson(true); setPaying(asking); setAsking(null); }} onCompany={() => setPanel('buyer')} /> : null}
      {panel === 'buyer' ? <BuyerSheet till={till} start={buyer} title={t('Tax invoice for a company')} ok={t('Use for this order')} onClose={() => setPanel(null)}
        onOk={(b) => { setBuyer(b); setPanel(null); if (asking) { setPaying(asking); setAsking(null); } }} onRemove={() => { setBuyer(null); setPanel(null); }} /> : null}
      {taxOf ? <TaxInvoiceSheet till={till} printing={printing} order={taxOf} onClose={() => setTaxOf(null)} /> : null}
      {paying ? <PaySheet kind={paying} totalH={totals.total_h} onClose={() => setPaying(null)} onPay={pay} /> : null}
      {panel === 'sales' ? <SalesSheet till={till} printing={printing} onClose={() => setPanel(null)} /> : null}
      {panel === 'printers' ? <PrintersSheet printing={printing} onClose={() => setPanel(null)} /> : null}
      {panel === 'zatca' ? <ZatcaSheet till={till} onClose={() => setPanel(null)} /> : null}
      {panel === 'close' ? <CloseShiftSheet till={till} onClose={() => setPanel(null)} /> : null}
    </View>
  );
}

const WHY = { min_spend: 'Only for orders of {n} or more', not_yet: 'Not started yet', ended: 'Ended' } as const;

/** Picking the size and add-ons of an item before it goes in the order. */
function ItemSheet({ item, till, onClose, onAdd }: { item: PosItem; till: PosTill; onClose: () => void; onAdd: (z: PosSize, adds: PosAddon[]) => void }) {
  const { t, lang } = useSession();
  const groups = groupsFor(till.boot, item);
  const [size, setSize] = useState<PosSize>(item.sizes[0]);
  const [picked, setPicked] = useState<PosAddon[]>([]);
  const problem = pickProblem(groups, picked);
  const unit = size.price_h + picked.reduce((n, a) => n + a.price_h, 0);
  const rule = (g: { min_pick: number; max_pick: number }) =>
    g.min_pick && g.min_pick === g.max_pick ? t('Pick {n}', { n: g.min_pick })
      : [g.min_pick ? t('Pick at least {n}', { n: g.min_pick }) : t('Optional'), g.max_pick ? t('at most {n}', { n: g.max_pick }) : ''].filter(Boolean).join(' · ');
  return (
    <Sheet visible onClose={onClose} title={itemName(item, lang)}>
      {item.sizes.length > 1 ? (
        <View style={{ gap: 6 }}>
          <T weight="600">{t('Size')}</T>
          <View style={[ui.row, { flexWrap: 'wrap' }]}>
            {item.sizes.map((z) => <Chip key={`${z.price_id}${z.size}`} label={`${z.size ?? '—'} · ${sar(z.price_h)}`} on={z === size} onPress={() => setSize(z)} />)}
          </View>
        </View>
      ) : null}
      {groups.map((g) => (
        <View key={g.id} style={{ gap: 6 }}>
          <View style={ui.row}><T weight="600" style={ui.grow}>{itemName(g, lang)}</T><T size="sm" muted>{rule(g)}</T></View>
          <View style={[ui.row, { flexWrap: 'wrap' }]}>
            {g.addons.map((a) => <Chip key={a.id} label={`${itemName(a, lang)}${a.price_h ? ` +${sar(a.price_h)}` : ''}`} on={picked.some((x) => x.id === a.id)}
              onPress={() => setPicked((p) => toggleAddon(g, p, a))} />)}
          </View>
        </View>
      ))}
      {problem ? <Note tone="info">{t(problem.need === 'more' ? 'Pick more in {g}' : 'Pick fewer in {g}', { g: itemName(problem.group, lang) })}</Note> : null}
      <Button icon="add" label={`${t('Add to order')} · ${sar(unit)}`} disabled={!!problem} onPress={() => onAdd(size, picked)} />
    </Sheet>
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
  const [refunding, setRefunding] = useState<PosOrder | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [taxOf, setTaxOf] = useState<PosOrder | null>(null);
  const waiting = new Set([...till.outbox.orders.map((o) => o.uuid), ...(till.outbox.refunds ?? []).map((r) => r.order_uuid), ...(till.outbox.invoices ?? []).map((i) => i.order_uuid)]);
  const now = new Date();
  // where ZATCA is with each sale to a company, looked up when the list opens and after its sheet is closed
  const [states, setStates] = useState<Record<string, TaxState | null>>({});
  const [tick, setTick] = useState(0); // looked up again while ZATCA has not answered
  const { taxNow } = till;
  const companyIds = till.recent.filter((o) => isCompanySale(o) && !waiting.has(o.uuid)).slice(0, 15).map((o) => o.uuid).join(' ');
  useEffect(() => {
    if (taxOf || !companyIds) return;
    let on = true;
    for (const uuid of companyIds.split(' ')) void taxNow({ uuid }).then((x) => { if (on) setStates((s) => ({ ...s, [uuid]: saleState(x) })); }).catch(() => undefined);
    return () => { on = false; };
    // the functions of the till are new on every draw
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [companyIds, taxOf, tick]);
  const coming = !taxOf && Object.values(states).includes('PENDING');
  useEffect(() => { if (!coming) return; const id = setInterval(() => setTick((n) => n + 1), 15_000); return () => clearInterval(id); }, [coming]);
  if (taxOf) return <TaxInvoiceSheet till={till} printing={printing} order={taxOf} onClose={() => setTaxOf(null)} />;
  return (
    <Sheet visible onClose={onClose} title={t('Sales on this till')}>
      {till.outbox.refused.length ? (
        <Card title={t('Refused by the server')} edge={color.bad}>
          {till.outbox.refused.slice(0, 10).map((r) => <T key={r.uuid + r.at} size="sm">{r.label} · {t(r.error)}</T>)}
        </Card>
      ) : null}
      {refunding ? <RefundCard till={till} printing={printing} order={refunding} onDone={() => setRefunding(null)} /> : null}
      {!refunding && till.recent.length ? till.recent.map((o) => {
        const back = (o.refunds ?? []).reduce((sum, r) => sum + r.amount_h, 0);
        const allBack = o.status === 'PAID' && (o.refunds?.length ?? 0) > 0 && leftToRefund(o).every((q) => q <= 0);
        return (
          <View key={o.uuid} style={s.line}>
            <View style={[ui.row, { flexWrap: 'wrap' }]}>
              <View style={[ui.grow, { flexBasis: 220 }]}>
                <T weight="700">{till.receiptNo(o)} · {sar(o.total_h)}</T>
                <T size="sm" muted>{fmtDateTime(o.created_at)} · {t(TYPE_LABEL[o.order_type])} · {o.lines.map((l) => `${l.qty}× ${itemName(l, lang)}`).join(', ')}</T>
              </View>
              {till.isPractice(o) ? <Badge tone="warn" label={t('Practice')} /> : null}
              {o.status !== 'PAID' ? <Badge tone="bad" label={t('Voided')} /> : allBack ? <Badge tone="bad" label={t('Refunded')} />
                : back ? <Badge tone="warn" label={t('Part refunded')} /> : waiting.has(o.uuid) ? <Badge tone="warn" label={t('Waiting##to send')} /> : <Badge tone="ok" label={t('Sent')} />}
              {states[o.uuid] ? <Badge tone={(TAX_STATE[states[o.uuid]!] ?? ['', 'plain'])[1]} label={t((TAX_STATE[states[o.uuid]!] ?? [states[o.uuid]!])[0])} /> : null}
              {isCompanySale(o) ? <Button small kind="plain" icon="business" label={t('Tax invoice')} onPress={() => setTaxOf(o)} /> : null}
              {printing.settings.receipt ? <Button small kind="plain" icon="print" label={t('Receipt')} onPress={() => { void printing.reprint(o, 'receipt'); }} /> : null}
              {printing.settings.kitchen ? <Button small kind="plain" icon="restaurant" label={t('Kitchen')} onPress={() => { void printing.reprint(o, 'kitchen'); }} /> : null}
              {!refundProblem(o, now) && till.isPractice(o) === till.training ? <Button small kind="plain" icon="return-down-back" label={t('Refund')} onPress={() => { setVoiding(null); setRefunding(o); }} /> : null}
              {o.status === 'PAID' && !o.refunds?.length && o.cashier_id === till.cashier?.id && till.isPractice(o) === till.training ? <Button small kind="plain" label={t('Void')} onPress={() => { setReason(''); setVoiding(o); }} /> : null}
            </View>
            {(o.refunds ?? []).map((r) => (
              <View key={r.uuid} style={[ui.row, { paddingTop: 4 }]}>
                <T size="sm" color={color.ink2} style={ui.grow}>
                  {t('Refund {n}', { n: r.number })} · {sar(r.amount_h)} · {fmtDateTime(r.created_at)} · {r.reason}
                </T>
                {printing.settings.receipt ? <Button small kind="plain" icon="print" label={t('Slip')} onPress={() => { void printing.refund(o, r, { reprint: true }); }} /> : null}
              </View>
            ))}
          </View>
        );
      }) : !refunding ? <T muted>{t('No sales on this till yet.')}</T> : null}
      {voiding ? (
        <Card title={t('Void receipt {n}?', { n: till.receiptNo(voiding) })} edge={color.accent}>
          <Field label={t('Why?')} required value={reason} onChangeText={setReason} maxLength={300} />
          <View style={ui.row}>
            <Button kind="plain" label={t('Cancel##go back')} onPress={() => setVoiding(null)} style={ui.grow} />
            <Button label={t('Void')} busy={busy} disabled={!reason.trim() || busy} style={ui.grow}
              onPress={() => { setBusy(true); void till.voidOrder(voiding, reason.trim()).then(() => setVoiding(null)).catch((e: Error) => Alert.alert(t('Not voided'), t(e.message))).finally(() => setBusy(false)); }} />
          </View>
        </Card>
      ) : null}
    </Sheet>
  );
}

const METHOD_BACK: Record<string, string> = { CASH: 'Cash from the drawer', CARD: 'Back to the card (on the card machine)', OTHER: 'Other' };

/** Giving money back: tick the items (all, or some of a line), write why, and see how much goes back and how. */
function RefundCard({ till, printing, order, onDone }: { till: PosTill; printing: Printing; order: PosOrder; onDone: () => void }) {
  const { t, lang } = useSession();
  const left = leftToRefund(order);
  const [picks, setPicks] = useState<Record<number, number>>({});
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const plan = refundPlan(order, picks);
  const set = (seq: number, q: number) => setPicks((p) => ({ ...p, [seq]: Math.max(0, Math.min(left[seq - 1], q)) }));
  const all = () => setPicks(Object.fromEntries(left.map((q, i) => [i + 1, q])));
  const go = () => {
    setBusy(true);
    void till.refund(order, picks, reason.trim())
      .then((r) => {
        // the refund is saved: close the form (so it cannot be given twice); a slip that fails can be printed again from the list
        onDone();
        printing.refund(r.order, r.refund).catch(() => Alert.alert(t('Refund saved, slip not printed'), t('Print it again from the sales list.')));
      })
      .catch((e: Error) => { setBusy(false); Alert.alert(t('Not refunded'), t(e.message)); });
  };
  return (
    <Card title={t('Refund receipt {n}', { n: till.receiptNo(order) })} edge={color.accent}>
      <T size="sm" muted>{t('Tick what the customer gives back. The money goes back the way the sale was paid.')}</T>
      {order.lines.map((l, i) => left[i] > 0 ? (
        <View key={i} style={[ui.row, s.line]}>
          <View style={ui.grow}>
            <T weight="600">{itemName(l, lang)}{l.size ? ` (${l.size})` : ''}</T>
            <T size="sm" muted>{t('{n} can be given back', { n: left[i] })} · {sar(l.total_h / l.qty)}</T>
          </View>
          <Pressable onPress={() => set(i + 1, (picks[i + 1] ?? 0) - 1)} accessibilityLabel={t('Less')} hitSlop={8} style={s.qtyBtn}><Ionicons name="remove" size={18} color={color.ink} /></Pressable>
          <T weight="700" style={{ minWidth: 26, textAlign: 'center' }}>{picks[i + 1] ?? 0}</T>
          <Pressable onPress={() => set(i + 1, (picks[i + 1] ?? 0) + 1)} accessibilityLabel={t('More')} hitSlop={8} style={s.qtyBtn}><Ionicons name="add" size={18} color={color.ink} /></Pressable>
        </View>
      ) : null)}
      <Button kind="plain" small icon="checkmark-done" label={t('Everything left')} onPress={all} />
      <Field label={t('Why is the money given back?')} required value={reason} onChangeText={setReason} maxLength={300} />
      {plan ? (
        <View style={s.totals}>
          <View style={ui.row}><T weight="700" style={ui.grow}>{t('Given back')}</T><T weight="700">{sar(plan.amount_h)}</T></View>
          {plan.amount_h !== plan.gross_h ? <T size="sm" muted>{t('Less the discount on these items: {d}', { d: sar(plan.gross_h - plan.amount_h) })}</T> : null}
          {plan.payments.map((p) => <View key={p.method} style={ui.row}><T size="sm" style={ui.grow}>{t(METHOD_BACK[p.method])}</T><T size="sm">{sar(p.amount_h)}</T></View>)}
        </View>
      ) : null}
      <View style={ui.row}>
        <Button kind="plain" label={t('Cancel')} onPress={onDone} style={ui.grow} />
        <Button icon="return-down-back" label={plan ? t('Give back {a}', { a: sar(plan.amount_h) }) : t('Refund')} busy={busy} disabled={!plan || !reason.trim() || busy} style={ui.grow} onPress={go} />
      </View>
    </Card>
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
  scrim: { flex: 1, backgroundColor: 'rgba(23,19,17,0.74)', alignItems: 'center', justifyContent: 'center', padding: space.lg },
  // the sheet stands out clearly from the dimmed till behind it: dark backdrop, gold edge, deep shadow
  sheet: { width: '100%', maxWidth: 560, maxHeight: '90%', backgroundColor: color.panel, borderRadius: radius.xl, padding: space.xl, gap: space.md, borderTopWidth: 4, borderTopColor: color.gold, boxShadow: '0 24px 60px -12px rgba(0,0,0,0.6)' },
});
