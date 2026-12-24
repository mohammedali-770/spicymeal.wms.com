// "Add Locate Invoices" (the website's #/locate/add): the PDFs Locate sent, one per branch. The server reads each one
// first and nothing is saved until Save is pressed. A PDF that cannot be read can be typed in.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { FormSheet, type SheetField, type SheetSpec } from '@/components/FormSheet';
import { useLeaveGuard } from '@/components/LeaveGuard';
import { Failed, os } from '@/components/OrdersUi';
import { Badge, Button, Card, Loading, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { amt } from '@/lib/books-core';
import { riyadhToday } from '@/lib/inbox-core';
import { allSaved, fileReady, locPct, monthChoices, pdfProblem, twice, type LocFile, type LocMonth, type LocRead } from '@/lib/locate-core';
import { monthName } from '@/lib/me-core';
import { pickPdfs } from '@/lib/pick-file';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function LocateAdd() {
  const { t, lang, user } = useSession();
  const qc = useQueryClient();
  const o = useQuery({ queryKey: ['locate', 'month', ''], queryFn: () => api<LocMonth>('GET', '/api/locate') });
  const [list, setList] = useState<LocFile[]>([]);
  const now = useRef<LocFile[]>([]); // the list as it is this moment, while files are still being read
  const key = useRef(0);
  const [busy, setBusy] = useState<'' | 'read' | 'save'>('');
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const put = (l: LocFile[]) => { now.current = l; setList(l); };
  const change = (k: number, x: Partial<LocFile>) => put(now.current.map((f) => (f.key === k ? { ...f, ...x } : f)));
  const ready = list.filter(fileReady);
  const release = useLeaveGuard(ready.length > 0 && busy !== 'save', 'Leave without saving?', 'The invoices you chose are not saved.');
  const brs = (o.data?.branches ?? []).map((b) => ({ value: String(b.id), label: b.branch_name }));

  const choose = async () => {
    try {
      const got = await pickPdfs();
      if (!got.length) return;
      setBusy('read');
      const added: LocFile[] = got.map((f) => ({ key: ++key.current, name: f.name, data: f.data, branch_id: '' }));
      put([...now.current, ...added]);
      for (const x of added) {
        const big = pdfProblem(x.data);
        if (big) { change(x.key, { error: big }); continue; }
        try {
          const read = await api<LocRead>('POST', '/api/locate/read', { data: x.data, file_name: x.name });
          change(x.key, twice(now.current, x, read.locate_no) ? { error: 'This invoice was chosen twice' } : { read, branch_id: read.branch_id ? String(read.branch_id) : '' });
        } catch (e) { change(x.key, { error: (e as Error).message }); }
      }
    } catch (e) { Alert.alert(t((e as Error).message)); } finally { setBusy(''); }
  };
  const typeIn = (x?: LocFile) => {
    const sum = (name: string, label: string, required = true): SheetField => ({ name, label: t(label), kind: 'decimal', required });
    setSheet({
      title: t('Type a Locate invoice'), ok: t('Save invoice'), done: 'Invoice saved', intro: t('Copy the figures from the invoice. Amounts in SAR.'),
      fields: [
        { name: 'branch_id', label: t('Branch'), kind: 'choose', required: true, options: brs, value: x?.branch_id || undefined },
        { name: 'period', label: t('Month'), kind: 'choose', required: true, options: monthChoices((user?.today ?? riyadhToday()).slice(0, 7), lang, x?.read?.period), value: x?.read?.period ?? undefined },
        { name: 'locate_no', label: t('Invoice number (for example R123456)'), required: true, value: x?.read?.locate_no ?? '' },
        { name: 'issue_date', label: t('Invoice date'), kind: 'date', value: x?.read?.issue_date ?? undefined },
        sum('orders', 'Total orders value, with VAT'), sum('online', 'Of which paid online (empty = all)', false),
        sum('sales_amount', 'Sales commission'), sum('sales_rate', 'Sales commission %', false), sum('paid_amount', 'Paid orders commission'), sum('paid_rate', 'Paid orders commission %', false),
        sum('delivery_amount', 'Delivery offers', false), sum('other_amount', 'Other charges', false), sum('subtotal', 'Total before VAT'), sum('vat', 'VAT'), sum('total', 'Total with VAT'),
      ],
      save: async (v) => {
        await api('POST', '/api/locate/invoices', { ...v, typed: true, data: x?.data, file_name: x?.name });
        if (x) change(x.key, { saved: true, error: undefined, branch_id: v.branch_id });
      },
    });
  };
  const finish = (month?: string) => { release(); router.dismissTo(month ? { pathname: '/locate', params: { month } } : '/locate'); };
  const save = async () => {
    setBusy('save');
    const todo = now.current.filter(fileReady);
    for (const x of todo) {
      try { await api('POST', '/api/locate/invoices', { data: x.data, file_name: x.name, branch_id: Number(x.branch_id) }); change(x.key, { saved: true }); }
      catch (e) { change(x.key, { error: (e as Error).message }); }
    }
    setBusy('');
    void qc.invalidateQueries({ queryKey: ['locate'] });
    const done = now.current.filter((x) => x.saved && todo.some((y) => y.key === x.key));
    if (done.length) Alert.alert(t('Invoices saved'));
    if (done.length && allSaved(now.current)) finish(done[0].read?.period ?? undefined);
  };

  return (
    <Screen>
      <TopBar title={t('Add Locate Invoices')} icon="receipt" onBack={() => (router.canGoBack() ? router.back() : router.replace('/locate'))} />
      <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 60 }]} keyboardShouldPersistTaps="handled">
        <T muted>{t('Choose the PDFs Locate sent, one per branch. Nothing is saved until you press Save.')}</T>
        {o.isPending ? <Loading /> : o.isError ? <Failed error={o.error} retry={() => { void o.refetch(); }} /> : <>
          <Button icon="document-attach-outline" kind={list.length ? 'plain' : 'primary'} busy={busy === 'read'} disabled={!!busy} label={t(list.length ? 'Choose more PDFs' : 'Choose PDFs')} onPress={() => { void choose(); }} />
          <Button small kind="plain" icon="create-outline" disabled={!!busy} label={t('Type an invoice instead')} onPress={() => typeIn()} />
          {list.map((x) => {
            const r = x.read, ok = !!r?.readable, unread = !!r && !ok && !r.saved_id && !x.saved && !x.error;
            return (
              <Card key={x.key} bodyStyle={{ gap: space.sm }}>
                <View style={os.row}>
                  <T weight="600" style={{ flex: 1 }} numberOfLines={2}>{x.name}</T>
                  {x.saved ? <Badge label={t('Saved')} tone="ok" /> : x.error || unread ? null : !r ? <T size="sm" muted>{t('Reading…')}</T> : r.saved_id ? <Badge label={t('Already saved')} tone="plain" />
                    : <Badge label={t(x.branch_id ? 'Ready' : 'Choose the branch')} tone={x.branch_id ? 'gold' : 'warn'} />}
                </View>
                {r?.locate_branch ? <T size="sm" muted>{r.locate_branch}</T> : null}
                {r && (r.period || r.locate_no) ? <T size="sm" muted>{[r.period ? monthName(r.period, lang) : '', r.locate_no].filter(Boolean).join(' · ')}</T> : null}
                {ok ? <T size="sm">{`${t('Orders, with VAT')}: ${amt(r.orders_h)} · ${t('Total before VAT')}: ${amt(r.subtotal_h)} · ${locPct(r.figures?.all_in_bp)}`}</T> : null}
                {ok && !r.saved_id && !x.saved ? <Choose label={t('Branch')} required value={x.branch_id} onChange={(v) => change(x.key, { branch_id: v })} options={brs} /> : null}
                {x.error && !x.saved ? <T size="sm" color={color.bad}>{t(x.error)}</T> : null}
                {unread ? <>
                  <T size="sm" color={color.bad}>{t('This PDF could not be read.')}</T>
                  <Button small kind="plain" icon="create-outline" label={t('Type it in')} onPress={() => typeIn(x)} />
                </> : null}
                {r?.saved_id ? <Button small kind="plain" icon="open-outline" label={t('Open invoice')} onPress={() => router.push({ pathname: '/locate/[id]', params: { id: String(r.saved_id) } })} /> : null}
                {x.saved || busy ? null : <Button small kind="plain" icon="close-outline" label={t('Remove')} onPress={() => put(now.current.filter((y) => y.key !== x.key))} />}
              </Card>
            );
          })}
          {list.length ? <Button icon="checkmark-done" label={`${t('Save invoices')} (${ready.length})`} busy={busy === 'save'} disabled={!!busy || !ready.length} onPress={() => { void save(); }} /> : null}
        </>}
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void qc.invalidateQueries({ queryKey: ['locate'] }); Alert.alert(t(msg)); if (!now.current.length || allSaved(now.current)) finish(); }} />
    </Screen>
  );
}
