// Recipes, native (the website's #/recipes): what one unit of each factory product should take. The factory manager
// sets or edits a recipe; everyone who can see it can open its earlier versions in place.
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { Empty, Failed, ItemName, os } from '@/components/OrdersUi';
import { ProdNav } from '@/components/ProdUi';
import { SearchBox } from '@/components/StockUi';
import { Button, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { isFactoryMgr, recipeText, type RecipeVersion, type Recipes } from '@/lib/prod-core';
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

export default function RecipesScreen() {
  const { t, user } = useSession();
  const can = isFactoryMgr(user);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<number | null>(null);
  const r = useQuery({ queryKey: ['prod', 'recipes'], queryFn: () => api<Recipes>('GET', '/api/factory/recipes') });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const all = r.data?.products ?? [];
  const missing = all.filter((p) => !p.lines.length).length;
  const s = q.trim().toLowerCase();
  const rows = all.filter((p) => !s || `${p.item_code} ${p.item_name} ${p.item_name_ar ?? ''}`.toLowerCase().includes(s));
  return (
    <Screen>
      <TopBar title={t('Recipes')} icon="list" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Recipes')} sub={t('What one unit of each product should take — used to check every batch and to plan production')} icon="list" />
        <ProdNav except="/prod/recipes" />
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : <>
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
