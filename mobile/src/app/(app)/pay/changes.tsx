// Change requests, native (the website's #/change-requests): new recurring payments and changes that accounts asked
// for. The CFO approves or rejects; the person who asked may withdraw.
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Chips, Empty, Failed, os } from '@/components/OrdersUi';
import { CrCard } from '@/components/PayUi';
import { Button, Loading, PageHead, Screen, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { CR_TABS, type Cr } from '@/lib/rc-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function ChangeRequests() {
  const p = useLocalSearchParams<{ status?: string }>();
  const { t } = useSession();
  const [status, setStatus] = useState(p.status ?? 'PENDING');
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const r = useQuery({ queryKey: ['rc', 'changes', status], queryFn: () => api<{ rows: Cr[]; can_decide: boolean; me: number }>('GET', `/api/change-requests?status=${status}`) });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const refresh = () => { void r.refetch(); };
  return (
    <Screen>
      <TopBar title={t('Change Requests')} icon="git-pull-request" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={refresh} tintColor={color.accent} />}>
        <PageHead title={t('Change Requests')} sub={t('New recurring payments, and changes to recurring and due payments, that accounts asked for — the CFO decides')} icon="git-pull-request" />
        <Chips items={CR_TABS.map(([v, l]) => [v, t(l)] as [string, string])} value={status} onChange={setStatus} />
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={refresh} /> : r.data.rows.length ? r.data.rows.map((q) => (
          <View key={q.id} style={{ gap: 4 }}>
            <CrCard q={q} canDecide={r.data.can_decide} me={r.data.me} ask={setSheet} changed={refresh} showPayment />
            <Button small kind="plain" icon="open-outline" label={t(q.occurrence_id ? 'Open the due payment' : 'Open the recurring payment')}
              onPress={() => (q.occurrence_id ? router.push({ pathname: '/pay/due/[id]', params: { id: String(q.occurrence_id) } }) : router.push({ pathname: '/pay/recurring/[id]', params: { id: String(q.rp_id) } }))} />
          </View>
        )) : <Empty icon="git-pull-request-outline" text={t(status === 'PENDING' ? 'Nothing is waiting.' : 'Nothing to show.')} />}
        <View style={{ height: space.xl }} />
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); refresh(); if (msg) Alert.alert(t(msg)); }} />
    </Screen>
  );
}
