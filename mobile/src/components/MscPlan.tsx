// Menu Screens: the campaigns (a playlist on many screens for some days) and the groups (screens with a name).
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, View } from 'react-native';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { useMsc, useMscPlan } from '@/components/MscTabs';
import { WhichScreens } from '@/components/MscUi';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { Badge, Button, Card, Loading, Note, T } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { MS_CAMPAIGN_STATE, MS_PRIORITY, msDays, msRefusal, type MsCampaign, type MsGroup } from '@/lib/msc-core';
import { useSession } from '@/lib/session';
import { space } from '@/lib/theme';

export function MscCampaigns() {
  const { t } = useSession();
  const qc = useQueryClient();
  const { pl } = useMsc();
  const plan = useMscPlan();
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const [busy, setBusy] = useState(0);
  if (plan.isPending) return <Loading />;
  if (plan.isError) return <Failed error={plan.error} retry={() => { void plan.refetch(); }} />;
  const groupName = new Map(plan.data.groups.map((g) => [g.id, g.name]));
  const open = (id?: number) => (pl.data && !pl.data.playlists.some((x) => x.active) ? Alert.alert(t('Make a playlist first'))
    : router.push(id ? { pathname: '/msc/campaign', params: { id: String(id) } } : '/msc/campaign'));
  const where = (c: MsCampaign) => (c.everywhere ? t('Every screen##all') : [
    ...(c.group_ids.length ? [c.group_ids.map((g) => groupName.get(g) ?? '').join(', ')] : []),
    ...(c.screen_ids.length ? [`${c.screen_ids.length} ${t(c.screen_ids.length === 1 ? 'single screen' : 'single screens')}`] : []),
  ].join(' + '));
  const flip = async (c: MsCampaign) => {
    setBusy(c.id);
    try { await api('POST', `/api/menu-screens/campaigns/${c.id}/switch`, { active: !c.active }); await qc.invalidateQueries({ queryKey: ['msc'] }); }
    catch (e) { Alert.alert(t('Not saved'), t((e as Error).message)); } finally { setBusy(0); }
  };
  const remove = (c: MsCampaign) => setSheet({ title: t('Remove campaign'), ok: t('Remove campaign'), done: 'Removed', danger: true, fields: [],
    intro: `${c.name}\n${t('The campaign stops playing at once and is taken off this list. Its playlist stays.')}`,
    save: async () => { await api('POST', `/api/menu-screens/campaigns/${c.id}/remove`); } });
  return <>
    <View style={os.row}><View style={{ flex: 1 }} /><Button small label={t('New campaign')} icon="add" onPress={() => open()} /></View>
    {plan.data.campaigns.length ? plan.data.campaigns.map((c) => {
      const [label, tone] = MS_CAMPAIGN_STATE[c.state] ?? MS_CAMPAIGN_STATE.off;
      return (
        <Card key={c.id} title={c.name} right={<Badge label={t(label)} tone={tone} />} style={c.state === 'ended' || c.state === 'off' ? { opacity: 0.6 } : undefined} bodyStyle={{ gap: 4 }}>
          <View style={os.line}><T size="sm" muted style={{ flex: 1 }}>{t('Playlist')}</T><T size="sm" weight="600" style={{ flexShrink: 1 }}>{c.playlist_name}</T></View>
          <View style={os.line}><T size="sm" muted style={{ flex: 1 }}>{t('Where##screen')}</T><T size="sm" style={{ flexShrink: 1 }}>{`${where(c)} (${t('Screens')}: ${c.screens})`}</T></View>
          <View style={os.line}><T size="sm" muted style={{ flex: 1 }}>{t('Dates')}</T><T size="sm">{c.from_day || c.to_day ? `${c.from_day ? fmtDate(c.from_day) : '…'} – ${c.to_day ? fmtDate(c.to_day) : '…'}` : t('Always')}</T></View>
          <View style={os.line}><T size="sm" muted style={{ flex: 1 }}>{t('Days')}</T><T size="sm" style={{ flexShrink: 1 }}>{`${msDays(c.days).map((d) => t(d)).join(', ')} · ${c.start_time ? `${c.start_time} – ${c.end_time}` : t('All day')}`}</T></View>
          <View style={os.line}><T size="sm" muted style={{ flex: 1 }}>{t('Priority')}</T><T size="sm">{t(MS_PRIORITY[c.priority] ?? 'Normal')}</T></View>
          <View style={[os.row, { flexWrap: 'wrap', gap: space.sm, marginTop: 4 }]}>
            <Button small kind="plain" icon="create-outline" label={t('Edit')} onPress={() => open(c.id)} />
            {c.state === 'ended' ? null : <Button small kind="plain" icon="power-outline" label={t(c.active ? 'Switch off' : 'Switch on')} busy={busy === c.id} onPress={() => { void flip(c); }} />}
            <Button small kind="plain" icon="trash-outline" label={t('Remove')} onPress={() => remove(c)} />
          </View>
        </Card>
      );
    }) : <Empty icon="megaphone-outline" text={t('No campaigns yet')} />}
    <Note tone="info">{t("While a campaign runs it plays instead of a screen's usual playlist and time slots. When two campaigns meet on a screen, the higher priority plays; with the same priority, the one made last. Closed hours stay black. Times follow Riyadh time.")}</Note>
    <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void qc.invalidateQueries({ queryKey: ['msc'] }); Alert.alert(t(msg)); }} />
  </>;
}

