// A sale to a company at the till: who is buying (asked on a big sale), the company's details, and its full tax invoice, which
// the ERP makes and ZATCA accepts before the till prints it. The rules are in tax-core.ts.
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { Choose } from '@/components/Choose';
import { Badge, Button, Card, Field, Note, T, ui } from '@/components/ui';
import { sar, type PosBuyer, type PosOrder } from '@/lib/pos-core';
import type { PosTill } from '@/lib/pos';
import type { Printing } from '@/lib/print';
import { useSession } from '@/lib/session';
import { BUYER_ID, buyerProblem, cleanBuyer, emptyBuyer, isVat, stillComing, stillOpen, TAX_STATE, type SaleTax } from '@/lib/tax-core';
import { color } from '@/lib/theme';
import { Sheet } from './Sell';

/** Asked before a sale of SAR 1,000 or more is paid. */
export function WhoSheet({ onPerson, onCompany, onClose }: { onPerson: () => void; onCompany: () => void; onClose: () => void }) {
  const { t } = useSession();
  return (
    <Sheet visible onClose={onClose} title={t('Who is buying?')}>
      <T muted>{t('This sale is SAR 1,000 or more before VAT. ZATCA wants a full tax invoice for it when the buyer is a company, or is registered for VAT.')}</T>
      <Button kind="dark" icon="person" label={t('A person')} onPress={onPerson} />
      <Button kind="dark" icon="business" label={t('A company, or registered for VAT')} onPress={onCompany} />
    </Sheet>
  );
}

/** The company's details for its tax invoice. With onRemove they are for the order being made; else they correct an invoice already made. */
export function BuyerSheet({ till, start, title, ok, onOk, onRemove, onClose }: {
  till: PosTill; start: PosBuyer | null; title: string; ok: string; onOk: (b: PosBuyer) => void | Promise<unknown>; onRemove?: () => void; onClose: () => void;
}) {
  const { t } = useSession();
  const [b, setB] = useState<PosBuyer>(start ?? emptyBuyer());
  const [busy, setBusy] = useState<'find' | 'ok' | null>(null);
  const [typed, setTyped] = useState<PosBuyer | null>(null); // what Find wrote over
  const [note, setNote] = useState<{ tone: 'ok' | 'info' | 'bad'; text: string } | null>(null);
  const set = (k: keyof PosBuyer) => (v: string) => { setB((x) => ({ ...x, [k]: v })); setNote(null); };
  const find = async () => {
    setBusy('find'); setNote(null);
    try {
      const r = await till.findBuyer(cleanBuyer(b).vat_number);
      if (r.buyer) {
        const found = { ...emptyBuyer(), ...r.buyer };
        setTyped((Object.keys(found) as (keyof PosBuyer)[]).some((k) => k !== 'vat_number' && (b[k] ?? '').trim() && (b[k] ?? '').trim() !== found[k]) ? b : null);
        setB(found); setNote({ tone: 'ok', text: 'Found. Check the details with the customer.' }); } else setNote({ tone: 'info', text: 'Not found. Type the details once; next time they are found.' });
    } catch (e) { setNote({ tone: 'bad', text: (e as Error).message }); } finally { setBusy(null); }
  };
  const save = async () => {
    const why = buyerProblem(b, till.boot?.zatca?.seller.vatNumber);
    if (why) return setNote({ tone: 'bad', text: why });
    setBusy('ok');
    try { await onOk(cleanBuyer(b)); } catch (e) { setNote({ tone: 'bad', text: (e as Error).message }); } finally { setBusy(null); }
  };
  return (
    <Sheet visible onClose={onClose} title={title}>
      <T muted>{t('Take the details from the customer’s VAT certificate. They are printed on the tax invoice.')}</T>
      <View style={[ui.row, { alignItems: 'flex-end' }]}>
        <View style={ui.grow}><Field label={t('VAT number (15 digits)')} value={b.vat_number} onChangeText={set('vat_number')} keyboardType="number-pad" maxLength={20} dir="ltr" /></View>
        <Button kind="plain" icon="search" label={t('Find')} busy={busy === 'find'} disabled={!isVat(b.vat_number) || !!busy} onPress={() => { void find(); }} />
      </View>
      <Choose label={t('Another ID, if there is no VAT number')} value={b.id_type} none={t('None')} options={BUYER_ID.map(([value, l]) => ({ value, label: t(l) }))} onChange={set('id_type')} />
      {b.id_type ? <Field label={t('ID number')} value={b.id_no} onChangeText={set('id_no')} maxLength={20} dir="ltr" /> : null}
      <Field label={t('Name in Arabic')} required value={b.name} onChangeText={set('name')} maxLength={120} dir="rtl" />
      <Field label={t('Street')} required value={b.street} onChangeText={set('street')} maxLength={120} />
      <View style={[ui.row, { alignItems: 'flex-start' }]}>
        <View style={ui.grow}><Field label={t('Building number (4 digits)')} required value={b.building} onChangeText={set('building')} keyboardType="number-pad" maxLength={4} dir="ltr" /></View>
        <View style={ui.grow}><Field label={t('Postal code (5 digits)')} required value={b.postal_code} onChangeText={set('postal_code')} keyboardType="number-pad" maxLength={5} dir="ltr" /></View>
      </View>
      <View style={[ui.row, { alignItems: 'flex-start' }]}>
        <View style={ui.grow}><Field label={t('District')} required value={b.district} onChangeText={set('district')} maxLength={80} /></View>
        <View style={ui.grow}><Field label={t('City')} required value={b.city} onChangeText={set('city')} maxLength={80} /></View>
      </View>
      {note ? <Note tone={note.tone}>{t(note.text)}</Note> : null}
      {typed ? <Button kind="plain" icon="arrow-undo" label={t('Put back what was typed')} onPress={() => { setB(typed); setTyped(null); setNote(null); }} /> : null}
      <Button icon="checkmark" label={ok} busy={busy === 'ok'} disabled={!!busy} onPress={() => { void save(); }} />
      {onRemove && start ? <Button kind="plain" icon="close" label={t('Not a company: remove')} onPress={onRemove} /> : null}
    </Sheet>
  );
}

