// Technicians, native (the website's Technicians): own maintenance staff, each with a login; the supervisor adds them
// and switches them on or off.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { Button, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { isOn, type Tech } from '@/lib/maint-reg-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function Technicians() {
  const { t } = useSession();
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ['maint', 'technicians'], queryFn: () => api<Tech[]>('GET', '/api/maint/technicians') });
  useFocusEffect(useCallback(() => { void list.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const add = () => setSheet({
    title: t('Add technician'), ok: t('Create login'), done: 'Technician added',
    fields: [
      { name: 'name', label: t('Name'), required: true },
      { name: 'email', label: t('Login username'), required: true, placeholder: 'tech3' },
      { name: 'password', label: t('First password (min 8)'), required: true },
    ],
    save: async (x) => {
      if ((x.password ?? '').length < 8) throw new Error('The password needs at least 8 characters');
      await api('POST', '/api/maint/technicians', x);
    },
  });
  const flip = async (x: Tech) => {
    setBusy(x.id);
    try { await api('PUT', `/api/maint/technicians/${x.id}`, { active: !isOn(x.active) }); void qc.invalidateQueries({ queryKey: ['maint', 'meta'] }); await list.refetch(); }
    catch (e) { Alert.alert(t((e as Error).message)); } finally { setBusy(null); }
  };
  return (
    <Screen>
      <TopBar title={t('Technicians')} icon="people" onBack={() => (router.canGoBack() ? router.back() : router.replace('/maint'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={list.isRefetching} onRefresh={() => { void list.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Technicians')} sub={t('Own maintenance staff — each has a login to see and finish their jobs')} icon="people" />
        <Button icon="add" label={t('Add technician')} onPress={add} />
        {list.isPending ? <Loading /> : list.isError ? <Failed error={list.error} retry={() => { void list.refetch(); }} /> : list.data.length ? list.data.map((x) => (
          <Card key={x.id} title={`${x.name}${isOn(x.active) ? '' : ` (${t('inactive')})`}`} style={isOn(x.active) ? undefined : { opacity: 0.65 }}
            right={<Button small kind="plain" busy={busy === x.id} label={t(isOn(x.active) ? 'Deactivate' : 'Activate')} onPress={() => { void flip(x); }} />} bodyStyle={{ gap: 6 }}>
            <T size="sm" muted>{x.email}</T>
            <View style={os.row}>
              <Button small kind="dark" label={t('{n} open job(s)', { n: x.open_jobs })} disabled={!x.open_jobs}
                onPress={() => router.push({ pathname: '/maint/jobs', params: { status: 'ASSIGNED,IN_PROGRESS', tech_id: String(x.id) } })} />
              <T size="sm" color={x.overdue ? color.bad : color.ink3}>{t('Overdue')} {x.overdue}</T>
              <T size="sm" muted>· {t('Done (30 days)')} {x.done_30d}</T>
            </View>
          </Card>
        )) : <Empty icon="people-outline" text={t('No technicians.')} />}
        <Note tone="info">{t('Outside contractors are added on a job ("new contractor"). Their bank details are kept by accounts under Company & Suppliers.')}</Note>
        <View style={{ height: space.xl }} />
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void qc.invalidateQueries({ queryKey: ['maint', 'meta'] }); void list.refetch(); Alert.alert(t(msg)); }} />
    </Screen>
  );
}
