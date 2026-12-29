// "Branch Invoices", native (the website's BranchInvoicesOffice, #/branch-invoices): the photos the branches took of
// the invoices suppliers leave at the door, the supplier's month-end statement matched against them, the morning
// check's alerts, the month board and the rules (which supplier delivers to which branch, how often). Accountant and
// CFO work and import; the HR manager settles problems with them; the administrator and General Manager look.
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Alert, Image, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Chips, Empty, Failed, os } from '@/components/OrdersUi';
import { DateRange, Stat, Stats, Toggle } from '@/components/StockUi';
import { Badge, Button, Card, Field, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api, authSource } from '@/lib/api';
import { BI_ALERT_KIND, BI_FIN, BI_RESULT, BI_ST_FIELDS, BI_ST_LABEL, BI_TABS, BI_WORK, biLines, biPasteRows, type BiAlert, type BiBoardRow, type BiInvoice, type BiLists, type BiRule, type BiStatement, type BiStatementRow, type BiTab, WEEKDAYS } from '@/lib/binv-core';
import { lastMonth } from '@/lib/buy-core';
import { fmtDate } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import { pickDocument } from '@/lib/pick-file';
import { useSession } from '@/lib/session';
import { bytesOf, colName, detect, readSheets, type Sheet } from '@/lib/sheet-read';
import { sar } from '@/lib/stock-core';
import { color, radius, space } from '@/lib/theme';

const TABS = BI_TABS.map(([v]) => v);
const line = { gap: 4, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: color.line } as const;

export default function BranchInvoicesOffice() {
  const p = useLocalSearchParams<{ tab?: string; id?: string }>();
  const { t, user } = useSession();
  const role = user?.role ?? '';
  const fin = BI_FIN.includes(role), work = BI_WORK.includes(role);
  const [tab, setTab] = useState<BiTab>(TABS.includes(p.tab as BiTab) ? (p.tab as BiTab) : 'invoices');
  const [stId, setStId] = useState<number | null>(p.id && /^\d+$/.test(p.id) ? Number(p.id) : null);
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const lists = useQuery({ queryKey: ['branch-invoices', 'lists'], queryFn: () => api<BiLists>('GET', '/api/branch-invoices/lists'), staleTime: 10 * 60e3 });
  const L = lists.data ?? { branches: [], suppliers: [] };
  const done = (msg: string) => { setSheet(null); Alert.alert(t(msg)); };
  const open = (id: number) => { setStId(id); setTab('statements'); };
  return (
    <Screen>
      <TopBar title={t('Branch Invoices')} icon="camera" onBack={() => (stId != null ? setStId(null) : router.canGoBack() ? router.back() : router.replace('/buy'))} />
      <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 60 }]} keyboardShouldPersistTaps="handled">
        <PageHead title={t('Branch Invoices')} sub={t('Supplier invoices photographed by the branches, checked against the supplier statements')} icon="camera" />
        <Chips items={BI_TABS.map(([v, w]) => [v, t(w)] as [BiTab, string])} value={tab} onChange={(v) => { setTab(v); setStId(null); }} />
        {tab === 'invoices' ? <InvoicesTab L={L} fin={fin} setSheet={setSheet} /> : null}
        {tab === 'problems' ? <ProblemsTab L={L} work={work} setSheet={setSheet} open={open} /> : null}
        {tab === 'statements' ? (stId != null ? <StatementView id={stId} fin={fin} work={work} setSheet={setSheet} back={() => setStId(null)} /> : <StatementsTab L={L} fin={fin} open={open} />) : null}
        {tab === 'board' ? <BoardTab L={L} /> : null}
        {tab === 'suppliers' ? <RulesTab L={L} fin={fin} setSheet={setSheet} /> : null}
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={done} />
    </Screen>
  );
}

type Sheeter = (s: SheetSpec | null) => void;
const useReload = (fns: (() => unknown)[]) => { useFocusEffect(useCallback(() => { fns.forEach((f) => f()); }, [])); }; // eslint-disable-line react-hooks/exhaustive-deps

function Thumb({ id, big, onPress }: { id: number; big: boolean; onPress: () => void }) {
  const { t } = useSession();
  return (
    <Pressable onPress={onPress} accessibilityRole="imagebutton" accessibilityLabel={t('Photo')}>
      <Image source={authSource(`/api/branch-invoices/${id}/photo`)} style={big ? { width: 260, height: 340, borderRadius: radius.md } : { width: 48, height: 48, borderRadius: radius.sm, backgroundColor: color.chip }} />
    </Pressable>
  );
}

