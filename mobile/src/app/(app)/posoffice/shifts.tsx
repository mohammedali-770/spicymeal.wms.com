// Branch POS, Shifts (the website's #/pos?tab=shifts): each cashier's shift on the tills with the cash they should
// have against what they counted. Cash expected = opening cash + cash taken on paid orders − cash given back on
// refunds; the cashier counts without seeing it.
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { RefreshControl, ScrollView, View } from 'react-native';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { PosPeriod, PosTabs } from '@/components/PosOfficeUi';
import { Badge, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { sar } from '@/lib/me-core';
import { diffTone, posFilter, posQuery, type PosShifts } from '@/lib/posoffice-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

function Row({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <View style={os.row}>
      <T size="sm" muted style={{ flex: 1 }}>{label}</T>
      <T size="sm" weight="600" color={tone}>{value}</T>
    </View>
  );
}

export default function PosShiftsScreen() {
  const { t } = useSession();
  const applied = posFilter(useLocalSearchParams());
  const r = useQuery({ queryKey: ['posoffice', 'shifts', applied], queryFn: () => api<PosShifts>('GET', `/api/pos/shifts?${posQuery(applied, ['from', 'to', 'training'])}`) });
  const d = r.data;
  return (
    <Screen>
      <TopBar title={t('Branch POS')} icon="cash-outline" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Till shifts')} sub={t('A shift is the cashier’s, on any till of the branch. Cash expected = opening cash + cash taken on paid orders of the shift − cash given back on refunds; the cashier counts without seeing it.')} icon="time-outline" />
        <PosTabs on="shifts" f={applied} />
        <PosPeriod applied={applied} shown={d} />
        {r.isPending ? <Loading /> : r.isError || !d ? <Failed error={r.error ?? new Error(t('Not found'))} retry={() => { void r.refetch(); }} />
          : !d.shifts.length ? <Empty icon="time-outline" text={t('No shifts from the POS iPads in this period.')} /> : <>
            {d.training ? <Note tone="warn">{t('Training tills only: these sales are practice and are never counted.')}</Note> : null}
            {d.shifts.map((s) => {
              const tone = diffTone(s.diff_h);
              return (
                <Card key={s.id} title={`${s.branch_name} · ${s.till_name}`}
                  right={s.closed_at ? (s.diff_h == null ? null : <Badge label={s.diff_h < 0 ? t('Cash short') : s.diff_h > 0 ? t('Cash over') : t('Cash exact')} tone={tone === 'plain' ? 'plain' : tone} />) : <Badge label={t('Shift open')} tone="info" />}>
                  <View style={{ gap: 4 }}>
                    <T size="xs" muted>{`${t('Opened')}: ${fmtDateTime(s.opened_at)}${s.opened_by ? ` · ${s.opened_by}` : ''}`}</T>
                    {s.closed_at ? <T size="xs" muted>{`${t('Closed')}: ${fmtDateTime(s.closed_at)}${s.closed_by ? ` · ${s.closed_by}` : ''}`}</T> : null}
                    <Row label={t('Orders')} value={String(s.orders)} />
                    <Row label={t('Opening cash')} value={sar(s.opening_cash_h)} />
                    {s.cash_refunds_h ? <Row label={t('Cash refunds')} value={`-${sar(s.cash_refunds_h)}`} /> : null}
                    <Row label={t('Cash expected')} value={sar(s.cash_expected_h)} />
                    <Row label={t('Cash counted')} value={s.cash_counted_h == null ? '—' : sar(s.cash_counted_h)} />
                    <Row label={t('Short / over')} value={s.diff_h == null ? '—' : sar(s.diff_h)} tone={s.diff_h != null && s.diff_h < 0 ? color.bad : undefined} />
                    {s.note ? <T size="sm">{s.note}</T> : null}
                  </View>
                </Card>
              );
            })}
          </>}
      </ScrollView>
    </Screen>
  );
}
