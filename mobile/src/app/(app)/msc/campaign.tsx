// One campaign, new or being changed: its playlist, days, hours, dates, priority and where it plays.
import { useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { useLeaveGuard } from '@/components/LeaveGuard';
import { useMsc, useMscPlan } from '@/components/MscTabs';
import { MsWhen, ScreenPicker } from '@/components/MscUi';
import { Failed, os } from '@/components/OrdersUi';
import { Toggle } from '@/components/StockUi';
import { Button, Card, Field, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { MS_DAYS, MS_PRIORITY, msCampaignMissing } from '@/lib/msc-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

const EMPTY = { name: '', playlist_id: '', priority: '2', days: '0123456', start_time: '', end_time: '', from_day: '', to_day: '', everywhere: false, group_ids: [] as number[], screen_ids: [] as number[], active: true };

export default function Campaign() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { t } = useSession();
  const qc = useQueryClient();
  const { o, pl } = useMsc();
  const plan = useMscPlan();
  const c = id ? plan.data?.campaigns.find((x) => String(x.id) === id) : undefined;
  const [f, setF] = useState(EMPTY);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const release = useLeaveGuard(dirty, 'Leave without saving?', 'The campaign is not saved.');
  useEffect(() => {
    if (c) setF({ name: c.name, playlist_id: String(c.playlist_id), priority: String(c.priority), days: c.days, start_time: c.start_time ?? '', end_time: c.end_time ?? '', from_day: c.from_day ?? '', to_day: c.to_day ?? '',
      everywhere: !!c.everywhere, group_ids: c.group_ids, screen_ids: c.screen_ids, active: !!c.active });
  }, [c?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (x: Partial<typeof f>) => { setF((v) => ({ ...v, ...x })); setDirty(true); };
  const lists = (pl.data?.playlists ?? []).filter((x) => x.active || x.id === c?.playlist_id);
  const save = async () => {
    const missing = msCampaignMissing(f);
    if (missing) { setErr(missing); return; }
    setBusy(true); setErr('');
    try {
      await api(c ? 'PUT' : 'POST', c ? `/api/menu-screens/campaigns/${c.id}` : '/api/menu-screens/campaigns', { ...f, priority: Number(f.priority),
        start_time: f.start_time || null, end_time: f.end_time || null, from_day: f.from_day || null, to_day: f.to_day || null });
      await qc.invalidateQueries({ queryKey: ['msc'] });
      release();
      router.back();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const title = t(id ? 'Edit campaign' : 'New campaign');
  return (
    <Screen>
      <TopBar title={title} icon="megaphone-outline" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled">
        <PageHead title={title} icon="megaphone-outline" />
        {o.isPending || pl.isPending || plan.isPending ? <Loading /> : o.isError ? <Failed error={o.error} retry={() => { void o.refetch(); }} /> : pl.isError ? <Failed error={pl.error} retry={() => { void pl.refetch(); }} />
          : plan.isError ? <Failed error={plan.error} retry={() => { void plan.refetch(); }} /> : id && !c ? <Note tone="bad">{t('Campaign not found')}</Note> : !lists.length ? <Note tone="warn">{t('Make a playlist first')}</Note> : <>
            <Card bodyStyle={{ gap: space.md }}>
              <Field label={t('Name')} required value={f.name} onChangeText={(name) => set({ name })} maxLength={60} />
              <Choose label={t('Playlist')} required value={f.playlist_id} onChange={(playlist_id) => set({ playlist_id })} options={lists.map((x) => ({ value: String(x.id), label: x.name }))} />
              <Choose label={t('Priority')} value={f.priority} onChange={(priority) => set({ priority })} options={Object.entries(MS_PRIORITY).map(([value, l]) => ({ value, label: t(l) }))} />
              <Toggle on={f.active} label={t('Switched on')} onChange={(active) => set({ active })} />
            </Card>
            <Card title={t('When##screen')} bodyStyle={{ gap: space.md }}>
              <T size="sm" weight="500" color={color.ink2}>{t('Days')}</T>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
                {MS_DAYS.map(([k, l]) => <Toggle key={k} on={f.days.includes(k)} label={t(l)} onChange={() => set({ days: f.days.includes(k) ? f.days.replace(k, '') : [...f.days + k].sort().join('') })} />)}
              </View>
              <MsWhen mode="time" label={t('From (optional)')} value={f.start_time} onChange={(start_time) => set({ start_time })} />
              <MsWhen mode="time" label={t('To (optional)')} value={f.end_time} onChange={(end_time) => set({ end_time })} />
              <T size="xs" muted>{t('Leave the two times empty to play all day. The hours can pass midnight, for example 22:00 to 02:00.')}</T>
              <MsWhen mode="date" label={t('First day (optional)')} value={f.from_day} onChange={(from_day) => set({ from_day })} />
              <MsWhen mode="date" label={t('Last day (optional)')} value={f.to_day} min={f.from_day || undefined} onChange={(to_day) => set({ to_day })} />
            </Card>
            <Card title={t('Where it plays')} bodyStyle={{ gap: space.md }}>
              <Toggle on={f.everywhere} label={t('Every screen, also the ones added later')} onChange={(everywhere) => set({ everywhere })} />
              {f.everywhere ? null : <>
                {plan.data.groups.length ? <>
                  <T size="sm" weight="500" color={color.ink2}>{t('Groups')}</T>
                  {plan.data.groups.map((g) => <Toggle key={g.id} on={f.group_ids.includes(g.id)} label={g.name} onChange={() => set({ group_ids: f.group_ids.includes(g.id) ? f.group_ids.filter((x) => x !== g.id) : [...f.group_ids, g.id] })} />)}
                  <T size="xs" muted>{t('A campaign on a group follows the group: a screen added to the group later plays it too.')}</T>
                </> : null}
                <T size="sm" weight="500" color={color.ink2}>{t('Screens')}</T>
                <ScreenPicker screens={o.data.screens} value={f.screen_ids} onChange={(screen_ids) => set({ screen_ids })} />
              </>}
            </Card>
            {err ? <Note tone="bad">{t(err)}</Note> : null}
            <Button label={t('Save')} icon="checkmark" busy={busy} onPress={() => { void save(); }} />
          </>}
      </ScrollView>
    </Screen>
  );
}
