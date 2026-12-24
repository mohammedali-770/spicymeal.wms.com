// Report a problem / New maintenance job, native (the website's MaintNew).
// Requesters pick the kind of problem, describe it and (drivers must) pick the vehicle; the supervisor also sets
// type, place, technician, contractor and due date.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { DateTimeField } from '@/components/DateTimeField';
import { Button, Field, Loading, Note, Screen, T, TopBar } from '@/components/ui';
import { VoiceRecorder, type Voice } from '@/components/VoiceNote';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import { assetLabel, assetsFor, canSend, catIcon, LOC_LABEL, priorityLabel, type Job, type Meta } from '@/lib/maint-core';
import { useSession } from '@/lib/session';
import { color, font, radius, space, text } from '@/lib/theme';

export default function NewJob() {
  const { asset } = useLocalSearchParams<{ asset?: string }>();
  const { t, lang, user } = useSession();
  const qc = useQueryClient();
  const role = user?.role;
  const sup = role === 'MAINT_SUPERVISOR';
  const drv = role === 'DRIVER';
  const meta = useQuery({ queryKey: ['maint', 'meta'], queryFn: () => api<Meta>('GET', '/api/maint/meta') });
  const [v, setV] = useState({ category: drv ? 'VEHICLE' : '', title: '', description: '', priority: 'NORMAL', asset_id: asset ?? '', kind: 'REQUEST', location_type: 'BRANCH', branch_id: '', tech_id: '', contractor_name: '', due_date: '' });
  const set = (k: keyof typeof v) => (x: string) => setV((o) => ({ ...o, [k]: x }));
  const [busy, setBusy] = useState(false);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/maint'));
  const m = meta.data;
  const assets = m ? assetsFor(m, role) : [];
  // a driver's own vehicle is chosen for them
  useEffect(() => {
    if (!drv || !m) return;
    const mine = assets.find((a) => a.driver_id === user?.driver_id) ?? (assets.length === 1 ? assets[0] : undefined);
    if (mine) setV((o) => (o.asset_id ? o : { ...o, asset_id: String(mine.id) }));
  }, [m]); // eslint-disable-line react-hooks/exhaustive-deps
  const [voice, setVoice] = useState<Voice | null>(null);   // requesters may say the problem instead of typing it
  const ok = canSend(v, role, !!voice);

  const send = async () => {
    if (!ok) return;
    setBusy(true);
    try {
      const body: Record<string, string> = { category: v.category, title: v.title.trim(), description: v.description, priority: v.priority, asset_id: v.asset_id };
      if (voice) Object.assign(body, { voice: voice.voice, voice_seconds: String(voice.voice_seconds) });
      if (sup) Object.assign(body, { kind: v.kind, location_type: v.location_type, branch_id: v.location_type === 'BRANCH' ? v.branch_id : '', tech_id: v.tech_id, contractor_name: v.contractor_name, due_date: v.due_date });
      const j = await api<Job>('POST', '/api/maint/jobs', body);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      void qc.invalidateQueries({ queryKey: ['maint'] });
      router.replace({ pathname: '/maint/[id]', params: { id: String(j.id) } });
    } catch (e) { Alert.alert(t('Not sent'), t((e as Error).message)); } finally { setBusy(false); }
  };

  return (
    <Screen>
      <TopBar title={t(sup ? 'New maintenance job' : 'Report a problem')} icon="construct" onBack={back} />
      {meta.isPending ? <Loading /> : meta.isError ? (
        <View style={{ padding: space.lg, gap: space.md }}><Note tone="bad">{t(meta.error.message)}</Note><Button label={t('Try again')} onPress={() => { void meta.refetch(); }} /></View>
      ) : (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={s.wrap} keyboardShouldPersistTaps="handled">
            <T muted>{t(sup ? 'A request or a mandatory job' : 'Your request goes to the maintenance supervisor')}{!sup && user?.branch_name ? ` · ${user.branch_name}` : ''}</T>

            <View style={{ gap: 8 }}>
              <T weight="600" size="sm">{t('What kind of problem?')} <T color={color.accent}>*</T></T>
              <View style={s.cats}>
                {m!.categories.map((c) => {
                  const on = v.category === c.code;
                  return (
                    <Pressable key={c.code} onPress={() => set('category')(c.code)} style={[s.cat, on && s.catOn]} accessibilityRole="radio" accessibilityState={{ checked: on }}>
                      <Ionicons name={catIcon(c.code) as never} size={22} color={on ? '#fff' : color.accent} />
                      <T size="xs" weight="600" numberOfLines={2} style={{ textAlign: 'center' }} color={on ? '#fff' : color.ink}>{t(c.label)}</T>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {sup ? null : (
              <View style={{ gap: 8 }}>
                <T weight="600" size="sm">{t('Say what is wrong')}</T>
                <VoiceRecorder onChange={setVoice} />
              </View>
            )}
            <Field label={t(sup ? 'Short description' : 'Or type a short description')} required={sup} value={v.title} onChangeText={set('title')} maxLength={150} placeholder={t('e.g. Freezer door light not working')} />
            <View style={{ gap: 6 }}>
              <T size="sm" weight="500" color={color.ink2}>{t('Details (optional)')}</T>
              <TextInput value={v.description} onChangeText={set('description')} multiline maxLength={2000} placeholder={t('Where exactly, since when, anything already tried')} placeholderTextColor={color.ink4}
                style={[s.body, { fontFamily: font(lang), textAlign: lang === 'ar' ? 'right' : 'left' }]} accessibilityLabel={t('Details (optional)')} />
            </View>

            <View style={{ gap: 6 }}>
              <T size="sm" weight="500" color={color.ink2}>{t('Priority')}</T>
              <View style={s.chips}>
                {m!.priorities.map((p) => {
                  const on = v.priority === p;
                  return (
                    <Pressable key={p} onPress={() => set('priority')(p)} style={[s.chip, on && (p === 'URGENT' ? s.chipBad : s.chipOn)]} accessibilityRole="radio" accessibilityState={{ checked: on }}>
                      <T size="sm" weight="600" color={on ? '#fff' : color.ink2}>{t(p === 'URGENT' ? 'Urgent — stops work' : priorityLabel(p))}</T>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {assets.length || drv ? (
              <Choose label={t(drv ? 'Vehicle' : 'Vehicle / equipment (optional)')} required={drv} value={v.asset_id} onChange={set('asset_id')} none={drv ? undefined : '—'} placeholder={t('Select vehicle')}
                options={assets.map((a) => ({ value: String(a.id), label: assetLabel(a), sub: [a.driver_name, sup ? a.branch_name : null].filter(Boolean).join(' · ') || undefined }))} />
            ) : null}

            {sup ? (
              <>
                <View style={{ gap: 6 }}>
                  <T size="sm" weight="500" color={color.ink2}>{t('Type')}</T>
                  <View style={s.chips}>
                    {([['REQUEST', 'Request'], ['MANDATORY', 'Mandatory (supervisor)']] as const).map(([k, l]) => (
                      <Pressable key={k} onPress={() => set('kind')(k)} style={[s.chip, v.kind === k && s.chipOn]} accessibilityRole="radio" accessibilityState={{ checked: v.kind === k }}>
                        <T size="sm" weight="600" color={v.kind === k ? '#fff' : color.ink2}>{t(l)}</T>
                      </Pressable>
                    ))}
                  </View>
                </View>
                <Choose label={t('Where')} required value={v.location_type} onChange={set('location_type')} options={Object.entries(LOC_LABEL).map(([k, l]) => ({ value: k, label: t(l) }))} />
                {v.location_type === 'BRANCH' ? (
                  <Choose label={t('Branch')} required={!v.asset_id} value={v.branch_id} onChange={set('branch_id')} placeholder={t('Select branch')}
                    options={(m!.branches ?? []).map((b) => ({ value: String(b.id), label: b.branch_name }))} />
                ) : null}
                <Choose label={t('Technician')} value={v.tech_id} onChange={set('tech_id')} none={t('— none —')}
                  options={(m!.technicians ?? []).filter((x) => x.active).map((x) => ({ value: String(x.id), label: x.name }))} />
                <Choose label={t('Outside contractor')} value={v.contractor_name} onChange={set('contractor_name')} none={t('— none —')}
                  options={(m!.contractors ?? []).filter((c) => c.active).map((c) => ({ value: c.supplier_name, label: c.supplier_name }))} />
                <View style={{ gap: 6 }}>
                  <T size="sm" weight="500" color={color.ink2}>{t('Due date')}{v.due_date ? ` · ${fmtDate(v.due_date)}` : ''}</T>
                  <View style={[s.chips, { alignItems: 'center' }]}>
                    <DateTimeField mode="date" value={v.due_date || riyadhToday()} min={riyadhToday()} onChange={set('due_date')} label={t('Due date')} />
                    {v.due_date ? <Button small kind="plain" label={t('Clear')} onPress={() => set('due_date')('')} /> : null}
                  </View>
                </View>
              </>
            ) : null}

            <T size="sm" muted>{t(sup ? 'Assigning a technician or contractor sets the job to Assigned.' : 'You can follow the progress under Maintenance.')}</T>
            <Button icon="send" label={t(sup ? 'Create job' : 'Send request')} onPress={send} busy={busy} disabled={!ok} />
          </ScrollView>
        </KeyboardAvoidingView>
      )}
    </Screen>
  );
}

const s = StyleSheet.create({
  wrap: { padding: space.lg, gap: space.lg, paddingBottom: 60 },
  cats: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  cat: { width: '31.5%', flexGrow: 1, minHeight: 78, padding: space.sm, gap: 6, alignItems: 'center', justifyContent: 'center', borderRadius: radius.lg, borderWidth: 1.5, borderColor: color.line2, backgroundColor: color.panel },
  catOn: { backgroundColor: color.accent, borderColor: color.accent },
  body: { minHeight: 96, borderWidth: 1, borderColor: color.line2, borderRadius: radius.md, padding: 12, backgroundColor: '#fff', fontSize: text.base, color: color.ink, textAlignVertical: 'top' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 14, height: 34, borderRadius: 17, justifyContent: 'center', backgroundColor: color.panel, borderWidth: 1, borderColor: color.line2 },
  chipOn: { backgroundColor: color.accent, borderColor: color.accent },
  chipBad: { backgroundColor: color.bad, borderColor: color.bad },
});
