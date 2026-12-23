// One schedule (the website's #/staff/schedules/:id): by day for each person, by branch, one person's whole schedule,
// what to look at, the change log and how a draft was built. A schedule in use is changed one day of one person at a
// time (each change is logged and can be put back); a draft starts being used when "Start using it" is pressed.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Chips, Failed, os } from '@/components/OrdersUi';
import { BuildReport, KindChip, SaidDay, STATE_BADGE, dayName } from '@/components/SchedUi';
import { KV } from '@/components/StaffUi';
import { Stat, Stats } from '@/components/StockUi';
import { Badge, Button, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { SC_DOW3, SC_FOR, SC_JOB, SC_JOB1, SC_KIND, SC_VIEWS, atPlace, byLabel, placeRows, riyadhDay, scDM, scDow, scIndex, scKey, scWeeks, schedState, supportOrder, timeOf, weekOf,
  type SchedChange, type SchedPage, type SchedView, type Shift } from '@/lib/sched-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function Schedule() {
  const p = useLocalSearchParams<{ id: string; view?: string; job?: string; person?: string }>();
  const id = p.id;
  const { t, lang } = useSession();
  const qc = useQueryClient();
  const r = useQuery({ queryKey: ['staff', 'schedule', id], queryFn: () => api<SchedPage>('GET', `/api/schedules/${encodeURIComponent(id)}`) });
  const d = r.data;
  const [view, setView] = useState<SchedView>((SC_VIEWS as readonly string[]).includes(p.view ?? '') ? (p.view as SchedView) : 'people');
  const [job, setJob] = useState(p.job ?? '');
  const [person, setPerson] = useState(p.person ?? '');
  const [day, setDay] = useState('');
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const log = useQuery({ queryKey: ['staff', 'schedule', id, 'changes'], enabled: view === 'log', queryFn: () => api<{ changes: SchedChange[] }>('GET', `/api/schedules/${encodeURIComponent(id)}/changes`) });
  useEffect(() => {
    if (!d) return;
    const pj = d.people.find((x) => String(x.staff_id) === person)?.job;
    if (!d.jobs.includes(job)) setJob(person && pj ? pj : d.jobs[0] ?? '');
    if (!day || !d.days.includes(day)) setDay(d.days.includes(riyadhDay()) ? riyadhDay() : d.days[0] ?? '');
  }, [d, job, person, day]);
  const comma = lang === 'ar' ? '، ' : ', ';
  if (r.isPending || (d && (!job || !day) && d.days.length && d.jobs.length)) return <Shell t={t}><Loading /></Shell>;
  if (r.isError || !d) return <Shell t={t}><Failed error={r.error} retry={() => { void r.refetch(); }} /></Shell>;

  const s = d.schedule, L = d.look, state = schedState(s), live = s.status === 'ACTIVE', by = scIndex(d.shifts), weeks = scWeeks(d.days), week = weeks[weekOf(weeks, day)] ?? [];
  const people = d.people.filter((x) => x.job === job), find = (j: string, sid: number) => d.people.find((x) => x.job === j && x.staff_id === sid);
  const refresh = () => qc.invalidateQueries({ queryKey: ['staff', 'schedule', id] }).then(() => qc.invalidateQueries({ queryKey: ['staff', 'schedules'] }));
  const edit = (j: string, sid: number, dd: string) => { if (live) router.push({ pathname: '/staff/schedule/day', params: { id, job: j, staff: String(sid), day: dd } }); };
  const views: [SchedView, string][] = [['people', 'By person'], ...(s.kind === 'BRANCH' ? [['places', 'By branch'] as [SchedView, string]] : []), ['person', 'One person'], ['look', 'To look at'], ['log', 'Change log'],
    ...(d.build ? [['build', 'How it was built'] as [SchedView, string]] : [])];
  const [badge, tone] = STATE_BADGE[state];
  const total = L.support_places * d.days.length;

  // ── actions ──
  const rename = () => setSheet({ title: t('Name of the schedule'), ok: t('Save'), done: 'Saved', fields: [{ name: 'name', label: t('Name'), value: s.name, required: true, max: 120 }],
    save: async (v) => { await api('PUT', `/api/schedules/${s.id}`, { name: v.name }); } });
  const putAway = () => setSheet({ title: t('Put this schedule away?'), ok: t('Put it away'), done: 'Saved', intro: t('It is kept exactly as it is, with its change log, and can no longer be changed. Nothing is deleted. You can bring it back later.'),
    fields: [{ name: 'reason', label: t('Reason (optional)'), max: 300 }], save: async (v) => { await api('POST', `/api/schedules/${s.id}/archive`, { archived: true, reason: v.reason }); } });
  const bringBack = () => setSheet({ title: t('Bring this schedule back into use?'), ok: t('Bring back'), done: 'Saved', intro: t('It can then be changed again.'), fields: [],
    save: async () => { await api('POST', `/api/schedules/${s.id}/archive`, { archived: false }); } });
  const start = () => setSheet({ title: t('Start using this schedule?'), ok: t('Start using it'), done: 'Saved', fields: [],
    intro: t('From now on it is the schedule in use for these days. If another schedule for the same days is in use, put that one away first.'), save: async () => { await api('POST', `/api/schedules/${s.id}/start`, {}); } });
  const addPerson = () => {
    const free = d.options.staff.filter((x) => !d.people.some((y) => y.job === job && y.staff_id === x.id));
    setSheet({ title: t('Add a person to this schedule'), ok: t('Add'), done: 'Added', intro: `${t('They are added to:')} ${t(SC_JOB[job] ?? job)}. ${t('They start with every day off; press a day to give them a shift.')}`,
      fields: [{ name: 'staff_id', label: t('Person'), kind: 'choose', required: true, options: free.map((x) => ({ value: String(x.id), label: `${x.staff_no} — ${x.name}` })) }],
      save: async (v) => { await api('POST', `/api/schedules/${s.id}/people`, { job, staff_id: Number(v.staff_id) }); setPerson(v.staff_id); setView('person'); } });
  };
  const takeOff = (sid: number) => setSheet({ title: t('Take this person off the schedule?'), ok: t('Take off'), done: 'Saved', intro: t('They have no shifts in it. Their own record is not touched.'), fields: [],
    save: async () => { await api('POST', `/api/schedules/${s.id}/people/remove`, { job, staff_id: sid }); setPerson(''); setView('people'); } });
  const supportRanks = () => {
    const rank = new Map(d.places.filter((x) => x.support_rank).map((x) => [x.ref, x.support_rank!])), inPlan = new Set(d.places.map((x) => x.ref));
    const list = [...d.places.filter((x) => x.branch !== false), ...d.options.places.filter((x) => x.active && !inPlan.has(x.ref))];
    setSheet({ title: t('Branches that need support every night'), ok: t('Save'), done: 'Saved', intro: t('Give each branch that should have support services every night a number: 1 is the most important. Leave the others empty.'),
      fields: list.map((x, i) => ({ name: `r${i}`, label: x.label, kind: 'number', value: rank.has(x.ref) ? String(rank.get(x.ref)) : '' })),
      save: async (v) => { await api('PUT', `/api/schedules/${s.id}`, { support: supportOrder(list.map((x, i) => ({ ref: x.ref, rank: v[`r${i}`] ?? '' }))) }); } });
  };
  const putBack = (c: SchedChange) => {
    const de = c.details;
    if (!de || !find(de.job, de.staff_id)) return;
    setSheet({ title: t('Put this day back?'), ok: t('Put back'), done: 'Saved', fields: [],
      intro: `${de.staff_no} · ${fmtDate(de.day)}\n${t('It will be set to:')} ${de.before.length ? de.before.map((b) => [t(SC_KIND[b.kind] ?? b.kind), b.place_label, timeOf(b)].filter(Boolean).join(' ')).join(' + ') : t('Day off')}\n\n${t('This is saved as a new change, so the log keeps both.')}`,
      save: async () => {
        const x = await api<{ changed: boolean; warnings: string[] }>('PUT', `/api/schedules/${s.id}/day`, { job: de.job, staff_id: de.staff_id, day: de.day,
          shifts: de.before.map((b) => ({ kind: b.kind, place: b.place ?? null, from: b.from, to: b.to, note: b.note ?? null })), reason: `Put back version ${c.version}` });
        if (x.warnings?.length) return x.warnings.map((w) => t(w)).join('\n');
      } });
  };

  // ── pieces ──
  const DayPick = () => (
    <View style={{ gap: space.sm }}>
      <Chips items={weeks.map((w, i) => [String(i), `${scDM(w[0])} – ${scDM(w[w.length - 1])}`] as [string, string])} value={String(weekOf(weeks, day))} onChange={(i) => setDay(weeks[Number(i)][0])} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        {week.map((x) => (
          <Pressable key={x} onPress={() => setDay(x)} accessibilityRole="button" accessibilityState={{ selected: x === day }}
            style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, borderWidth: 1, borderColor: x === day ? color.accent : color.line2, backgroundColor: x === day ? color.accent : color.panel, alignItems: 'center' }}>
            <T size="xs" weight="600" color={x === day ? '#fff' : color.ink2}>{t(SC_DOW3[scDow(x)])}</T>
            <T size="xs" color={x === day ? '#fff' : color.ink2}>{scDM(x)}</T>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
  const JobPick = () => (d.jobs.length > 1 ? <Chips items={d.jobs.map((j) => [j, t(SC_JOB[j] ?? j)] as [string, string])} value={job} onChange={(j) => { setJob(j); setPerson(''); }} /> : null);
  const line = { paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: color.line, gap: 4 } as const;

  let body: ReactNode = null;
  if (view === 'people') {
    body = <>
      <JobPick /><DayPick />
      <Card title={dayName(t, day)}>
        {people.length ? people.map((x) => {
          const l = by.get(scKey(job, x.staff_id, day));
          return (
            <Pressable key={x.staff_id} disabled={!live} onPress={() => edit(job, x.staff_id, day)} accessibilityRole={live ? 'button' : undefined} style={[os.line, line, { alignItems: 'flex-start' }]}>
              <View style={{ flex: 1 }}>
                <T size="sm" weight="600">{`${x.staff_no} ${x.name}`}</T>
                {x.status === 'LEFT' ? <Badge label={t('Has left')} tone="plain" /> : null}
                {x.label ? <T size="xs" muted>{x.label}</T> : null}
              </View>
              <View style={{ flex: 1, gap: 3, alignItems: 'flex-end' }}>
                {l ? l.map((y, i) => <KindChip key={i} kind={y.kind} who={y.place_label} time={timeOf(y)} note={!!y.note} />) : <T size="sm" muted>{t('Off')}</T>}
              </View>
            </Pressable>
          );
        }) : <T muted>{t('Nobody is on this schedule yet.')}</T>}
      </Card>
      {live ? <View style={[os.line, { gap: space.sm }]}>
        <T size="xs" muted style={{ flex: 1 }}>{t('Press a day to change it.')}</T>
        <Button small kind="plain" icon="person-add-outline" label={t('Add a person')} onPress={addPerson} />
      </View> : null}
    </>;
  } else if (view === 'places') {
    const gap = new Set(L.gaps.map((g) => `${g.place}|${g.day}|${g.shift}`)), open = new Set(L.support_open.map((g) => `${g.place}|${g.day}`));
    body = <>
      <DayPick />
      {placeRows(d).map((pl) => {
        const l = atPlace(d.shifts, pl.ref, day), miss = [gap.has(`${pl.ref}|${day}|D`) && 'No day cashier', gap.has(`${pl.ref}|${day}|N`) && 'No evening cashier', open.has(`${pl.ref}|${day}`) && 'No support'].filter(Boolean) as string[];
        return (
          <Card key={pl.ref} title={pl.label} right={<T size="xs" muted>{[pl.two_shifts === false ? t('Evening only') : pl.two_shifts ? t('Day and evening') : '', pl.support_rank ? `${t('Support priority')} ${pl.support_rank}` : ''].filter(Boolean).join(' · ')}</T>}
            bodyStyle={{ gap: 4 }}>
            {l.map((x: Shift, i) => {
              const w = find(x.job, x.staff_id);
              return (
                <Pressable key={i} disabled={!live} onPress={() => edit(x.job, x.staff_id, day)} accessibilityRole={live ? 'button' : undefined}>
                  <KindChip kind={x.job === 'SUPPORT' ? 'S' : x.kind} label={x.job === 'SUPPORT' ? t('Support') : undefined} who={w ? `${w.staff_no} ${w.name.trim().split(/\s+/)[0]}` : ''} time={timeOf(x)} note={!!x.note} />
                </Pressable>
              );
            })}
            {!l.length && !miss.length ? <T size="sm" muted>—</T> : null}
            {miss.map((m) => <T key={m} size="xs" weight="600" color={color.bad}>{t(m)}</T>)}
          </Card>
        );
      })}
      {live ? <T size="xs" muted>{t('Press a name to change that person\'s day.')}</T> : null}
    </>;
  } else if (view === 'person') {
    const x = people.find((y) => String(y.staff_id) === person) ?? people[0];
    if (!x) body = <><JobPick /><Card><T muted>{t('Nobody is on this schedule yet.')}</T></Card></>;
    else {
      const worked = d.days.filter((dd) => by.has(scKey(job, x.staff_id, dd))).length;
      body = <>
        <JobPick />
        <Choose label={t('Person')} value={String(x.staff_id)} options={people.map((y) => ({ value: String(y.staff_id), label: `${y.staff_no} — ${y.name}` }))} onChange={setPerson} />
        <View style={[os.row, { gap: space.sm, flexWrap: 'wrap' }]}>
          <Button small kind="plain" icon="person-outline" label={t('Open this person')} onPress={() => router.push({ pathname: '/staff/[id]', params: { id: String(x.staff_id) } })} />
          {live && !worked ? <Button small kind="plain" icon="remove-circle-outline" label={t('Take off this schedule')} onPress={() => takeOff(x.staff_id)} /> : null}
        </View>
        <Card>
          <KV label={t('Person')} none="">{`${x.staff_no} ${x.name}${x.status === 'LEFT' ? ` · ${t('Has left')} ${x.left_on ? fmtDate(x.left_on) : ''}` : ''}`}</KV>
          <KV label={t('On this schedule as')} none="">{t(SC_JOB1[job] ?? job)}</KV>
          {x.label ? <KV label={t('In the file')} none="">{x.label}</KV> : null}
          {x.hours ? <KV label={t('Daily hours in the file')} none="">{String(x.hours)}</KV> : null}
          <KV label={t('Working days')} none="">{String(worked)}</KV>
          <KV label={t('Days off')} none="">{String(d.days.length - worked)}</KV>
        </Card>
        <Card>
          {d.days.map((dd) => {
            const l = by.get(scKey(job, x.staff_id, dd)) ?? [];
            return (
              <View key={dd} style={[os.line, line, { alignItems: 'flex-start', gap: space.sm }, dd === riyadhDay() && { backgroundColor: color.goldTint }]}>
                <T size="sm" weight="600" style={{ width: 92 }}>{`${t(SC_DOW3[scDow(dd)])} ${scDM(dd)}`}</T>
                <View style={{ flex: 1, gap: 3 }}>
                  {l.length ? l.map((y, i) => <View key={i} style={{ gap: 2 }}><KindChip kind={y.kind} who={y.place_label} time={timeOf(y)} />{y.note ? <T size="xs" muted>{y.note}</T> : null}</View>)
                    : <T size="sm" muted>{t('Day off')}</T>}
                </View>
                {live ? <Button small kind="plain" label={t('Change this day')} onPress={() => edit(job, x.staff_id, dd)} /> : null}
              </View>
            );
          })}
        </Card>
      </>;
    }
  } else if (view === 'look') {
    const Nights = ({ list }: { list: { label: string; day: string }[] }) => <>{byLabel(list).map(([label, l]) => (
      <View key={label} style={line}><View style={os.line}><T size="sm" weight="600" style={{ flex: 1 }}>{label}</T><T size="sm" weight="700">{String(l.length)}</T></View><T size="xs" muted>{l.map(scDM).join('  ')}</T></View>
    ))}</>;
    body = <>
      <Note tone="info">{t('This page only points at things. It changes nothing and decides nothing.')}</Note>
      {s.kind === 'BRANCH' ? <>
        <Card title={t('Shifts with no cashier')}>
          {L.gaps.length ? L.gaps.map((g, i) => <T key={i} size="sm" style={line}>{`${dayName(t, g.day)} · ${g.label} · ${t(SC_KIND[g.shift] ?? g.shift)}`}</T>) : <Note tone="ok">{t('Every branch has a cashier for every shift.')}</Note>}
        </Card>
        <Card title={t('Nights with no support services')} right={live ? <Button small kind="plain" label={t('Branches that need support')} onPress={supportRanks} /> : undefined}>
          {L.support_places ? <>
            <T size="sm" weight="600">{`${total - L.support_open.length} ${t('of')} ${total} ${t('nights are covered')}`}</T>
            <T size="xs" muted>{`${L.support_places} ${t('branches should have support every night')}`}</T>
            <Nights list={L.support_open} />
          </> : <T size="sm" muted>{t('No branch is marked as needing support every night in this schedule.')}</T>}
        </Card>
        <Card title={t('Nights a kitchen worker is the cashier and there is no support')}>
          {L.kitchen_nights.length ? <Nights list={L.kitchen_nights} /> : <T size="sm" muted>{t('None.')}</T>}
          {L.roles_unknown ? <Note tone="warn">{`${L.roles_unknown} ${t('people on the cashier schedule have no jobs recorded in their facts, so the system cannot tell whether they are kitchen workers.')}`}</Note> : null}
        </Card>
      </> : null}
      <Card title={t('Shifts for people who have left')}>
        {L.left.length ? L.left.map((x, i) => (
          <Pressable key={i} onPress={() => { setJob(x.job); setPerson(String(x.staff_id)); setView('person'); }} accessibilityRole="button" style={line}>
            <T size="sm"><T size="sm" weight="600" color={color.accent}>{x.staff_no}</T>{`  ${fmtDate(x.day)}`}</T>
          </Pressable>
        )) : <T size="sm" muted>{t('None.')}</T>}
      </Card>
    </>;
  } else if (view === 'build' && d.build) {
    const b = d.build;
    body = <>
      <Card>
        <KV label={t('Made by the schedule builder')} none="">{`${fmtDateTime(b.made_at)}${s.created_by_name ? ` · ${s.created_by_name}` : ''}`}</KV>
        <KV label={t('Started from')} none="">{b.base ? `${b.base.name} · ${t('Version')} ${b.base.version}` : t('Only the facts and the rules')}</KV>
        <KV label={t('Weeks')} none="">{String(b.weeks)}</KV>
        {s.kind === 'CALLCENTER' ? <KV label={t('Agents on the day shift each day')} none="—">{b.options.day_need != null ? String(b.options.day_need) : ''}</KV>
          : <KV label={t('Days a relief on standby works as support services')} none={t('None')}>{(b.options.standby_days ?? []).map((x) => t(x)).join(comma)}</KV>}
        <T size="xs" muted>{t('This is what the builder found when it made the draft. Changes made since then are in the change log.')}</T>
      </Card>
      <BuildReport rep={b.report} />
    </>;
  } else {
    body = <Card>
      <T size="sm" muted>{[d.build ? `${t('Made by the schedule builder')} · ${fmtDateTime(s.created_at)}` : `${t('Loaded from')} ${s.source_file ?? ''} · ${fmtDateTime(s.created_at)}`,
        s.created_by_name, s.source_updated ? `${t('The file says it was last changed')} ${s.source_updated}` : ''].filter(Boolean).join(' · ')}</T>
      {log.isPending ? <Loading /> : log.isError ? <Failed error={log.error} retry={() => { void log.refetch(); }} /> : !log.data!.changes.length ? <T muted>{t('No changes yet.')}</T>
        : log.data!.changes.map((c) => {
          const de = c.details;
          return (
            <View key={c.id} style={line}>
              <View style={os.line}>
                <T size="xs" muted style={{ flex: 1 }}>{`${t('Version')} ${c.version} · ${c.from_file ? c.when_text ?? '' : fmtDateTime(c.changed_at)} · ${c.from_file ? t('From the file') : c.by_name ?? ''}${c.cells != null ? ` · ${c.cells} ${t('days')}` : ''}`}</T>
                {live && de ? <Button small kind="plain" label={t('Put back')} onPress={() => putBack(c)} /> : null}
              </View>
              {de ? <>
                <T size="sm" weight="600">{`${de.staff_no} · ${t(SC_JOB1[de.job] ?? de.job)} · ${fmtDate(de.day)}`}</T>
                <View style={[os.row, { gap: 6, flexWrap: 'wrap', alignItems: 'center' }]}><SaidDay list={de.before} /><T size="sm">→</T><SaidDay list={de.after} /></View>
                {de.reason ? <T size="xs" muted>{de.reason}</T> : null}
              </> : <T size="sm">{c.from_file ? c.text : t(c.text)}</T>}
            </View>
          );
        })}
    </Card>;
  }

  return (
    <Screen>
      <TopBar title={s.name} icon="calendar-outline" onBack={() => (router.canGoBack() ? router.back() : router.replace('/staff/schedules'))} />
      <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void refresh(); }} tintColor={color.accent} />}>
        <PageHead title={s.name} sub={`${t(SC_FOR[s.kind] ?? s.kind)} · ${fmtDate(s.start_date)} – ${fmtDate(s.end_date)} · ${t('Version')} ${s.version}`} icon="calendar-outline" />
        <View style={[os.row, { gap: space.sm, flexWrap: 'wrap', alignItems: 'center' }]}>
          <Badge label={t(badge)} tone={tone} />
          {state === 'DRAFT' ? <Button small icon="play-outline" label={t('Start using it')} onPress={start} /> : null}
          <Button small kind="plain" icon="print-outline" label={t('Print')} onPress={() => router.push({ pathname: '/staff/schedule/print', params: { id } })} />
          {live ? <Button small kind="plain" icon="create-outline" label={t('Name')} onPress={rename} /> : null}
          {live ? <Button small kind="plain" icon="archive-outline" label={t('Put it away')} onPress={putAway} /> : <Button small kind="plain" icon="refresh" label={t('Bring back into use')} onPress={bringBack} />}
        </View>
        {!live ? <Note tone="warn">{t('This schedule was put away. It is kept as it was and can no longer be changed.')}</Note> : null}
        {state === 'DRAFT' ? <Note tone="warn">{t('This is a draft made by the schedule builder. It is not in use yet. Check it, change any day you need, then press "Start using it".')}</Note> : null}
        {s.kind === 'BRANCH' ? <Stats>
          <Stat value={String(L.gaps.length)} label={t('Shifts with no cashier')} hot={L.gaps.length > 0} />
          <Stat value={L.support_places ? `${L.support_open.length} / ${total}` : '—'} label={t('Support nights open')} />
          <Stat value={String(L.kitchen_nights.length)} label={t('Kitchen worker nights with no support')} hot={L.kitchen_nights.length > 0} />
          <Stat value={String(L.left.length)} label={t('Shifts for people who left')} hot={L.left.length > 0} />
        </Stats> : L.left.length ? <Stats><Stat value={String(L.left.length)} label={t('Shifts for people who left')} hot /></Stats> : null}
        <Chips items={views.map(([k, l]) => [k, t(l)] as [SchedView, string])} value={view} onChange={setView} />
        {body}
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(m, warn) => { setSheet(null); void refresh(); if (warn) Alert.alert(t(m), warn); }} />
    </Screen>
  );
}

function Shell({ t, children }: { t: (p: string) => string; children: ReactNode }) {
  return (
    <Screen>
      <TopBar title={t('Schedule')} icon="calendar-outline" onBack={() => (router.canGoBack() ? router.back() : router.replace('/staff/schedules'))} />
      <ScrollView contentContainerStyle={os.wrap}>{children}</ScrollView>
    </Screen>
  );
}
