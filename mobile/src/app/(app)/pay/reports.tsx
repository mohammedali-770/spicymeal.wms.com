// Payment reports, native (the website's #/pay-reports): a week (what fell due, what was paid, what is still to pay and
// overdue), a month next to the month before, and any two periods side by side, grouped as chosen.
import Ionicons from '@expo/vector-icons/Ionicons';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { DateTimeField } from '@/components/DateTimeField';
import { Line } from '@/components/MaintRegUi';
import { Chips, Failed, os } from '@/components/OrdersUi';
import { FiguresCard, GroupCard, OccList, PrFilterBar, PrNav } from '@/components/PayRepUi';
import { Button, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { monthName, nextMonth, prevMonth, sar } from '@/lib/me-core';
import { comparePresets, PR_FIGURES, PR_GROUPS, PR_TABS, type Figures, type Group, type PrFilters, type PrOptions, type Row } from '@/lib/payrep-core';
import { RC_METHOD } from '@/lib/rc-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

type Base = { today: string; options: PrOptions; filters: PrFilters };
type Weekly = Base & { week: { from: string; to: string }; week_start: number; totals: Figures; previous: Figures; due: Row[]; outstanding: Row[]; overdue: Row[]; overdue_h: number;
  settled: { occurrence_id: number; code: string; name: string; payee: string | null; paid_date: string; method: string; reference: string | null; amount_h: number }[];
  by_category: Group[]; by_cost_center: Group[]; unmatched_bank: { count: number; amount_h: number } };
type Monthly = Base & { month: string; previous_month: string; totals: Figures; previous: Figures; by_category: Group[]; by_cost_center: Group[]; by_type: Group[];
  payees: { key: string; payee: string | null; payments: number; paid_h: number; last_paid: string | null; expense_h: number; outstanding_h: number }[] };
type Compare = Base & { a: Figures & { from: string; to: string }; b: Figures & { from: string; to: string }; group: string; rows: Group[]; cc_ids: (number | string)[] };
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const addDays = (d: string, n: number) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);

