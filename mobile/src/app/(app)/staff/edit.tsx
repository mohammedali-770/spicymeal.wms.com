// Add a person, or edit one (the website's #/staff/new and #/staff/:id/edit). Only what is known is entered; anything left
// empty stays empty. A person works at a branch, or at another workplace (head office, call center…).
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { useLeaveGuard } from '@/components/LeaveGuard';
import { Failed, os } from '@/components/OrdersUi';
import { Button, Card, Field, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import type { Person, StaffOptions } from '@/lib/staff-core';
import { useSession } from '@/lib/session';
import { color, radius, space } from '@/lib/theme';

type Form = { staff_no: string; name: string; name_en: string; job_title: string; department: string; branch_id: string; workplace: string; note: string };
const EMPTY: Form = { staff_no: '', name: '', name_en: '', job_title: '', department: '', branch_id: '', workplace: '', note: '' };

/** Earlier answers to tap instead of typing (the website's datalist). */
function Picks({ list, value, onPick }: { list: string[]; value: string; onPick: (v: string) => void }) {
  const w = value.trim().toLowerCase();
  const shown = list.filter((x) => x.toLowerCase() !== w && (!w || x.toLowerCase().includes(w))).slice(0, 8);
  if (!shown.length) return null;
  return (
    <View style={[os.row, { flexWrap: 'wrap', gap: 6 }]}>
      {shown.map((x) => (
        <Pressable key={x} onPress={() => onPick(x)} style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: radius.lg, borderWidth: 1, borderColor: color.line2 }} accessibilityRole="button">
          <T size="xs" color={color.ink2}>{x}</T>
        </Pressable>
      ))}
    </View>
  );
}

export default function StaffEdit() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { t } = useSession();
  const qc = useQueryClient();
  const o = useQuery({ queryKey: ['staff', 'options'], queryFn: () => api<StaffOptions>('GET', '/api/staff/options') });
  const p = useQuery({ queryKey: ['staff', 'person', id], queryFn: () => api<Person>('GET', `/api/staff/${encodeURIComponent(id!)}`), enabled: !!id });
  const [start, setStart] = useState<Form | null>(id ? null : EMPTY);
  const [v, setV] = useState<Form>(EMPTY);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!id || !p.data || start) return;
    const x = p.data;
    const f = { staff_no: x.staff_no, name: x.name, name_en: x.name_en ?? '', job_title: x.job_title ?? '', department: x.department ?? '', branch_id: x.branch_id ? String(x.branch_id) : '', workplace: x.workplace ?? '', note: x.note ?? '' };
    setStart(f); setV(f);
  }, [id, p.data, start]);
  const dirty = !!start && JSON.stringify(v) !== JSON.stringify(start);
  const release = useLeaveGuard(dirty, t('Leave without saving?'), t('Your changes are not saved yet.'));
  const set = (k: keyof Form) => (x: string) => setV((s) => ({ ...s, [k]: x }));
  const save = async () => {
    if (!v.staff_no.trim() || !v.name.trim()) { Alert.alert(t('Fill in the number and the name.')); return; }
    setBusy(true);
    try {
      const body = { ...v, workplace: v.branch_id ? '' : v.workplace };
      const r = id ? await api<{ id: number }>('PUT', `/api/staff/${encodeURIComponent(id)}`, body) : await api<{ id: number }>('POST', '/api/staff', body);
      await qc.invalidateQueries({ queryKey: ['staff'] });
      release();
      Alert.alert(t('Saved'));
      if (id) router.back(); else router.replace({ pathname: '/staff/[id]', params: { id: String(r.id) } });
    } catch (e) { Alert.alert(t('Not saved'), e instanceof Error ? t(e.message) : String(e)); }
    finally { setBusy(false); }
  };
  const opts = o.data;
  const err = o.error ?? p.error;
  return (
    <Screen>
      <TopBar title={t(id ? 'Edit person' : 'Add a person')} icon="person-add-outline" onBack={() => (router.canGoBack() ? router.back() : router.replace('/staff'))} />
      <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled">
        <PageHead title={t(id ? 'Edit person' : 'Add a person')} sub={id ? p.data?.staff_no : t('Enter only what you know. Anything left empty stays empty.')} icon="person-add-outline" />
        {err ? <Failed error={err} retry={() => { void o.refetch(); if (id) void p.refetch(); }} /> : !opts || !start ? <Loading /> : (
          <Card bodyStyle={{ gap: space.md }}>
            <Field label={t('Staff number')} required value={v.staff_no} onChangeText={set('staff_no')} maxLength={20} autoCapitalize="characters" autoCorrect={false} />
            <Field label={t('Name')} required value={v.name} onChangeText={set('name')} maxLength={120} autoCorrect={false} />
            <Field label={t('Name in English (optional)')} value={v.name_en} onChangeText={set('name_en')} maxLength={120} autoCorrect={false} />
            <View style={{ gap: 6 }}><Field label={t('Job')} value={v.job_title} onChangeText={set('job_title')} maxLength={80} /><Picks list={opts.jobs} value={v.job_title} onPick={set('job_title')} /></View>
            <View style={{ gap: 6 }}><Field label={t('Department')} value={v.department} onChangeText={set('department')} maxLength={80} /><Picks list={opts.departments} value={v.department} onPick={set('department')} /></View>
            <Choose label={t('Works at')} value={v.branch_id} none={t('Not a branch')} onChange={set('branch_id')}
              options={opts.branches.filter((b) => b.active || String(b.id) === v.branch_id).map((b) => ({ value: String(b.id), label: b.branch_name }))} />
            {!v.branch_id ? <View style={{ gap: 6 }}><Field label={t('Other workplace (head office, call center…)')} value={v.workplace} onChangeText={set('workplace')} maxLength={80} /><Picks list={opts.workplaces} value={v.workplace} onPick={set('workplace')} /></View> : null}
            <Field label={t('Note (optional)')} value={v.note} onChangeText={set('note')} maxLength={500} multiline />
            <Button label={t('Save')} icon="checkmark" busy={busy} onPress={() => { void save(); }} />
          </Card>
        )}
      </ScrollView>
    </Screen>
  );
}
