// Warehouse or factory "Write-offs & Returns" (the website's #/adjust): stock that leaves (written off, returned
// to a supplier) or comes back (returned from a branch) outside normal orders.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { DateTimeField } from '@/components/DateTimeField';
import { ActionBar, Chips, Failed, os } from '@/components/OrdersUi';
import { Button, Card, Field, Loading, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import { addDays, ADJ_CONFIRM, ADJ_HINT, ADJ_KINDS, ADJ_REASONS, adjReady, KIND_LABEL, readPickLines, REASON_LABEL, type AdjKind, type AdjRow, type PickLine } from '@/lib/stock-core';
import type { Item } from '@/lib/orders-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

let key = 1;
const blank = (): PickLine => ({ key: key++, item: '', qty: '' });

export default function Adjust() {
  const p = useLocalSearchParams<{ kind?: string }>();
  const { t, user } = useSession();
  const qc = useQueryClient();
  const today = user?.today ?? riyadhToday();
  const [kind, setKind] = useState<AdjKind>(ADJ_KINDS.some(([k]) => k === p.kind) ? p.kind as AdjKind : 'WRITE_OFF');
  const [date, setDate] = useState(today);
  const [reason, setReason] = useState(ADJ_REASONS[kind][0]);
  const [supplier, setSupplier] = useState('');
  const [branch, setBranch] = useState('');
  const [note, setNote] = useState('');
  const [lines, setLines] = useState<PickLine[]>([blank()]);
  const [busy, setBusy] = useState(false);
  const items = useQuery({ queryKey: ['items', 'own'], queryFn: () => api<Item[]>('GET', '/api/items'), staleTime: 10 * 60e3 });
  const sups = useQuery({ queryKey: ['suppliers'], queryFn: () => api<{ id: number; supplier_name: string }[]>('GET', '/api/suppliers'), staleTime: 10 * 60e3 });
  const brs = useQuery({ queryKey: ['branches'], queryFn: () => api<{ id: number; branch_name: string }[]>('GET', '/api/branches'), staleTime: 10 * 60e3 });
  const recent = useQuery({ queryKey: ['adjustments'], queryFn: () => api<AdjRow[]>('GET', '/api/adjustments?from=' + addDays(today, -30)) });
  const r = readPickLines(lines);
  const ready = adjReady(kind, { supplier, branch });
  const byId = new Map((items.data ?? []).map((i) => [String(i.id), i]));
  const opts = (items.data ?? []).map((i) => ({ value: String(i.id), label: `${i.item_code} ${i.item_name}`, sub: i.item_name_ar ?? undefined, group: i.category }));
  const back = kind === 'BRANCH_RETURN';

  const pick = (k: AdjKind) => { setKind(k); setReason(ADJ_REASONS[k][0]); };
  const save = () => {
    const body = r.lines.map((l) => { const i = byId.get(String(l.item_id)); return `${i?.item_code} ${i?.item_name}: ${back ? '+' : '−'}${l.quantity}`; }).join('\n');
    Alert.alert(t(ADJ_CONFIRM[kind]), body, [{ text: t('Cancel'), style: 'cancel' }, {
      text: t('Confirm'), onPress: async () => {
        setBusy(true);
        try {
          await api('POST', '/api/adjustments', { kind, date, reason, note, supplier_id: kind === 'SUPPLIER_RETURN' ? supplier : null, branch_id: kind === 'BRANCH_RETURN' ? branch : null, lines: r.lines });
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          setLines([blank()]); setNote('');
          await qc.invalidateQueries({ queryKey: ['adjustments'] }); await qc.invalidateQueries({ queryKey: ['inventory'] });
          Alert.alert(t('Recorded — stock updated'));
        } catch (e) { Alert.alert(t('Not saved'), t((e as Error).message)); } finally { setBusy(false); }
      },
    }]);
  };

  return (
    <Screen>
      <TopBar title={t('Write-offs & Returns')} icon="pricetag" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      {items.isPending ? <Loading /> : items.isError ? <Failed error={items.error} retry={() => { void items.refetch(); }} /> : (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 30 }]} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
            <T muted>{t('Stock that leaves or comes back outside normal orders')}</T>
            <Chips items={ADJ_KINDS.map(([k, l]) => [k, t(l)] as [AdjKind, string])} value={kind} onChange={pick} />
            <T size="sm" muted>{t(ADJ_HINT[kind])}</T>
            <Card>
              <View style={os.row}><T size="sm" weight="500" color={color.ink2}>{t('Date')}</T><DateTimeField mode="date" label={t('Date')} value={date} onChange={(v) => v && setDate(v > today ? today : v)} /></View>
              <Choose label={t('Reason')} value={reason} onChange={setReason} options={ADJ_REASONS[kind].map((x) => ({ value: x, label: t(REASON_LABEL[x]) }))} />
              {kind === 'SUPPLIER_RETURN' ? <Choose label={t('Supplier')} required value={supplier} onChange={setSupplier} placeholder={t('Select supplier')} options={(sups.data ?? []).map((x) => ({ value: String(x.id), label: x.supplier_name }))} /> : null}
              {kind === 'BRANCH_RETURN' ? <Choose label={t('Branch')} required value={branch} onChange={setBranch} placeholder={t('Select branch')} options={(brs.data ?? []).map((x) => ({ value: String(x.id), label: x.branch_name }))} /> : null}
              <Field label={t('Note')} value={note} onChangeText={setNote} placeholder={t('What happened')} />
            </Card>
            <Card title={t('Items')}>
              {lines.map((l, k) => (
                <View key={l.key} style={s.line}>
                  <View style={{ flex: 1 }}>
                    <Choose label={t('Item {n}', { n: k + 1 })} value={l.item} onChange={(v) => setLines((x) => x.map((y) => (y.key === l.key ? { ...y, item: v } : y)))} options={opts} placeholder={t('Choose an item')} />
                  </View>
                  <View style={{ width: 84 }}><Field label={t('Quantity')} value={l.qty} keyboardType="number-pad" onChangeText={(v) => setLines((x) => x.map((y) => (y.key === l.key ? { ...y, qty: v.replace(/[^\d]/g, '') } : y)))} /></View>
                  {lines.length > 1 ? <Pressable onPress={() => setLines((x) => x.filter((y) => y.key !== l.key))} hitSlop={8} style={{ paddingBottom: 12 }} accessibilityRole="button" accessibilityLabel={t('Remove')}><Ionicons name="trash-outline" size={20} color={color.ink3} /></Pressable> : null}
                </View>
              ))}
              <Button small kind="plain" icon="add" label={t('Add line')} onPress={() => setLines((x) => [...x, blank()])} style={{ alignSelf: 'flex-start' }} />
            </Card>
            <Card title={t('Last 30 days')}>
              {(recent.data ?? []).map((x) => (
                <View key={x.id} style={s.rec}>
                  <View style={os.row}>
                    <T weight="600" style={{ flex: 1 }} numberOfLines={1}>{x.item_code + ' ' + x.item_name}</T>
                    <T weight="700" color={x.kind === 'BRANCH_RETURN' ? color.ok : color.bad}>{(x.kind === 'BRANCH_RETURN' ? '+' : '−') + x.quantity}</T>
                  </View>
                  <T size="xs" muted>{[fmtDate(x.adj_date), t(KIND_LABEL[x.kind]), x.supplier_name, x.branch_name, t(REASON_LABEL[x.reason] ?? x.reason), x.note, x.created_by_name].filter(Boolean).join(' · ')}</T>
                </View>
              ))}
              {recent.data && !recent.data.length ? <T muted>{t('Nothing recorded.')}</T> : null}
            </Card>
          </ScrollView>
          <ActionBar summary={r.bad ? <T size="sm" weight="600" color={color.bad}>{t('Complete or remove incomplete lines')}</T>
            : <T size="sm" weight="600">{t('{n} line(s) · {m} units', { n: r.lines.length, m: r.units })}</T>}>
            <Button label={t('Confirm')} onPress={save} busy={busy} disabled={!!r.bad || !r.lines.length || !ready} style={{ flex: 1 }} />
          </ActionBar>
        </KeyboardAvoidingView>
      )}
    </Screen>
  );
}

const s = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm, paddingBottom: space.sm, borderBottomWidth: 1, borderBottomColor: color.line },
  rec: { gap: 2, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: color.line },
});
