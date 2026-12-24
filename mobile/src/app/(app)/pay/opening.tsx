// Supplier opening balances, native (the website's #/opening-balances): the invoices still owed on the day the books
// started, by invoice or by supplier. Accounts add, change and remove them here; the Excel upload is on the website.
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { openScreen } from '@/components/Launcher';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Line } from '@/components/MaintRegUi';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { Stat, Stats } from '@/components/StockUi';
import { Badge, Button, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { sar } from '@/lib/me-core';
import { openingState, type OpeningBalances, type OpeningRow, type Supplier } from '@/lib/pay-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function OpeningScreen() {
  const { t, user } = useSession();
  const r = useQuery({ queryKey: ['pay', 'opening'], queryFn: () => api<OpeningBalances>('GET', '/api/finance/opening-invoices') });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const [busy, setBusy] = useState(false);
  const title = t('Supplier Opening Balances');
  const d = r.data, edit = !!d?.can_edit && !d.closed;
  const form = (o: OpeningRow | null, sups: Supplier[]) => setSheet({
    title: t(o ? 'Change this invoice' : 'Add one invoice'), ok: t('Save'), done: 'Saved',
    intro: `${t('Enter what is still owed on it, VAT included.')}\n${t('Balances as at')} ${fmtDate(d!.as_at)}`,
    fields: [
      ...(o ? [] : [{ name: 'supplier_id', label: t('Supplier'), kind: 'choose' as const, required: true, options: sups.map((s) => ({ value: String(s.id), label: s.supplier_name })) }]),
      { name: 'invoice_no', label: t('Invoice number'), required: true, value: o?.invoice_no, max: 60 },
      { name: 'amount', label: t('Amount still owed (SAR, with VAT)'), kind: 'decimal', required: true, value: o ? (o.amount_h / 100).toFixed(2) : undefined },
      { name: 'invoice_date', label: t('Invoice date'), kind: 'date', required: true, value: o?.invoice_date },
      { name: 'due_date', label: t('Due date (optional)'), kind: 'date', value: o && !o.due_from_terms ? o.due_date ?? undefined : undefined },
    ],
    save: async (v) => { await api(o ? 'PUT' : 'POST', `/api/finance/opening-invoices${o ? `/${o.id}` : ''}`, { ...v, as_at: d!.as_at }); },
  });
  const add = () => {
    setBusy(true);
    api<Supplier[]>('GET', '/api/finance/suppliers').then((list) => form(null, list.filter((s) => s.active)))
      .catch((e: Error) => Alert.alert(t(e.message))).finally(() => setBusy(false));
  };
  const remove = (o: OpeningRow) => Alert.alert(t('Remove this invoice?'), `${o.supplier_name} · ${o.invoice_no} · SAR ${sar(o.amount_h)}\n${t('It is taken out of what you owe in the books.')}`, [
    { text: t('Cancel'), style: 'cancel' },
    { text: t('Remove'), style: 'destructive', onPress: () => { api('POST', `/api/finance/opening-invoices/${o.id}/remove`, {}).then(() => r.refetch()).catch((e: Error) => Alert.alert(t('Not saved'), t(e.message))); } },
  ]);
  return (
    <Screen>
      <TopBar title={title} icon="file-tray-full" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={title} sub={t('Invoices you still owed when the books started. Pay them through Payment Requests like any other invoice.')} icon="file-tray-full" />
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : (
          <>
            <Stats>
              <Stat value={sar(d!.totals.total_h)} label={t('Owed when the books started (SAR)')} />
              <Stat value={sar(d!.totals.paid_h)} label={t('Paid since (SAR)')} />
              <Stat value={sar(d!.totals.left_h)} label={t('Still to pay (SAR)')} hot={d!.totals.left_h > 0} />
            </Stats>
            <Card bodyStyle={{ gap: space.sm }}>
              <T weight="600">{t('Balances as at')} {fmtDate(d!.as_at)}</T>
              <T size="xs" muted>{t('The day before the books start. These amounts enter the books on that day.')}</T>
              {edit ? <Button small icon="add" label={t('Add one invoice')} busy={busy} onPress={add} /> : null}
              {edit ? <T size="xs" muted>{t('To load many at once from Excel, or to change the date, open this page on the website.')}</T> : null}
            </Card>
            {d!.closed && d!.can_edit ? <Note tone="info">{t('That month is closed, so this list can no longer change. Reopen the month in Month-End to change it.')}</Note> : null}
            {d!.maybe_twice.length ? <Note tone="warn">{`${t('Check these are not counted twice.')} ${t('These suppliers also have deliveries from before that day with no invoice number. If one of them is on this list, remove it here.')}\n${d!.maybe_twice.map((m) => m.supplier_name).join(' · ')}`}</Note> : null}
            {d!.by_supplier.length ? d!.by_supplier.map((s) => (
              <Card key={s.supplier_id} title={s.supplier_name} right={<T weight="700">SAR {sar(s.total_h - s.paid_h)}</T>}>
                {d!.rows.filter((o) => o.supplier_id === s.supplier_id).map((o) => {
                  const [w, tone] = openingState(o.state), can = edit && !o.request_number;
                  return (
                    <View key={o.id}>
                      <Line title={o.invoice_no} onPress={o.request_id ? () => openScreen(`#/requests/${o.request_id}`, user?.role) : undefined}
                        sub={`${fmtDate(o.invoice_date)}${o.due_date ? ` · ${t('Due')} ${fmtDate(o.due_date)}` : ''}${o.request_number ? `\n${o.request_number}` : ''}`}
                        right={<><T weight="700">{sar(o.amount_h)}</T><Badge label={t(w)} tone={tone} /></>} />
                      {can ? (
                        <View style={[os.row, { marginBottom: space.sm }]}>
                          <Button small kind="plain" label={t('Edit')} onPress={() => form(o, [])} />
                          <Button small kind="plain" label={t('Remove')} onPress={() => remove(o)} />
                        </View>
                      ) : null}
                    </View>
                  );
                })}
              </Card>
            )) : <Empty icon="file-tray-outline" text={t('No opening balances yet.')} />}
            <T size="xs" muted>{t('Amounts include VAT. VAT on these invoices is not claimed again, because they are from before the books started.')}</T>
          </>
        )}
        <View style={{ height: space.xl }} />
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void r.refetch(); Alert.alert(t(msg)); }} />
    </Screen>
  );
}
