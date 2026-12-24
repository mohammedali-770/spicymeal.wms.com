// New payment request, native (the website's NewRequest): pick a supplier, tick the checked invoices (and
// contractor maintenance bills) to pay together, VAT, due date and a note, then send to the CFO.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { DateTimeField } from '@/components/DateTimeField';
import { useLeaveGuard } from '@/components/LeaveGuard';
import { Failed, os } from '@/components/OrdersUi';
import { Toggle } from '@/components/StockUi';
import { Badge, Button, Card, Field, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { sar } from '@/lib/me-core';
import { addDays, firstDue, requestTotal, type Company, type OpeningInvoice, type PayableAsset, type PayableJob, type PayableReceipt, type PayableReturn, type Supplier } from '@/lib/pay-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function NewRequest() {
  const p = useLocalSearchParams<{ supplier_id?: string }>();
  const { t, lang, user } = useSession();
  const [sid, setSid] = useState(p.supplier_id ?? '');
  const base = useQuery({ queryKey: ['pay', 'new-base'], queryFn: async () => ({ sups: await api<Supplier[]>('GET', '/api/finance/suppliers'), company: await api<Company>('GET', '/api/finance/company') }) });
  const sup = base.data?.sups.find((s) => String(s.id) === sid);
  const open = useQuery({
    queryKey: ['pay', 'payable', sid], enabled: !!sup,
    queryFn: async () => ({ rec: await api<PayableReceipt[]>('GET', `/api/finance/payable?supplier_id=${sid}`), jobs: await api<PayableJob[]>('GET', `/api/finance/payable-jobs?supplier_id=${sid}`),
      old: await api<OpeningInvoice[]>('GET', `/api/finance/payable-opening?supplier_id=${sid}`),
      ...await api<{ returns: PayableReturn[]; assets: PayableAsset[] }>('GET', `/api/finance/payable-more?supplier_id=${sid}`) }),
  });
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [left, setLeft] = useState<Set<number>>(new Set()); // returns kept for a later request
  const [vat, setVat] = useState(true);
  const [due, setDue] = useState('');
  const [dueTyped, setDueTyped] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { setPicked(new Set()); setLeft(new Set()); setDueTyped(false); setDue(sup?.payment_terms_days != null && user?.today ? addDays(user.today, sup.payment_terms_days) : ''); }, [sid, sup?.payment_terms_days, user?.today]);
  // a supplier paid on a day of the next month: the date comes from the invoices ticked, until someone changes it
  const byDay = !!sup?.payment_terms_day;
  useEffect(() => {
    if (!byDay || dueTyped || !open.data) return;
    const d = open.data;
    setDue(firstDue([...d.rec.filter((x) => picked.has(`r${x.id}`)), ...d.jobs.filter((x) => picked.has(`j${x.id}`)), ...d.assets.filter((x) => picked.has(`a${x.id}`)), ...d.old.filter((x) => picked.has(`o${x.id}`))].map((x) => x.due_date)));
  }, [byDay, dueTyped, open.data, picked]);
  const release = useLeaveGuard((picked.size > 0 || !!note.trim()) && !busy, 'Leave without sending?', 'The payment request is not sent.');
  const amounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const x of open.data?.rec ?? []) m.set(`r${x.id}`, x.total_h ?? 0);
    for (const j of open.data?.jobs ?? []) m.set(`j${j.id}`, j.cost_h ?? 0);
    for (const o of open.data?.old ?? []) m.set(`o${o.id}`, o.left_h ?? o.amount_h);
    return m;
  }, [open.data]);
  // goods returned come off the invoices; a return without a known price is credited on the website, where its amount is typed
  const goods = [...picked].filter((k) => k[0] !== 'a' && k[0] !== 'o');
  const returns = goods.length ? (open.data?.returns ?? []).filter((x) => x.amount_h && !left.has(x.id)) : [];
  const equipment = (open.data?.assets ?? []).filter((a) => picked.has(`a${a.id}`)).reduce((s, a) => s + a.amount_h, 0);
  const oldSum = [...picked].filter((k) => k[0] === 'o').reduce((s, k) => s + (amounts.get(k) ?? 0), 0);
  const tot = requestTotal(goods.map((k) => amounts.get(k) ?? 0), base.data?.company.vat_rate_bp ?? 0, vat, returns.reduce((s, x) => s + (x.amount_h ?? 0), 0), equipment + oldSum);
  const flip = (k: string) => setPicked((o) => { const n = new Set(o); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const allReady = () => setPicked(new Set([...(open.data?.rec ?? []).filter((x) => x.ready).map((x) => `r${x.id}`), ...(open.data?.jobs ?? []).filter((j) => j.ready).map((j) => `j${j.id}`), ...(open.data?.assets ?? []).filter((a) => a.ready).map((a) => `a${a.id}`), ...(open.data?.old ?? []).map((o) => `o${o.id}`)]));
  const send = () => {
    if (!sup) return;
    Alert.alert(t('Send {n} invoice(s) to the CFO?', { n: picked.size }), `${sup.supplier_name} — SAR ${sar(tot.total)}`, [
      { text: t('Cancel'), style: 'cancel' },
      { text: t('Send to CFO'), onPress: () => {
        setBusy(true);
        const ids = [...picked];
        api<{ id: number; number: string }>('POST', '/api/finance/requests', {
          supplier_id: sup.id, receipt_ids: ids.filter((k) => k[0] === 'r').map((k) => Number(k.slice(1))), job_ids: ids.filter((k) => k[0] === 'j').map((k) => Number(k.slice(1))),
          opening_ids: ids.filter((k) => k[0] === 'o').map((k) => Number(k.slice(1))), asset_ids: ids.filter((k) => k[0] === 'a').map((k) => Number(k.slice(1))), returns: returns.map((x) => ({ id: x.id })),
          add_vat: vat, due_date: due || null, notes: note,
        }).then((pr) => { release(); Alert.alert(t('{n} sent to the CFO', { n: pr.number })); router.replace({ pathname: '/pay/request/[id]', params: { id: String(pr.id) } }); })
          .catch((e: Error) => Alert.alert(t('Not sent'), t(e.message))).finally(() => setBusy(false));
      } },
    ]);
  };
  const tick = (k: string, ready: boolean, children: React.ReactNode) => (
    <Pressable key={k} disabled={!ready} onPress={() => flip(k)} accessibilityRole="checkbox" accessibilityState={{ checked: picked.has(k), disabled: !ready }}
      style={({ pressed }) => [os.line, { gap: space.sm, alignItems: 'flex-start', opacity: ready ? 1 : 0.55 }, pressed && { opacity: 0.75 }]}>
      <Ionicons name={picked.has(k) ? 'checkbox' : 'square-outline'} size={22} color={picked.has(k) ? color.accent : color.ink3} />
      <View style={{ flex: 1, gap: 2 }}>{children}</View>
    </Pressable>
  );
  const back = () => (router.canGoBack() ? router.back() : router.replace('/pay'));
  return (
    <Screen>
      <TopBar title={t('New Payment Request')} icon="add-circle" onBack={back} />
      <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 140 }]} keyboardShouldPersistTaps="handled">
        <PageHead title={t('New Payment Request')} sub={t('Pick a supplier, tick the checked invoices to pay together, and send to the CFO')} icon="add-circle" />
        {base.isPending ? <Loading /> : base.isError ? <Failed error={base.error} retry={() => { void base.refetch(); }} /> : (
          <>
            <Choose label={t('Supplier')} required value={sid} onChange={setSid} placeholder={t('Select supplier')}
              options={base.data.sups.filter((s) => s.active).map((s) => ({ value: String(s.id), label: s.supplier_name }))} />
            {!sup ? <Note tone="info">{t('Select a supplier to see their invoices.')}</Note> : open.isPending ? <Loading /> : open.isError ? <Failed error={open.error} retry={() => { void open.refetch(); }} /> : (
              <>
                {!sup.iban ? <Note tone="warn">{t('No IBAN saved for {name}. Add bank details in Company & Suppliers so the CFO can pay.', { name: sup.supplier_name })}</Note> : null}
                <Card title={t('Invoices not yet requested')} right={<Button small kind="plain" label={t('Select all ready')} onPress={allReady} />}>
                  {open.data.rec.length ? open.data.rec.map((x) => tick(`r${x.id}`, x.ready, <>
                    <View style={os.row}><T weight="600" style={{ flex: 1 }}>{x.invoice_no || '—'}  <T size="xs" muted>#{x.id}</T></T><T weight="700">{sar(x.total_h)}</T></View>
                    <View style={os.row}>
                      <T size="xs" muted style={{ flex: 1 }}>{fmtDate(x.received_date)} · {x.source_name}</T>
                      <Badge label={t(x.ready ? 'Checked' : x.invoice_no && !x.unpriced ? 'To check' : 'Needs details')} tone={x.ready ? 'info' : x.invoice_no && !x.unpriced ? 'gold' : 'plain'} />
                    </View>
                  </>)) : <T muted>{t('No open goods invoices for this supplier.')}</T>}
                  <T size="xs" muted style={{ marginTop: space.sm }}>{t('Only checked invoices can be requested. Open an invoice to add its number and prices.')}</T>
                </Card>
                {open.data.jobs.length ? (
                  <Card title={t('Maintenance bills (contractor)')}>
                    {open.data.jobs.map((j) => tick(`j${j.id}`, j.ready, <>
                      <View style={os.row}><T weight="600" style={{ flex: 1 }}>{j.number} · {j.invoice_no || '—'}</T><T weight="700">{sar(j.cost_h)}</T></View>
                      <T size="xs" muted>{j.title} · {j.location_name}{j.done_at ? ` · ${fmtDate(j.done_at.slice(0, 10))}` : ''}</T>
                    </>))}
                  </Card>
                ) : null}
                {open.data.old.length ? (
                  <Card title={t('Owed from before the books started')}>
                    {open.data.old.map((o) => tick(`o${o.id}`, true, <>
                      <View style={os.row}><T weight="600" style={{ flex: 1 }}>{o.invoice_no}</T><T weight="700">{sar(o.left_h ?? o.amount_h)}</T></View>
                      <T size="xs" muted>{fmtDate(o.invoice_date)}{o.due_date ? ` · ${t('Due')} ${fmtDate(o.due_date)}` : ''}</T>
                    </>))}
                    <T size="xs" muted style={{ marginTop: space.sm }}>{t('These amounts already include VAT, so no VAT is added to them.')} {t('To pay part of an invoice, make the request on the website.')}</T>
                  </Card>
                ) : null}
                {open.data.assets.length ? (
                  <Card title={t('Equipment bought on credit')}>
                    {open.data.assets.map((a) => tick(`a${a.id}`, a.ready, <>
                      <View style={os.row}><T weight="600" style={{ flex: 1 }}>{a.code} · {a.invoice_no || t('Add the invoice number first')}</T><T weight="700">{sar(a.amount_h)}</T></View>
                      <T size="xs" muted>{a.name} · {fmtDate(a.acquired_date)} · {t('VAT included')}</T>
                    </>))}
                  </Card>
                ) : null}
                {open.data.returns.length ? (
                  <Card title={t('Goods returned to this supplier')}>
                    {open.data.returns.map((x) => (
                      <Toggle key={x.id} on={!!x.amount_h && !left.has(x.id)} onChange={() => { if (x.amount_h) setLeft((o) => { const n = new Set(o); if (n.has(x.id)) n.delete(x.id); else n.add(x.id); return n; }); }}
                        label={`${lang === 'ar' && x.item_name_ar ? x.item_name_ar : x.item_name} × ${x.quantity} · ${fmtDate(x.adj_date)} · ${x.amount_h ? `−${sar(x.amount_h)}` : t('Not priced')}`} />
                    ))}
                    <T size="xs" muted style={{ marginTop: space.sm }}>{t('Taken off the invoices before VAT. If the supplier credits a different amount, send this request from the website.')}</T>
                  </Card>
                ) : null}
                <Card bodyStyle={{ gap: space.sm }}>
                  <Toggle on={vat} onChange={setVat} label={t('Add VAT {n}%', { n: base.data.company.vat_rate_bp / 100 })} />
                  <View style={os.row}><T size="sm" weight="500" color={color.ink2} style={{ flex: 1 }}>{t('Due date')}</T><DateTimeField mode="date" label={t('Due date')} value={due} onChange={(d) => { setDueTyped(true); setDue(d); }} /></View>
                  <Field label={t('Note to CFO')} value={note} onChangeText={setNote} placeholder={t('Optional')} />
                </Card>
              </>
            )}
          </>
        )}
      </ScrollView>
      {sup ? (
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: space.lg, gap: 6, backgroundColor: color.panel, borderTopWidth: 1, borderColor: color.line }}>
          <T size="sm">{t('{n} invoice(s)', { n: picked.size })} · {t('Subtotal')} {sar(tot.sub)} · {t('VAT')} {sar(tot.vat)}</T>
          <Button icon="send" label={`${t('Send to CFO')} · SAR ${sar(tot.total)}`} disabled={!picked.size} busy={busy} onPress={send} />
        </View>
      ) : null}
    </Screen>
  );
}