// ── Invoices: every photo, filtered; the accountant checks or corrects the number and total ──
function InvoicesTab({ L, fin, setSheet }: { L: BiLists; fin: boolean; setSheet: Sheeter }) {
  const { t, user } = useSession();
  const today = user?.today ?? riyadhToday();
  const [from, setFrom] = useState(today.slice(0, 8) + '01');
  const [to, setTo] = useState(today);
  const [branch, setBranch] = useState('');
  const [sup, setSup] = useState('');
  const [state, setState] = useState('');
  const [big, setBig] = useState<number | null>(null);
  const qs = new URLSearchParams({ from, to, branch_id: branch, supplier_id: sup, state }).toString();
  const q = useQuery({ queryKey: ['branch-invoices', 'list', qs], placeholderData: keepPreviousData, queryFn: () => api<{ rows: BiInvoice[]; total_h: number }>('GET', `/api/branch-invoices?${qs}`) });
  useReload([() => q.refetch()]);
  const edit = (i: BiInvoice) => setSheet({
    title: t('Check invoice'), ok: t('Save'), done: 'Invoice saved', intro: `${i.branch_name} · ${i.supplier_name} · ${fmtDate(i.invoice_date)}`,
    fields: [{ name: 'total', label: t('Total on the invoice, with VAT (SAR)'), kind: 'decimal', required: true, value: sar(i.total_h).replace(/,/g, '') },
      { name: 'invoice_no', label: t('Invoice number'), value: i.invoice_no ?? '' }, { name: 'note', label: t('Note'), kind: 'long', value: i.note ?? '', max: 300 },
      { name: 'checked', label: t('Checked against the photo'), kind: 'choose', value: i.checked_at ? '1' : '0', options: [{ value: '1', label: t('Yes') }, { value: '0', label: t('Not yet') }] }],
    save: async (v) => { await api('PUT', `/api/branch-invoices/${i.id}`, { total: v.total, invoice_no: v.invoice_no, note: v.note, checked: v.checked === '1' }); void q.refetch(); },
  });
  const cancel = (i: BiInvoice) => setSheet({
    title: t('Cancel this invoice photo?'), ok: t('Cancel the photo'), danger: true, done: 'Invoice photo cancelled', intro: `${i.branch_name} · ${i.supplier_name} · SAR ${sar(i.total_h)}`,
    fields: [{ name: 'reason', label: t('Reason (required)'), kind: 'long', required: true, max: 300 }],
    save: async (v) => { await api('POST', `/api/branch-invoices/${i.id}/cancel`, { reason: v.reason }); void q.refetch(); },
  });
  const states: [string, string][] = [['', 'All'], ['UNCHECKED', 'Not checked'], ['NO_NUMBER', 'No number'], ['UNMATCHED', 'Not on a statement'], ['CANCELLED', 'Cancelled']];
  return (<>
    <Card bodyStyle={{ gap: space.sm }}>
      <DateRange from={from} to={to} onChange={(a, b) => { setFrom(a); setTo(b); }} />
      <Choose label={t('Branch')} value={branch} onChange={setBranch} none={t('All branches')} options={L.branches.map((b) => ({ value: String(b.id), label: b.branch_name }))} />
      <Choose label={t('Supplier')} value={sup} onChange={setSup} none={t('All suppliers')} options={L.suppliers.map((s) => ({ value: String(s.id), label: s.supplier_name }))} />
      <Chips items={states.map(([v, w]) => [v, t(w)] as [string, string])} value={state} onChange={setState} />
    </Card>
    {q.isLoading ? <Loading /> : q.error ? <Failed error={q.error as Error} retry={() => { void q.refetch(); }} /> : q.data ? (
      <Card title={t('Invoices')} right={<T size="sm" muted>{t('{n} invoice(s)', { n: q.data.rows.length }) + ' · SAR ' + sar(q.data.total_h)}</T>}>
        {q.data.rows.length ? q.data.rows.map((i) => {
          const res = i.statement_result ? BI_RESULT[i.statement_result] : null;
          return (
            <View key={i.id} style={line}>
              <View style={[os.row, { gap: space.sm, alignItems: 'flex-start' }]}>
                <Thumb id={i.id} big={big === i.id} onPress={() => setBig(big === i.id ? null : i.id)} />
                <View style={{ flex: 1, gap: 2 }}>
                  <View style={os.row}><T weight="700" style={{ flex: 1 }}>{i.branch_name}</T><T weight="700">{sar(i.total_h)}</T></View>
                  <T size="sm">{i.supplier_name}</T>
                  <T size="xs" muted>{[fmtDate(i.invoice_date), i.invoice_no || t('No number'), i.created_by_name, i.checked_at ? t('Checked') : null, i.cancelled_at ? `${t('Cancelled')}: ${i.cancel_reason ?? ''}` : null].filter(Boolean).join(' · ')}</T>
                  {i.note ? <T size="xs" muted>{i.note}</T> : null}
                  <View style={[os.row, { flexWrap: 'wrap' }]}>
                    {res ? <Badge label={t(res[0])} tone={res[1]} /> : i.cancelled_at ? <Badge label={t('Cancelled')} tone="bad" /> : <Badge label={t('Not on a statement yet')} tone="plain" dot={false} />}
                    {fin && !i.cancelled_at ? <Pressable onPress={() => edit(i)} accessibilityRole="button" hitSlop={8}><T size="sm" color={color.accent}>{t('Check / edit')}</T></Pressable> : null}
                    {fin && !i.cancelled_at && !i.statement_result ? <Pressable onPress={() => cancel(i)} accessibilityRole="button" hitSlop={8}><T size="sm" color={color.bad}>{t('Cancel')}</T></Pressable> : null}
                  </View>
                </View>
              </View>
            </View>
          );
        }) : <T muted>{t('No invoice photos in these dates.')}</T>}
      </Card>
    ) : null}
  </>);
}

