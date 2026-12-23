// Drivers & Picking (the website's #/picking): cars are loaded by section (frozen, chicken, dry items…), not by
// whole order. The warehouse manager puts each section in a car, sees each car's load and stops, and marks a car
// loaded. The factory manager sees what each car takes from the factory. Printing the sheets and setting the usual
// cars and routes stay on the website (a link at the end).
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { DateTimeField } from '@/components/DateTimeField';
import { openScreen } from '@/components/Launcher';
import { Empty, Failed, ItemName, os } from '@/components/OrdersUi';
import { Badge, Button, Card, Loading, Note, Screen, SourceTag, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import { needsCar, sectionCar, STAGE, unitsOf, type Driver, type PDriver, type Picking, type PPart, type PStop } from '@/lib/orders-core';
import { useSession } from '@/lib/session';
import { color, radius, space } from '@/lib/theme';

export default function PickingScreen() {
  const p = useLocalSearchParams<{ date?: string }>();
  const { t, user } = useSession();
  const qc = useQueryClient();
  const [date, setDate] = useState(p.date ?? user?.today ?? riyadhToday());
  const q = useQuery({ queryKey: ['picking', date], queryFn: () => api<Picking>('GET', '/api/picking?date=' + date) });
  const drivers = useQuery({ queryKey: ['drivers'], queryFn: () => api<Driver[]>('GET', '/api/drivers'), staleTime: 5 * 60e3 });
  useFocusEffect(useCallback(() => { void q.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const [busy, setBusy] = useState('');
  const d = q.data;
  const can = !!d?.can_assign;
  const cars = (drivers.data ?? []).filter((x) => x.active).map((x) => ({ value: String(x.id), label: x.name }));

  const run = async (key: string, fn: () => Promise<unknown>, msg?: string) => {
    setBusy(key);
    try { await fn(); void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); await qc.invalidateQueries({ queryKey: ['picking'] }); await qc.invalidateQueries({ queryKey: ['orders'] }); if (msg) Alert.alert(msg); }
    catch (e) { Alert.alert(t('Not saved'), t((e as Error).message)); } finally { setBusy(''); }
  };
  const putSection = (section: string, car: string) => run('s' + section, async () => {
    const r = await api<{ assigned: number }>('POST', '/api/picking/assign', { date, section, driver_id: car ? Number(car) : null });
    Alert.alert(t(car ? '{section}: {n} branch(es) put in the car' : '{section}: {n} branch(es) taken out of their car', { section, n: r.assigned }));
  });
  const putPart = (x: PPart, car: string) => run(`p${x.order_id}${x.section}`, () => api('POST', '/api/picking/assign', { order_id: x.order_id, section: x.section, driver_id: car ? Number(car) : null }),
    t(car ? '{section} put in the car' : '{section} taken out of the car', { section: x.section }));
  const usual = () => run('usual', async () => {
    const r = await api<{ assigned: number }>('POST', '/api/picking/apply-defaults', { date });
    Alert.alert(t('{n} section(s) put in their usual car', { n: r.assigned }));
  });
  const loaded = (x: PDriver) => Alert.alert(t('Mark {name}\'s car loaded?', { name: x.name }),
    t('{n} section(s) will be marked as loaded and on the way. Their accepted quantities are locked after that.', { n: x.to_load }), [
      { text: t('Cancel'), style: 'cancel' },
      { text: t('Mark loaded'), onPress: () => { void run('d' + x.id, () => api('POST', '/api/dispatch', { driver_id: x.id, date }), t('{name} loaded', { name: x.name })); } },
    ]);

  const used = (d?.drivers ?? []).filter((x) => x.stops.length);
  const need = d ? needsCar(d) : 0;

  return (
    <Screen>
      <TopBar title={t('Drivers & Picking')} icon="car" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      {q.isError ? <Failed error={q.error} retry={() => { void q.refetch(); }} /> : (
        <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 60 }]} refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }} tintColor={color.accent} />}>
          <View style={os.row}>
            <T size="sm" weight="500" color={color.ink2}>{t('Date')}</T>
            <DateTimeField mode="date" label={t('Date')} value={date} onChange={(v) => v && setDate(v)} />
            <View style={{ flex: 1 }} />
            {can && need ? <Button small label={t('Apply usual cars')} onPress={() => { void usual(); }} busy={busy === 'usual'} /> : null}
          </View>
          <T size="sm" muted>{fmtDate(date) + ' · ' + t(can ? 'Section → car → branch → items' : 'What each car takes from the factory')}</T>
          {!d ? <Loading /> : (<>
            {!can ? <Note>{t('The warehouse manager chooses the cars for factory orders too. Here you see what each car takes from the factory; mark it loaded when it leaves.')}</Note> : null}

            {can && d.sections.length ? (
              <Card title={t('Sections → cars')}>
                <T size="sm" muted>{t('One car can carry several sections, e.g. frozen and chicken together. Choosing a car here puts that section of every branch in it.')}</T>
                {d.sections.map((x) => {
                  const c = sectionCar(x);
                  return (
                    <View key={x.section + x.source_code} style={s.sec}>
                      <View style={os.row}>
                        <SourceTag code={x.source_code} /><T weight="700" style={{ flex: 1 }}>{x.section}</T>
                        <T size="sm" muted>{t('{n} branch(es)', { n: x.branches })}</T>
                      </View>
                      {c.done ? <T size="sm" muted>{t('Loaded')}</T> : (
                        <Choose label={t('Car')} value={c.mixed ? 'mixed' : c.one ? String(c.one) : ''} onChange={(v) => { void putSection(x.section, v); }}
                          options={[{ value: '', label: t(c.mixed ? '— Take out of cars —' : '— No car —') }, ...cars]} placeholder={c.mixed ? t('Mixed — choose to put all in one car') : undefined} />
                      )}
                      {x.unassigned ? <T size="sm" weight="700" color={color.warn}>{t('{n} without a car', { n: x.unassigned })}</T> : x.loaded && !c.done ? <T size="sm" muted>{t('{n} loaded', { n: x.loaded })}</T> : null}
                    </View>
                  );
                })}
              </Card>
            ) : null}

            {can && need ? (
              <Card title={t('Needs a car ({n})', { n: need })}>
                <T size="sm" muted>{t('Choose a car for each section, or apply the usual cars')}</T>
                {d.unassigned.map((st) => <Stop key={st.branch_id} st={st} cars={cars} onCar={can ? putPart : undefined} />)}
              </Card>
            ) : null}

            {used.map((x) => <Car key={x.id} x={x} date={date} can={can} cars={cars} onCar={putPart} onLoaded={() => loaded(x)} busy={busy === 'd' + x.id} />)}

            {!need && !used.length ? <Empty icon="car-outline" text={t('No accepted orders for this date yet. Accept orders in Daily Orders first.')} /> : null}
            {can ? (
              <Pressable onPress={() => openScreen('#/picking?date=' + date)} style={({ pressed }) => [s.link, pressed && { opacity: 0.7 }]} accessibilityRole="link">
                <Ionicons name="open-outline" size={16} color={color.accent} /><T weight="600" color={color.accent}>{t('Usual cars & routes, print sheets (website)')}</T>
              </Pressable>
            ) : null}
          </>)}
        </ScrollView>
      )}
    </Screen>
  );
}

