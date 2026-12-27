// Branch POS, ZATCA (the website's #/pos?tab=zatca, administrator and CFO): the company's tax details printed on
// every invoice, each till's link to ZATCA, the invoices the tills signed with what ZATCA answered, and their archive.
// One ZATCA refused is issued again by its till; one not sent is sent again. The XML can be shared.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, RefreshControl, ScrollView, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { DateTimeField } from '@/components/DateTimeField';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { useLeaveGuard } from '@/components/LeaveGuard';
import { Chips, Empty, Failed, os } from '@/components/OrdersUi';
import { PosTabs } from '@/components/PosOfficeUi';
import { Badge, Button, Card, Field, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api, API_URL, authHeaders } from '@/lib/api';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { ZATCA_ENV, ZATCA_FIELDS, ZATCA_INV, ZATCA_UNIT, ZATCA_WHY, zatcaBody, zatcaCertSoon, zatcaForm, zatcaNext, zatcaProblem, zatcaUnlinks, type TillTax, type TillTaxOne, type ZatcaInvoice, type ZatcaOverview, type ZatcaSettings } from '@/lib/posoffice2-core';
import { useSession } from '@/lib/session';
import { taxPage } from '@/lib/books-core';
import { sar } from '@/lib/pos-core';
import { shareFile, sharePdf, shareText } from '@/lib/share-html';
import { BUYER_ID, TAX_STATE } from '@/lib/tax-core';
import { color, space } from '@/lib/theme';

/** The signed invoices of a period as zip files, one file per invoice inside. */
function Archive({ branches }: { branches: { id: number; branch_name: string }[] }) {
  const { t, user } = useSession();
  const today = user?.today ?? new Date().toISOString().slice(0, 10);
  const [q, setQ] = useState({ branch_id: '', from: `${today.slice(0, 8)}01`, to: today });
  const [found, setFound] = useState<{ count: number; parts: number } | null>(null);
  const [busy, setBusy] = useState(-1); // the part on its way; 0 while counting
  const path = `/api/pos/zatca/archive?${new URLSearchParams(Object.entries(q).filter(([, v]) => v)).toString()}`;
  const change = (v: Partial<typeof q>) => { setQ({ ...q, ...v }); setFound(null); }; // the files belong to the period they were made for
  const run = async (part: number, fn: () => Promise<void>) => { setBusy(part); try { await fn(); } catch (e) { Alert.alert(t('Something went wrong'), t((e as Error).message)); } finally { setBusy(-1); } };
  const file = (part: number) => run(part, async () => {
    let r: Response;
    try { r = await fetch(`${API_URL}${path}&part=${part}`, { headers: authHeaders() }); } catch { throw new Error('Could not reach the server. Check the internet and try again.'); }
    if (!r.ok) throw new Error(((await r.json().catch(() => null)) as { error?: string } | null)?.error || 'Something went wrong');
    await shareFile(new Uint8Array(await r.arrayBuffer()), `e-invoices_${q.from}_${q.to}${found!.parts > 1 ? `_${part}-of-${found!.parts}` : ''}.zip`, 'application/zip', 'public.zip-archive');
  });
  return (
    <Card title={t('Archive')} bodyStyle={{ gap: space.md }}>
      <T size="xs" muted>{t('The signed invoices of a period, one file each under ZATCA’s file names. The law asks you to keep them at least 6 years; the ERP never deletes them.')}</T>
      <T size="xs" muted>{t('The till sales to companies of a branch are in it. The other invoices to companies are in it only with all branches.')}</T>
      <Choose label={t('Branch')} value={q.branch_id} onChange={(v) => change({ branch_id: v })} options={[{ value: '', label: t('All branches') }, ...branches.map((b) => ({ value: String(b.id), label: b.branch_name }))]} />
      <View style={[os.row, { flexWrap: 'wrap' }]}>
        <View style={[os.row, { gap: 6 }]}><T size="sm" color={color.ink2}>{t('From')}</T><DateTimeField mode="date" label={t('From')} value={q.from} onChange={(v) => change({ from: v })} /></View>
        <View style={[os.row, { gap: 6 }]}><T size="sm" color={color.ink2}>{t('To')}</T><DateTimeField mode="date" label={t('To')} value={q.to} onChange={(v) => change({ to: v })} /></View>
      </View>
      <Button kind="plain" icon="archive-outline" label={t('Prepare the files')} busy={busy === 0} onPress={() => { void run(0, async () => setFound(await api('GET', path))); }} />
      {found && !found.count ? <T size="sm" muted>{t('No invoices in this period')}</T> : null}
      {found?.count ? <>
        <T size="sm" muted>{`${t('Invoices')}: ${found.count}`}</T>
        {Array.from({ length: found.parts }, (_, i) => i + 1).map((n) => <Button key={n} icon="share-outline" label={`${t('Share')}${found.parts > 1 ? ` ${n}/${found.parts}` : ''}`} busy={busy === n} disabled={busy > 0} onPress={() => { void file(n); }} />)}
      </> : null}
    </Card>
  );
}

