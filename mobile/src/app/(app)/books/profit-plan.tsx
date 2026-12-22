// Profit Plan, native (the website's #/profit-plan): budget against actual by account for a year, for the whole
// company or one branch. Each account shows its months (actual, budget, and how far from it, green when better than
// planned). The CFO sets an account's twelve monthly budgets in a sheet.
import Ionicons from '@expo/vector-icons/Ionicons';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { ResultsNav, SalesNote, ShareCsv } from '@/components/BooksUi';
import { Choose } from '@/components/Choose';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { Button, Card, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { accLabel, accName, amt, csvOf, planGap, sarNum, type Options, type Plan, type PlanRow } from '@/lib/books-core';
import { sarIn } from '@/lib/buy-core';
import { riyadhToday } from '@/lib/inbox-core';
import { monthName, sar } from '@/lib/me-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function ProfitPlanScreen() {
  const p = useLocalSearchParams<{ year?: string; branch_id?: string }>();
  const { t, lang, user } = useSession();
  const today = user?.today ?? riyadhToday();
  const [year, setYear] = useState(Number(p.year) || Number(today.slice(0, 4)));
  const [branch, setBranch] = useState(p.branch_id ?? '');
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const qs = new URLSearchParams({ year: String(year), branch_id: branch, all: '1' }).toString();
  const r = useQuery({ queryKey: ['books', 'plan', qs], placeholderData: keepPreviousData, queryFn: () => api<Plan>('GET', `/api/gl/budgets?${qs}`) });
  const o = useQuery({ queryKey: ['books', 'options'], queryFn: () => api<Options>('GET', '/api/gl/options') });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const d = r.data;
  const nowM = today.slice(0, 7);
  // the plan shows accounts with a budget or something booked; the CFO can set a budget on any income or expense account
  const shown = d ? d.rows.filter((x) => x.budget.some((v) => v != null) || x.actual.some((v) => v)) : [];
  const setBudget = (x: PlanRow | null) => {
    if (!d || r.isPlaceholderData) return; // the plan on screen is still the last year or branch: wait for the chosen one
    setSheet({
      title: t('Set the budget'), ok: t('Save the budget'), done: 'Budget saved',
      intro: t('Enter the budget for each month (SAR, before VAT). Leave a month empty for no budget. Only the CFO sets the profit plan.'),
      fields: [
        ...(x ? [] : [{ name: 'account_id', label: t('Account'), kind: 'choose' as const, required: true, options: d.rows.map((y) => ({ value: String(y.account_id), label: accLabel(y, lang) })) }]),
        ...d.months.map((m, i) => ({ name: `m${i}`, label: monthName(m, lang), kind: 'decimal' as const, value: x && x.budget[i] != null ? sarIn(x.budget[i]) : '', placeholder: '0.00' })),
      ],
      save: async (v) => {
        await api('PUT', '/api/gl/budgets', { year, branch_id: branch || null, rows: [{ account_id: x ? x.account_id : v.account_id, months: d.months.map((_, i) => (v[`m${i}`] ?? '').trim()) }] });
      },
    });
  };
  const csv = () => (d ? csvOf([t('Code'), t('Account'), ...d.months.flatMap((m) => [`${m} ${t('Actual')}`, `${m} ${t('Budget')}`]), t('Year'), t('Budget')],
    shown.map((x) => [x.code, accName(x, lang), ...d.months.flatMap((_, i) => [sarNum(x.actual[i]), x.budget[i] == null ? '' : sarNum(x.budget[i])]), sarNum(x.actual_total_h), sarNum(x.budget_total_h)])) : '');
  return (
    <Screen>
      <TopBar title={t('Profit Plan')} icon="calendar" onBack={() => (router.canGoBack() ? router.back() : router.replace('/books'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Profit Plan')} sub={`${t('Budget against actual, by account')} · ${year}`} icon="calendar" />
        <ResultsNav except="/books/profit-plan" />
        <View style={[os.row, { flexWrap: 'wrap' }]}>
          {d?.can_edit && !r.isPlaceholderData ? <Button small icon="create-outline" label={t('Set the budget')} onPress={() => setBudget(null)} /> : null}
          {shown.length ? <ShareCsv name={`profit-plan-${year}`} make={csv} /> : null}
        </View>
        <View style={os.row}>
          <Pressable onPress={() => setYear(year - 1)} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('Before')}><Ionicons name={lang === 'ar' ? 'chevron-forward' : 'chevron-back'} size={22} color={color.ink2} /></Pressable>
          <T weight="700" style={{ flex: 1, textAlign: 'center' }}>{String(year)}</T>
          <Pressable onPress={() => setYear(year + 1)} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('After')}><Ionicons name={lang === 'ar' ? 'chevron-back' : 'chevron-forward'} size={22} color={color.ink2} /></Pressable>
        </View>
        <Choose label={t('Branch')} value={branch} onChange={setBranch} options={[{ value: '', label: t('The whole company') }, ...(o.data?.branches ?? []).map((b) => ({ value: String(b.id), label: b.branch_name }))]} />
        <SalesNote on={false} />
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : d ? (shown.length ? shown.map((x) => {
          const inc = x.type === 'INCOME';
          const yGap = planGap(x.budget_total_h || null, x.actual_total_h, inc);
          return (
            <Card key={x.account_id} title={accLabel(x, lang)} right={d.can_edit && !r.isPlaceholderData ? <Button small kind="plain" icon="create-outline" label={t('Budget')} onPress={() => setBudget(x)} /> : null} bodyStyle={{ gap: space.xs }}>
              {d.months.map((m, i) => {
                if (m > nowM && x.budget[i] == null) return null;
                if (!x.actual[i] && x.budget[i] == null) return null;
                const g = m <= nowM ? planGap(x.budget[i], x.actual[i], inc) : null;
                return (
                  <View key={m} style={[os.row, { paddingVertical: 4 }]}>
                    <T size="sm" style={{ flex: 1 }}>{monthName(m, lang)}</T>
                    <View style={{ alignItems: 'flex-end' }}>
                      {m <= nowM ? <T size="sm" weight="600">{amt(x.actual[i])}</T> : null}
                      {x.budget[i] != null ? <T size="xs" muted>{`${t('Budget')} ${sar(x.budget[i])}`}</T> : null}
                      {g ? <T size="xs" weight="600" color={g.better ? color.ok : color.bad}>{`${g.h < 0 ? '−' : '+'}${sar(Math.abs(g.h))}`}</T> : null}
                    </View>
                  </View>
                );
              })}
              <View style={[os.row, { borderTopWidth: 1, borderTopColor: color.line, paddingTop: 6 }]}>
                <T weight="700" style={{ flex: 1 }}>{t('Year')}</T>
                <View style={{ alignItems: 'flex-end' }}>
                  <T weight="700">{amt(x.actual_total_h)}</T>
                  {x.budget_total_h ? <T size="xs" muted>{`${t('Budget')} ${sar(x.budget_total_h)}`}</T> : null}
                  {yGap ? <T size="xs" weight="600" color={yGap.better ? color.ok : color.bad}>{`${yGap.h < 0 ? '−' : '+'}${sar(Math.abs(yGap.h))}`}</T> : null}
                </View>
              </View>
            </Card>
          );
        }) : <Empty icon="calendar-outline" text={t('Nothing booked this year yet.')} />) : null}
        <T size="xs" muted>{t('In each month: the actual amount, then the budget in grey, then how far it is from the budget (green is better than planned).')}</T>
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void r.refetch(); Alert.alert(t(msg)); }} />
    </Screen>
  );
}
