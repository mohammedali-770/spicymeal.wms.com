// One conversation, native: chat bubbles, the request's steps and buttons, and the reply box.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { openScreen } from '@/components/Launcher';
import { Avatar, PeopleField } from '@/components/PeoplePicker';
import { Badge, Button, Loading, Note, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { chatItems, dayWord, due, systemLine, type Option, type ThreadDetail } from '@/lib/inbox-core';
import { useSession } from '@/lib/session';
import { color, font, radius, space, text } from '@/lib/theme';

const hhmm = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Riyadh' });

export default function Conversation() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, lang, user } = useSession();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  // Reading a conversation marks it read on the server, so it is only fetched while it is on screen: a reply that
  // arrives while another screen is on top stays unread.
  const focused = useIsFocused();
  const q = useQuery({ queryKey: ['thread', id], queryFn: () => api<ThreadDetail>('GET', `/api/inbox/${id}`), enabled: focused, refetchInterval: focused ? 10_000 : false });
  const [reply, setReply] = useState('');
  const [sending, setSending] = useState(false);
  const [sheet, setSheet] = useState<null | 'done' | 'cancel' | 'pass' | 'add'>(null);
  const listRef = useRef<FlatList>(null);
  const me = user?.id ?? 0;
  const back = () => (router.canGoBack() ? router.back() : router.replace('/inbox'));
  const count = q.data?.posts.length ?? 0;
  // New posts scroll to the end only when the person is already near it (like the website), or on opening and after their own reply.
  const nearEnd = useRef(true);
  useEffect(() => { if (count && nearEnd.current) setTimeout(() => listRef.current?.scrollToEnd({ animated: false }), 50); }, [count]);

  const refresh = async () => { await q.refetch(); void qc.invalidateQueries({ queryKey: ['inbox'] }); };
  const act = async (path: string, body: unknown, done?: string) => {
    try {
      await api('POST', `/api/inbox/${id}/${path}`, body);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      if (done) Alert.alert(t(done));
      await refresh();
    } catch (e) { Alert.alert(t('Something went wrong'), t((e as Error).message)); }
  };
  const send = async () => {
    if (!reply.trim() || sending) return;
    setSending(true);
    try { await api('POST', `/api/inbox/${id}/reply`, { body: reply }); setReply(''); nearEnd.current = true; await refresh(); } catch (e) { Alert.alert(t('Not sent'), t((e as Error).message)); } finally { setSending(false); }
  };

  if (q.isPending) return <Screen><TopBar title={t('Messages & requests')} icon="chatbubbles" onBack={back} /><Loading /></Screen>;
  if (q.isError || !q.data) {
    return (
      <Screen>
        <TopBar title={t('Messages & requests')} icon="chatbubbles" onBack={back} />
        <View style={{ padding: space.lg, gap: space.md }}><Note tone="bad">{t(q.error?.message ?? 'Something went wrong')}</Note><Button label={t('Try again')} onPress={() => { void q.refetch(); }} /></View>
      </Screen>
    );
  }
  const d = q.data, th = d.thread, c = d.can;
  const items = chatItems(d, me);
  const isReq = th.kind === 'REQUEST';
  const doneOrCancelled = th.status !== 'OPEN';
  const dd = isReq && th.status === 'OPEN' && th.due_date ? due(th.due_date, th.late) : null;

  return (
    <Screen>
      <TopBar title={th.subject} icon={isReq ? 'checkbox' : 'chatbubbles'} onBack={back} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={0}>
        <FlatList
          ref={listRef}
          data={items}
          onScroll={(e) => { const n = e.nativeEvent; nearEnd.current = n.contentSize.height - n.contentOffset.y - n.layoutMeasurement.height < 120; }}
          scrollEventThrottle={100}
          keyExtractor={(x, i) => (x.type === 'day' ? `d${x.day}` : `p${x.post.id}`) + i}
          contentContainerStyle={{ padding: space.lg, gap: 6 }}
          ListHeaderComponent={(
            <View style={{ gap: space.md, marginBottom: space.md }}>
              <View style={{ gap: 4 }}>
                <View style={[s.rowWrap]}>
                  {isReq ? <Badge label={t('Request')} tone="violet" dot={false} /> : <Badge label={t('Message')} tone="plain" dot={false} />}
                  {th.priority === 'URGENT' && th.status === 'OPEN' ? <Badge label={t('Urgent')} tone="bad" /> : null}
                </View>
                <T muted size="sm">{t(isReq ? 'Request from {a} to {b}' : 'Message from {a} to {b}', { a: th.created_by_name ?? '—', b: th.to_label })}</T>
              </View>
              {isReq ? (
                <View style={[s.panel, th.late && { borderColor: color.bad }]}>
                  <Step done label={t('Asked by')} value={th.created_by_name ?? '—'} icon="person" />
                  <Step done={doneOrCancelled} now={!doneOrCancelled} label={t('With')} value={th.assignee_id ? (th.assignee_id === me ? t('You') : th.assignee_name ?? '') : t('Anyone in {x}', { x: th.to_label })} icon="time" />
                  <Step done={th.status === 'DONE'} bad={th.status === 'CANCELLED'} label={t(th.status === 'DONE' ? 'Done' : th.status === 'CANCELLED' ? 'Cancelled' : 'Not done yet')}
                    value={doneOrCancelled ? `${th.closed_by_name ?? ''}${th.closed_at ? ` · ${fmtDate(th.closed_at)} ${hhmm(th.closed_at)}` : ''}` : dd ? `${t(dd.word)}${dd.showDate ? ` ${fmtDate(th.due_date!)}` : ''}` : t('No due date')}
                    icon={th.status === 'CANCELLED' ? 'close' : 'checkmark'} last />
                  <View style={s.actions}>
                    {c.take ? <Button small label={t('I’ll do it')} onPress={() => act('take', {}, 'It is with you now')} /> : null}
                    {c.done ? <Button small kind={c.take ? 'plain' : 'primary'} icon="checkmark" label={t('Mark done')} onPress={() => setSheet('done')} /> : null}
                    {c.pass ? <Button small kind="plain" icon="send" label={t('Pass on')} onPress={() => setSheet('pass')} /> : null}
                    {c.reopen ? <Button small kind="plain" label={t('Open again')} onPress={() => act('status', { status: 'OPEN' })} /> : null}
                    {c.cancel ? <Button small kind="plain" label={t('Cancel request')} onPress={() => setSheet('cancel')} /> : null}
                  </View>
                </View>
              ) : null}
              <View style={s.rowWrap}>
                {d.members.slice(0, 8).map((m) => <View key={m.id} style={[s.member, !m.active && { opacity: 0.5 }]}><Avatar name={m.name} size={22} /><T size="xs">{m.name}</T></View>)}
                {d.members.length > 8 ? <T size="xs" muted>+{d.members.length - 8}</T> : null}
                {!isReq ? <Pressable onPress={() => setSheet('add')} style={s.member} accessibilityRole="button"><Ionicons name="person-add-outline" size={16} color={color.accent} /><T size="xs" weight="600" color={color.accent}>{t('Add people')}</T></Pressable> : null}
              </View>
              {th.link ? (
                <Pressable onPress={() => openScreen(th.link!, user?.role)} style={s.linkCard} accessibilityRole="link">
                  <Ionicons name="document-text-outline" size={18} color={color.accent} /><T weight="600" color={color.accent}>{t('Open the page this is about')}</T>
                </Pressable>
              ) : null}
            </View>
          )}
          renderItem={({ item }) => {
            if (item.type === 'day') {
              const w = dayWord(item.day);
              return <View style={s.day}><T size="xs" weight="600" muted>{w ? t(w) : fmtDate(item.day)}</T></View>;
            }
            const p = item.post;
            const sep = item.firstNew ? <View style={s.newSep}><View style={s.newLine} /><T size="xxs" weight="700" color={color.accent}>{t('New')}</T><View style={s.newLine} /></View> : null;
            if (p.kind === 'FORWARD' || p.kind === 'STATUS') {
              const l = systemLine(p);
              return (
                <View>
                  {sep}
                  <View style={[s.sys, l.tone === 'ok' && { backgroundColor: color.okSoft }, l.tone === 'bad' && { backgroundColor: color.badSoft }]}>
                    <T size="sm" color={l.tone === 'ok' ? color.ok : l.tone === 'bad' ? color.bad : color.ink2} style={{ flex: 1 }}>{t(l.phrase, l.vars)}</T>
                    <T size="xxs" muted>{hhmm(p.created_at)}</T>
                  </View>
                  {p.body ? <T size="sm" muted style={{ paddingHorizontal: space.md }}>{p.body}</T> : null}
                </View>
              );
            }
            const mine = p.user_id === me;
            return (
              <View>
                {sep}
                <View style={[s.msg, mine && s.msgMe]}>
                  {!mine ? <Avatar name={p.name ?? '?'} size={28} /> : null}
                  <View style={[s.bubble, mine ? s.bubbleMe : s.bubbleThem]}>
                    {!mine ? <T size="xs" weight="700" color={color.accent}>{p.name ?? '—'}</T> : null}
                    <T color={mine ? '#fff' : color.ink}>{p.body}</T>
                    <View style={s.foot}>
                      {p.kind === 'WHATSAPP' ? <T size="xxs" color={mine ? 'rgba(255,255,255,0.8)' : color.ok}>{t('via WhatsApp')}</T> : null}
                      <T size="xxs" color={mine ? 'rgba(255,255,255,0.75)' : color.ink4}>{hhmm(p.created_at)}</T>
                    </View>
                  </View>
                </View>
              </View>
            );
          }}
          ListFooterComponent={(
            <Pressable onPress={() => act('archive', { archived: !th.archived }, th.archived ? 'Back in your list' : 'Put away — it comes back when someone writes').then(() => { if (!th.archived) back(); })} style={s.archive} accessibilityRole="button">
              <Ionicons name={th.archived ? 'arrow-undo-outline' : 'archive-outline'} size={16} color={color.ink3} />
              <T size="sm" muted>{t(th.archived ? 'Bring back' : 'Put it away')}</T>
            </Pressable>
          )}
        />
        <View style={[s.composer, { paddingBottom: Math.max(insets.bottom, space.sm) }]}>
          <TextInput value={reply} onChangeText={setReply} multiline maxLength={4000} placeholder={t('Write a reply…')} placeholderTextColor={color.ink4}
            style={[s.input, { fontFamily: font(lang, '400'), textAlign: lang === 'ar' ? 'right' : 'left' }]} accessibilityLabel={t('Reply')} />
          <Pressable onPress={send} disabled={!reply.trim() || sending} style={[s.sendBtn, (!reply.trim() || sending) && { opacity: 0.45 }]} accessibilityRole="button" accessibilityLabel={t('Send')}>
            <Ionicons name="send" size={18} color="#fff" style={lang === 'ar' ? { transform: [{ scaleX: -1 }] } : undefined} />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
      <ActionSheet kind={sheet} onClose={() => setSheet(null)} onDone={async (note, to) => {
        const k = sheet;
        setSheet(null);
        if (k === 'done') await act('status', { status: 'DONE', note }, 'Marked done — everyone in it is told');
        if (k === 'cancel') await act('status', { status: 'CANCELLED', note }, 'Request cancelled');
        if (k === 'pass') await act('forward', { to, note }, 'Passed on');
        if (k === 'add') await act('forward', { to, note }, 'Added');
      }} />
    </Screen>
  );
}

