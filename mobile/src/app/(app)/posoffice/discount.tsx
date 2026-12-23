// One POS discount (the website's discount window on #/pos?tab=discounts): names, percent or fixed amount (SAR, VAT
// included), minimum order, the days it is valid, whether the tills offer it, and its branches (none = every branch).
// Without an id this makes a new discount.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { DateTimeField } from '@/components/DateTimeField';
import { useLeaveGuard } from '@/components/LeaveGuard';
import { Chips, Failed, os } from '@/components/OrdersUi';
import { Toggle } from '@/components/StockUi';
import { Button, Card, Field, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { discountBody, discountForm, discountProblem, type DiscountForm, type PosDiscountsPage } from '@/lib/posoffice2-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function PosDiscountEdit() {
  const { t } = useSession();
  const qc = useQueryClient();
  const p = useLocalSearchParams<{ id?: string }>();
  const id = p.id ? Number(p.id) : null;
  const r = useQuery({ queryKey: ['posoffice', 'discounts'], queryFn: () => api<PosDiscountsPage>('GET', '/api/pos/discounts') });
  const disc = id ? r.data?.discounts.find((x) => x.id === id) ?? null : null;
  const [start, setStart] = useState<DiscountForm | null>(null);
  const [f, setF] = useState<DiscountForm | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (r.data && !start) { const x = discountForm(disc); setStart(x); setF(x); } }, [r.data, start, disc]);
  const dirty = !!f && !!start && JSON.stringify(f) !== JSON.stringify(start);
  const release = useLeaveGuard(dirty, t('Leave without saving?'), t('Your changes are not saved yet.'));
  const back = () => (router.canGoBack() ? router.back() : router.replace('/posoffice/discounts'));
  const save = async () => {
    if (!f) return;
    const bad = discountProblem(f);
    if (bad) { Alert.alert(t(bad)); return; }
    setBusy(true);
    try {
      await api(id ? 'PUT' : 'POST', id ? `/api/pos/discounts/${id}` : '/api/pos/discounts', discountBody(f));
      await qc.invalidateQueries({ queryKey: ['posoffice', 'discounts'] });
      release(); Alert.alert(t('Saved')); back();
    } catch (e) { Alert.alert(t('Not sent'), t((e as Error).message)); } finally { setBusy(false); }
  };
  const title = id ? t('Edit discount') : t('Add a discount');
  return (
    <Screen>
      <TopBar title={title} icon="pricetag-outline" onBack={back} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled">
          <PageHead title={title} icon="pricetag-outline" />
          {r.isPending || (r.data && !f) ? <Loading /> : r.isError || !f || (id && !disc) ? <Failed error={r.error ?? new Error(t('Not found'))} retry={() => { void r.refetch(); }} /> : <>
            <Card bodyStyle={{ gap: space.md }}>
              <Field label={t('Name (English)')} required value={f.name_en} onChangeText={(v) => setF({ ...f, name_en: v })} maxLength={80} />
              <Field label={t('Name (Arabic)')} value={f.name_ar} onChangeText={(v) => setF({ ...f, name_ar: v })} maxLength={80} style={{ writingDirection: 'rtl', textAlign: 'right' }} />
              <T size="sm" weight="500" color={color.ink2}>{t('Kind')}</T>
              <Chips<DiscountForm['kind']> items={[['PERCENT', t('Percent of the order')], ['AMOUNT', t('Fixed amount (SAR, VAT included)')]]} value={f.kind} onChange={(k) => setF({ ...f, kind: k })} />
              <Field label={f.kind === 'PERCENT' ? t('Percent') : t('Amount (SAR)')} required value={f.value} onChangeText={(v) => setF({ ...f, value: v })} keyboardType="decimal-pad" maxLength={10} placeholder={f.kind === 'PERCENT' ? '10' : '5.00'} />
              <Field label={t('Minimum order (SAR, VAT included)')} value={f.min_spend} onChangeText={(v) => setF({ ...f, min_spend: v })} keyboardType="decimal-pad" maxLength={10} />
              <View style={[os.row, { flexWrap: 'wrap' }]}>
                <View style={[os.row, { gap: 6 }]}><T size="sm" color={color.ink2}>{t('Valid from')}</T><DateTimeField mode="date" label={t('Valid from')} value={f.valid_from} onChange={(v) => setF({ ...f, valid_from: v })} /></View>
                <View style={[os.row, { gap: 6 }]}><T size="sm" color={color.ink2}>{t('Valid until')}</T><DateTimeField mode="date" label={t('Valid until')} value={f.valid_to} onChange={(v) => setF({ ...f, valid_to: v })} /></View>
              </View>
              {f.valid_from || f.valid_to ? <Button small kind="plain" icon="close" label={t('Clear the dates')} onPress={() => setF({ ...f, valid_from: '', valid_to: '' })} /> : null}
              <Toggle label={t('Offered on the tills')} on={f.active} onChange={(on) => setF({ ...f, active: on })} />
            </Card>
            <Card title={t('Branches')} bodyStyle={{ gap: space.sm }}>
              <T size="xs" muted>{t('None ticked = every branch.')}</T>
              {(r.data?.branches ?? []).map((b) => {
                const on = f.branch_ids.includes(b.id);
                return (
                  <Pressable key={b.id} onPress={() => setF({ ...f, branch_ids: on ? f.branch_ids.filter((x) => x !== b.id) : [...f.branch_ids, b.id] })}
                    accessibilityRole="checkbox" accessibilityState={{ checked: on }} style={[os.row, { paddingVertical: 6, gap: space.sm }]}>
                    <Ionicons name={on ? 'checkbox' : 'square-outline'} size={22} color={on ? color.accent : color.ink3} />
                    <T weight="600" style={{ flex: 1 }}>{b.branch_name}</T>
                  </Pressable>
                );
              })}
            </Card>
            <Button icon="checkmark" label={t('Save')} onPress={() => { void save(); }} busy={busy} disabled={!f.name_en.trim() || !dirty} />
          </>}
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}
