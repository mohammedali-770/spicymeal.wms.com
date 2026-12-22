// Phones to approve, native (the website's HrPhones): each person clocks in from one phone; a new phone waits here
// until HR approves or refuses it.
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { Line } from '@/components/MaintRegUi';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { Button, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import type { Phone } from '@/lib/hr-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function HrPhones() {
  const { t } = useSession();
  const r = useQuery({ queryKey: ['hr', 'phones'], queryFn: () => api<Phone[]>('GET', '/api/hr/phones') });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const [busy, setBusy] = useState<string | null>(null);
  const decide = (id: number, approve: boolean) => {
    setBusy(`${id}${approve}`);
    api('POST', `/api/hr/phones/${id}`, { approve }).then(() => r.refetch()).catch((e: Error) => Alert.alert(t(e.message))).finally(() => setBusy(null));
  };
  return (
    <Screen>
      <TopBar title={t('Phones to approve')} icon="phone-portrait" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Phones to approve')} sub={t('Each person clocks in from one phone. A new phone waits here.')} icon="phone-portrait" />
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : r.data.length ? r.data.map((d) => (
          <View key={d.id} style={{ gap: 6 }}>
            <Line title={<>{d.name}  <T size="xs" muted>{d.staff_no}</T></>} sub={`${d.label || t('Phone')} · ${fmtDateTime(d.created_at)} · ${t('Phones before')}: ${d.earlier}`} />
            <View style={[os.row, { justifyContent: 'flex-end' }]}>
              <Button small kind="plain" label={t('Refuse')} busy={busy === `${d.id}false`} disabled={!!busy} onPress={() => decide(d.id, false)} />
              <Button small label={t('Approve')} busy={busy === `${d.id}true`} disabled={!!busy} onPress={() => decide(d.id, true)} />
            </View>
          </View>
        )) : <Empty icon="phone-portrait-outline" text={t('No phones waiting.')} />}
        <View style={{ height: space.xl }} />
      </ScrollView>
    </Screen>
  );
}
