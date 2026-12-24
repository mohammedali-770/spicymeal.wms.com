// Company & Suppliers (the website's #/settings for accounts and the CFO): the company details shown on statements and
// payment requests, the company's bank accounts, and the suppliers. Accounts change them; the CFO only reads.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, RefreshControl, ScrollView, View } from 'react-native';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { useLeaveGuard } from '@/components/LeaveGuard';
import { Failed, os } from '@/components/OrdersUi';
import { Badge, Button, Card, Field, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import { COMPANY_FIELDS, companyBody, companyForm, supplierBody, type Company, type CompanyForm, type SupplierRow } from '@/lib/admin2-core';
import { termsText } from '@/lib/pay-core';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function CompanySettings() {
  const { t, user } = useSession();
  const qc = useQueryClient();
  const acc = user?.role === 'ACCOUNTANT';
  const c = useQuery({ queryKey: ['finance', 'company'], queryFn: () => api<Company>('GET', '/api/finance/company') });
  const sups = useQuery({ queryKey: ['finance', 'suppliers'], queryFn: () => api<SupplierRow[]>('GET', '/api/finance/suppliers') });
  const [start, setStart] = useState<CompanyForm | null>(null);
  const [f, setF] = useState<CompanyForm | null>(null);
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  useEffect(() => {
    if (!c.data) return;
    const x = companyForm(c.data);
    if (!f || !start || JSON.stringify(f) === JSON.stringify(start)) { setStart(x); setF(x); }
  }, [c.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = !!f && !!start && JSON.stringify(f) !== JSON.stringify(start);
  useLeaveGuard(acc && dirty, t('Leave without saving?'), t('Your changes are not saved yet.'));
  const setField = (k: string) => (v: string) => f && setF({ ...f, fields: { ...f.fields, [k]: v } });
  const setBank = (i: number, k: 'bank' | 'iban', v: string) => f && setF({ ...f, banks: f.banks.map((b, j) => (j === i ? { ...b, [k]: v } : b)) });

  const save = async () => {
    if (!f) return;
    setBusy(true);
    try {
      const x = await api<Company>('PUT', '/api/finance/company', companyBody(f));
      const nf = companyForm(x ?? c.data!);
      qc.setQueryData(['finance', 'company'], x); setStart(nf); setF(nf);
      Alert.alert(t('Company details saved'));
    } catch (e) { Alert.alert(t('Not sent'), t((e as Error).message)); } finally { setBusy(false); }
  };
  const edit = (s: SupplierRow | null) => setSheet({
    title: s ? `${t('Edit')} ${s.supplier_name}` : t('Add supplier'), ok: t('Save'), done: 'Supplier saved',
    fields: [
      { name: 'supplier_name', label: t('Name'), required: true, value: s?.supplier_name, max: 120 },
      { name: 'contact_name', label: t('Contact person'), value: s?.contact_name ?? '', max: 80 },
      { name: 'phone', label: t('Phone'), value: s?.phone ?? '', max: 40 },
      { name: 'email', label: t('Email'), value: s?.email ?? '', max: 120 },
      { name: 'payment_terms_days', label: t('Payment terms (days)'), kind: 'number', value: s?.payment_terms_days != null ? String(s.payment_terms_days) : '' },
      { name: 'payment_terms_day', label: t('Or paid on this day of the next month (1 to 31)'), kind: 'number', value: s?.payment_terms_day ? String(s.payment_terms_day) : '' },
      { name: 'vat_number', label: t('VAT number'), value: s?.vat_number ?? '', max: 40 },
      { name: 'cr_number', label: t('CR number'), value: s?.cr_number ?? '', max: 40 },
      { name: 'bank_name', label: t('Bank'), value: s?.bank_name ?? '', max: 80 },
      { name: 'iban', label: t('IBAN'), value: s?.iban ?? '', placeholder: 'SA…', max: 40 },
      { name: 'address', label: t('Address'), kind: 'long', value: s?.address ?? '', max: 300 },
      ...(s ? [{ name: 'active', label: t('Status'), kind: 'choose' as const, required: true, value: s.active ? '1' : '0', options: [{ value: '1', label: t('Active') }, { value: '0', label: t('Inactive') }] }] : []),
    ],
    save: async (v) => { await api(s ? 'PUT' : 'POST', `/api/finance/suppliers${s ? `/${s.id}` : ''}`, supplierBody(v, !s)); },
  });

  return (
    <Screen>
      <TopBar title={t('Company & Suppliers')} icon="business-outline" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={c.isRefetching || sups.isRefetching} onRefresh={() => { void c.refetch(); void sups.refetch(); }} tintColor={color.accent} />}>
          <PageHead title={t('Company & Suppliers')} sub={t('Shown on statements and payment requests')} icon="business-outline" />
          {c.isPending || (c.data && !f) ? <Loading /> : c.isError || !f ? <Failed error={c.error ?? new Error(t('Not found'))} retry={() => { void c.refetch(); }} /> : (
            <Card title={t('Company')} bodyStyle={{ gap: space.md }}>
              {COMPANY_FIELDS.map(([k, l]) => (
                <Field key={k} label={t(l)} required={k === 'company_name'} value={f.fields[k]} onChangeText={setField(k)} editable={acc} maxLength={300}
                  inputMode={k === 'email' ? 'email' : k === 'phone' ? 'tel' : undefined} autoCapitalize={k === 'email' ? 'none' : undefined} />
              ))}
              <Field label={t('VAT rate %')} value={f.vat} onChangeText={(v) => setF({ ...f, vat: v })} editable={acc} inputMode="decimal" />
              <T weight="700">{t('Company bank accounts')}</T>
              <T size="sm" muted>{t('The CFO picks one of these as "Paid from" when recording a payment.')}</T>
              {f.banks.length ? f.banks.map((b, i) => (acc ? (
                <View key={i} style={{ gap: space.sm, padding: space.md, borderRadius: 10, backgroundColor: color.sunk }}>
                  <Field label={t('Bank')} value={b.bank} onChangeText={(v) => setBank(i, 'bank', v)} placeholder={t('e.g. Al Rajhi Bank')} maxLength={80} />
                  <Field label={t('IBAN')} value={b.iban} onChangeText={(v) => setBank(i, 'iban', v)} placeholder="SA…" autoCapitalize="characters" maxLength={40} />
                  <Button small kind="plain" icon="trash-outline" label={t('Remove')} onPress={() => setF({ ...f, banks: f.banks.filter((_, j) => j !== i) })} style={{ alignSelf: 'flex-start' }} />
                </View>
              ) : (
                <View key={i} style={os.line}><T weight="600" style={{ flex: 1 }}>{b.bank}</T><T size="sm" muted>{b.iban}</T></View>
              ))) : !acc ? <T size="sm" muted>{t('None saved.')}</T> : null}
              {acc ? <>
                <Button small kind="plain" icon="add" label={t('Add bank account')} onPress={() => setF({ ...f, banks: [...f.banks, { bank: '', iban: '' }] })} style={{ alignSelf: 'flex-start' }} />
                <Button icon="checkmark" label={t('Save company details')} onPress={() => { void save(); }} busy={busy} disabled={!dirty || !f.fields.company_name?.trim()} />
              </> : null}
            </Card>
          )}

          <Card title={t('Suppliers')} right={acc ? <Button small icon="add" label={t('Add supplier')} onPress={() => edit(null)} /> : undefined}>
            {sups.isPending ? <Loading /> : sups.isError ? <Failed error={sups.error} retry={() => { void sups.refetch(); }} />
              : !(sups.data ?? []).length ? <T size="sm" muted>{t('No suppliers yet: they are added when goods are received.')}</T> : (sups.data ?? []).map((s) => (
                <View key={s.id} style={{ paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: color.line, gap: 4, opacity: s.active ? 1 : 0.6 }}>
                  <View style={os.row}>
                    <T weight="700" style={{ flex: 1 }}>{s.supplier_name}</T>
                    {s.active ? null : <Badge label={t('Inactive')} tone="plain" />}
                    {s.iban ? null : <Badge label={t('No IBAN')} tone="bad" />}
                  </View>
                  {s.contact_name || s.phone || s.email ? <T size="sm" muted>{[s.contact_name, s.phone, s.email].filter(Boolean).join(' · ')}</T> : null}
                  <T size="sm" muted>{[s.vat_number ? `${t('VAT number')} ${s.vat_number}` : '', s.cr_number ? `${t('CR number')} ${s.cr_number}` : '',
                    s.payment_terms_days != null ? `${t('Pays after')} ${s.payment_terms_days} ${t('days')}` : s.payment_terms_day ? t(...termsText(s)!) : '', `${t('Receipts')} ${s.receipts}`].filter(Boolean).join(' · ')}</T>
                  {s.iban ? <T size="sm">{[s.bank_name, s.iban].filter(Boolean).join(' · ')}</T> : null}
                  {acc ? <View style={os.row}><Button small kind="plain" icon="create-outline" label={t('Edit')} onPress={() => edit(s)} /></View> : null}
                </View>
              ))}
          </Card>
        </ScrollView>
      </KeyboardAvoidingView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void qc.invalidateQueries({ queryKey: ['finance', 'suppliers'] }); Alert.alert(t(msg)); }} />
    </Screen>
  );
}
