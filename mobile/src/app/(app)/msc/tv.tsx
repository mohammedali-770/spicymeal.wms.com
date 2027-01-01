// The TV of one screen: what it last said about itself, and the remote control (read again, a picture of the screen,
// start again, clear its files). The TV does what is asked within a minute or two.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { Alert, Image, ScrollView, StyleSheet, View } from 'react-native';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { useMsc } from '@/components/MscTabs';
import { erpPicture } from '@/components/MscUi';
import { Failed, os } from '@/components/OrdersUi';
import { Badge, Button, Card, Loading, Note, PageHead, Screen, T, TopBar, type IconName } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { MS_CMD, MS_CMD_SURE, MS_APP_STATE, MS_PROBLEM, STATE_LABEL, msCommandSays, msOpenCommands, msRoom, msSync, msWhy, screenState, type MsCommandKind, type MsRemote } from '@/lib/msc-core';
import { useSession } from '@/lib/session';
import { color, radius, space } from '@/lib/theme';

const ICON: Record<MsCommandKind, IconName> = { SYNC: 'refresh-outline', SHOT: 'camera-outline', RESTART: 'reload-circle-outline', CLEAR: 'trash-outline' };
const ASKED = 'Asked. The TV does it within a minute or two.';

export default function TvDetails() {
  const { id = '' } = useLocalSearchParams<{ id?: string }>();
  const { t } = useSession();
  const qc = useQueryClient();
  const { o } = useMsc();
  // while a request is open, look again every few seconds, as long as this page is the one looked at
  const focused = useIsFocused();
  const r = useQuery({ queryKey: ['msc', 'remote', id], queryFn: () => api<MsRemote>('GET', `/api/menu-screens/screens/${id}/remote`), enabled: !!id && focused,
    refetchInterval: (q) => (focused && msOpenCommands(q.state.data) ? 6_000 : false) });
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const [busy, setBusy] = useState<MsCommandKind | null>(null);
  const [shot, setShot] = useState<string | null | undefined>(undefined); // undefined while it loads, null when it could not
  const at = r.data?.shot_at;
  useEffect(() => {
    let on = true;
    setShot(undefined);
    if (at) erpPicture(`/api/menu-screens/screens/${id}/shot?v=${encodeURIComponent(at)}`).catch(() => null).then((uri) => { if (on) setShot(uri); });
    return () => { on = false; };
  }, [id, at]);
  const x = o.data?.screens.find((y) => String(y.id) === id);
  const tv = x?.tv;
  const ask = async (kind: MsCommandKind) => {
    const a = await api<{ again?: boolean }>('POST', `/api/menu-screens/screens/${id}/commands`, { kind });
    await qc.invalidateQueries({ queryKey: ['msc', 'remote', id] });
    return a.again ? 'This was already asked. The TV has not done it yet.' : ASKED;
  };
  const press = async (kind: MsCommandKind, label: string) => {
    const sure = MS_CMD_SURE[kind];
    if (sure) { setSheet({ title: t(label), ok: t(label), done: ASKED, danger: true, fields: [], intro: t(sure), save: async () => { const said = await ask(kind); return said === ASKED ? undefined : said; } }); return; }
    setBusy(kind);
    try { Alert.alert(t(await ask(kind))); } catch (e) { Alert.alert(t('Not sent'), t((e as Error).message)); } finally { setBusy(null); }
  };
  const time = (v?: string | null) => (v ? fmtDateTime(v) : '—');
  const line = (label: string, value: ReactNode) => <View style={os.line}><T size="sm" muted style={{ flex: 1 }}>{t(label)}</T>{typeof value === 'string' ? <T size="sm" weight="500" style={{ flexShrink: 1 }}>{value}</T> : value}</View>;
  const [state, tone] = x ? STATE_LABEL[screenState(x)] : STATE_LABEL.never;
  return (
    <Screen>
      <TopBar title={t('TV details')} icon="tv-outline" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={os.wrap}>
        <PageHead title={t('TV details')} sub={x ? `${x.branch_name} · ${t('Screen')} ${x.slot}${x.name ? ` · ${x.name}` : ''}` : undefined} icon="tv-outline" />
        {o.isPending ? <Loading /> : o.isError ? <Failed error={o.error} retry={() => { void o.refetch(); }} /> : !x || !tv ? <Note tone="warn">{t('No TV is linked to this screen')}</Note> : <>
          <Card title={t('Status')} right={<Badge label={t(state)} tone={tone} />} bodyStyle={{ gap: 4 }}>
            {msSync(x) ? <T size="xs" muted>{t(msSync(x)!)}</T> : null}
            {msWhy(x).map((w) => <T key={w} size="xs" color={color.warn}>{t(w)}</T>)}
            {line('Last report', time(tv.last_seen_at))}
            {line('The TV says it plays', x.last_playing || t('Nothing'))}
            {line('Files on the TV', tv.files_total == null ? '—' : `${tv.files_ready ?? 0} / ${tv.files_total}`)}
            {line('Free room on the TV', msRoom(tv.free_mb))}
            {line('Problem', tv.problem ? t(MS_PROBLEM[tv.problem] ?? 'The TV reported a problem with a file') : t('None'))}
            {tv.problem ? line('Since', time(tv.problem_at)) : null}
            {line('App running since', time(tv.up_since))}
            {line('TV', tv.model || '—')}
            {line('System##tv', tv.os || '—')}
            {line('App##tv', tv.app_version || '—')}
            {MS_APP_STATE[tv.app_state ?? ''] ? line('App updates', t(MS_APP_STATE[tv.app_state!])) : null}
            {line('Linked on', `${time(tv.linked_at)}${tv.linked_by_name ? ` · ${tv.linked_by_name}` : ''}`)}
            <T size="xs" muted>{t('The TV reports every five minutes. A TV that is switched off shows as offline.')}</T>
          </Card>
          <Card title={t('Remote control')} bodyStyle={{ gap: space.sm }}>
            {x.active ? <>
              {MS_CMD.map(([k, l]) => <Button key={k} kind="plain" icon={ICON[k]} label={t(l)} busy={busy === k} onPress={() => { void press(k, l); }} />)}
              <T size="xs" muted>{t('The TV does what you ask within a minute or two. A TV that is switched off or has no internet does not get it, and the request is dropped after half an hour.')}</T>
            </> : <T size="sm" muted>{t('This screen is switched off. Switch it on to use the remote control.')}</T>}
          </Card>
          {at ? <Card title={t('Picture of the screen##screen')} bodyStyle={{ gap: 4 }}>
            <View style={s.shot}>{shot ? <Image source={{ uri: shot }} style={StyleSheet.absoluteFill} resizeMode="contain" accessibilityLabel={t('Picture of the screen##screen')} />
              : shot === undefined ? <Loading /> : <T size="sm" color="#fff">{t('The picture could not be loaded')}</T>}</View>
            <T size="xs" muted>{`${t('Picture taken')} ${time(at)}`}</T>
          </Card> : null}
          <Card title={t('Asked of this TV')} bodyStyle={{ gap: space.sm }}>
            {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : r.data.commands.length ? r.data.commands.map((c) => {
              const says = msCommandSays(c);
              return (
                <View key={c.id} style={s.cmd}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <T size="sm" weight="500">{t(MS_CMD.find(([k]) => k === c.kind)?.[1] ?? c.kind)}</T>
                    <T size="xs" muted>{[time(c.created_at), c.by_name].filter(Boolean).join(' · ')}</T>
                    {says.why ? <T size="xs" color={color.bad}>{t(says.why)}</T> : null}
                  </View>
                  <Badge label={t(says.label)} tone={says.tone} />
                </View>
              );
            }) : <T size="sm" muted>{t('Nothing was asked of this TV yet')}</T>}
          </Card>
        </>}
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg, other) => { setSheet(null); Alert.alert(t(other ?? msg)); }} />
    </Screen>
  );
}

const s = StyleSheet.create({
  shot: { width: '100%', aspectRatio: 16 / 9, backgroundColor: '#111', borderRadius: radius.md, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  cmd: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingBottom: space.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: color.line },
});
