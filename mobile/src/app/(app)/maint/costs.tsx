// Maintenance Costs, native (the website's MaintCosts): finished jobs in a period with their cost, by type, place,
// contractor and vehicle / equipment. For the supervisor and the CFO.
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { MaintJobCard } from '@/components/MaintJobCard';
import { Failed, os } from '@/components/OrdersUi';
import { DateRange, Stat, Stats } from '@/components/StockUi';
import { Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import type { CostGroup, Costs } from '@/lib/maint-reg-core';
import { useSession } from '@/lib/session';
import { sar } from '@/lib/stock-core';
import { color, space } from '@/lib/theme';

function Groups({ title, rows }: { title: string; rows: CostGroup[] }) {
  const { t } = useSession();
  return (
    <Card title={title} bodyStyle={{ gap: 0 }}>
      {rows.length ? rows.map((g, i) => (
        <View key={i} style={os.line}>
          <T style={{ flex: 1 }} numberOfLines={2}>{t(g.label)}</T>
          <T size="sm" muted>{t('{n} job(s)', { n: g.jobs })}</T>
          <T weight="700" style={{ minWidth: 84, textAlign: 'right' }}>{sar(g.cost_h)}</T>
        </View>
      )) : <T muted>—</T>}
    </Card>
  );
}

export default function MaintCosts() {
  const p = useLocalSearchParams<{ from?: string; to?: string }>();
  const { t, user } = useSession();
  const today = user?.today ?? '';
  const [f, setF] = useState({ from: p.from || `${today.slice(0, 8)}01`, to: p.to || today });
  const r = useQuery({ queryKey: ['maint', 'costs', f], queryFn: () => api<Costs>('GET', `/api/maint/costs?from=${f.from}&to=${f.to}`) });
  return (
    <Screen>
      <TopBar title={t('Maintenance Costs')} icon="cash" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Maintenance Costs')} sub={r.data ? `${t('Finished jobs')} ${fmtDate(r.data.from)} – ${fmtDate(r.data.to)} · ${t('SAR excl. VAT')}` : undefined} icon="cash" />
        <DateRange from={f.from} to={f.to} onChange={(from, to) => setF({ from, to })} />
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : (
          <>
            {r.data.no_cost ? <Note tone="warn">{t('{n} finished job(s) have no cost entered.', { n: r.data.no_cost })}</Note> : null}
            <Stats>
              <Stat value={sar(r.data.total_h)} label={t('Total')} hot />
              <Stat value={sar(r.data.contractor_h)} label={t('Contractors')} />
              <Stat value={sar(r.data.total_h - r.data.contractor_h - r.data.parts_h)} label={t('Own technicians')} />
              <Stat value={sar(r.data.parts_h)} label={t('Parts from stock')} />
              <Stat value={String(r.data.jobs.length)} label={t('Jobs finished')} />
            </Stats>
            <Groups title={t('By type')} rows={r.data.by_category} />
            <Groups title={t('By place')} rows={r.data.by_location} />
            <Groups title={t('By contractor')} rows={r.data.by_contractor} />
            <Groups title={t('By vehicle / equipment')} rows={r.data.by_asset} />
            <T size="lg" weight="600" style={{ marginTop: space.sm }}>{t('Jobs')}</T>
            {r.data.jobs.length ? r.data.jobs.map((j) => (
              <View key={j.id} style={{ gap: 4 }}>
                <MaintJobCard j={j} />
                <T size="sm" weight="700" style={{ alignSelf: 'flex-end' }}>{j.cost_h == null && !j.parts_h ? '—' : `${sar(j.total_h ?? j.cost_h)} ${t('SAR')}`}</T>
              </View>
            )) : <T muted>{t('No finished jobs in this period.')}</T>}
          </>
        )}
        <View style={{ height: space.xl }} />
      </ScrollView>
    </Screen>
  );
}
