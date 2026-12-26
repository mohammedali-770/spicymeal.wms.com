// Import cost centers from the company's own Excel (.xlsx) or CSV file, native (the website's CostCenterImport).
// The file is read on the phone (lib/sheet-read); the person says which column is which, the server checks the
// rows, problems can be corrected or skipped, and nothing is saved until the import is confirmed. Administrator only.
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { useLeaveGuard } from '@/components/LeaveGuard';
import { Chips, os } from '@/components/OrdersUi';
import { Stat, Stats, Toggle } from '@/components/StockUi';
import { Badge, Button, Card, Field, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { pickDocument } from '@/lib/pick-file';
import { CC_FIELD_LABEL, CC_IMPORT_FIELDS, CC_OUTCOME, importRows, type ImportCheck, type ImportRow } from '@/lib/setup-core';
import { bytesOf, colName, detect, readSheets, type Sheet } from '@/lib/sheet-read';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function CcImport() {
  const { t } = useSession();
  const [file, setFile] = useState<string | null>(null);
  const [sheets, setSheets] = useState<Sheet[] | null>(null);
  const [si, setSi] = useState(0);
  const [header, setHeader] = useState(0);
  const [map, setMap] = useState<Record<string, number | ''>>({});
  const [rows, setRows] = useState<ImportRow[] | null>(null);
  const [res, setRes] = useState<ImportCheck | null>(null);
  const [busy, setBusy] = useState('');
  const gen = useRef(0); // a change to the file or columns makes an answer still on its way out of date
  const release = useLeaveGuard(!!sheets && !busy, 'Leave without importing?', 'Nothing is imported.');
  const pickSheet = (all: Sheet[], i: number) => { const d = detect(all[i].rows, CC_IMPORT_FIELDS); setSi(i); setHeader(d.header_row); setMap(d.mapping); setRes(null); gen.current += 1; };
  const choose = async () => {
    try {
      const p = await pickDocument(true);
      if (!p) return;
      const all = readSheets(bytesOf(p.data), p.name);
      setFile(p.name); setSheets(all); setRows(null); pickSheet(all, Math.max(0, all.findIndex((s) => !s.hidden && s.rows.length)));
    } catch (e) { setFile(null); setSheets(null); setRes(null); gen.current += 1; Alert.alert(t((e as Error).message)); }
  };
  const sh = sheets?.[si];
  const send = (rs: ImportRow[], confirm: boolean) => {
    setBusy(confirm ? 'go' : 'check');
    const mine = gen.current;
    api<ImportCheck>('POST', '/api/cost-centers/import', { file_name: file, sheet_name: sh?.name, rows: rs.map(({ row_number, code, name, department, branch, description, status, skip }) => ({ row_number, code, name, department, branch, description, status, skip })), confirm })
      .then((r) => {
        if (r.saved) { release(); Alert.alert(t('Cost centers imported')); router.replace({ pathname: '/pay/cc-imports', params: { id: String(r.import_id) } }); return; }
        if (mine !== gen.current) return;
        setRes(r); setRows(rs.map((x, i) => ({ ...x, skip: r.rows[i]?.skip ?? x.skip })));
      })
      .catch((e: Error) => Alert.alert(t('Not sent'), t(e.message))).finally(() => setBusy(''));
  };
  const check = () => {
    if (!sh) return;
    const b = importRows(sh.rows, header, map);
    if (b.problem) { Alert.alert(t(b.problem)); return; }
    send(b.rows!, false);
  };
  const fix = (i: number, k: 'code' | 'name' | 'skip', v: string | boolean) => setRows((o) => o && o.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const go = () => {
    if (!res || !rows) return;
    const s = res.summary;
    Alert.alert(t('Import these cost centers?'), `${t('New')}: ${s.created} · ${t('Will be updated')}: ${s.updated} · ${t('No change')}: ${s.unchanged} · ${t('Left out')}: ${s.skipped + s.rejected}\n\n${t('Nothing is deleted. The import is kept in the import history.')}`, [
      { text: t('Cancel'), style: 'cancel' }, { text: t('Import'), onPress: () => send(rows, true) },
    ]);
  };
  const colOpts = sh ? [{ value: '', label: t('Not in the file') }, ...(sh.rows[header] ?? []).map((h, i) => ({ value: String(i), label: `${colName(i)}${h ? ` · ${String(h).slice(0, 40)}` : ''}` }))] : [];
  return (
    <Screen>
      <TopBar title={t('Import Cost Centers')} icon="cloud-upload" onBack={() => (router.canGoBack() ? router.back() : router.replace('/pay/cost-centers'))} />
      <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 60 }]} keyboardShouldPersistTaps="handled">
        <PageHead title={t('Import Cost Centers')} sub={t('From your own Excel (.xlsx) or CSV file. Nothing is saved until you confirm.')} icon="cloud-upload" />
        <Card title={`1 · ${t('Choose the file')}`} bodyStyle={{ gap: space.sm }}>
          <Button kind="plain" icon="document-attach-outline" label={file ?? t('Choose the file')} onPress={() => { void choose(); }} />
          {file ? null : <T size="xs" muted>{t('Codes are kept exactly as they are in the file, including zeros at the start. A cost center that is already here is updated, never duplicated; one that is missing from the file is left as it is.')}</T>}
        </Card>
        {sh && sheets ? (
          <Card title={`2 · ${t('Tell us which column is which')}`} bodyStyle={{ gap: space.md }}>
            {sheets.length > 1 ? <Chips items={sheets.map((s, i) => [String(i), `${s.name}${s.hidden ? ` (${t('hidden')})` : ''} · ${s.rows.length}`] as [string, string])} value={String(si)} onChange={(v) => pickSheet(sheets, Number(v))} /> : null}
            <Choose label={t('The headings are in row')} value={String(header)} onChange={(v) => { const h = Number(v); setHeader(h); setMap(detect([sh.rows[h] ?? []], CC_IMPORT_FIELDS).mapping); setRes(null); gen.current += 1; }}
              options={sh.rows.slice(0, 20).map((_, i) => ({ value: String(i), label: String(i + 1) }))} />
            {Object.keys(CC_FIELD_LABEL).map((k) => (
              <Choose key={k} label={t(CC_FIELD_LABEL[k])} required={k === 'code' || k === 'name'} value={map[k] === '' || map[k] == null ? '' : String(map[k])}
                onChange={(v) => { setMap((o) => ({ ...o, [k]: v === '' ? '' : Number(v) })); setRes(null); gen.current += 1; }} options={colOpts} />
            ))}
            {sh.truncated ? <Note tone="warn">{t('The sheet is very long; only the first 10,000 rows were read.')}</Note> : null}
            <ScrollView horizontal style={{ borderWidth: 1, borderColor: color.line, borderRadius: 8 }}>
              <View style={{ padding: space.sm, gap: 2 }}>
                {sh.rows.slice(0, 10).map((row, i) => (
                  <View key={i} style={{ flexDirection: 'row', gap: space.sm, backgroundColor: i === header ? color.goldTint : undefined }}>
                    <T size="xs" muted style={{ width: 22 }}>{i + 1}</T>
                    {row.map((c, j) => <T key={j} size="xs" style={{ width: 110 }} numberOfLines={1}>{String(c).slice(0, 40)}</T>)}
                  </View>
                ))}
              </View>
            </ScrollView>
            <T size="xs" muted>{sh.rows.length ? t('{n} row(s) under the headings', { n: Math.max(0, sh.rows.length - header - 1) }) : t('This sheet is empty.')}</T>
            <Button icon="checkmark-done" label={t('Check the file')} busy={busy === 'check'} disabled={!!busy} onPress={check} />
          </Card>
        ) : null}
        {res && rows ? (
          <Card title={`3 · ${t('Check, then import')}`} bodyStyle={{ gap: space.md }}>
            <Stats>
              {([['created', 'New'], ['updated', 'Will be updated'], ['unchanged', 'No change'], ['skipped', 'Skipped'], ['rejected', 'Have a problem']] as const).map(([k, l]) => (
                <Stat key={k} value={String(res.summary[k])} label={t(l)} hot={k === 'rejected' && res.summary[k] > 0} />
              ))}
            </Stats>
            {res.summary.rejected ? <Note tone="warn">{`${t('Some rows have a problem.')} ${t('Correct them here and check again, tick “Skip” to leave them out, or fix the file and upload it again. Rows with a problem are never imported.')}`}</Note> : null}
            {res.not_in_file ? <T size="xs" muted>{t('{n} cost center(s) already here are not in this file. They stay exactly as they are.', { n: res.not_in_file })}</T> : null}
            {res.rows.map((x, i) => {
              const bad = x.outcome === 'REJECTED' || (x.outcome === 'SKIPPED' && x.errors.length > 0);
              const [w, tone] = CC_OUTCOME[x.outcome] ?? [x.outcome, 'plain'];
              return (
                <View key={x.row_number} style={{ gap: 6, paddingBottom: space.sm, borderBottomWidth: 1, borderBottomColor: color.line }}>
                  <View style={os.row}>
                    <T size="xs" muted>{t('Row')} {x.row_number}</T>
                    <T weight="600" style={{ flex: 1 }}>{bad ? '' : `${x.code} · ${x.name}`}</T>
                    <Badge label={t(w)} tone={tone} />
                  </View>
                  {bad ? (
                    <View style={[os.row, { gap: space.sm }]}>
                      <View style={{ flex: 1 }}><Field label={t('CC Code')} value={rows[i]?.code ?? ''} onChangeText={(v) => fix(i, 'code', v)} /></View>
                      <View style={{ flex: 2 }}><Field label={t('CC Name')} value={rows[i]?.name ?? ''} onChangeText={(v) => fix(i, 'name', v)} /></View>
                    </View>
                  ) : null}
                  {[x.department, x.branch].filter(Boolean).length ? <T size="xs" muted>{[x.department, x.branch].filter(Boolean).join(' · ')}</T> : null}
                  {x.errors.map((e, j) => <T key={j} size="xs" color={color.bad}>{t(e)}</T>)}
                  {x.changes.map((c, j) => { const v = (x: unknown) => (c.field === 'active' ? t(x ? 'Active' : 'Inactive') : String(x ?? '—')); return <T key={`c${j}`} size="xs" muted>{`${t(CC_FIELD_LABEL[c.field === 'active' ? 'status' : c.field] ?? c.field)}: ${v(c.from)} → ${v(c.to)}`}</T>; })}
                  <Toggle on={!!rows[i]?.skip} onChange={(v) => fix(i, 'skip', v)} label={t('Skip')} />
                </View>
              );
            })}
            <View style={[os.row, { flexWrap: 'wrap' }]}>
              <Button small kind="plain" icon="refresh" label={t('Check again')} busy={busy === 'check'} disabled={!!busy} onPress={() => send(rows, false)} />
              <Button small icon="cloud-upload" label={t('Import {n} cost center(s)', { n: res.summary.created + res.summary.updated })} busy={busy === 'go'}
                disabled={!!busy || !(res.summary.created + res.summary.updated + res.summary.unchanged)} onPress={go} />
            </View>
          </Card>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
