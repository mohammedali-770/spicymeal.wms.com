// Stock Value, native (the website's #/stock-value): the quantity on hand at the end of a day × the cost price, for the
// warehouse and the factory, by category and item. An item with stock and no cost price counts as 0.
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { AmtRow, ShareCsv } from '@/components/BooksUi';
import { DateTimeField } from '@/components/DateTimeField';
import { FinStockNav } from '@/components/FinStockUi';
import { Chips, Empty, Failed, ItemName, os } from '@/components/OrdersUi';
import { SearchBox, Stat, Stats, Toggle } from '@/components/StockUi';
import { Button, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { csvOf, sarNum } from '@/lib/books-core';
import { filterItems, type StockValue } from '@/lib/finstock-core';
import { fmtDate } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import { sar } from '@/lib/me-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

const SHOWN = 150;
export default function StockValueScreen() {
  const p = useLocalSearchParams<{ date?: string; src?: string }>();
  const { t, user } = useSession();
  const today = user?.today ?? riyadhToday();
  const [date, setDate] = useState(p.date || today);
  const [src, setSrc] = useState(p.src ?? '');
  const [all, setAll] = useState(false);
  const [q, setQ] = useState('');
  const [more, setMore] = useState(false);
  const r = useQuery({ queryKey: ['finstock', 'value', date], placeholderData: keepPreviousData, queryFn: () => api<StockValue>('GET', `/api/finance/stock-value?date=${date}`) });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const d = r.data;
  const srcName = (code: string) => t(code === 'FAC' ? 'Factory' : 'Warehouse');
  const rows = d ? filterItems(d.items, { src, q }).filter((i) => all || i.quantity !== 0).sort((a, b) => b.value_h - a.value_h) : [];
  const total = rows.reduce((s, i) => s + i.value_h, 0);
  const csv = () => csvOf([t('Code'), t('Item'), t('From'), t('Category'), t('Unit'), t('Quantity'), t('Unit cost'), t('Value')],
    rows.map((i) => [i.item_code, i.item_name, srcName(i.source_code), i.category ?? '', i.unit ?? '', i.quantity, sarNum(i.unit_cost_h), sarNum(i.value_h)]));
  return (
    <Screen>
      <TopBar title={t('Stock Value')} icon="cube" onBack={() => (router.canGoBack() ? router.back() : router.replace('/books'))} />
      <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Stock Value')} sub={t('Quantity on hand at end of {date} × cost price', { date: fmtDate(date) })} icon="cube" />
        <FinStockNav except="/books/stock-value" />
        <View style={[os.row, { flexWrap: 'wrap' }]}>
          <T size="sm" weight="500" color={color.ink2}>{t('On date')}</T>
          <DateTimeField mode="date" label={t('On date')} value={date} onChange={(v) => v && v <= today && setDate(v)} />
          {rows.length ? <ShareCsv name={`stock-value-${date}`} make={csv} /> : null}
        </View>
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : d ? <>
          {d.missing_costs ? <Note tone="warn" action={<Button small kind="plain" label={t('Set item costs')} onPress={() => router.push({ pathname: '/books/costs', params: { missing: '1' } })} />}>
            {t('{n} item(s) with stock have no cost price — they are valued at 0.', { n: d.missing_costs })}</Note> : null}
          <Stats>
            <Stat value={sar(d.total_value_h)} label={t('Total stock value')} />
            {d.by_source.map((s) => <Stat key={s.source_code} value={sar(s.value_h)} label={srcName(s.source_code)} />)}
          </Stats>
          {d.by_source.map((s) => {
            const cats = Object.entries(s.categories).filter(([, v]) => v).sort((a, b) => b[1] - a[1]);
            return cats.length ? (
              <Card key={s.source_code} title={srcName(s.source_code)} right={<T weight="700">{sar(s.value_h)}</T>} bodyStyle={{ gap: 2 }}>
                {cats.map(([c, v]) => <AmtRow key={c} label={c} values={[v]} />)}
              </Card>
            ) : null;
          })}
          <Chips<string> items={[['', t('All')], ['WH', t('Warehouse')], ['FAC', t('Factory')]]} value={src} onChange={setSrc} />
          <SearchBox value={q} onChange={setQ} placeholder={t('Code or name')} />
          <Toggle on={all} onChange={setAll} label={t('Include zero stock')} />
          {rows.length ? <Card title={`${t('Items listed')}: ${rows.length}`} right={<T weight="700">{sar(total)}</T>} bodyStyle={{ gap: 2 }}>
            {(more ? rows : rows.slice(0, SHOWN)).map((i) => (
              <View key={i.id} style={os.line}>
                <ItemName name={i.item_name} ar={i.item_name_ar} code={`${i.item_code} · ${srcName(i.source_code)}`} strong={false} />
                <View style={{ alignItems: 'flex-end' }}>
                  <T weight="600">{sar(i.value_h)}</T>
                  <T size="xs" color={i.quantity < 0 || i.unit_cost_h == null ? color.bad : color.ink3}>{`${i.quantity} × ${i.unit_cost_h == null ? t('no cost') : sar(i.unit_cost_h)}`}</T>
                </View>
              </View>
            ))}
            {!more && rows.length > SHOWN ? <Button small kind="plain" label={t('Show all {n}', { n: rows.length })} onPress={() => setMore(true)} /> : null}
          </Card> : <Empty icon="cube-outline" text={t('No stock.')} />}
        </> : null}
      </ScrollView>
    </Screen>
  );
}
