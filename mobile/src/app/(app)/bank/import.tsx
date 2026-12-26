// Import a bank statement, native (the website's BankImport): the Excel (.xlsx) or CSV file the bank gives is read on
// the phone, the person says which column is which (kept for the next statement of the same account), the server
// checks the rows and finds lines already here, and nothing is saved until the import is confirmed.
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { useLeaveGuard } from '@/components/LeaveGuard';
import { Chips, Failed, os } from '@/components/OrdersUi';
import { Stat, Stats, Toggle } from '@/components/StockUi';
import { Badge, Button, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { accountName, BK_FIELD_LABEL, BK_FIELDS, BK_MODE_FIELDS, BK_OUTCOME, findLayout, layoutOf, modeFor, statementRows, type BankAccount, type BankCheck, type BkMode } from '@/lib/bank-core';
import { fmtDate } from '@/lib/format';
import { sar } from '@/lib/me-core';
import { pickDocument } from '@/lib/pick-file';
import { bytesOf, colName, detect, readSheets, type Sheet } from '@/lib/sheet-read';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

type Row = Record<string, string | number | undefined>;

export default function BankImport() {
  const p = useLocalSearchParams<{ account_id?: string }>();
  const { t, user } = useSession();
  const cfo = user?.role === 'CFO';
  const a = useQuery({ queryKey: ['bank', 'accounts'], queryFn: () => api<{ accounts: BankAccount[] }>('GET', '/api/bank/accounts') });
  const accounts = (a.data?.accounts ?? []).filter((x) => x.active);
  const [acc, setAcc] = useState(p.account_id ?? '');
  const account = accounts.find((x) => String(x.id) === acc) ?? accounts[0];
  const [file, setFile] = useState<string | null>(null);
  const [sheets, setSheets] = useState<Sheet[] | null>(null);
  const [si, setSi] = useState(0);
  const [header, setHeader] = useState(0);
  const [map, setMap] = useState<Record<string, number | ''>>({});
  const [mode, setMode] = useState<BkMode>('SEPARATE');
  const [negative, setNegative] = useState('DEBIT');
  const [order, setOrder] = useState('AUTO');
  const [kept, setKept] = useState(false);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [res, setRes] = useState<BankCheck | null>(null);
  const [busy, setBusy] = useState('');
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const release = useLeaveGuard(!!sheets && !busy, 'Leave without importing?', 'Nothing is imported.');
  // any change to the account, file or columns makes an answer still on its way out of date
  const gen = useRef(0);
  const stale = () => { gen.current += 1; setRes(null); };
  const set = <V,>(f: (v: V) => void) => (v: V) => { f(v); stale(); };
  // the columns: from the account's last import when its headings are all in this file, otherwise worked out
  const setup = (all: Sheet[], i: number, ac: BankAccount | undefined) => {
    const lay = findLayout(ac?.layout ?? null, all, i);
    if (lay) { setSi(lay.sheet); setHeader(lay.header); setMap(lay.map); setMode(lay.mode); setNegative(lay.negative); setOrder(lay.order); setKept(true); }
    else { const d = detect(all[i].rows, BK_FIELDS); setSi(i); setHeader(d.header_row); setMap(d.mapping); setMode(modeFor(d.mapping)); setKept(false); }
    stale();
  };
  const choose = async () => {
    try {
      const pk = await pickDocument(true);
      if (!pk) return;
      const all = readSheets(bytesOf(pk.data), pk.name);
      setFile(pk.name); setSheets(all); setRows(null); setup(all, Math.max(0, all.findIndex((s) => !s.hidden && s.rows.length)), account);
    } catch (e) { setFile(null); setSheets(null); stale(); Alert.alert(t((e as Error).message)); }
  };
  const sh = sheets?.[si];
  const send = (rs: Row[], confirm: boolean, override_reason?: string) => {
    if (!account || !sh) return;
    setBusy(confirm ? 'go' : 'check');
    const mine = gen.current;
    return api<BankCheck>('POST', '/api/bank/import', { account_id: account.id, file_name: file, sheet_name: sh.name, options: { amount_mode: mode, negative_is: negative, date_order: order }, rows: rs, confirm, override_reason,
      layout: confirm ? layoutOf(sh, header, map, mode, negative, order) : undefined })
      .then((r) => {
        if (r.saved) { release(); Alert.alert(t('Bank statement imported')); router.replace({ pathname: '/bank/imports', params: { id: String(r.import_id) } }); return; }
        if (mine !== gen.current) return;
        setRes(r); setRows(rs);
      })
      .catch((e: Error) => Alert.alert(t('Not sent'), t(e.message))).finally(() => setBusy(''));
  };
  const check = () => {
    if (!sh) return;
    const b = statementRows(sh.rows, header, map, mode);
    if (b.problem) { Alert.alert(t(b.problem)); return; }
    void send(b.rows as Row[], false);
  };
  const decide = (i: number, d: 'skip' | 'keep', on: boolean) => setRows((o) => o && o.map((x, j) => (j === i ? { ...x, decision: on ? d : undefined } : x)));
  const go = () => {
    if (!res || !rows) return;
    const s = res.summary;
    Alert.alert(t('Import this statement?'), `${t('Will be imported')}: ${s.imported + s.duplicate_kept} · ${t('Left out')}: ${s.duplicate + s.skipped + s.rejected}\n\n${t('Importing only records what the bank already did. No payment is made and nothing is matched yet.')}`, [
      { text: t('Cancel'), style: 'cancel' },
      { text: t('Import'), onPress: () => {
        if (!s.kept_existing) { void send(rows, true); return; }
        setSheet({ title: t('Import lines that are already here?'), danger: true, ok: t('Import anyway'), done: 'Bank statement imported',
          intro: `${t('{n} line(s) in this file are already in this account. Importing them again records the same bank movement twice.', { n: s.kept_existing })}\n\n${t('Do this only when the bank really made the same payment twice. The reason is kept with the lines.')}`,
          fields: [{ name: 'reason', label: t('Reason'), kind: 'long', required: true }], save: async (v) => { await send(rows, true, v.reason); } });
      } },
    ]);
  };
  const back = () => (router.canGoBack() ? router.back() : router.replace('/bank'));
  const top = <TopBar title={t('Import a Bank Statement')} icon="cloud-upload" onBack={back} />;
  if (a.isPending) return <Screen>{top}<Loading /></Screen>;
  if (a.isError) return <Screen>{top}<Failed error={a.error} retry={() => { void a.refetch(); }} /></Screen>;
  if (!account) return <Screen>{top}<ScrollView contentContainerStyle={os.wrap}><Note tone="warn">{t('No bank account has been added yet.')}</Note></ScrollView></Screen>;
  const colOpts = sh ? [{ value: '', label: t('Not in the file') }, ...(sh.rows[header] ?? []).map((h, i) => ({ value: String(i), label: `${colName(i)}${h ? ` · ${String(h).slice(0, 40)}` : ''}` }))] : [];
  const has = (k: string) => map[k] !== '' && map[k] != null;
  const need = (k: string) => k === 'date' || k === 'amount' || k === 'type' || (k === 'debit' && !has('credit')) || (k === 'credit' && !has('debit'));
  const s = res?.summary;
  return (
    <Screen>
      {top}
      <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 60 }]} keyboardShouldPersistTaps="handled">
        <PageHead title={t('Import a Bank Statement')} sub={t('From the Excel (.xlsx) or CSV file your bank gives you. Nothing is saved until you confirm.')} icon="cloud-upload" />
        <Card title={`1 · ${t('Choose the account and the file')}`} bodyStyle={{ gap: space.sm }}>
          {accounts.length > 1 ? <Choose label={t('Bank account')} value={String(account.id)} onChange={(v) => { setAcc(v); if (sheets) setup(sheets, si, accounts.find((x) => String(x.id) === v)); }} options={accounts.map((x) => ({ value: String(x.id), label: accountName(x) }))} />
            : <T size="sm">{accountName(account)}</T>}
          <Button kind="plain" icon="document-attach-outline" label={file ?? t('Choose a file')} onPress={() => { void choose(); }} />
          {file ? null : <T size="xs" muted>{t('The file is read on this device. Lines that are already here are recognised and left out, so the same statement — or one that overlaps an earlier one — can be imported safely.')}</T>}
        </Card>
        {sh && sheets ? (
          <Card title={`2 · ${t('Tell us which column is which')}`} bodyStyle={{ gap: space.md }}>
            {kept ? <Note>{t('The columns are set as in the last statement imported into this account. Check them, then press “Check the file”.')}</Note> : null}
            {sheets.length > 1 ? <Chips items={sheets.map((x, i) => [String(i), `${x.name}${x.hidden ? ` (${t('hidden')})` : ''} · ${x.rows.length}`] as [string, string])} value={String(si)} onChange={(v) => setup(sheets, Number(v), undefined)} /> : null}
            <Choose label={t('The headings are in row')} value={String(header)} onChange={set((v: string) => { const h = Number(v); setHeader(h); setMap(detect([sh.rows[h] ?? []], BK_FIELDS).mapping); })}
              options={sh.rows.slice(0, 20).map((_, i) => ({ value: String(i), label: String(i + 1) }))} />
            <Choose label={t('How the file shows amounts')} value={mode} onChange={set((v: string) => setMode(v as BkMode))}
              options={[{ value: 'SEPARATE', label: t('One column for money out, one for money in') }, { value: 'SIGNED', label: t('One column, with a minus sign') }, { value: 'TYPE', label: t('One column, and a column saying debit or credit') }]} />
            {mode === 'SIGNED' ? <Choose label={t('A minus amount means')} value={negative} onChange={set(setNegative)} options={[{ value: 'DEBIT', label: t('Money out of the account') }, { value: 'CREDIT', label: t('Money into the account') }]} /> : null}
            <Choose label={t('Dates like 03/04/2026 are')} value={order} onChange={set(setOrder)} options={[{ value: 'AUTO', label: t('Work it out from the file') }, { value: 'DMY', label: t('Day first (3 April)') }, { value: 'MDY', label: t('Month first (4 March)') }]} />
            {BK_MODE_FIELDS[mode].map((k) => (
              <Choose key={k} label={t(BK_FIELD_LABEL[k])} required={need(k)} value={has(k) ? String(map[k]) : ''} onChange={set((v: string) => setMap((o) => ({ ...o, [k]: v === '' ? '' : Number(v) })))} options={colOpts} />
            ))}
            {sh.truncated ? <Note tone="warn">{t('The sheet is very long; only the first 10,000 rows were read.')}</Note> : null}
            <ScrollView horizontal style={{ borderWidth: 1, borderColor: color.line, borderRadius: 8 }}>
              <View style={{ padding: space.sm, gap: 2 }}>
                {sh.rows.slice(0, 12).map((row, i) => (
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
        {res && s && rows ? (
          <Card title={`3 · ${t('Check, then import')}`} bodyStyle={{ gap: space.md }}>
            <Stats>
              {([['imported', 'Will be imported'], ['duplicate', 'Already here — left out'], ['duplicate_kept', 'Duplicates kept'], ['skipped', 'Skipped'], ['rejected', 'Have a problem']] as const).map(([k, l]) => (
                <Stat key={k} value={String(s[k])} label={t(l)} hot={k === 'rejected' && s[k] > 0} />
              ))}
              <Stat value={sar(s.debit_h)} label={`${t('Money out (SAR)')} · ${s.debit_count}`} />
              <Stat value={sar(s.credit_h)} label={`${t('Money in (SAR)')} · ${s.credit_count}`} />
            </Stats>
            {s.date_from ? <T size="xs" muted>{`${t('Dates in the file:')} ${fmtDate(s.date_from)} – ${fmtDate(s.date_to ?? '')} · ${t(s.date_order === 'MDY' ? 'read as month first' : 'read as day first')}`}</T> : null}
            {s.balance_check ? (s.balance_check.ok ? <Note tone="ok">{t('The balance column agrees with the amounts on every row.')}</Note>
              : <Note tone="warn">{`${t('The balance column does not agree with the amounts on {n} row(s).', { n: s.balance_check.breaks })} ${t('Check that money out and money in are not the wrong way round, and that no rows are missing.')}`}</Note>) : null}
            {s.rejected ? <Note tone="warn">{`${t('Some rows have a problem.')} ${t('They are never imported. Fix the file and upload it again, or go ahead without them.')}`}</Note> : null}
            {s.duplicate ? <Note>{`${t('Some rows look the same as a line that is already here, or as another row in this file.')} ${t('They are left out. Tick “Import anyway” only when the bank really made the same payment twice.')} ${t(cfo ? 'For a line that is already in this account you will be asked for the reason.' : 'A line that is already in this account can be imported again only by the CFO, with a reason.')}`}</Note> : null}
            {res.rows.map((x, i) => {
              const [w, tone] = BK_OUTCOME[x.outcome] ?? [x.outcome, 'plain'];
              return (
                <View key={x.row_number} style={{ gap: 4, paddingBottom: space.sm, borderBottomWidth: 1, borderBottomColor: color.line }}>
                  <View style={os.row}>
                    <T size="xs" muted>{t('Row')} {x.row_number}</T>
                    <T size="xs" color={x.txn_date ? color.ink2 : color.bad} style={{ flex: 1 }}>{x.txn_date ? fmtDate(x.txn_date) : x.raw_date}</T>
                    <T weight="700" color={x.direction === 'CREDIT' ? color.ok : undefined}>{x.amount_h ? `${x.direction === 'DEBIT' ? '−' : '+'}${sar(x.amount_h)}` : ''}</T>
                  </View>
                  <T size="sm">{(x.description ?? '').slice(0, 90)}{x.reference ? `  ·  ${x.reference}` : ''}</T>
                  <View style={os.row}><Badge label={t(w)} tone={tone} /></View>
                  {x.errors.map((e, j) => <T key={j} size="xs" color={color.bad}>{t(e)}</T>)}
                  {x.duplicate ? <>
                    <T size="xs" muted>{x.duplicate.kind === 'EXISTING' ? `${t('Same as')} ${x.duplicate.code}` : `${t('Same as row')} ${x.duplicate.row_number}`}</T>
                    {x.duplicate.kind === 'EXISTING' && !cfo ? <T size="xs" muted>{t('Only the CFO can import this line again.')}</T>
                      : <Toggle on={rows[i]?.decision === 'keep'} onChange={(v) => decide(i, 'keep', v)} label={t('Import anyway')} />}
                  </> : <Toggle on={rows[i]?.decision === 'skip'} onChange={(v) => decide(i, 'skip', v)} label={t('Skip')} />}
                </View>
              );
            })}
            <View style={[os.row, { flexWrap: 'wrap' }]}>
              <Button small kind="plain" icon="refresh" label={t('Check again')} busy={busy === 'check'} disabled={!!busy} onPress={() => { void send(rows, false); }} />
              <Button small icon="cloud-upload" label={t('Import {n} bank line(s)', { n: s.imported + s.duplicate_kept })} busy={busy === 'go'} disabled={!!busy || !(s.imported + s.duplicate_kept)} onPress={go} />
            </View>
          </Card>
        ) : null}
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={() => setSheet(null)} />
    </Screen>
  );
}
