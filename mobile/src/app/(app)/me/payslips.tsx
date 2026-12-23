// My payslips, native (the website's MePayslips and HrPayslip): the months, and one payslip with earnings,
// deductions and net pay.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Badge, Button, Card, Loading, Note, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { hrStatus, monthName, payslipRows, sar, type Payslip, type PayslipRow } from '@/lib/me-core';
import { useSession } from '@/lib/session';
import { color, radius, space } from '@/lib/theme';

export default function MyPayslips() {
  const { run, staff } = useLocalSearchParams<{ run?: string; staff?: string }>();
  return run ? <OnePayslip run={run} staff={staff} /> : <List />;
}

function List() {
  const { t, lang } = useSession();
  const r = useQuery({ queryKey: ['me', 'payslips'], queryFn: () => api<{ payslips: PayslipRow[] }>('GET', '/api/hr/me/payslips') });
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const chev = lang === 'ar' ? 'chevron-back' : 'chevron-forward';
  return (
    <Screen>
      <TopBar title={t('My payslips')} icon="cash" onBack={back} />
      <ScrollView contentContainerStyle={s.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        {r.isPending ? <Loading /> : r.isError ? (
          <View style={{ gap: space.md }}><Note tone="bad">{t(r.error.message)}</Note><Button label={t('Try again')} onPress={() => { void r.refetch(); }} /></View>
        ) : r.data.payslips.length ? r.data.payslips.map((x) => {
          const [w, tone] = hrStatus(x.status);
          return (
            <Pressable key={x.run_id} onPress={() => router.push({ pathname: '/me/payslips', params: { run: String(x.run_id) } })} style={({ pressed }) => [s.row, pressed && { opacity: 0.75 }]} accessibilityRole="button">
              <View style={s.icon}><Ionicons name="cash-outline" size={20} color={color.accent} /></View>
              <View style={{ flex: 1, gap: 3 }}>
                <T weight="700">{monthName(x.month, lang)}</T>
                <View style={s.badges}><Badge label={t(w)} tone={tone} />{x.paid_date ? <T size="xs" muted>{fmtDate(x.paid_date)}</T> : null}</View>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <T size="xs" muted>{t('Net (SAR)')}</T>
                <T size="lg" weight="700">{sar(x.net_h)}</T>
              </View>
              <Ionicons name={chev} size={16} color={color.ink4} />
            </Pressable>
          );
        }) : (
          <View style={s.empty}><Ionicons name="cash-outline" size={44} color={color.line3} /><T muted>{t('No payslips yet.')}</T></View>
        )}
      </ScrollView>
    </Screen>
  );
}

// With a staff number it is that person's payslip in a payroll (HR, accounts, CFO).
function OnePayslip({ run, staff }: { run: string; staff?: string }) {
  const { t, lang } = useSession();
  const r = useQuery({ queryKey: ['me', 'payslip', run, staff], queryFn: () => api<Payslip>('GET', `/api/hr/payslip?run_id=${run}${staff ? `&staff_id=${staff}` : ''}`) });
  const back = () => (router.canGoBack() ? router.back() : router.replace('/me/payslips'));
  if (r.isPending) return <Screen><TopBar title={t('Payslip')} icon="cash" onBack={back} /><Loading /></Screen>;
  if (r.isError) return <Screen><TopBar title={t('Payslip')} icon="cash" onBack={back} /><View style={{ padding: space.lg, gap: space.md }}><Note tone="bad">{t(r.error.message)}</Note><Button label={t('Try again')} onPress={() => { void r.refetch(); }} /></View></Screen>;
  const p = r.data;
  const { earn, ded } = payslipRows(p.line);
  const kv = (k: string, v?: string | number | null) => (v == null || v === '' ? null : <View key={k} style={s.cell}><T size="xs" weight="600" muted>{t(k)}</T><T>{String(v)}</T></View>);
  return (
    <Screen>
      <TopBar title={t('Payslip')} icon="cash" onBack={back} />
      <ScrollView contentContainerStyle={s.wrap}>
        <View style={s.net}>
          <T size="sm" color="rgba(255,236,200,0.85)">{monthName(p.month, lang)}</T>
          <T size="xs" color="rgba(255,255,255,0.8)">{t('Net pay')}</T>
          <T size="xxxl" weight="700" color="#fff">{t('SAR')} {sar(p.line.net_h)}</T>
        </View>
        <Card bodyStyle={s.grid}>
          {kv('Name', p.person.name)}{kv('Number', p.person.staff_no)}{kv('Job', p.person.job_title)}{kv('Workplace', p.person.place)}
          {kv('ID / Iqama', p.person.id_number)}{kv('Paid into', p.person.iban)}{kv('Days paid', p.line.detail.paid_days)}
        </Card>
        <Card title={t('Earnings')} bodyStyle={{ gap: 0 }}>
          {earn.map(([w, h, vars]) => <Line key={w} label={t(w, vars)} value={sar(h)} />)}
          <Line label={t('Gross')} value={sar(p.line.gross_h)} bold />
        </Card>
        <Card title={t('Deductions')} bodyStyle={{ gap: 0 }}>
          {ded.map(([w, h, vars]) => <Line key={w} label={t(w, vars)} value={`−${sar(h)}`} />)}
          <Line label={t('Total deductions')} value={sar(p.line.gross_h - p.line.net_h)} bold />
        </Card>
        {p.line.detail.items?.length ? (
          <Card title={t('Other additions and deductions')} bodyStyle={{ gap: 4 }}>
            {p.line.detail.items.map((i, k) => <T key={k} size="sm">{i.kind === 'ADD' ? '+' : '−'}{sar(i.amount_h)} {i.reason}</T>)}
          </Card>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

function Line({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <View style={s.line}>
      <T weight={bold ? '700' : '400'} style={{ flex: 1 }}>{label}</T>
      <T weight={bold ? '700' : '500'}>{value}</T>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { padding: space.lg, gap: space.md, paddingBottom: 60 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: 14, backgroundColor: color.panel, borderWidth: 1, borderColor: color.line },
  icon: { width: 40, height: 40, borderRadius: radius.md, backgroundColor: color.accentSoft, alignItems: 'center', justifyContent: 'center' },
  badges: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  empty: { alignItems: 'center', gap: space.sm, paddingVertical: 60 },
  net: { padding: space.xl, borderRadius: 18, backgroundColor: color.accent, gap: 2 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: space.md, columnGap: space.md },
  cell: { width: '46%', flexGrow: 1, gap: 2 },
  line: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: color.line },
});
