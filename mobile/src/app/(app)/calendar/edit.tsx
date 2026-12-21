// A new calendar entry, or changing one (the website's calForm in public/comms.js).
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';
import { DateTimeField } from '@/components/DateTimeField';
import { PeopleField } from '@/components/PeoplePicker';
import { Button, Field, Loading, Note, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { CAL_COLORS, defaults, eventBody, formFrom, REMIND_LABEL, REPEAT_LABEL, VIS_HINT, VIS_LABEL, type CalDetail, type EventForm } from '@/lib/calendar-core';
import { riyadhToday, type Option } from '@/lib/inbox-core';
import { useSession } from '@/lib/session';
import { color, font, radius, space, text } from '@/lib/theme';

export default function EditEntry() {
  const params = useLocalSearchParams<{ id?: string; day?: string }>();
  const { t, lang } = useSession();
  const qc = useQueryClient();
  const editing = !!params.id;
  const existing = useQuery({ queryKey: ['cal-event', params.id], queryFn: () => api<CalDetail>('GET', `/api/calendar/${params.id}`), enabled: editing });
  const today = riyadhToday();
  const start = defaults(params.day && /^\d{4}-\d{2}-\d{2}$/.test(params.day) ? params.day : today, today, new Date(Date.now() + 3 * 3600e3).getUTCHours());
  const [f, setF] = useState<Omit<EventForm, 'share'>>({ title: '', all_day: false, ...start, location: '', notes: '', visibility: 'PRIVATE', repeat: 'NONE', repeat_until: '', remind: '30', color: 'red' });
  const [share, setShare] = useState<Option[]>([]);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(!editing);
  useEffect(() => {
    if (!editing || !existing.data || loaded) return;
    setF(formFrom(existing.data.event));
    setShare(existing.data.invites.map((x) => ({ key: `u${x.user_id}`, to: { user: x.user_id }, label: x.name, sub: '', kind: 'user', find: x.name })));
    setLoaded(true);
  }, [editing, existing.data, loaded]);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => {
    const n = { ...x, [k]: v };
    if (k === 'd0' && n.d1 < n.d0) n.d1 = n.d0;
    if (k === 'all_day' && !editing) { if (v && ['5', '10', '15', '30', '60', '120'].includes(n.remind)) n.remind = '1440'; if (!v && n.remind === '1440') n.remind = '30'; }
    return n;
  });
  const back = () => (router.canGoBack() ? router.back() : router.replace('/calendar'));

  const save = async () => {
    if (!f.title.trim()) return Alert.alert(t('Title is required'));
    setBusy(true);
    try {
      const body = eventBody({ ...f, share: share.map((o) => o.to) });
      if (editing) await api('PUT', `/api/calendar/${params.id}`, body); else await api('POST', '/api/calendar', body);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      void qc.invalidateQueries({ queryKey: ['calendar'] });
      void qc.invalidateQueries({ queryKey: ['cal-event'] });
      back();
    } catch (e) { Alert.alert(t('Not saved'), t((e as Error).message)); } finally { setBusy(false); }
  };

  if (editing && !loaded && existing.isError) {
    return (
      <Screen>
        <TopBar title={t('Change calendar entry')} icon="calendar" onBack={back} />
        <View style={{ padding: space.lg, gap: space.md }}>
          <Note tone="bad">{t(existing.error?.message || 'Something went wrong')}</Note>
          <Button label={t('Try again')} onPress={() => { void existing.refetch(); }} />
        </View>
      </Screen>
    );
  }
  if (editing && !loaded) return <Screen><TopBar title={t('Change calendar entry')} icon="calendar" onBack={back} /><Loading /></Screen>;
  return (
    <Screen>
      <TopBar title={t(editing ? 'Change calendar entry' : 'New calendar entry')} icon="calendar" onBack={back} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={s.wrap} keyboardShouldPersistTaps="handled">
          <Field label={t('Title')} required value={f.title} onChangeText={(v) => set('title', v)} maxLength={150} placeholder={t('For example: Monthly stock count')} />

          <View style={s.card}>
            <View style={s.line}>
              <T weight="600" style={{ flex: 1 }}>{t('All day')}</T>
              <Switch value={f.all_day} onValueChange={(v) => set('all_day', v)} trackColor={{ true: color.accent, false: color.line2 }} thumbColor="#fff" />
            </View>
            <View style={s.sep} />
            <View style={s.line}>
              <T weight="600" style={{ flex: 1 }}>{t('Starts')}</T>
              <DateTimeField mode="date" value={f.d0} onChange={(v) => set('d0', v)} label={t('Starts')} />
              {!f.all_day ? <DateTimeField mode="time" value={f.t0} onChange={(v) => set('t0', v)} label={t('Starts')} /> : null}
            </View>
            <View style={s.line}>
              <T weight="600" style={{ flex: 1 }}>{t('Ends')}</T>
              <DateTimeField mode="date" value={f.d1} min={f.d0} onChange={(v) => set('d1', v)} label={t('Ends')} />
              {!f.all_day ? <DateTimeField mode="time" value={f.t1} onChange={(v) => set('t1', v)} label={t('Ends')} /> : null}
            </View>
          </View>

          <Field label={t('Where (optional)')} value={f.location} onChangeText={(v) => set('location', v)} maxLength={150} />

          <View style={{ gap: 6 }}>
            <T weight="600" size="sm">{t('Who can see it')}</T>
            <View style={s.chips}>
              {(['PRIVATE', 'PEOPLE', 'EVERYONE'] as const).map((k) => (
                <Pressable key={k} onPress={() => set('visibility', k)} style={[s.chip, f.visibility === k && s.chipOn]} accessibilityRole="radio" accessibilityState={{ checked: f.visibility === k }}>
                  <Ionicons name={VIS_LABEL[k][0] as 'lock-closed'} size={14} color={f.visibility === k ? '#fff' : color.ink3} />
                  <T size="sm" weight="600" color={f.visibility === k ? '#fff' : color.ink2}>{t(VIS_LABEL[k][1])}</T>
                </Pressable>
              ))}
            </View>
            <T size="xs" muted>{t(VIS_HINT[f.visibility])}</T>
            {f.visibility === 'PEOPLE' ? <PeopleField value={share} onChange={setShare} /> : null}
          </View>

          <Choice label={t('Repeats')} value={f.repeat} options={REPEAT_LABEL} onChange={(v) => set('repeat', v)} />
          {f.repeat !== 'NONE' ? (
            <View style={s.line}>
              <T weight="600" style={{ flex: 1 }}>{t('Until (optional)')}</T>
              <DateTimeField mode="date" value={f.repeat_until || f.d0} min={f.d0} onChange={(v) => set('repeat_until', v)} label={t('Until (optional)')} />
            </View>
          ) : null}
          <Choice label={t('Reminder')} value={f.remind} options={REMIND_LABEL} onChange={(v) => set('remind', v)} />

          <View style={{ gap: 6 }}>
            <T weight="600" size="sm">{t('Colour')}</T>
            <View style={s.chips}>
              {Object.entries(CAL_COLORS).filter(([k]) => k !== 'request').map(([k, c]) => (
                <Pressable key={k} onPress={() => set('color', k)} style={[s.swatch, { backgroundColor: c }, f.color === k && s.swatchOn]} accessibilityRole="radio" accessibilityLabel={k} accessibilityState={{ checked: f.color === k }}>
                  {f.color === k ? <Ionicons name="checkmark" size={18} color="#fff" /> : null}
                </Pressable>
              ))}
            </View>
          </View>

          <View style={{ gap: 6 }}>
            <T weight="600" size="sm">{t('Notes (optional)')}</T>
            <TextInput value={f.notes} onChangeText={(v) => set('notes', v)} multiline maxLength={2000} style={[s.notes, { fontFamily: font(lang, '400'), textAlign: lang === 'ar' ? 'right' : 'left' }]} />
          </View>

          <Button icon="checkmark" label={t('Save')} onPress={save} busy={busy} disabled={!f.title.trim() || (f.visibility === 'PEOPLE' && !share.length)} />
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

// A short list of choices as chips (repeat, reminder).
function Choice({ label, value, options, onChange }: { label: string; value: string; options: [string, string][]; onChange: (v: string) => void }) {
  const { t } = useSession();
  return (
    <View style={{ gap: 6 }}>
      <T weight="600" size="sm">{label}</T>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
        {options.map(([k, l]) => (
          <Pressable key={k} onPress={() => onChange(k)} style={[s.chip, value === k && s.chipOn]} accessibilityRole="radio" accessibilityState={{ checked: value === k }}>
            <T size="sm" weight="600" color={value === k ? '#fff' : color.ink2}>{t(l)}</T>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { padding: space.lg, gap: space.lg, paddingBottom: 60 },
  card: { backgroundColor: color.panel, borderRadius: 16, padding: space.md, gap: space.sm, borderWidth: 1, borderColor: color.line },
  line: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 40 },
  sep: { height: StyleSheet.hairlineWidth, backgroundColor: color.line2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, height: 34, borderRadius: 17, backgroundColor: color.panel, borderWidth: 1, borderColor: color.line2 },
  chipOn: { backgroundColor: color.accent, borderColor: color.accent },
  swatch: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  swatchOn: { borderWidth: 3, borderColor: color.gold200 },
  notes: { minHeight: 90, borderWidth: 1, borderColor: color.line2, borderRadius: radius.md, padding: 12, backgroundColor: '#fff', fontSize: text.base, color: color.ink, textAlignVertical: 'top' },
});
