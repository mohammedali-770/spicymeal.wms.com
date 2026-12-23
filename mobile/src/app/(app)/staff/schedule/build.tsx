// Build the next schedule (the website's #/staff/schedules/build): a draft for the next period from the last schedule,
// the staffing facts and the rules. Nothing is guessed: what is not recorded is listed. "Check the draft" shows what it
// would be; nothing is saved until "Save as a draft", and a draft is not used until "Start using it" on the schedule.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { DateTimeField } from '@/components/DateTimeField';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Chips, Failed, os } from '@/components/OrdersUi';
import { BuildReport, STATE_BADGE } from '@/components/SchedUi';
import { KV, MultiChips } from '@/components/StaffUi';
import { Stat, Stats, Toggle } from '@/components/StockUi';
import { Badge, Button, Card, Field, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { BUILD_RULES, SC_JOB, buildBody, buildForm, scDM, schedState, type BuildCheck, type BuildForm, type BuildOptions } from '@/lib/sched-core';
import { RULE_DAY_BEFORE, RULE_DOUBLE, RULE_FAIR, RULE_KW, SF_DAY, toggle } from '@/lib/staff-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

const RULE_LABEL: Record<string, [string, [string, string][]?]> = {
  off_per_week: ['Days off per week'], no_off_days: ['No days off on'], min_rest_hours: ['Minimum rest between shifts (hours)'], max_days_in_row: ['Most days in a row'],
  day_before_off: ['Day shift the day before a day off', RULE_DAY_BEFORE], fair_day: ['Share the day shift fairly', RULE_FAIR], double: ['Two shifts in one day', RULE_DOUBLE], kw_cashier: ['Kitchen workers as cashier', RULE_KW],
};
const TEXT_RULE: Record<string, string> = { cover_order: 'Who covers a day off, in order', ramadan: 'Ramadan and holidays', other: 'Other rules' };

export default function ScheduleBuild() {
  const p = useLocalSearchParams<{ kind?: string; base?: string }>();
  const kind = p.kind === 'CALLCENTER' ? 'CALLCENTER' : 'BRANCH';
  const { t, lang } = useSession();
  const qc = useQueryClient();
  const r = useQuery({ queryKey: ['staff', 'build', kind, p.base ?? ''], queryFn: () => api<BuildOptions>('GET', `/api/schedules/build/options?kind=${kind}&base=${encodeURIComponent(p.base ?? '')}`) });
  const o = r.data;
  // the form belongs to the options it was made from: until it is made for these options, it is not shown
  const [fs, setFs] = useState<{ o: BuildOptions; f: BuildForm } | null>(null);
  const f = fs && fs.o === o ? fs.f : null;
  const setF = (fn: (s: BuildForm | null) => BuildForm | null) => setFs((x) => (x ? { o: x.o, f: fn(x.f) ?? x.f } : x));
  const [res, setRes] = useState<BuildCheck | null>(null);
  const [stale, setStale] = useState(false);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  useEffect(() => { if (o) { setFs({ o, f: buildForm(o) }); setRes(null); setStale(false); } }, [o]);
  const comma = lang === 'ar' ? '، ' : ', ';
  const set = <K extends keyof BuildForm>(k: K, x: BuildForm[K]) => { setF((s) => (s ? { ...s, [k]: x } : s)); if (res) setStale(true); };
  const check = async () => {
    if (!f) return;
    setBusy(true); setProblem('');
    try { setRes(await api<BuildCheck>('POST', '/api/schedules/build', buildBody(kind, f))); setStale(false); }
    catch (e) { setRes(null); setProblem(e instanceof Error ? t(e.message) : String(e)); }
    finally { setBusy(false); }
  };
  const saveDraft = () => f && setSheet({
    title: t('Save this draft?'), ok: t('Save as a draft'), done: 'Saved', fields: [],
    intro: t('It is saved as a draft exactly as shown. It is not used until you press "Start using it" on the schedule.'),
    save: async () => {
      const x = await api<{ id: number }>('POST', '/api/schedules/build', { ...buildBody(kind, f), confirm: true });
      await qc.invalidateQueries({ queryKey: ['staff', 'schedules'] });
      router.replace({ pathname: '/staff/schedule/[id]', params: { id: String(x.id) } });
    },
  });
  const ruleValue = (k: string) => {
    const v = o?.rules[k], m = RULE_LABEL[k]?.[1];
    if (Array.isArray(v)) return v.length ? v.map((d) => t(SF_DAY[d] ?? d)).join(comma) : t('None');
    if (v == null) return '';
    return m ? t(m.find(([x]) => x === v)?.[1] ?? String(v)) : String(v);
  };
  const base = o?.bases.find((b) => b.id === o.base_id) ?? null;
  const s = res?.summary;
  return (
    <Screen>
      <TopBar title={t('Build the next schedule')} icon="construct-outline" onBack={() => (router.canGoBack() ? router.back() : router.replace('/staff/schedules'))} />
      <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled">
        <PageHead title={t('Build the next schedule')} sub={t('Makes a draft for the next period from the last schedule, the staffing facts and the rules. Nothing is guessed: what is not recorded is listed. The draft is not used until you check it and press "Start using it".')} icon="construct-outline" />
        <Chips items={[['BRANCH', t('Cashiers and support services')], ['CALLCENTER', t('Call center')]]} value={kind} onChange={(k) => router.setParams({ kind: k, base: '' })} />
        {r.isPending || (o && !f) ? <Loading /> : r.isError || !o || !f ? <Failed error={r.error ?? new Error(t('Not found'))} retry={() => { void r.refetch(); }} /> : <>
          <Card bodyStyle={{ gap: space.md }}>
            <Choose label={t('Start from')} value={f.base} options={[{ value: '0', label: t('Nothing earlier: only the facts and the rules') },
              ...o.bases.map((b) => ({ value: String(b.id), label: `${b.name} · ${scDM(b.start_date)} – ${scDM(b.end_date)}` }))]} onChange={(v) => router.setParams({ kind, base: v })} />
            {base ? <View style={[os.row, { gap: space.sm, alignItems: 'center', flexWrap: 'wrap' }]}>
              <Badge label={t(STATE_BADGE[schedState(base)][0])} tone={STATE_BADGE[schedState(base)][1]} />
              <T size="xs" muted>{`${t('Version')} ${base.version} · ${fmtDate(base.start_date)} – ${fmtDate(base.end_date)}`}</T>
            </View> : null}
            <T size="xs" muted>{t(base ? 'Each person carries on from the schedule it starts from: own shifts, the rotation and, for the call center, who had fewer day shifts. A shift with a note there is treated as a cover and is worked out again.'
              : 'Without an earlier schedule only what is recorded in the facts is used.')}</T>
            <View style={[os.line, { gap: space.sm }]}>
              <T size="sm" color={color.ink2} style={{ flex: 1 }}>{t('First day')}</T>
              <DateTimeField mode="date" label={t('First day')} value={f.start} onChange={(x) => set('start', x)} />
            </View>
            <Field label={t('Weeks')} value={f.weeks} onChangeText={(x) => set('weeks', x)} keyboardType="number-pad" maxLength={1} />
            <Field label={t('Name of the draft')} value={f.name} onChangeText={(x) => set('name', x)} maxLength={120} placeholder={t(kind === 'BRANCH' ? 'Cashiers and support services' : 'Call center')} />
          </Card>
          {kind === 'CALLCENTER' ? (
            <Card title={t('Agents')} bodyStyle={{ gap: space.sm }}>
              <Field label={t('Agents on the day shift each day')} value={f.day_need} onChangeText={(x) => set('day_need', x)} keyboardType="number-pad" maxLength={2} />
              <T size="xs" muted>{o.day_need_from ? t(o.day_need_from === 'facts' ? 'From the call center\'s facts' : 'What the last schedule had on most days') : t('Not recorded. Write it here, or record it for the call center under Workplaces.')}</T>
              <T size="xs" muted>{t('The agents in the last schedule who have not left are ticked. Whoever had fewer day shifts than the others last time is given at least one more this time. You can change or clear any of these numbers.')}</T>
              {(o.agents ?? []).length ? (o.agents ?? []).map((a) => {
                const v = f.agents[String(a.staff_id)];
                return (
                  <View key={a.staff_id} style={{ paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: color.line, gap: 4 }}>
                    <View style={[os.line, { gap: space.sm }]}>
                      <View style={{ flex: 1 }}>
                        <T size="sm" weight="600">{`${a.staff_no} ${a.name}`}</T>
                        <T size="xs" muted>{`${t('Day shifts last time')}: ${a.day_shifts_last ?? '—'}`}</T>
                      </View>
                      {a.left ? <Badge label={`${t('Has left')} ${a.left_on ? fmtDate(a.left_on) : ''}`} tone="plain" />
                        : <Toggle on={v.on} onChange={(x) => set('agents', { ...f.agents, [String(a.staff_id)]: { ...v, on: x } })} label={t('On the schedule')} />}
                    </View>
                    {!a.in_base && !a.left ? <Badge label={t('Not in the last schedule')} tone="warn" /> : null}
                    {!a.left && v.on ? <Field label={t('At least this many day shifts')} value={v.min} keyboardType="number-pad" maxLength={2}
                      onChangeText={(x) => set('agents', { ...f.agents, [String(a.staff_id)]: { ...v, min: x } })} /> : null}
                  </View>
                );
              }) : <T muted>{t('No call center agents were found. Record "Call center agent" in their facts, or start from an earlier call center schedule.')}</T>}
            </Card>
          ) : (
            <Card title={t('Days a relief on standby works as support services')} bodyStyle={{ gap: space.sm }}>
              <MultiChips options={Object.entries(SF_DAY).map(([k, l]) => [k, t(l)])} value={f.standby} onChange={(x) => set('standby', toggle(f.standby, x, Object.keys(SF_DAY)))} />
              <T size="xs" muted>{t('On these days a relief cashier with nothing to cover works as support services at the highest-priority branch that has none. The days nobody may take off, from the rules, are chosen to start with.')}</T>
            </Card>
          )}
          <Card title={t('The rules it follows')} right={<Button small kind="plain" label={t('Change the rules')} onPress={() => router.push('/staff/rules')} />}>
            {BUILD_RULES[kind].map((k) => <KV key={k} label={t(RULE_LABEL[k][0])} none={t('Not recorded')}>{ruleValue(k)}</KV>)}
            {o.rules.has_text?.length ? <T size="xs" muted>{`${t('Written rules are not read by the builder. Check the draft against them by hand:')} ${o.rules.has_text.map((k) => t(TEXT_RULE[k] ?? k)).join(comma)}`}</T> : null}
          </Card>
          <Button label={t('Check the draft')} icon="search" busy={busy} onPress={() => { void check(); }} />
          {problem ? <Note tone="bad">{problem}</Note> : null}
          {stale ? <Note tone="warn">{t('Something was changed. Press "Check the draft" to see it again.')}</Note> : res ? <>
            {res.errors.length ? <Card title={t('This must be put right before the draft can be made')}>
              {res.errors.map((e, i) => <T key={i} size="sm" color={color.bad} style={{ paddingVertical: 4 }}>{t(e)}</T>)}
            </Card> : null}
            {s ? <>
              <Stats>
                <Stat value={`${scDM(res.start)} – ${scDM(res.end)}`} label={`${t('Days')} (${res.days})`} />
                {Object.entries(s.people).filter(([, n]) => n).map(([j, n]) => <Stat key={j} value={String(n)} label={t(SC_JOB[j] ?? j)} />)}
                <Stat value={String(s.shifts)} label={t('Shifts')} />
                {kind === 'BRANCH' ? <>
                  <Stat value={String(s.gaps)} label={t('Shifts with no cashier')} hot={s.gaps > 0} />
                  <Stat value={s.support_total ? `${s.support_open} / ${s.support_total}` : '—'} label={t('Support nights open')} />
                  <Stat value={String(s.kitchen_nights)} label={t('Kitchen worker nights with no support')} hot={s.kitchen_nights > 0} />
                </> : null}
              </Stats>
              <BuildReport rep={res.report} />
            </> : null}
            {res.ready ? <>
              <T size="xs" muted>{t('Nothing is saved until you press "Save as a draft".')}</T>
              <Button label={t('Save as a draft')} icon="save-outline" onPress={saveDraft} />
            </> : null}
          </> : null}
        </>}
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={() => setSheet(null)} />
    </Screen>
  );
}
