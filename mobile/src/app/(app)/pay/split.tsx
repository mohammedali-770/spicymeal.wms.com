// Split a payment across cost centers, native (the website's allocation editor). ?rp= the standing split of a
// recurring payment (percentages; accounts send it to the CFO with a reason); ?due= one due period (percentages or
// amounts, and optionally the same split for the coming periods).
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { useLeaveGuard } from '@/components/LeaveGuard';
import { Chips, Failed, os } from '@/components/OrdersUi';
import { Toggle } from '@/components/StockUi';
import { Badge, Button, Card, Field, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { sar } from '@/lib/me-core';
import { equalSplit, splitBody, splitFrom, splitSums, type AllocRow, type CostCenter, type OccDetail, type Rc, type RcOptions, type SplitLine, type SplitMode } from '@/lib/rc-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function Split() {
  const p = useLocalSearchParams<{ rp?: string; due?: string }>();
  const { t, user } = useSession();
  const isDue = !!p.due;
  const q = useQuery({
    queryKey: ['rc', 'split', p.rp ?? '', p.due ?? ''],
    queryFn: async () => ({
      o: await api<RcOptions>('GET', '/api/recurring/options'),
      rp: p.rp ? await api<Rc>('GET', `/api/recurring/${p.rp}`) : null,
      due: p.due ? await api<OccDetail>('GET', `/api/due-payments/${p.due}`) : null,
    }),
  });
  const [mode, setMode] = useState<SplitMode>('PERCENT');
  const [rows, setRows] = useState<SplitLine[]>([]);
  const [tpl, setTpl] = useState(false);
  const [reason, setReason] = useState('');
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const total = q.data?.due?.payable_h ?? q.data?.rp?.expected_amount_h ?? 0;
  const allowAmount = isDue && !q.data?.due?.estimated;
  useEffect(() => {
    if (!q.data) return;
    const start: AllocRow[] = q.data.due ? q.data.due.allocation.rows : q.data.rp?.allocation_template ?? [];
    const m: SplitMode = q.data.due?.allocation.mode === 'AMOUNT' && allowAmount ? 'AMOUNT' : 'PERCENT';
    setMode(m);
    const r = splitFrom(start, m);
    setRows(r.length ? r : [{ cc: '', v: m === 'PERCENT' ? '100' : (total / 100).toFixed(2) }]);
  }, [q.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const release = useLeaveGuard(dirty && !busy, 'Leave without saving?', 'Your changes are not saved.');
  const back = () => (router.canGoBack() ? router.back() : router.replace('/pay/recurring'));
  const title = t('Split across cost centers');
  if (q.isPending) return <Screen><TopBar title={title} icon="git-branch" onBack={back} /><Loading /></Screen>;
  if (q.isError) return <Screen><TopBar title={title} icon="git-branch" onBack={back} /><Failed error={q.error} retry={() => { void q.refetch(); }} /></Screen>;
  const asks = !!q.data.rp?.needs_approval;
  // centers switched off since stay listed for rows that already use them
  const centers: CostCenter[] = [...q.data.o.cost_centers];
  for (const r of (q.data.due?.allocation.rows ?? q.data.rp?.allocation_template ?? [])) if (!centers.some((c) => c.id === r.cost_center_id)) centers.push({ id: r.cost_center_id, code: r.code, name: r.name, active: 0 });
  const sums = splitSums(rows, mode, total);
  const edit = (fn: (r: SplitLine[]) => SplitLine[]) => { setDirty(true); setRows((o) => fn(o.map((x) => ({ ...x })))); };
  const switchMode = (m: SplitMode) => {
    setDirty(true);
    setRows((o) => o.map((r) => { const n = Number(r.v.replace(/,/g, '')) || 0; return { cc: r.cc, v: !n || !total ? '' : m === 'AMOUNT' ? ((total * n) / 10000).toFixed(2) : String(Math.round((n * 1000000) / total) / 100) }; }));
    setMode(m);
  };
  const save = () => {
    if (rows.some((r) => !r.cc)) { Alert.alert(t('Choose a cost center on every row')); return; }
    setBusy(true);
    const go = q.data.due
      ? api<{ template_request_id?: number }>('PUT', `/api/due-payments/${q.data.due.id}/allocation`, { mode, save_as_template: tpl && mode === 'PERCENT', rows: splitBody(rows, mode) })
        .then((r) => t(r.template_request_id ? 'Split saved. Using it for the coming periods was sent to the CFO.' : 'Split saved'))
      : api<{ request_id?: number }>('PUT', `/api/recurring/${q.data.rp!.id}/allocation`, { rows: splitBody(rows, 'PERCENT'), reason: asks ? reason : undefined })
        .then((r) => t(r.request_id ? 'Sent to the CFO for approval' : 'Split saved'));
    go.then((msg) => { release(); Alert.alert(msg); back(); }).catch((e: Error) => Alert.alert(t('Not saved'), t(e.message))).finally(() => setBusy(false));
  };
  const name = q.data.due ? `${q.data.due.name} · ${q.data.due.code}` : `${q.data.rp?.name} · ${q.data.rp?.code}`;
  return (
    <Screen>
      <TopBar title={title} icon="git-branch" onBack={back} />
      <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 140 }]} keyboardShouldPersistTaps="handled">
        <PageHead title={title} sub={name} icon="git-branch" />
        {!q.data.o.cost_centers.length ? <Note tone="warn">{t('No cost centers yet. The administrator imports them first.')}</Note> : null}
        {asks ? <Note tone="info">{t('The CFO approves changes to a recurring payment. Nothing changes until then.')}</Note> : null}
        {allowAmount ? <Chips items={[['PERCENT', t('Percentage')], ['AMOUNT', t('Amount (SAR)')]]} value={mode} onChange={switchMode} /> : null}
        {total ? <T size="sm">{t('Amount to split (SAR)')}: <T size="sm" weight="700">{sar(total)}</T></T> : null}
        <Card bodyStyle={{ gap: space.md }}>
          {rows.map((r, i) => {
            const used = new Set(rows.map((x) => x.cc));
            const n = Number(r.v.replace(/,/g, '')) || 0;
            const other = !n || !total ? '' : mode === 'PERCENT' ? `SAR ${sar(Math.round((total * n) / 100))}` : `${Math.round((n * 1000000) / total) / 100}%`;
            return (
              <View key={i} style={{ gap: 6, paddingBottom: space.sm, borderBottomWidth: 1, borderBottomColor: color.line }}>
                <Choose label={`${t('Cost center')} ${i + 1}`} value={r.cc} onChange={(v) => edit((o) => { o[i].cc = v; return o; })} placeholder="—"
                  options={centers.filter((c) => (c.active !== 0 || String(c.id) === r.cc) && (!used.has(String(c.id)) || String(c.id) === r.cc)).map((c) => ({ value: String(c.id), label: `${c.code} · ${c.name}` }))} />
                <View style={[os.row, { alignItems: 'flex-end' }]}>
                  <View style={{ flex: 1 }}><Field label={t(mode === 'PERCENT' ? 'Share %' : 'Amount (SAR)')} value={r.v} keyboardType="decimal-pad" onChangeText={(v) => edit((o) => { o[i].v = v; return o; })} /></View>
                  <T size="sm" muted style={{ minWidth: 90, paddingBottom: 12 }}>{other}</T>
                  <Pressable disabled={rows.length === 1} onPress={() => edit((o) => o.filter((_, j) => j !== i))} accessibilityRole="button" accessibilityLabel={t('Remove')} style={{ padding: 10, opacity: rows.length === 1 ? 0.3 : 1 }}>
                    <Ionicons name="trash-outline" size={20} color={color.bad} />
                  </Pressable>
                </View>
              </View>
            );
          })}
          <View style={[os.row, { flexWrap: 'wrap' }]}>
            <Button small kind="plain" icon="add" label={t('Add a cost center')} disabled={rows.length >= 30} onPress={() => edit((o) => [...o, { cc: '', v: '' }])} />
            <Button small kind="plain" label={t('Split equally')} onPress={() => edit((o) => { const e = equalSplit(o.length, mode, total); return o.map((x, i) => ({ ...x, v: e[i] })); })} />
            {q.data.due?.allocation.previous ? <Button small kind="plain" label={t('Same as last time')} onPress={() => { const pv = q.data.due!.allocation.previous!; const m: SplitMode = pv.mode === 'AMOUNT' && allowAmount ? 'AMOUNT' : 'PERCENT'; setMode(m); setDirty(true); setRows(splitFrom(pv.rows, m)); }} /> : null}
          </View>
          <View style={os.row}>
            <T size="sm" style={{ flex: 1 }}>{t('Total')}: <T size="sm" weight="700">{sums.text}</T></T>
            {sums.ok ? <Badge label={t('Adds up')} tone="ok" /> : <T size="sm" color={color.bad}>{t(sums.over ? 'Too much' : 'Not allocated')}: {sums.leftText}</T>}
          </View>
          {isDue && mode === 'PERCENT' ? <Toggle on={tpl} onChange={(x) => { setTpl(x); setDirty(true); }} label={`${t('Use this split for the coming periods of this payment too')}${user?.role === 'ACCOUNTANT' ? ` ${t('(the CFO approves this part)')}` : ''}`} /> : null}
          {asks ? <Field label={t('Reason')} required value={reason} onChangeText={(x) => { setReason(x); setDirty(true); }} /> : null}
        </Card>
      </ScrollView>
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: space.lg, backgroundColor: color.panel, borderTopWidth: 1, borderColor: color.line }}>
        <Button icon={asks ? 'send' : 'checkmark'} label={t(asks ? 'Send to the CFO' : 'Save the split')} busy={busy} disabled={!sums.ok || (asks && !reason.trim())} onPress={save} />
      </View>
    </Screen>
  );
}
