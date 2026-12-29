// Petty Cash, native (the website's #/petty): the cash boxes at head office with their balance, and every top-up,
// spending, count and money taken back. Accounts record and post them, add receipt photos, set up boxes, and return
// or cancel a record with a reason; the CFO cancels a posted one. Counting a box books any shortage by itself.
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Image, Modal, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { LedgerNav } from '@/components/BooksUi';
import { FormSheet, type SheetField, type SheetSpec } from '@/components/FormSheet';
import { Chips, Empty, Failed, os } from '@/components/OrdersUi';
import { Badge, Button, Card, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api, authSource } from '@/lib/api';
import { accLabel, amt, countGap, PC_KIND, PC_STATE, PC_TITLE, pcCan, pcSigned, type Options, type PcBox, type PcMove } from '@/lib/books-core';
import { sarIn } from '@/lib/buy-core';
import { fmtDate } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import { sar } from '@/lib/me-core';
import { pickSmallPhoto } from '@/lib/pick-file';
import { useSession } from '@/lib/session';
import { color, radius, space } from '@/lib/theme';

type St = '' | 'PENDING' | 'POSTED' | 'RETURNED';
export default function PettyScreen() {
  const p = useLocalSearchParams<{ box_id?: string; status?: string }>();
  const { t, lang, user } = useSession();
  const acc = user?.role === 'ACCOUNTANT';
  const today = user?.today ?? riyadhToday();
  const [box, setBox] = useState(p.box_id ?? '');
  const [st, setSt] = useState<St>((['PENDING', 'POSTED', 'RETURNED'].includes(p.status ?? '') ? p.status : '') as St);
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const [photos, setPhotos] = useState<number[] | null>(null);
  const [busy, setBusy] = useState(0);
  const b = useQuery({ queryKey: ['books', 'petty', 'boxes'], queryFn: () => api<PcBox[]>('GET', '/api/petty/boxes') });
  const qs = new URLSearchParams({ box_id: box, status: st }).toString();
  const m = useQuery({ queryKey: ['books', 'petty', 'moves', qs], placeholderData: keepPreviousData, queryFn: () => api<PcMove[]>('GET', `/api/petty/moves?${qs}`) });
  const o = useQuery({ queryKey: ['books', 'options'], queryFn: () => api<Options>('GET', '/api/gl/options') });
  const reload = () => { void b.refetch(); void m.refetch(); };
  useFocusEffect(useCallback(() => { reload(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const live = (b.data ?? []).filter((x) => x.active);
  const cats = (o.data?.categories ?? []).map((c) => ({ value: String(c.id), label: `${c.parent_id ? '— ' : ''}${lang === 'ar' && c.name_ar ? c.name_ar : c.name_en}` }));
  const cash = (o.data?.accounts ?? []).filter((a) => a.active && a.grp === 'CASH' && !String(a.sys_key ?? '').startsWith('PETTY:') && a.sys_key !== 'CLEARING').map((a) => ({ value: String(a.id), label: accLabel(a, lang) }));
  const send = (kind: string, extra: SheetField[] = []) => setSheet({
    title: t(PC_TITLE[kind]), ok: t('Save'), done: 'Saved', intro: kind === 'COUNT' ? t('Count the cash in the box and enter what is there. Any difference with the books is booked by itself.') : undefined,
    fields: [{ name: 'box_id', label: t('Box'), kind: 'choose', required: true, value: box || String(live[0]?.id ?? ''), options: live.map((x) => ({ value: String(x.id), label: x.name })) },
      { name: 'date', label: t('Date'), kind: 'date', required: true, value: today },
      { name: 'amount', label: t(kind === 'COUNT' ? 'Cash in the box (SAR)' : kind === 'EXPENSE' ? 'Amount paid, with VAT (SAR)' : 'Amount (SAR)'), kind: 'decimal', required: true }, ...extra,
      ...(kind !== 'COUNT' && live.some((x) => x.last_count) ? [{ name: 'before_count', label: t('If the box was counted on that day'), kind: 'choose' as const, value: '0', options: [{ value: '0', label: t('This was after the count') }, { value: '1', label: t('This was before the count') }] }] : [])],
    save: async (v) => { const x = await api<PcMove>('POST', '/api/petty/moves', { ...v, kind }); return t(x.status === 'PENDING' ? 'Saved. It waits for another accountant or the CFO to post it.' : 'Posted'); },
  });
  const boxForm = (x: PcBox | null) => setSheet({
    title: t(x ? 'Change box' : 'New petty cash box'), ok: t('Save'), done: 'Box saved',
    fields: [{ name: 'name', label: t('Name'), value: x?.name, required: true }, { name: 'float', label: t('Usual amount (SAR)'), kind: 'decimal', value: x ? sarIn(x.float_h) : '' },
      { name: 'low', label: t('Remind accounts below (SAR)'), kind: 'decimal', value: x ? sarIn(x.low_h) : '' },
      ...(x ? [{ name: 'active', label: t('In use'), kind: 'choose' as const, value: x.active ? '1' : '0', options: [{ value: '1', label: t('Yes') }, { value: '0', label: t('No — switched off') }] }] : [])],
    save: async (v) => { await api(x ? 'PUT' : 'POST', x ? `/api/petty/boxes/${x.id}` : '/api/petty/boxes', { ...v, active: v.active === undefined ? undefined : v.active === '1' }); },
  });
  const reason = (title: string, ok: string, done: string, go: (why: string) => Promise<void>) => setSheet({ title: t(title), ok: t(ok), danger: true, done, fields: [{ name: 'why', label: t('Reason (required)'), kind: 'long', required: true }], save: async (v) => { await go(v.why); } });
  const post = async (x: PcMove) => {
    setBusy(x.id);
    try { await api('POST', `/api/petty/moves/${x.id}/decide`, { approve: true }); reload(); Alert.alert(t('Posted')); } catch (e) { Alert.alert(t((e as Error).message)); } finally { setBusy(0); }
  };
  const addPhoto = async (x: PcMove) => {
    try {
      const data = await pickSmallPhoto(false);
      if (!data) return;
      setBusy(x.id);
      await api('POST', `/api/petty/moves/${x.id}/photos`, { data });
      reload(); Alert.alert(t('Photo added'));
    } catch (e) { Alert.alert(t((e as Error).message)); } finally { setBusy(0); }
  };
  const showPhotos = async (x: PcMove) => {
    try { setPhotos((await api<{ id: number }[]>('GET', `/api/petty/moves/${x.id}/photos`)).map((ph) => ph.id)); } catch (e) { Alert.alert(t((e as Error).message)); }
  };
  return (
    <Screen>
      <TopBar title={t('Petty Cash')} icon="wallet" onBack={() => (router.canGoBack() ? router.back() : router.replace('/books'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={m.isRefetching} onRefresh={reload} tintColor={color.accent} />}>
        <PageHead title={t('Petty Cash')} sub={t('Cash boxes at head office')} icon="wallet" />
        <LedgerNav except="/books/petty" />
        {acc ? <View style={[os.row, { flexWrap: 'wrap' }]}>
          {live.length ? <>
            <Button small icon="cart-outline" label={t('Record spending')} onPress={() => send('EXPENSE', [{ name: 'vat', label: t('VAT in it (SAR)'), kind: 'decimal', placeholder: '0.00' }, { name: 'category_id', label: t('Expense category'), kind: 'choose', options: cats },
              { name: 'description', label: t('What was bought'), required: true }, { name: 'receipt_no', label: t('Receipt number') }, { name: 'supplier_vat_no', label: t("Shop's VAT number") }])} />
            <Button small kind="plain" icon="calculator-outline" label={t('Count the box')} onPress={() => send('COUNT')} />
            <Button small kind="plain" icon="arrow-down-circle-outline" label={t('Top up')} onPress={() => send('TOPUP', [{ name: 'account_id', label: t('From'), kind: 'choose', options: cash }])} />
            <Button small kind="plain" icon="arrow-up-circle-outline" label={t('Take money back')} onPress={() => send('RETURN', [{ name: 'account_id', label: t('Put back into'), kind: 'choose', options: cash }])} />
          </> : null}
          <Button small kind="plain" icon="add" label={t('New box')} onPress={() => boxForm(null)} />
        </View> : null}
        {b.isPending ? <Loading /> : b.isError ? <Failed error={b.error} retry={() => { void b.refetch(); }} /> : b.data.length ? b.data.map((x) => (
          <Pressable key={x.id} onPress={() => setBox(box === String(x.id) ? '' : String(x.id))} accessibilityRole="button" accessibilityState={{ selected: box === String(x.id) }}>
            <Card title={x.name} right={<T weight="700" color={x.low ? color.bad : color.ink}>{amt(x.balance_h)}</T>} bodyStyle={{ gap: 4, opacity: x.active ? 1 : 0.6 }}>
              <View style={[os.row, { flexWrap: 'wrap' }]}>
                {box === String(x.id) ? <Badge label={t('Showing this box')} tone="info" /> : null}
                {x.pending ? <Badge label={`${x.pending} ${t('waiting for a second person')}`} tone="warn" /> : null}
                {x.low ? <Badge label={t('Below the reminder level')} tone="bad" /> : null}
                {x.active ? null : <Badge label={t('Switched off')} tone="plain" />}
              </View>
              {x.topup_needed_h && acc ? <T size="sm" muted>{`${t('To bring it back to its usual amount')}: ${sar(x.topup_needed_h)}`}</T> : null}
              {acc ? <View style={os.row}><Button small kind="plain" icon="create-outline" label={t('Edit')} onPress={() => boxForm(x)} /></View> : null}
            </Card>
          </Pressable>
        )) : <Empty icon="wallet-outline" text={t(acc ? 'No petty cash boxes yet. Add one for each office that keeps cash.' : 'No petty cash boxes yet.')} />}
        <Chips<St> items={[['', t('All')], ['PENDING', t('Waiting for a second person')], ['POSTED', t('Posted')], ['RETURNED', t('Returned')]]} value={st} onChange={setSt} />
        {m.isPending ? <Loading /> : m.isError ? <Failed error={m.error} retry={() => { void m.refetch(); }} /> : m.data.length ? m.data.map((x) => {
          const can = pcCan(x, user?.role, user?.id);
          const gap = countGap(x);
          return (
            <Card key={x.id} title={`${t(PC_KIND[x.kind] ?? x.kind)}${x.description ? ` · ${x.description}` : ''}`} right={<T weight="700">{amt(pcSigned(x))}</T>} bodyStyle={{ gap: 4 }}>
              <View style={[os.row, { flexWrap: 'wrap' }]}>
                <Badge label={t(PC_STATE[x.status]?.[0] ?? x.status)} tone={PC_STATE[x.status]?.[1] ?? 'plain'} />
                <T size="sm" muted>{`${fmtDate(x.move_date)} · ${x.code} · ${x.box_name}`}</T>
              </View>
              {x.category_en ? <T size="sm" muted>{lang === 'ar' && x.category_ar ? x.category_ar : x.category_en}</T> : null}
              {x.receipt_no ? <T size="sm" muted>{`${t('Receipt no.')} ${x.receipt_no}`}</T> : null}
              {x.vat_h ? <T size="sm" muted>{`${t('VAT')} ${sar(x.vat_h)}`}</T> : null}
              {x.kind === 'COUNT' && x.book_h != null ? <T size="sm" muted>{`${t('The books said')} ${sar(x.book_h)}`}{gap ? <T size="sm" weight="600" color={gap.short ? color.bad : color.ok}>{` · ${t(gap.short ? 'Short' : 'Extra')} ${sar(gap.h)}`}</T> : null}</T> : null}
              {x.decision_note ? <T size="sm" muted>{x.decision_note}</T> : null}
              {x.created_by_name ? <T size="xs" muted>{x.created_by_name}</T> : null}
              <View style={[os.row, { flexWrap: 'wrap' }]}>
                {x.kind === 'EXPENSE' ? (x.photos ? <Button small kind="plain" icon="images-outline" label={`${t('Receipt photos')} (${x.photos})`} onPress={() => { void showPhotos(x); }} /> : <T size="xs" muted>{t('No receipt photo')}</T>) : null}
                {can.photo ? <Button small kind="plain" icon="camera-outline" label={t('Add receipt photo')} busy={busy === x.id} onPress={() => { void addPhoto(x); }} /> : null}
                {can.decide ? <Button small icon="checkmark" label={t('Post')} busy={busy === x.id} onPress={() => { void post(x); }} /> : null}
                {can.decide ? <Button small kind="plain" icon="arrow-undo-outline" label={t('Return')} onPress={() => reason('Return this record?', 'Return', 'Returned', (why) => api('POST', `/api/petty/moves/${x.id}/decide`, { approve: false, note: why }))} /> : null}
                {can.cancel ? <Button small kind="plain" icon="close-outline" label={t('Cancel')} onPress={() => reason('Cancel this record?', 'Cancel record', 'Cancelled', (why) => api('POST', `/api/petty/moves/${x.id}/cancel`, { reason: why }))} /> : null}
              </View>
            </Card>
          );
        }) : <Empty icon="receipt-outline" text={t('Nothing recorded yet.')} />}
        <T size="xs" muted>{t('Counting the box books any shortage or extra cash by itself. Nothing is deleted: a mistake is cancelled with a reason.')}</T>
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg, note) => { setSheet(null); reload(); Alert.alert(note ?? t(msg)); }} />
      <Modal visible={!!photos} transparent animationType="fade" onRequestClose={() => setPhotos(null)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'center', padding: space.lg, gap: space.md }}>
          <ScrollView contentContainerStyle={{ gap: space.md, alignItems: 'center' }}>
            {(photos ?? []).map((ph) => <Image key={ph} source={authSource(`/api/petty/photos/${ph}`)} style={{ width: 300, height: 400, borderRadius: radius.md }} resizeMode="contain" accessibilityLabel={t('Receipt photo')} />)}
          </ScrollView>
          <Button label={t('Close')} onPress={() => setPhotos(null)} />
        </View>
      </Modal>
    </Screen>
  );
}
