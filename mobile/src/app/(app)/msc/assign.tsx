// One playlist for many screens (mode=many), or a time slot for some screens (mode=slot; screen=<id> starts with that
// screen chosen). In a time slot a screen plays another playlist on the chosen days and hours; it can pass midnight.
import { useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { DateTimeField } from '@/components/DateTimeField';
import { useMsc } from '@/components/MscTabs';
import { ScreenPicker } from '@/components/MscUi';
import { Failed, os } from '@/components/OrdersUi';
import { Toggle } from '@/components/StockUi';
import { Button, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { MS_DAYS } from '@/lib/msc-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function Assign() {
  const { mode, screen } = useLocalSearchParams<{ mode?: string; screen?: string }>();
  const slot = mode === 'slot';
  const { t } = useSession();
  const qc = useQueryClient();
  const { o, pl } = useMsc();
  const [ids, setIds] = useState<number[]>(screen ? [Number(screen)] : []);
  const [playlist, setPlaylist] = useState('');
  const [days, setDays] = useState('0123456');
  const [from, setFrom] = useState('06:00');
  const [to, setTo] = useState('11:00');
  const [fromDay, setFromDay] = useState('');
  const [toDay, setToDay] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const lists = (pl.data?.playlists ?? []).filter((x) => x.active);
  useEffect(() => { if (slot && !playlist && lists[0]) setPlaylist(String(lists[0].id)); }, [lists.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const title = t(slot ? 'Add a time slot' : 'One playlist for many screens');
  const save = async () => {
    setBusy(true); setErr('');
    try {
      if (slot) await api('POST', '/api/menu-screens/slots', { screen_ids: ids, playlist_id: playlist, days, start_time: from, end_time: to, from_day: fromDay || null, to_day: toDay || null });
      else await api('POST', '/api/menu-screens/playlist-many', { screen_ids: ids, playlist_id: playlist || null });
      await qc.invalidateQueries({ queryKey: ['msc'] });
      router.back();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const ok = ids.length && (!slot || (playlist && days && from && to));
  return (
    <Screen>
      <TopBar title={title} icon={slot ? 'time-outline' : 'albums-outline'} onBack={() => router.back()} />
      <ScrollView contentContainerStyle={os.wrap}>
        <PageHead title={title} icon={slot ? 'time-outline' : 'albums-outline'} />
        {o.isPending || pl.isPending ? <Loading /> : o.isError ? <Failed error={o.error} retry={() => { void o.refetch(); }} /> : slot && !lists.length ? <Note tone="warn">{t('Make a playlist first')}</Note> : <>
          <Card bodyStyle={{ gap: space.sm }}>
            <Choose label={t(slot ? 'Playlist' : 'Usual playlist')} value={playlist} onChange={setPlaylist}
              options={[...(slot ? [] : [{ value: '', label: t('Nothing (the screen shows the logo)') }]), ...lists.map((x) => ({ value: String(x.id), label: x.name }))]} />
            {slot ? null : <T size="xs" muted>{t('The usual playlist plays whenever no time slot says otherwise.')}</T>}
          </Card>
          {slot ? <Card bodyStyle={{ gap: space.sm }}>
            <T size="sm" weight="500" color={color.ink2}>{t('Days')}</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
              {MS_DAYS.map(([k, l]) => <Toggle key={k} on={days.includes(k)} label={t(l)} onChange={() => setDays(days.includes(k) ? days.replace(k, '') : [...days + k].sort().join(''))} />)}
            </View>
            <View style={{ flexDirection: 'row', gap: space.md }}>
              <View style={{ flex: 1, gap: 4 }}><T size="sm" weight="500" color={color.ink2}>{`${t('From')} · ${from}`}</T><DateTimeField mode="time" value={from} onChange={setFrom} label={t('From')} /></View>
              <View style={{ flex: 1, gap: 4 }}><T size="sm" weight="500" color={color.ink2}>{`${t('To')} · ${to}`}</T><DateTimeField mode="time" value={to} onChange={setTo} label={t('To')} /></View>
            </View>
            <View style={{ gap: 4 }}><T size="sm" weight="500" color={color.ink2}>{`${t('First day (optional)')}${fromDay ? ` · ${fmtDate(fromDay)}` : ''}`}</T><DateTimeField mode="date" value={fromDay} onChange={setFromDay} label={t('First day (optional)')} /></View>
            <View style={{ gap: 4 }}><T size="sm" weight="500" color={color.ink2}>{`${t('Last day (optional)')}${toDay ? ` · ${fmtDate(toDay)}` : ''}`}</T><DateTimeField mode="date" value={toDay} min={fromDay || undefined} onChange={setToDay} label={t('Last day (optional)')} /></View>
            {fromDay || toDay ? <Button small kind="plain" label={t('Every week (clear the dates)')} onPress={() => { setFromDay(''); setToDay(''); }} /> : null}
            <T size="xs" muted>{t('A time slot can pass midnight, for example 22:00 to 02:00. Leave the dates empty for every week.')}</T>
          </Card> : null}
          <Card title={t('Screens')}><ScreenPicker screens={o.data.screens} value={ids} onChange={setIds} /></Card>
          {err ? <Note tone="bad">{t(err)}</Note> : null}
          <Button label={ids.length ? `${t('Save')} (${ids.length})` : t('Save')} icon="checkmark" busy={busy} disabled={!ok} onPress={() => { void save(); }} />
        </>}
      </ScrollView>
    </Screen>
  );
}
