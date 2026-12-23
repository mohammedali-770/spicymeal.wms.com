// Scheduling rules (the website's #/staff/rules): the rules every schedule must follow, and the questions still waiting
// for the owner's decision. Anything left empty stays "not recorded".
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { useLeaveGuard } from '@/components/LeaveGuard';
import { Failed, os } from '@/components/OrdersUi';
import { MultiChips, StaffNav, TimeOrNone } from '@/components/StaffUi';
import { Button, Card, Field, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { RULE_DAY_BEFORE, RULE_DOUBLE, RULE_FAIR, RULE_KW, SF_DAY, badWhole, rulesForm, toggle, type RulesForm, type RulesPage } from '@/lib/staff-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function StaffRules() {
  const { t } = useSession();
  const qc = useQueryClient();
  const r = useQuery({ queryKey: ['staff', 'rules'], queryFn: () => api<RulesPage>('GET', '/api/staff/rules') });
  const [start, setStart] = useState<RulesForm | null>(null);
  const [v, setV] = useState<RulesForm | null>(null);
  const [busy, setBusy] = useState(false);
  const [showDone, setShowDone] = useState(false);
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  useEffect(() => { if (r.data && !start) { const f = rulesForm(r.data.rules); setStart(f); setV(f); } }, [r.data, start]);
  const dirty = !!start && !!v && JSON.stringify(v) !== JSON.stringify(start);
  const release = useLeaveGuard(dirty, t('Leave without saving?'), t('Your changes are not saved yet.'));
  const d = r.data;
  const set = <K extends keyof RulesForm>(k: K, x: RulesForm[K]) => setV((s) => (s ? { ...s, [k]: x } : s));
  const opts = (l: [string, string][]) => l.map(([k, x]) => ({ value: k, label: t(x) }));
  const problem = !v ? '' : badWhole(v.off_per_week, 0, 7) ? t('Days off per week must be a whole number from 0 to 7.')
    : badWhole(v.min_rest_hours, 0, 24) ? t('Minimum rest must be a whole number from 0 to 24.')
    : badWhole(v.max_days_in_row, 1, 31) ? t('Most days in a row must be a whole number from 1 to 31.') : '';
  const save = async () => {
    if (!v || problem) return;
    setBusy(true);
    try {
      await api('PUT', '/api/staff/rules', v);
      release();
      setStart(v);
      await qc.invalidateQueries({ queryKey: ['staff'] });
      Alert.alert(t('Saved'));
    } catch (e) { Alert.alert(t('Not saved'), e instanceof Error ? t(e.message) : String(e)); }
    finally { setBusy(false); }
  };
  const ask = () => setSheet({ title: t('Add a question'), ok: t('Save'), done: 'Saved', fields: [{ name: 'text', label: t('What needs a decision?'), kind: 'long', required: true, max: 1000 }],
    save: async (x) => { await api('POST', '/api/staff/questions', x); } });
  const answer = (id: number, text: string) => setSheet({ title: t('Record the decision'), ok: t('Save'), done: 'Saved', intro: `${text}\n\n${t('This only records the decision. Change the facts or rules themselves on their own pages.')}`,
    fields: [{ name: 'answer', label: t('What was decided?'), kind: 'long', required: true, max: 1000 }],
    save: async (x) => { await api('POST', `/api/staff/questions/${id}`, x); } });
  const reopen = (id: number, text: string) => setSheet({ title: t('Reopen this question?'), ok: t('Reopen'), done: 'Saved', intro: text, fields: [],
    save: async () => { await api('POST', `/api/staff/questions/${id}`, { reopen: true }); } });
  const open = d?.items.filter((i) => i.status === 'OPEN') ?? [], done = d?.items.filter((i) => i.status === 'DONE') ?? [];
  const line = { paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: color.line, gap: 4 } as const;
  return (
    <Screen>
      <TopBar title={t('Scheduling rules')} icon="list-outline" onBack={() => (router.canGoBack() ? router.back() : router.replace('/staff'))} />
      <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled">
        <PageHead title={t('Scheduling rules')} sub={t('The rules every schedule must follow, and the questions still waiting for a decision')} icon="list-outline" />
        <StaffNav cur="/staff/rules" />
        {r.isPending || (d && !v) ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : d && v ? <>
          <Card title={`${t('Waiting for the owner')} · ${open.length}`} right={<Button small kind="plain" icon="add" label={t('Add a question')} onPress={ask} />}>
            {open.length ? open.map((i) => (
              <View key={i.id} style={line}>
                <T size="sm">{i.text}</T>
                <View style={os.line}>
                  <T size="xs" muted style={{ flex: 1 }}>{fmtDate(i.created_at.slice(0, 10))}</T>
                  <Button small label={t('Record the decision')} onPress={() => answer(i.id, i.text)} />
                </View>
              </View>
            )) : <T muted>{t('Nothing is waiting.')}</T>}
            {done.length ? <>
              <Button small kind="plain" icon={showDone ? 'chevron-up' : 'chevron-down'} label={`${t('Decided')} · ${done.length}`} onPress={() => setShowDone(!showDone)} style={{ alignSelf: 'flex-start', marginTop: space.sm }} />
              {showDone ? done.map((i) => (
                <View key={i.id} style={line}>
                  <T size="sm">{i.text}</T>
                  <T size="sm" color={color.ok}>{`→ ${i.answer ?? ''}`}</T>
                  <View style={os.line}>
                    <T size="xs" muted style={{ flex: 1 }}>{[i.closed_at ? fmtDateTime(i.closed_at) : '', i.closed_by_name ?? ''].filter(Boolean).join(' · ')}</T>
                    <Button small kind="plain" label={t('Reopen')} onPress={() => reopen(i.id, i.text)} />
                  </View>
                </View>
              )) : null}
            </> : null}
          </Card>
          <Card bodyStyle={{ gap: space.md }}>
            <Field label={t('Days off per week')} value={v.off_per_week} onChangeText={(x) => set('off_per_week', x)} keyboardType="number-pad" maxLength={1} />
            <Field label={t('Minimum rest between shifts (hours)')} value={v.min_rest_hours} onChangeText={(x) => set('min_rest_hours', x)} keyboardType="number-pad" maxLength={2} />
            <Field label={t('Most days in a row')} value={v.max_days_in_row} onChangeText={(x) => set('max_days_in_row', x)} keyboardType="number-pad" maxLength={2} />
            <Choose label={t('Day shift the day before a day off')} value={v.day_before_off} none={t('Not recorded')} options={opts(RULE_DAY_BEFORE)} onChange={(x) => set('day_before_off', x)} />
            <Choose label={t('Share the day shift fairly')} value={v.fair_day} none={t('Not recorded')} options={opts(RULE_FAIR)} onChange={(x) => set('fair_day', x)} />
            <Choose label={t('Two shifts in one day')} value={v.double} none={t('Not recorded')} options={opts(RULE_DOUBLE)} onChange={(x) => set('double', x)} />
            <Choose label={t('Kitchen workers as cashier')} value={v.kw_cashier} none={t('Not recorded')} options={opts(RULE_KW)} onChange={(x) => set('kw_cashier', x)} />
            <View style={{ gap: 6 }}>
              <T size="sm" weight="500" color={color.ink2}>{t('No days off on')}</T>
              <MultiChips options={Object.entries(SF_DAY).map(([k, l]) => [k, t(l)])} value={v.no_off_days} onChange={(x) => set('no_off_days', toggle(v.no_off_days, x, Object.keys(SF_DAY)))} />
            </View>
          </Card>
          <Card title={t('Usual shift times')} bodyStyle={{ gap: space.sm }}>
            <TimeOrNone label={t('Day shift from')} value={v.day_start} onChange={(x) => set('day_start', x)} />
            <TimeOrNone label={t('Day shift to')} value={v.day_end} onChange={(x) => set('day_end', x)} />
            <TimeOrNone label={t('Evening shift from')} value={v.eve_start} onChange={(x) => set('eve_start', x)} />
            <TimeOrNone label={t('Evening shift to')} value={v.eve_end} onChange={(x) => set('eve_end', x)} />
            <TimeOrNone label={t('Full day from')} value={v.full_start} onChange={(x) => set('full_start', x)} />
            <TimeOrNone label={t('Full day to')} value={v.full_end} onChange={(x) => set('full_end', x)} />
            <T size="xs" muted>{t('A workplace can have its own times on the Workplaces page.')}</T>
          </Card>
          <Card bodyStyle={{ gap: space.md }}>
            <Field label={t('Who covers a day off, in order')} value={v.cover_order} onChangeText={(x) => set('cover_order', x)} maxLength={3000} multiline placeholder={t('Write the order')} />
            <Field label={t('Ramadan and holidays')} value={v.ramadan} onChangeText={(x) => set('ramadan', x)} maxLength={3000} multiline placeholder={t('Different hours or rules during Ramadan, Eid, National Day…')} />
            <Field label={t('Other rules')} value={v.other} onChangeText={(x) => set('other', x)} maxLength={3000} multiline placeholder={t('Other rules the schedule must follow')} />
            {problem ? <Note tone="bad">{problem}</Note> : null}
            <Button label={t('Save the rules')} icon="checkmark" busy={busy} disabled={!dirty || !!problem} onPress={() => { void save(); }} />
            {!dirty ? <T size="xs" muted>{t('Nothing has changed yet.')}</T> : null}
          </Card>
        </> : null}
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={() => { setSheet(null); void qc.invalidateQueries({ queryKey: ['staff', 'rules'] }); }} />
    </Screen>
  );
}
