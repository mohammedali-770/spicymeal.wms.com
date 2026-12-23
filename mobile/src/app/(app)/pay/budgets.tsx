// Budgets, native (the website's #/budgets): spending against the monthly budget, before VAT, for each area. The CFO
// sets the budgets; a budget stays the same in later months until it is changed.
import Ionicons from '@expo/vector-icons/Ionicons';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { useLeaveGuard } from '@/components/LeaveGuard';
import { Failed, os } from '@/components/OrdersUi';
import { Button, Card, Field, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { sarIn } from '@/lib/buy-core';
import { monthName, nextMonth, prevMonth, sar } from '@/lib/me-core';
import { budgetBar, type Budgets } from '@/lib/setup-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

const BAR = { ok: color.ok, gold: color.gold, bad: color.bad } as Record<string, string>;

export default function BudgetsScreen() {
  const p = useLocalSearchParams<{ month?: string }>();
  const { t, lang } = useSession();
  const [month, setMonth] = useState(p.month ?? '');
  const r = useQuery({ queryKey: ['budgets', month], placeholderData: keepPreviousData, queryFn: () => api<Budgets>('GET', `/api/finance/budgets?month=${month}`) });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const b = r.data, m = b?.month ?? month;
  const [vals, setVals] = useState<Record<string, string>>({});
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  // fresh figures from a refresh never overwrite budgets being typed; a saved or changed month starts clean
  useEffect(() => { if (b && !dirty) setVals(Object.fromEntries(b.areas.map((a) => [a.area, sarIn(a.budget_h)]))); }, [b]); // eslint-disable-line react-hooks/exhaustive-deps
  const release = useLeaveGuard(dirty && !busy, 'Leave without saving?', 'Your changes are not saved.');
  const save = () => {
    if (!b) return;
    setBusy(true);
    api('PUT', '/api/finance/budgets', { month: b.month, lines: b.areas.map((a) => ({ area: a.area, amount: (vals[a.area] ?? '').trim() })) })
      .then(() => { release(); setDirty(false); Alert.alert(t('Budgets saved')); void r.refetch(); })
      .catch((e: Error) => Alert.alert(t('Not saved'), t(e.message))).finally(() => setBusy(false));
  };
  const go = (to: string) => { if (dirty) { Alert.alert(t('Save your changes first')); return; } setMonth(to); };
  return (
    <Screen>
      <TopBar title={t('Budgets')} icon="pie-chart" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: b?.can_edit ? 120 : space.xl }]} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Budgets')} sub={`${m ? monthName(m, lang) : ''} · ${t('spending against the monthly budget, before VAT')}`} icon="pie-chart" />
        {m ? (
          <View style={os.row}>
            <Pressable onPress={() => go(prevMonth(m))} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('Previous month')}>
              <Ionicons name={lang === 'ar' ? 'chevron-forward' : 'chevron-back'} size={22} color={color.ink2} />
            </Pressable>
            <T weight="700" style={{ flex: 1, textAlign: 'center' }}>{monthName(m, lang)}</T>
            <Pressable onPress={() => go(nextMonth(m))} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('Next month')}>
              <Ionicons name={lang === 'ar' ? 'chevron-back' : 'chevron-forward'} size={22} color={color.ink2} />
            </Pressable>
          </View>
        ) : null}
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : (
          <>
            {b!.areas.some((a) => a.over) ? <Note tone="bad">{`${t('Over budget:')} ${b!.areas.filter((a) => a.over).map((a) => t(a.label)).join(', ')}`}</Note> : null}
            {b!.areas.map((a) => {
              const bar = budgetBar(a);
              return (
                <Card key={a.area} title={t(a.label)} edge={a.over ? color.bad : undefined} bodyStyle={{ gap: space.sm }}>
                  {a.carried_from ? <T size="xs" muted>{t('Same as {month}', { month: monthName(a.carried_from, lang) })}</T> : null}
                  {a.unpriced ? <T size="xs" muted>{t('{n} delivery line(s) without a price are not counted', { n: a.unpriced })}</T> : null}
                  {b!.can_edit ? (
                    <Field label={t('Budget SAR')} value={vals[a.area] ?? ''} placeholder={t('No budget')} keyboardType="decimal-pad" onChangeText={(v) => { setDirty(true); setVals((o) => ({ ...o, [a.area]: v })); }} />
                  ) : <View style={os.line}><T muted style={{ flex: 1 }}>{t('Budget SAR')}</T><T>{a.budget_h == null ? t('No budget') : sar(a.budget_h)}</T></View>}
                  <View style={os.line}><T muted style={{ flex: 1 }}>{t('Spent')}</T><T>{sar(a.spent_h)}</T></View>
                  {b!.current ? <View style={os.line}><T muted style={{ flex: 1 }}>{t('On order')}</T><T>{a.on_order_h ? sar(a.on_order_h) : '—'}</T></View> : null}
                  <View style={os.line}><T muted style={{ flex: 1 }}>{t('Left')}</T><T weight="700" color={a.remaining_h != null && a.remaining_h < 0 ? color.bad : undefined}>{a.remaining_h == null ? '—' : sar(a.remaining_h)}</T></View>
                  {bar ? (
                    <View style={[os.row, { alignItems: 'center' }]}>
                      <View style={{ flex: 1, height: 8, borderRadius: 4, backgroundColor: color.line, overflow: 'hidden' }}><View style={{ width: `${bar.width}%`, height: 8, backgroundColor: BAR[bar.tone] }} /></View>
                      <T size="sm" color={a.over ? color.bad : color.ink2}>{a.used_pct}%</T>
                    </View>
                  ) : null}
                </Card>
              );
            })}
            <Card>
              <View style={os.line}><T weight="700" style={{ flex: 1 }}>{t('Total')} · {t('Budget SAR')}</T><T weight="700">{sar(b!.totals.budget_h)}</T></View>
              <View style={os.line}><T style={{ flex: 1 }}>{t('Spent')}</T><T>{sar(b!.totals.spent_h)}</T></View>
              {b!.current ? <View style={os.line}><T style={{ flex: 1 }}>{t('On order')}</T><T>{sar(b!.totals.on_order_h)}</T></View> : null}
            </Card>
            <T size="xs" muted>{`${t('Spent = priced deliveries received in the month, and maintenance jobs finished in it. On order = what approved purchase orders still have to deliver.')}${b!.can_edit ? `\n${t('A budget stays the same in later months until you change it. Leave empty for no budget.')}` : ` ${t('Budgets are set by the CFO.')}`}`}</T>
          </>
        )}
      </ScrollView>
      {b?.can_edit ? (
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: space.lg, backgroundColor: color.panel, borderTopWidth: 1, borderColor: color.line }}>
          <Button icon="checkmark" label={t('Save budgets')} busy={busy} disabled={!dirty} onPress={save} />
        </View>
      ) : null}
    </Screen>
  );
}