function Step({ label, value, icon, done, now, bad, last }: { label: string; value: string; icon: 'person' | 'time' | 'checkmark' | 'close'; done?: boolean; now?: boolean; bad?: boolean; last?: boolean }) {
  const bg = bad ? color.bad : done ? color.ok : now ? color.accent : color.line3;
  return (
    <View style={s.step}>
      <View style={{ alignItems: 'center' }}>
        <View style={[s.stepDot, { backgroundColor: bg }]}><Ionicons name={icon} size={13} color="#fff" /></View>
        {!last ? <View style={s.stepLine} /> : null}
      </View>
      <View style={{ flex: 1, paddingBottom: last ? 0 : space.sm }}>
        <T size="xs" muted>{label}</T>
        <T weight="600">{value}</T>
      </View>
    </View>
  );
}

// Mark done / cancel (an optional note), pass on / add people (who, and an optional note).
function ActionSheet({ kind, onClose, onDone }: { kind: null | 'done' | 'cancel' | 'pass' | 'add'; onClose: () => void; onDone: (note: string, to: unknown[]) => void }) {
  const { t, lang } = useSession();
  const [note, setNote] = useState('');
  const [to, setTo] = useState<Option[]>([]);
  useEffect(() => { if (kind) { setNote(''); setTo([]); } }, [kind]);
  if (!kind) return null;
  const who = kind === 'pass' || kind === 'add';
  const title = { done: 'Mark this request done?', cancel: 'Cancel this request?', pass: 'Pass this request on', add: 'Add people to this conversation' }[kind];
  const ok = { done: 'Mark done', cancel: 'Cancel request', pass: 'Pass on', add: 'Add' }[kind];
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.scrim}>
        <View style={s.sheet}>
          <T size="lg" weight="700">{t(title)}</T>
          {who ? (
            <>
              <PeopleField value={to} onChange={setTo} />
              <T size="sm" muted>{t('They see the whole conversation.')}</T>
            </>
          ) : null}
          <TextInput value={note} onChangeText={setNote} multiline maxLength={2000} placeholder={t(kind === 'cancel' ? 'Why? (optional)' : 'Note (optional)')} placeholderTextColor={color.ink4}
            style={[s.note, { fontFamily: font(lang, '400'), textAlign: lang === 'ar' ? 'right' : 'left' }]} />
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <Button kind="plain" label={t('Back')} onPress={onClose} style={{ flex: 1 }} />
            <Button label={t(ok)} disabled={who && !to.length} onPress={() => onDone(note, to.map((o) => o.to))} style={{ flex: 1 }} />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const s = StyleSheet.create({
  rowWrap: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  panel: { backgroundColor: color.panel, borderRadius: 16, padding: space.lg, borderWidth: 1, borderColor: color.line, gap: 0 },
  step: { flexDirection: 'row', gap: space.md },
  stepDot: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  stepLine: { width: 2, flex: 1, backgroundColor: color.line2, marginVertical: 2 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.md },
  member: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 14, backgroundColor: color.chip },
  linkCard: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md, borderRadius: 12, backgroundColor: color.accentSoft },
  day: { alignSelf: 'center', paddingHorizontal: 12, paddingVertical: 4, borderRadius: 10, backgroundColor: color.chip, marginVertical: space.sm },
  newSep: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginVertical: space.sm },
  newLine: { flex: 1, height: 1, backgroundColor: color.rose },
  sys: { flexDirection: 'row', alignItems: 'center', gap: space.sm, alignSelf: 'center', maxWidth: '92%', paddingHorizontal: space.md, paddingVertical: 6, borderRadius: 12, backgroundColor: color.sunk },
  msg: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, maxWidth: '86%' },
  msgMe: { alignSelf: 'flex-end' },
  bubble: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 18, gap: 2, flexShrink: 1 },
  bubbleThem: { backgroundColor: color.panel, borderWidth: 1, borderColor: color.line, borderBottomStartRadius: 6 },
  bubbleMe: { backgroundColor: color.accent, borderBottomEndRadius: 6 },
  foot: { flexDirection: 'row', justifyContent: 'flex-end', gap: 6 },
  archive: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: space.lg },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm, paddingHorizontal: space.md, paddingTop: space.sm, backgroundColor: color.panel, borderTopWidth: 1, borderTopColor: color.line },
  input: { flex: 1, minHeight: 42, maxHeight: 140, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 10, borderRadius: 21, backgroundColor: color.sunk, fontSize: text.md, color: color.ink },
  sendBtn: { width: 42, height: 42, borderRadius: 21, backgroundColor: color.accent, alignItems: 'center', justifyContent: 'center' },
  scrim: { flex: 1, backgroundColor: 'rgba(30,20,21,0.5)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: color.bg, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: space.xl, gap: space.md, paddingBottom: 36 },
  note: { minHeight: 90, borderWidth: 1, borderColor: color.line2, borderRadius: radius.md, padding: 12, backgroundColor: '#fff', fontSize: text.base, color: color.ink, textAlignVertical: 'top' },
});
