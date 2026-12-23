// Import staffing facts (the website's #/staff/facts-import): brings in what was collected in the staffing facts sheet:
// people's days off and shifts, workplaces, rules, added people and the owner's open questions. On a phone the sheet's
// .json files are chosen together (a folder cannot be chosen). Nothing is saved until Import.
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { os } from '@/components/OrdersUi';
import { StaffNav } from '@/components/StaffUi';
import { Stat, Stats } from '@/components/StockUi';
import { Badge, Button, Card, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { pickJsonFiles } from '@/lib/pick-file';
import { factsReady, sortFacts, type Change, type FactsBody, type FactsImportCheck, type FactsFile } from '@/lib/staff-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function StaffFactsImport() {
  const { t } = useSession();
  const qc = useQueryClient();
  const [got, setGot] = useState<{ name: string; body: FactsBody } | null>(null);
  const [choices, setChoices] = useState<Record<string, number>>({});
  const [ev, setEv] = useState<FactsImportCheck | null>(null);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const check = async (g: { name: string; body: FactsBody }, ch: Record<string, number>) => {
    setBusy(true); setProblem('');
    try { setEv(await api<FactsImportCheck>('POST', '/api/staff/facts/import', { ...g.body, file_name: g.name, choices: ch })); }
    catch (e) { setEv(null); setProblem(e instanceof Error ? t(e.message) : String(e)); }
    finally { setBusy(false); }
  };
  const choose = async () => {
    setProblem('');
    try {
      const p = await pickJsonFiles();
      if (!p) return;
      const read: FactsFile[] = [], skipped = [...p.skipped];
      for (const f of p.files) { try { read.push({ name: f.name, data: JSON.parse(f.text) }); } catch { skipped.push(f.name); } }
      if (!read.length) throw new Error('None of the chosen files could be read. Choose the .json files of the staffing facts sheet.');
      const s = sortFacts(read);
      skipped.push(...s.skipped);
      if (skipped.length) Alert.alert(t('{n} file(s) could not be read', { n: skipped.length }), skipped.join('\n'));
      const g = { name: read.length === 1 ? read[0].name : `${read.length} ${t('files')}`, body: s.body };
      setGot(g); setChoices({}); setEv(null);
      await check(g, {});
    } catch (e) { setProblem(e instanceof Error ? t(e.message) : String(e)); }
  };
  const place = (k: string, v: string) => {
    const next = { ...choices };
    if (v === '') delete next[k]; else next[k] = Number(v);
    setChoices(next);
    if (got && ev && ev.unknown_places.every((u) => next[u.key] != null)) void check(got, next);
  };
  const go = () => {
    if (!got) return;
    setSheet({
      title: t('Import these facts?'), ok: t('Import'), done: 'The file is imported', fields: [],
      intro: t('Everything shown above will be saved. People, workplaces and rules that are not in the files stay as they are.'),
      save: async () => { await api('POST', '/api/staff/facts/import', { ...got.body, file_name: got.name, choices, confirm: true }); },
    });
  };
  const Changes = ({ list }: { list: Change[] }) => <>{list.map((c, k) => <T key={k} size="xs" muted>{`${t(c.field)}: ${c.from ?? '—'} → ${c.to ?? '—'}`}</T>)}</>;
  const row = { paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: color.line, gap: 2 } as const;
  const s = ev?.summary;
  const rej = ev ? [...ev.people, ...ev.extras].filter((p) => p.outcome === 'REJECTED') : [];
  const ch = ev?.people.filter((p) => p.changes?.length) ?? [];
  const noted = ev?.people.filter((p) => p.notes?.length && !p.changes?.length) ?? [];
  const nw = ev?.extras.filter((p) => p.outcome === 'CREATED') ?? [];
  const pl = ev?.places.filter((p) => p.errors.length || p.changes?.length) ?? [];
  return (
    <Screen>
      <TopBar title={t('Import staffing facts')} icon="cloud-upload-outline" onBack={() => (router.canGoBack() ? router.back() : router.replace('/staff/import'))} />
      <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled">
        <PageHead title={t('Import staffing facts')} sub={t('Brings in what was collected in the staffing facts sheet. Only what the files contain is applied; everything else is left as it is.')} icon="cloud-upload-outline" />
        <StaffNav cur="/staff/import" />
        <Card bodyStyle={{ gap: space.sm }}>
          <Button icon="documents-outline" label={got ? `${t('Choose other files')} (${got.name})` : t('Choose the files (.json)')} busy={busy} onPress={() => { void choose(); }} />
          <T size="xs" muted>{t('Choose all the .json files of the "staffing_facts_sheet" folder at once. A schedule file can be added too: it tells which branches have a day shift. The files stay on this phone until you press Import.')}</T>
        </Card>
        {problem ? <Note tone="bad">{problem}</Note> : null}
        {ev && s ? <>
          <Stats>
            <Stat value={String(s.people_changed)} label={t('People whose facts change')} />
            <Stat value={String(s.people_same)} label={t('No change')} />
            <Stat value={String(s.added)} label={t('New people')} />
            <Stat value={String(s.places_changed)} label={t('Workplaces that change')} />
            <Stat value={String(s.rules_changed)} label={t('Rules that change')} />
            <Stat value={String(s.people_rejected)} label={t('Not imported')} hot={s.people_rejected > 0} />
          </Stats>
          {ev.unknown_places.length ? (
            <Card title={t('Where do these workplaces belong?')} bodyStyle={{ gap: space.sm }}>
              <T size="xs" muted>{t('These names in the file do not match a branch in the system. Choose the branch, or say it is not a branch. The choice is remembered for next time.')}</T>
              {ev.unknown_places.map((u) => (
                <Choose key={u.key} label={u.name} value={choices[u.key] != null ? String(choices[u.key]) : ''} placeholder={t('Choose…')}
                  options={[{ value: '0', label: t('Not a branch (keep the name)') }, ...ev.branches.map((b) => ({ value: String(b.id), label: b.branch_name }))]} onChange={(v) => place(u.key, v)} />
              ))}
            </Card>
          ) : null}
          {rej.length ? <Card title={t('Not imported')}>{rej.map((p, k) => (
            <View key={k} style={row}>
              <T size="sm" weight="600">{p.staff_no || '—'}</T>
              {p.errors.map((e, j) => <T key={j} size="xs" color={color.bad}>{t(e)}</T>)}
            </View>
          ))}</Card> : null}
          {ev.rules_error?.length ? <Note tone="bad">{ev.rules_error.map((e) => t(e)).join('\n')}</Note> : null}
          {nw.length ? <Card title={t('New people')}>{nw.map((p, k) => (
            <View key={k} style={row}><T size="sm" weight="600">{`${p.staff_no} · ${p.name ?? ''}`}</T>{p.place ? <T size="xs" muted>{p.place}</T> : null}</View>
          ))}</Card> : null}
          {ch.length ? <Card title={t('People whose facts change')}>{ch.map((p, k) => (
            <View key={k} style={row}>
              <View style={os.line}>
                <T size="sm" weight="600" style={{ flex: 1 }}>{`${p.staff_no} · ${p.name ?? ''}`}</T>
                {p.pending ? <Badge label={t('To choose')} tone="warn" /> : null}
              </View>
              <Changes list={p.changes ?? []} />
              {(p.notes ?? []).map((n, j) => <T key={j} size="xs" muted>{t(n)}</T>)}
            </View>
          ))}</Card> : null}
          {noted.length ? <Card title={t('Notes')}>{noted.map((p, k) => (
            <View key={k} style={row}><T size="sm" weight="600">{p.staff_no}</T>{(p.notes ?? []).map((n, j) => <T key={j} size="xs" muted>{t(n)}</T>)}</View>
          ))}</Card> : null}
          {pl.length ? <Card title={t('Workplaces that change')}>{pl.map((p, k) => (
            <View key={k} style={row}>
              <T size="sm" weight="600">{p.name}</T>
              {p.errors.length ? p.errors.map((e, j) => <T key={j} size="xs" color={color.bad}>{t(e)}</T>) : <Changes list={p.changes ?? []} />}
            </View>
          ))}</Card> : null}
          {ev.rules.length && !ev.rules_error?.length ? <Card title={t('Rules that change')}><Changes list={ev.rules} /></Card> : null}
          {ev.items.length ? <Card title={t('Questions added to "Waiting for the owner"')}>{ev.items.map((x, k) => <T key={k} size="sm" style={row}>{x}</T>)}</Card> : null}
          <Button label={t('Import')} icon="checkmark" disabled={!factsReady(ev) || busy} onPress={go} />
        </> : null}
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(m) => {
        setSheet(null); void qc.invalidateQueries({ queryKey: ['staff'] }); Alert.alert(t(m)); router.replace('/staff/check');
      }} />
    </Screen>
  );
}
