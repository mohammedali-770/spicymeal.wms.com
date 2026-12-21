// "Receive delivery" against a purchase order (the website's #/po/:id/receive): quantities start at what is still to
// come and prices at the order price; change them to what really arrived. Stock goes up when it is confirmed.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { InLineEdit, useSendReceipt } from '@/components/BuyUi';
import { DateTimeField } from '@/components/DateTimeField';
import { ActionBar, Failed, os } from '@/components/OrdersUi';
import { Button, Card, Field, Loading, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { isFactory, readInLines, receiveStart, type InLine, type Po } from '@/lib/buy-core';
import { riyadhToday } from '@/lib/inbox-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

export default function POReceive() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, user } = useSession();
  const qc = useQueryClient();
  const today = user?.today ?? riyadhToday();
  const q = useQuery({ queryKey: ['po', 'one', id], queryFn: () => api<Po>('GET', '/api/po/' + id) });
  const po = q.data;
  const [date, setDate] = useState(today);
  const [inv, setInv] = useState('');
  const [note, setNote] = useState('');
  const [lines, setLines] = useState<InLine[]>([]);
  const [busy, setBusy] = useState(false);
  const [send, dupSheet] = useSendReceipt();
  useEffect(() => {
    if (!po) return;
    if (po.status !== 'APPROVED' && po.status !== 'PARTIALLY_RECEIVED') { router.replace({ pathname: '/buy/po/[id]', params: { id } }); return; }
    setLines(receiveStart(po));
  }, [po, id]);
  const left = Object.fromEntries((po?.lines ?? []).map((l) => [String(l.item_id), Math.max(0, l.quantity - l.received)]));
  const poPrice = Object.fromEntries((po?.lines ?? []).map((l) => [String(l.item_id), l.unit_price_h]));
  const r = readInLines(lines, { priceRequired: true, left, poPrice });
  const start = po ? JSON.stringify(receiveStart(po).map((l) => [l.qty, l.price])) : '';
  const dirty = !!inv.trim() || !!note.trim() || lines.some((l) => l.expiry || l.lot || l.kg) || (lines.length > 0 && JSON.stringify(lines.map((l) => [l.qty, l.price])) !== start);
  const leave = () => {
    const go = () => (router.canGoBack() ? router.back() : router.replace('/buy'));
    if (!dirty) return go();
    Alert.alert(t('Leave without saving?'), t('The delivery you entered is not saved.'), [{ text: t('Stay'), style: 'cancel' }, { text: t('Leave'), style: 'destructive', onPress: go }]);
  };

  const confirm = () => Alert.alert(t('Confirm delivery from {s}?', { s: po?.supplier_name ?? '' }), t('{n} units will be added to stock.', { n: r.units }), [
    { text: t('Cancel'), style: 'cancel' },
    { text: t('Confirm & add to stock'), onPress: async () => {
      setBusy(true);
      try {
        await send(`/api/po/${id}/receive`, { date, invoice_no: inv, notes: note, lines: r.lines }, (res) => {
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          void qc.invalidateQueries({ queryKey: ['po'] }); void qc.invalidateQueries({ queryKey: ['inventory'] });
          Alert.alert(t(res.status === 'RECEIVED' ? 'Order fully delivered — stock increased' : 'Delivery recorded — stock increased'));
          router.back();
        });
      } catch (e) { Alert.alert(t('Not saved'), t((e as Error).message)); } finally { setBusy(false); }
    } },
  ]);

  return (
    <Screen>
      <TopBar title={po ? t('Receive {n}', { n: po.number }) : t('Receive delivery')} icon="checkmark-done" onBack={leave} />
      {q.isPending ? <Loading /> : q.isError ? <Failed error={q.error} retry={() => { void q.refetch(); }} /> : po ? (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 30 }]} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
            <T muted>{t('{s} · enter what actually arrived', { s: po.supplier_name })}</T>
            <Card>
              <View style={[os.row, { alignItems: 'center' }]}><T size="sm" weight="500" color={color.ink2}>{t('Date received')}</T><DateTimeField mode="date" label={t('Date received')} value={date} onChange={(v) => v && setDate(v > today ? today : v)} /></View>
              <Field label={t('Supplier invoice no.')} value={inv} onChangeText={setInv} placeholder={t('If you have it')} autoCorrect={false} />
              <Field label={t('Note (optional)')} value={note} onChangeText={setNote} placeholder={t('Delivery note number, remarks')} />
            </Card>
            <Card title={t('Items')}>
              <T size="sm" muted>{t('Quantities are filled with what is still to come. Change them to what really arrived. If the delivery note shows a different price, change the price: accounts will see the difference.')}</T>
              {lines.map((l) => {
                const pl = po.lines.find((x) => String(x.item_id) === l.item)!;
                return <InLineEdit key={l.key} line={l} kg={isFactory(user)} item={{ name: pl.item_name, ar: pl.item_name_ar, code: pl.item_code }}
                  hint={t('Ordered {a} · already delivered {b}', { a: pl.quantity, b: pl.received })}
                  onChange={(n) => setLines((x) => x.map((y) => (y.key === l.key ? n : y)))} />;
              })}
            </Card>
          </ScrollView>
          <ActionBar summary={r.bad ? <T size="sm" weight="600" color={color.bad}>{t('Use whole numbers for quantities and numbers like 12.50 for prices')}</T> : (
            <T size="sm" weight="600">{[
              t('{n} item(s) · {m} units', { n: r.lines.length, m: r.units }),
              r.over ? t('{n} more than ordered', { n: r.over }) : null,
              r.priceUp ? t('{n} above the order price', { n: r.priceUp }) : null,
            ].filter(Boolean).join(' · ')}</T>
          )}>
            <Button label={t('Confirm receipt')} onPress={confirm} busy={busy} disabled={!!r.bad || !r.lines.length} style={{ flex: 1 }} />
          </ActionBar>
        </KeyboardAvoidingView>
      ) : null}
      {dupSheet}
    </Screen>
  );
}
