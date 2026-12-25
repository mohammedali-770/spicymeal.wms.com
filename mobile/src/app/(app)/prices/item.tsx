// One till item of the price check: its price in every app, what it should be, and what to do about a difference.
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Failed, os } from '@/components/OrdersUi';
import { Badge, Button, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { parseSar } from '@/lib/books-core';
import { fmtDateTime } from '@/lib/format';
import { comparedPlaces, emptyPlaces, prcBadge, prcGap, prcName, prcTitle, seenCell, shouldBe, type PrcPlace, type PriceCheck } from '@/lib/prices-core';
import { useSession } from '@/lib/session';
import { sar } from '@/lib/stock-core';
import { color } from '@/lib/theme';

export default function PriceItem() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, lang, user } = useSession();
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const [busy, setBusy] = useState('');
  const r = useQuery({ queryKey: ['price-check'], queryFn: () => api<PriceCheck>('GET', '/api/price-check') });
  const x = r.data?.rows.find((i) => i.id === id);
  const run = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key);
    try { await fn(); await r.refetch(); } catch (e) { Alert.alert(t('Not saved'), t((e as Error).message)); } finally { setBusy(''); }
  };
  const about = (p: PrcPlace) => `${prcName(p, lang)}: ${prcTitle(x!, lang)}`;
  const purpose = (p: PrcPlace) => setSheet({ title: t('Mark as on purpose'), ok: t('Mark as on purpose'), done: 'Marked as on purpose',
    intro: `${about(p)}. ${t('A different price is shown again when the till’s price or the other price changes. “Not sold there” is shown again when the item appears there with another price.')}`,
    fields: [{ name: 'reason', label: t('Reason'), kind: 'long', required: true, max: 300 }],
    save: async (v) => { await api('POST', '/api/price-check/marks', { items: [seenCell(x!, p.key)], reason: v.reason }); } });
  const price = (p: PrcPlace) => { const was = x!.cells[p.key]?.price_h; setSheet({ title: t('Price in the app (SAR, with VAT)'), ok: t('Save'), done: 'Prices saved', intro: about(p),
    fields: [{ name: 'price', label: t('Price in the app (SAR, with VAT)'), kind: 'decimal', value: was == null ? '' : (was / 100).toFixed(2), placeholder: t('Empty: not sold there') }],
    save: async (v) => { const h = parseSar(v.price ?? ''); await api('PUT', `/api/price-check/places/${p.id}/price`, { id, price: h == null ? '' : Number.isNaN(h) ? v.price : (h / 100).toFixed(2) }); } }); };
  const notSame = (p: PrcPlace) => Alert.alert(t('Not the same item?'), `${prcName(p, lang)}: ${prcName(x!.cells[p.key], lang)}\n\n${t('It moves to the list of items not found on the till, and is not compared with this till item any more.')}`, [
    { text: t('Cancel'), style: 'cancel' },
    { text: t('Not the same item'), onPress: () => { void run(`n${p.key}`, () => api('POST', '/api/price-check/matches', { place: p.key, other_key: x!.cells[p.key].key, id: null })); } },
  ]);
  const line = (label: string, value: string, tone?: string) => <View style={os.row}><T size="sm" muted style={{ flex: 1 }}>{label}</T><T weight="600" color={tone}>{value}</T></View>;

  return (
    <Screen>
      <TopBar title={t('Price Check')} icon="pricetag" onBack={() => (router.canGoBack() ? router.back() : router.replace('/prices'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : !x ? <Note tone="warn">{t('This item is no longer on the till.')}</Note> : <>
          <PageHead title={prcTitle(x, lang)} sub={`${t('Price on the till')}: ${sar(x.price_h)}`} icon="pricetag" />
          {comparedPlaces(r.data!).map((p) => { const c = x.cells[p.key], [label, tone] = prcBadge(c), there = prcTitle(c, lang); return (
            <Card key={p.key} title={prcName(p, lang)} right={<Badge label={t(label)} tone={tone} />}>
              {line(t('Price there'), c.price_h == null || c.hidden ? '—' : sar(c.price_h))}
              {line(t('Should be'), sar(c.expected_h))}
              {c.state === 'DIFF' ? line(t('Difference'), prcGap(c), c.note ? undefined : color.bad) : null}
              {c.key && there ? <T size="sm" muted>{`${t('Its name there')}: ${there}`}</T> : null}
              {c.note ? <T size="sm">{`${t('Reason')}: ${c.note.reason} (${[c.note.by_name, fmtDateTime(c.note.at)].filter(Boolean).join(' · ')})`}</T> : null}
              {p.key === 'APP' && c.state === 'DIFF' && user?.role === 'ADMIN' ? <T size="sm" muted>{t('To change the app’s price, open App Menu on the website.')}</T> : null}
              <View style={[os.row, { flexWrap: 'wrap' }]}>
                {p.key !== 'APP' ? <Button small kind="plain" label={t('Type the price')} onPress={() => price(p)} /> : null}
                {c.note ? <Button small kind="plain" label={t('Look at it again')} busy={busy === `e${p.key}`} onPress={() => { void run(`e${p.key}`, () => api('DELETE', `/api/price-check/marks/${c.note!.id}`)); }} />
                  : c.state !== 'SAME' ? <Button small kind="plain" label={t('Mark as on purpose')} onPress={() => purpose(p)} /> : null}
                {c.key && !c.hidden && !c.typed ? <Button small kind="plain" label={t('Not the same item')} busy={busy === `n${p.key}`} onPress={() => notSame(p)} /> : null}
              </View>
            </Card>); })}
          {emptyPlaces(r.data!).map((p) => (
            <Card key={p.key} title={prcName(p, lang)} right={<Badge label={t('No price list yet')} tone="plain" />}>
              {line(t('Should be'), sar(shouldBe(x, p)))}
              <T size="sm" muted>{t('After the first price, every item without a price there counts as not sold there.')}</T>
              <View style={os.row}><Button small kind="plain" label={t('Type the price')} onPress={() => price(p)} /></View>
            </Card>))}
        </>}
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void r.refetch(); Alert.alert(t(msg)); }} />
    </Screen>
  );
}
