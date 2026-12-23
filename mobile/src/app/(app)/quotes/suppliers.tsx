// "Item Suppliers" (the website's #/item-suppliers): who sells each item, and the WhatsApp number to ask each supplier
// for a price. Items without a supplier can be filled from past deliveries; the list can be shared as a sheet and
// filled in from an Excel or CSV file with the columns "Item code" and "Supplier".
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { ShareCsv } from '@/components/BooksUi';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Chips, Empty, Failed, os } from '@/components/OrdersUi';
import { ItemSuppliersSheet } from '@/components/QuotesUi';
import { SearchBox, Toggle } from '@/components/StockUi';
import { Button, Card, Loading, Note, Screen, SourceTag, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { csvOf } from '@/lib/books-core';
import { pickDocument } from '@/lib/pick-file';
import { filterSupItems, SUP_IMPORT_FIELDS, supImportRows, supRows, waText, type ItemSuppliers, type SupContact, type SupItem } from '@/lib/quotes-core';
import { bytesOf, detect, readSheets } from '@/lib/sheet-read';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

type Tab = 'items' | 'numbers';

export default function ItemSuppliersScreen() {
  const p = useLocalSearchParams<{ tab?: string }>();
  const { t, user } = useSession();
  const qc = useQueryClient();
  const mgr = user?.role === 'WAREHOUSE_MANAGER';
  const q = useQuery({ queryKey: ['item-suppliers'], queryFn: () => api<ItemSuppliers>('GET', '/api/item-suppliers') });
  const [tab, setTab] = useState<Tab>(p.tab === 'numbers' ? 'numbers' : 'items');
  const [search, setSearch] = useState('');
  const [onlyNone, setOnlyNone] = useState(false);
  const [edit, setEdit] = useState<SupItem | null>(null);
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const [busy, setBusy] = useState('');
  const d = q.data;
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['item-suppliers'] }); };
  const none = d ? d.items.filter((i) => !i.suppliers.length).length : 0;
  const noNum = d ? d.suppliers.filter((s) => s.items && !s.whatsapp).length : 0;
  const history = d ? d.items.filter((i) => !i.suppliers.length && i.last_bought_from).length : 0;

  const fromHistory = async () => {
    setBusy('hist');
    try { const r = await api<{ added: number }>('POST', '/api/item-suppliers/from-history', {}); refresh(); Alert.alert(t('{n} items now have a supplier', { n: r.added })); }
    catch (e) { Alert.alert(t('Not saved'), t((e as Error).message)); } finally { setBusy(''); }
  };
  const upload = async () => {
    setBusy('up');
    try {
      const f = await pickDocument(true);
      if (!f) return;
      const sh = readSheets(bytesOf(f.data), f.name).find((s) => s.rows.length);
      const m = sh && detect(sh.rows, SUP_IMPORT_FIELDS);
      if (!sh || !m || m.mapping.item_code === '' || m.mapping.supplier_name === '') throw new Error('The file needs the columns “Item code” and “Supplier”. Download the Excel first and fill it in.');
      const rows = supImportRows(sh.rows, m.header_row, m.mapping);
      if (!rows.length) throw new Error('No suppliers were filled in');
      const r = await api<{ added: number; problems: { row: number; item_code: string; error: string }[] }>('POST', '/api/item-suppliers/import', { rows });
      refresh();
      if (r.problems.length) Alert.alert(t('Some rows were skipped'), `${r.added} ${t('added.')}\n` + r.problems.slice(0, 20).map((x) => `${t('Row')} ${x.row} ${x.item_code}: ${t(x.error)}`).join('\n'));
      else Alert.alert(t('{n} suppliers added', { n: r.added }));
    } catch (e) { Alert.alert(t((e as Error).message)); } finally { setBusy(''); }
  };
  const numberSheet = (s: SupContact) => setSheet({
    title: s.supplier_name, ok: t('Save'), done: 'Saved',
    fields: [
      { name: 'wa', label: t('WhatsApp number'), placeholder: '05XXXXXXXX', value: s.whatsapp ? '+' + s.whatsapp : s.phone ?? '' },
      { name: 'cn', label: t('Contact person'), value: s.contact_name ?? '' },
    ],
    save: async (v) => { await api('PUT', '/api/supplier-contacts/' + s.id, { whatsapp: v.wa, contact_name: v.cn }); },
  });

  const s0 = search.trim().toLowerCase();
  const items = d ? filterSupItems(d.items, search, onlyNone) : [];
  const sups = d ? d.suppliers.filter((x) => !s0 || x.supplier_name.toLowerCase().includes(s0)) : [];
  const head = d ? (
    <View style={{ gap: space.md, marginBottom: space.sm }}>
      <T muted>{t('Who sells each item, and the WhatsApp number to ask for a price')}</T>
      <View style={os.row}>
        <ShareCsv name="item-suppliers" make={() => { const [h, ...r] = supRows(d.items); return csvOf(h as string[], r); }} />
        <Button small kind="plain" icon="cloud-upload-outline" label={t('Upload Excel')} busy={busy === 'up'} onPress={() => { void upload(); }} />
      </View>
      {none ? <Note tone="warn" action={history ? <Button small kind="plain" label={t('Fill {n} from past deliveries', { n: history })} busy={busy === 'hist'} onPress={() => { void fromHistory(); }} /> : undefined}>
        {t('{n} items have no supplier yet.', { n: none })}
      </Note> : null}
      {noNum ? <Note tone="warn">{t('Suppliers without a WhatsApp number:') + ' ' + noNum}</Note> : null}
      <Chips items={[['items', t('Items')], ['numbers', t('Supplier numbers')]] as [Tab, string][]} value={tab} onChange={setTab} />
      <SearchBox value={search} onChange={setSearch} placeholder={t(tab === 'items' ? 'Search item or supplier…' : 'Search supplier…')} />
      {tab === 'items' ? <Toggle on={onlyNone} onChange={setOnlyNone} label={t('Only items without a supplier')} tone={color.warn} /> : null}
    </View>
  ) : undefined;

  return (
    <Screen>
      <TopBar title={t('Item Suppliers')} icon="people" onBack={() => (router.canGoBack() ? router.back() : router.replace('/quotes'))} />
      {q.isPending ? <Loading /> : q.isError ? <Failed error={q.error} retry={() => { void q.refetch(); }} /> : tab === 'items' ? (
        <FlatList data={items} keyExtractor={(i) => String(i.id)} ListHeaderComponent={head} contentContainerStyle={[os.wrap, { paddingBottom: 60 }]}
          keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }} tintColor={color.accent} />}
          ListEmptyComponent={<Empty icon="people-outline" text={t('No items match.')} />}
          renderItem={({ item: i }) => (
            <Card style={{ marginBottom: space.sm }}>
              <View style={os.row}>
                <View style={{ flex: 1 }}>
                  <T weight="600">{i.item_code + ' ' + i.item_name}</T>
                  {i.item_name_ar ? <T size="xs" muted>{i.item_name_ar}</T> : null}
                </View>
                {!mgr ? <SourceTag code={i.source_code} /> : null}
              </View>
              {i.suppliers.length ? i.suppliers.map((x) => (
                <T key={x.supplier_id} size="sm">{x.supplier_name + (x.whatsapp ? '  ' + waText(x.whatsapp) : '')}{x.whatsapp ? null : <T size="sm" color={color.bad}>{'  ' + t('No WhatsApp number')}</T>}</T>
              )) : <T size="sm" muted>{i.last_bought_from ? t('Last bought from') + ' ' + i.last_bought_from : '—'}</T>}
              <Button small kind="plain" label={t(i.suppliers.length ? 'Edit' : 'Add supplier')} onPress={() => setEdit(i)} style={{ alignSelf: 'flex-start' }} />
            </Card>
          )} />
      ) : (
        <FlatList data={sups} keyExtractor={(x) => String(x.id)} ListHeaderComponent={head} contentContainerStyle={[os.wrap, { paddingBottom: 60 }]}
          keyboardShouldPersistTaps="handled" ListEmptyComponent={<Empty icon="people-outline" text={t('No suppliers yet.')} />}
          renderItem={({ item: x }) => (
            <Pressable accessibilityRole="button" onPress={() => numberSheet(x)} style={({ pressed }) => [st.row, pressed && { opacity: 0.6 }]}>
              <View style={{ flex: 1, gap: 2 }}>
                <T weight="700">{x.supplier_name}</T>
                {x.whatsapp ? <T size="sm" muted>{waText(x.whatsapp)}</T> : <T size="sm" color={color.bad}>{t('No WhatsApp number')}</T>}
                {x.contact_name ? <T size="xs" muted>{x.contact_name}</T> : null}
              </View>
              <T size="sm" muted>{t('{n} item(s)', { n: x.items })}</T>
            </Pressable>
          )} />
      )}
      <ItemSuppliersSheet item={edit} suppliers={d?.suppliers ?? []} onClose={() => setEdit(null)} saved={(nd) => { setEdit(null); qc.setQueryData(['item-suppliers'], nd); Alert.alert(t('Saved')); }} />
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(m) => { setSheet(null); refresh(); Alert.alert(t(m)); }} />
    </Screen>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, marginBottom: space.sm, backgroundColor: color.panel, borderRadius: 12, borderWidth: 1, borderColor: color.line },
});
