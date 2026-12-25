// A quote for a company (the website's #/company-sales/:id/quote): cooked meals from the menu, or goods of the warehouse
// or factory. An empty price is the list price; any other price needs a reason and goes to the CFO first.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { plusDays } from '@/components/CompanyUi';
import { DateTimeField } from '@/components/DateTimeField';
import { useLeaveGuard } from '@/components/LeaveGuard';
import { ActionBar, Chips, Failed, os } from '@/components/OrdersUi';
import { Button, Card, Field, Loading, Note, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { sarIn } from '@/lib/buy-core';
import { CB_KIND, draftOf, mealKey, mealLabel, OTHER, readQuote, type Kind, type Lead, type QuoteDraft, type QuoteOptions, type QuoteProblem } from '@/lib/companysales-core';
import { fmtDate } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import { sar } from '@/lib/me-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

let key = 1;
const next = () => key++;
const blank = (): QuoteDraft => ({ key: next(), item: '', name: '', qty: '', price: '' });
const PROBLEM: Partial<Record<NonNullable<QuoteProblem>, string>> = { twice: 'The same item is listed twice — combine it into one line', price: 'Enter prices like 12.50' };

export default function CompanyQuote() {
  const p = useLocalSearchParams<{ id: string; kind?: string }>();
  const { t, lang, user } = useSession();
  const qc = useQueryClient();
  const today = user?.today ?? riyadhToday(), cfo = user?.role === 'CFO';
  const o = useQuery({ queryKey: ['company', 'options'], queryFn: () => api<QuoteOptions>('GET', '/api/company-sales/options'), gcTime: 0 });
  const lead = useQuery({ queryKey: ['company', 'lead', p.id], queryFn: () => api<Lead>('GET', `/api/company-sales/${p.id}`) });
  const [kind, setKind] = useState<Kind>('MEALS');
  const [wh, setWh] = useState('');
  const [branch, setBranch] = useState('');
  const [day, setDay] = useState('');
  const [until, setUntil] = useState(plusDays(today, 14));
  const [note, setNote] = useState('');
  const [reason, setReason] = useState('');
  const [lines, setLines] = useState<QuoteDraft[]>([blank()]);
  const [started, setStarted] = useState(false);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const from = lead.data?.quotes[0];
  // start from the last quote of the same kind, or empty
  const start = (k: Kind) => {
    const old = from?.kind === k && (k === 'MEALS' || o.data?.warehouses.some((w) => w.id === from.warehouse_id)) ? from : null;
    setKind(k); setWh(String(old?.warehouse_id ?? o.data?.warehouses[0]?.id ?? '')); setBranch(old?.branch_id ? String(old.branch_id) : '');
    setDay(old?.for_date && old.for_date >= today ? old.for_date : ''); setUntil(old && old.valid_until >= today ? old.valid_until : plusDays(today, 14));
    setNote(old?.note ?? ''); setReason(old?.price_reason ?? ''); setLines(old && o.data ? draftOf(old, o.data, next) : [blank()]);
  };
  useEffect(() => {
    if (started || !o.data || !lead.data) return;
    if (!lead.data.can.quote) { router.replace({ pathname: '/company/[id]', params: { id: p.id } }); return; }
    start(p.kind === 'GOODS' || p.kind === 'MEALS' ? p.kind : from?.kind ?? 'MEALS');
    setStarted(true);
  }, [started, o.data, lead.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const goods = (o.data?.goods ?? []).filter((g) => String(g.warehouse_id) === wh), menu = o.data?.menu ?? [];
  const r = readQuote(lines, kind, { menu, goods, vat_rate_bp: o.data?.vat_rate_bp ?? 1500 });
  const release = useLeaveGuard(touched && !busy, 'Leave without saving?', 'The quote you entered is not saved.');
  const mark = <V,>(set: (v: V) => void) => (v: V) => { setTouched(true); set(v); };
  const setLine = (k: number, patch: Partial<QuoteDraft>) => { setTouched(true); setLines((x) => x.map((y) => (y.key === k ? { ...y, ...patch } : y))); };
  const opts = kind === 'GOODS' ? goods.map((g) => ({ value: String(g.id), label: `${g.item_code} ${g.item_name}`, sub: g.item_name_ar ?? undefined }))
    : [{ value: OTHER, label: t('Something else (type it)') }, ...menu.map((m) => ({ value: mealKey(m), label: mealLabel((lang === 'ar' && m.name_ar) || m.name), sub: mealLabel((lang === 'ar' ? m.name : m.name_ar) ?? '') || undefined, group: m.category ?? undefined }))];
  const change = (k: Kind) => {
    if (k === kind) return;
    if (!touched) { start(k); return; }
    Alert.alert(t('Leave without saving?'), t('The quote you entered is not saved.'), [{ text: t('Stay'), style: 'cancel' }, { text: t('Leave'), style: 'destructive', onPress: () => { setTouched(false); start(k); } }]);
  };
  const ready = !r.bad && r.lines.length > 0 && !!until && (!r.special || cfo || !!reason.trim());
  const save = async () => {
    setBusy(true);
    try {
      const d = await api<Lead & { gone?: boolean }>('POST', `/api/company-sales/${p.id}/quotes`, { kind, warehouse_id: kind === 'GOODS' ? wh : null, branch_id: branch || null, for_date: day || null, valid_until: until, note, price_reason: r.special ? reason : null, lines: r.lines });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await qc.invalidateQueries({ queryKey: ['company'] });
      release();
      Alert.alert(t(!d.gone && d.quotes[0].status === 'PRICE_APPROVAL' ? 'Sent to the CFO to approve the price' : 'Quote saved'));
      if (d.gone) router.replace('/company'); else if (router.canGoBack()) router.back(); else router.replace({ pathname: '/company/[id]', params: { id: p.id } });
    } catch (e) { Alert.alert(t('Not saved'), t((e as Error).message)); } finally { setBusy(false); }
  };
  const err = o.error ?? lead.error;
  const dateRow = (label: string, value: string, set: (v: string) => void, required: boolean) => (
    <View style={{ gap: 6 }}>
      <T size="sm" weight="500" color={color.ink2}>{t(label)}{required ? <T color={color.accent}> *</T> : null}{value ? ` · ${fmtDate(value)}` : ''}</T>
      <View style={os.row}><DateTimeField mode="date" value={value || today} min={today} onChange={mark(set)} label={t(label)} />{value && !required ? <Button small kind="plain" label={t('Clear')} onPress={() => mark(set)('')} /> : null}</View>
    </View>
  );
  return (
    <Screen>
      <TopBar title={t(from ? 'New quote' : 'Make a quote')} icon="paper-plane" onBack={() => (router.canGoBack() ? router.back() : router.replace({ pathname: '/company/[id]', params: { id: p.id } }))} />
      {err ? <Failed error={err} retry={() => { void o.refetch(); void lead.refetch(); }} /> : !started || !lead.data ? <Loading /> : (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 30 }]} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
            <T weight="700">{lead.data.company}</T>
            {from && ['PRICE_APPROVAL', 'READY', 'SENT', 'REJECTED'].includes(from.status) ? <Note tone="warn">{`${t('The new quote takes the place of')} ${from.number}.`}</Note> : null}
            <Chips items={(['MEALS', 'GOODS'] as Kind[]).map((k) => [k, t(CB_KIND[k])] as [Kind, string])} value={kind} onChange={change} />
            <Card>
              {kind === 'GOODS' ? <Choose label={t('From')} value={wh} onChange={(v) => { if (v !== wh) { mark(setWh)(v); setLines([blank()]); } }} options={(o.data?.warehouses ?? []).map((w) => ({ value: String(w.id), label: t(w.code.toUpperCase().startsWith('F') ? 'Factory' : 'Warehouse') }))} />
                : <Choose label={t('Branch that cooks (optional)')} value={branch} none={t('Not decided yet')} onChange={mark(setBranch)} options={(o.data?.branches ?? []).map((b) => ({ value: String(b.id), label: b.branch_name }))} />}
              {dateRow('Day of the order (optional)', day, setDay, false)}
              {dateRow('Valid until', until, setUntil, true)}
              <Field label={t('Note for the company (optional)')} value={note} maxLength={500} multiline numberOfLines={3} onChangeText={mark(setNote)} />
            </Card>
            <Card title={t('What is offered')} right={<T size="xs" muted>{t('Prices before VAT')}</T>}>
              {kind === 'GOODS' ? <T size="sm" muted>{t('The stock is not checked here. It is checked when the manager records the sale.')}</T> : null}
              {lines.map((l, k) => {
                const st = r.state[k], why = st?.problem && (st.problem !== 'price' || l.price) ? PROBLEM[st.problem] : undefined, other = kind === 'MEALS' && l.item === OTHER;
                return (
                  <View key={l.key} style={s.line}>
                    <View style={[os.row, { alignItems: 'flex-end' }]}>
                      <View style={{ flex: 1 }}><Choose label={kind === 'GOODS' ? t('Item {n}', { n: k + 1 }) : t('Meal or service')} value={l.item} onChange={(v) => setLine(l.key, { item: v })} options={opts} placeholder={t(kind === 'GOODS' ? 'Choose an item' : 'Choose…')} /></View>
                      {lines.length > 1 ? <Pressable onPress={() => { setTouched(true); setLines((x) => x.filter((y) => y.key !== l.key)); }} hitSlop={8} style={{ paddingBottom: 12 }} accessibilityRole="button" accessibilityLabel={t('Remove')}><Ionicons name="trash-outline" size={20} color={color.ink3} /></Pressable> : null}
                    </View>
                    {other ? <Field label={t('What is sold')} value={l.name} maxLength={150} placeholder={t('For example: delivery, waiters')} onChangeText={(v) => setLine(l.key, { name: v })} /> : null}
                    <View style={[os.row, { alignItems: 'flex-end' }]}>
                      <View style={{ flex: 1 }}><Field label={t('Quantity')} value={l.qty} keyboardType="number-pad" placeholder="0" onChangeText={(v) => setLine(l.key, { qty: v.replace(/[^\d]/g, '') })} /></View>
                      <View style={{ flex: 1 }}><Field label={t('Price SAR')} value={l.price} keyboardType="decimal-pad" placeholder={st?.list != null ? sarIn(st.list) : '0.00'} onChangeText={(v) => setLine(l.key, { price: v })} /></View>
                    </View>
                    {l.item ? <View style={os.row}>
                      <T size="xs" muted style={{ flex: 1 }}>{other ? t('Not on the menu: enter its price') : st?.list == null ? t('No list price') : `${t('List price')}: ${sar(st.list)}`}</T>
                      {st?.amount != null ? <T size="sm" weight="700">{sar(st.amount)}</T> : null}
                    </View> : null}
                    {why ? <T size="xs" color={color.bad}>{t(why)}</T> : null}
                  </View>
                );
              })}
              <Button small kind="plain" icon="add" label={t('Add line')} onPress={() => { setTouched(true); setLines((x) => [...x, blank()]); }} style={{ alignSelf: 'flex-start' }} />
            </Card>
            {r.special ? (
              <Card>
                <Note tone="warn">{t(cfo ? 'A price here is not the list price.' : 'A price here is not the list price, so the CFO has to approve this quote first.')}</Note>
                <Field label={t(cfo ? 'Why this price? (optional)' : 'Why this price?')} value={reason} maxLength={300} onChangeText={mark(setReason)} />
              </Card>
            ) : null}
          </ScrollView>
          <ActionBar summary={r.bad ? <T size="sm" weight="600" color={color.bad}>{t('Complete or remove incomplete lines')}</T>
            : <T size="sm" weight="600">{`${t('Before VAT')} ${sar(r.sub)} · ${t('Total')} ${sar(r.total)}`}</T>}>
            <Button label={t(r.special && !cfo ? 'Send to the CFO' : 'Save quote')} icon="checkmark" onPress={() => { void save(); }} busy={busy} disabled={!ready || busy} style={{ flex: 1 }} />
          </ActionBar>
        </KeyboardAvoidingView>
      )}
    </Screen>
  );
}
const s = StyleSheet.create({ line: { gap: space.xs, paddingBottom: space.md, borderBottomWidth: 1, borderBottomColor: color.line } });