const LOOK_EVERY_MS = 5_000, LOOK_SLOWLY_MS = 20_000; // the second while someone has to put something right
/** The tax invoice of a sale to a company and its credit notes: where ZATCA is with each, and printing them. */
export function TaxInvoiceSheet({ till, printing, order, onClose }: { till: PosTill; printing: Printing; order: PosOrder; onClose: () => void }) {
  const { t } = useSession();
  const [x, setX] = useState<SaleTax | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fixing, setFixing] = useState(false);
  const [printed, setPrinted] = useState<number | null>(null);
  const { taxOf } = till;
  const look = useCallback(async () => {
    try { setX(await taxOf(order)); setError(null); } catch (e) { setError((e as Error).message); } finally { setLoaded(true); }
    // the sale is looked up by its id; the functions of the till are new on every draw
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order.uuid]);
  useEffect(() => { void look(); }, [look]);
  // the ERP does not have the sale because it refused it (a refused void leaves the sale in place), or a void or refund of it still waits on this iPad
  const refused = x || error || !loaded ? null : till.outbox.refused.find((r) => r.kind === 'order' && r.uuid === order.uuid);
  const more = (!!x || !!error) && (till.outbox.orders.some((o) => o.uuid === order.uuid && o.status !== 'PAID') || (till.outbox.refunds ?? []).some((r) => r.order_uuid === order.uuid));
  const waiting = loaded && !refused && (!!error || !x || stillComing(x) || more), every = waiting ? LOOK_EVERY_MS : stillOpen(x) ? LOOK_SLOWLY_MS : 0;
  useEffect(() => { if (!every) return; const id = setInterval(() => { void look(); }, every); return () => clearInterval(id); }, [every, look]);

  if (fixing && x) {
    return <BuyerSheet till={till} start={x.buyer} title={t('Correct the company’s details')} ok={t('Save and send to ZATCA')} onClose={() => setFixing(false)}
      onOk={async (b) => { setX(await till.fixBuyer(order, b)); setFixing(false); }} />;
  }
  return (
    <Sheet visible onClose={onClose} title={`${t('Tax invoice')} · ${t('Receipt')} ${till.receiptNo(order)}`}>
      <T muted>{order.buyer?.name ?? ''} · {sar(order.total_h)}</T>
      {!loaded ? <Note tone="info">{t('Checking with the ERP…')}</Note> : null}
      {refused ? <Note tone="bad">{`${t('The ERP refused this sale, so it has no tax invoice. Tell the office.')} ${t(refused.error)}`}</Note> : null}
      {loaded && !x && !error && !refused ? <Note tone="info">{t('The sale is on its way to the ERP. With no signal, its tax invoice is made once the signal is back.')}</Note> : null}
      {error ? <Note tone="bad">{t(error)}</Note> : null}
      {more ? <Note tone="info">{t('A refund or void of this sale is still on its way to the ERP. Its credit note comes after it.')}</Note> : null}
      {(x?.docs ?? []).map((d) => {
        const [word, tone] = TAX_STATE[d.state] ?? [d.state, 'plain'];
        return (
          <Card key={d.id} title={`${t(d.kind === 'CREDIT' ? 'Credit note' : 'Tax invoice')} ${d.number}`} right={<Badge tone={tone} label={t(word)} />}>
            {d.state === 'PENDING' ? <T muted>{t(d.kind === 'CREDIT' ? 'It is made once ZATCA has accepted the invoice.' : 'ZATCA accepts it before the customer gets it. This usually takes a few seconds.')}</T> : null}
            {d.state === 'NOT_LINKED' ? <T muted>{t('The office has to link the invoices to companies to ZATCA first (Branch POS → ZATCA). The invoice is then made on its own.')}</T> : null}
            {d.problem ? <T color={color.bad}>{t(d.problem)}</T> : null}
            {d.state === 'REJECTED' || d.state === 'WARNING' ? d.messages.map((m, i) => <T key={i} size="sm" color={d.state === 'REJECTED' ? color.bad : color.ink2}>{m}</T>) : null}
            {d.kind === 'CREDIT' && d.state === 'REJECTED' ? <T muted>{t('The office sends this credit note again (Branch POS → ZATCA).')}</T> : null}
            {d.test && d.slip ? <T size="sm" muted>{t('Test only: not a real tax invoice')}</T> : null}
            {d.can_fix ? <Button icon="create" label={t('Correct the details')} onPress={() => setFixing(true)} /> : null}
            {d.slip ? <Button icon="print" label={t(printed === d.id ? 'Print it again' : d.kind === 'CREDIT' ? 'Print the credit note' : 'Print the tax invoice')} disabled={!printing.settings.receipt}
              onPress={() => { setPrinted(d.id); void printing.fullInvoice(order, d.slip!); }} /> : null}
            {d.slip && !printing.settings.receipt ? <T size="sm" muted>{t('Set a receipt printer first (Printers).')}</T> : null}
          </Card>
        );
      })}
      {waiting && loaded ? <T size="sm" muted>{t('You can close this and go on selling. Find it again under Sales.')}</T> : null}
    </Sheet>
  );
}
