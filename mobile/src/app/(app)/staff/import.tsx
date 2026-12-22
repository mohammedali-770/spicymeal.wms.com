// Import staff from the owner's file (the website's #/staff/import): adds new people and updates changed details.
// It never removes anyone and never changes who has left. The file is checked first; nothing is saved until Import.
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
import { pickDocument } from '@/lib/pick-file';
import { bytesOf } from '@/lib/sheet-read';
import { staffRows, utf8, type StaffImportCheck } from '@/lib/staff-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function StaffImport() {
  const { t } = useSession();
  const qc = useQueryClient();
  const [file, setFile] = useState<{ name: string; rows: Record<string, unknown>[] } | null>(null);
  const [places, setPlaces] = useState<Record<string, number>>({});
  const [ev, setEv] = useState<StaffImportCheck | null>(null);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const check = async (f: { name: string; rows: Record<string, unknown>[] }, pl: Record<string, number>) => {
    setBusy(true); setProblem('');
    try { setEv(await api<StaffImportCheck>('POST', '/api/staff/import', { file_name: f.name, rows: f.rows, places: pl })); }
    catch (e) { setEv(null); setProblem(e instanceof Error ? t(e.message) : String(e)); }
    finally { setBusy(false); }
  };
  const choose = async () => {
    setProblem('');
    try {
      const p = await pickDocument(true);
      if (!p) return;
      const u8 = bytesOf(p.data);
      if (u8.length > 1.5 * 1024 * 1024) throw new Error('The file is too large (at most 1.5 MB)');
      let data: unknown;
      try { data = JSON.parse(utf8(u8)); } catch { throw new Error('This file could not be read. It must be a .json staff list.'); }
      const f = { name: p.name, rows: staffRows(data) };
      setFile(f); setPlaces({}); setEv(null);
      await check(f, {});
    } catch (e) { setProblem(e instanceof Error ? t(e.message) : String(e)); }
  };
  const place = (k: string, v: string) => {
    const next = { ...places };
    if (v === '') delete next[k]; else next[k] = Number(v);
    setPlaces(next);
    if (file && ev && ev.unknown_places.every((u) => next[u.key] != null)) void check(file, next);
  };
  const s = ev?.summary;
  const go = () => {
    if (!file || !s) return;
    setSheet({
      title: t('Import this file?'), ok: t('Import'), done: 'The file is imported', fields: [],
      intro: `${s.created} ${t('new')} · ${s.updated} ${t('changed')} · ${s.rejected} ${t('not imported')}`,
      save: async () => { await api('POST', '/api/staff/import', { file_name: file.name, rows: file.rows, places, confirm: true }); },
    });
  };
  const rows = ev?.rows ?? [];
  const bad = rows.filter((r) => r.outcome === 'REJECTED'), ch = rows.filter((r) => r.outcome === 'UPDATED'), nw = rows.filter((r) => r.outcome === 'CREATED');
  const blocked = !ev || ev.unknown_places.length > 0 || (s ? s.created + s.updated + s.unchanged === 0 : true);
  return (
    <Screen>
      <TopBar title={t('Import staff from a file')} icon="cloud-upload-outline" onBack={() => (router.canGoBack() ? router.back() : router.replace('/staff'))} />
      <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled">
        <PageHead title={t('Import staff from a file')} sub={t('Adds new people and updates changed details. It never removes anyone and never changes who has left.')} icon="cloud-upload-outline" />
        <StaffNav cur="/staff/import" />
        <Card bodyStyle={{ gap: space.sm }}>
          <Button icon="document-outline" label={file ? `${t('Choose another file')} (${file.name})` : t('Choose the staff file (.json)')} busy={busy} onPress={() => { void choose(); }} />
          <T size="xs" muted>{t('The file is checked first; nothing is saved until you press Import. Each person needs a number and a name; job, workplace and department are optional.')}</T>
        </Card>
        <Card title={t('Staffing facts')} bodyStyle={{ gap: space.sm }}>
          <T size="xs" muted>{t('Days off, shifts, branch lists, workplace facts and rules collected in the staffing facts sheet are imported separately.')}</T>
          <Button small kind="plain" label={t('Import staffing facts')} onPress={() => router.push({ pathname: '/web', params: { to: '#/staff/facts-import' } })} style={{ alignSelf: 'flex-start' }} />
        </Card>
        {problem ? <Note tone="bad">{problem}</Note> : null}
        {ev && s ? <>
          <Stats>
            <Stat value={String(s.created)} label={t('New people')} />
            <Stat value={String(s.updated)} label={t('Will change')} />
            <Stat value={String(s.unchanged)} label={t('No change')} />
            <Stat value={String(s.rejected)} label={t('Not imported')} hot={s.rejected > 0} />
          </Stats>
          {s.not_in_file ? <Note tone="info">{`${s.not_in_file} ${t('people already in the system are not in this file. They are left exactly as they are.')}`}</Note> : null}
          {ev.unknown_places.length ? (
            <Card title={t('Where do these workplaces belong?')} bodyStyle={{ gap: space.sm }}>
              <T size="xs" muted>{t('These names in the file do not match a branch in the system. Choose the branch, or say it is not a branch. The choice is remembered for next time.')}</T>
              {ev.unknown_places.map((u) => (
                <Choose key={u.key} label={`${u.name} · ${u.rows}`} value={places[u.key] != null ? String(places[u.key]) : ''} placeholder={t('Choose…')}
                  options={[{ value: '0', label: t('Not a branch (keep the name)') }, ...ev.branches.map((b) => ({ value: String(b.id), label: b.branch_name }))]} onChange={(v) => place(u.key, v)} />
              ))}
            </Card>
          ) : null}
          {bad.length ? <Card title={t('Not imported')}>{bad.map((r) => (
            <View key={r.row_number} style={{ paddingVertical: 5, borderBottomWidth: 1, borderBottomColor: color.line }}>
              <T size="sm" weight="600">{`${t('Row')} ${r.row_number}${r.staff_no ? ` · ${r.staff_no}` : ''}`}</T>
              {r.errors.map((e, k) => <T key={k} size="xs" color={color.bad}>{t(e)}</T>)}
            </View>
          ))}</Card> : null}
          {ch.length ? <Card title={t('Will change')}>{ch.map((r) => (
            <View key={r.row_number} style={{ paddingVertical: 5, borderBottomWidth: 1, borderBottomColor: color.line }}>
              <T size="sm" weight="600">{`${r.staff_no} · ${r.name}`}</T>
              {r.changes.map((c, k) => <T key={k} size="xs" muted>{`${t(c.field)}: ${c.from ?? '—'} → ${c.to ?? '—'}`}</T>)}
              {r.left ? <T size="xs" muted>{t('Marked as left — stays that way.')}</T> : null}
            </View>
          ))}</Card> : null}
          {nw.length ? <Card title={t('New people')}>{nw.map((r) => (
            <View key={r.row_number} style={[os.line, { paddingVertical: 5 }]}>
              <View style={{ flex: 1 }}><T size="sm" weight="600">{`${r.staff_no} · ${r.name}`}</T><T size="xs" muted>{[r.job_title, r.department, r.place].filter(Boolean).join(' · ')}</T></View>
              {r.pending ? <Badge label={t('To choose')} tone="warn" /> : null}
            </View>
          ))}</Card> : null}
          <Button label={t('Import')} icon="checkmark" disabled={blocked || busy} onPress={go} />
        </> : null}
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(m) => {
        setSheet(null); void qc.invalidateQueries({ queryKey: ['staff'] }); Alert.alert(t(m)); router.replace('/staff');
      }} />
    </Screen>
  );
}
