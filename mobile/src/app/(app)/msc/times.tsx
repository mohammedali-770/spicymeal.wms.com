// One screen's time slots: what it plays when, with Remove, and a way to add another.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, ScrollView } from 'react-native';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { Button, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { msDays, type MsSlot } from '@/lib/msc-core';
import { useSession } from '@/lib/session';

export default function Times() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useSession();
  const qc = useQueryClient();
  const r = useQuery({ queryKey: ['msc', 'slots', id], queryFn: () => api<{ screen: { id: number; branch_name: string; slot: number; name: string | null }; slots: MsSlot[] }>('GET', `/api/menu-screens/screens/${encodeURIComponent(id)}/slots`) });
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const remove = (x: MsSlot) => setSheet({
    title: t('Remove'), ok: t('Remove'), done: 'Removed', danger: true, fields: [], intro: `${x.playlist_name} · ${x.start_time} – ${x.end_time}`,
    save: async () => { await api('POST', `/api/menu-screens/slots/${x.id}/remove`); },
  });
  const s = r.data?.screen;
  return (
    <Screen>
      <TopBar title={t('Times')} icon="time-outline" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={os.wrap}>
        <PageHead title={t('Times')} sub={s ? `${s.branch_name} · ${t('Screen')} ${s.slot}${s.name ? ` · ${s.name}` : ''}` : undefined} icon="time-outline" />
        <Note tone="info">{t('In a time slot the screen plays another playlist, for example breakfast in the morning or an offer on the weekend. Outside every time slot it plays its usual playlist. When two time slots meet, the one added last wins. A campaign that reaches this screen plays ahead of its time slots.')}</Note>
        <Button label={t('Add a time slot')} icon="add" onPress={() => router.push({ pathname: '/msc/assign', params: { mode: 'slot', screen: id } })} />
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : r.data.slots.length ? r.data.slots.map((x) => (
          <Card key={x.id} title={x.playlist_name} bodyStyle={{ gap: 4 }}>
            <T size="sm" weight="600">{`${x.start_time} – ${x.end_time}`}</T>
            <T size="sm">{msDays(x.days).map((d) => t(d)).join(', ')}</T>
            <T size="xs" muted>{x.from_day || x.to_day ? `${x.from_day ? fmtDate(x.from_day) : '…'} – ${x.to_day ? fmtDate(x.to_day) : '…'}` : t('Always')}</T>
            <Button small kind="plain" icon="trash-outline" label={t('Remove')} onPress={() => remove(x)} style={{ alignSelf: 'flex-start', marginTop: 4 }} />
          </Card>
        )) : <Empty icon="time-outline" text={t('No time slots: the usual playlist plays all day')} />}
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void qc.invalidateQueries({ queryKey: ['msc'] }); Alert.alert(t(msg)); }} />
    </Screen>
  );
}
