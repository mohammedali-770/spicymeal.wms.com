// Menu recipe, native (the website's #/recipes/menu?item=…&size=…, the administrator and the CFO): the stock items and
// the quantity of each that ONE portion of a menu item (and size) takes, in the stock item's own unit. Saving makes a
// new version.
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
import { q4, readRecipe, type MenuRecipes, type RecipeEdit } from '@/lib/prod-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

let key = 1;
const line = (item = '', qty = ''): RecipeEdit => ({ key: key++, item, qty });

export default function MenuRecipeEditScreen() {
  const { item, size } = useLocalSearchParams<{ item: string; size?: string }>();
  const { t } = useSession();
  const qc = useQueryClient();
  const r = useQuery({ queryKey: ['prod', 'menu-recipes'], queryFn: () => api<MenuRecipes>('GET', '/api/menu-recipes') });
  const m = r.data?.items.find((x) => x.menu_item_id === item);
  const z = m?.sizes.find((x) => x.size_key === (size ?? ''));
  const [lines, setLines] = useState<RecipeEdit[] | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (z && !lines) setLines(z.lines.length ? z.lines.map((l) => line(String(l.item_id), q4(l.quantity).replace(/,/g, ''))) : [line()]); }, [z]); // eslint-disable-line react-hooks/exhaustive-deps
  const release = useLeaveGuard(dirty && !busy, 'Leave without saving?', 'The recipe is not saved.');
  const back = () => (router.canGoBack() ? router.back() : router.replace({ pathname: '/prod/recipes', params: { tab: 'menu' } }));
  const read = readRecipe(lines ?? [], 4);
  const set = (f: (x: RecipeEdit[]) => RecipeEdit[]) => { setDirty(true); setLines((x) => f(x ?? [])); };
  const save = async () => {
    setBusy(true);
    try {
      await api('PUT', `/api/menu-recipes/${encodeURIComponent(item)}`, { size_key: size ?? '', lines: read.lines });
      release();
      await qc.invalidateQueries({ queryKey: ['prod'] });
      Alert.alert(t('Recipe saved'));
      back();
    } catch (e) { Alert.alert(t('Not saved'), t((e as Error).message)); } finally { setBusy(false); }
  };
  const opts = (r.data?.inputs ?? []).map((i) => ({ value: String(i.id), label: `${i.item_code} ${i.item_name}${i.unit ? ` (${i.unit})` : ''}`, sub: i.item_name_ar ?? undefined, group: i.category }));
  return (
    <Screen>
      <TopBar title={t('Menu recipe')} icon="list" onBack={back} />
      {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} />
        : !r.data.can_edit ? <View style={os.wrap}><Note tone="warn">{t('Only the administrator and the CFO can change a menu recipe')}</Note></View>
        : !m || !z ? <View style={os.wrap}><Note tone="warn">{t('Menu item not found')}</Note></View> : (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 30 }]} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
            <ItemName name={m.name_en || m.name_ar || m.menu_item_id} ar={m.name_en ? m.name_ar : null} />
            <T muted>{[z.size ? `${t('Size')}: ${z.size}` : null, t('What ONE portion takes')].filter(Boolean).join(' · ')}</T>
            <Card title={t('Ingredients')}>
              {(lines ?? []).map((l, k) => {
                const wrong = read.bad.includes(l.key);
                return (
                  <View key={l.key} style={[s.line, wrong && { borderBottomColor: color.bad }]}>
                    <View style={{ flex: 1 }}>
                      <Choose label={t('Ingredient {n}', { n: k + 1 })} value={l.item} onChange={(v) => set((x) => x.map((y) => (y.key === l.key ? { ...y, item: v } : y)))} options={opts} placeholder={t('Select ingredient')} />
                    </View>
                    <View style={{ width: 96 }}><Field label={t('For one portion')} value={l.qty} keyboardType="decimal-pad" placeholder="0.00" onChangeText={(v) => set((x) => x.map((y) => (y.key === l.key ? { ...y, qty: v } : y)))} /></View>
                    <Pressable onPress={() => set((x) => x.filter((y) => y.key !== l.key))} hitSlop={8} style={{ paddingBottom: 12 }} accessibilityRole="button" accessibilityLabel={t('Remove')}><Ionicons name="trash-outline" size={20} color={color.ink3} /></Pressable>
                  </View>
                );
              })}
              <Button small kind="plain" icon="add" label={t('Add ingredient')} onPress={() => set((x) => [...x, line()])} style={{ alignSelf: 'flex-start' }} />
              <T size="xs" muted>{t('Quantities are in the ingredient’s own stock unit: 0.15 of an item stocked by the kilogram means 150 grams.')}</T>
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
