// A new message or request, native (the website's InboxNew in public/comms.js).
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { DateTimeField } from '@/components/DateTimeField';
import { PeopleField } from '@/components/PeoplePicker';
import { Button, Field, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { quickDates, riyadhToday, type Option } from '@/lib/inbox-core';
import { useSession } from '@/lib/session';
import { color, font, radius, space, text } from '@/lib/theme';

export default function NewThread() {
  const params = useLocalSearchParams<{ kind?: string }>();
  const { t, lang } = useSession();
  const qc = useQueryClient();
  const [kind, setKind] = useState<'MESSAGE' | 'REQUEST'>(params.kind === 'REQUEST' ? 'REQUEST' : 'MESSAGE');
  const [to, setTo] = useState<Option[]>([]);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [dueDate, setDue] = useState('');
  const [urgent, setUrgent] = useState(false);
  const [busy, setBusy] = useState(false);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/inbox'));
  const ok = to.length && subject.trim() && body.trim();
  const one = to.length === 1 && to[0].kind === 'user';

  const send = async () => {
    if (!ok) return;
    setBusy(true);
    try {
      const r = await api<{ id: number }>('POST', '/api/inbox', { kind, to: to.map((o) => o.to), subject, body, due_date: kind === 'REQUEST' ? dueDate || null : null, priority: kind === 'REQUEST' && urgent ? 'URGENT' : 'NORMAL', link: null });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      void qc.invalidateQueries({ queryKey: ['inbox'] });
      router.replace({ pathname: '/inbox/[id]', params: { id: String(r.id) } });
    } catch (e) { Alert.alert(t('Not sent'), t((e as Error).message)); } finally { setBusy(false); }
  };

  return (
    <Screen>
      <TopBar title={t(kind === 'REQUEST' ? 'New request' : 'New message')} icon={kind === 'REQUEST' ? 'add' : 'chatbubble'} onBack={back} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={s.wrap} keyboardShouldPersistTaps="handled">
          <View style={s.choose}>
            {([['REQUEST', 'Request', 'checkbox-outline', 'Ask someone to do something. It stays open — with a due date if you want — until it is marked done.'], ['MESSAGE', 'Message', 'chatbubble-outline', 'Tell or ask something. Nothing to follow up.']] as const).map(([k, l, ic, sub]) => (
              <Pressable key={k} onPress={() => setKind(k)} style={[s.choice, kind === k && s.choiceOn]} accessibilityRole="radio" accessibilityState={{ checked: kind === k }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Ionicons name={ic} size={18} color={kind === k ? color.accent : color.ink3} />
                  <T weight="700" color={kind === k ? color.accent : color.ink}>{t(l)}</T>
                </View>
                <T size="xs" muted>{t(sub)}</T>
              </Pressable>
            ))}
          </View>

          <View style={{ gap: 6 }}>
            <T weight="600" size="sm">{t('To')}</T>
            <PeopleField value={to} onChange={setTo} />
            {kind === 'REQUEST' && to.length ? <T size="xs" muted>{t(one ? 'It goes to this person. They can pass it on to someone else.' : 'Anyone in the group can take it; it stays with whoever does.')}</T> : null}
          </View>

          <Field label={t('Subject')} required value={subject} onChangeText={setSubject} maxLength={150} placeholder={t('For example: Count the cooking oil before Thursday')} />
          <View style={{ gap: 6 }}>
            <T weight="600" size="sm">{t('Message')} <T color={color.bad}>*</T></T>
            <TextInput value={body} onChangeText={setBody} multiline maxLength={4000} placeholder={t('Write what you need…')} placeholderTextColor={color.ink4}
              style={[s.body, { fontFamily: font(lang, '400'), textAlign: lang === 'ar' ? 'right' : 'left' }]} />
          </View>

          {kind === 'REQUEST' ? (
            <>
              <View style={{ gap: 6 }}>
                <T weight="600" size="sm">{t('Needed by')}{dueDate ? ` · ${fmtDate(dueDate)}` : ''}</T>
                <View style={s.chips}>
                  {quickDates().map(([l, v]) => (
                    <Pressable key={l} onPress={() => setDue(v)} style={[s.chip, dueDate === v && s.chipOn]} accessibilityRole="button">
                      <T size="sm" weight="600" color={dueDate === v ? '#fff' : color.ink2}>{t(l)}</T>
                    </Pressable>
                  ))}
                </View>
                {/* any other day, with the phone's own date picker */}
                <View style={[s.chips, { alignItems: 'center' }]}>
                  <T size="sm" muted>{t('Another day')}</T>
                  <DateTimeField mode="date" value={dueDate || riyadhToday()} min={riyadhToday()} onChange={setDue} label={t('Needed by')} />
                </View>
              </View>
              <View style={{ gap: 6 }}>
                <T weight="600" size="sm">{t('How urgent')}</T>
                <View style={s.chips}>
                  {([[false, 'Normal'], [true, 'Urgent']] as const).map(([v, l]) => (
                    <Pressable key={l} onPress={() => setUrgent(v)} style={[s.chip, urgent === v && (v ? s.chipBad : s.chipOn)]} accessibilityRole="radio" accessibilityState={{ checked: urgent === v }}>
                      <T size="sm" weight="600" color={urgent === v ? '#fff' : color.ink2}>{t(l)}</T>
                    </Pressable>
                  ))}
                </View>
              </View>
            </>
          ) : null}

          <Button icon="send" label={t('Send')} onPress={send} busy={busy} disabled={!ok} />
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const s = StyleSheet.create({
  wrap: { padding: space.lg, gap: space.lg, paddingBottom: 60 },
  choose: { flexDirection: 'row', gap: space.sm },
  choice: { flex: 1, padding: space.md, gap: 4, borderRadius: 14, borderWidth: 1.5, borderColor: color.line2, backgroundColor: color.panel },
  choiceOn: { borderColor: color.accent, backgroundColor: color.accentSoft },
  body: { minHeight: 120, borderWidth: 1, borderColor: color.line2, borderRadius: radius.md, padding: 12, backgroundColor: '#fff', fontSize: text.base, color: color.ink, textAlignVertical: 'top' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 14, height: 34, borderRadius: 17, justifyContent: 'center', backgroundColor: color.panel, borderWidth: 1, borderColor: color.line2 },
  chipOn: { backgroundColor: color.accent, borderColor: color.accent },
  chipBad: { backgroundColor: color.bad, borderColor: color.bad },
});
