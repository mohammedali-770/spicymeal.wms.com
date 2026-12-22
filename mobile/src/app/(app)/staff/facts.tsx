// A person's scheduling facts (the website's #/staff/:id/facts): what the schedule must know about them. Only what is
// known is filled in; anything left empty stays "not recorded", and the system never guesses.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { useLeaveGuard } from '@/components/LeaveGuard';
import { Failed, os } from '@/components/OrdersUi';
import { MultiChips } from '@/components/StaffUi';
import { Toggle } from '@/components/StockUi';
import { Button, Card, Field, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { SF_DAY, SF_NEVER, SF_RELIEF, SF_ROLE, SF_SCHED, SF_SHIFT, factsBody, factsForm, sameForm, toggle, type FactsForm, type FactsPage } from '@/lib/staff-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function StaffFacts() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useSession();
  const qc = useQueryClient();
  const r = useQuery({ queryKey: ['staff', 'facts', id], queryFn: () => api<FactsPage>('GET', `/api/staff/${encodeURIComponent(id)}/facts`) });
  const [start, setStart] = useState<FactsForm | null>(null);
  const [v, setV] = useState<FactsForm | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (r.data && !start) { const f = factsForm(r.data.facts); setStart(f); setV(f); } }, [r.data, start]);
  const dirty = !!start && !!v && !sameForm(v, start);
  const release = useLeaveGuard(dirty, t('Leave without saving?'), t('Your changes are not saved yet.'));
  const d = r.data;
  const places = d ? d.options.places.filter((x) => x.active || start?.pref.includes(x.ref) || start?.cover.includes(x.ref) || start?.never.some((n) => n.startsWith(`${x.ref}|`))) : [];
  const set = <K extends keyof FactsForm>(k: K, x: FactsForm[K]) => setV((s) => (s ? { ...s, [k]: x } : s));
  const flip = (k: 'roles' | 'shifts' | 'cannot_days' | 'cover' | 'never', order: string[]) => (x: string) => setV((s) => (s ? { ...s, [k]: toggle(s[k], x, order) } : s));
  const opts = (m: Record<string, string>) => Object.entries(m).map(([k, l]) => ({ value: k, label: t(l) }));
  const save = async () => {
    if (!v) return;
    setBusy(true);
    try {
      await api('PUT', `/api/staff/${encodeURIComponent(id)}/facts`, factsBody(v));
      await qc.invalidateQueries({ queryKey: ['staff'] });
      release();
      Alert.alert(t('Saved'));
      router.back();
    } catch (e) { Alert.alert(t('Not saved'), e instanceof Error ? t(e.message) : String(e)); }
    finally { setBusy(false); }
  };
  const neverOpts = places.filter((x) => x.branch).flatMap((x) => ['D', 'N'].map((k) => [`${x.ref}|${k}`, `${x.label} · ${t(SF_NEVER[k])}`] as [string, string]));
  return (
    <Screen>
      <TopBar title={t('Scheduling facts')} icon="calendar-outline" onBack={() => (router.canGoBack() ? router.back() : router.replace({ pathname: '/staff/[id]', params: { id } }))} />
      <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled">
        {r.isPending || (d && !v) ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : d && v ? <>
          <PageHead title={t('Scheduling facts')} sub={`${d.staff.staff_no} · ${d.staff.name}`} icon="calendar-outline" />
          <Note tone="info">{t('Fill in only what you know. Anything left empty stays "not recorded" — the system never guesses.')}</Note>
          <Card bodyStyle={{ gap: space.md }}>
            <Choose label={t('Scheduling')} value={v.scheduling} none={t('Not recorded')} options={opts(SF_SCHED)} onChange={(x) => set('scheduling', x)} />
            <Field label={t('Status note (optional)')} value={v.status_note} onChangeText={(x) => set('status_note', x)} maxLength={300} />
            <Field label={t('Daily hours')} value={v.daily_hours} onChangeText={(x) => set('daily_hours', x)} keyboardType="decimal-pad" maxLength={4} />
            <Choose label={t('Day off')} value={v.day_off} none={t('Not recorded')} options={[{ value: 'ROTATING', label: t('Rotating') }, ...opts(SF_DAY)]} onChange={(x) => set('day_off', x)} />
            <Choose label={t('Covers others\' days off?')} value={v.relief} none={t('Not recorded')} options={opts(SF_RELIEF)} onChange={(x) => set('relief', x)} />
            <Field label={t('Cover order (1 fills a gap first)')} value={v.cover_rank} onChangeText={(x) => set('cover_rank', x)} keyboardType="number-pad" maxLength={2} />
          </Card>
          <Card title={t('Jobs they can do')}><MultiChips options={Object.entries(SF_ROLE).map(([k, l]) => [k, t(l)])} value={v.roles} onChange={flip('roles', Object.keys(SF_ROLE))} /></Card>
          <Card title={t('Shifts allowed')}><MultiChips options={Object.entries(SF_SHIFT).map(([k, l]) => [k, t(l)])} value={v.shifts} onChange={flip('shifts', Object.keys(SF_SHIFT))} /></Card>
          <Card title={t('Days they cannot work')}><MultiChips options={Object.entries(SF_DAY).map(([k, l]) => [k, t(l)])} value={v.cannot_days} onChange={flip('cannot_days', Object.keys(SF_DAY))} /></Card>
          <Card title={t('Preferred branches, in order (where to send them first)')} bodyStyle={{ gap: space.sm }}>
            {[0, 1, 2, 3, 4].map((i) => (
              <Choose key={i} label={String(i + 1)} value={v.pref[i] ?? ''} none="—" options={places.map((x) => ({ value: x.ref, label: x.label }))}
                onChange={(x) => { const next = [...v.pref]; while (next.length <= i) next.push(''); next[i] = x; set('pref', next); }} />
            ))}
          </Card>
          <Card title={t('Branches they can cover')}><MultiChips options={places.map((x) => [x.ref, x.label])} value={v.cover} onChange={flip('cover', places.map((x) => x.ref))} /></Card>
          <Card title={t('Branch shifts they never work')}><MultiChips options={neverOpts} value={v.never} onChange={flip('never', neverOpts.map(([k]) => k))} /></Card>
          <Card bodyStyle={{ gap: space.md }}>
            <Field label={t('Scheduling note')} value={v.note} onChangeText={(x) => set('note', x)} maxLength={1000} multiline />
            <Toggle on={v.checked} onChange={(x) => set('checked', x)} label={t('These facts are confirmed')} tone={color.ok} />
            <Button label={t('Save')} icon="checkmark" busy={busy} disabled={!dirty} onPress={() => { void save(); }} />
            {!dirty ? <T size="xs" muted>{t('Nothing has changed yet.')}</T> : null}
          </Card>
        </> : null}
      </ScrollView>
    </Screen>
  );
}
