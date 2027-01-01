// One conversation with a customer, native (the website's #/social/:id): what they wrote, what was answered, the AI's
// prepared answer, and the reply box. A comment or a review is answered in public; a comment can also get one private reply.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Alert, KeyboardAvoidingView, Linking, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { useLeaveGuard } from '@/components/LeaveGuard';
import { ActionBar, Failed, os } from '@/components/OrdersUi';
import { Badge, Button, Card, Loading, Note, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { openAttachment } from '@/lib/mail-file';
import { IG_TOPIC } from '@/lib/mkt-core';
import { useSession } from '@/lib/session';
import { SO_ABOUT, SO_FILE, SO_PLATFORM, SO_REASON, SO_STATUS, soKind, soNextText, soStars, soStart, type SoConnections, type SoMessage, type SoThread } from '@/lib/social-core';
import { color, font, radius, space, text as size } from '@/lib/theme';

export default function CustomerConversation() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, lang } = useSession();
  const qc = useQueryClient();
  const focused = useIsFocused();
  const key = ['social', 'thread', id];
  const q = useQuery({ queryKey: key, queryFn: () => api<SoThread>('GET', `/api/social/threads/${id}`), enabled: focused, refetchInterval: focused ? 20_000 : false });
  const con = useQuery({ queryKey: ['social', 'connections'], queryFn: () => api<SoConnections>('GET', '/api/social/connections') });
  const [words, setWords] = useState('');
  const start = useRef('');
  const [busy, setBusy] = useState<string | null>(null);
  const d = q.data;
  useEffect(() => {
    if (!d) return;
    const next = soStart(d), was = start.current;
    start.current = next;
    setWords((w) => soNextText(w, was, next));
  }, [d]);
  const typed = words !== start.current;
  useLeaveGuard(typed && !!words.trim(), 'Leave this reply?', 'What you typed here and have not sent will be lost.');
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const count = d?.messages.length ?? 0;
  useEffect(() => { if (count) setTimeout(() => scroll.current?.scrollToEnd({ animated: false }), 60); }, [count]);

  const back = () => (router.canGoBack() ? router.back() : router.replace('/social'));
  const top = <TopBar title={d?.thread.customer_name ?? t('Customer')} icon="chatbubble-ellipses-outline" onBack={back} />;
  if (q.isPending) return <Screen>{top}<Loading /></Screen>;
  if (!d) return <Screen>{top}<Failed error={q.error ?? new Error('Something went wrong')} retry={() => { void q.refetch(); }} /></Screen>;
  const th = d.thread, open = th.status === 'OPEN';

  const run = async (name: string, fn: () => Promise<void>, title = 'Something went wrong') => {
    setBusy(name);
    try { await fn(); } catch (e) { Alert.alert(t(title), t((e as Error).message)); } finally { setBusy(null); }
  };
  const take = (n: SoThread) => { qc.setQueryData(key, n); void qc.invalidateQueries({ queryKey: ['social', 'list'] }); };
  const put = (body: object) => run('put', async () => take(await api<SoThread>('PUT', `/api/social/threads/${id}`, body)), 'Not saved');
  const send = (isPrivate: boolean) => run(isPrivate ? 'private' : 'send', async () => {
    const text = words.trim();
    if (!text) throw new Error('Write the reply first');
    let n: SoThread;
    try { n = await api<SoThread>('POST', `/api/social/threads/${id}/reply`, { text, private: isPrivate }); } catch (e) { void q.refetch(); throw e; }
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    start.current = ''; setWords('');
    take(n);
  }, 'Not sent');
  const suggest = () => {
    const go = () => run('suggest', async () => { const r = await api<{ draft: string }>('POST', `/api/social/threads/${id}/draft`, {}); setWords(r.draft); });
    if (!typed || !words.trim()) { void go(); return; }
    Alert.alert(t('Replace what you typed?'), t('The AI writes a new answer in its place. Nothing is sent.'), [{ text: t('Cancel##go back'), style: 'cancel' }, { text: t('Replace'), onPress: () => { void go(); } }]);
  };
  const hide = () => {
    const go = () => run('hide', async () => take(await api<SoThread>('POST', `/api/social/threads/${id}/hide`, { hidden: !th.hidden })));
    if (th.hidden) { void go(); return; }
    Alert.alert(t('Hide this comment?'), t('Other people will no longer see it under the post. You can show it again later.'), [{ text: t('Cancel##go back'), style: 'cancel' }, { text: t('Hide'), style: 'destructive', onPress: () => { void go(); } }]);
  };
  const site = th.platform === 'WEBSITE';
  const go = (url: string) => { Linking.openURL(url).catch(() => Alert.alert(t('Something went wrong'))); };
  const [word, tone] = SO_STATUS[th.status] ?? SO_STATUS.OPEN;

  return (
    <Screen>
      {top}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView ref={scroll} contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
          <View style={s.tags}>
            <Badge dot={false} label={t(SO_PLATFORM[th.platform] ?? th.platform)} />
            <Badge dot={false} label={t(soKind(th))} />
            {th.about ? <Badge dot={false} label={t(SO_ABOUT[th.about] ?? SO_ABOUT.OTHER)} /> : null}
            {th.rating ? <T color={color.goldInk}>{soStars(th.rating)}</T> : null}
            <Badge tone={tone} label={t(word)} />
            {th.hidden ? <Badge label={t('Hidden')} /> : null}
            {th.place ? <T size="sm" muted>{th.place}</T> : null}
          </View>
          {th.post_text ? <T size="sm" muted numberOfLines={3}>{th.post_text}</T> : null}
          <Card>
            <Choose label={t('Subject')} value={th.topic ?? ''} placeholder={t('Not chosen')} onChange={(v) => { void put({ topic: v }); }} options={d.topics.map((k) => ({ value: k, label: t(IG_TOPIC[k] ?? k) }))} />
            <Choose label={t('Branch')} value={th.branch_id ? String(th.branch_id) : ''} none={t('Not chosen')} onChange={(v) => { void put({ branch_id: v }); }} options={d.branches.map((b) => ({ value: String(b.id), label: b.branch_name }))} />
            <View style={s.tags}>
              {th.status === 'CLOSED' || (site && th.status === 'ANSWERED') ? <Button small kind="plain" label={t('Open again')} busy={busy === 'put'} onPress={() => { void put({ status: 'OPEN' }); }} />
                : <Button small kind="plain" icon="checkmark" label={t('Close')} busy={busy === 'put'} onPress={() => { void put({ status: 'CLOSED' }); }} />}
              {th.platform === 'INSTAGRAM' && th.kind === 'COMMENT' ? <Button small kind="plain" label={t(th.hidden ? 'Show the comment again' : 'Hide the comment')} busy={busy === 'hide'} onPress={hide} /> : null}
              {th.post_url ? <Button small kind="plain" icon="open-outline" label={t('Open the post')} onPress={() => { Linking.openURL(th.post_url!).catch(() => Alert.alert(t('Something went wrong'))); }} /> : null}
            </View>
          </Card>
          {d.messages.map((m) => <Bubble key={m.id} m={m} />)}
          {open && th.ai_state === 'PERSON' ? <Note tone="warn">{`${t('Needs a person')}: ${t(SO_REASON[th.ai_reason ?? ''] ?? SO_REASON.UNSURE)}`}</Note>
            : open && th.ai_state === 'DRAFT' ? <Note tone="ok">{t('The AI wrote the answer below. Check it, change it if needed, then press Send.')}</Note>
              : open && (th.ai_state === 'PENDING' || th.ai_state === 'WORKING') ? <Note>{t('The AI is reading this conversation. Its answer comes within a minute or two.')}</Note> : null}
          {th.ai_hold && d.ai_mode === 'AUTO' ? <Note action={<Button small kind="plain" label={t('Let the AI answer again')} onPress={() => { void put({ ai_hold: false }); }} />}>{t('A person is answering this chat. The AI stays out of it until the chat is closed or handed back.')}</Note> : null}
          {site ? <>
            <Note>{t('This came from the website’s contact form. Answer the customer by phone or e-mail, then press Answered.')}</Note>
            <View style={s.tags}>
              {th.phone ? <Button small icon="call-outline" label={`${t('Call')} \u2066${th.phone}\u2069`} onPress={() => go(`tel:${th.phone}`)} /> : null}
              {th.email ? <Button small kind="plain" icon="mail-outline" label={th.email} onPress={() => go(`mailto:${th.email}`)} /> : null}
              {open ? <Button small kind="plain" icon="checkmark" label={t('Answered')} busy={busy === 'put'} onPress={() => { void put({ status: 'ANSWERED' }); }} /> : null}
            </View>
          </> : d.answer.ok ? <>
            <T size="sm" weight="500" color={color.ink2}>{t('Your reply')}</T>
            <TextInput value={words} onChangeText={setWords} multiline maxLength={4000} textAlignVertical="top" accessibilityLabel={t('Your reply')} style={[s.input, { fontFamily: font(lang) }]} />
            <T size="sm" muted>{th.kind === 'DM' ? `${t('You can answer until')} ${d.answer.until ? fmtDateTime(d.answer.until) : ''}` : t(th.kind === 'REVIEW'
              ? 'Everyone can read this reply on Google Maps. A new reply takes the place of the old one.' : 'Everyone can read this reply under the comment. Move complaints to a private reply.')}</T>
            <View style={s.tags}>
              {th.kind === 'COMMENT' && d.answer.private_ok ? <Button small kind="plain" label={t('Reply privately')} busy={busy === 'private'} disabled={!!busy} onPress={() => { void send(true); }} /> : null}
              {con.data?.ai_ready ? <Button small kind="plain" icon="sparkles-outline" label={t('Suggest an answer (AI)')} busy={busy === 'suggest'} disabled={!!busy} onPress={suggest} /> : null}
            </View>
          </> : <Note>{t('More than 24 hours have passed since the customer’s last message, so the platform no longer allows a reply here. When the customer writes again, you can answer.')}</Note>}
        </ScrollView>
        {d.answer.ok ? <ActionBar><Button icon="send" label={t(th.kind === 'DM' ? 'Send' : 'Reply in public')} busy={busy === 'send'} disabled={!!busy || !words.trim()} onPress={() => { void send(false); }} style={{ flex: 1 }} /></ActionBar> : null}
      </KeyboardAvoidingView>
    </Screen>
  );
}