export function MscGroups() {
  const { t } = useSession();
  const qc = useQueryClient();
  const { o } = useMsc();
  const plan = useMscPlan();
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  if (plan.isPending || o.isPending) return <Loading />;
  if (plan.isError) return <Failed error={plan.error} retry={() => { void plan.refetch(); }} />;
  if (o.isError) return <Failed error={o.error} retry={() => { void o.refetch(); }} />;
  const screens = o.data.screens;
  const open = (id?: number) => (!screens.some((x) => x.active) ? Alert.alert(t('Add screens first'))
    : router.push(id ? { pathname: '/msc/group', params: { id: String(id) } } : '/msc/group'));
  const remove = (g: MsGroup) => setSheet({ title: t('Remove group'), ok: t('Remove group'), done: 'Removed', danger: true, fields: [],
    intro: `${g.name}\n${t('The screens stay as they are; only the group is removed. A campaign that plays on this group and elsewhere loses the group.')}`,
    save: async () => {
      try { await api('POST', `/api/menu-screens/groups/${g.id}/remove`); }
      catch (e) { const r = msRefusal((e as Error).message); throw new Error(t(r.phrase, r.vars)); }
    } });
  return <>
    <View style={os.row}><View style={{ flex: 1 }} /><Button small label={t('New group')} icon="add" onPress={() => open()} /></View>
    {plan.data.groups.length ? plan.data.groups.map((g) => (
      <Card key={g.id} title={g.name} bodyStyle={{ gap: 4 }}>
        <View style={os.line}><T size="sm" muted style={{ flex: 1 }}>{t('Screens')}</T><T size="sm" weight="600">{String(g.screen_ids.length)}</T></View>
        <WhichScreens ids={g.screen_ids} screens={screens} />
        <View style={os.line}><T size="sm" muted style={{ flex: 1 }}>{t('Campaigns')}</T><T size="sm">{String(plan.data.campaigns.filter((c) => c.state !== 'ended' && c.group_ids.includes(g.id)).length)}</T></View>
        <View style={[os.row, { flexWrap: 'wrap', gap: space.sm, marginTop: 4 }]}>
          <Button small kind="plain" icon="create-outline" label={t('Edit')} onPress={() => open(g.id)} />
          <Button small kind="plain" icon="trash-outline" label={t('Remove')} onPress={() => remove(g)} />
        </View>
      </Card>
    )) : <Empty icon="grid-outline" text={t('No groups yet')} />}
    <Note tone="info">{t('A screen can be in several groups. Each group shows as a button where screens are chosen for a playlist, a time slot or closed hours, and a campaign can be aimed at the group itself.')}</Note>
    <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void qc.invalidateQueries({ queryKey: ['msc'] }); Alert.alert(t(msg)); }} />
  </>;
}