// ── Problems: the morning check's alerts and the statements with open lines ──
function ProblemsTab({ L, work, setSheet, open }: { L: BiLists; work: boolean; setSheet: Sheeter; open: (id: number) => void }) {
  const { t } = useSession();
  const [branch, setBranch] = useState('');
  const [showAll, setShowAll] = useState(false);
  const qs = new URLSearchParams({ open: showAll ? '0' : '1', branch_id: branch }).toString();
  const a = useQuery({ queryKey: ['branch-invoices', 'alerts', qs], placeholderData: keepPreviousData, queryFn: () => api<BiAlert[]>('GET', `/api/branch-invoices/alerts?${qs}`) });
  const s = useQuery({ queryKey: ['branch-invoices', 'statements'], queryFn: () => api<BiStatementRow[]>('GET', '/api/branch-invoices/statements') });
  useReload([() => a.refetch(), () => s.refetch()]);
  const settle = (x: BiAlert) => setSheet({
    title: t('Settle'), ok: t('Settle'), done: 'Settled', intro: `${x.branch_name} · ${x.supplier_name} · ${fmtDate(x.day)}`,
    fields: [{ name: 'note', label: t('What was done about it (required)'), kind: 'long', required: true, max: 300 }],
    save: async (v) => { await api('POST', `/api/branch-invoices/alerts/${x.id}/resolve`, { note: v.note }); void a.refetch(); },
  });
  const reopen = async (x: BiAlert) => { try { await api('POST', `/api/branch-invoices/alerts/${x.id}/resolve`, { undo: true }); void a.refetch(); } catch (e) { Alert.alert(t((e as Error).message)); } };
  const openSt = (s.data ?? []).filter((x) => x.open_count > 0);
  return (<>
    <Card bodyStyle={{ gap: space.sm }}>
      <Choose label={t('Branch')} value={branch} onChange={setBranch} none={t('All branches')} options={L.branches.map((b) => ({ value: String(b.id), label: b.branch_name }))} />
      <Toggle on={showAll} onChange={setShowAll} label={t('Show settled ones too')} />
    </Card>
    {a.isLoading ? <Loading /> : a.error ? <Failed error={a.error as Error} retry={() => { void a.refetch(); }} /> : (
      <Card title={t('Invoice count does not agree')} right={<T size="sm" muted>{t('{n} open', { n: (a.data ?? []).filter((x) => !x.resolved_at).length })}</T>}>
        {(a.data ?? []).length ? (a.data ?? []).map((x) => (
          <View key={x.id} style={line}>
            <View style={os.row}><T weight="700" style={{ flex: 1 }}>{x.branch_name}</T><Badge label={t(BI_ALERT_KIND[x.kind] ?? x.kind)} tone={x.kind === 'FEWER' ? 'bad' : 'info'} /></View>
            <T size="sm">{`${x.supplier_name} · ${fmtDate(x.day)}`}</T>
            <T size="xs" muted>{t('{n} expected', { n: x.expected }) + ' · ' + t('{n} uploaded that morning', { n: x.uploaded }) + ' · ' + (x.none_now ? t('Marked “No delivery” since') : t('{n} uploaded now', { n: x.uploaded_now }))}</T>
            {x.resolved_at ? <T size="xs" color={color.ok}>{`${t('Settled')} · ${x.resolved_by_name ?? ''} · ${x.resolve_note ?? ''}`}</T> : null}
            {work ? <View style={os.row}>{x.resolved_at ? <Button small kind="plain" icon="arrow-undo" label={t('Reopen')} onPress={() => { void reopen(x); }} /> : <Button small icon="checkmark-done" label={t('Settle')} onPress={() => settle(x)} />}</View> : null}
          </View>
        )) : <T muted>{t('Nothing open. The branches are uploading what is expected.')}</T>}
      </Card>
    )}
    <Card title={t('Statements with lines to look at')}>
      {openSt.length ? openSt.map((x) => (
        <Pressable key={x.id} onPress={() => open(x.id)} style={line} accessibilityRole="button">
          <View style={os.row}><T weight="700" style={{ flex: 1 }}>{x.supplier_name}</T><Badge label={t('{n} line(s) need a look', { n: x.open_count })} tone="warn" /></View>
          <T size="xs" muted>{`${fmtDate(x.from_date)} – ${fmtDate(x.to_date)} · ${x.file_name ?? t('Pasted')}`}</T>
        </Pressable>
      )) : <T muted>{t('No statement has open lines.')}</T>}
    </Card>
  </>);
}

