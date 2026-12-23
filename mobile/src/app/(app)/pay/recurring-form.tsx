// Add or change a recurring payment, native (the website's RecurringForm). Accounts: a new payment, or a change to a
// live one, goes to the CFO with a reason; the CFO's own changes are made straight away.
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { DateTimeField } from '@/components/DateTimeField';
import { useLeaveGuard } from '@/components/LeaveGuard';
import { Failed, os } from '@/components/OrdersUi';
import { Toggle } from '@/components/StockUi';
import { Button, Card, Field, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { sarIn } from '@/lib/buy-core';
import { catText, RC_FREQ, RC_METHOD, rcBody, UNIT_PICK, type Rc, type RcOptions } from '@/lib/rc-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

const KEYS = ['name', 'category_id', 'subcategory_id', 'supplier_id', 'beneficiary', 'supplier_reference', 'payment_type', 'expected_amount', 'frequency', 'interval_count', 'interval_unit',
  'start_date', 'end_date', 'cost_center_id', 'payment_method', 'description', 'notes', 'reason', 'backfill'] as const;

export default function RecurringForm() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { t, lang, user } = useSession();
  const acc = user?.role === 'ACCOUNTANT';
  const q = useQuery({
    queryKey: ['rc', 'form', id ?? 'new'],
    queryFn: async () => ({ o: await api<RcOptions>('GET', '/api/recurring/options'), d: id ? await api<Rc>('GET', `/api/recurring/${id}`) : null }),
  });
  const d = q.data?.d ?? null;
  const [v, setV] = useState<Record<string, string>>({});
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!q.data) return;
    const x = q.data.d;
    setV(x ? {
      name: x.name, category_id: String(x.category_id), subcategory_id: x.subcategory_id ? String(x.subcategory_id) : '', supplier_id: x.supplier_id ? String(x.supplier_id) : '',
      beneficiary: x.beneficiary ?? '', supplier_reference: x.supplier_reference ?? '', payment_type: x.payment_type, expected_amount: sarIn(x.expected_amount_h), frequency: x.frequency,
      interval_count: String(x.interval_count ?? 1), interval_unit: x.interval_unit ?? 'month', start_date: x.start_date, end_date: x.end_date ?? '', cost_center_id: x.cost_center_id ? String(x.cost_center_id) : '',
      payment_method: x.payment_method, description: x.description ?? '', notes: x.notes ?? '', reason: '', backfill: '',
    } : { payment_type: 'FIXED', frequency: 'MONTHLY', payment_method: 'BANK_TRANSFER', interval_count: '1', interval_unit: 'month' });
  }, [q.data]);
  const release = useLeaveGuard(dirty && !busy, 'Leave without saving?', 'Your changes are not saved.');
  const set = (k: (typeof KEYS)[number]) => (x: string) => { setDirty(true); setV((o) => ({ ...o, ...(k === 'category_id' ? { subcategory_id: '' } : {}), [k]: x })); };
  const o = q.data?.o;
  const cats = useMemo(() => (o?.categories ?? []).filter((c) => c.active || c.id === d?.category_id), [o, d]);
  const subs = cats.find((c) => String(c.id) === v.category_id)?.subs.filter((s) => s.active || s.id === d?.subcategory_id) ?? [];
  const sups = o ? (d?.supplier_id && !o.suppliers.some((s) => s.id === d.supplier_id) ? [...o.suppliers, { id: d.supplier_id, supplier_name: d.payee }] : o.suppliers) : [];
  const ccs = o ? (d?.cost_center_id && !o.cost_centers.some((c) => c.id === d.cost_center_id) ? [...o.cost_centers, { id: d.cost_center_id, code: d.cc_code ?? '', name: d.cc_name ?? '' }] : o.cost_centers) : [];
  const locked = d?.schedule_locked ? d : null;
  const asks = !!d && acc && !d.approval, asksNew = !d && acc;
  const today = user?.today ?? '';
  const back = () => (router.canGoBack() ? router.back() : router.replace(d ? { pathname: '/pay/recurring/[id]', params: { id: String(d.id) } } : '/pay/recurring'));
  const title = d ? t('Edit {name}', { name: d.name }) : t('Add recurring payment');
  if (q.isPending) return <Screen><TopBar title={title} icon="repeat" onBack={back} /><Loading /></Screen>;
  if (q.isError) return <Screen><TopBar title={title} icon="repeat" onBack={back} /><Failed error={q.error} retry={() => { void q.refetch(); }} /></Screen>;
  if (d?.approval === 'PENDING' && acc) return <Screen><TopBar title={title} icon="repeat" onBack={back} /><View style={os.wrap}><Note tone="warn">{t('A new recurring payment, waiting for the CFO\'s approval. No due payment is created until then.')}</Note></View></Screen>;
  const ok = !!(v.name?.trim() && v.category_id && v.start_date && (!(asks || asksNew) || v.reason?.trim()));
  const save = () => {
    setBusy(true);
    const body = rcBody(Object.fromEntries(KEYS.filter((k) => !(k === 'reason' && !(asks || asksNew))).map((k) => [k, v[k] ?? ''])), locked);
    api<{ id: number; request_id?: number; changed?: boolean }>(d ? 'PUT' : 'POST', `/api/recurring${d ? `/${d.id}` : ''}`, body)
      .then((r) => {
        release();
        Alert.alert(t(r.request_id ? 'Sent to the CFO for approval' : d && !r.changed ? 'Nothing was changed' : d ? 'Saved' : 'Recurring payment added'));
        router.replace({ pathname: '/pay/recurring/[id]', params: { id: String(r.id) } });
      })
      .catch((e: Error) => Alert.alert(t('Not saved'), t(e.message))).finally(() => setBusy(false));
  };
  return (
    <Screen>
      <TopBar title={title} icon="repeat" onBack={back} />
      <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 120 }]} keyboardShouldPersistTaps="handled">
        <PageHead title={title} sub={d ? d.code : t('The payment is set up once; each due period is then created for you')} icon="repeat" />
        {asks ? <Note tone="info">{t('Changes to a recurring payment go to the CFO for approval. Nothing changes until the CFO approves.')}</Note> : null}
        {asksNew ? <Note tone="info">{t('A new recurring payment goes to the CFO for approval. No due payment is created until the CFO approves it.')}</Note> : null}
        {d?.approval && acc ? <Note tone="warn">{t('This payment is not approved yet. Save your changes, then send it to the CFO again from its page.')}</Note> : null}
        {locked ? <Note tone="warn">{t('Payments are already recorded against this schedule, so its start date and frequency cannot change.')}</Note> : null}
        <Card bodyStyle={{ gap: space.md }}>
          <Field label={t('Payment name')} required value={v.name ?? ''} onChangeText={set('name')} maxLength={120} placeholder={t('For example: Rent – Jish branch')} />
          <Choose label={t('Category')} required value={v.category_id ?? ''} onChange={set('category_id')} placeholder={t('Choose…')} options={cats.map((c) => ({ value: String(c.id), label: catText(c.name_en, c.name_ar, lang) }))} />
          {subs.length ? <Choose label={t('Subcategory')} value={v.subcategory_id ?? ''} onChange={set('subcategory_id')} none="—" options={subs.map((c) => ({ value: String(c.id), label: catText(c.name_en, c.name_ar, lang) }))} /> : null}
          <Choose label={t('Paid to (supplier)')} value={v.supplier_id ?? ''} onChange={set('supplier_id')} none={t('Not a supplier on file')} options={sups.map((s) => ({ value: String(s.id), label: s.supplier_name }))} />
          {v.supplier_id ? null : <Field label={t('Paid to (name)')} value={v.beneficiary ?? ''} onChangeText={set('beneficiary')} maxLength={200} placeholder={t('Landlord, authority, company…')} />}
          <Field label={t('Account / contract number')} value={v.supplier_reference ?? ''} onChangeText={set('supplier_reference')} maxLength={100} />
          <Choose label={t('Type')} value={v.payment_type ?? 'FIXED'} onChange={set('payment_type')} options={[{ value: 'FIXED', label: t('Fixed — the same amount every time') }, { value: 'VARIABLE', label: t('Variable — the bill changes every time') }]} />
          <Field label={t(v.payment_type === 'VARIABLE' ? 'Estimated amount (SAR)' : 'Amount (SAR)')} value={v.expected_amount ?? ''} onChangeText={set('expected_amount')} keyboardType="decimal-pad" />
        </Card>
        <Card bodyStyle={{ gap: space.md }}>
          {locked ? <T size="sm" muted>{t('How often')}: {t(RC_FREQ[v.frequency ?? ''] ?? v.frequency ?? '')}</T> : (
            <Choose label={t('How often')} value={v.frequency ?? 'MONTHLY'} onChange={set('frequency')} options={Object.entries(RC_FREQ).map(([k, l]) => ({ value: k, label: t(l) }))} />
          )}
          {v.frequency === 'CUSTOM' && !locked ? (
            <View style={[os.row, { gap: space.md }]}>
              <View style={{ flex: 1 }}><Field label={t('Every')} value={v.interval_count ?? '1'} onChangeText={set('interval_count')} keyboardType="number-pad" /></View>
              <View style={{ flex: 1 }}><Choose label={t('Unit')} value={v.interval_unit ?? 'month'} onChange={set('interval_unit')} options={UNIT_PICK.map(([k, l]) => ({ value: k, label: t(l) }))} /></View>
            </View>
          ) : null}
          <View style={os.row}><T size="sm" weight="500" color={color.ink2} style={{ flex: 1 }}>{t('First due date')} *</T>
            {locked ? <T size="sm">{v.start_date}</T> : <DateTimeField mode="date" label={t('First due date')} value={v.start_date ?? ''} onChange={set('start_date')} />}</View>
          <View style={os.row}><T size="sm" weight="500" color={color.ink2} style={{ flex: 1 }}>{t('Last date (optional)')}</T><DateTimeField mode="date" label={t('Last date (optional)')} value={v.end_date ?? ''} onChange={set('end_date')} /></View>
          {!d && v.start_date && v.start_date < today ? <Toggle on={v.backfill === '1'} onChange={(x) => set('backfill')(x ? '1' : '')} label={t('Also create the past periods since the first due date (to enter history)')} /> : null}
          <Choose label={t('Cost center')} value={v.cost_center_id ?? ''} onChange={set('cost_center_id')} none={t(ccs.length ? 'Not set' : 'No cost centers imported yet')} options={ccs.map((c) => ({ value: String(c.id), label: `${c.code} · ${c.name}` }))} />
          <Choose label={t('Payment method')} value={v.payment_method ?? 'BANK_TRANSFER'} onChange={set('payment_method')} options={(o?.methods ?? []).map((m) => ({ value: m, label: t(RC_METHOD[m] ?? m) }))} />
          <Field label={t('Description')} value={v.description ?? ''} onChangeText={set('description')} maxLength={500} />
          <Field label={t('Notes')} value={v.notes ?? ''} onChangeText={set('notes')} maxLength={1000} multiline />
          {asks ? <Field label={t('Reason for the change (the CFO sees this)')} required value={v.reason ?? ''} onChangeText={set('reason')} maxLength={300} /> : null}
          {asksNew ? <Field label={t('Why is this payment needed? (the CFO sees this)')} required value={v.reason ?? ''} onChangeText={set('reason')} maxLength={300} /> : null}
          <T size="xs" muted>{t('Due periods are created {n} days ahead, automatically.', { n: o?.horizon_days ?? 60 })}</T>
        </Card>
      </ScrollView>
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: space.lg, backgroundColor: color.panel, borderTopWidth: 1, borderColor: color.line }}>
        <Button icon={asks || asksNew ? 'send' : 'checkmark'} label={t(asks || asksNew ? 'Send to the CFO for approval' : d ? 'Save changes' : 'Add recurring payment')} disabled={!ok} busy={busy} onPress={save} />
      </View>
    </Screen>
  );
}
