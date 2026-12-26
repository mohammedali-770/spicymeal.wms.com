// One person on the staff list (the website's #/staff/:id): their details, scheduling facts, schedules and history,
// with edit, "mark as left" and "working again". Nobody is ever deleted.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Failed, os } from '@/components/OrdersUi';
import { KV } from '@/components/StaffUi';
import { Badge, Button, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { SF_DAY, SF_NEVER, SF_RELIEF, SF_ROLE, SF_SCHED, SF_SHIFT, listOf, riyadhToday, staffKeeper, type Person } from '@/lib/staff-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

interface Sched { id: number; name: string; start_date: string; end_date: string; status: string }

export default function StaffPerson() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, lang, user } = useSession();
  const keeper = staffKeeper(user?.role);
  const qc = useQueryClient();
  const r = useQuery({ queryKey: ['staff', 'person', id], queryFn: () => api<Person>('GET', `/api/staff/${encodeURIComponent(id)}`) });
  const sc = useQuery({ queryKey: ['staff', 'schedules', id], queryFn: () => api<{ schedules: Sched[] }>('GET', `/api/schedules?staff=${encodeURIComponent(id)}`) });
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const p = r.data;
  const none = t('Not recorded');
  const leave = () => setSheet({
    title: t('Mark as left'), ok: t('Mark as left'), danger: true, done: 'Saved',
    intro: t('The person stays in the records with everything recorded about them. They only stop appearing among the people working now.'),
    fields: [{ name: 'left_on', label: t('Last day'), kind: 'date', required: true, value: riyadhToday() }, { name: 'reason', label: t('Reason (optional)') }],
    save: async (v) => { await api('POST', `/api/staff/${encodeURIComponent(id)}/leave`, { left_on: v.left_on, reason: v.reason?.trim() ?? '' }); },
  });
  const back = () => setSheet({
    title: t('Working again'), ok: t('Save'), done: 'Saved',
    fields: [{ name: 'reason', label: t('Reason'), required: true }],
    save: async (v) => { await api('POST', `/api/staff/${encodeURIComponent(id)}/return`, { reason: v.reason.trim() }); },
  });
  const f = p?.facts;
  return (
    <Screen>
      <TopBar title={t('Staff')} icon="person-outline" onBack={() => (router.canGoBack() ? router.back() : router.replace('/staff'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); void sc.refetch(); }} tintColor={color.accent} />}>
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : p && f ? <>
          <PageHead title={p.name} sub={p.staff_no} icon="person-outline" />
          <View style={[os.row, { gap: space.sm, flexWrap: 'wrap' }]}>
            {p.status === 'LEFT' ? <Badge label={t('Has left')} tone="plain" /> : <Badge label={t('Active')} tone="ok" />}
            {keeper ? <Button small kind="plain" icon="create-outline" label={t('Edit')} onPress={() => router.push({ pathname: '/staff/edit', params: { id } })} /> : null}
            {!keeper ? null : p.status === 'LEFT' ? <Button small kind="plain" label={t('Working again')} onPress={back} /> : <Button small kind="plain" label={t('Mark as left')} onPress={leave} />}
          </View>
          {p.status === 'LEFT' ? <Note tone="warn">{`${t('Left on')} ${p.left_on ? fmtDate(p.left_on) : '—'}.${p.left_reason ? ` ${p.left_reason}` : ''} ${t('The record is kept and is never deleted.')}`}</Note> : null}
          <Card>
            <KV label={t('Number')} none={none}>{p.staff_no}</KV>
            <KV label={t('Name')} none={none}>{p.name}</KV>
            <KV label={t('Name in English')} none={none}>{p.name_en ?? ''}</KV>
            <KV label={t('Job')} none={none}>{p.job_title ?? ''}</KV>
            <KV label={t('Department')} none={none}>{p.department ?? ''}</KV>
            <KV label={t('Workplace')} none={none}>{p.place ? `${p.place}${p.branch_id ? ` (${t('branch')})` : ''}` : ''}</KV>
            <KV label={t('Note')} none={none}>{p.note ?? ''}</KV>
          </Card>
          <Card title={t('Scheduling facts')} right={<View style={[os.row, { gap: 6 }]}>
            {f.checked ? <Badge label={t('Confirmed')} tone="ok" /> : f.recorded ? <Badge label={t('Not confirmed yet')} tone="warn" /> : null}
            <Button small kind="plain" label={t('Edit facts')} onPress={() => router.push({ pathname: '/staff/facts', params: { id } })} />
          </View>}>
            {f.recorded ? <>
              <KV label={t('Scheduling')} none={none}>{[f.scheduling ? t(SF_SCHED[f.scheduling]) : '', f.status_note ?? ''].filter(Boolean).join(' · ')}</KV>
              <KV label={t('Jobs they can do')} none={none}>{listOf(f.roles, SF_ROLE, t, lang)}</KV>
              <KV label={t('Shifts allowed')} none={none}>{listOf(f.shifts, SF_SHIFT, t, lang)}</KV>
              <KV label={t('Daily hours')} none={none}>{f.daily_hours != null ? String(f.daily_hours) : ''}</KV>
              <KV label={t('Day off')} none={none}>{f.day_off ? t(f.day_off === 'ROTATING' ? 'Rotating' : SF_DAY[f.day_off]) : ''}</KV>
              <KV label={t('Days they cannot work')} none={none}>{listOf(f.cannot_days, SF_DAY, t, lang)}</KV>
              <KV label={t('Covers others')} none={none}>{f.relief ? t(SF_RELIEF[f.relief]) : ''}</KV>
              <KV label={t('Cover order (1 fills a gap first)')} none={none}>{f.cover_rank != null ? String(f.cover_rank) : ''}</KV>
              <KV label={t('Branch shifts they never work')} none={none}>{f.never.map((x) => `${x.label} ${t(SF_NEVER[x.shift ?? ''] ?? '')}`).join(' · ')}</KV>
              <KV label={t('Preferred branches, in order')} none={none}>{f.pref.map((x, i) => `${i + 1}. ${x.label}`).join(' · ')}</KV>
              <KV label={t('Branches they can cover')} none={none}>{f.cover.map((x) => x.label).join(' · ')}</KV>
              <KV label={t('Scheduling note')} none={none}>{f.note ?? ''}</KV>
            </> : <T muted>{t('Nothing is recorded yet. Facts are never guessed.')}</T>}
          </Card>
          {sc.data?.schedules.length ? (
            <Card title={t('Schedules')}>
              {sc.data.schedules.map((x) => (
                <Pressable key={x.id} onPress={() => router.push({ pathname: '/staff/schedule/[id]', params: { id: String(x.id), view: 'person', person: id } })} accessibilityRole="button" style={[os.line, { paddingVertical: 5 }]}>
                  <View style={{ flex: 1 }}><T size="sm" weight="500">{x.name}</T><T size="xs" muted>{`${fmtDate(x.start_date)} – ${fmtDate(x.end_date)}`}</T></View>
                  <Badge label={t(x.status === 'ARCHIVED' ? 'Put away' : 'In use')} tone={x.status === 'ARCHIVED' ? 'plain' : 'ok'} />
                </Pressable>
              ))}
            </Card>
          ) : null}
          <Card title={t('History')}>
            {p.history.length ? p.history.map((h, i) => (
              <View key={i} style={{ paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: color.line, gap: 2 }}>
                <T size="xs" muted>{`${fmtDateTime(h.at)} · ${h.by_name ?? ''}`}</T>
                <T size="sm">{h.summary}</T>
                {(h.details?.changes ?? []).map((c, k) => <T key={k} size="xs" muted>{`${t(c.field)}: ${c.from ?? '—'} → ${c.to ?? '—'}`}</T>)}
                {h.details?.reason ? <T size="xs" muted>{h.details.reason}</T> : null}
              </View>
            )) : <T muted>{t('No history yet.')}</T>}
          </Card>
        </> : null}
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(m) => { setSheet(null); void qc.invalidateQueries({ queryKey: ['staff'] }); Alert.alert(t(m)); }} />
    </Screen>
  );
}