// ── Statements: import the supplier's Excel/CSV (or pasted lines) and the list of imports ──
function StatementsTab({ L, fin, open }: { L: BiLists; fin: boolean; open: (id: number) => void }) {
  const { t, user } = useSession();
  const today = user?.today ?? riyadhToday();
  const m = lastMonth(today);
  const [sup, setSup] = useState('');
  const [from, setFrom] = useState(m.from);
  const [to, setTo] = useState(m.to);
  const [vat, setVat] = useState(true);
  const [file, setFile] = useState<string | null>(null);
  const [sheets, setSheets] = useState<Sheet[] | null>(null);
  const [si, setSi] = useState(0);
  const [header, setHeader] = useState(0);
  const [map, setMap] = useState<Record<string, number | ''>>({});
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const gen = useRef(0);
  const s = useQuery({ queryKey: ['branch-invoices', 'statements'], queryFn: () => api<BiStatementRow[]>('GET', '/api/branch-invoices/statements') });
  useReload([() => s.refetch()]);
  const load = (all: Sheet[], i: number) => { const d = detect(all[i].rows, BI_ST_FIELDS); setSi(i); setHeader(d.header_row); setMap(d.mapping); gen.current += 1; };
  const choose = async () => {
    try {
      const p = await pickDocument(true);
      if (!p) return;
      const all = readSheets(bytesOf(p.data), p.name).filter((x) => x.rows.length);
      if (!all.length) throw new Error('The file has no rows');
      setFile(p.name); setSheets(all); setText(''); load(all, 0);
    } catch (e) { setFile(null); setSheets(null); Alert.alert(t((e as Error).message)); }
  };
  const paste = (v: string) => {
    setText(v); setFile(null);
    const rows = v.trim() ? biPasteRows(v) : [];
    if (!rows.length) { setSheets(null); return; }
    const all: Sheet[] = [{ name: 'pasted', hidden: false, rows, truncated: false }];
    setSheets(all); load(all, 0);
  };
  const sh = sheets?.[si];
  const go = async () => {
    if (!sh) return;
    const b = biLines(sh.rows, header, map);
    if (b.problem) return Alert.alert(t(b.problem));
    setBusy(true);
    try {
      const r = await api<BiStatement>('POST', '/api/branch-invoices/statements', { supplier_id: sup, from, to, includes_vat: vat, lines: b.lines, file_name: file });
      setSheets(null); setFile(null); setText(''); void s.refetch(); open(r.id);
    } catch (e) { Alert.alert(t('Not saved'), t((e as Error).message)); } finally { setBusy(false); }
  };
  const colOpts = sh ? [{ value: '', label: t('Not in the file') }, ...(sh.rows[header] ?? []).map((h, i) => ({ value: String(i), label: `${colName(i)}${h ? ` · ${String(h).slice(0, 40)}` : ''}` }))] : [];
  return (<>
    {fin ? (
      <Card title={t('Import a supplier statement')} bodyStyle={{ gap: space.md }}>
        <T size="sm" muted>{t('Each line is matched to a branch photo by invoice number, or else by the same amount in the same branch on the same day. The result is saved; HR is told about the lines that do not agree.')}</T>
        <Choose label={t('Supplier')} required value={sup} onChange={setSup} placeholder={t('Select supplier')} options={L.suppliers.map((x) => ({ value: String(x.id), label: x.supplier_name }))} />
        <DateRange from={from} to={to} onChange={(a, b) => { setFrom(a); setTo(b); }} />
        <Toggle on={vat} onChange={setVat} label={t('The statement amounts include VAT')} />
        <Button kind="plain" icon="document-attach-outline" label={file ?? t('Choose the Excel or CSV file')} onPress={() => { void choose(); }} />
        <Field label={t('Or paste the lines (date, branch, invoice number, amount)')} value={text} onChangeText={paste} multiline autoCapitalize="none" autoCorrect={false}
          placeholder={'01/12/2026\tJish\tINV-1001\t1150.00'} style={{ minHeight: 90, textAlignVertical: 'top', writingDirection: 'ltr' }} />
        {sh && sheets ? (<>
          {sheets.length > 1 ? <Chips items={sheets.map((x, i) => [String(i), `${x.name} · ${x.rows.length}`] as [string, string])} value={String(si)} onChange={(v) => load(sheets, Number(v))} /> : null}
          <Choose label={t('The headings are in row')} value={String(header)} onChange={(v) => { const h = Number(v); setHeader(h); setMap(detect([sh.rows[h] ?? []], BI_ST_FIELDS).mapping); }}
            options={sh.rows.slice(0, 20).map((_, i) => ({ value: String(i), label: String(i + 1) }))} />
          {Object.keys(BI_ST_LABEL).map((k) => (
            <Choose key={k} label={t(BI_ST_LABEL[k])} required={k === 'amount'} value={map[k] === '' || map[k] == null ? '' : String(map[k])} onChange={(v) => setMap((o) => ({ ...o, [k]: v === '' ? '' : Number(v) }))} options={colOpts} />
          ))}
          <ScrollView horizontal style={{ borderWidth: 1, borderColor: color.line, borderRadius: 8 }}>
            <View style={{ padding: space.sm, gap: 2 }}>
              {sh.rows.slice(0, 8).map((row, i) => (
                <View key={i} style={{ flexDirection: 'row', gap: space.sm, backgroundColor: i === header ? color.goldTint : undefined }}>
                  <T size="xs" muted style={{ width: 22 }}>{i + 1}</T>
                  {row.map((c, j) => <T key={j} size="xs" style={{ width: 110 }} numberOfLines={1}>{String(c).slice(0, 40)}</T>)}
                </View>
              ))}
            </View>
          </ScrollView>
          <T size="xs" muted>{t('{n} row(s) under the headings', { n: Math.max(0, sh.rows.length - header - 1) })}</T>
          <Button icon="git-compare-outline" label={t('Import and match')} busy={busy} disabled={!sup || busy} onPress={() => { void go(); }} />
        </>) : null}
      </Card>
    ) : null}
    {s.isLoading ? <Loading /> : s.error ? <Failed error={s.error as Error} retry={() => { void s.refetch(); }} /> : (
      <Card title={t('Imported statements')}>
        {(s.data ?? []).length ? (s.data ?? []).map((x) => (
          <Pressable key={x.id} onPress={() => open(x.id)} style={line} accessibilityRole="button">
            <View style={os.row}><T weight="700" style={{ flex: 1 }}>{x.supplier_name}</T>{x.open_count ? <Badge label={t('{n} open', { n: x.open_count })} tone="warn" /> : <Badge label={t('Agrees')} tone="ok" />}</View>
            <T size="xs" muted>{[`${fmtDate(x.from_date)} – ${fmtDate(x.to_date)}`, t('{n} line(s)', { n: x.line_count }), x.file_name ?? t('Pasted'), x.created_by_name].join(' · ')}</T>
          </Pressable>
        )) : <Empty icon="document-text-outline" text={t('No statement imported yet.')} />}
      </Card>
    )}
  </>);
}

