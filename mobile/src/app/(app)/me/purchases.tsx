// My Purchases, native (the website's #/my-purchases): what a head-office person paid for the company from their own
// pocket, with the receipt, what was bought, why and for which branch; corrected or withdrawn while accounts have it,
// and followed until the CFO pays it back.
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Image, Modal, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { FormSheet, type SheetField, type SheetSpec } from '@/components/FormSheet';
import { Line } from '@/components/MaintRegUi';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { Stat, Stats } from '@/components/StockUi';
import { Badge, Button, Card, Loading, Note, Screen, T, TopBar } from '@/components/ui';
import { api, authSource } from '@/lib/api';
import { sarIn } from '@/lib/buy-core';
import { type Claim, type ClaimOptions, ecCategory, ecOpen, ecPerson, ecPlace, ecStage, type Mine, type Photo, vatProblem } from '@/lib/claims-core';
import { fmtDate } from '@/lib/format';
import { openAttachment } from '@/lib/mail-file';
import { sar } from '@/lib/me-core';
import { useSession } from '@/lib/session';
import { color, radius, space } from '@/lib/theme';

export default function MyPurchases() {
  const { t, lang } = useSession();
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const [files, setFiles] = useState<Photo[] | null>(null);
  const [busy, setBusy] = useState(0);
  const m = useQuery({ queryKey: ['claims', 'mine'], queryFn: () => api<Mine>('GET', '/api/claims/mine') });
  const o = useQuery({ queryKey: ['claims', 'options'], queryFn: () => api<ClaimOptions>('GET', '/api/claims/options') });
  useFocusEffect(useCallback(() => { void m.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const top = <TopBar title={t('My Purchases')} icon="receipt" onBack={back} />;
  if (m.isPending || o.isPending) return <Screen>{top}<Loading /></Screen>;
  if (m.isError) return <Screen>{top}<Failed error={m.error} retry={() => { void m.refetch(); }} /></Screen>;
  const opts = o.data ?? null, canAdd = !!opts && (opts.pick_person || !!opts.my_staff_id);

  // The purchase form: the same fields as the website, the receipt as a file field.
  const fields = (c: Claim | null): SheetField[] => {
    if (!opts) return [];
    const cats = opts.categories.map((x) => ({ value: String(x.id), label: `${x.parent_id ? '— ' : ''}${lang === 'ar' && x.name_ar ? x.name_ar : x.name_en}` }));
    return [
      ...(opts.pick_person ? [{ name: 'staff_id', label: t('Who paid'), kind: 'choose' as const, required: true, value: String(c?.staff_id ?? opts.my_staff_id ?? ''), options: opts.staff.map((x) => ({ value: String(x.id), label: `${lang === 'ar' ? x.name : x.name_en || x.name}${x.job_title ? ` · ${x.job_title}` : ''}` })) }] : []),
      ...(c ? [] : [{ name: 'photo', label: t('The receipt (photo or PDF)'), kind: 'file' as const, required: true }]),
      { name: 'purchase_date', label: t('Date of purchase'), kind: 'date', required: true, value: c?.purchase_date ?? opts.today },
      { name: 'amount', label: t('Amount paid, with VAT (SAR)'), kind: 'decimal', required: true, value: c ? sarIn(c.amount_h) : '' },
      { name: 'what', label: t('What was bought'), kind: 'long', required: true, value: c?.what },
      { name: 'why', label: t('Why it was needed'), kind: 'long', required: true, value: c?.why },
      { name: 'branch_id', label: t('For which branch'), kind: 'choose', value: c?.branch_id ? String(c.branch_id) : 'HQ', options: [{ value: 'HQ', label: t('Head office') }, ...opts.branches.map((b) => ({ value: String(b.id), label: b.branch_name }))] },
      { name: 'category_id', label: t('Expense type'), kind: 'choose', required: true, value: c?.category_id ? String(c.category_id) : undefined, options: cats },
      { name: 'cost_center_id', label: t('Cost centre (if known)'), kind: 'choose', value: c?.cost_center_id ? String(c.cost_center_id) : '', options: [{ value: '', label: t('No cost centre') }, ...opts.cost_centers.map((x) => ({ value: String(x.id), label: `${x.code} · ${x.name}` }))] },
      { name: 'shop_name', label: t('Shop or seller'), value: c?.shop_name ?? '' },
      { name: 'receipt_no', label: t('Receipt or invoice number'), value: c?.receipt_no ?? '' },
      { name: 'tax_invoice', label: t("Tax invoice in the company's name?"), kind: 'choose', value: c?.tax_invoice ? '1' : '0', options: [{ value: '0', label: t('No — a plain receipt (the whole amount is the cost)') }, { value: '1', label: t('Yes — the company name and the seller VAT number are on it') }] },
      { name: 'shop_vat_no', label: t("Seller's VAT number (15 digits)"), kind: 'number', value: c?.shop_vat_no ?? '' },
      { name: 'vat', label: t('VAT in it (SAR), tax invoices only'), kind: 'decimal', value: c?.vat_h ? sarIn(c.vat_h) : '' },
    ];
  };
  const form = (c: Claim | null) => setSheet({
    title: t(c ? 'Correct the purchase' : 'Record a purchase you paid for'), ok: t(c ? 'Save and send again' : 'Send to accounts'), done: c ? 'Sent to accounts again' : 'Sent to accounts',
    intro: c ? undefined : t('Paid with your own money for the company? Record it here with the receipt. Accounts check it, and the CFO pays you back to the bank account in your HR file.'),
    fields: fields(c),
    save: async (v, f) => {
      const bad = vatProblem(v);
      if (bad) throw new Error(t(bad));
      const body = { ...v, tax_invoice: v.tax_invoice === '1' };
      if (c) { await api('PUT', `/api/claims/${c.id}`, body); return; }
      const r = await api<{ duplicates?: unknown[] }>('POST', '/api/claims', { ...body, photos: [f.photo.data] });
      return r.duplicates?.length ? t('The receipt number is already on record; accounts will check it.') : undefined;
    },
  });
  const addFile = (c: Claim) => setSheet({
    title: t('Add a file'), ok: t('Add'), done: 'File added', fields: [{ name: 'file', label: t('Photo or PDF'), kind: 'file', required: true }],
    save: async (_v, f) => { await api('POST', `/api/claims/${c.id}/files`, { data: f.file.data }); },
  });
  const withdraw = (c: Claim) => setSheet({
    title: t('Withdraw this purchase?'), ok: t('Withdraw'), danger: true, done: 'Withdrawn', fields: [{ name: 'reason', label: t('Reason (required)'), kind: 'long', required: true }],
    save: async (v) => { await api('POST', `/api/claims/${c.id}/cancel`, v); },
  });
  const showFiles = async (c: Claim) => {
    setBusy(c.id);
    try { setFiles(await api<Photo[]>('GET', `/api/claims/${c.id}/files`)); } catch (e) { Alert.alert(t((e as Error).message)); } finally { setBusy(0); }
  };
  const d = m.data;
  return (
    <Screen>
      {top}
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={m.isRefetching} onRefresh={() => { void m.refetch(); }} tintColor={color.accent} />}>
        <T size="sm" muted>{t('What you paid for the company from your own pocket, and when it is paid back')}</T>
        {canAdd ? <Button icon="add" label={t('Record a purchase')} onPress={() => form(null)} /> : <Note tone="warn">{t('Your login is not linked to your employee file yet. Ask HR to link it, then you can record purchases.')}</Note>}
        <Stats>
          <Stat value={sar(d.owed_h)} label={t('Owed to you (SAR)')} hot={d.owed_h > 0} />
          <Stat value={sar(d.waiting_h)} label={t('Waiting for accounts (SAR)')} />
          <Stat value={sar(d.paid_h)} label={t('Paid back (SAR)')} />
        </Stats>
        {d.claims.length ? d.claims.map((c) => {
          const [w, tone] = ecStage(c.stage, c.waits_admin);
          return (
            <Card key={c.id} bodyStyle={{ gap: space.sm }}>
              <View style={[os.row, { justifyContent: 'space-between', flexWrap: 'wrap' }]}>
                <T size="xs" muted>{fmtDate(c.purchase_date)} · {c.code}{opts?.pick_person ? ` · ${ecPerson(c, lang)}` : ''}</T>
                <Badge label={t(w)} tone={tone} />
              </View>
              <Line title={c.what} sub={`${c.why}\n${ecPlace(c, t)}${c.category_en ? ` · ${ecCategory(c, lang)}` : ''}${c.shop_name || c.receipt_no ? `\n${[c.shop_name, c.receipt_no].filter(Boolean).join(' · ')}` : ''}`}
                right={<><T weight="700">{sar(c.amount_h)}</T>{c.vat_h ? <T size="xs" muted>{t('VAT')} {sar(c.vat_h)}</T> : null}</>} />
              {c.stage === 'RETURNED' && c.check_note ? <Note tone="bad">{c.check_note}</Note> : null}
              {c.settlement_code ? <T size="xs" muted>{c.settlement_code}{c.paid_date ? ` · ${fmtDate(c.paid_date)}` : ''}</T> : null}
              <View style={[os.row, { flexWrap: 'wrap' }]}>
                {c.photos ? <Button small kind="plain" icon="image-outline" label={`${t('Receipt')} (${c.photos})`} busy={busy === c.id} onPress={() => { void showFiles(c); }} /> : <T size="xs" muted>{t('No receipt file')}</T>}
                {ecOpen(c.stage) && c.photos < (opts?.max_photos ?? 4) ? <Button small kind="plain" icon="attach-outline" label={t('Add a file')} onPress={() => addFile(c)} /> : null}
                {ecOpen(c.stage) ? <Button small kind="plain" icon="create-outline" label={t('Correct')} onPress={() => form(c)} /> : null}
                {ecOpen(c.stage) ? <Button small kind="plain" icon="close-circle-outline" label={t('Withdraw')} onPress={() => withdraw(c)} /> : null}
              </View>
            </Card>
          );
        }) : <Empty icon="receipt-outline" text={t('No purchases recorded yet. When you pay for something for the company with your own money, record it here with the receipt.')} />}
        <T size="xs" muted>{t('Accounts check each purchase, put your accepted purchases into one settlement, and the CFO transfers the money to the bank account in your HR file.')}</T>
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg, warning) => { setSheet(null); void m.refetch(); Alert.alert(t(msg), warning); }} />
      <Modal visible={!!files} animationType="slide" onRequestClose={() => setFiles(null)}>
        <Screen edges={['top', 'bottom']}>
          <TopBar title={t('Receipt')} icon="image" onBack={() => setFiles(null)} />
          <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md, alignItems: 'center' }}>
            {(files ?? []).map((p) => (p.mime === 'application/pdf'
              ? <Pressable key={p.id} onPress={() => { openAttachment(`/api/claims/files/${p.id}`, `receipt-${p.id}.pdf`, 'application/pdf').catch((e: Error) => Alert.alert(t(e.message))); }} style={{ padding: space.lg }} accessibilityRole="button"><T weight="700" color={color.accent}>{t('Open the PDF')}</T></Pressable>
              : <Image key={p.id} source={authSource(`/api/claims/files/${p.id}`)} style={{ width: 300, height: 400, borderRadius: radius.md }} resizeMode="contain" accessibilityLabel={t('Receipt photo')} />))}
          </ScrollView>
        </Screen>
      </Modal>
    </Screen>
  );
}
