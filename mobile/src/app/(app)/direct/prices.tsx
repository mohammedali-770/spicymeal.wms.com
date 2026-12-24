// "Selling Prices" (the website's #/selling-prices): what customers pay for goods sold from the warehouse or factory.
// Only the CFO sets them; accounts and the administrator read them.
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { ShareCsv } from '@/components/BooksUi';
import { PriceHistory } from '@/components/FinStockUi';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { useLeaveGuard } from '@/components/LeaveGuard';
import { ActionBar, Chips, Empty, Failed, ItemName, os } from '@/components/OrdersUi';
import { SearchBox } from '@/components/StockUi';
import { Button, Card, Field, Loading, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { csvOf, sarNum } from '@/lib/books-core';
import type { SellItem } from '@/lib/directsales-core';
import { filterItems, pctOrDash, readPrices } from '@/lib/finstock-core';
import { fmtDate } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import { sar } from '@/lib/me-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

const SHOWN = 120;
export default function SellingPrices() {
  const p = useLocalSearchParams<{ src?: string; q?: string }>();
  const { t, user } = useSession();
  const can = user?.role === 'CFO', today = user?.today ?? riyadhToday();
  const [src, setSrc] = useState(p.src ?? '');
  const [q, setQ] = useState(p.q ?? '');
  const [typed, setTyped] = useState<Record<number, string>>({});
  const [open, setOpen] = useState<number | null>(null);
  const [more, setMore] = useState(false);
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const r = useQuery({ queryKey: ['direct', 'prices'], queryFn: () => api<SellItem[]>('GET', '/api/selling-prices') });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = filterItems(r.data ?? [], { src, q });
  const { lines, bad } = readPrices(typed, 'price');
  const release = useLeaveGuard(can && lines.length > 0, 'Leave without saving?', 'The new selling prices you typed are not saved.');
  const save = () => setSheet({
    title: t('Save new prices'), ok: t('Save prices'), done: 'Selling prices saved', intro: t('{n} new price(s)', { n: lines.length }),
    fields: [{ name: 'effective_from', label: t('New prices start on'), kind: 'date', value: today, min: today, required: true }, { name: 'note', label: t('Note (optional)') }],
    save: async (v) => { await api('POST', '/api/selling-prices', { effective_from: v.effective_from, note: v.note, lines }); release(); setTyped({}); },
  });
  const csv = () => csvOf([t('Code'), t('Item'), t('From'), t('Cost price'), t('Selling price'), t('Since'), t('Margin %')],
    rows.map((i) => [i.item_code, i.item_name, t(i.source_code === 'FAC' ? 'Factory' : 'Warehouse'), sarNum(i.unit_cost_h), sarNum(i.price_h), i.price_from ?? '', i.margin_pct ?? '']));
  return (
    <Screen>
      <TopBar title={t('Selling Prices')} icon="pricetags" onBack={() => (router.canGoBack() ? router.back() : router.replace('/direct'))} />
      <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: can ? 140 : space.xl }]} keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <T muted>{t('What customers pay for goods sold from the warehouse or factory, before VAT. Only the CFO sets them.')}</T>
        <Chips<string> items={[['', t('All')], ['WH', t('Warehouse')], ['FAC', t('Factory')]]} value={src} onChange={setSrc} />
        <SearchBox value={q} onChange={setQ} placeholder={t('Code or name')} />
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : rows.length ? <>
          <ShareCsv name={`selling-prices-${today}`} make={csv} />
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
              {open === i.id ? <PriceHistory path={`/api/selling-prices/${i.id}`} /> : null}
            </Card>
          ))}
          {!more && rows.length > SHOWN ? <Button small kind="plain" label={t('Show all {n}', { n: rows.length })} onPress={() => setMore(true)} /> : null}
          <T size="xs" muted>{t('Tap an item to see its price history.')}</T>
        </> : <Empty icon="pricetags-outline" text={t('No items match.')} />}
      </ScrollView>
      {can ? (
        <ActionBar summary={<T size="sm" color={bad.length ? color.bad : color.ink2}>{bad.length ? t('Use numbers like 12.50') : t('{n} new price(s)', { n: lines.length })}</T>}>
          <View style={{ flex: 1 }}><Button icon="checkmark" label={t('Save new prices')} disabled={!!bad.length || !lines.length} onPress={save} /></View>
        </ActionBar>
      ) : null}
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void r.refetch(); Alert.alert(t(msg)); }} />
    </Screen>
  );
}
