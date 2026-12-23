// Cashier custody (the website's #/hr/custody, HR, accounts, the CFO and the administrator): the change money each
// cashier carries, given at signing and handed back on leaving. People who left and still hold it come first. HR
// records custody given and returned; the rest only see. The list can be shared for Excel.
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { ShareCsv } from '@/components/BooksUi';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { custodySheet } from '@/components/HrCustody';
import { Line } from '@/components/MaintRegUi';
import { Failed, os } from '@/components/OrdersUi';
import { Stat, Stats } from '@/components/StockUi';
import { Badge, Button, Card, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { csvOf } from '@/lib/books-core';
import { fmtDate } from '@/lib/format';
import { isHrM, type CustodyList, type CustodyPerson } from '@/lib/hr-core';
import { sar } from '@/lib/me-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function HrCustodyScreen() {
  const { t, user } = useSession();
  const r = useQuery({ queryKey: ['hr', 'custody'], queryFn: () => api<CustodyList>('GET', '/api/hr/custody') });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const hrm = isHrM(user?.role);
  const today = user?.today ?? '';
  const d = r.data;
  const open = (x: CustodyPerson) => router.push({ pathname: '/hr/person/[id]', params: { id: String(x.id) } });
  const who = (x: CustodyPerson) => <>{x.name}  <T size="xs" muted>{x.staff_no}</T></>;
  const csv = () => {
    const all = d ? [...d.holding, ...d.not_recorded, ...d.returned] : [];
    return csvOf(['Number', 'Name', 'Workplace', 'Last given', 'Last returned', 'Has left', 'Holds (SAR)'].map((h) => t(h)),
      all.map((x) => [x.staff_no, x.name, x.place ?? '', x.given_on ?? '', x.returned_on ?? '', x.status === 'LEFT' ? t('Yes') : '', (x.held_h / 100).toFixed(2)]));
  };
  return (
    <Screen>
      <TopBar title={t('Cashier Custody')} icon="cash-outline" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Cashier custody')} sub={t('The change money each cashier carries: given at signing, handed back on leaving. It is not sales cash.')} icon="cash-outline" />
        {r.isPending ? <Loading /> : r.isError || !d ? <Failed error={r.error ?? new Error(t('Not found'))} retry={() => { void r.refetch(); }} /> : <>
          <Stats>
            <Stat value={sar(d.totals.held_h)} label={t('Held by cashiers (SAR)')} />
            <Stat value={String(d.totals.people)} label={t('People holding custody')} />
            <Stat value={String(d.not_recorded.length)} label={t('Cashiers with nothing recorded')} hot={d.not_recorded.length > 0} />
            <Stat value={String(d.totals.left)} label={t('Left and still hold custody')} hot={d.totals.left > 0} />
          </Stats>
          <View style={os.row}><ShareCsv name="cashier-custody" make={csv} /></View>
          <Card title={t('Holding custody')} bodyStyle={{ gap: space.sm }}>
            {!d.holding.length ? <T muted>{t('No custody recorded yet.')}</T> : d.holding.map((x) => (
              <View key={x.id} style={{ gap: 6 }}>
                <Line title={who(x)} sub={`${x.place ?? '—'} · ${t('Last given')} ${x.given_on ? fmtDate(x.given_on) : '—'}`} onPress={() => open(x)}
                  right={<><T weight="700">{`SAR ${sar(x.held_h)}`}</T>{x.status === 'LEFT' ? <Badge label={t('Has left')} tone="bad" /> : null}</>} />
                {hrm ? <Button small kind="plain" icon="return-down-back-outline" label={t('Record return')} style={{ alignSelf: 'flex-end' }}
                  onPress={() => setSheet(custodySheet(t, 'RETURNED', x, x.held_h, today))} /> : null}
              </View>
            ))}
          </Card>
          {d.not_recorded.length ? <Card title={t('Cashiers with nothing recorded')} bodyStyle={{ gap: space.sm }}>
            {d.not_recorded.map((x) => (
              <View key={x.id} style={{ gap: 6 }}>
                <Line title={who(x)} sub={`${x.place ?? '—'} · ${t('Start date')} ${x.start_date ? fmtDate(x.start_date) : '—'}`} onPress={() => open(x)} />
                {hrm ? <Button small icon="cash-outline" label={t('Record custody given')} style={{ alignSelf: 'flex-end' }}
                  onPress={() => setSheet(custodySheet(t, 'GIVEN', x, 0, today, x.start_date))} /> : null}
              </View>
            ))}
          </Card> : null}
          {d.returned.length ? <Card title={t('Handed back')} bodyStyle={{ gap: space.sm }}>
            {d.returned.map((x) => <Line key={x.id} title={who(x)} sub={`${x.place ?? '—'} · ${t('Date returned')} ${x.returned_on ? fmtDate(x.returned_on) : '—'}`} onPress={() => open(x)} />)}
          </Card> : null}
        </>}
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={() => { setSheet(null); void r.refetch(); }} />
    </Screen>
  );
}
