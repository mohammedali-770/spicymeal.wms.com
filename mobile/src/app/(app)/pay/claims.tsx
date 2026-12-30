// Staff Purchases, native (the website's #/staff-claims): the purchases head-office staff paid from their own pocket.
// Accounts check each one (accept, return, cancel), put a person's accepted purchases into a settlement for the CFO,
// and everyone with the books follows the settlements. The administrator approves the CFO's own.
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Image, Modal, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { FormSheet, type SheetField, type SheetSpec } from '@/components/FormSheet';
import { Line } from '@/components/MaintRegUi';
import { Chips, Empty, Failed, os } from '@/components/OrdersUi';
import { Stat, Stats } from '@/components/StockUi';
import { Badge, Button, Card, Loading, Note, Screen, T, TopBar } from '@/components/ui';
import { api, authSource } from '@/lib/api';
import { sarIn } from '@/lib/buy-core';
import { type Claim, type ClaimOptions, type Duplicate, EC_TABS, ecActions, ecCategory, ecPerson, ecPlace, ecStage, esState, type Overview, type Photo } from '@/lib/claims-core';
import { fmtDate } from '@/lib/format';
import { openAttachment } from '@/lib/mail-file';
import { sar } from '@/lib/me-core';
import { useSession } from '@/lib/session';
import { color, radius, space } from '@/lib/theme';

