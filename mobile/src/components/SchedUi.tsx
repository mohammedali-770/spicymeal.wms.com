// Pieces shared by the schedule screens: the status badge, a shift as a coloured chip, a day as it was before or after a
// change, and what the schedule builder found when it made a draft.
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { os } from '@/components/OrdersUi';
import { Badge, Card, Note, T } from '@/components/ui';
import { fmtDate } from '@/lib/format';
import { SC_DOW, SC_KIND, scDow, timeOf, type Said } from '@/lib/sched-core';
import { SF_DAY } from '@/lib/staff-core';
import { useSession } from '@/lib/session';
import { color, radius, space } from '@/lib/theme';

export const STATE_BADGE = { ARCHIVED: ['Put away', 'plain'], DRAFT: ['Draft', 'warn'], LIVE: ['In use', 'ok'] } as const;
const KIND_BG: Record<string, string> = { D: '#fef3c7', N: '#e0e7ff', DN: '#fde68a', SB: '#e7e5e4', SP: '#dcfce7', S: '#dcfce7' };

/** One shift: its kind, then who or where, and its time. */
export function KindChip({ kind, label, who, time, note }: { kind: string; label?: string; who?: string | null; time?: string; note?: boolean }) {
  const { t } = useSession();
  return (
    <View style={[s.chip, { backgroundColor: KIND_BG[kind] ?? color.chip }]}>
      <T size="xs" weight="700" color="#1c1917">{label ?? t(SC_KIND[kind] ?? kind)}</T>
      {who ? <T size="xs" color="#1c1917">{who}</T> : null}
      {time ? <T size="xs" color="#57534e">{time}</T> : null}
      {note ? <T size="xs" color="#57534e">•</T> : null}
    </View>
  );
}
/** A day as the change log shows it: its shifts, or a day off. */
export function SaidDay({ list }: { list: Said[] }) {
  const { t } = useSession();
  if (!list.length) return <KindChip kind="off" label={t('Day off')} />;
  return <View style={s.row}>{list.map((x, i) => <KindChip key={i} kind={x.kind} who={x.place_label} time={timeOf(x)} />)}</View>;
}
export const dayName = (t: (p: string) => string, day: string) => `${t(SC_DOW[scDow(day)])} ${fmtDate(day)}`;