export default function PayReports() {
  const p = useLocalSearchParams<Record<string, string>>();
  const { t, lang, user } = useSession();
  const [tab, setTab] = useState(PR_TABS.some(([k]) => k === p.tab) ? p.tab : 'weekly');
  const [f, setF] = useState<PrFilters>({ category_id: p.category_id ?? '', cost_center_id: p.cost_center_id ?? '', payee: p.payee ?? '' });
  const [date, setDate] = useState(p.date ?? '');
  const [month, setMonth] = useState(p.month ?? '');
  const pre = comparePresets(user?.today ?? new Date().toISOString().slice(0, 10));
  const [cmp, setCmp] = useState({ a_from: p.a_from ?? pre[0][1], a_to: p.a_to ?? pre[0][2], b_from: p.b_from ?? pre[0][3], b_to: p.b_to ?? pre[0][4], group: p.group ?? 'category' });
  const ccIds = p.cc_ids ?? ''; // a link may name the cost centers to compare, as on the website
  const path = tab === 'weekly' ? `/api/pay/weekly?${new URLSearchParams({ date, ...f })}` : tab === 'monthly' ? `/api/pay/monthly?${new URLSearchParams({ month, ...f })}` : `/api/pay/compare?${new URLSearchParams({ ...cmp, cc_ids: ccIds, ...f })}`;
  const r = useQuery({ queryKey: ['pay', 'reports', path], placeholderData: keepPreviousData, queryFn: () => api<Weekly | Monthly | Compare>('GET', path) });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps -- a payment recorded on a due period shows on return
  const d = r.data;
  const arrows = (label: string, back: () => void, fwd: () => void) => (
    <View style={os.row}>
      <Pressable onPress={back} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('Before')}><Ionicons name={lang === 'ar' ? 'chevron-forward' : 'chevron-back'} size={22} color={color.ink2} /></Pressable>
      <T weight="700" style={{ flex: 1, textAlign: 'center' }}>{label}</T>
      <Pressable onPress={fwd} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('After')}><Ionicons name={lang === 'ar' ? 'chevron-back' : 'chevron-forward'} size={22} color={color.ink2} /></Pressable>
    </View>
  );
  const body = () => {
    if (!d) return null;
    if (tab === 'weekly' && 'week' in d) {
      const w = d.week;
      return (
        <>
          {arrows(`${t('Week')} ${fmtDate(w.from)} – ${fmtDate(w.to)}`, () => setDate(addDays(w.from, -7)), () => setDate(addDays(w.from, 7)))}
          <FiguresCard rows={PR_FIGURES} a={d.totals} b={d.previous} labels={[t('This week'), t('The week before')]} />
          <Card title={`${t('Falling due this week')} · ${d.due.length}`} bodyStyle={{ paddingVertical: d.due.length ? 0 : undefined }}><OccList rows={d.due} empty="Nothing falls due this week." /></Card>
          <Card title={`${t('Paid this week')} · ${d.settled.length}`} bodyStyle={{ paddingVertical: d.settled.length ? 0 : undefined }}>
            {d.settled.length ? d.settled.map((x, i) => (
              <Line key={i} onPress={() => router.push({ pathname: '/pay/due/[id]', params: { id: String(x.occurrence_id) } })} title={x.name}
                sub={[`${x.code} · ${fmtDate(x.paid_date)} · ${t(RC_METHOD[x.method] ?? x.method)}`, [x.payee, x.reference].filter(Boolean).join(' · ')].filter(Boolean).join('\n')} right={<T weight="700">{sar(x.amount_h)}</T>} />
            )) : <T size="sm" muted>{t('No payment was recorded in this week.')}</T>}
          </Card>
          <Card title={`${t('Due this week, still to pay')} · ${d.outstanding.length}`} bodyStyle={{ paddingVertical: d.outstanding.length ? 0 : undefined }}><OccList rows={d.outstanding} k="still_h" empty="Nothing. Everything due this week is paid." /></Card>
          <Card title={`${t('Overdue at the end of the week')} · ${d.overdue.length} · SAR ${sar(d.overdue_h)}`} bodyStyle={{ paddingVertical: d.overdue.length ? 0 : undefined }}><OccList rows={d.overdue} k="still_h" empty="Nothing is overdue." /></Card>
          <GroupCard title="By category" rows={d.by_category} dim="category" />
          <GroupCard title="By cost center" rows={d.by_cost_center} dim="cc" />
          <Card bodyStyle={{ gap: space.sm }}>
            <T weight="700">{t('Bank lines of this week still to match')}</T>
            <T size="sm" muted>{`${d.unmatched_bank.count} · SAR ${sar(d.unmatched_bank.amount_h)}`}</T>
            <Button small kind="plain" icon="business-outline" label={t('Bank Statement')} onPress={() => router.push({ pathname: '/bank', params: { view: 'TO_MATCH', from: w.from, to: w.to } })} />
          </Card>
          <T size="xs" muted>{`${t('The week runs from')} ${t(DAYS[d.week_start])}. ${t('The administrator can change the first day in Settings.')}`}</T>
        </>
      );
    }
    if (tab === 'monthly' && 'previous_month' in d) {
      const lab = 'The month before';
      return (
        <>
          {arrows(monthName(d.month, lang), () => setMonth(prevMonth(d.month)), () => setMonth(nextMonth(d.month)))}
          <FiguresCard rows={PR_FIGURES} a={d.totals} b={d.previous} labels={[monthName(d.month, lang), monthName(d.previous_month, lang)]} />
          {d.totals.estimates ? <Note tone="warn">{t('{n} due period(s) of this month still show an estimate, because the invoice is not recorded yet.', { n: d.totals.estimates })}</Note> : null}
          <GroupCard title="By category" rows={d.by_category} dim="category" compare before={lab} />
          <GroupCard title="By cost center" rows={d.by_cost_center} dim="cc" compare before={lab} />
          <GroupCard title="Fixed and variable" rows={d.by_type} dim="type" compare before={lab} />
          <Card title={t('Who was paid')} bodyStyle={{ paddingVertical: d.payees.length ? 0 : undefined }}>
            {d.payees.length ? d.payees.map((x) => (
              <Line key={x.key} title={x.payee ?? ''} sub={`${t('Expense of the month (SAR)')}: ${sar(x.expense_h)} · ${t('Payments')}: ${x.payments}${x.last_paid ? ` · ${t('Last payment')} ${fmtDate(x.last_paid)}` : ''}\n${t('Still to pay (SAR)')}: ${sar(x.outstanding_h)}`}
                right={<T weight="700">{sar(x.paid_h)}</T>} />
            )) : <T size="sm" muted>{t('Nothing in this month.')}</T>}
          </Card>
        </>
      );
    }
    if (tab === 'compare' && 'a' in d) {
      const title = { category: 'By category', cc: 'By cost center', payee: 'By who is paid', type: 'Fixed and variable' }[d.group] ?? 'By category';
      return (
        <>
          <FiguresCard rows={PR_FIGURES} a={d.a} b={d.b} labels={[`${fmtDate(d.a.from)} – ${fmtDate(d.a.to)}`, `${fmtDate(d.b.from)} – ${fmtDate(d.b.to)}`]} />
          <GroupCard title={title} rows={d.rows} dim={d.group} compare before="Compared with" />
        </>
      );
    }
    return <Loading />;
  };
  return (
    <Screen>
      <TopBar title={t('Payment Reports')} icon="bar-chart" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Payment Reports')} sub={t(tab === 'compare' ? 'Two periods side by side' : 'Recurring payments')} icon="bar-chart" />
        <PrNav except="/pay/reports" />
        <Chips items={PR_TABS.map(([k, l]) => [k, t(l)] as [string, string])} value={tab} onChange={setTab} />
        {tab === 'compare' ? (
          <Card bodyStyle={{ gap: space.sm }}>
            <View style={[os.row, { flexWrap: 'wrap' }]}>
              {pre.map(([l, af, at, bf, bt]) => <Button key={l} small kind="plain" label={t(l)} onPress={() => setCmp((c) => ({ ...c, a_from: af, a_to: at, b_from: bf, b_to: bt }))} />)}
            </View>
            <View style={[os.row, { flexWrap: 'wrap' }]}>
              <T size="sm" color={color.ink2}>{t('First period')}</T>
              <DateTimeField mode="date" label={t('First period from')} value={cmp.a_from} onChange={(v) => v && setCmp((c) => ({ ...c, a_from: v }))} />
              <DateTimeField mode="date" label={t('First period to')} value={cmp.a_to} onChange={(v) => v && setCmp((c) => ({ ...c, a_to: v }))} />
            </View>
            <View style={[os.row, { flexWrap: 'wrap' }]}>
              <T size="sm" color={color.ink2}>{t('Compared with')}</T>
              <DateTimeField mode="date" label={t('Compared with, from')} value={cmp.b_from} onChange={(v) => v && setCmp((c) => ({ ...c, b_from: v }))} />
              <DateTimeField mode="date" label={t('Compared with, to')} value={cmp.b_to} onChange={(v) => v && setCmp((c) => ({ ...c, b_to: v }))} />
            </View>
            <T size="sm" color={color.ink2}>{t('Group by')}</T>
            <Chips items={PR_GROUPS.map(([k, l]) => [k, t(l)] as [string, string])} value={cmp.group} onChange={(g) => setCmp((c) => ({ ...c, group: g }))} />
          </Card>
        ) : null}
        {d ? <PrFilterBar options={d.options} value={f} onChange={setF} /> : null}
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : body()}
        <View style={{ height: space.xl }} />
      </ScrollView>
    </Screen>
  );
}