function Bubble({ m }: { m: SoMessage }) {
  const { t } = useSession();
  const [opening, setOpening] = useState(false);
  const out = m.direction === 'OUT';
  const kind = m.file_kind ? SO_FILE[m.file_kind] ?? 'File' : 'File';
  const view = async () => {
    setOpening(true);
    try { await openAttachment(`/api/social/messages/${m.id}/file`, `${m.file_kind ?? 'file'}-${m.id}${{ image: '.jpg', audio: '.ogg', video: '.mp4' }[m.file_kind ?? ''] ?? ''}`, { image: 'image/jpeg', audio: 'audio/ogg', video: 'video/mp4' }[m.file_kind ?? ''] ?? 'application/octet-stream'); } catch (e) { Alert.alert(t('Something went wrong'), t((e as Error).message)); } finally { setOpening(false); }
  };
  const meta = [fmtDateTime(m.at), out ? (m.by_ai ? t('AI') : m.by_name ?? t('Answered on the platform')) : '', m.private_reply ? t('Private reply') : '', m.status === 'SENDING' ? t('Sending…') : ''].filter(Boolean).join(' · ');
  return (
    <View style={[s.msg, out && { alignSelf: 'flex-end', alignItems: 'flex-end' }]}>
      <View style={[s.bubble, out ? s.out : s.in]}><T color={out ? '#fff' : color.ink}>{m.body || t(kind)}</T></View>
      {m.has_file ? <Button small kind="plain" icon="document-outline" label={t('View the file')} busy={opening} onPress={() => { void view(); }} /> : null}
      <T size="xs" muted>{meta}</T>
      {m.status === 'FAILED' ? <T size="xs" weight="600" color={color.bad}>{`${t('Not sent')} · ${t(m.error ?? '')}`}</T> : null}
    </View>
  );
}

const s = StyleSheet.create({
  tags: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  msg: { alignSelf: 'flex-start', alignItems: 'flex-start', maxWidth: '86%', gap: 4 },
  bubble: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 18 },
  in: { backgroundColor: color.panel, borderWidth: 1, borderColor: color.line, borderBottomStartRadius: 6 },
  out: { backgroundColor: color.accent, borderBottomEndRadius: 6 },
  input: { minHeight: 110, borderWidth: 1, borderColor: color.line2, borderRadius: radius.md, backgroundColor: color.panel, padding: space.md, fontSize: size.md, color: color.ink },
});
