// Menu Screens tabs: the screens, the playlists, and the pictures and videos.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, View } from 'react-native';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { LoginsSheet, MsThumb } from '@/components/MscUi';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { Stat, Stats } from '@/components/StockUi';
import { Badge, Button, Card, Loading, Note, T } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { MS_ROTATE, STATE_LABEL, msMB, msNow, msSync, msWhy, screenState, type MsLogin, type MsMedia, type MsOverview, type MsPlaylist } from '@/lib/msc-core';
import { checkPick, pickMenuFiles, readPick, uploadMenuFile } from '@/lib/msc-upload';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

const NOTHING = 'Nothing (the screen shows the logo)';
const playlistOptions = (list: MsPlaylist[], cur: number | null | undefined, t: (s: string) => string, none = true) => [
  ...(none ? [{ value: '', label: t(NOTHING) }] : []),
  ...list.filter((x) => x.active || x.id === cur).map((x) => ({ value: String(x.id), label: x.name })),
];

export function useMsc() {
  const o = useQuery({ queryKey: ['msc', 'overview'], queryFn: () => api<MsOverview>('GET', '/api/menu-screens') });
  const pl = useQuery({ queryKey: ['msc', 'playlists'], queryFn: () => api<{ playlists: MsPlaylist[] }>('GET', '/api/menu-screens/playlists') });
  return { o, pl };
}

