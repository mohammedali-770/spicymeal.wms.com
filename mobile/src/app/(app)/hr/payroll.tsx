// Payroll, native (the website's HrPayroll): every month's payroll with its totals and status. HR makes a new one once
// the month's attendance is closed; HR sends it to the CFO, who approves it.
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Line } from '@/components/MaintRegUi';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { Badge, Button, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { isHrM, payMonths, type PayrunRow } from '@/lib/hr-core';
import { hrStatus, monthName, prevMonth, sar } from '@/lib/me-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function HrPayroll() {
  const { t, lang, user } = useSession();
  const r = useQuery({ queryKey: ['hr', 'payroll'], queryFn: () => api<{ runs: PayrunRow[] }>('GET', '/api/hr/payroll') });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const today = user?.today ?? '';
  const add = () => setSheet({
    title: t('New payroll'), ok: t('Make payroll'), done: 'Saved', intro: t('The month’s attendance must be closed first. Everyone with pay in their file is included.'),
    fields: [
      { name: 'month', label: t('Month'), kind: 'choose', required: true, value: prevMonth(today.slice(0, 7)), options: payMonths(today).map((m) => ({ value: m, label: monthName(m, lang) })) },
      { name: 'pay_date', label: t('Pay day'), kind: 'date' },
    ],
    save: async (v) => {
      const out = await api<{ run: { id: number } }>('POST', '/api/hr/payroll', v);
      setSheet(null);
      router.push({ pathname: '/hr/payrun/[id]', params: { id: String(out.run.id) } });
    },
  });
  return (
    <Screen>
      <TopBar title={t('Payroll')} icon="cash" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Payroll')} sub={t('HR makes it and the CFO approves it. Accounts can look at it and send it back.')} icon="cash" />
        {isHrM(user?.role) ? <Button icon="add" label={t('New payroll')} onPress={add} /> : null}
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : r.data.runs.length ? r.data.runs.map((x) => {
          const [w, tone] = hrStatus(x.status);
          return (
            <Line key={x.id} onPress={() => router.push({ pathname: '/hr/payrun/[id]', params: { id: String(x.id) } })}
              title={monthName(x.month, lang)}
              sub={`${x.people} ${t('people')} · ${t('Gross')} ${sar(x.gross_h)} · ${t('GOSI company')} ${sar(x.gosi_er_h)}${x.paid_date ? ` · ${t('Paid')} ${fmtDate(x.paid_date)}` : ''}`}
              right={<><T weight="700">SAR {sar(x.net_h)}</T><Badge label={t(w)} tone={tone} /></>} />
          );
        }) : <Empty icon="cash-outline" text={t('No payroll yet.')} />}
        <View style={{ height: space.xl }} />
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={() => setSheet(null)} />
    </Screen>
  );
}