// ── One statement: its lines with the result, the photos it lacks, settle or reopen a line ──
function StatementView({ id, fin, work, setSheet, back }: { id: number; fin: boolean; work: boolean; setSheet: Sheeter; back: () => void }) {
  const { t } = useSession();
  const [big, setBig] = useState<number | null>(null);
  const q = useQuery({ queryKey: ['branch-invoices', 'statement', id], queryFn: () => api<BiStatement>('GET', `/api/branch-invoices/statements/${id}`) });
  const r = q.data;
  const settle = (l: { id: number; invoice_no: string | null; amount_h: number }) => setSheet({
    title: t('Settle'), ok: t('Settle'), done: 'Settled', intro: `${l.invoice_no ?? '—'} · SAR ${sar(l.amount_h)}`,
    fields: [{ name: 'note', label: t('What was done about it (required)'), kind: 'long', required: true, max: 300 }],
    save: async (v) => { await api('POST', `/api/branch-invoices/statement-lines/${l.id}/resolve`, { note: v.note }); void q.refetch(); },
  });
  const reopen = async (lid: number) => { try { await api('POST', `/api/branch-invoices/statement-lines/${lid}/resolve`, { undo: true }); void q.refetch(); } catch (e) { Alert.alert(t((e as Error).message)); } };
  const remove = () => Alert.alert(t('Remove this statement?'), t('The photos it matched are free to match again. Nothing else changes.'), [
    { text: t('Cancel'), style: 'cancel' },
    { text: t('Remove'), style: 'destructive', onPress: () => { api('DELETE', `/api/branch-invoices/statements/${id}`).then(() => { Alert.alert(t('Statement removed')); back(); }).catch((e: Error) => Alert.alert(t(e.message))); } },
  ]);
  if (q.isLoading) return <Loading />;
  if (q.error || !r) return <Failed error={(q.error as Error) ?? new Error('Statement not found')} retry={() => { void q.refetch(); }} />;
  return (<>
    <Note tone={r.counts.open ? 'warn' : 'ok'}>{(r.counts.open ? t('{n} line(s) need a look', { n: r.counts.open }) : t('The statement agrees with the branch photos.')) + ` · ${r.supplier_name} · ${fmtDate(r.from_date)} – ${fmtDate(r.to_date)}`}</Note>
    <Stats>
      <Stat value={String(r.counts.match)} label={t('Agrees')} />
      <Stat value={String(r.counts.differs)} label={t('Amount differs')} hot={r.counts.differs > 0} />
      <Stat value={String(r.counts.no_photo)} label={t('No photo')} hot={r.counts.no_photo > 0} />
      <Stat value={String(r.counts.duplicate)} label={t('Listed twice')} hot={r.counts.duplicate > 0} />
      <Stat value={String(r.counts.not_on)} label={t('Our photos not on it')} hot={r.counts.not_on > 0} />
      <Stat value={sar(r.totals.statement_h)} label={t('Statement total (SAR)')} />
    </Stats>
    <Card title={t('Statement lines')} right={<T size="sm" muted>{t('{n} line(s)', { n: r.lines.length })}</T>}>
      {r.lines.map((l) => {
        const [w, tone] = BI_RESULT[l.result] ?? [l.result, 'plain'];
        return (
          <View key={l.id} style={line}>
            <View style={[os.row, { gap: space.sm, alignItems: 'flex-start' }]}>
              {l.invoice_id ? <Thumb id={l.invoice_id} big={big === l.invoice_id} onPress={() => setBig(big === l.invoice_id ? null : l.invoice_id)} /> : null}
              <View style={{ flex: 1, gap: 2 }}>
                <View style={os.row}><T weight="700" style={{ flex: 1 }}>{`${l.row_no}. ${l.invoice_no ?? '—'}`}</T><Badge label={t(w)} tone={tone} /></View>
                <T size="sm">{[l.line_date ? fmtDate(l.line_date) : null, l.branch_name ?? l.branch_text, t('Statement {v}', { v: sar(l.amount_h) }), l.invoice_id ? t('Ours {v}', { v: sar(l.ours_h ?? 0) }) : null, l.diff_h ? t('Difference {v}', { v: sar(l.diff_h) }) : null].filter(Boolean).join(' · ')}</T>
                {l.invoice_id && (l.our_branch_name !== l.branch_name || (l.invoice_date && l.invoice_date !== l.line_date)) ? <T size="xs" muted>{`${t('Our photo')}: ${l.our_branch_name ?? ''} · ${l.invoice_date ? fmtDate(l.invoice_date) : ''}`}</T> : null}
                {l.resolved_at ? <T size="xs" color={color.ok}>{`${t('Settled')} · ${l.resolved_by_name ?? ''} · ${l.resolve_note ?? ''}`}</T> : null}
                {work && l.result !== 'MATCH' ? <View style={os.row}>{l.resolved_at ? <Button small kind="plain" icon="arrow-undo" label={t('Reopen')} onPress={() => { void reopen(l.id); }} /> : <Button small icon="checkmark-done" label={t('Settle')} onPress={() => settle(l)} />}</View> : null}
              </View>
            </View>
          </View>
        );
      })}
    </Card>
    {r.not_on_statement.length ? (
      <Card title={t('Our photos not on the statement')} right={<T size="sm" muted>{'SAR ' + sar(r.totals.not_on_h)}</T>}>
        {r.not_on_statement.map((x) => (
          <View key={x.id} style={line}>
            <View style={[os.row, { gap: space.sm }]}>
              <Thumb id={x.id} big={big === x.id} onPress={() => setBig(big === x.id ? null : x.id)} />
              <View style={{ flex: 1 }}>
                <View style={os.row}><T weight="700" style={{ flex: 1 }}>{x.branch_name}</T><T weight="700">{sar(x.total_h)}</T></View>
                <T size="xs" muted>{[fmtDate(x.invoice_date), x.invoice_no || t('No number')].join(' · ')}</T>
              </View>
            </View>
          </View>
        ))}
      </Card>
    ) : null}
    <T size="xs" muted>{(r.includes_vat ? t('The statement amounts include VAT, like our photos.') : t('The statement amounts were without VAT; VAT was added to compare like with like.')) + ' ' + t('Differences of up to SAR 0.10 count as agreeing.')}</T>
    {fin ? <Button kind="plain" icon="trash-outline" label={t('Remove this statement')} onPress={remove} /> : null}
  </>);
}

