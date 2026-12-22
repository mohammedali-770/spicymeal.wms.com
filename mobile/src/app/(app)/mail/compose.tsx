// Writing an email, native (the website's #/mail/new): a new email, a reply, reply all, a forward, or a draft
// opened again. From (when the person has more than one mailbox), To, Cc, Bcc, subject, the text, and files
// (at most 3 MB in one email). The signature and the email being answered go under the text.
// The app writes plain text; the website has a formatting toolbar.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { ActionBar, Failed, os } from '@/components/OrdersUi';
import { useLeaveGuard } from '@/components/LeaveGuard';
import { Button, Card, Field, Loading, Note, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import {
  asMode, dataSize, forwardHtml, hasRecipient, htmlToText, MAX_FILES, mlSize, MODE_TITLE, plainToHtml, quotedHtml, sigHtml, startFields, whoFull, type Mail,
} from '@/lib/mail-core';
import { pickMailbox, useMailAccounts } from '@/lib/mail-hooks';
import { pickDocument, pickPhoto } from '@/lib/pick-file';
import { useSession } from '@/lib/session';
import { color, font, radius, space, text } from '@/lib/theme';

interface NewFile { name: string; type: string; size: number; data: string }

export default function MailCompose() {
  const { t, lang } = useSession();
  const qc = useQueryClient();
  const q = useLocalSearchParams<{ acc?: string; mode?: string; folder?: string; uid?: string; to?: string }>();
  const mode = asMode(q.mode);
  const acc = useMailAccounts();
  const [accId, setAccId] = useState<string | null>(q.acc ?? null);
  const a = acc.data ? pickMailbox(acc.data, accId) : null;
  const orig = useQuery({
    queryKey: ['mail-message', q.acc, q.folder, q.uid, 'peek'], enabled: !!mode && !!q.acc && !!q.uid,
    queryFn: () => api<Mail>('GET', `/api/mail/${q.acc}/message?` + new URLSearchParams({ folder: q.folder ?? 'INBOX', uid: q.uid ?? '', peek: '1' })),
  });
  const [f, setF] = useState({ to: q.to ?? '', cc: '', bcc: '', subject: '', text: '' });
  const [showCc, setShowCc] = useState(false);
  const [showBcc, setShowBcc] = useState(false);
  const [files, setFiles] = useState<NewFile[]>([]);
  const [keep, setKeep] = useState<{ index: number; name: string; size: number }[]>([]);
  const [draftUid, setDraftUid] = useState<number | null>(mode === 'draft' ? Number(q.uid) : null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState<'send' | 'draft' | null>(null);
  const started = useRef(false);

  // The fields start from the email being answered, forwarded or continued, once it is here.
  useEffect(() => {
    if (started.current || !acc.data || (mode && !orig.data)) return;
    started.current = true;
    const s = startFields(orig.data ?? null, mode, acc.data.accounts.map((x) => x.email));
    setF((x) => ({ ...s, to: s.to || x.to }));
    if (s.cc) setShowCc(true);
    if (s.bcc) setShowBcc(true);
    if (mode === 'draft' && orig.data) setKeep(orig.data.attachments.map((x) => ({ index: x.index, name: x.name, size: x.size })));
  }, [acc.data, orig.data, mode]);

  const set = (k: keyof typeof f) => (v: string) => { setF((x) => ({ ...x, [k]: v })); setDirty(true); };
  const release = useLeaveGuard(dirty, 'Leave without saving?', 'The email you wrote is not sent or saved.');
  const leave = () => (router.canGoBack() ? router.back() : router.replace('/mail'));
  const title = t(MODE_TITLE[mode ?? 'new']);
  const top = <TopBar title={title} icon="create-outline" onBack={leave} />;
  if (acc.isPending || (mode && orig.isPending)) return <Screen>{top}<Loading /></Screen>;
  if (acc.isError || orig.isError) return <Screen>{top}<Failed error={(acc.error ?? orig.error)!} retry={() => { void acc.refetch(); void orig.refetch(); }} /></Screen>;
  if (!a) return <Screen>{top}<View style={os.wrap}><Note tone="warn">{t('No mailbox connected yet')}</Note></View></Screen>;
  const o = orig.data ?? null;
  const sig = mode === 'draft' ? '' : a.signature;
  const used = files.reduce((n, x) => n + x.size, 0);

  const html = () => {
    const fmt = (iso: string) => fmtDateTime(iso);
    const tail = o && (mode === 'reply' || mode === 'all') ? quotedHtml(o, t, fmt) : o && mode === 'forward' ? forwardHtml(o, t, fmt) : '';
    return plainToHtml(f.text) + sigHtml(sig) + tail;
  };
  const payload = () => ({
    to: f.to, cc: f.cc, bcc: f.bcc, subject: f.subject, html: html(),
    attachments: files.map((x) => ({ name: x.name, type: x.type, data: x.data })), draft_uid: draftUid, draft_keep: draftUid ? keep.map((x) => x.index) : [],
    ...(o && (mode === 'reply' || mode === 'all') ? { in_reply_to: o.message_id, references: o.references, reply_uid: o.uid, reply_folder: o.folder } : {}),
    ...(o && mode === 'forward' ? { forward_uid: o.uid, forward_folder: o.folder } : {}),
  });
  const send = async () => {
    if (!hasRecipient(f)) return Alert.alert(t('Add at least one recipient'));
    const go = async () => {
      setBusy('send');
      try {
        await api('POST', `/api/mail/${a.id}/send`, payload());
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        void qc.invalidateQueries({ queryKey: ['mail', a.id] });
        setDirty(false); release();
        Alert.alert(t('Email sent'));
        router.canGoBack() ? router.back() : router.replace('/mail');
      } catch (e) { Alert.alert(t('The email was not sent'), t((e as Error).message)); } finally { setBusy(null); }
    };
    if (!f.subject.trim()) Alert.alert(t('Send without a subject?'), t('The email has no subject.'), [{ text: t('Cancel'), style: 'cancel' }, { text: t('Send'), onPress: () => void go() }]);
    else await go();
  };
  const saveDraft = async () => {
    setBusy('draft');
    try {
      const r = await api<{ uid: number | null }>('POST', `/api/mail/${a.id}/draft`, payload());
      // the new draft holds the new files first, then the ones kept
      // With no number back from the mail host the files stay here, to go with the next save or the send.
      if (r.uid) { setKeep([...files, ...keep].map((x, i) => ({ index: i, name: x.name, size: x.size }))); setFiles([]); } else setKeep([]);
      setDraftUid(r.uid); setDirty(false);
      void qc.invalidateQueries({ queryKey: ['mail', a.id] });
      Alert.alert(t('Draft saved'));
    } catch (e) { Alert.alert(t('Not saved'), t((e as Error).message)); } finally { setBusy(null); }
  };
  const add = async (how: 'file' | 'photo') => {
    try {
      const p = how === 'file' ? await pickDocument(true) : await pickPhoto(false);
      if (!p) return;
      const size = dataSize(p.data);
      if (used + size > MAX_FILES) return Alert.alert(t('Attachments are too large: at most 3 MB in one email'));
      const type = /^data:([^;,]+)/.exec(p.data)?.[1] ?? 'application/octet-stream';
      setFiles((x) => [...x, { name: p.name, type, size, data: p.data }]); setDirty(true);
    } catch (e) { Alert.alert(t((e as Error).message)); }
  };

  return (
    <Screen>
      {top}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 30 }]} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
          <Card>
            {acc.data.accounts.length > 1 && !mode
              ? <Choose label={t('From')} value={String(a.id)} onChange={(v) => setAccId(v)} options={acc.data.accounts.map((x) => ({ value: String(x.id), label: x.from_name ? `${x.from_name} <${x.email}>` : x.email, sub: x.label }))} />
              : <View style={os.row}><T size="sm" weight="500" color={color.ink2}>{t('From')}</T><T weight="600" style={{ flex: 1 }} numberOfLines={1}>{a.email}</T></View>}
            <Field label={t('To')} value={f.to} onChangeText={set('to')} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} placeholder="name@company.com, …" />
            {!showCc || !showBcc ? (
              <View style={os.row}>
                {!showCc ? <Button small kind="plain" label={t('Cc')} onPress={() => setShowCc(true)} /> : null}
                {!showBcc ? <Button small kind="plain" label={t('Bcc')} onPress={() => setShowBcc(true)} /> : null}
              </View>
            ) : null}
            {showCc ? <Field label={t('Cc')} value={f.cc} onChangeText={set('cc')} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} /> : null}
            {showBcc ? <Field label={t('Bcc')} value={f.bcc} onChangeText={set('bcc')} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} /> : null}
            <Field label={t('Subject')} value={f.subject} onChangeText={set('subject')} maxLength={300} />
            <View style={{ gap: 6 }}>
              <T size="sm" weight="500" color={color.ink2}>{t('Message')}</T>
              <TextInput value={f.text} onChangeText={set('text')} multiline textAlignVertical="top" accessibilityLabel={t('Message')}
                autoFocus={mode === 'reply' || mode === 'all'} placeholderTextColor={color.ink4}
                style={[s.body, { fontFamily: font(lang), textAlign: lang === 'ar' ? 'right' : 'left' }]} />
            </View>
            {sig ? <View style={s.sig}><T size="xs" muted>{t('Signature')}</T><T size="sm" color={color.ink2}>{htmlToText(sig)}</T></View> : null}
            {o && mode !== 'draft' ? (
              <View style={s.sig}>
                <T size="xs" muted>{t(mode === 'forward' ? 'The forwarded email goes under your text' : 'The email you are answering goes under your text')}</T>
                <T size="sm" color={color.ink2} numberOfLines={2}>{whoFull(o.from)} · {o.subject || t('(no subject)')}</T>
              </View>
            ) : null}
          </Card>
          <Card title={t('Attachments')}>
            {mode === 'forward' && o?.attachments.length ? <T size="sm" muted>{t('Attachments of the original email go with it:')} {o.attachments.map((x) => x.name).join(', ')}</T> : null}
            {[...keep.map((x, i) => ({ key: 'k' + i, name: x.name, size: x.size, rm: () => { setKeep((y) => y.filter((_, j) => j !== i)); setDirty(true); } })),
              ...files.map((x, i) => ({ key: 'f' + i, name: x.name, size: x.size, rm: () => setFiles((y) => y.filter((_, j) => j !== i)) }))].map((x) => (
              <View key={x.key} style={os.line}>
                <Ionicons name="document-attach-outline" size={18} color={color.accent} />
                <T size="sm" weight="600" numberOfLines={1} style={{ flex: 1 }}>{x.name}</T>
                <T size="xs" muted>{mlSize(x.size)}</T>
                <Pressable onPress={x.rm} hitSlop={10} accessibilityRole="button" accessibilityLabel={`${t('Remove')} ${x.name}`}><Ionicons name="close-circle" size={20} color={color.ink3} /></Pressable>
              </View>
            ))}
            <View style={os.row}>
              <Button small kind="plain" icon="attach" label={t('Attach files')} onPress={() => void add('file')} />
              <Button small kind="plain" icon="image-outline" label={t('Photo')} onPress={() => void add('photo')} />
            </View>
            <T size="xs" muted>{t('At most 3 MB in one email')}</T>
          </Card>
        </ScrollView>
        <ActionBar>
          <Button kind="plain" label={t('Save draft')} onPress={() => void saveDraft()} busy={busy === 'draft'} disabled={!!busy} style={{ flex: 1 }} />
          <Button icon="paper-plane" label={t('Send')} onPress={() => void send()} busy={busy === 'send'} disabled={!!busy} style={{ flex: 1 }} />
        </ActionBar>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const s = StyleSheet.create({
  body: { minHeight: 180, borderWidth: 1, borderColor: color.line2, borderRadius: radius.md, backgroundColor: color.panel, padding: space.md, fontSize: text.md, color: color.ink },
  sig: { gap: 2, paddingTop: space.sm, borderTopWidth: 1, borderTopColor: color.line },
});
