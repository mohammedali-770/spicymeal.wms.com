// New customer invoice, native (the website's #/cust-invoices/new): customer, dates, branch, income account, the
// e-invoice number, and lines of description, quantity, unit price before VAT and VAT %, with the totals.
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { DateTimeField } from '@/components/DateTimeField';
import { custSheet } from '@/components/BooksUi';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { useLeaveGuard } from '@/components/LeaveGuard';
import { os } from '@/components/OrdersUi';
import { Button, Card, Field, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { accLabel, invSend, invTotals, type Company, type Customer, type InvLine, type Options } from '@/lib/books-core';
import { riyadhToday } from '@/lib/inbox-core';
import { sar } from '@/lib/me-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function NewCustInvoice() {
  const p = useLocalSearchParams<{ customer_id?: string }>();
  const { t, lang, user } = useSession();
  const base = useQuery({ queryKey: ['books', 'ar', 'new-base'], queryFn: async () => ({ customers: await api<Customer[]>('GET', '/api/ar/customers'), o: await api<Options>('GET', '/api/gl/options'), company: await api<Company>('GET', '/api/finance/company') }) });
  const real = base.data?.o.zatca === 'real'; // ZATCA accepts every invoice from here, at 15% VAT
  const rate = real ? '15' : String((base.data?.company.vat_rate_bp ?? 1500) / 100);
  const blank = (): InvLine => ({ description: '', quantity: '1', unit_price: '', vat_rate: rate });
  const [cust, setCust] = useState(p.customer_id ?? '');
  const [date, setDate] = useState(user?.today ?? riyadhToday());
  const [due, setDue] = useState('');
  const [branch, setBranch] = useState('');
  const [account, setAccount] = useState('');
  const [einv, setEinv] = useState('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<InvLine[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const ls = lines ?? [blank()];
  const tot = invTotals(ls, base.data?.company.vat_rate_bp ?? 1500);
  const dirty = !!lines?.some((l) => l.description || l.unit_price) || !!einv || !!notes;
  const release = useLeaveGuard(dirty && !busy, 'Leave without saving?', 'The invoice is not saved.');
  const set = (i: number, k: keyof InvLine, v: string) => setLines(ls.map((l, j) => (j === i ? { ...l, [k]: v } : l)));
  const chosen = base.data?.customers.find((c) => String(c.id) === cust), missing = real ? chosen?.zatca_missing : null; // what ZATCA would refuse is put right here, with the typed lines kept
  const incomes = (base.data?.o.accounts ?? []).filter((a) => a.active && a.type === 'INCOME');
  const acct = account || String(incomes.find((a) => a.sys_key === 'SALES_CATERING')?.id ?? '');
  const save = async () => {
    if (!cust) return Alert.alert(t('Choose the customer'));
    if (tot.bad) return Alert.alert(t('Write amounts as numbers, for example 1250.00'));
    if (!invSend(ls).length) return Alert.alert(t('Add at least one line'));
    setBusy(true);
    try {
      const inv = await api<{ id: number; number: string }>('POST', '/api/ar/invoices', { customer_id: cust, date, due_date: due || null, branch_id: branch || null, account_id: acct, einvoice_no: einv, notes, lines: invSend(ls) });
      release();
      Alert.alert(`${inv.number} · ${t('Saved')}`);
      router.replace({ pathname: '/books/cust-invoice/[id]', params: { id: String(inv.id) } });
    } catch (e) { Alert.alert(t('Something went wrong'), e instanceof Error ? t(e.message) : String(e)); }
    finally { setBusy(false); }
  };
  return (
    <Screen>
      <TopBar title={t('New customer invoice')} icon="document-text" onBack={() => (router.canGoBack() ? router.back() : router.replace('/books/customers'))} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled">
          <PageHead title={t('New customer invoice')} sub={t('Prices before VAT; VAT is added on the sum of the lines')} icon="document-text" />
          {base.isPending ? <Loading /> : base.data ? (
            <>
              <Card bodyStyle={{ gap: space.md }}>
                <Choose label={t('Customer')} required value={cust} onChange={setCust} options={base.data.customers.filter((c) => c.active).map((c) => ({ value: String(c.id), label: c.name }))} />
                {missing && chosen ? <><Note tone="warn">{`${t('ZATCA needs more details of this customer before the invoice can be issued')}: ${missing.map((w) => t(w)).join(lang === 'ar' ? '، ' : ', ')}`}</Note>
                  <Button small kind="plain" icon="create-outline" label={t('Add the details')} onPress={() => setSheet(custSheet(t, chosen))} style={{ alignSelf: 'flex-start' }} /></> : null}
                <View style={[os.row, { flexWrap: 'wrap' }]}><T size="sm" weight="500" color={color.ink2}>{t('Invoice date')}</T><DateTimeField mode="date" label={t('Invoice date')} value={date} onChange={(v) => v && setDate(v)} /></View>
                <View style={[os.row, { flexWrap: 'wrap' }]}><T size="sm" weight="500" color={color.ink2}>{t('Due date')}</T><DateTimeField mode="date" label={t('Due date')} value={due} onChange={(v) => setDue(v ?? '')} /></View>
                <T size="xs" muted>{t("Empty: from the customer's days to pay")}</T>
                <Choose label={t('Branch')} value={branch} onChange={setBranch} options={[{ value: '', label: t('Head office — not a branch') }, ...base.data.o.branches.map((b) => ({ value: String(b.id), label: b.branch_name }))]} />
                <Choose label={t('Income account')} value={acct} onChange={setAccount} options={incomes.map((a) => ({ value: String(a.id), label: accLabel(a, lang) }))} />
                {real ? null : <Field label={t('E-invoice number')} value={einv} onChangeText={setEinv} maxLength={60} placeholder={t('From the e-invoicing system')} />}
                <Field label={t('Notes')} value={notes} onChangeText={setNotes} maxLength={500} />
              </Card>
              {ls.map((l, i) => (
                <Card key={i} title={`${t('Line')} ${i + 1}`} right={ls.length > 1 ? <Button small kind="plain" icon="trash-outline" label={t('Remove')} onPress={() => setLines(ls.filter((_, j) => j !== i))} /> : null} bodyStyle={{ gap: space.md }}>
                  <Field label={t('Description')} value={l.description} onChangeText={(v) => set(i, 'description', v)} maxLength={200} placeholder={t('What was sold')} />
                  <View style={{ flexDirection: 'row', gap: space.md }}>
                    <View style={{ flex: 1 }}><Field label={t('Quantity')} value={l.quantity} onChangeText={(v) => set(i, 'quantity', v)} keyboardType="decimal-pad" /></View>
                    <View style={{ flex: 1 }}><Field label={t('Unit price (SAR)')} value={l.unit_price} onChangeText={(v) => set(i, 'unit_price', v)} keyboardType="decimal-pad" placeholder="0.00" /></View>
                    <View style={{ width: 80 }}><Field label={t('VAT %')} value={l.vat_rate} onChangeText={(v) => set(i, 'vat_rate', v)} keyboardType="decimal-pad" editable={!real} /></View>
                  </View>
                  {tot.amounts[i] ? <T size="sm" muted>{`${t('Amount (SAR)')} ${sar(tot.amounts[i])}`}</T> : null}
                </Card>
              ))}
              <Button kind="plain" icon="add" label={t('Add line')} onPress={() => setLines([...ls, blank()])} />
              <Card bodyStyle={{ gap: 6 }}>
                <View style={os.row}><T style={{ flex: 1 }}>{t('Before VAT')}</T><T weight="600">{sar(tot.sub)}</T></View>
                <View style={os.row}><T style={{ flex: 1 }}>{t('VAT')}</T><T weight="600">{sar(tot.vat)}</T></View>
                <View style={os.row}><T weight="700" style={{ flex: 1 }}>{t('Total')}</T><T weight="700">{sar(tot.total)}</T></View>
              </Card>
              <Button icon="checkmark" busy={busy} label={t('Save invoice')} onPress={save} />
            </>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void base.refetch(); Alert.alert(t(msg)); }} />
    </Screen>
  );
}
