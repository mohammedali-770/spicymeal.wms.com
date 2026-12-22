// Transfer Prices & Food Cost, native (the website's #/food-cost): what branches are charged for each item, and what each
// factory product costs to make at the cost prices of the day chosen. Accounts and the CFO set new transfer prices.
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { ShareCsv } from '@/components/BooksUi';
import { DateTimeField } from '@/components/DateTimeField';
import { FinStockNav, PriceHistory } from '@/components/FinStockUi';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { useLeaveGuard } from '@/components/LeaveGuard';
import { ActionBar, Chips, Empty, Failed, ItemName, os } from '@/components/OrdersUi';
import { SearchBox } from '@/components/StockUi';
import { Button, Card, Field, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { csvOf, sarNum } from '@/lib/books-core';
import { filterItems, pctOrDash, readPrices, type FoodCost, type TpItem } from '@/lib/finstock-core';
import { fmtDate } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import { sar } from '@/lib/me-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

type Tab = 'food' | 'prices';
const SHOWN = 120;
export default function FoodCostScreen() {
  const p = useLocalSearchParams<{ date?: string; src?: string; q?: string; tab?: string }>();
  const { t, user } = useSession();
  const can = user?.role === 'ACCOUNTANT' || user?.role === 'CFO';
  const today = user?.today ?? riyadhToday();
  const [date, setDate] = useState(p.date || today);
  const [tab, setTab] = useState<Tab>(p.tab === 'prices' ? 'prices' : 'food');
  const [src, setSrc] = useState(p.src ?? '');
  const [q, setQ] = useState(p.q ?? '');
  const [typed, setTyped] = useState<Record<number, string>>({});
  const [open, setOpen] = useState<number | null>(null);
  const [more, setMore] = useState(false);
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const tp = useQuery({ queryKey: ['finstock', 'tp', date], placeholderData: keepPreviousData, queryFn: () => api<TpItem[]>('GET', `/api/transfer-prices?date=${date}`) });
  const fc = useQuery({ queryKey: ['finstock', 'fc', date], placeholderData: keepPreviousData, queryFn: () => api<FoodCost>('GET', `/api/food-cost?date=${date}`) });
  const reload = () => { void tp.refetch(); void fc.refetch(); };
  useFocusEffect(useCallback(() => { reload(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = filterItems(tp.data ?? [], { src, q });
  const food = (fc.data?.rows ?? []).filter((r) => r.lines.length || r.price_h != null);
  const { lines, bad } = readPrices(typed, 'price');
  const release = useLeaveGuard(can && lines.length > 0, 'Leave without saving?', 'The new transfer prices you typed are not saved.');
  const save = () => setSheet({
    title: t('Save {n} new transfer price(s)?', { n: lines.length }), ok: t('Save prices'), done: 'Transfer prices saved',
    intro: t('They apply from the start date. Earlier figures keep their old price.'),
    fields: [{ name: 'effective_from', label: t('New prices start on'), kind: 'date', value: today, required: true }, { name: 'note', label: t('Note (optional)'), kind: 'text', placeholder: t('e.g. Price list January 2027') }],
    save: async (v) => { await api('POST', '/api/transfer-prices', { effective_from: v.effective_from, note: v.note, lines }); release(); setTyped({}); },
  });
  const csv = () => (tab === 'food'
    ? csvOf([t('Code'), t('Product'), t('Recipe cost'), t('Transfer price'), t('Food cost %')], (fc.data?.rows ?? []).map((r) => [r.item_code, r.item_name, sarNum(r.recipe_cost_h), sarNum(r.price_h), r.food_cost_pct ?? '']))
    : csvOf([t('Code'), t('Item'), t('From'), t('Cost price'), t('Transfer price'), t('Since'), t('Margin %')], rows.map((i) => [i.item_code, i.item_name, t(i.source_code === 'FAC' ? 'Factory' : 'Warehouse'), sarNum(i.unit_cost_h), sarNum(i.price_h), i.price_from ?? '', i.margin_pct ?? ''])));
  const cur = tab === 'food' ? fc : tp;
  const editing = can && tab === 'prices';
  return (
    <Screen>
      <TopBar title={t('Transfer Prices & Food Cost')} icon="pricetags" onBack={() => (router.canGoBack() ? router.back() : router.replace('/books'))} />
      <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: editing ? 140 : space.xl }]} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={cur.isRefetching} onRefresh={reload} tintColor={color.accent} />}>
        <PageHead title={t('Transfer Prices & Food Cost')} sub={t('What branches are charged for each item, and what each factory product costs to make at today’s cost prices')} icon="pricetags" />
        <FinStockNav except="/books/food-cost" />
        <View style={[os.row, { flexWrap: 'wrap' }]}>
          <T size="sm" weight="500" color={color.ink2}>{t('On')}</T>
          <DateTimeField mode="date" label={t('On')} value={date} onChange={(v) => v && setDate(v)} />
          {cur.data ? <ShareCsv name={`${tab === 'food' ? 'food-cost' : 'transfer-prices'}-${date}`} make={csv} /> : null}
        </View>
        <Chips<Tab> items={[['food', t('Food cost of factory products')], ['prices', t('Transfer prices')]]} value={tab} onChange={setTab} />
        {cur.isPending ? <Loading /> : cur.isError ? <Failed error={cur.error} retry={() => { void cur.refetch(); }} /> : tab === 'food' ? <>
          {fc.data?.average_food_cost_pct != null ? <T weight="600">{`${t('Average')} ${pctOrDash(fc.data.average_food_cost_pct)}`}</T> : null}
          {fc.data?.without_recipe || fc.data?.without_price ? <Note tone="warn">{[fc.data.without_recipe ? t('{n} product(s) have no recipe.', { n: fc.data.without_recipe }) : '', fc.data.without_price ? t('{n} product(s) have no transfer price.', { n: fc.data.without_price }) : ''].filter(Boolean).join(' ')}</Note> : null}
          {food.length ? food.map((r) => (
            <Card key={r.id} bodyStyle={{ gap: 6 }}>
              <View style={os.line}>
                <ItemName name={r.item_name} ar={r.item_name_ar} code={r.item_code} />
                <View style={{ alignItems: 'flex-end' }}>
                  <T weight="700" color={r.food_cost_pct != null && r.food_cost_pct > 35 ? color.bad : undefined}>{pctOrDash(r.food_cost_pct)}</T>
                  <T size="xs" muted>{t('Food cost')}</T>
                </View>
              </View>
              {r.lines.length ? r.lines.map((l) => <T key={l.item_id} size="sm" muted>{`${l.quantity} × ${l.item_name} · ${l.cost_h == null ? t('no cost price') : sar(l.cost_h)}`}</T>) : <T size="sm" muted>{t('No recipe')}</T>}
              <View style={[os.row, { flexWrap: 'wrap' }]}>
                <T size="sm">{`${t('Recipe cost')}: ${r.recipe_cost_h == null ? '—' : sar(r.recipe_cost_h)}`}</T>
                <T size="sm">{`${t('Transfer price')}: ${r.price_h == null ? '—' : sar(r.price_h)}`}</T>
              </View>
            </Card>
          )) : <Empty icon="restaurant-outline" text={t('No factory product has a recipe or a transfer price yet.')} />}
          <T size="xs" muted>{t('Food cost = recipe cost ÷ transfer price. Recipe cost uses each ingredient’s cost price on the day chosen above.')}</T>
        </> : <>
          <Chips<string> items={[['', t('All')], ['WH', t('Warehouse')], ['FAC', t('Factory')]]} value={src} onChange={setSrc} />
          <SearchBox value={q} onChange={setQ} placeholder={t('Code or name')} />
          {rows.length ? <>
            {(more ? rows : rows.slice(0, SHOWN)).map((i) => (
              <Card key={i.id} bodyStyle={{ gap: 6 }}>
                <Pressable onPress={() => setOpen(open === i.id ? null : i.id)} style={os.line} accessibilityRole="button" accessibilityLabel={t('History')}>
                  <ItemName name={i.item_name} ar={i.item_name_ar} code={`${i.item_code} · ${t(i.source_code === 'FAC' ? 'Factory' : 'Warehouse')}`} />
                  <View style={{ alignItems: 'flex-end' }}>
                    {i.price_h == null ? <T muted>{t('not set')}</T> : <T weight="700">{sar(i.price_h)}</T>}
                    {i.price_from ? <T size="xs" muted>{`${t('Since')} ${fmtDate(i.price_from)}`}</T> : null}
                  </View>
                </Pressable>
                <View style={[os.row, { flexWrap: 'wrap' }]}>
                  <T size="sm" muted>{`${t('Cost price')}: ${i.unit_cost_h == null ? '—' : sar(i.unit_cost_h)}`}</T>
                  <T size="sm" color={i.margin_pct != null && i.margin_pct < 0 ? color.bad : color.ink3}>{`${t('Margin')}: ${pctOrDash(i.margin_pct)}`}</T>
                </View>
                {i.next_price_h != null ? <T size="sm" muted>{`→ ${sar(i.next_price_h)} ${t('from')} ${fmtDate(i.next_price_from ?? '')}`}</T> : null}
                {can ? <Field label={t('New price')} value={typed[i.id] ?? ''} placeholder="0.00" keyboardType="decimal-pad" onChangeText={(v) => setTyped((o) => ({ ...o, [i.id]: v }))} /> : null}
                {bad.includes(i.id) ? <T size="xs" color={color.bad}>{t('Use numbers like 12.50')}</T> : null}
                {open === i.id ? <PriceHistory path={`/api/transfer-prices/${i.id}`} /> : null}
              </Card>
            ))}
            {!more && rows.length > SHOWN ? <Button small kind="plain" label={t('Show all {n}', { n: rows.length })} onPress={() => setMore(true)} /> : null}
            <T size="xs" muted>{t('Tap an item to see its price history.')}</T>
          </> : <Empty icon="pricetags-outline" text={t('No items match.')} />}
        </>}
      </ScrollView>
      {editing ? (
        <ActionBar summary={<T size="sm" color={bad.length ? color.bad : color.ink2}>{bad.length ? t('Use numbers like 12.50') : t('{n} new price(s)', { n: lines.length })}</T>}>
          <View style={{ flex: 1 }}><Button icon="checkmark" label={t('Save new prices')} disabled={!!bad.length || !lines.length} onPress={save} /></View>
        </ActionBar>
      ) : null}
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); reload(); Alert.alert(t(msg)); }} />
    </Screen>
  );
}
