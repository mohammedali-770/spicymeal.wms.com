// Recurring payments, native (the website's #/recurring): rent, salaries, bills, government fees and every other
// payment that repeats. Accounts add them (the CFO approves), the CFO and the administrator read them.
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { Line } from '@/components/MaintRegUi';
import { Chips, Empty, Failed, os } from '@/components/OrdersUi';
import { SearchBox, Stat, Stats } from '@/components/StockUi';
import { Badge, Button, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { sar } from '@/lib/me-core';
import { catText, freqText, RC_TABS, rcState, rcType, type Cat, type RcList } from '@/lib/rc-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function Recurring() {
  const p = useLocalSearchParams<{ status?: string; category_id?: string }>();
  const { t, lang, user } = useSession();
  const [status, setStatus] = useState(p.status ?? 'active');
  const [cat, setCat] = useState(p.category_id ?? '');
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  useEffect(() => { const h = setTimeout(() => setSearch(q.trim()), 350); return () => clearTimeout(h); }, [q]);
  const cats = useQuery({ queryKey: ['rc', 'cats'], queryFn: () => api<{ categories: Cat[] }>('GET', '/api/expense-categories') });
  const r = useQuery({
    queryKey: ['rc', 'list', status, cat, search], placeholderData: keepPreviousData,
    queryFn: () => api<RcList>('GET', `/api/recurring?status=${status}&category_id=${cat}&search=${encodeURIComponent(search)}`),
  });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const s = r.data?.summary;
  return (
    <Screen>
      <TopBar title={t('Recurring Payments')} icon="repeat" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Recurring Payments')} sub={t('Rent, salaries, bills, government fees and every other payment that repeats')} icon="repeat" />
        {r.data?.can_edit ? <Button icon="add" label={t('Add recurring payment')} onPress={() => router.push('/pay/recurring-form')} /> : null}
        {s ? (
          <>
            <Stats>
              <Stat value={String(s.active)} label={t('Active recurring payments')} />
              <Stat value={sar(s.monthly_h)} label={t('Expected each month (SAR)')} />
              <Stat value={sar(s.annual_h)} label={t('Expected each year (SAR)')} />
              <Stat value={String(s.cost_centers)} label={t('Active cost centers')} />
            </Stats>
            {s.waiting || s.not_approved ? (
              <Note tone={s.waiting ? 'warn' : 'info'}>{[s.waiting ? t('{n} new recurring payment(s) waiting for the CFO’s approval.', { n: s.waiting }) : '', s.not_approved ? t('{n} not approved.', { n: s.not_approved }) : '', t('They are not counted until approved.')].filter(Boolean).join(' ')}</Note>
            ) : null}
            {s.cost_centers ? null : <Note tone="warn">{t('No cost centers yet. They are imported from your Excel file by the administrator.')}</Note>}
            {s.variable ? <T size="xs" muted>{t('{n} variable payment(s): their expected amount is only an estimate until each period’s bill is entered.', { n: s.variable })}</T> : null}
          </>
        ) : null}
        <Chips items={RC_TABS.map(([v, l]) => [v, t(l)] as [string, string])} value={status} onChange={setStatus} />
        <Choose label={t('Category')} value={cat} onChange={setCat} placeholder={t('All')}
          options={[{ value: '', label: t('All') }, ...(cats.data?.categories ?? []).map((c) => ({ value: String(c.id), label: catText(c.name_en, c.name_ar, lang) }))]} />
        <SearchBox value={q} onChange={setQ} placeholder={t('Name, code or who is paid')} />
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : r.data.rows.length ? r.data.rows.map((d) => {
          const [w, tone] = rcState(d);
          return (
            <Line key={d.id} onPress={() => router.push({ pathname: '/pay/recurring/[id]', params: { id: String(d.id) } })}
              title={<>{d.name}  <T size="xs" muted>{d.code}</T></>}
              sub={[
                d.payee,
                [catText(d.category_en, d.category_ar, lang), catText(d.subcategory_en, d.subcategory_ar, lang), d.cc_code ? `${d.cc_code} · ${d.cc_name ?? ''}` : ''].filter(Boolean).join(' · '),
                `${freqText(d, t)} · ${t(rcType(d.payment_type))}`,
                [d.next_due ? `${t('Next due')} ${fmtDate(d.next_due)}` : '', d.overdue ? t('{n} overdue', { n: d.overdue }) : '', d.last_paid ? `${t('Last paid')} ${fmtDate(d.last_paid)}` : ''].filter(Boolean).join(' · '),
              ].filter(Boolean).join('\n')}
              right={<>
                <T weight="700" color={d.overdue ? color.bad : undefined}>{sar(d.expected_amount_h)}</T>
                {d.active && !d.approval ? null : <Badge label={t(w)} tone={tone} />}
              </>} />
          );
        }) : <Empty icon="repeat-outline" text={t(status === 'active' && !search && !cat ? 'No recurring payments yet.' : 'Nothing matches.')} />}
        {user?.role === 'ACCOUNTANT' || user?.role === 'CFO' || user?.role === 'ADMIN' ? (
          <View style={[os.row, { flexWrap: 'wrap' }]}>
            <Button small kind="plain" icon="calendar-outline" label={t('Due Payments')} onPress={() => router.push('/pay/due')} />
            <Button small kind="plain" icon="git-pull-request-outline" label={t('Change Requests')} onPress={() => router.push('/pay/changes')} />
          </View>
        ) : null}
        <View style={{ height: space.xl }} />
      </ScrollView>
    </Screen>
  );
}
