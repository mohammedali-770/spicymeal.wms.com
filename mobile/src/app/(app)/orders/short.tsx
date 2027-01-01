// Warehouse or factory "Short Deliveries" (the website's #/short-deliveries): items a branch received less of than was
// sent. The manager chooses the reason for each (loading mistake, driver, damaged, counting mistake) with an optional note.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, RefreshControl, ScrollView, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Empty, Failed, ItemName, os } from '@/components/OrdersUi';
import { Stat, Stats } from '@/components/StockUi';
import { Button, Card, Field, Loading, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { shortAnswers, shortByOrder, SHORT_PAID, SHORT_REASON, type Shortages } from '@/lib/orders-core';
import { useSession } from '@/lib/session';
import { sar } from '@/lib/stock-core';
import { color, space } from '@/lib/theme';

export default function ShortDeliveries() {
  const { t } = useSession();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['short-deliveries'], queryFn: () => api<Shortages>('GET', '/api/short-deliveries') });
  useFocusEffect(useCallback(() => { void q.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const [why, setWhy] = useState<Record<number, string>>({});
  const [note, setNote] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(0);
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const reasons = Object.entries(SHORT_REASON).map(([k, l]) => ({ value: k, label: t(l) }));
  const refresh = async () => { await qc.invalidateQueries({ queryKey: ['short-deliveries'] }); await qc.invalidateQueries({ queryKey: ['manager-home'] }); };

  const save = async (orderId: number, items: Shortages['waiting']) => {
    const reasons = shortAnswers(items, why, note);
    if (!reasons.length) return Alert.alert(t('Choose a reason'));
    setBusy(orderId);
    try {
      await api('PUT', `/api/short-deliveries/${orderId}`, { reasons });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await refresh();
      Alert.alert(t('Reasons saved'));
    } catch (e) { Alert.alert(t('Not saved'), t((e as Error).message)); } finally { setBusy(0); }
  };
  // A saved reason can be corrected.
  const change = (r: Shortages['explained'][number]) => setSheet({
    title: `${r.item_code} · ${r.item_name}`, ok: t('Save'),
    fields: [{ name: 'why', label: t('Reason'), kind: 'choose', required: true, value: r.reason ?? '', options: reasons }, { name: 'note', label: t('Note (optional)'), value: r.note ?? '', max: 300 }],
    save: async (v) => { await api('PUT', `/api/short-deliveries/${r.order_id}`, { reasons: [{ item_id: r.item_id, reason: v.why, note: v.note?.trim() ?? '' }] }); await refresh(); },
    done: 'Reasons saved',
  });

  const d = q.data;
  const groups = shortByOrder(d?.waiting ?? []);
  return (
    <Screen>
      <TopBar title={t('Short Deliveries')} icon="cut" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      {q.isPending ? <Loading /> : q.isError ? <Failed error={q.error} retry={() => { void q.refetch(); }} /> : d ? (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 60 }]} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }} tintColor={color.accent} />}>
            <T muted>{t('Items a branch received less of than you sent. Say why each one arrived short.')}</T>
            {groups.map((g) => (
              <Card key={g.order_id} title={`${g.branch_name} · ${fmtDate(g.order_date)}`} right={<Button small kind="plain" label={t('Open the order')} onPress={() => router.push({ pathname: '/orders/[id]', params: { id: String(g.order_id) } })} />}>
                {g.receiving_notes ? <T size="sm"><T size="sm" weight="700">{t('Receiving note:') + ' '}</T>{g.receiving_notes}</T> : null}
                {g.items.map((r) => (
                  <View key={r.item_id} style={{ gap: space.sm, paddingVertical: space.sm, borderBottomWidth: 1, borderBottomColor: color.line }}>
                    <View style={os.row}>
                      <ItemName name={r.item_name} ar={r.item_name_ar} code={r.item_code} />
                      <T size="sm" muted>{`${t('Sent')} ${r.sent} · ${t('Received')} ${r.received}`}</T>
                      <T weight="700" color={color.bad}>{'−' + (r.sent - r.received)}</T>
                    </View>
                    {r.driver_name ? <T size="xs" muted>{t('Driver') + ': ' + r.driver_name}</T> : null}
                    <Choose label={t('Reason')} value={why[r.item_id] ?? ''} onChange={(v) => setWhy((x) => ({ ...x, [r.item_id]: v }))} placeholder={t('Choose the reason ▾')} options={reasons} />
                    <Field label={t('Note (optional)')} value={note[r.item_id] ?? ''} onChangeText={(v) => setNote((x) => ({ ...x, [r.item_id]: v }))} maxLength={300} />
                  </View>
                ))}
                <Button label={t('Save the reasons')} onPress={() => { void save(g.order_id, g.items); }} busy={busy === g.order_id} disabled={!!busy} />
              </Card>
            ))}
            {!groups.length ? <Empty icon="checkmark-circle-outline" text={t('Every short delivery has a reason.')} /> : null}
            <Card title={t('Reasons in the last {n} days', { n: d.days })}>
              <Stats>{d.by_reason.map((g) => <Stat key={g.reason} value={String(g.units)} label={`${t(SHORT_REASON[g.reason] ?? g.reason)} · ${t('{n} item(s)', { n: g.items })} · SAR ${sar(g.value_h)} · ${t(SHORT_PAID[g.paid_by])}`} />)}</Stats>
              {d.explained.map((r) => (
                <View key={r.id} style={{ gap: 2, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: color.line }}>
                  <View style={os.row}>
                    <T weight="600" style={{ flex: 1 }} numberOfLines={1}>{r.item_code + ' ' + r.item_name}</T>
                    <T weight="700" color={color.bad}>{'−' + (r.sent - r.received)}</T>
                    <Button small kind="plain" label={t('Change')} onPress={() => change(r)} />
                  </View>
                  <T size="xs" muted>{[fmtDate(r.order_date), r.branch_name, r.driver_name, t(SHORT_REASON[r.reason ?? ''] ?? r.reason ?? ''), r.value_h == null ? null : 'SAR ' + sar(r.value_h), r.note, r.decided_by_name].filter(Boolean).join(' · ')}</T>
                </View>
              ))}
              {!d.explained.length ? <T muted>{t('None yet.')}</T> : null}
            </Card>
          </ScrollView>
          <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); Alert.alert(t(msg)); }} />
        </KeyboardAvoidingView>
      ) : null}
    </Screen>
  );
}
