// One email, native (the reading pane of the website's #/mail): who it is from and to, reply / reply all /
// forward (or continue writing a draft), mark unread, flag, move, delete, the attachments, and the email itself.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { MailBody } from '@/components/MailBody';
import { Failed } from '@/components/OrdersUi';
import { Avatar } from '@/components/PeoplePicker';
import { Button, Loading, Note, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { folderWord, hasRemotePictures, mlSize, who, whoFull, type Mail, type MailList } from '@/lib/mail-core';
import { openAttachment } from '@/lib/mail-file';
import { useSession } from '@/lib/session';
import { color, radius, space } from '@/lib/theme';

export default function MailMessage() {
  const { t } = useSession();
  const qc = useQueryClient();
  const { acc, folder = 'INBOX', uid } = useLocalSearchParams<{ acc: string; folder?: string; uid: string }>();
  const m = useQuery({ queryKey: ['mail-message', acc, folder, uid], queryFn: () => api<Mail>('GET', `/api/mail/${acc}/message?` + new URLSearchParams({ folder, uid })) });
  // The folders come from the list the person came from (already fetched).
  const lists = qc.getQueriesData<MailList>({ queryKey: ['mail', Number(acc)] });
  const cached = lists.map(([, d]) => d).find((d) => d && d.folder === folder)?.folders ?? lists.map(([, d]) => d).find(Boolean)?.folders;
  // Opened straight from a link: the folder's first page is fetched for its folder list.
  const own = useQuery({
    queryKey: ['mail', Number(acc), folder, 1, '', '0'], enabled: !cached,
    queryFn: () => api<MailList>('GET', `/api/mail/${acc}/messages?` + new URLSearchParams({ folder, page: '1', search: '', unread: '' })),
  });
  const folders = cached ?? own.data?.folders ?? [];
  const here = folders.find((f) => f.path === folder);
  const [flagged, setFlagged] = useState<boolean | null>(null);
  const [moving, setMoving] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [fileBusy, setFileBusy] = useState<number | null>(null);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/mail'));
  const done = (msg: string) => { void qc.invalidateQueries({ queryKey: ['mail', Number(acc)] }); void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); Alert.alert(msg); back(); };
  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try { await fn(); } catch (e) { Alert.alert(t('Not saved'), t((e as Error).message)); } finally { setBusy(null); }
  };
  const write = (mode: string) => router.push({ pathname: '/mail/compose', params: { acc, mode, folder, uid } });

  if (m.isPending) return <Screen><TopBar title={t('Email')} icon="mail-outline" onBack={back} /><Loading /></Screen>;
  if (m.isError) return <Screen><TopBar title={t('Email')} icon="mail-outline" onBack={back} /><Failed error={m.error} retry={() => void m.refetch()} /></Screen>;
  const e = m.data;
  const isFlagged = flagged ?? e.flagged;
  const trash = here?.special === 'trash';
  const isDraft = here?.special === 'drafts' || e.draft;

  const del = () => {
    const go = () => run('delete', async () => {
      const r = await api<{ deleted: boolean }>('POST', `/api/mail/${acc}/move`, { folder, uid: Number(uid), delete: true });
      done(t(r.deleted ? 'Email deleted' : 'Moved to Deleted'));
    });
    if (!trash) return void go();
    Alert.alert(t('Delete this email for good?'), t('It is removed from the mail host and cannot be brought back.'), [{ text: t('Cancel'), style: 'cancel' }, { text: t('Delete for good'), style: 'destructive', onPress: () => void go() }]);
  };

  return (
    <Screen>
      <TopBar title={t('Email')} icon="mail-outline" onBack={back} />
      <ScrollView style={s.top} contentContainerStyle={{ padding: space.lg, gap: space.sm }}>
        <T size="lg" weight="700">{e.subject || t('(no subject)')}</T>
        <View style={s.row}>
          <Avatar name={who(e.from) || '?'} size={38} />
          <View style={{ flex: 1, gap: 1 }}>
            <T weight="600" numberOfLines={2}>{whoFull(e.from)}</T>
            <T size="xs" muted numberOfLines={3}>{t('To')}: {whoFull(e.to)}{e.cc.length ? ` · ${t('Cc')}: ${whoFull(e.cc)}` : ''}</T>
            {e.date ? <T size="xs" muted>{fmtDateTime(e.date)}</T> : null}
          </View>
        </View>
        <View style={s.acts}>
          {isDraft ? <Button small icon="create-outline" label={t('Continue writing')} onPress={() => write('draft')} /> : <>
            <Button small kind="plain" icon="arrow-undo-outline" label={t('Reply')} onPress={() => write('reply')} />
            <Button small kind="plain" icon="people-outline" label={t('Reply all')} onPress={() => write('all')} />
            <Button small kind="plain" icon="arrow-redo-outline" label={t('Forward')} onPress={() => write('forward')} />
          </>}
        </View>
        <View style={s.acts}>
          <Tool icon="mail-unread-outline" label={t('Mark unread')} busy={busy === 'unread'} onPress={() => run('unread', async () => {
            await api('POST', `/api/mail/${acc}/flags`, { folder, uid: Number(uid), seen: false }); done(t('Marked unread'));
          })} />
          <Tool icon={isFlagged ? 'star' : 'star-outline'} on={isFlagged} label={t(isFlagged ? 'Flagged' : 'Flag for follow-up')} busy={busy === 'flag'} onPress={() => run('flag', async () => {
            await api('POST', `/api/mail/${acc}/flags`, { folder, uid: Number(uid), flagged: !isFlagged }); setFlagged(!isFlagged);
            void qc.invalidateQueries({ queryKey: ['mail', Number(acc)] });
          })} />
          {folders.length > 1 ? <Tool icon="folder-open-outline" on={moving} label={t('Move to…')} onPress={() => setMoving(!moving)} /> : null}
          <Tool icon="trash-outline" danger label={t(trash ? 'Delete for good' : 'Delete')} busy={busy === 'delete'} onPress={del} />
        </View>
        {moving ? (
          <View style={s.acts}>
            {folders.filter((f) => f.path !== folder).map((f) => {
              const w = folderWord(f);
              return <Button key={f.path} small kind="plain" label={w.phrase ? t(w.phrase) : w.name} busy={busy === 'move:' + f.path} onPress={() => run('move:' + f.path, async () => {
                await api('POST', `/api/mail/${acc}/move`, { folder, uid: Number(uid), to: f.path }); done(t('Email moved'));
              })} />;
            })}
          </View>
        ) : null}
        {e.attachments.length ? (
          <View style={s.acts}>
            {e.attachments.map((f) => (
              <Pressable key={f.index} style={({ pressed }) => [s.file, pressed && { opacity: 0.7 }]} disabled={fileBusy != null} accessibilityRole="button" accessibilityLabel={`${t('Open')} ${f.name}`}
                onPress={async () => {
                  setFileBusy(f.index);
                  try { await openAttachment(`/api/mail/${acc}/attachment?` + new URLSearchParams({ folder, uid, index: String(f.index) }), f.name, f.type); }
                  catch (x) { Alert.alert(t('Could not open the attachment'), t((x as Error).message)); } finally { setFileBusy(null); }
                }}>
                <Ionicons name={fileBusy === f.index ? 'hourglass-outline' : 'document-attach-outline'} size={16} color={color.accent} />
                <T size="sm" weight="600" numberOfLines={1} style={{ maxWidth: 200 }}>{f.name}</T>
                <T size="xs" muted>{mlSize(f.size)}</T>
              </Pressable>
            ))}
          </View>
        ) : null}
        {hasRemotePictures(e.html) ? <Note tone="info">{t('Pictures from the internet are not shown, to keep your mailbox private. Pictures sent inside the email are shown.')}</Note> : null}
      </ScrollView>
      <View style={s.body}><MailBody mail={e} /></View>
    </Screen>
  );
}

function Tool({ icon, label, onPress, on, danger, busy }: { icon: string; label: string; onPress: () => void; on?: boolean; danger?: boolean; busy?: boolean }) {
  const c = danger ? color.bad : on ? color.accent : color.ink2;
  return (
    <Pressable onPress={onPress} disabled={busy} style={({ pressed }) => [s.tool, on && { borderColor: color.accent }, (pressed || busy) && { opacity: 0.6 }]}
      accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: !!on, busy: !!busy }}>
      <Ionicons name={icon as never} size={16} color={c} />
      <T size="sm" weight="600" color={c}>{label}</T>
    </Pressable>
  );
}

const s = StyleSheet.create({
  top: { flexGrow: 0, maxHeight: '55%', borderBottomWidth: 1, borderBottomColor: color.line },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  acts: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tool: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, height: 32, borderRadius: 16, backgroundColor: color.panel, borderWidth: 1, borderColor: color.line2 },
  file: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, height: 34, borderRadius: radius.md, backgroundColor: color.goldTint, borderWidth: 1, borderColor: color.line2 },
  body: { flex: 1, backgroundColor: '#fff' },
});
