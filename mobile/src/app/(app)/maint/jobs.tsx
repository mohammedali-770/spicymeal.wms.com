// The supervisor's job list (the website's Maintenance Jobs): status tabs, search, overdue and urgent filters.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaintJobCard } from '@/components/MaintJobCard';
import { Button, Loading, Note, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { JOB_TABS, jobsQuery, OPEN_STATES, type JobRow } from '@/lib/maint-core';
import { useSession } from '@/lib/session';
import { color, font, radius, space, text } from '@/lib/theme';

export default function Jobs() {
  const p = useLocalSearchParams<{ status?: string; priority?: string; overdue?: string; tech_id?: string; asset_id?: string }>();
  const { t, lang } = useSession();
  const insets = useSafeAreaInsets();
  const [status, setStatus] = useState(p.status ?? OPEN_STATES);
  const [overdue, setOverdue] = useState(p.overdue === '1');
  const [urgent, setUrgent] = useState(p.priority === 'URGENT');
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const list = useQuery({
    queryKey: ['maint', 'jobs', 'sup', status, overdue, search, p.tech_id, p.asset_id],
    queryFn: () => api<JobRow[]>('GET', `/api/maint/jobs${jobsQuery({ status: overdue ? '' : status, overdue: overdue ? '1' : '', q: search, sort: 'work', tech_id: p.tech_id, asset_id: p.asset_id })}`),
  });
  useFocusEffect(useCallback(() => { void list.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = (list.data ?? []).filter((j) => !urgent || j.priority === 'URGENT');
  const back = () => (router.canGoBack() ? router.back() : router.replace('/maint'));

  return (
    <Screen>
      <TopBar title={t('Maintenance Jobs')} icon="construct" onBack={back} />
      <View style={s.bar}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.seg}>
          {JOB_TABS.map(([v, l]) => {
            const on = v === status && !overdue;
            return (
              <Pressable key={l} onPress={() => { setStatus(v); setOverdue(false); }} style={[s.segBtn, on && s.segOn]} accessibilityRole="tab" accessibilityState={{ selected: on }}>
                <T size="sm" weight="600" color={on ? '#fff' : color.ink2}>{t(l)}</T>
              </Pressable>
            );
          })}
        </ScrollView>
        <View style={s.search}>
          <Ionicons name="search" size={17} color={color.ink3} />
          <TextInput value={q} onChangeText={setQ} onSubmitEditing={() => setSearch(q.trim())} returnKeyType="search" placeholder={t('Number or words')} placeholderTextColor={color.ink4}
            style={[s.searchIn, { fontFamily: font(lang), textAlign: lang === 'ar' ? 'right' : 'left' }]} />
          {q ? <Pressable onPress={() => { setQ(''); setSearch(''); }} hitSlop={10}><Ionicons name="close-circle" size={17} color={color.ink3} /></Pressable> : null}
        </View>
        <View style={s.flags}>
          {([[overdue, setOverdue, 'Overdue only'], [urgent, setUrgent, 'Urgent']] as const).map(([on, set, l]) => (
            <Pressable key={l} onPress={() => set(!on)} style={[s.flag, on && s.flagOn]} accessibilityRole="checkbox" accessibilityState={{ checked: on }}>
              <Ionicons name={on ? 'checkbox' : 'square-outline'} size={16} color={on ? color.bad : color.ink3} />
              <T size="sm" weight="600" color={on ? color.bad : color.ink2}>{t(l)}</T>
            </Pressable>
          ))}
          <View style={{ flex: 1 }} />
          {list.data ? <T size="sm" muted>{t('{n} job(s)', { n: rows.length })}</T> : null}
        </View>
      </View>
      {list.isPending ? <Loading /> : list.isError ? (
        <View style={{ padding: space.lg, gap: space.md }}><Note tone="bad">{t(list.error.message)}</Note><Button label={t('Try again')} onPress={() => { void list.refetch(); }} /></View>
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(j) => String(j.id)}
          contentContainerStyle={{ padding: space.lg, paddingBottom: 110 + insets.bottom, gap: space.sm }}
          refreshControl={<RefreshControl refreshing={list.isRefetching} onRefresh={() => { void list.refetch(); }} tintColor={color.accent} />}
          renderItem={({ item }) => <MaintJobCard j={item} />}
          ListEmptyComponent={<View style={s.empty}><Ionicons name="construct-outline" size={44} color={color.line3} /><T muted>{t('No jobs.')}</T></View>}
        />
      )}
      <View style={[s.fabs, { bottom: insets.bottom + space.lg }]}>
        <Pressable onPress={() => router.push('/maint/new')} style={s.fab} accessibilityRole="button">
          <Ionicons name="add" size={20} color="#fff" /><T weight="700" color="#fff">{t('New job')}</T>
        </Pressable>
      </View>
    </Screen>
  );
}

const s = StyleSheet.create({
  bar: { gap: space.sm, paddingTop: space.md, paddingHorizontal: space.lg },
  seg: { gap: 6, paddingEnd: space.lg },
  segBtn: { paddingHorizontal: 14, height: 34, borderRadius: 17, justifyContent: 'center', backgroundColor: color.panel, borderWidth: 1, borderColor: color.line2 },
  segOn: { backgroundColor: color.accent, borderColor: color.accent },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, height: 40, borderRadius: radius.lg, backgroundColor: color.panel, borderWidth: 1, borderColor: color.line2 },
  searchIn: { flex: 1, fontSize: text.base, color: color.ink },
  flags: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  flag: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, height: 32, borderRadius: 16, borderWidth: 1, borderColor: color.line2, backgroundColor: color.panel },
  flagOn: { borderColor: color.bad, backgroundColor: color.badSoft },
  empty: { alignItems: 'center', gap: space.sm, paddingVertical: 50 },
  fabs: { position: 'absolute', start: space.lg, end: space.lg, flexDirection: 'row' },
  fab: { flex: 1, height: 50, borderRadius: 25, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: color.accent, boxShadow: '0 10px 22px -10px rgba(52,38,22,0.6)' },
});