export function MscScreens() {
  const { t } = useSession();
  const qc = useQueryClient();
  const { o, pl } = useMsc();
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const [made, setMade] = useState<MsLogin[] | null>(null);
  if (o.isPending || pl.isPending) return <Loading />;
  if (o.isError) return <Failed error={o.error} retry={() => { void o.refetch(); }} />;
  if (pl.isError) return <Failed error={pl.error} retry={() => { void pl.refetch(); }} />;
  const d = o.data, lists = pl.data.playlists;
  const edit = (id: number) => {
    const x = d.screens.find((y) => y.id === id)!;
    setSheet({
      title: `${x.branch_name} · ${t('Screen')} ${x.slot}`, ok: t('Save'), done: 'Saved',
      fields: [
        { name: 'name', label: t('Name (optional, for example "Left of the counter")'), value: x.name ?? '' },
        { name: 'playlist_id', label: t('Usual playlist'), kind: 'choose', value: x.playlist_id == null ? '' : String(x.playlist_id), options: playlistOptions(lists, x.playlist_id, t) },
        { name: 'rotate', label: t('How the TV is mounted'), kind: 'choose', required: true, value: String(x.rotate ?? 0), options: Object.entries(MS_ROTATE).map(([value, l]) => ({ value, label: t(l) })) },
        { name: 'active', label: t('Switched on'), kind: 'choose', required: true, value: x.active ? 'yes' : 'no',
          options: [{ value: 'yes', label: t('Yes') }, { value: 'no', label: t('No (the screen is signed out and cannot sign in)') }] },
      ],
      save: async (v) => { await api('PUT', `/api/menu-screens/screens/${x.id}`, { name: v.name ?? '', playlist_id: v.playlist_id || null, rotate: Number(v.rotate), active: v.active === 'yes' }); },
    });
  };
  const newPassword = (id: number) => setSheet({
    title: t('New password'), ok: t('Give a new password'), done: '', danger: true, fields: [],
    intro: t('The TV is signed out at once and has to sign in again with the new password. Use this for a new TV, or when a TV should stop playing.'),
    save: async () => { const r = await api<{ made: MsLogin[] }>('POST', `/api/menu-screens/screens/${id}/password`); setMade(r.made); },
  });
  const tot = d.totals;
  return <>
    <Stats>
      <Stat value={String(tot.screens)} label={t('Screens')} />
      <Stat value={String(tot.online)} label={t('Online now')} hot />
      {tot.offline == null ? null : <Stat value={String(tot.offline)} label={t('Offline now')} />}
      {tot.warning == null ? null : <Stat value={String(tot.warning)} label={t('Need a look')} />}
      <Stat value={String(tot.empty)} label={t('With nothing to play')} />
      <Stat value={msMB(tot.storage_bytes)} label={t('Pictures and videos kept')} />
    </Stats>
    <View style={[os.row, { flexWrap: 'wrap', gap: space.sm }]}>
      <Button small label={t('Add screens')} icon="add" onPress={() => router.push('/msc/add')} />
      <Button small kind="plain" label={t('One playlist for many screens')} icon="albums-outline" disabled={!d.screens.length} onPress={() => router.push({ pathname: '/msc/assign', params: { mode: 'many' } })} />
      <Button small kind="plain" label={t('Add a time slot')} icon="time-outline" disabled={!d.screens.length} onPress={() => router.push({ pathname: '/msc/assign', params: { mode: 'slot' } })} />
    </View>
    {d.screens.length ? null : <Note tone="info">{t('Start by adding the screens: choose the branches, and each branch gets a login for screen 1 and screen 2. Then upload the menu pictures, make a playlist, and give it to the screens.')}</Note>}
    {d.screens.length ? d.screens.map((x) => {
      const [label, tone] = STATE_LABEL[screenState(x)];
      const now = msNow(x);
      return (
        <Card key={x.id} title={`${x.branch_name} · ${t('Screen')} ${x.slot}`} right={<Badge label={t(label)} tone={tone} />} style={x.active ? undefined : { opacity: 0.6 }} bodyStyle={{ gap: 4 }}>
          {x.name || x.rotate ? <T size="xs" muted>{[x.name, x.rotate ? t(MS_ROTATE[String(x.rotate)]) : ''].filter(Boolean).join(' · ')}</T> : null}
          <View style={os.line}><T size="sm" muted style={{ flex: 1 }}>{t('Login')}</T><T size="sm" weight="500">{x.username}</T></View>
          <View style={os.line}>
            <T size="sm" muted style={{ flex: 1 }}>{t('Plays now')}</T>
            <View style={{ alignItems: 'flex-end' }}>
              <T size="sm" weight="600">{now.name ?? t(now.say ?? 'Nothing')}</T>
              {now.why ? <T size="xs" muted>{now.whyName ? `${t(now.why)}: ${now.whyName}` : t(now.why)}</T> : null}
            </View>
          </View>
          <View style={os.line}><T size="sm" muted style={{ flex: 1 }}>{t('Usual playlist')}</T><T size="sm">{`${x.playlist_name ?? '—'}${x.slots ? ` · ${t('Time slots')}: ${x.slots}` : ''}${x.campaigns ? ` · ${t('Campaigns')}: ${x.campaigns}` : ''}`}</T></View>
          {x.closed_from && x.closed_to ? <View style={os.line}><T size="sm" muted style={{ flex: 1 }}>{t('Closed hours')}</T><T size="sm">{`${x.closed_from} – ${x.closed_to}`}</T></View> : null}
          {screenState(x) === 'offline' && x.last_seen_at ? <T size="xs" color={color.warn}>{`${t('Last seen')} ${fmtDateTime(x.last_seen_at)}`}</T> : null}
          {msSync(x) ? <T size="xs" muted>{t(msSync(x)!)}</T> : null}
          {msWhy(x).map((w) => <T key={w} size="xs" color={color.warn}>{t(w)}</T>)}
          <View style={[os.row, { flexWrap: 'wrap', gap: space.sm, marginTop: 4 }]}>
            <Button small kind="plain" icon="create-outline" label={t('Edit')} onPress={() => edit(x.id)} />
            <Button small kind="plain" icon="time-outline" label={t('Times')} onPress={() => router.push({ pathname: '/msc/times', params: { id: String(x.id) } })} />
            <Button small kind="plain" icon="key-outline" label={t('New password')} onPress={() => newPassword(x.id)} />
          </View>
        </Card>
      );
    }) : null}
    <Note tone="info">{t('Setting up a TV: open the ERP website in the TV’s browser (or on a small Android TV box plugged into it) and sign in with the screen’s login. It then plays by itself, keeps the pictures and videos on the TV so it goes on playing when the internet is down, and checks for changes every minute. Times follow Riyadh time.')}</Note>
    <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void qc.invalidateQueries({ queryKey: ['msc'] }); if (msg) Alert.alert(t(msg)); }} />
    <LoginsSheet made={made} onClose={() => setMade(null)} />
  </>;
}

export function MscPlaylists() {
  const { t } = useSession();
  const { pl } = useMsc();
  const media = useQuery({ queryKey: ['msc', 'media'], queryFn: () => api<{ media: MsMedia[] }>('GET', '/api/menu-screens/media') });
  if (pl.isPending) return <Loading />;
  if (pl.isError) return <Failed error={pl.error} retry={() => { void pl.refetch(); }} />;
  const noMedia = !!media.data && !media.data.media.length;
  const open = (id?: number) => (noMedia ? Alert.alert(t('Upload pictures or videos first')) : router.push(id ? { pathname: '/msc/playlist', params: { id: String(id) } } : '/msc/playlist'));
  return <>
    <View style={os.row}><View style={{ flex: 1 }} /><Button small label={t('New playlist')} icon="add" onPress={() => open()} /></View>
    {pl.data.playlists.length ? pl.data.playlists.map((x) => (
      <Card key={x.id} title={x.name} right={x.active ? undefined : <Badge label={t('Switched off')} tone="plain" />} style={x.active ? undefined : { opacity: 0.6 }} bodyStyle={{ gap: 4 }}>
        <View style={os.line}><T size="sm" muted style={{ flex: 1 }}>{t('Pictures')}</T><T size="sm">{String(x.pictures)}</T></View>
        <View style={os.line}><T size="sm" muted style={{ flex: 1 }}>{t('Videos')}</T><T size="sm">{String(x.videos)}</T></View>
        <View style={os.line}><T size="sm" muted style={{ flex: 1 }}>{t('Pictures play for')}</T><T size="sm">{`${x.picture_seconds} ${t('seconds')}${x.videos ? ` + ${t('videos')}` : ''}`}</T></View>
        <View style={os.line}><T size="sm" muted style={{ flex: 1 }}>{t('Screens (usual + time slots)')}</T><T size="sm">{`${x.screens}${x.slot_screens ? ` + ${x.slot_screens}` : ''}`}</T></View>
        <View style={[os.row, { marginTop: 4 }]}><Button small kind="plain" icon="create-outline" label={t('Edit')} onPress={() => open(x.id)} /></View>
      </Card>
    )) : <Empty icon="albums-outline" text={t('No playlists yet')} />}
  </>;
}