// One car: its sections, branches and units, what to load at the warehouse or factory, and its stops in order.
function Car({ x, date, can, cars, onCar, onLoaded, busy }: { x: PDriver; date: string; can: boolean; cars: { value: string; label: string }[]; onCar: (p: PPart, car: string) => void; onLoaded: () => void; busy: boolean }) {
  const { t } = useSession();
  const [open, setOpen] = useState(false);
  const sections = [...new Set(x.stops.flatMap((st) => st.parts.map((p) => p.section)))];
  return (
    <Card title={x.name} right={<Button small kind={x.to_load ? 'dark' : 'plain'} label={x.to_load ? t('Mark loaded ({n})', { n: x.to_load }) : t('Loaded')} onPress={onLoaded} disabled={!x.to_load} busy={busy} />}>
      <View style={[os.row, { flexWrap: 'wrap' }]}>{sections.map((sct) => <Badge key={sct} dot={false} label={sct} />)}</View>
      <T size="sm" muted>{t('{n} branch(es)', { n: x.stops.length }) + ' · ' + t('{n} units', { n: unitsOf(x) }) + ' · ' + fmtDate(date)}</T>
      {x.pickups.map((pk) => (
        <View key={pk.source_code} style={s.pick}>
          <View style={os.row}>
            <SourceTag code={pk.source_code} /><T weight="700" style={{ flex: 1 }}>{t('Load at the {src}', { src: t(pk.source_code?.toUpperCase().startsWith('F') ? 'Factory' : 'Warehouse').toLowerCase() })}</T>
            {pk.loaded ? <Badge tone="gold" label={t('Loaded')} /> : null}
          </View>
          {open ? pk.totals.map((i) => (
            <View key={i.item_code} style={{ paddingVertical: 4 }}>
              <View style={os.row}><T size="sm" style={{ flex: 1 }}>{i.item_code + '  ' + i.item_name}</T><T weight="700">{String(i.quantity)}</T></View>
              {i.lots?.length ? <T size="xs" muted>{t('Pick from:') + ' ' + i.lots.map((l) => `${l.lot_code} · ${t('exp')} ${fmtDate(l.expiry_date)} × ${l.quantity}${l.expired ? ' — ' + t('EXPIRED, do not send') : ''}`).join('  ·  ')}</T> : null}
            </View>
          )) : <T size="sm" muted>{t('{n} item(s)', { n: pk.totals.length })}</T>}
        </View>
      ))}
      {open ? x.stops.map((st) => <Stop key={st.branch_id} st={st} cars={cars} onCar={can ? onCar : undefined} />) : null}
      <Pressable onPress={() => setOpen(!open)} style={s.more} accessibilityRole="button" accessibilityState={{ expanded: open }}>
        <T size="sm" weight="600" color={color.accent}>{t(open ? 'Hide stops and items' : 'Show stops and items')}</T>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={color.accent} />
      </Pressable>
    </Card>
  );
}

