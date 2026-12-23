// Load a schedule file (the website's #/staff/schedules/import): brings in the cashier and support services plan, or
// the call center plan, exactly as it is in the file. Nothing is worked out, filled in or corrected. The file is checked
// first; unknown workplaces are matched to branches and first names to people; nothing is saved until Load.
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { os } from '@/components/OrdersUi';
import { KindChip } from '@/components/SchedUi';
import { Stat, Stats } from '@/components/StockUi';
import { Button, Card, Field, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { pickDocument } from '@/lib/pick-file';
import { SC_JOB, agentPicks, importShifts, scDM, type SchedImportCheck } from '@/lib/sched-core';
import { bytesOf } from '@/lib/sheet-read';
import { utf8 } from '@/lib/staff-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function ScheduleImport() {
  const { t } = useSession();
  const qc = useQueryClient();
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  const [choices, setChoices] = useState<Record<string, number>>({});
  const [agents, setAgents] = useState<Record<string, number>>({});
  const [name, setName] = useState('');
  const [ev, setEv] = useState<SchedImportCheck | null>(null);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const check = async (f: { name: string; text: string }, ch: Record<string, number>, ag: Record<string, number>, first = false) => {
    setBusy(true); setProblem('');
    try {
      const x = await api<SchedImportCheck>('POST', '/api/schedules/import', { plan_text: f.text, file_name: f.name, choices: ch, agents: ag });
      setEv(x); setAgents(agentPicks(x.agents, ag));
      if (first) setName(x.name);
    } catch (e) { setEv(null); setProblem(e instanceof Error ? t(e.message) : String(e)); }
    finally { setBusy(false); }
  };
  const choose = async () => {
    setProblem('');
    try {
      const p = await pickDocument(true);
      if (!p) return;
      const u8 = bytesOf(p.data);
      if (u8.length > 3.5 * 1024 * 1024) throw new Error('The file is too large');
      const text = utf8(u8);
      try { JSON.parse(text); } catch { throw new Error('This file could not be read. It must be a .json schedule file.'); }
      const f = { name: p.name, text };
      setFile(f); setChoices({}); setAgents({}); setEv(null);
      await check(f, {}, {}, true);
    } catch (e) { setProblem(e instanceof Error ? t(e.message) : String(e)); }
  };
  const place = (k: string, v: string) => {
    const next = { ...choices };
    if (v === '') delete next[k]; else next[k] = Number(v);
    setChoices(next);
    if (file && ev && ev.unknown_places.every((u) => next[u.key] != null)) void check(file, next, agents);
  };
  const agent = (n: string, v: string) => {
    const next = { ...agents };
    if (v === '') delete next[n]; else next[n] = Number(v);
    setAgents(next);
    if (file && ev && ev.agents.every((a) => next[a.name] != null)) void check(file, choices, next);
  };
  const go = () => {
    if (!file) return;
    setSheet({
      title: t('Load this schedule?'), ok: t('Load'), done: 'Loaded', intro: t('The schedule will be saved exactly as it is in the file.'), fields: [],
      save: async () => {
        const x = await api<{ id: number }>('POST', '/api/schedules/import', { plan_text: file.text, file_name: file.name, choices, agents, name, confirm: true });
        await qc.invalidateQueries({ queryKey: ['staff', 'schedules'] });
        router.replace({ pathname: '/staff/schedule/[id]', params: { id: String(x.id) } });
      },
    });
  };
  const s = ev?.summary;
  return (
    <Screen>
      <TopBar title={t('Load a schedule file')} icon="cloud-upload-outline" onBack={() => (router.canGoBack() ? router.back() : router.replace('/staff/schedules'))} />
      <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled">
        <PageHead title={t('Load a schedule file')} sub={t('Brings in a schedule exactly as it is in the file. Nothing is worked out, filled in or corrected.')} icon="cloud-upload-outline" />
        <Card bodyStyle={{ gap: space.sm }}>
          <Button icon="document-outline" label={file ? `${t('Choose another file')} (${file.name})` : t('Choose the schedule file (.json)')} busy={busy} onPress={() => { void choose(); }} />
          <T size="xs" muted>{t('Either the cashier and support services plan, or the call center plan. The file is checked first; nothing is saved until you press Load.')}</T>
        </Card>
        {problem ? <Note tone="bad">{problem}</Note> : null}
        {ev && s ? <>
          <Stats>
            <Stat value={s.start && s.end ? `${scDM(s.start)} – ${scDM(s.end)}` : '—'} label={`${t('Days')} (${s.days})`} />
            <Stat value={String(s.version)} label={t('Version')} />
            {s.jobs.map((j) => <Stat key={j.job} value={String(j.people)} label={t(SC_JOB[j.job] ?? j.job)} />)}
            <Stat value={String(importShifts(s))} label={t('Shifts')} />
            {s.kind === 'BRANCH' ? <Stat value={String(s.places)} label={t('Branches')} /> : null}
            {s.kind === 'BRANCH' ? <Stat value={String(s.changes)} label={t('Entries in the change log')} /> : null}
          </Stats>
          <Card title={t('Shifts in the file:')}>
            <View style={[os.row, { gap: 6, flexWrap: 'wrap' }]}>{Object.entries(s.by_kind).map(([k, n]) => <KindChip key={k} kind={k} who={String(n)} />)}</View>
          </Card>
          {ev.errors.length ? <Card title={t('This must be put right before the file can be loaded')}>
            {ev.errors.map((e, i) => <T key={i} size="sm" color={color.bad} style={{ paddingVertical: 4 }}>{t(e)}</T>)}
          </Card> : null}
          {ev.unknown_places.length ? (
            <Card title={t('Where do these workplaces belong?')} bodyStyle={{ gap: space.sm }}>
              <T size="xs" muted>{t('These names in the file do not match a branch in the system. Choose the branch, or say it is not a branch. The choice is remembered for next time.')}</T>
              {ev.unknown_places.map((u) => (
                <Choose key={u.key} label={u.name} value={choices[u.key] != null ? String(choices[u.key]) : ''} placeholder={t('Choose…')}
                  options={[{ value: '0', label: t('Not a branch (keep the name)') }, ...ev.branches.map((b) => ({ value: String(b.id), label: b.branch_name }))]} onChange={(v) => place(u.key, v)} />
              ))}
            </Card>
          ) : null}
          {ev.agents.length ? (
            <Card title={t('Who is each person in the file?')} bodyStyle={{ gap: space.sm }}>
              <T size="xs" muted>{t('The file has first names only, so each one must be matched to a person in the staff list. Where exactly one person has that name the system suggests them; please check every line.')}</T>
              {ev.agents.map((a) => (
                <Choose key={a.name} label={a.name} value={agents[a.name] != null ? String(agents[a.name]) : ''} placeholder={t('Choose…')}
                  options={ev.staff.map((x) => ({ value: String(x.id), label: `${x.staff_no} — ${x.name}${a.suggested === x.id ? ' ★' : ''}` }))} onChange={(v) => agent(a.name, v)} />
              ))}
            </Card>
          ) : null}
          <Field label={t('Name of the schedule')} value={name} onChangeText={setName} maxLength={120} />
          <Button label={t('Load')} icon="checkmark" disabled={!ev.ready || busy} onPress={go} />
        </> : null}
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={() => setSheet(null)} />
    </Screen>
  );
}
