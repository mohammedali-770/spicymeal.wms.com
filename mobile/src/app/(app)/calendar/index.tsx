// The shared calendar, native: a month with coloured dots, the chosen day's entries under it, and New entry.
// Same data as the website's Calendar (public/comms.js): own entries, what others share, requests with a due date.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Loading, Note, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { addMonths, byDay, colorOf, DOW, monthGrid, MONTHS, RESP_LABEL, timeOf, VIS_LABEL, type CalItem, type CalRange } from '@/lib/calendar-core';
import { fmtDate } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function Calendar() {
  const params = useLocalSearchParams<{ day?: string; open?: string }>();
  const { t, lang } = useSession();
  const insets = useSafeAreaInsets();
  const today = riyadhToday();
  const [day, setDay] = useState(/^\d{4}-\d{2}-\d{2}$/.test(params.day ?? '') ? params.day! : today);
  const [who, setWho] = useState<'all' | 'mine'>('all');
  const grid = useMemo(() => monthGrid(day), [day.slice(0, 7)]); // eslint-disable-line react-hooks/exhaustive-deps
  const q = useQuery({ queryKey: ['calendar', grid.from, who], queryFn: () => api<CalRange>('GET', `/api/calendar?from=${grid.from}&to=${grid.to}&who=${who}`) });
  useFocusEffect(useCallback(() => { void q.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  // a link from a notification (#/calendar?day=…&open=12) opens the entry
  useEffect(() => { if (params.open && /^\d+$/.test(params.open)) router.push({ pathname: '/calendar/[id]', params: { id: params.open } }); }, [params.open]);
  const map = useMemo(() => (q.data ? byDay(q.data.items, grid.from, grid.to) : new Map<string, CalItem[]>()), [q.data, grid]);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const list = map.get(day) ?? [];
  const y = day.slice(0, 4), m = Number(day.slice(5, 7)) - 1;
  const dayTitle = day === today ? t('Today') : fmtDate(day);

  return (
    <Screen>
      <TopBar title={t('Calendar')} icon="calendar" onBack={back} />
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: 100 + insets.bottom }}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }} tintColor={color.accent} />}>
        <View style={s.head}>
          <Pressable onPress={() => setDay(addMonths(day, -1))} hitSlop={10} style={s.nav} accessibilityLabel={t('Earlier')}><Ionicons name={lang === 'ar' ? 'chevron-forward' : 'chevron-back'} size={20} color={color.ink2} /></Pressable>
          <T size="xl" weight="700" style={{ flex: 1, textAlign: 'center' }}>{t(MONTHS[m])} {y}</T>
          <Pressable onPress={() => setDay(addMonths(day, 1))} hitSlop={10} style={s.nav} accessibilityLabel={t('Later')}><Ionicons name={lang === 'ar' ? 'chevron-back' : 'chevron-forward'} size={20} color={color.ink2} /></Pressable>
        </View>
        <View style={s.tools}>
          {(['all', 'mine'] as const).map((k) => (
            <Pressable key={k} onPress={() => setWho(k)} style={[s.seg, who === k && s.segOn]} accessibilityRole="tab" accessibilityState={{ selected: who === k }}>
              <T size="sm" weight="600" color={who === k ? '#fff' : color.ink2}>{t(k === 'all' ? 'Everything I can see' : 'Only mine')}</T>
            </Pressable>
          ))}
          <View style={{ flex: 1 }} />
          {day !== today ? <Pressable onPress={() => setDay(today)} style={s.seg}><T size="sm" weight="600">{t('Today')}</T></Pressable> : null}
        </View>

        <View style={s.month}>
          <View style={s.row}>{DOW.map((w) => <T key={w} size="xs" weight="600" muted style={s.dow}>{t(w)}</T>)}</View>
          {Array.from({ length: 6 }, (_, r) => (
            <View key={r} style={s.row}>
              {grid.days.slice(r * 7, r * 7 + 7).map((dd) => {
                const items = map.get(dd) ?? [];
                const out = dd.slice(5, 7) !== day.slice(5, 7), sel = dd === day, isToday = dd === today;
                return (
                  <Pressable key={dd} onPress={() => setDay(dd)} onLongPress={() => router.push({ pathname: '/calendar/edit', params: { day: dd } })} style={s.cell}
                    accessibilityRole="button" accessibilityLabel={`${fmtDate(dd)}${items.length ? `, ${items.length}` : ''}`} accessibilityState={{ selected: sel }}>
                    <View style={[s.num, isToday && s.numToday, sel && s.numSel]}>
                      <T size="md" weight={sel || isToday ? '700' : '500'} color={sel ? '#fff' : isToday ? color.accent : out ? color.ink4 : color.ink}>{Number(dd.slice(8))}</T>
                    </View>
                    <View style={s.dots}>{items.slice(0, 3).map((i, k) => <View key={k} style={[s.dot, { backgroundColor: colorOf(i) }]} />)}</View>
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <T size="lg" weight="700" style={{ flex: 1 }}>{dayTitle}</T>
          <Button small kind="plain" icon="add" label={t('Add')} onPress={() => router.push({ pathname: '/calendar/edit', params: { day } })} />
        </View>
        {q.isPending ? <Loading /> : q.isError ? <Note tone="bad">{t(q.error.message)}</Note> : list.length ? (
          <View style={{ gap: space.sm }}>{list.map((i, k) => <Entry key={`${i.id ?? 'r' + i.request_id}-${k}`} i={i} />)}</View>
        ) : (
          <View style={s.empty}><Ionicons name="calendar-clear-outline" size={36} color={color.line3} /><T muted>{t('Nothing on this day')}</T></View>
        )}
      </ScrollView>
      <Pressable onPress={() => router.push({ pathname: '/calendar/edit', params: { day } })} style={[s.fab, { bottom: insets.bottom + space.lg }]} accessibilityRole="button">
        <Ionicons name="add" size={22} color="#fff" /><T weight="700" color="#fff">{t('New entry')}</T>
      </Pressable>
    </Screen>
  );
}

function Entry({ i }: { i: CalItem }) {
  const { t } = useSession();
  const c = colorOf(i);
  const time = timeOf(i);
  const open = () => (i.request_id ? router.push({ pathname: '/inbox/[id]', params: { id: String(i.request_id) } }) : router.push({ pathname: '/calendar/[id]', params: { id: String(i.id) } }));
  const sub = i.request_id ? null : [i.location, i.mine ? null : `${t('by')} ${i.owner_name}`, i.my_response ? t(RESP_LABEL[i.my_response]) : null].filter(Boolean).join(' · ');
  return (
    <Pressable onPress={open} style={({ pressed }) => [s.entry, { borderStartColor: c }, (i.done || i.my_response === 'NO') && { opacity: 0.55 }, pressed && { opacity: 0.7 }]} accessibilityRole="button">
      <View style={{ width: 96 }}>
        {i.request_id ? <Ionicons name="checkbox-outline" size={18} color={c} /> : <T size="sm" weight="700" color={c}>{time ?? t('All day')}</T>}
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <T weight="600">{i.title}</T>
        {i.request_id ? <T size="sm" color={i.late ? color.bad : color.ink3}>{t(i.done ? 'Done' : i.late ? 'Late' : 'Request due')}</T> : sub ? <T size="sm" muted numberOfLines={1}>{sub}</T> : null}
      </View>
      {i.visibility && !i.request_id ? <Ionicons name={VIS_LABEL[i.visibility][0] as 'lock-closed'} size={14} color={color.ink4} /> : null}
    </Pressable>
  );
}

const s = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  nav: { width: 38, height: 38, borderRadius: 19, backgroundColor: color.panel, borderWidth: 1, borderColor: color.line, alignItems: 'center', justifyContent: 'center' },
  tools: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  seg: { paddingHorizontal: 12, height: 32, borderRadius: 16, justifyContent: 'center', backgroundColor: color.panel, borderWidth: 1, borderColor: color.line2 },
  segOn: { backgroundColor: color.accent, borderColor: color.accent },
  month: { backgroundColor: color.panel, borderRadius: 18, padding: space.sm, borderWidth: 1, borderColor: color.line },
  row: { flexDirection: 'row' },
  dow: { flex: 1, textAlign: 'center', paddingVertical: 6 },
  cell: { flex: 1, alignItems: 'center', paddingVertical: 4, gap: 3, minHeight: 48 },
  num: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  numToday: { borderWidth: 1.5, borderColor: color.accent },
  numSel: { backgroundColor: color.accent, borderColor: color.accent },
  dots: { flexDirection: 'row', gap: 3, height: 6 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  entry: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: 14, backgroundColor: color.panel, borderWidth: 1, borderColor: color.line, borderStartWidth: 4 },
  empty: { alignItems: 'center', gap: space.sm, paddingVertical: space.xl },
  fab: { position: 'absolute', end: space.lg, height: 50, paddingHorizontal: 20, borderRadius: 25, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: color.accent, boxShadow: '0 10px 22px -10px rgba(52,38,22,0.6)' },
});