export function MscFiles() {
  const { t } = useSession();
  const qc = useQueryClient();
  const r = useQuery({ queryKey: ['msc', 'media'], queryFn: () => api<{ media: MsMedia[] }>('GET', '/api/menu-screens/media') });
  const [say, setSay] = useState('');
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const upload = async () => {
    let files;
    try { files = await pickMenuFiles(); } catch (e) { Alert.alert(t((e as Error).message)); return; }
    let ok = 0;
    const bad: string[] = [];
    for (const [i, f] of files.entries()) {
      try {
        const bad1 = checkPick(f);
        if (bad1) throw new Error(bad1);
        setSay(`${t('Uploading')} ${i + 1}/${files.length}: ${f.name}`);
        await uploadMenuFile(await readPick(f), (n, parts) => setSay(`${t('Uploading')} ${i + 1}/${files.length}: ${f.name}${parts > 1 ? ` (${n + 1}/${parts})` : ''}`));
        ok += 1;
      } catch (e) { bad.push(`${f.name}: ${t((e as Error).message)}`); }
    }
    setSay('');
    if (ok) await qc.invalidateQueries({ queryKey: ['msc'] });
    if (ok || bad.length) Alert.alert(ok ? `${t('Uploaded')}: ${ok}` : t('Not sent'), bad.join('\n'));
  };
  const rename = (m: MsMedia) => setSheet({
    title: t('Rename'), ok: t('Save'), done: 'Saved', fields: [{ name: 'title', label: t('Title'), required: true, value: m.title }],
    save: async (v) => { await api('PUT', `/api/menu-screens/media/${m.id}`, { title: v.title }); },
  });
  const remove = (m: MsMedia) => (m.playlists ? Alert.alert(t('A playlist uses this. Take it out of the playlist first.')) : setSheet({
    title: t('Remove'), ok: t('Remove'), done: 'Removed', danger: true, fields: [], intro: t('The file is deleted to free the space. This cannot be undone.'),
    save: async () => { await api('POST', `/api/menu-screens/media/${m.id}/remove`); },
  }));
  return <>
    <View style={os.row}>
      <T size="sm" muted style={{ flex: 1 }}>{say}</T>
      <Button small label={t('Upload pictures or videos')} icon="cloud-upload-outline" busy={!!say} onPress={() => { void upload(); }} />
    </View>
    <Note tone="info">{t('Pictures up to 15 MB (JPEG, PNG or WebP), videos up to 60 MB (MP4 or WebM). Every TV keeps its own copy, so smaller files reach the branches faster.')}</Note>
    {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : r.data.media.length ? r.data.media.map((m) => (
      <Card key={m.id} bodyStyle={{ gap: space.sm }}>
        <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'center' }}>
          <MsThumb m={m} w={120} />
          <View style={{ flex: 1, gap: 2 }}>
            <T weight="600">{m.title}</T>
            <T size="xs" muted>{`${t(m.kind === 'VIDEO' ? 'Video' : 'Picture')} · ${msMB(m.size)}`}</T>
            <T size="xs" muted>{`${t('Playlists using it')}: ${m.playlists}`}</T>
          </View>
        </View>
        <View style={[os.row, { gap: space.sm }]}>
          <Button small kind="plain" icon="create-outline" label={t('Rename')} onPress={() => rename(m)} />
          <Button small kind="plain" icon="trash-outline" label={t('Remove')} onPress={() => remove(m)} />
        </View>
      </Card>
    )) : <Empty icon="images-outline" text={t('Nothing uploaded yet')} />}
    <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void qc.invalidateQueries({ queryKey: ['msc'] }); Alert.alert(t(msg)); }} />
  </>;
}