type Who = { staff_id: number; staff_no: string; name: string };
// What the builder found: shared by "How it was built" (and, later, the builder itself).
/* eslint-disable @typescript-eslint/no-explicit-any */
export function BuildReport({ rep }: { rep: any }) {
  const { t, lang } = useSession();
  if (!rep) return null;
  const comma = lang === 'ar' ? '، ' : ', ';
  const who = (x: Who, more?: string) => (
    <Pressable key={`${x.staff_id}${more ?? ''}`} onPress={() => router.push({ pathname: '/staff/[id]', params: { id: String(x.staff_id) } })} accessibilityRole="button" style={{ paddingVertical: 3 }}>
      <T size="sm"><T size="sm" weight="600" color={color.accent}>{`${x.staff_no} ${x.name}`}</T>{more ? <T size="sm" muted>{`  ${more}`}</T> : null}</T>
    </Pressable>
  );
  const days = (l: string[]) => l.map((d) => t(d)).join(comma);
  const notes: [('warn' | 'bad' | 'info'), string][] = [], out: ReactNode[] = [];
  const box = (title: string, body: ReactNode) => <Card key={title} title={title} bodyStyle={{ gap: space.xs }}>{body}</Card>;
  if (rep.overlaps_base) notes.push(['warn', t('The first day is inside the days of the schedule it starts from. Only one schedule for the same days can be in use.')]);
  if (!rep.base) notes.push(['info', t('Made from the facts and the rules only, without an earlier schedule.')]);
  if (rep.kind === 'CALLCENTER' && rep.cc) {
    const c = rep.cc;
    if ((rep.notes_cc ?? []).includes('BUSY_NOT_RECORDED')) notes.push(['warn', t('The busy days of the call center are not recorded, so the days off are spread evenly over the days allowed. Record them under Workplaces.')]);
    if ((rep.notes_cc ?? []).includes('SAME_WEEKDAY_AS_LAST_WEEK')) notes.push(['warn', t('Some agents have a day off on the same weekday as in the week before. There was no other way under the rules.')]);
    for (const x of rep.cc_fixed_blocked ?? []) notes.push(['warn', `${x.staff_no} ${x.name}: ${t('has a recorded day off on a day nobody may take off:')} ${t(SF_DAY[x.day] ?? x.day)}`]);
    if (c.short?.length) notes.push(['bad', `${t('Days with fewer agents than needed on the day shift:')} ${c.short.map((d: string) => dayName(t, d)).join(comma)}`]);
    out.push(box(t('Agents'), <>
      <T size="xs" muted>{t('The days off of each week, the day shifts, the longest stretch of working days and anything against the rules.')}</T>
      {c.agents.map((a: any) => {
        const flags = [a.before_off && `${t('Day shift before a day off')} ${a.before_off}`, a.back_to_back && `${t('Day shifts back to back')} ${a.back_to_back}`, a.same_weekday && `${t('Day shift on the same weekday again')} ${a.same_weekday}`,
          !a.min_met && t('Fewer day shifts than asked'), c.max_days_in_row && a.longest_run > c.max_days_in_row && t('More days in a row than the rules allow')].filter(Boolean) as string[];
        return (
          <View key={a.staff_id} style={s.line}>
            {who(a, a.until ? `${t('Has left')} ${fmtDate(a.until)}` : undefined)}
            {a.days_off.map((w: string[], i: number) => <T key={i} size="xs">{`${t('Week')} ${i + 1}: ${w.length ? days(w) : '—'}`}</T>)}
            <T size="xs" muted>{`${t('Day shifts')} ${a.day_shifts}${a.min_day != null ? ` (${t('at least')} ${a.min_day})` : ''} · ${t('Days in a row')} ${a.longest_run}`}</T>
            {flags.map((f, i) => <T key={i} size="xs" color={color.bad}>{f}</T>)}
          </View>
        );
      })}
    </>));
  } else if (rep.places) {
    out.push(box(t('Shifts nobody could cover'), rep.open.length ? rep.open.map((g: any, i: number) => (
      <T key={i} size="sm" style={s.line}>{`${dayName(t, g.day)} · ${g.label} · ${t(SC_KIND[g.shift] ?? g.shift)}${g.whose ? ` · ${t('Whose day off')}: ${g.whose}` : ''}`}</T>
    )) : <Note tone="ok">{t('Every branch has a cashier for every shift.')}</Note>));
    const groups: [string, Who[], ((x: any) => string) | undefined][] = [
      ['Day off moved to the recorded day', rep.moved, (x) => `${days(x.from)} → ${t(x.to)}`],
      ['Added from their facts', rep.added, undefined],
      ['Not placed: their facts are not complete', rep.not_placed, (x) => `${t('Missing:')} ${x.missing.map((m: string) => t(MISSING[m] ?? m)).join(comma)}`],
      ['Left out', rep.dropped, (x) => `${t(WHY[x.why] ?? x.why)}${x.on ? ` ${fmtDate(x.on)}` : ''}`],
      ['Not used', rep.not_used, (x) => t(WHY[x.why] ?? x.why)],
      ['Taken from the last schedule because the facts do not say', rep.fallback, (x) => x.what.map((w: string) => t(FROM[w] ?? w)).join(comma)],
      ['Shifts taken off on days they cannot work', rep.cannot, undefined],
      ['Own shifts at a closed branch left out', rep.closed_shifts, undefined],
      ['Fewer days off than the rules say', rep.few_offs, (x) => `${t('Week')} ${x.week}`],
      ['More days in a row than the rules allow', rep.long_runs, (x) => `${x.days} ${t('days')}`],
    ];
    const rows = groups.filter(([, l]) => l?.length);
    if (rows.length) out.push(box(t('About the people'), rows.map(([label, l, more]) => (
      <View key={label} style={s.line}><T size="sm" weight="600">{t(label)}</T>{l.map((x) => who(x, more?.(x)))}</View>
    ))));
    if (rep.covers?.length || rep.as_support) out.push(box(t('Who covers'), <>
      {(rep.covers ?? []).map((c: any) => (
        <View key={c.staff_id} style={[os.line, { gap: space.sm }]}>
          <View style={{ flex: 1 }}>{who(c, `${c.covers} ${t('shifts covered')}`)}</View>
          <Badge label={t(c.kitchen ? 'Kitchen worker' : 'Relief')} tone={c.kitchen ? 'plain' : 'ok'} />
        </View>
      ))}
      {rep.as_support ? <T size="xs" muted>{`${t('Nights a relief on standby works as support services:')} ${rep.as_support}`}</T> : null}
    </>));
    if ((rep.rule_gaps ?? []).includes('KW_CASHIER')) notes.push(['warn', t('Whether kitchen workers may be cashiers is not recorded in the rules, so they are not used as cashiers.')]);
    if ((rep.rule_gaps ?? []).includes('DOUBLE')) notes.push(['warn', t('Whether one person may work two shifts in one day is not recorded in the rules, so nobody is given a second shift in a day.')]);
    if (rep.places.unknown_two?.length) notes.push(['warn', `${t('It is not recorded whether these branches have a day shift, so only their evening is planned:')} ${rep.places.unknown_two.join(comma)}`]);
    if (rep.places.ranks_from === 'last') notes.push(['info', t('Support priority is not recorded under Workplaces, so the order in the last schedule is used.')]);
    else if (!rep.places.ranks_from) notes.push(['warn', t('No branch has a support priority, so support services are only planned where a kitchen worker is the cashier.')]);
    if (rep.closed?.length) notes.push(['info', `${t('Closed branches are left out:')} ${rep.closed.join(comma)}`]);
  }
  if (rep.notes?.length) out.push(box(t('Notes in the facts'), <>
    <T size="xs" muted>{t('The builder does not act on notes. Please check these people by hand.')}</T>
    {rep.notes.map((x: any) => <View key={x.staff_id} style={s.line}>{who(x)}<T size="sm">{x.note}</T></View>)}
  </>));
  return <>{notes.map(([tone, text], i) => <Note key={i} tone={tone}>{text}</Note>)}{out}</>;
}
/* eslint-enable @typescript-eslint/no-explicit-any */
const WHY: Record<string, string> = { LEFT: 'Has left', OFFICE: 'Not on branch schedules', LEAVE: 'On leave', NO_SHIFTS: 'No shifts recorded', NO_BRANCHES: 'No branches recorded', NOT_EVENINGS: 'Does not work evenings', NO_DAY_OFF: 'No day off recorded' };
const MISSING: Record<string, string> = { HOME: 'Home branch', SHIFT: 'One kind of shift', DAY_OFF: 'Day off', NEVER_HOME: 'Their home branch shift is one they never work' };
const FROM: Record<string, string> = { SHIFTS: 'Shifts', BRANCHES: 'Branches', DAY_OFF: 'Day off' };

const s = StyleSheet.create({
  chip: { borderRadius: radius.xs, paddingHorizontal: 6, paddingVertical: 3, flexDirection: 'row', flexWrap: 'wrap', gap: 4, alignItems: 'center', alignSelf: 'flex-start' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  line: { paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: color.line, gap: 2 },
});