// ── Month board: every branch's expected vs uploaded for the period ──
function BoardTab({ L }: { L: BiLists }) {
  const { t, user } = useSession();
  const today = user?.today ?? riyadhToday();
  const [from, setFrom] = useState(today.slice(0, 8) + '01');
  const [to, setTo] = useState(today);
  const [branch, setBranch] = useState('');
  const qs = new URLSearchParams({ from, to, branch_id: branch }).toString();
  const q = useQuery({ queryKey: ['branch-invoices', 'board', qs], placeholderData: keepPreviousData, queryFn: () => api<{ rows: BiBoardRow[] }>('GET', `/api/branch-invoices/board?${qs}`) });
  useReload([() => q.refetch()]);
  return (<>
    <Card bodyStyle={{ gap: space.sm }}>
      <DateRange from={from} to={to} onChange={(a, b) => { setFrom(a); setTo(b); }} />
      <Choose label={t('Branch')} value={branch} onChange={setBranch} none={t('All branches')} options={L.branches.map((b) => ({ value: String(b.id), label: b.branch_name }))} />
    </Card>
    {q.isLoading ? <Loading /> : q.error ? <Failed error={q.error as Error} retry={() => { void q.refetch(); }} /> : (
      <Card title={t('Month board')}>
        {(q.data?.rows ?? []).length ? (q.data?.rows ?? []).map((b) => (
          <View key={b.branch_id} style={line}>
            <View style={os.row}><T weight="700" style={{ flex: 1 }}>{b.branch_name}</T><T weight="700">{`${b.uploaded} / ${b.expected}`}</T></View>
            <T size="xs" muted>{[t('{n} day(s) with nothing', { n: b.missing_days }), t('{n} with fewer', { n: b.fewer }), t('{n} with more', { n: b.more }), t('{n} “No delivery” day(s)', { n: b.none })].join(' · ')}</T>
            {b.missing_days ? <Badge label={t('{n} day(s) with nothing', { n: b.missing_days })} tone="bad" /> : null}
          </View>
        )) : <Empty icon="grid-outline" text={t('No branch is expected to receive supplier deliveries yet.')} />}
      </Card>
    )}
  </>);
}

