// Recipes, native (the website's #/recipes): what one unit of each factory product should take. The factory manager
// sets or edits a recipe; everyone who can see it can open its earlier versions in place.
// The second tab, "Menu items" (#/recipes?tab=menu): what one portion of each menu item and size takes from stock.
// The administrator and the CFO type those; the others read them.
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { Chips, Empty, Failed, ItemName, os } from '@/components/OrdersUi';
import { ProdNav } from '@/components/ProdUi';
import { SearchBox, Toggle } from '@/components/StockUi';
import { Button, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { sar } from '@/lib/me-core';
import { isFactoryMgr, menuRecipeText, menuRows, recipeText, type MenuRecipeVersion, type MenuRecipes, type MenuRow, type RecipeVersion, type Recipes } from '@/lib/prod-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

function Versions({ id }: { id: number }) {
  const { t } = useSession();
  const v = useQuery({ queryKey: ['prod', 'versions', id], queryFn: () => api<RecipeVersion[]>('GET', `/api/factory/recipes/${id}/versions`) });
  if (v.isPending) return <Loading />;
  if (v.isError) return <T size="sm" color={color.bad}>{t(v.error.message)}</T>;
  return (
    <View style={{ gap: space.xs, alignSelf: 'stretch', paddingTop: space.xs, borderTopWidth: 1, borderColor: color.line }}>
      {v.data.map((x) => (
        <View key={x.version} style={{ gap: 1 }}>
          <T size="sm" weight="700">{`${t('Version')} ${x.version}`}</T>
          <T size="sm">{x.lines.length ? recipeText(x.lines) : t('No recipe')}</T>
          <T size="xs" muted>{x.created_at ? `${x.created_by_name ?? ''} · ${fmtDate(x.created_at.slice(0, 10))} ${x.created_at.slice(11, 16)}` : t('Before versions were kept')}</T>
        </View>
      ))}
    </View>
  );
}

function MenuVersions({ row }: { row: MenuRow }) {
  const { t } = useSession();
  const v = useQuery({ queryKey: ['prod', 'menu-versions', row.key], queryFn: () => api<MenuRecipeVersion[]>('GET', `/api/menu-recipes/${encodeURIComponent(row.item.menu_item_id)}/versions?size=${encodeURIComponent(row.size.size_key)}`) });
  if (v.isPending) return <Loading />;
  if (v.isError) return <T size="sm" color={color.bad}>{t(v.error.message)}</T>;
  return (
    <View style={{ gap: space.xs, alignSelf: 'stretch', paddingTop: space.xs, borderTopWidth: 1, borderColor: color.line }}>
      {v.data.map((x) => (
        <View key={x.version} style={{ gap: 1 }}>
          <T size="sm" weight="700">{`${t('Version')} ${x.version}`}</T>
          <T size="sm">{x.lines.length ? menuRecipeText(x.lines) : t('No recipe')}</T>
          <T size="xs" muted>{x.created_at ? `${x.created_by_name ?? ''} · ${fmtDate(x.created_at.slice(0, 10))} ${x.created_at.slice(11, 16)}` : ''}</T>
        </View>
      ))}
    </View>
  );
}

// The "Menu items" tab: one card per menu item and size.
function MenuTab({ r }: { r: UseQueryResult<MenuRecipes> }) {
  const { t, lang } = useSession();
  const [q, setQ] = useState('');
  const [onlyNone, setOnlyNone] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  if (r.isPending) return <Loading />;
  if (r.isError) return <Failed error={r.error} retry={() => { void r.refetch(); }} />;
  const d = r.data;
  const rows = menuRows(d, q, onlyNone);
  return (
    <>
      {d.without_recipe ? <Note tone="warn">{t('{n} menu item(s) or size(s) without a recipe. The stock a branch should have used, and the cost of a menu item, can only be worked out for menu items with a recipe.', { n: d.without_recipe })}</Note> : null}
      <SearchBox value={q} onChange={setQ} placeholder={t('Search menu item or ingredient…')} />
      <Toggle on={onlyNone} onChange={setOnlyNone} label={t('Only menu items without a recipe')} tone={color.warn} />
      {rows.length ? rows.map((x) => {
        const { item: m, size: z } = x;
        const cat = (lang === 'ar' && m.category_ar) || m.category_en || m.category_ar;
        return (
          <Card key={x.key} bodyStyle={{ gap: 6, alignItems: 'flex-start' }}>
            <ItemName name={m.name_en || m.name_ar || m.menu_item_id} ar={m.name_en ? m.name_ar : null} />
            <T size="xs" muted>{[cat, z.size ? `${t('Size')}: ${z.size}` : null, z.price_h != null ? `${t('Price SAR')}: ${sar(z.price_h)}` : null].filter(Boolean).join(' · ')}</T>
            {z.lines.length ? <T size="sm">{`${t('One portion takes')}: ${menuRecipeText(z.lines)}`}</T> : <T size="sm" weight="600" color={color.bad}>{t('No recipe yet')}</T>}
            <View style={[os.row, { flexWrap: 'wrap' }]}>
              {d.can_edit ? <Button small icon="create-outline" label={t(z.lines.length ? 'Edit' : 'Set recipe')} onPress={() => router.push({ pathname: '/prod/menu-recipe', params: { item: m.menu_item_id, size: z.size_key } })} /> : null}
              {z.version ? <Button small kind="plain" icon="time-outline" label={`${t('Version')} ${z.version}`} onPress={() => setOpen(open === x.key ? null : x.key)} /> : null}
            </View>
            {open === x.key ? <MenuVersions row={x} /> : null}
          </Card>
        );
      }) : <Empty icon="list-outline" text={t(d.items.length ? 'No menu items found.' : 'No menu items yet. They arrive with the till’s menu.')} />}
      <T size="xs" muted>{t('Example: if a meal takes 150 grams of chicken and chicken is stocked by the kilogram, its recipe is 0.15 × Chicken. Quantities are in the ingredient’s own stock unit. Prices include VAT. Every saved recipe is kept as a version.')}</T>
    </>
  );
}

type Tab = 'products' | 'menu';

export default function RecipesScreen() {
  const p = useLocalSearchParams<{ tab?: string }>();
  const { t, user } = useSession();
  const can = isFactoryMgr(user);
  const [tab, setTab] = useState<Tab>(p.tab === 'menu' ? 'menu' : 'products');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<number | null>(null);
  const r = useQuery({ queryKey: ['prod', 'recipes'], queryFn: () => api<Recipes>('GET', '/api/factory/recipes') });
  // the menu recipes are read only once their tab is opened; pulling down refreshes the tab on screen
  const mr = useQuery({ queryKey: ['prod', 'menu-recipes'], queryFn: () => api<MenuRecipes>('GET', '/api/menu-recipes'), enabled: tab === 'menu' });
  const shown = tab === 'menu' ? mr : r;
  const onTab = useRef(tab);
  onTab.current = tab;
  useFocusEffect(useCallback(() => { void r.refetch(); if (onTab.current === 'menu') void mr.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const all = r.data?.products ?? [];
  const missing = all.filter((p) => !p.lines.length).length;
  const s = q.trim().toLowerCase();
  const rows = all.filter((p) => !s || `${p.item_code} ${p.item_name} ${p.item_name_ar ?? ''}`.toLowerCase().includes(s));
  return (
    <Screen>
      <TopBar title={t('Recipes')} icon="list" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={shown.isRefetching} onRefresh={() => { void shown.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Recipes')} sub={t(tab === 'menu' ? 'What one portion of each menu item takes from stock' : 'What one unit of each product should take — used to check every batch and to plan production')} icon="list" />
        <ProdNav except="/prod/recipes" />
        <Chips items={[['products', t('Factory products')], ['menu', t('Menu items')]] as [Tab, string][]} value={tab} onChange={setTab} />
        {tab === 'menu' ? <MenuTab r={mr} /> : r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : <>
          {missing ? <Note tone="warn">{t('{n} product(s) without a recipe. Batches of those products cannot be checked, and the production plan cannot work out their raw material.', { n: missing })}</Note> : null}
          <SearchBox value={q} onChange={setQ} placeholder={t('Search by code or name')} />
          {rows.length ? rows.map((p) => (
            <Card key={p.id} bodyStyle={{ gap: 6, alignItems: 'flex-start' }}>
              <ItemName name={p.item_name} ar={p.item_name_ar} code={p.item_code} />
              {p.lines.length ? <T size="sm">{`${t('One unit takes')}: ${recipeText(p.lines)}`}</T> : <T size="sm" weight="600" color={color.bad}>{t('No recipe yet')}</T>}
              <View style={[os.row, { flexWrap: 'wrap' }]}>
                {can ? <Button small icon="create-outline" label={t(p.lines.length ? 'Edit' : 'Set recipe')} onPress={() => router.push({ pathname: '/prod/recipe/[id]', params: { id: String(p.id) } })} /> : null}
                {p.version ? <Button small kind="plain" icon="time-outline" label={`${t('Version')} ${p.version}`} onPress={() => setOpen(open === p.id ? null : p.id)} /> : null}
              </View>
              {open === p.id ? <Versions id={p.id} /> : null}
            </Card>
          )) : <Empty icon="list-outline" text={t('No products found.')} />}
          <T size="xs" muted>{t('Example: if one chicken makes 4 bags of nuggets, the nuggets recipe is 0.25 × Whole chicken. Every saved recipe is kept as a version: each batch is checked against the version in force when it was recorded.')}</T>
        </>}
      </ScrollView>
    </Screen>
  );
}
