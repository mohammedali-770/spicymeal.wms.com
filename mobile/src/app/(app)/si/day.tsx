// Sales Intelligence: one branch's orders on one business day (the website's orders drawer), with the payments and the
// user who rang them up (CFO, administrator and accountants). A driver filter shows only that driver's orders, exactly as typed;
// free=1 shows only the paid orders with a total of zero.
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { RefreshControl, ScrollView } from 'react-native';
import { Failed, os } from '@/components/OrdersUi';
import { RowList, SiCard, SiCsv, Tiles } from '@/components/SiUi';
import { Loading, PageHead, Screen, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { SI_STATUS, branchName, csvSar, day, exactName, mins, money, num, type SiMeta, type SiRow } from '@/lib/si-core';
import { color } from '@/lib/theme';

interface DayOrders { records: number; paid: number; gross_h: number; orders: SiRow[] }
const pays = (o: SiRow) => (o.payments as { method: string | null; amount_h: number }[]);

export default function SiDay() {
  const { t, lang } = useSession();
  const { branch = '', date = '', driver, free } = useLocalSearchParams<{ branch: string; date: string; driver?: string; free?: string }>();
  const meta = useQuery({ queryKey: ['si', 'meta'], queryFn: () => api<SiMeta>('GET', '/api/si/meta') });
  const qs = `branch=${encodeURIComponent(branch)}&date=${encodeURIComponent(date)}${driver != null ? `&driver=${encodeURIComponent(driver)}` : ''}${free ? '&free=1' : ''}`;
  const r = useQuery({ queryKey: ['si', 'day', qs], queryFn: () => api<DayOrders>('GET', `/api/si/day-orders?${qs}`) });
  const bname = branchName(meta.data, branch, lang);
  const d = r.data;
  return (
    <Screen>
      <TopBar title={t('Orders')} icon="receipt-outline" onBack={() => (router.canGoBack() ? router.back() : router.replace('/si'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={`${bname} · ${day(date, lang)}`} sub={driver != null ? `${t('Driver')}: ${exactName(driver)}` : free ? t('Zero-total orders') : t('From LazyWait (read only)')} icon="receipt-outline" />
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : d ? <>
          <Tiles items={[{ label: 'Records', value: num(d.records) }, { label: 'Paid orders', value: num(d.paid) }, { label: 'Gross sales (SAR)', value: money(d.gross_h) }]} />
          <SiCard title={t('Orders')} right={<SiCsv name={`orders_${bname}_${date}`} rows={d.orders} cols={[['Time', (o) => String(o.local_ts).slice(11, 16)], ['Invoice', (o) => String(o.order_id ?? '')],
            ['Status', (o) => String(o.status)], ['Channel', (o) => String(o.channel)], ['Order type (as recorded)', (o) => String(o.order_type_raw ?? '')], ['Total (SAR)', (o) => csvSar(o.total_h)],
            ['Discount ex VAT (SAR)', (o) => csvSar(o.disc_ex_h)], ['Payments', (o) => pays(o).map((x) => `${x.method} ${(x.amount_h / 100).toFixed(2)}`).join(' + ')], ['User', (o) => String(o.cashier ?? '')],
            ['Order to payment (min)', (o) => (o.o2p_min == null ? '' : Number(o.o2p_min))], ['LazyWait reference', (o) => String(o.order_ref)]]} />}>
            <RowList rows={d.orders} limit={60} empty="No orders recorded for this day." title={(o) => `${String(o.local_ts).slice(11, 16)} · ${t(SI_STATUS[String(o.status)]?.[0] ?? String(o.status))} · ${t(String(o.channel))}`}
              main={(o) => money(o.total_h as number)}
              figures={(o) => [['Invoice', String(o.order_id ?? o.order_number ?? '')], ['Order type (as recorded)', exactName(String(o.order_type_raw ?? ''))], ['Discount ex VAT', o.disc_ex_h ? money(o.disc_ex_h as number) : ''],
                ['Payments', pays(o).map((x) => `${exactName(x.method)} ${money(x.amount_h)}`).join(' + ')], ['User', exactName(String(o.cashier ?? ''))], ['Order to payment (min)', o.o2p_min == null ? '' : mins(o.o2p_min as number)]]} />
          </SiCard>
        </> : null}
      </ScrollView>
    </Screen>
  );
}
