// Recipe, native (the website's #/recipes/:id, factory manager only): the ingredients and the quantity of each that
// ONE unit of the product takes. Saving makes a new version; earlier batches keep the version they were checked with.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { useLeaveGuard } from '@/components/LeaveGuard';
import { ActionBar, Failed, ItemName, os } from '@/components/OrdersUi';
import { Button, Card, Field, Loading, Note, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { isFactoryMgr, q3, readRecipe, type RecipeEdit, type Recipes } from '@/lib/prod-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

let key = 1;
const line = (item = '', qty = ''): RecipeEdit => ({ key: key++, item, qty });

export default function RecipeEditScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, user } = useSession();
  const qc = useQueryClient();
  const r = useQuery({ queryKey: ['prod', 'recipes'], queryFn: () => api<Recipes>('GET', '/api/factory/recipes') });
  const p = r.data?.products.find((x) => x.id === Number(id));
  const [lines, setLines] = useState<RecipeEdit[] | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (p && !lines) setLines(p.lines.length ? p.lines.map((l) => line(String(l.input_item_id), q3(l.quantity))) : [line()]); }, [p]); // eslint-disable-line react-hooks/exhaustive-deps
  const release = useLeaveGuard(dirty && !busy, 'Leave without saving?', 'The recipe is not saved.');
  const back = () => (router.canGoBack() ? router.back() : router.replace('/prod/recipes'));
  const read = readRecipe(lines ?? []);
  const set = (f: (x: RecipeEdit[]) => RecipeEdit[]) => { setDirty(true); setLines((x) => f(x ?? [])); };
  const save = async () => {
    setBusy(true);
    try {
      await api('PUT', `/api/factory/recipes/${id}`, { lines: read.lines });
      release();
      await qc.invalidateQueries({ queryKey: ['prod'] });
      Alert.alert(t('Recipe saved'));
      back();
    } catch (e) { Alert.alert(t('Not saved'), t((e as Error).message)); } finally { setBusy(false); }
  };
  const opts = (r.data?.inputs ?? []).filter((i) => i.id !== Number(id)).map((i) => ({ value: String(i.id), label: `${i.item_code} ${i.item_name}`, sub: i.item_name_ar ?? undefined, group: i.category }));
  return (
    <Screen>
      <TopBar title={t('Recipe')} icon="list" onBack={back} />
      {!isFactoryMgr(user) ? <View style={os.wrap}><Note tone="warn">{t('Only the factory manager can do this')}</Note></View>
        : r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : !p ? <View style={os.wrap}><Note tone="warn">{t('Item not found')}</Note></View> : (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 30 }]} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
            <ItemName name={p.item_name} ar={p.item_name_ar} code={p.item_code} />
            <T muted>{t('What ONE {unit} takes', { unit: t(p.unit || 'unit') })}</T>
            <Card title={t('Ingredients')}>
              {(lines ?? []).map((l, k) => {
                const wrong = read.bad.includes(l.key);
                return (
                  <View key={l.key} style={[s.line, wrong && { borderBottomColor: color.bad }]}>
                    <View style={{ flex: 1 }}>
                      <Choose label={t('Ingredient {n}', { n: k + 1 })} value={l.item} onChange={(v) => set((x) => x.map((y) => (y.key === l.key ? { ...y, item: v } : y)))} options={opts} placeholder={t('Select ingredient')} />
                    </View>
                    <View style={{ width: 96 }}><Field label={t('For one unit')} value={l.qty} keyboardType="decimal-pad" placeholder="0.00" onChangeText={(v) => set((x) => x.map((y) => (y.key === l.key ? { ...y, qty: v } : y)))} /></View>
                    <Pressable onPress={() => set((x) => x.filter((y) => y.key !== l.key))} hitSlop={8} style={{ paddingBottom: 12 }} accessibilityRole="button" accessibilityLabel={t('Remove')}><Ionicons name="trash-outline" size={20} color={color.ink3} /></Pressable>
                  </View>
                );
              })}
              <Button small kind="plain" icon="add" label={t('Add ingredient')} onPress={() => set((x) => [...x, line()])} style={{ alignSelf: 'flex-start' }} />
              <T size="xs" muted>{t('Decimals are fine: 0.25 means a quarter.')}</T>
            </Card>
          </ScrollView>
          <ActionBar summary={read.bad.length ? <T size="sm" weight="600" color={color.bad}>{t('Choose an ingredient and a quantity above 0 on every line')}</T>
            : read.twice ? <T size="sm" weight="600" color={color.bad}>{t('The same item is listed twice — combine it into one line')}</T>
            : <T size="sm" weight="600">{t('{n} ingredient(s)', { n: read.lines.length })}</T>}>
            <Button label={t('Save recipe')} onPress={() => { void save(); }} busy={busy} disabled={!!read.bad.length || read.twice} style={{ flex: 1 }} />
          </ActionBar>
        </KeyboardAvoidingView>
      )}
    </Screen>
  );
}

const s = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm, paddingBottom: space.sm, borderBottomWidth: 1, borderBottomColor: color.line },
});