function Stop({ st, cars, onCar }: { st: PStop; cars: { value: string; label: string }[]; onCar?: (p: PPart, car: string) => void }) {
  const { t } = useSession();
  return (
    <View style={s.stop}>
      <View style={os.row}>
        {st.sequence ? <View style={s.seq}><T size="xs" weight="700" color="#fff">{String(st.sequence)}</T></View> : null}
        <T weight="700" style={{ flex: 1 }}>{st.branch_name}</T><T size="xs" muted>{st.branch_code}</T>
      </View>
      {st.parts.map((x) => (
        <View key={x.id} style={s.part}>
          <View style={os.row}>
            <SourceTag code={x.source_code} /><T weight="600" style={{ flex: 1 }}>{x.section}</T>
            <Badge tone={STAGE[x.stage][1]} label={t(STAGE[x.stage][0])} />
          </View>
          {onCar && !x.loaded_at ? <Choose label={t('Car for {section}', { section: x.section })} value={x.driver_id ? String(x.driver_id) : ''} onChange={(v) => onCar(x, v)} options={[{ value: '', label: t('— No car —') }, ...cars]} /> : null}
          {x.lines.map((l) => (
            <View key={l.item_id} style={[os.row, { paddingVertical: 3 }]}>
              <ItemName name={l.item_name} ar={l.item_name_ar} code={l.item_code} strong={false} />
              <T weight="700">{String(l.quantity)}</T>
            </View>
          ))}
          <Pressable onPress={() => router.push({ pathname: '/orders/[id]', params: { id: String(x.order_id) } })} hitSlop={6} accessibilityRole="link">
            <T size="sm" weight="600" color={color.accent}>{t('View order') + ' ›'}</T>
          </Pressable>
        </View>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  sec: { gap: 6, paddingVertical: space.sm, borderTopWidth: 1, borderTopColor: color.line },
  pick: { gap: 2, padding: space.sm, borderRadius: radius.md, backgroundColor: color.goldTint },
  stop: { gap: 6, paddingTop: space.sm, borderTopWidth: 1, borderTopColor: color.line },
  seq: { width: 22, height: 22, borderRadius: 11, backgroundColor: color.accent, alignItems: 'center', justifyContent: 'center' },
  part: { gap: 4, paddingStart: space.sm, borderStartWidth: 2, borderStartColor: color.line2, marginBottom: space.xs },
  more: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingTop: space.sm },
  link: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: space.md },
});
