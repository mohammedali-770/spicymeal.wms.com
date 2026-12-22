// Item Costs, native (the website's #/costs): the standard cost price of each item. Accounts type new prices and save
// them from a start date (history is kept); accounts and the CFO switch average cost on or off.
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { FinStockNav, PriceHistory } from '@/components/FinStockUi';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { useLeaveGuard } from '@/components/LeaveGuard';
import { ActionBar, Chips, Empty, Failed, ItemName, os } from '@/components/OrdersUi';
import { SearchBox, Toggle } from '@/components/StockUi';
import { Badge, Button, Card, Field, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fillBlanks, filterItems, offCost, readPrices, type CostItem } from '@/lib/finstock-core';
import { fmtDate } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import { sar } from '@/lib/me-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

const SHOWN = 120;
export default function ItemCostsScreen() {
  const p = useLocalSearchParams<{ missing?: string; src?: string; q?: string }>();
  const { t, user } = useSession();
  const acc = user?.role === 'ACCOUNTANT', cfo = user?.role === 'CFO';
  const today = user?.today ?? riyadhToday();
  const [src, setSrc] = useState(p.src ?? '');
  const [q, setQ] = useState(p.q ?? '');
  const [missing, setMissing] = useState(p.missing === '1');
  const [typed, setTyped] = useState<Record<number, string>>({});
  const [open, setOpen] = useState<number | null>(null);
  const [more, setMore] = useState(false);
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const r = useQuery({ queryKey: ['finstock', 'costs'], queryFn: () => api<CostItem[]>('GET', '/api/finance/costs') });
  const avg = useQuery({ queryKey: ['finstock', 'avg'], queryFn: () => api<{ auto_average: boolean }>('GET', '/api/costing/settings') });
  useFocusEffect(useCallback(() => { void r.refetch(); void avg.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const list = r.data ?? [];
  const rows = filterItems(list, { src, q }).filter((i) => !missing || i.unit_cost_h == null);
  const without = list.filter((i) => i.unit_cost_h == null).length;
  const { lines, bad } = readPrices(typed, 'unit_cost');
  const release = useLeaveGuard(acc && lines.length > 0, 'Leave without saving?', 'The new cost prices you typed are not saved.');
  const save = () => setSheet({
    title: t('Save {n} new cost price(s)?', { n: lines.length }), ok: t('Save costs'), done: 'Cost prices saved',
    intro: t('They apply to orders and stock from the start date. Earlier figures keep their old cost.'),
    fields: [{ name: 'effective_from', label: t('New prices start on'), kind: 'date', value: today, required: true }, { name: 'note', label: t('Note (optional)'), kind: 'text', placeholder: t('e.g. Supplier price list Sept 2026') }],
    save: async (v) => { await api('POST', '/api/finance/costs', { effective_from: v.effective_from, note: v.note, lines }); release(); setTyped({}); },
  });
  const switchAvg = () => {
    const on = !avg.data?.auto_average;
    setSheet({
      title: t(on ? 'Switch average cost on?' : 'Switch average cost off?'), ok: t(on ? 'Switch on' : 'Switch off'), done: on ? 'Average cost is on' : 'Average cost is off', fields: [],
      intro: t(on ? 'From now on, priced deliveries and batches set cost prices by themselves. You can still set a price by hand.' : 'Cost prices will be set by hand only.'),
      save: async () => { await api('PUT', '/api/costing/settings', { auto_average: on }); void avg.refetch(); },
    });
  };
  const fill = () => { const f = fillBlanks(rows, typed); setTyped(f.typed); Alert.alert(t(f.n ? '{n} price(s) filled — review, then save' : 'No purchase prices to copy', { n: f.n })); };
  return (
    <Screen>
      <TopBar title={t('Item Costs')} icon="pricetag" onBack={() => (router.canGoBack() ? router.back() : router.replace('/books'))} />
      <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: acc ? 140 : space.xl }]} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Item Costs')} sub={t('Standard cost price per unit (SAR). A new price applies from its start date — history is kept.')} icon="pricetag" />
        <FinStockNav except="/books/costs" />
        {avg.data ? <Card title={t('Average cost')} right={<Badge label={t(avg.data.auto_average ? 'Turned on' : 'Turned off')} tone={avg.data.auto_average ? 'ok' : 'plain'} />} bodyStyle={{ gap: 6, alignItems: 'flex-start' }}>
          <T size="sm" muted>{t('When on, every priced supplier delivery (and every batch that makes one product) sets the item\'s cost price to the average of what was on the shelf and what came in, from the delivery\'s date. Earlier figures never change.')}</T>
          {acc || cfo ? <Button small kind="plain" label={t(avg.data.auto_average ? 'Switch off' : 'Switch on')} onPress={switchAvg} /> : null}
        </Card> : null}
        <Chips<string> items={[['', t('All')], ['WH', t('Warehouse')], ['FAC', t('Factory')]]} value={src} onChange={setSrc} />
        <SearchBox value={q} onChange={setQ} placeholder={t('Code or name')} />
        <View style={[os.row, { flexWrap: 'wrap' }]}>
          <Toggle on={missing} onChange={setMissing} label={`${t('Only items without a cost')} (${without})`} />
          {acc ? <Button small kind="plain" icon="copy-outline" label={t('Fill blanks with last purchase price')} onPress={fill} /> : null}
        </View>
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : rows.length ? <>
          {(more ? rows : rows.slice(0, SHOWN)).map((i) => (
            <Card key={i.id} bodyStyle={{ gap: 6 }}>
              <Pressable onPress={() => setOpen(open === i.id ? null : i.id)} style={os.line} accessibilityRole="button" accessibilityLabel={t('History')}>
                <ItemName name={i.item_name} ar={i.item_name_ar} code={`${i.item_code} · ${t(i.source_code === 'FAC' ? 'Factory' : 'Warehouse')}${i.unit ? ` · ${i.unit}` : ''}`} />
                <View style={{ alignItems: 'flex-end' }}>
                  {i.unit_cost_h == null ? <T weight="700" color={color.bad}>{t('not set')}</T> : <T weight="700">{sar(i.unit_cost_h)}</T>}
                  {i.cost_from ? <T size="xs" muted>{`${t('Since')} ${fmtDate(i.cost_from)}`}</T> : null}
                </View>
              </Pressable>
              {i.next_cost_h != null ? <T size="sm" muted>{`→ ${sar(i.next_cost_h)} ${t('from')} ${fmtDate(i.next_cost_from ?? '')}`}</T> : null}
              {i.last_purchase_h != null ? <View style={[os.row, { flexWrap: 'wrap' }]}>
                <T size="sm" muted>{`${t('Last purchase')}: ${sar(i.last_purchase_h)}`}</T>
                {offCost(i) ? <Badge label={t('Differs from the cost price by more than 5%')} tone="warn" /> : null}
              </View> : null}
              {acc ? <Field label={t('New cost')} value={typed[i.id] ?? ''} placeholder="0.00" keyboardType="decimal-pad" onChangeText={(v) => setTyped((o) => ({ ...o, [i.id]: v }))} /> : null}
              {bad.includes(i.id) ? <T size="xs" color={color.bad}>{t('Use numbers like 12.50')}</T> : null}
              {open === i.id ? <PriceHistory path={`/api/finance/costs/${i.id}`} /> : null}
            </Card>
          ))}
          {!more && rows.length > SHOWN ? <Button small kind="plain" label={t('Show all {n}', { n: rows.length })} onPress={() => setMore(true)} /> : null}
          <T size="xs" muted>{t('Tap an item to see its price history.')}</T>
        </> : <Empty icon="pricetag-outline" text={t('No items match.')} />}
      </ScrollView>
      {acc ? (
        <ActionBar summary={<T size="sm" color={bad.length ? color.bad : color.ink2}>{bad.length ? t('Use numbers like 12.50') : t('{n} new price(s)', { n: lines.length })}</T>}>
          <View style={{ flex: 1 }}><Button icon="checkmark" label={t('Save new costs')} disabled={!!bad.length || !lines.length} onPress={save} /></View>
        </ActionBar>
      ) : null}
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void r.refetch(); Alert.alert(t(msg)); }} />
    </Screen>
  );
}