// ── Suppliers & rules: which supplier leaves invoices at which branch, how many a day, on which days ──
function RulesTab({ L, fin, setSheet }: { L: BiLists; fin: boolean; setSheet: Sheeter }) {
  const { t } = useSession();
  const q = useQuery({ queryKey: ['branch-invoices', 'rules'], queryFn: () => api<BiRule[]>('GET', '/api/branch-invoices/rules') });
  useReload([() => q.refetch()]);
  const dayWords = (ds: string) => (ds === '0123456' ? t('Every day') : WEEKDAYS.filter(([d]) => ds.includes(d)).map(([, w]) => t(w)).join(' '));
  const form = (r: BiRule | null) => setSheet({
    title: t(r ? 'Change rule' : 'Add a supplier rule'), ok: t('Save'), done: 'Rule saved',
    intro: t('How many invoices this supplier leaves at a branch on a delivery day. A rule for one branch replaces the one for every branch.'),
    fields: [
      { name: 'supplier_id', label: t('Supplier'), kind: 'choose', required: true, value: r ? String(r.supplier_id) : '', options: L.suppliers.map((s) => ({ value: String(s.id), label: s.supplier_name })) },
      { name: 'branch_id', label: t('Branch'), kind: 'choose', value: r?.branch_id ? String(r.branch_id) : '', options: [{ value: '', label: t('Every branch') }, ...L.branches.map((b) => ({ value: String(b.id), label: b.branch_name }))] },
      { name: 'per_day', label: t('Invoices per delivery day'), kind: 'number', required: true, value: String(r?.per_day ?? 1) },
      ...WEEKDAYS.map(([d, w]) => ({ name: `d${d}`, label: t(w), kind: 'choose' as const, value: r ? (r.days.includes(d) ? '1' : '0') : '1', options: [{ value: '1', label: t('Delivers') }, { value: '0', label: t('No delivery') }] })),
    ],
    save: async (v) => { await api('POST', '/api/branch-invoices/rules', { supplier_id: v.supplier_id, branch_id: v.branch_id, per_day: v.per_day, days: WEEKDAYS.map(([d]) => d).filter((d) => v[`d${d}`] === '1').join('') }); void q.refetch(); },
  });
  const remove = (r: BiRule) => Alert.alert(t('Remove this rule?'), `${r.supplier_name} → ${r.branch_name ?? t('Every branch')}`, [
    { text: t('Cancel'), style: 'cancel' },
    { text: t('Remove'), style: 'destructive', onPress: () => { api('DELETE', `/api/branch-invoices/rules/${r.id}`).then(() => { void q.refetch(); }).catch((e: Error) => Alert.alert(t(e.message))); } },
  ]);
  return (<>
    <T size="sm" muted>{t('The branch sees a card per expected supplier each day, and its daily order waits until every one has a photo or a “No delivery” mark. No rules means nothing is expected and nothing is held up.')}</T>
    {fin ? <Button icon="add-circle-outline" label={t('Add a supplier rule')} onPress={() => form(null)} /> : null}
    {q.isLoading ? <Loading /> : q.error ? <Failed error={q.error as Error} retry={() => { void q.refetch(); }} /> : (
      <Card title={t('Suppliers & rules')}>
        {(q.data ?? []).length ? (q.data ?? []).map((r) => (
          <View key={r.id} style={line}>
            <View style={os.row}><T weight="700" style={{ flex: 1 }}>{r.supplier_name}</T><Badge label={r.branch_name ?? t('Every branch')} tone={r.branch_name ? 'gold' : 'plain'} dot={false} /></View>
            <T size="xs" muted>{t('{n} invoice(s) a day', { n: r.per_day }) + ' · ' + dayWords(r.days)}</T>
            {fin ? <View style={os.row}><Button small kind="plain" icon="create-outline" label={t('Change')} onPress={() => form(r)} /><Button small kind="plain" icon="trash-outline" label={t('Remove')} onPress={() => remove(r)} /></View> : null}
          </View>
        )) : <Empty icon="business-outline" text={t('No supplier rule yet. Add the suppliers that deliver straight to the branches (bread, buns, drinks).')} />}
      </Card>
    )}
  </>);
}
