// Salary advances, native (the website's HrAdvances): approved advances, paid out and repaid from payroll. HR or
// accounts record the payout; HR can pause a month's repayment.
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Line } from '@/components/MaintRegUi';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { withPaySource } from '@/components/PaySource';
import { Badge, Button, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { isHrM, nextMonths, type Advance } from '@/lib/hr-core';
import { monthName, sar, prevMonth } from '@/lib/me-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function HrAdvances() {
  const { t, lang, user } = useSession();
  const r = useQuery({ queryKey: ['hr', 'advances'], queryFn: () => api<{ advances: Advance[] }>('GET', '/api/hr/advances') });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const canPay = ['HR_MANAGER', 'ACCOUNTANT'].includes(user?.role ?? '');
  const pay = (a: Advance) => withPaySource(t, ['BANK', 'CASH'], setSheet, (from) => ({
    title: t('Advance paid out'), ok: t('Save'), done: 'Saved',
    fields: [
      { name: 'paid_date', label: t('Date paid'), kind: 'date', required: true, value: user?.today },
      { name: 'method', label: t('How'), kind: 'choose', value: 'BANK', options: [{ value: 'BANK', label: t('Bank transfer') }, { value: 'CASH', label: t('Cash') }] },
      ...from,
    ],
    save: async (v) => { await api('POST', `/api/hr/advances/${a.id}/pay`, v); },
  }));
  const pause = (a: Advance) => setSheet({
    title: t('Pause repayment for a month'), ok: t('Save'), done: 'Saved',
    fields: [
      { name: 'month', label: t('Month'), kind: 'choose', required: true, options: [prevMonth((user?.today ?? '').slice(0, 7)), ...nextMonths(user?.today ?? '')].map((m) => ({ value: m, label: monthName(m, lang) })) },
      { name: 'reason', label: t('Reason'), kind: 'long', required: true },
    ],
    save: async (v) => { await api('POST', `/api/hr/advances/${a.id}/pause`, v); },
  });
  return (
    <Screen>
      <TopBar title={t('Salary advances')} icon="wallet" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Salary advances')} sub={t('Approved advances, paid out and repaid from payroll')} icon="wallet" />
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : r.data.advances.length ? r.data.advances.map((a) => (
          <View key={a.id} style={{ gap: 6 }}>
            <Line title={<>{a.name}  <T size="xs" muted>{a.staff_no} · #{a.id}</T></>}
              sub={`${t('Amount')} ${sar(a.amount_h)} · ${t('{n} months', { n: a.months })} · ${t('Repaid')} ${sar(a.repaid_h)}${a.pauses.length ? ` · ${t('Paused')}: ${a.pauses.map((p) => monthName(p.month, lang)).join(', ')}` : ''}`}
              right={<>
                <T weight="700">{t('Left')} {sar(a.left_h)}</T>
                {a.paid_date ? <T size="xs" muted>{t('Paid out')} {fmtDate(a.paid_date)}</T> : <Badge label={t('To pay out')} tone="warn" />}
              </>} />
            {(!a.paid_date && canPay) || (a.paid_date && a.left_h > 0 && isHrM(user?.role)) ? (
              <View style={[os.row, { justifyContent: 'flex-end' }]}>
                {!a.paid_date && canPay ? <Button small label={t('Paid out')} onPress={() => pay(a)} /> : null}
                {a.paid_date && a.left_h > 0 && isHrM(user?.role) ? <Button small kind="plain" label={t('Pause a month')} onPress={() => pause(a)} /> : null}
              </View>
            ) : null}
          </View>
        )) : <Empty icon="wallet-outline" text={t('No advances.')} />}
        <View style={{ height: space.xl }} />
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void r.refetch(); Alert.alert(t(msg)); }} />
    </Screen>
  );
}