type Tab = 'check' | 'settle' | 'settlements' | 'all';
export default function StaffClaims() {
  const p = useLocalSearchParams<{ tab?: string; staff_id?: string }>();
  const { t, lang, user } = useSession();
  const acc = user?.role === 'ACCOUNTANT', cfo = user?.role === 'CFO';
  const [tab, setTab] = useState<Tab>((EC_TABS.some(([k]) => k === p.tab) ? p.tab : 'check') as Tab);
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const [files, setFiles] = useState<Photo[] | null>(null);
  const [busy, setBusy] = useState(0);
  const q = useQuery({ queryKey: ['claims', 'overview'], queryFn: () => api<Overview>('GET', '/api/claims/overview') });
  const opts = useQuery({ queryKey: ['claims', 'options'], enabled: acc || cfo, queryFn: () => api<ClaimOptions>('GET', '/api/claims/options') });
  useFocusEffect(useCallback(() => { void q.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const back = () => (router.canGoBack() ? router.back() : router.replace('/pay'));
  const top = <TopBar title={t('Staff Purchases')} icon="receipt" onBack={back} />;
  if (q.isPending) return <Screen>{top}<Loading /></Screen>;
  if (q.isError) return <Screen>{top}<Failed error={q.error} retry={() => { void q.refetch(); }} /></Screen>;
  const o = q.data, n = o.counts;
  const openSettlement = (id: number) => router.push({ pathname: '/pay/claims/[id]', params: { id: String(id) } });

  const showFiles = async (c: Claim) => {
    setBusy(c.id);
    try { setFiles(await api<Photo[]>('GET', `/api/claims/${c.id}/files`)); } catch (e) { Alert.alert(t((e as Error).message)); } finally { setBusy(0); }
  };
  // Accept: accounts may correct the expense type, cost centre, branch and VAT, and must say why when the receipt is already on record.
  const accept = async (c: Claim) => {
    setBusy(c.id);
    try {
      const full = await api<Claim & { duplicates: Duplicate[] }>('GET', `/api/claims/${c.id}`);
      const od = opts.data, dups = full.duplicates ?? [];
      const f: SheetField[] = od ? [
        { name: 'branch_id', label: t('For which branch'), kind: 'choose', value: full.branch_id ? String(full.branch_id) : 'HQ', options: [{ value: 'HQ', label: t('Head office') }, ...od.branches.map((b) => ({ value: String(b.id), label: b.branch_name }))] },
        { name: 'category_id', label: t('Expense type'), kind: 'choose', required: true, value: full.category_id ? String(full.category_id) : undefined, options: od.categories.map((x) => ({ value: String(x.id), label: `${x.parent_id ? '— ' : ''}${lang === 'ar' && x.name_ar ? x.name_ar : x.name_en}` })) },
        { name: 'cost_center_id', label: t('Cost centre (if known)'), kind: 'choose', value: full.cost_center_id ? String(full.cost_center_id) : '', options: [{ value: '', label: t('No cost centre') }, ...od.cost_centers.map((x) => ({ value: String(x.id), label: `${x.code} · ${x.name}` }))] },
        { name: 'tax_invoice', label: t("Tax invoice in the company's name?"), kind: 'choose', value: full.tax_invoice ? '1' : '0', options: [{ value: '0', label: t('No — a plain receipt (the whole amount is the cost)') }, { value: '1', label: t('Yes — the company name and the seller VAT number are on it') }] },
        { name: 'shop_vat_no', label: t("Seller's VAT number (15 digits)"), kind: 'number', value: full.shop_vat_no ?? '' },
        { name: 'vat', label: t('VAT in it (SAR), tax invoices only'), kind: 'decimal', value: full.vat_h ? sarIn(full.vat_h) : '' },
      ] : [];
      const dupText = dups.map((d) => `• ${d.ref}${d.who ? ` · ${d.who}` : ''}${d.date ? ` · ${fmtDate(d.date)}` : ''}${d.amount_h != null ? ` · ${sar(d.amount_h)}` : ''} — ${t(d.reason)}`).join('\n');
      setSheet({
        title: `${t('Accept')} ${c.code}`, ok: t('Accept'), done: 'Accepted',
        intro: `${ecPerson(c, lang)} · ${c.what} · ${sar(c.amount_h)}\n${c.why}${dups.length ? `\n\n${t('This receipt is already on record:')}\n${dupText}\n${t('Say why it is accepted anyway, or return it.')}` : ''}`,
        fields: [...f, { name: 'note', label: t(dups.length ? 'Why it is accepted anyway (required)' : 'Note (optional)'), kind: 'long', required: !!dups.length }],
        save: async (v) => { await api('POST', `/api/claims/${c.id}/accept`, { ...v, tax_invoice: v.tax_invoice === undefined ? undefined : v.tax_invoice === '1' }); },
      });
    } catch (e) { Alert.alert(t((e as Error).message)); } finally { setBusy(0); }
  };
  const reason = (c: Claim, back: boolean) => setSheet({
    title: t(back ? 'Return this purchase to the employee?' : 'Cancel this purchase?'), ok: t(back ? 'Return' : 'Cancel purchase'), danger: true, done: back ? 'Returned to the employee' : 'Cancelled',
    fields: [{ name: 'why', label: t(back ? 'What should be corrected (required)' : 'Reason (required)'), kind: 'long', required: true }],
    save: async (v) => { if (back) await api('POST', `/api/claims/${c.id}/return`, { note: v.why }); else await api('POST', `/api/claims/${c.id}/cancel`, { reason: v.why }); },
  });
  const settle = (g: Overview['to_settle'][number]) => setSheet({
    title: t('Make the settlement'), ok: t('Send to the CFO'), done: 'Sent to the CFO',
    intro: `${g.staff_name}: ${g.count} ${t('accepted purchases')}, ${sar(g.total_h)}. ${t('The bank details come from the HR file.')}`,
    fields: [{ name: 'notes', label: t('Note for the CFO (optional)'), kind: 'long' }],
    save: async (v) => { const s = await api<{ id: number }>('POST', '/api/claims/settlements', { staff_id: g.staff_id, notes: v.notes }); openSettlement(s.id); },
  });

  const claimCard = (c: Claim, actions: boolean) => {
    const [w, tone] = ecStage(c.stage, c.waits_admin), can = ecActions(c, user?.role);
    return (
      <Card key={c.id} bodyStyle={{ gap: space.sm }}>
        <View style={[os.row, { justifyContent: 'space-between', flexWrap: 'wrap' }]}>
          <T size="xs" muted>{fmtDate(c.purchase_date)} · {c.code}</T>
          <Badge label={t(w)} tone={tone} />
        </View>
        <Line title={`${ecPerson(c, lang)}${c.job_title ? ` · ${c.job_title}` : ''}`} sub={`${c.what}\n${c.why}\n${ecPlace(c, t)}${c.cc_code ? ` · ${c.cc_code}` : ''}${c.category_en ? ` · ${ecCategory(c, lang)}` : ''}${c.tax_invoice ? ` · ${t('Tax invoice')}` : ''}${c.shop_name || c.receipt_no ? `\n${[c.shop_name, c.receipt_no].filter(Boolean).join(' · ')}` : ''}`}
          right={<><T weight="700">{sar(c.amount_h)}</T>{c.vat_h ? <T size="xs" muted>{t('VAT')} {sar(c.vat_h)}</T> : null}</>} />
        {c.duplicates ? <Badge label={t('Receipt already on record')} tone="warn" /> : null}
        {c.check_note ? <T size="xs" muted>{c.check_note}</T> : null}
        {c.settlement_id ? <Pressable onPress={() => openSettlement(c.settlement_id!)} accessibilityRole="button"><T size="xs" color={color.accent}>{c.settlement_code}</T></Pressable> : null}
        <View style={[os.row, { flexWrap: 'wrap' }]}>
          {c.photos ? <Button small kind="plain" icon="image-outline" label={`${t('Receipt')} (${c.photos})`} busy={busy === c.id} onPress={() => { void showFiles(c); }} /> : <T size="xs" muted>{t('No receipt file')}</T>}
          {actions && can.accept ? <Button small icon="checkmark" label={t('Accept')} busy={busy === c.id} onPress={() => { void accept(c); }} /> : null}
          {actions && can.back ? <Button small kind="plain" icon="return-up-back-outline" label={t('Return')} onPress={() => reason(c, true)} /> : null}
          {actions && can.cancel ? <Button small kind="plain" icon="close-circle-outline" label={t('Cancel')} onPress={() => reason(c, false)} /> : null}
        </View>
        {actions && can.other ? <T size="xs" muted>{t('Yours: another person checks it')}</T> : null}
      </Card>
    );
  };
  let body: React.ReactNode;
  if (tab === 'check') {
    const list = o.claims.filter((c) => c.stage === 'WITH_ACCOUNTS' || c.stage === 'RETURNED');
    body = list.length ? list.map((c) => claimCard(c, true)) : <Empty icon="checkmark-done-outline" text={t('Nothing to check. Purchases head-office staff record appear here.')} />;
  } else if (tab === 'settle') {
    body = o.to_settle.length ? (
      <Card bodyStyle={{ gap: 0 }}>
        {o.to_settle.map((g) => (
          <Line key={g.staff_id} title={g.staff_name} sub={`${g.staff_no} · ${g.count} ${t('accepted purchases')} · ${t('Oldest')} ${fmtDate(g.oldest)}`}
            right={<><T weight="700">{sar(g.total_h)}</T>{acc ? <Button small label={t('Make the settlement')} onPress={() => settle(g)} /> : null}</>} />
        ))}
      </Card>
    ) : <Empty icon="wallet-outline" text={t('No accepted purchases waiting. Accept purchases under To check first.')} />;
  } else if (tab === 'settlements') {
    body = o.settlements.length ? (
      <Card bodyStyle={{ gap: 0 }}>
        {o.settlements.map((s) => {
          const [w, tone] = esState(s.status, s.waits_admin);
          return <Line key={s.id} onPress={() => openSettlement(s.id)} title={`${s.code} · ${ecPerson(s, lang)}`} sub={`${fmtDate(s.created_at.slice(0, 10))} · ${s.claims} ${t('purchases')}${s.pay_iban ? '' : ` · ${t('No IBAN')}`}${s.paid_date ? ` · ${t('Paid')} ${fmtDate(s.paid_date)}` : ''}`}
            right={<><T weight="700">{sar(s.total_h)}</T><Badge label={t(w)} tone={tone} /></>} />;
        })}
      </Card>
    ) : <Empty icon="wallet-outline" text={t('No settlements yet.')} />;
  } else {
    const list = p.staff_id ? o.claims.filter((c) => String(c.staff_id) === p.staff_id) : o.claims;
    body = list.length ? list.map((c) => claimCard(c, true)) : <Empty icon="receipt-outline" text={t('No purchases yet.')} />;
  }
  return (
    <Screen>
      {top}
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }} tintColor={color.accent} />}>
        <T size="sm" muted>{t('Purchases head-office staff paid from their own pocket: checked by accounts, paid back by the CFO')}</T>
        <Stats>
          <Stat value={String(n.to_check)} label={t('To check')} hot={n.to_check > 0} />
          <Stat value={sar(n.accepted_h)} label={t('Accepted, not yet settled (SAR)')} />
          <Stat value={String(n.with_cfo)} label={t('Settlements waiting for approval')} hot={!!n.to_decide} />
          <Stat value={sar(n.to_pay_h)} label={t('Approved — to pay (SAR)')} hot={cfo && n.to_pay_h > 0} />
          <Stat value={sar(n.paid_month_h)} label={t('Paid back this month (SAR)')} />
        </Stats>
        {n.doubtful ? <Note tone="warn">{`${n.doubtful} ${t('with a receipt already on record')}`}</Note> : null}
        <Chips items={EC_TABS.map(([k, l]) => [k as Tab, t(l)])} value={tab} onChange={setTab} />
        {body}
        <T size="xs" muted>{t("Each accepted purchase is a cost of its branch or cost centre on the day it was bought, and is owed to the person until the settlement is paid. VAT is claimed only on a tax invoice in the company's name.")}</T>
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void q.refetch(); Alert.alert(t(msg)); }} />
      <Modal visible={!!files} animationType="slide" onRequestClose={() => setFiles(null)}>
        <Screen edges={['top', 'bottom']}>
          <TopBar title={t('Receipt')} icon="image" onBack={() => setFiles(null)} />
          <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md, alignItems: 'center' }}>
            {(files ?? []).map((f) => (f.mime === 'application/pdf'
              ? <Pressable key={f.id} onPress={() => { openAttachment(`/api/claims/files/${f.id}`, `receipt-${f.id}.pdf`, 'application/pdf').catch((e: Error) => Alert.alert(t(e.message))); }} style={{ padding: space.lg }} accessibilityRole="button"><T weight="700" color={color.accent}>{t('Open the PDF')}</T></Pressable>
              : <Image key={f.id} source={authSource(`/api/claims/files/${f.id}`)} style={{ width: 300, height: 400, borderRadius: radius.md }} resizeMode="contain" accessibilityLabel={t('Receipt photo')} />))}
          </ScrollView>
        </Screen>
      </Modal>
    </Screen>
  );
}