/** The full tax invoices of till sales to companies: made by the ERP, accepted by ZATCA, printed at the till or shared from here. */
function CompanyInvoices({ onSheet }: { onSheet: (s: SheetSpec) => void }) {
  const { t } = useSession();
  const r = useQuery({ queryKey: ['posoffice', 'zatca', 'companies'], queryFn: () => api<TillTax[]>('GET', '/api/pos/zatca/companies') });
  const [busy, setBusy] = useState<string | null>(null);
  const run = async (k: string, fn: () => Promise<unknown>) => { setBusy(k); try { await fn(); } catch (e) { Alert.alert(t('Something went wrong'), t((e as Error).message)); } finally { setBusy(null); } };
  const one = (id: number) => api<TillTaxOne>('GET', `/api/pos/zatca/companies/${id}`);
  const share = (x: TillTax) => run(`s${x.id}`, async () => { const d = await one(x.id); if (d.html) await sharePdf(taxPage(d.number, d.html), `${d.number}.pdf`); });
  const xml = (x: TillTax) => run(`x${x.id}`, async () => {
    let f: Response;
    try { f = await fetch(`${API_URL}/api/pos/zatca/companies/${x.id}/xml`, { headers: authHeaders() }); } catch { throw new Error('Could not reach the server. Check the internet and try again.'); }
    if (!f.ok) throw new Error('Something went wrong');
    await shareText(await f.text(), `${x.number}.xml`, 'application/xml', 'public.xml');
  });
  const fix = (x: TillTax) => run(`f${x.id}`, async () => {
    const d = await one(x.id), b = d.buyer;
    onSheet({ title: t('Correct the company’s details'), ok: t('Save and send to ZATCA'), done: 'Sent to ZATCA', intro: [d.number, d.problem ? t(d.problem) : d.messages.join(' · ')].filter(Boolean).join(': '),
      fields: [{ name: 'name', label: t('Name in Arabic'), value: b.name, required: true, max: 120 }, { name: 'vat_number', label: t('VAT number (15 digits)'), value: b.vat_number },
        { name: 'id_type', label: t('Another ID, if there is no VAT number'), kind: 'choose', value: b.id_type, options: [{ value: '', label: t('None') }, ...BUYER_ID.map(([value, l]) => ({ value, label: t(l) }))] }, { name: 'id_no', label: t('ID number'), value: b.id_no, max: 20 },
        { name: 'street', label: t('Street'), value: b.street, required: true, max: 120 }, { name: 'building', label: t('Building number (4 digits)'), kind: 'number', value: b.building, required: true, max: 4 },
        { name: 'district', label: t('District'), value: b.district, required: true, max: 80 }, { name: 'city', label: t('City'), value: b.city, required: true, max: 80 },
        { name: 'postal_code', label: t('Postal code (5 digits)'), kind: 'number', value: b.postal_code, required: true, max: 5 }],
      save: async (v) => { await api('POST', `/api/pos/zatca/companies/${x.id}/buyer`, v); await r.refetch(); } });
  });
  return (
    <Card title={t('Tax invoices to companies from the tills')} bodyStyle={{ gap: space.sm }}>
      <T size="xs" muted>{t('When a company buys at a till, the ERP makes its full tax invoice, and the cashier prints it at the till once ZATCA has accepted it. ZATCA wants one from SAR 1,000 before VAT.')}</T>
      {r.isPending ? <Loading /> : r.isError || !r.data ? <Failed error={r.error ?? new Error(t('Not found'))} retry={() => { void r.refetch(); }} />
        : !r.data.length ? <Empty icon="business-outline" text={t('No sales to companies yet.')} /> : r.data.map((x) => {
          const [word, tone] = TAX_STATE[x.state] ?? [x.state, 'plain'];
          return (
            <View key={x.id} style={{ paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: color.line, gap: 4 }}>
              <View style={[os.row, { flexWrap: 'wrap' }]}>
                <T weight="700" style={{ flex: 1 }}>{x.number}</T>
                <Badge label={t(word)} tone={tone} />
                {x.test ? <Badge label={t('Test')} dot={false} /> : null}
              </View>
              <T size="sm">{`${x.buyer_name} · ${x.buyer_vat}`}</T>
              <T size="xs" muted>{`${t(x.kind === 'CREDIT' ? 'Credit note' : 'Tax invoice')} · ${x.branch_name} · ${x.order_no} · ${fmtDateTime(x.sold_at)} · SAR ${sar(x.total_h)}`}</T>
              {x.problem ? <T size="xs" color={color.bad}>{t(x.problem)}</T> : null}
              {x.messages.length ? <T size="xs" color={x.state === 'REJECTED' ? color.bad : color.ink2}>{x.messages.join(' · ')}</T> : null}
              <View style={[os.row, { flexWrap: 'wrap' }]}>
                {x.state === 'CLEARED' || x.state === 'WARNING' ? <Button small kind="plain" icon="share-outline" label={t('Share as PDF')} busy={busy === `s${x.id}`} onPress={() => { void share(x); }} /> : null}
                {x.xml ? <Button small kind="plain" icon="share-outline" label={t('Share XML')} busy={busy === `x${x.id}`} onPress={() => { void xml(x); }} /> : null}
                {x.can_resend ? <Button small icon="send-outline" label={t('Send again')} busy={busy === `r${x.id}`} onPress={() => { void run(`r${x.id}`, async () => { await api('POST', `/api/pos/zatca/companies/${x.id}/send`, {}); await r.refetch(); }); }} /> : null}
                {x.can_fix ? <Button small icon="create-outline" label={t('Correct the details')} busy={busy === `f${x.id}`} onPress={() => { void fix(x); }} /> : null}
              </View>
            </View>
          );
        })}
      {r.data && r.data.length >= 200 ? <Note tone="info">{t('Showing the latest 200.')}</Note> : null}
    </Card>
  );
}

