// "Invoice Photos", native (the website's BranchSupplierInvoices, #/supplier-invoices): the branch photographs every
// invoice a supplier leaves at the door (bread, buns, drinks), one card per supplier expected that day, or marks
// "No delivery". The daily order to the warehouse cannot be sent while a supplier of the gate day has neither.
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Image, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Chips, Empty, Failed, os } from '@/components/OrdersUi';
import { Badge, Button, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api, authSource } from '@/lib/api';
import { BI_RESULT, BI_STATE, biCanCancel, biDayList, type BiInvoice, type BiToday } from '@/lib/binv-core';
import { fmtDate } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import { dayWord } from '@/lib/orders-core';
import { pickSmallPhoto } from '@/lib/pick-file';
import { useSession } from '@/lib/session';
import { sar } from '@/lib/stock-core';
import { color, radius, space } from '@/lib/theme';

// POST /api/ai/read/branch-invoice (aireceipt.js readBranchInvoice)
interface AiRead { fields: { total: string; invoice_no: string }; date: string; doubts: string[] }

export default function BranchInvoicePhotos() {
  const p = useLocalSearchParams<{ date?: string }>();
  const { t, lang, user } = useSession();
  const today = user?.today ?? riyadhToday();
  const [day, setDay] = useState(p.date && /^\d{4}-\d{2}-\d{2}$/.test(p.date) ? p.date : today);
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const [big, setBig] = useState<number | null>(null);
  const [busy, setBusy] = useState('');
  const q = useQuery({ queryKey: ['branch-invoices', 'today', day], queryFn: () => api<BiToday>('GET', `/api/branch-invoices/today?date=${day}`) });
  useFocusEffect(useCallback(() => { void q.refetch(); }, [day])); // eslint-disable-line react-hooks/exhaustive-deps
  const d = q.data;
  const reload = () => { void q.refetch(); };
  const dayLabel = (x: string) => { const w = dayWord(x, today, lang); return `${w.phrase ? t(w.phrase) : w.word} · ${fmtDate(x)}`; };

  // One invoice = one photo + the total as printed (VAT included) + the number when it can be read.
  // With AI on, the number and the total are read from the photo first and prefilled; the manager checks them.
  const ai = useQuery({ queryKey: ['ai', 'available'], queryFn: () => api<{ branch_invoices?: boolean }>('GET', '/api/ai/available'), staleTime: 10 * 60e3 });
  const addPhoto = (supplier_id: number, supplier_name: string) => {
    const go = async (camera: boolean) => {
      let photo: string | null = null;
      try { photo = await pickSmallPhoto(camera); } catch (e) { Alert.alert(t((e as Error).message)); return; }
      if (!photo) return;
      let read: AiRead | null = null, intro = `${supplier_name} · ${dayLabel(day)}`;
      if (ai.data?.branch_invoices) {
        setBusy('ai');
        try {
          const got = await api<AiRead>('POST', '/api/ai/read/branch-invoice', { data: photo, supplier_id });
          read = got;
          const notes = [...got.doubts];
          if (got.date && got.date !== day) notes.unshift(`${t('The invoice is dated')} ${fmtDate(got.date)}`);
          intro += `\n${t('Filled from the photo. Check the number and the total against the paper before you save.')}${notes.length ? `\n${notes.join('\n')}` : ''}`;
        } catch (e) { intro += `\n${t('Could not read the photo.')} ${t((e as Error).message)} ${t('Type the total and the number.')}`; } finally { setBusy(''); }
      }
      setSheet({
        title: t('Add invoice photo'), ok: t('Save'), done: 'Invoice photo saved', intro,
        fields: [
          { name: 'total', label: t('Total on the invoice, with VAT (SAR)'), kind: 'decimal', required: true, value: (read as AiRead | null)?.fields.total || '' },
          { name: 'invoice_no', label: t('Invoice number (if you can read it)'), placeholder: t('e.g. 1023456'), value: (read as AiRead | null)?.fields.invoice_no || '' },
          { name: 'note', label: t('Note'), kind: 'long', max: 300 },
        ],
        save: async (v) => { await api('POST', '/api/branch-invoices', { supplier_id, date: day, total: v.total, invoice_no: v.invoice_no, note: v.note, photo }); },
      });
    };
    Alert.alert(t('Add invoice photo'), supplier_name, [
      { text: t('Take a photo'), onPress: () => { void go(true); } },
      { text: t('Choose from photos'), onPress: () => { void go(false); } },
      { text: t('Cancel'), style: 'cancel' },
    ]);
  };
  const noDelivery = async (supplier_id: number, undo: boolean) => {
    setBusy(`n${supplier_id}`);
    try { await api('POST', '/api/branch-invoices/no-delivery', { supplier_id, date: day, undo }); reload(); } catch (e) { Alert.alert(t((e as Error).message)); } finally { setBusy(''); }
  };
  const other = () => {
    if (!d) return;
    setSheet({
      title: t('Invoice from another supplier'), ok: t('Next'), done: 'Choose the photo',
      intro: t('A supplier that is not expected today. Choose it, then add the photo.'),
      fields: [{ name: 'supplier_id', label: t('Supplier'), kind: 'choose', required: true, options: d.suppliers.map((s) => ({ value: String(s.id), label: s.supplier_name })) }],
      save: async (v) => { const s = d.suppliers.find((x) => String(x.id) === v.supplier_id); if (s) setTimeout(() => addPhoto(s.id, s.supplier_name), 400); },
    });
  };
  const cancel = (i: BiInvoice) => setSheet({
    title: t('Cancel this invoice photo?'), ok: t('Cancel the photo'), danger: true, done: 'Invoice photo cancelled', intro: `${i.supplier_name} · ${fmtDate(i.invoice_date)} · SAR ${sar(i.total_h)}`,
    fields: [{ name: 'reason', label: t('Reason (required)'), kind: 'long', required: true, max: 300 }],
    save: async (v) => { await api('POST', `/api/branch-invoices/${i.id}/cancel`, { reason: v.reason }); },
  });

  return (
    <Screen>
      <TopBar title={t('Invoice Photos')} icon="camera" onBack={() => (router.canGoBack() ? router.back() : router.replace('/orders'))} />
      <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 60 }]} refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={reload} tintColor={color.accent} />}>
        <PageHead title={t('Invoice Photos')} sub={t('Photograph every invoice a supplier leaves at the branch. The daily order waits for them.')} icon="camera" />
        {q.isLoading ? <Loading /> : q.error ? <Failed error={q.error as Error} retry={reload} /> : d ? (<>
          {d.gate.missing.length ? (
            <Note tone="warn">{t("Today's order to the warehouse waits for these invoices ({day}): {names}. If nothing came, press “No delivery”.", { day: fmtDate(d.gate.day), names: d.gate.missing.join(', ') })}</Note>
          ) : null}
          <Chips items={biDayList(today, d.back_days).map((x) => [x, dayLabel(x)] as [string, string])} value={day} onChange={setDay} />
          {d.rows.length ? d.rows.map((r) => {
            const [w, tone] = BI_STATE[r.state];
            return (
              <Card key={r.supplier_id} title={r.supplier_name} right={<Badge label={t(w)} tone={tone} />} bodyStyle={{ gap: space.sm }}>
                <T size="sm" muted>{t('{n} invoice(s) expected', { n: r.expected }) + ' · ' + t('{n} uploaded', { n: r.uploaded })}</T>
                <View style={[os.row, { flexWrap: 'wrap' }]}>
                  {r.none ? <Button small kind="plain" icon="arrow-undo" label={t('Undo “No delivery”')} busy={busy === `n${r.supplier_id}`} onPress={() => { void noDelivery(r.supplier_id, true); }} /> : (<>
                    <Button small icon="camera" label={t('Add invoice photo')} busy={busy === 'ai'} onPress={() => addPhoto(r.supplier_id, r.supplier_name)} />
                    {r.uploaded === 0 ? <Button small kind="plain" icon="close-circle-outline" label={t('No delivery today')} busy={busy === `n${r.supplier_id}`} onPress={() => { void noDelivery(r.supplier_id, false); }} /> : null}
                  </>)}
                </View>
              </Card>
            );
          }) : <Empty icon="camera-outline" text={t('No supplier is expected to deliver to this branch on this day.')} />}
          <Button kind="plain" icon="add-circle-outline" label={t('Invoice from another supplier')} onPress={other} disabled={!d.suppliers.length} />
          <Card title={t('Last 30 days')} right={<T size="sm" muted>{t('{n} invoice(s)', { n: d.invoices.length })}</T>}>
            {d.invoices.length ? d.invoices.map((i) => {
              const res = i.statement_result ? BI_RESULT[i.statement_result] : null;
              return (
                <View key={i.id} style={{ gap: 4, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: color.line }}>
                  <View style={[os.row, { gap: space.sm }]}>
                    <Pressable onPress={() => setBig(big === i.id ? null : i.id)} accessibilityRole="imagebutton" accessibilityLabel={t('Photo')}>
                      <Image source={authSource(`/api/branch-invoices/${i.id}/photo`)} style={big === i.id ? { width: 260, height: 340, borderRadius: radius.md } : { width: 48, height: 48, borderRadius: radius.sm, backgroundColor: color.chip }} />
                    </Pressable>
                    <View style={{ flex: 1, gap: 2 }}>
                      <View style={os.row}><T weight="700" style={{ flex: 1 }}>{i.supplier_name}</T><T weight="700">{sar(i.total_h)}</T></View>
                      <T size="xs" muted>{[fmtDate(i.invoice_date), i.invoice_no || t('No number'), i.checked_at ? t('Checked') : null].filter(Boolean).join(' · ')}</T>
                      <View style={[os.row, { flexWrap: 'wrap' }]}>
                        {res ? <Badge label={t(res[0])} tone={res[1]} /> : <Badge label={t('Not on a statement yet')} tone="plain" dot={false} />}
                        {biCanCancel(i, today, d.back_days) ? <Pressable onPress={() => cancel(i)} accessibilityRole="button" hitSlop={8}><T size="sm" color={color.bad}>{t('Cancel')}</T></Pressable> : null}
                      </View>
                    </View>
                  </View>
                </View>
              );
            }) : <T muted>{t('No invoice photos yet.')}</T>}
          </Card>
        </>) : null}
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); reload(); if (msg !== 'Choose the photo') Alert.alert(t(msg)); }} />
    </Screen>
  );
}
