// Change one person's day in a schedule (the website's day dialog): a day off, one shift, or two; each with its branch,
// times and a note. Choosing a shift fills in its usual times. The change is kept in the schedule's change log.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { useLeaveGuard } from '@/components/LeaveGuard';
import { Failed, os } from '@/components/OrdersUi';
import { SaidDay, dayName } from '@/components/SchedUi';
import { TimeOrNone } from '@/components/StaffUi';
import { Button, Card, Field, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { SC_KIND, dayBody, dayShift, scIndex, scKey, type DayShift, type SchedPage } from '@/lib/sched-core';
import { useSession } from '@/lib/session';
import { space } from '@/lib/theme';

export default function ScheduleDay() {
  const p = useLocalSearchParams<{ id: string; job: string; staff: string; day: string }>();
  const { t } = useSession();
  const qc = useQueryClient();
  const r = useQuery({ queryKey: ['staff', 'schedule', p.id], queryFn: () => api<SchedPage>('GET', `/api/schedules/${encodeURIComponent(p.id)}`) });
  const d = r.data;
  const who = d?.people.find((x) => x.job === p.job && String(x.staff_id) === p.staff);
  const cur = d ? scIndex(d.shifts).get(scKey(p.job, p.staff, p.day)) ?? [] : [];
  const [start, setStart] = useState<DayShift[] | null>(null);
  const [v, setV] = useState<DayShift[] | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (d && !start) { const f = [dayShift(cur[0]), dayShift(cur[1])]; setStart(f); setV(f); } }, [d, start, cur]);
  const dirty = !!start && !!v && JSON.stringify(v) !== JSON.stringify(start);
  const release = useLeaveGuard(dirty, t('Leave without saving?'), t('Your changes are not saved yet.'));
  if (r.isPending || (d && !v)) return <Wrap t={t}><Loading /></Wrap>;
  if (r.isError || !d || !v) return <Wrap t={t}><Failed error={r.error ?? new Error(t('Not found'))} retry={() => { void r.refetch(); }} /></Wrap>;
  if (!who) return <Wrap t={t}><Note tone="bad">{t('This person is not in this schedule')}</Note></Wrap>;

  const withPlace = p.job !== 'AGENT', usual = d.usual[p.job] ?? {};
  const inPlan = new Set(d.places.map((x) => x.ref));
  const places = [...d.places.map((x) => ({ value: x.ref, label: x.label })), ...d.options.places.filter((x) => x.active && !inPlan.has(x.ref)).map((x) => ({ value: x.ref, label: x.label }))];
  const kinds = (d.kinds[p.job] ?? []).map((k) => ({ value: k, label: t(SC_KIND[k] ?? k) }));
  const set = (i: number, k: keyof DayShift, x: string) => setV((o) => o!.map((y, j) => (j !== i ? y : k === 'kind' ? { ...y, kind: x, from: usual[x]?.[0] ?? '', to: usual[x]?.[1] ?? '' } : { ...y, [k]: x })));
  const out = dayBody(v, p.job);
  const save = async () => {
    if ('error' in out) return;
    setBusy(true);
    try {
      const x = await api<{ changed: boolean; warnings: string[] }>('PUT', `/api/schedules/${encodeURIComponent(p.id)}/day`, { job: p.job, staff_id: Number(p.staff), day: p.day, shifts: out.shifts, reason });
      await qc.invalidateQueries({ queryKey: ['staff', 'schedule', p.id] });
      void qc.invalidateQueries({ queryKey: ['staff', 'schedules'] });
      release();
      Alert.alert(t(x.changed ? 'Saved' : 'Nothing changed'), (x.warnings ?? []).map((w) => t(w)).join('\n') || undefined);
      router.back();
    } catch (e) { Alert.alert(t('Not saved'), e instanceof Error ? t(e.message) : String(e)); }
    finally { setBusy(false); }
  };
  const Block = ({ i }: { i: number }) => {
    const s = v[i];
    return (
      <Card title={t(i ? 'Second shift' : 'Shift')} bodyStyle={{ gap: space.md }}>
        <Choose label={t(i ? 'Second shift' : 'This day')} value={s.kind} none={t(i ? 'No second shift' : 'Day off')} options={kinds} onChange={(x) => set(i, 'kind', x)} />
        {s.kind ? <>
          {withPlace && s.kind !== 'SB' ? <Choose label={t('Branch')} value={s.place} placeholder={t('Choose…')} options={places} onChange={(x) => set(i, 'place', x)} /> : null}
          <TimeOrNone label={t('From')} value={s.from} onChange={(x) => set(i, 'from', x)} />
          <TimeOrNone label={t('To')} value={s.to} onChange={(x) => set(i, 'to', x)} />
          <Field label={t('Note')} value={s.note} onChangeText={(x) => set(i, 'note', x)} maxLength={300} />
        </> : null}
      </Card>
    );
  };
  return (
    <Wrap t={t}>
      <PageHead title={`${who.staff_no} ${who.name}`} sub={dayName(t, p.day)} icon="calendar-outline" />
      <View style={[os.row, { gap: 6, alignItems: 'center', flexWrap: 'wrap' }]}><T size="sm" muted>{t('Now:')}</T><SaidDay list={cur} /></View>
      {Block({ i: 0 })}
      {v[0].kind ? Block({ i: 1 }) : null}
      <Card bodyStyle={{ gap: space.md }}>
        <Field label={t('Why (optional — kept in the change log)')} value={reason} onChangeText={setReason} maxLength={300} />
        {'error' in out ? <Note tone="bad">{t(out.error)}</Note> : null}
        <Button label={t('Save')} icon="checkmark" busy={busy} disabled={!dirty || 'error' in out} onPress={() => { void save(); }} />
        {!dirty ? <T size="xs" muted>{t('Nothing has changed yet.')}</T> : null}
      </Card>
    </Wrap>
  );
}

function Wrap({ t, children }: { t: (p: string) => string; children: ReactNode }) {
  return (
    <Screen>
      <TopBar title={t('Change the day')} icon="calendar-outline" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled">{children}</ScrollView>
    </Screen>
  );
}
