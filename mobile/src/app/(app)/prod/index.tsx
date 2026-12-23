// Production, native (the website's #/production, factory manager only): the raw material used and what was produced
// in a batch. Stock goes down for what was used and up for what was produced when it is confirmed. While typing, the
// recipes show what they expect to be used. Each recent batch opens its labels.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { DateTimeField } from '@/components/DateTimeField';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { useLeaveGuard } from '@/components/LeaveGuard';
import { ActionBar, Empty, Failed, os } from '@/components/OrdersUi';
import { BatchLine, ProdNav } from '@/components/ProdUi';
import { Toggle } from '@/components/StockUi';
import { Button, Card, Field, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import { expectFor, isFactoryMgr, q3, readSide, type FacItem, type ProdBatch, type ProdEdit, type Recipes } from '@/lib/prod-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

let key = 1;
const blank = (item = ''): ProdEdit => ({ key: key++, item, qty: '', kg: '' });

export default function ProductionScreen() {
  const { t, user } = useSession();
  const qc = useQueryClient();
  const today = user?.today ?? riyadhToday();
  const fac = isFactoryMgr(user);
  const items = useQuery({ queryKey: ['items', 'own'], enabled: fac, queryFn: () => api<(FacItem & { orderable: number })[]>('GET', '/api/items'), staleTime: 10 * 60e3 });
  const rec = useQuery({ queryKey: ['prod', 'recipes'], enabled: fac, queryFn: () => api<Recipes>('GET', '/api/factory/recipes') });
  const recent = useQuery({ queryKey: ['prod', 'recent'], enabled: fac, queryFn: () => api<ProdBatch[]>('GET', '/api/production') });
  useFocusEffect(useCallback(() => { if (fac) { void recent.refetch(); void rec.refetch(); } }, [fac])); // eslint-disable-line react-hooks/exhaustive-deps
  const [date, setDate] = useState(today);
  const [note, setNote] = useState('');
  const [hasExpiry, setHasExpiry] = useState(false);
  const [expiry, setExpiry] = useState(today);
  const [ins, setIns] = useState<ProdEdit[]>([]);
  const [outs, setOuts] = useState<ProdEdit[]>([blank()]);
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  // the raw items start on the "used" side, as on the website
  useEffect(() => { if (items.data && !ins.length) setIns(items.data.filter((i) => !i.orderable).map((i) => blank(String(i.id)))); }, [items.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const i = readSide(ins), o = readSide(outs);
  const dirty = !!note.trim() || [...ins, ...outs].some((l) => l.qty || l.kg);
  const release = useLeaveGuard(dirty && !sheet, 'Leave without saving?', 'The production is not recorded.');
  if (!fac) return <Screen><TopBar title={t('Production')} icon="cut" onBack={() => router.replace('/')} /><View style={os.wrap}><Note tone="warn">{t('Only the factory manager records production')}</Note></View></Screen>;

  const byId = new Map((items.data ?? []).map((x) => [String(x.id), x]));
  const opts = (items.data ?? []).map((x) => ({ value: String(x.id), label: `${x.item_code} ${x.item_name}`, sub: x.item_name_ar ?? undefined, group: x.category }));
  const recipeOf = new Map((rec.data?.products ?? []).map((p) => [p.id, p.lines]));
  const exp = !i.bad.length && !o.bad.length && o.lines.length ? expectFor(o.lines, i.lines, recipeOf) : null;
  const bad = i.bad.length + o.bad.length;
  const name = (id: number) => { const x = byId.get(String(id)); return x ? `${x.item_code} ${x.item_name}` : String(id); };
  const confirm = () => setSheet({
    title: t('Confirm production?'), ok: t('Confirm & update stock'), done: 'Production recorded — stock updated',
    intro: [...i.lines.map((l) => `${name(l.item_id)}: −${l.quantity}`), ...o.lines.map((l) => `${name(l.item_id)}: +${l.quantity}`)].join('\n')
      + (i.lines.length ? '' : `\n\n${t('No raw material entered as used — only the produced items will be added.')}`),
    fields: [],
    save: async () => {
      await api('POST', '/api/production', { date, notes: note, inputs: i.lines, outputs: o.lines.map((l) => ({ ...l, expiry_date: hasExpiry ? expiry : null })) });
    },
  });
  const side = (lines: ProdEdit[], set: (f: (x: ProdEdit[]) => ProdEdit[]) => void, badKeys: number[], addLabel: string) => (
    <>
      {lines.map((l, k) => {
        const upd = (p: Partial<ProdEdit>) => set((x) => x.map((y) => (y.key === l.key ? { ...y, ...p } : y)));
        return (
          <View key={l.key} style={[s.line, badKeys.includes(l.key) && { borderBottomColor: color.bad }]}>
            <Choose label={t('Item {n}', { n: k + 1 })} value={l.item} onChange={(v) => upd({ item: v })} options={opts} placeholder={t('Choose an item')} />
            <View style={[os.row, { alignItems: 'flex-end' }]}>
              <View style={{ flex: 1 }}><Field label={t('Quantity')} value={l.qty} keyboardType="number-pad" placeholder="0" onChangeText={(v) => upd({ qty: v })} /></View>
              <View style={{ flex: 1 }}><Field label={t('Kg (optional)')} value={l.kg} keyboardType="decimal-pad" placeholder="kg" onChangeText={(v) => upd({ kg: v })} /></View>
              <Pressable onPress={() => set((x) => x.filter((y) => y.key !== l.key))} hitSlop={8} style={{ paddingBottom: 12 }} accessibilityRole="button" accessibilityLabel={t('Remove')}><Ionicons name="trash-outline" size={20} color={color.ink3} /></Pressable>
            </View>
            {badKeys.includes(l.key) ? <T size="xs" color={color.bad}>{t('Choose an item and a whole quantity above 0; kg with up to 3 decimals')}</T> : null}
          </View>
        );
      })}
      <Button small kind="plain" icon="add" label={t(addLabel)} onPress={() => set((x) => [...x, blank()])} style={{ alignSelf: 'flex-start' }} />
    </>
  );
  const pending = items.isPending || rec.isPending;
  const err = items.error ?? rec.error;
  return (
    <Screen>
      <TopBar title={t('Production')} icon="cut" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      {pending ? <Loading /> : err ? <Failed error={err} retry={() => { void items.refetch(); void rec.refetch(); }} /> : (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 30 }]} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
            <PageHead title={t('Production')} sub={t('Record raw chicken used and the cuts produced — stock updates on confirm')} icon="cut" />
            <ProdNav except="/prod" />
            <Card>
              <View style={os.row}><T size="sm" weight="500" color={color.ink2} style={{ flex: 1 }}>{t('Production date')}</T><DateTimeField mode="date" label={t('Production date')} value={date} onChange={(v) => v && setDate(v > today ? today : v)} /></View>
              <Field label={t('Note (optional)')} value={note} onChangeText={setNote} placeholder={t('e.g. Morning cut — batch 1')} />
              <Toggle on={hasExpiry} onChange={setHasExpiry} label={t('Expiry date of what is produced')} />
              {hasExpiry ? <View style={os.row}><T size="sm" weight="500" color={color.ink2} style={{ flex: 1 }}>{t('Use by')}</T><DateTimeField mode="date" label={t('Use by')} value={expiry} min={today} onChange={(v) => v && setExpiry(v < today ? today : v)} /></View> : null}
            </Card>
            <Card title={t('Used')} right={<T size="xs" muted>{t('(stock goes down)')}</T>}>{side(ins, setIns, i.bad, 'Add item used')}</Card>
            <Card title={t('Produced')} right={<T size="xs" muted>{t('(stock goes up)')}</T>}>{side(outs, setOuts, o.bad, 'Add item produced')}</Card>
            {exp && (exp.rows.length || exp.noRecipe) ? (
              <Card title={t('What the recipes expect')} bodyStyle={{ gap: 4 }}>
                {exp.rows.map((r) => (
                  <T key={r.item_id} size="sm" color={r.over != null && r.over > 5 ? color.bad : color.ink2}>
                    {t('Recipe expects {q} {name}', { q: q3(r.expected), name: r.name }) + (r.used ? ` · ${t('you entered {n}', { n: r.used })}${r.over != null && Math.abs(r.over) >= 1 ? ` (${r.over > 0 ? '+' : ''}${r.over}%)` : ''}` : '')}
                  </T>
                ))}
                {exp.noRecipe && !exp.rows.length ? <T size="sm" muted>{t('No recipe for these products yet')}</T> : null}
              </Card>
            ) : null}
            <Card title={t('Recent production')}>
              {recent.isPending ? <Loading /> : recent.isError ? <Failed error={recent.error} retry={() => { void recent.refetch(); }} /> : recent.data.length ? recent.data.slice(0, 30).map((b) => (
                <View key={b.id} style={s.rec}>
                  <View style={os.row}>
                    <T weight="700" style={{ flex: 1 }}>{`#${b.id} · ${fmtDate(b.production_date)}`}</T>
                    <Button small kind="plain" icon="barcode-outline" label={t('Labels')} onPress={() => router.push({ pathname: '/prod/labels/[id]', params: { id: String(b.id) } })} />
                  </View>
                  {b.lines.map((l, k) => <BatchLine key={k} name={`${l.item_code} ${l.item_name}`} qty={l.quantity} sign={l.direction < 0 ? -1 : 1} weightG={l.weight_g} />)}
                  <T size="xs" muted>{[b.notes, b.created_by_name].filter(Boolean).join(' · ')}</T>
                </View>
              )) : <Empty icon="cut-outline" text={t('No production recorded yet.')} />}
            </Card>
          </ScrollView>
          <ActionBar summary={bad ? <T size="sm" weight="600" color={color.bad}>{t('Complete or remove incomplete lines')}</T>
            : <T size="sm" weight="600">{t('Used {a} · Produced {b}', { a: i.units, b: o.units })}</T>}>
            <Button label={t('Confirm production')} onPress={confirm} disabled={!!bad || !o.lines.length} style={{ flex: 1 }} />
          </ActionBar>
        </KeyboardAvoidingView>
      )}
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => {
        setSheet(null); release();
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setNote(''); setOuts([blank()]); setIns((items.data ?? []).filter((x) => !x.orderable).map((x) => blank(String(x.id))));
        void qc.invalidateQueries({ queryKey: ['prod'] }); void qc.invalidateQueries({ queryKey: ['inventory'] });
        Alert.alert(t(msg));
      }} />
    </Screen>
  );
}

const s = StyleSheet.create({
  line: { gap: 2, paddingBottom: space.sm, borderBottomWidth: 1, borderBottomColor: color.line },
  rec: { gap: 3, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: color.line },
});
