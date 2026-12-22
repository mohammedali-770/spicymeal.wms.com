// Documents expiring, native (the website's HrDocs): iqamas, passports, contracts and the rest that expire within
// 30, 60, 90 or 180 days, or already have. Tapping one opens the person's file.
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { Line } from '@/components/MaintRegUi';
import { Chips, Empty, Failed, os } from '@/components/OrdersUi';
import { Badge, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import type { Expiring } from '@/lib/hr-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

type Days = '30' | '60' | '90' | '180';

export default function HrDocuments() {
  const p = useLocalSearchParams<{ days?: string }>();
  const { t } = useSession();
  const [days, setDays] = useState<Days>((['30', '60', '90', '180'].includes(p.days ?? '') ? p.days : '60') as Days);
  const r = useQuery({ queryKey: ['hr', 'expiring', days], queryFn: () => api<Expiring[]>('GET', `/api/hr/expiring?days=${days}`) });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Screen>
      <TopBar title={t('Documents expiring')} icon="document-text" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Documents expiring')} icon="document-text" />
        <T size="sm" muted>{t('Within')}</T>
        <Chips<Days> items={(['30', '60', '90', '180'] as Days[]).map((d) => [d, t('{n} days', { n: d })])} value={days} onChange={setDays} />
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : r.data.length ? r.data.map((d, i) => (
          <Line key={i} onPress={() => router.push({ pathname: '/hr/person/[id]', params: { id: String(d.staff_id) } })}
            title={<>{d.name}  <T size="xs" muted>{d.staff_no}</T></>}
            sub={[t(d.label), d.number, d.place].filter(Boolean).join(' · ')}
            right={<>
              <T size="sm" weight="600">{fmtDate(d.expiry_date)}</T>
              {d.expired ? <Badge label={t('Expired')} tone="bad" /> : <Badge label={t('{n} d', { n: d.days_left })} tone="warn" />}
            </>} />
        )) : <Empty icon="document-text-outline" text={t('Nothing expires in this time.')} />}
        <View style={{ height: space.xl }} />
      </ScrollView>
    </Screen>
  );
}
