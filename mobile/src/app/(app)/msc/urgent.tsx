// An urgent message on the TVs: a text, a picture or a playlist on some screens or on all, for a chosen time. It shows
// ahead of everything within about a minute and goes away by itself.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { useLeaveGuard } from '@/components/LeaveGuard';
import { useMsc, useMscPlan, useMscUrgent } from '@/components/MscTabs';
import { MsThumb, ScreenPicker } from '@/components/MscUi';
import { Failed, os } from '@/components/OrdersUi';
import { Toggle } from '@/components/StockUi';
import { Button, Card, Field, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { MS_URGENT_KIND, MS_URGENT_TIME, msUrgentMissing, type MsMedia, type MsUrgentKind } from '@/lib/msc-core';
import { useSession } from '@/lib/session';
import { color, font, radius, space, text } from '@/lib/theme';

export default function Urgent() {
  const { t, lang } = useSession();
  const qc = useQueryClient();
  const { o, pl } = useMsc();
  const plan = useMscPlan();
  const now = useMscUrgent();
  const media = useQuery({ queryKey: ['msc', 'media'], queryFn: () => api<{ media: MsMedia[] }>('GET', '/api/menu-screens/media') });
  const [f, setF] = useState({ kind: 'TEXT' as MsUrgentKind, title: '', body: '', media_id: '', playlist_id: '', minutes: '60', everywhere: false, screen_ids: [] as number[] });
  const set = (x: Partial<typeof f>) => setF((v) => ({ ...v, ...x }));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const release = useLeaveGuard(!!(f.title || f.body || f.media_id || f.playlist_id), 'Leave without sending?', 'The message is not sent.');
  const pics = (media.data?.media ?? []).filter((m) => m.kind === 'IMAGE');
  const lists = (pl.data?.playlists ?? []).filter((x) => x.active);
  const send = async () => {
    const missing = msUrgentMissing(f);
    if (missing) { setErr(missing); return; }
    setBusy(true); setErr('');
    try {
      await api('POST', '/api/menu-screens/urgent', { ...f, minutes: Number(f.minutes), screen_ids: f.everywhere ? [] : f.screen_ids, media_id: f.media_id || null, playlist_id: f.playlist_id || null });
      await qc.invalidateQueries({ queryKey: ['msc'] });
      release();
      Alert.alert(t('Sent. The screens show it within about a minute.'));
      router.back();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Screen>
      <TopBar title={t('Urgent message')} icon="megaphone-outline" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled">
        <PageHead title={t('Urgent message')} icon="megaphone-outline" />
        <Note tone="info">{t('An urgent message shows on the chosen screens within about a minute, ahead of everything else, and goes away by itself when its time is over. When two messages meet on a screen, the one sent last shows. A screen in its closed hours stays black.')}</Note>
        {o.isPending || now.isPending ? <Loading /> : o.isError ? <Failed error={o.error} retry={() => { void o.refetch(); }} /> : now.isError ? <Failed error={now.error} retry={() => { void now.refetch(); }} /> : <>
          <Card bodyStyle={{ gap: space.md }}>
            <Choose label={t('What to show')} value={f.kind} onChange={(v) => set({ kind: v as MsUrgentKind })} options={MS_URGENT_KIND.map(([value, l]) => ({ value, label: t(l) }))} />
            <Choose label={t('How long it shows')} value={f.minutes} onChange={(minutes) => set({ minutes })} options={now.data.minutes.map((n) => ({ value: String(n), label: t(MS_URGENT_TIME[n] ?? `${n} minutes`) }))} />
            {f.kind === 'TEXT' ? <>
              <Field label={t('Title')} value={f.title} onChangeText={(title) => set({ title })} maxLength={80} />
              <View style={{ gap: 6 }}>
                <T size="sm" weight="500" color={color.ink2}>{t('Text under the title')}</T>
                <TextInput value={f.body} onChangeText={(body) => set({ body })} multiline maxLength={400} accessibilityLabel={t('Text under the title')}
                  style={[s.body, { fontFamily: font(lang), textAlign: lang === 'ar' ? 'right' : 'left' }]} />
              </View>
              <T size="xs" muted>{t('Keep it short: it is read from across the room. For English and Arabic together, write one under the other.')}</T>
            </> : f.kind === 'MEDIA' ? (media.isPending ? <Loading /> : media.isError ? <Failed error={media.error} retry={() => { void media.refetch(); }} /> : <>
              <Choose required label={t('Picture##screen')} value={f.media_id} onChange={(media_id) => set({ media_id })} placeholder={t(pics.length ? 'Choose a picture' : 'No pictures yet')} options={pics.map((m) => ({ value: String(m.id), label: m.title }))} />
              {f.media_id ? <MsThumb key={f.media_id} m={pics.find((m) => String(m.id) === f.media_id)} w={192} /> : null}
              <T size="xs" muted>{t('Pictures come from the Pictures & videos tab. To show a video, put it in a playlist and choose the playlist.')}</T>
            </>) : pl.isPending ? <Loading /> : pl.isError ? <Failed error={pl.error} retry={() => { void pl.refetch(); }} /> : <Choose required label={t('Playlist')} value={f.playlist_id} onChange={(playlist_id) => set({ playlist_id })} placeholder={lists.length ? undefined : t('No playlists yet')} options={lists.map((x) => ({ value: String(x.id), label: x.name }))} />}
          </Card>
          <Card title={t('Where it shows')} bodyStyle={{ gap: space.md }}>
            <Toggle on={f.everywhere} label={t('Every screen, also the ones added later')} onChange={(everywhere) => set({ everywhere })} />
            {f.everywhere ? null : <ScreenPicker screens={o.data.screens} groups={plan.data?.groups} value={f.screen_ids} onChange={(screen_ids) => set({ screen_ids })} />}
          </Card>
          {err ? <Note tone="bad">{t(err)}</Note> : null}
          <Button label={t('Show it now')} icon="megaphone-outline" busy={busy} onPress={() => { void send(); }} />
        </>}
      </ScrollView>
    </Screen>
  );
}

const s = StyleSheet.create({
  body: { minHeight: 90, borderWidth: 1, borderColor: color.line2, borderRadius: radius.md, padding: space.md, backgroundColor: color.panel, color: color.ink, fontSize: text.base, textAlignVertical: 'top' },
});