export default function PosZatcaScreen() {
  const { t } = useSession();
  const qc = useQueryClient();
  const p = useLocalSearchParams<{ status?: string }>();
  const status = p.status ?? '';
  const o = useQuery({ queryKey: ['posoffice', 'zatca'], queryFn: () => api<ZatcaOverview>('GET', '/api/pos/zatca') });
  const list = useQuery({ queryKey: ['posoffice', 'zatca', 'invoices', status], queryFn: () => api<ZatcaInvoice[]>('GET', `/api/pos/zatca/invoices?status=${encodeURIComponent(status)}`) });
  const [f, setF] = useState<ZatcaSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const d = o.data;
  const start = d ? zatcaForm(d.settings) : null;
  useEffect(() => { if (d && !f) setF(zatcaForm(d.settings)); }, [d, f]);
  const dirty = !!f && !!start && JSON.stringify(f) !== JSON.stringify(start);
  const release = useLeaveGuard(dirty, t('Leave without saving?'), t('Your changes are not saved yet.'));
  const fail = (e: unknown) => Alert.alert(t('Something went wrong'), e instanceof Error ? t(e.message) : String(e));

  const doSave = async () => {
    if (!f) return;
    setSaving(true);
    try {
      await api('PUT', '/api/pos/zatca/settings', zatcaBody(f));
      const next = await qc.fetchQuery({ queryKey: ['posoffice', 'zatca'], queryFn: () => api<ZatcaOverview>('GET', '/api/pos/zatca'), staleTime: 0 }); // never the copy from before saving
      setF(zatcaForm(next.settings)); release(); Alert.alert(t('Saved'));
    } catch (e) { Alert.alert(t('Not sent'), t((e as Error).message)); } finally { setSaving(false); }
  };
  const save = () => {
    if (!f || !d) return;
    const bad = zatcaProblem(f);
    if (bad) { const hint = ZATCA_FIELDS.find(([k]) => k === bad.field)?.[2].hint; Alert.alert(t('Check this field'), [t(bad.phrase), hint ? t(hint) : ''].filter(Boolean).join(': ')); return; }
    if (f.env === 'production' && d.settings.env !== 'production') {
      Alert.alert(t('Start sending real invoices?'), t('From now on each till that is linked reports its sales to ZATCA as real tax invoices. Every till and the invoices to companies are unlinked now and linked again, each with a code from the Fatoora portal. The test invoices are kept and never sent as real ones.'), [
        { text: t('Cancel'), style: 'cancel' }, { text: t('Use production'), style: 'destructive', onPress: () => { void doSave(); } }]);
    } else if (zatcaUnlinks(d.settings, f)) {
      Alert.alert(t('Unlink from ZATCA?'), [t('Changing the environment or the VAT number unlinks every till and the invoices to companies from ZATCA. Each is then linked again with a new one-time code.'), f.env !== d.settings.env ? t('Invoices of the old environment that ZATCA has not accepted are kept and not sent any more.') : ''].filter(Boolean).join('\n\n'), [
        { text: t('Cancel'), style: 'cancel' }, { text: t('Save'), style: 'destructive', onPress: () => { void doSave(); } }]);
    } else void doSave();
  };
  const retry = async (x: ZatcaInvoice) => {
    setBusy(x.id);
    try { await api('POST', `/api/pos/zatca/invoices/${x.id}/retry`); await qc.invalidateQueries({ queryKey: ['posoffice', 'zatca'] }); Alert.alert(t('Sent again')); } catch (e) { fail(e); } finally { setBusy(null); }
  };
  const reissue = (x: ZatcaInvoice) => Alert.alert(t('Issue this invoice again?'), `${x.number ?? ''}\n${t('Correct what ZATCA refused first, for example the company’s tax details above. The till then makes a new invoice with a new number for the same sale, the next time it reaches the ERP. The refused one is kept.')}`, [
    { text: t('Cancel'), style: 'cancel' },
    { text: t('Issue again'), onPress: () => { void (async () => {
      setBusy(x.id);
      try { await api('POST', `/api/pos/zatca/invoices/${x.id}/reissue`); await qc.invalidateQueries({ queryKey: ['posoffice', 'zatca'] }); Alert.alert(t('The till will issue it again')); } catch (e) { fail(e); } finally { setBusy(null); }
    })(); } }]);
  const xml = async (x: ZatcaInvoice) => {
    setBusy(x.id);
    try {
      let r: Response;
      try { r = await fetch(`${API_URL}/api/pos/zatca/invoices/${x.id}/xml`, { headers: authHeaders() }); } catch { throw new Error('Could not reach the server. Check the internet and try again.'); }
      if (!r.ok) throw new Error('Something went wrong');
      await shareText(await r.text(), `invoice-${x.number || x.id}.xml`, 'application/xml', 'public.xml');
    } catch (e) { fail(e); } finally { setBusy(null); }
  };
  const c = d?.company, linked = c?.status === 'READY';
  const link = () => { if (d) setSheet({ title: t('Link the invoices to companies to ZATCA'), ok: t('Link to ZATCA'), done: 'Linked to ZATCA',
    intro: [t('Open the Fatoora portal, choose “Onboard new solution unit” and make a one-time code. Type it here within the hour.'), d.settings.env === 'sandbox' ? t('In the sandbox the code is 123345.') : '', d.settings.env === 'production' ? t('From then on ZATCA must accept every new invoice to a company, and it counts for tax.') : ''].filter(Boolean).join('\n'),
    fields: [{ name: 'otp', label: t('One-time code (6 digits)'), kind: 'number', required: true, max: 6 }],
    save: async (v) => { await api('POST', '/api/pos/zatca/company/link', v); await o.refetch(); } }); };
  const counts = d?.counts ?? {};
  const [now] = useState(() => Date.now());
  const filters: [string, string][] = [['', t('All')], ...Object.entries(ZATCA_INV).map(([k, [l]]): [string, string] => [k, counts[k] ? `${t(l)} (${counts[k]})` : t(l)])];

  return (
    <Screen>
      <TopBar title={t('Branch POS')} icon="cash-outline" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={o.isRefetching || list.isRefetching} onRefresh={() => { void o.refetch(); void qc.invalidateQueries({ queryKey: ['posoffice', 'zatca'] }); }} tintColor={color.accent} />}>
          <PageHead title={t('ZATCA e-invoices')} sub={d ? t(d.settings.env === 'production' ? 'Real invoices, reported to ZATCA for tax' : 'Test only, nothing is reported for tax') : undefined} icon="shield-checkmark-outline" />
          <PosTabs on="zatca" f={{}} />
          {o.isPending || (d && !f) ? <Loading /> : o.isError || !d || !f ? <Failed error={o.error ?? new Error(t('Not found'))} retry={() => { void o.refetch(); }} /> : <>
            {!d.complete ? <Note tone="warn">{t('Fill in the company’s tax details as ZATCA wants them (name and address in Arabic, a commercial registration number of 10 digits) before linking a till.')}</Note> : null}
            {d.missing?.length ? <Card title={t('Invoices that never arrived')} edge={color.bad} bodyStyle={{ gap: space.sm }}>
              <T size="xs" muted>{t('These tills signed more invoices than the ERP received. Open the POS on the iPad and press “Send now”. ZATCA needs every one.')}</T>
              {d.missing.map((m) => <View key={m.terminal_id} style={os.row}><T size="sm" style={{ flex: 1 }}>{`${m.branch_name} · ${m.letter}`}</T><T size="sm" weight="700" color={color.bad}>{m.n}</T></View>)}
            </Card> : null}
            {d.names?.count ? <Card title={t('Items with no Arabic name')} bodyStyle={{ gap: space.sm }}>
              <T size="xs" muted>{t('ZATCA wants the name of each item on the invoice in Arabic. Until these have one, the till writes the Arabic word for “item” and the English name.')}</T>
              <T size="xs" muted>{`${d.names.first.join(', ')}${d.names.count > d.names.first.length ? ` +${d.names.count - d.names.first.length}` : ''}`}</T>
            </Card> : null}
            <Card title={t('Company tax details')} bodyStyle={{ gap: space.md }}>
              <T size="xs" muted>{t('Printed on every invoice. Changing the environment or the VAT number unlinks every till and the invoices to companies from ZATCA.')}</T>
              <Choose label={t('ZATCA environment')} value={f.env} onChange={(v) => setF({ ...f, env: v })}
                options={d.envs.map((e) => ({ value: e, label: t(ZATCA_ENV[e] ?? e) }))} />
              {ZATCA_FIELDS.map(([k, label, opt]) => (
                <Field key={k} label={t(label)} required={k !== 'industry'} value={f[k as keyof ZatcaSettings]} maxLength={opt.max ?? 120}
                  keyboardType={opt.max ? 'number-pad' : 'default'}
                  placeholder={opt.hint ? t(opt.hint) : undefined} onChangeText={(v) => setF({ ...f, [k]: v })} />
              ))}
              <Button icon="checkmark" label={t('Save')} busy={saving} disabled={!dirty} onPress={save} />
            </Card>
            {c ? <Card title={t('Invoices to companies')} right={<Badge label={t(ZATCA_UNIT[c.status]?.[0] ?? c.status)} tone={ZATCA_UNIT[c.status]?.[1] ?? 'plain'} />} bodyStyle={{ gap: space.sm }}>
              {linked ? <>
                {c.linked_at ? <T size="xs" muted>{`${t('Linked on')}: ${fmtDateTime(c.linked_at)}`}</T> : null}
                {c.cert_ends_at ? <T size="xs" color={zatcaCertSoon(c.cert_ends_at, now) ? color.bad : color.ink2}>{`${t('Certificate ends')}: ${fmtDate(c.cert_ends_at)}`}</T> : null}
                <T size="xs" muted>{`${t('Accepted')}: ${(c.counts.CLEARED ?? 0) + (c.counts.WARNING ?? 0)} · ${t('Waiting')}: ${c.counts.PENDING ?? 0} · ${t('Refused')}: ${c.counts.REJECTED ?? 0}`}</T>
              </> : null}
              <T size="xs" muted>{t(!linked ? 'The ERP makes the full tax invoices of customers, direct sales and company orders, and ZATCA accepts each one before the customer gets it. Until this is linked for real invoices, accounts type the number of the invoice made in the other e-invoicing system.' : d.settings.env === 'production' ? 'Every new customer invoice and credit note goes to ZATCA by itself. Accounts see its state on the invoice.' : 'Test only: new customer invoices also go to ZATCA’s test system. The official ones still come from the other e-invoicing system.')}</T>
              {d.complete ? null : <T size="xs" muted>{t('Fill in and save the company’s tax details first')}</T>}
              <Button small kind="plain" icon="link-outline" label={t(linked ? 'Link again' : 'Link to ZATCA')} disabled={!d.complete} onPress={link} />
            </Card> : null}
            <Card title={t('Tills and ZATCA')}>
              <T size="xs" muted>{t('To link a till: on the iPad open the POS till, then ZATCA, and type the one-time code from the Fatoora portal (in the sandbox the code is 123345). From 60 days before its certificate ends, link it again the same way.')}</T>
              {!d.units.length ? <T size="sm" muted>{t('No POS tills yet.')}</T> : d.units.map((u) => {
                const [word, tone] = ZATCA_UNIT[u.status] ?? [u.status, 'plain'];
                return (
                  <View key={u.id} style={{ paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: color.line, gap: 3 }}>
                    <View style={os.row}>
                      <T size="sm" weight="600" style={{ flex: 1 }}>{`${u.branch_name} · ${u.letter} · ${u.name}`}</T>
                      {u.training ? <Badge label={t('Training')} tone="warn" dot={false} /> : <Badge label={t(word)} tone={tone} />}
                    </View>
                    {u.training ? <T size="xs" muted>{t('No tax invoices')}</T> : u.onboarded_at ? <T size="xs" muted>{`${t('Linked on')}: ${fmtDateTime(u.onboarded_at)}`}</T> : null}
                    {!u.training && u.cert_ends_at ? <T size="xs" color={zatcaCertSoon(u.cert_ends_at, now) ? color.bad : color.ink2}>{`${t('Certificate ends')}: ${fmtDate(u.cert_ends_at)}`}</T> : null}
                  </View>
                );
              })}
            </Card>
          </>}
          <Card title={t('Invoices from the tills')} bodyStyle={{ gap: space.sm }}>
            <Chips<string> items={filters} value={status} onChange={(v) => router.setParams({ status: v })} />
            {list.isPending ? <Loading /> : list.isError || !list.data ? <Failed error={list.error ?? new Error(t('Not found'))} retry={() => { void list.refetch(); }} />
              : !list.data.length ? <Empty icon="document-text-outline" text={t('No invoices yet.')} /> : list.data.map((x) => {
                const [word, tone] = ZATCA_INV[x.status] ?? [x.status, 'plain'];
                const msgs = x.result?.messages ?? [];
                return (
                  <View key={x.id} style={{ paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: color.line, gap: 4 }}>
                    <View style={[os.row, { flexWrap: 'wrap' }]}>
                      <T weight="700" style={{ flex: 1 }}>{`${x.number ?? ''} #${x.icv}`}</T>
                      <Badge label={t(word)} tone={tone} />
                    </View>
                    <T size="xs" muted>{`${t(x.kind === 'CREDIT' ? 'Credit note' : 'Invoice')} · ${x.branch_name} · ${x.letter} · ${fmtDateTime(x.issued_at || x.received_at)}`}</T>
                    {x.problem ? <T size="xs" color={color.bad}>{t(ZATCA_WHY[x.problem] ?? x.problem)}</T> : null}
                    {msgs.length ? <T size="xs" color={tone === 'bad' ? color.bad : color.ink2}>{msgs.join(' · ')}</T> : null}
                    <View style={[os.row, { flexWrap: 'wrap' }]}>
                      <Button small kind="plain" icon="share-outline" label={t('Share XML')} busy={busy === x.id} onPress={() => { void xml(x); }} />
                      {zatcaNext(x) === 'retry' ? <Button small icon="refresh" label={t('Send again')} disabled={busy === x.id} onPress={() => { void retry(x); }} /> : null}
                      {zatcaNext(x) === 'reissue' ? <Button small icon="refresh" label={t('Issue again')} disabled={busy === x.id} onPress={() => reissue(x)} /> : null}
                      {zatcaNext(x) === 'asked' ? <T size="xs" muted>{t(x.till_ready === false ? 'Waiting for its till to be linked again' : 'Waiting for the iPad')}</T> : null}
                      {zatcaNext(x) === 'old' ? <T size="xs" muted>{t('From another ZATCA environment')}</T> : null}
                      {zatcaNext(x) === 'replaced' ? <T size="xs" muted>{`${t('Issued again as')} ${x.replaced_by_number}`}</T> : null}
                    </View>
                  </View>
                );
              })}
            {list.data && list.data.length >= 200 ? <Note tone="info">{t('Showing the latest 200.')}</Note> : null}
          </Card>
          <CompanyInvoices onSheet={setSheet} />
          {d ? <Archive branches={d.branches ?? []} /> : null}
        </ScrollView>
      </KeyboardAvoidingView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); Alert.alert(t(msg)); }} />
    </Screen>
  );
}
