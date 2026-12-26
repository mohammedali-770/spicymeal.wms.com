// Price check, native (the website's #/price-check): the till's prices beside the Spicy Meal App's and the delivery apps',
// what differs, and what is sold there but not on the till. Delivery apps and their price files are set up on the website.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Chips, Empty, Failed, os } from '@/components/OrdersUi';
import { SearchBox, Stat, Stats } from '@/components/StockUi';
import { Badge, Button, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { appProblem, comparedPlaces, emptyPlaces, emptyText, freeTillItems, PRC_SHOW, prcBadge, prcGap, prcName, prcSize, prcTitle, pricesShown, toLookAt, type PrcExtra, type PrcShow, type PriceCheck } from '@/lib/prices-core';
import { useSession } from '@/lib/session';
import { sar } from '@/lib/stock-core';
import { color } from '@/lib/theme';

export default function PriceCheckScreen() {
  const { t, lang } = useSession();
  const [q, setQ] = useState('');
  const [place, setPlace] = useState('');
  const [show, setShow] = useState<PrcShow>('look');
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const [busy, setBusy] = useState('');
  const r = useQuery({ queryKey: ['price-check'], queryFn: () => api<PriceCheck>('GET', '/api/price-check') });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const d = r.data;
  const places = d ? comparedPlaces(d) : [], cols = d ? comparedPlaces(d, place) : [];
  const list = d ? pricesShown(d, { q, place, show }) : { rows: [], extras: [] };
  const app = d?.places.find((p) => p.key === 'APP');
  const noList = d ? emptyPlaces(d) : [];
  const placeName = (k: string) => prcName(d?.places.find((p) => p.key === k) ?? {}, lang);

  const match = async (x: PrcExtra, id: string | null) => { await api('POST', '/api/price-check/matches', { place: x.place, other_key: x.key, id }); };
  const yes = async (x: PrcExtra) => {
    setBusy(x.place + x.key);
    try { await match(x, x.suggest); await r.refetch(); } catch (e) { Alert.alert(t('Not saved'), t((e as Error).message)); } finally { setBusy(''); }
  };
  const again = async (x: PrcExtra) => {
    setBusy(x.place + x.key);
    try { await api('DELETE', `/api/price-check/marks/${x.note!.id}`); await r.refetch(); } catch (e) { Alert.alert(t('Not saved'), t((e as Error).message)); } finally { setBusy(''); }
  };
  const choose = (x: PrcExtra) => setSheet({ title: t('Which till item is it?'), ok: t('Save'), done: 'Saved', intro: `${placeName(x.place)}: ${prcTitle(x, lang)} · ${sar(x.price_h)}`,
    fields: [{ name: 'id', label: t('Till item'), kind: 'choose', required: true, value: x.suggest ?? undefined, options: freeTillItems(d!, x).map((i) => ({ value: i.id, label: prcTitle(i, lang), sub: sar(i.price_h) })) }],
    save: (v) => match(x, v.id) });
  const purpose = (x: PrcExtra) => setSheet({ title: t('Mark as on purpose'), ok: t('Mark as on purpose'), done: 'Marked as on purpose', intro: `${placeName(x.place)}: ${prcTitle(x, lang)}. ${t('It stays marked until you press “Look at it again”.')}`,
    fields: [{ name: 'reason', label: t('Reason'), kind: 'long', required: true, max: 300 }],
    save: async (v) => { await api('POST', '/api/price-check/marks', { items: [{ place: x.place, other_key: x.key, price_h: x.price_h }], reason: v.reason }); } });

  return (
    <Screen>
      <TopBar title={t('Price Check')} icon="pricetag" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Price Check')} sub={t('What each item costs on the till, in the Spicy Meal App and in the delivery apps. All prices include VAT.')} icon="pricetag" />
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : d ? <>
          {app && app.state !== 'OK' ? <Note tone="warn">{`${t('The Spicy Meal App’s prices are not shown.')} ${appProblem(app, t)}`}</Note> : null}
          {noList.length ? <Note>{`${noList.map((p) => prcName(p, lang)).join(lang === 'ar' ? '، ' : ', ')}: ${t('no price list yet.')} ${t('Upload it on the website, under Price Check, or open an item and type its price.')}`}</Note> : null}
          {places.length ? <Stats>{places.map((p) => <Stat key={p.key} value={String(toLookAt(p))} label={`${prcName(p, lang)} · ${t('to look at')}`} hot={toLookAt(p) > 0} />)}</Stats> : null}
          <Chips items={PRC_SHOW.map(([k, l]) => [k, t(l)] as [PrcShow, string])} value={show} onChange={setShow} />
          {places.length > 1 ? <Chips items={[['', t('Every app')], ...places.map((p) => [p.key, prcName(p, lang)] as [string, string])]} value={place} onChange={setPlace} /> : null}
          <SearchBox value={q} onChange={setQ} placeholder={t('Search menu item…')} />
          <Card title={t('Prices')} bodyStyle={{ gap: 0 }}>
            {list.rows.length ? list.rows.map((x) => (
              <Pressable key={x.id} style={[os.line, { alignItems: 'flex-start' }]} accessibilityRole="button" onPress={() => router.push({ pathname: '/prices/item', params: { id: x.id } })}>
                <View style={{ flex: 1, gap: 4 }}>
                  <T weight="600">{prcName(x, lang)}</T>
                  {x.size ? <T size="sm" muted>{x.size}</T> : null}
                  {cols.map((p) => { const c = x.cells[p.key], [label, tone] = prcBadge(c); return (
                    <View key={p.key} style={os.row}>
                      <T size="sm" muted style={{ flex: 1 }}>{prcName(p, lang)}</T>
                      {c.price_h != null && !c.hidden ? <T size="sm" weight="600" color={tone === 'bad' ? color.bad : color.ink}>{`${sar(c.price_h)}${c.state === 'DIFF' && !c.note ? ` (${prcGap(c)})` : ''}`}</T> : null}
                      {c.state === 'MISSING' || c.note ? <Badge label={t(label)} tone={tone} /> : null}
                    </View>); })}
                </View>
                <T weight="700">{sar(x.price_h)}</T>
                <Ionicons name={lang === 'ar' ? 'chevron-back' : 'chevron-forward'} size={18} color={color.ink4} />
              </Pressable>
            )) : <Empty icon="pricetag-outline" text={t(emptyText(d, { q, show }, list.extras.length > 0))} />}
          </Card>
          {list.extras.length ? (
            <Card title={t('Sold there, not found on the till')} bodyStyle={{ gap: 0 }}>
              {list.extras.map((x) => { const s = x.suggest ? d.rows.find((i) => i.id === x.suggest) : null, k = x.place + x.key; return (
                <View key={k} style={[os.line, { flexDirection: 'column', alignItems: 'stretch', gap: 6 }]}>
                  <View style={os.row}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <T weight="600">{prcName(x, lang)}</T>
                      <T size="sm" muted>{[placeName(x.place), prcSize(x, lang)].filter(Boolean).join(' · ')}</T>
                    </View>
                    <T weight="700">{sar(x.price_h)}</T>
                  </View>
                  {x.note ? <T size="sm">{`${t('On purpose')}: ${x.note.reason}`}</T> : s ? <T size="sm">{`${t('Perhaps this till item')}: ${prcTitle(s, lang)} (${sar(s.price_h)})`}</T> : null}
                  <View style={[os.row, { flexWrap: 'wrap' }]}>
                    {x.note ? <Button small kind="plain" label={t('Look at it again')} busy={busy === k} onPress={() => { void again(x); }} /> : <>
                      {s ? <Button small label={t('Yes, this one')} busy={busy === k} onPress={() => { void yes(x); }} /> : null}
                      <Button small kind="plain" label={t('Choose the till item')} onPress={() => choose(x)} />
                      <Button small kind="plain" label={t('Mark as on purpose')} onPress={() => purpose(x)} />
                    </>}
                  </View>
                </View>); })}
            </Card>
          ) : null}
          <T size="sm" muted>{t('The till is what the others are compared with. A delivery app’s markup is added first, and a difference as small as the one allowed for that app is fine.')}</T>
          {d.till.no_price ? <T size="sm" muted>{`${d.till.no_price} ${t('item(s) or size(s) on the till have no price and are left out.')}`}</T> : null}
          {d.till.seen_at ? <T size="sm" muted>{`${t('Till prices read on')} ${fmtDateTime(d.till.seen_at)}`}</T> : null}
          <T size="sm" muted>{t('Delivery apps are added, their price files uploaded, and many items marked at once, on the website under Price Check.')}</T>
        </> : null}
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void r.refetch(); Alert.alert(t(msg)); }} />
    </Screen>
  );
}
