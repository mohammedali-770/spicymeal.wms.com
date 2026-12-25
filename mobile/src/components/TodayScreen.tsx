// My Day, native: the first tab for everyone but drivers. A greeting, the clock (people on the staff list), what is
// waiting in Messages & requests, today's calendar, the role's own to-do, and the latest notifications.
// The website shows the same things across #/home, #/inbox, #/calendar and the bell.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { AwardCards } from '@/components/AwardCards';
import { FixFirst } from '@/components/FixFirst';
import { openScreen } from '@/components/Launcher';
import { Badge, Card, Screen, T, TopBar, ui, type IconName } from '@/components/ui';
import { api } from '@/lib/api';
import { isHidden, trApp } from '@/lib/apps';
import { timeOf, colorOf, type CalRange } from '@/lib/calendar-core';
import { inNowWith, statusOf, type MyToday } from '@/lib/clock-core';
import { ffSees } from '@/lib/fixfirst-core';
import { fmtDate } from '@/lib/format';
import { ago, riyadhToday } from '@/lib/inbox-core';
import { useSession } from '@/lib/session';
import {
  branchTodos, greeting, managerTiles, noticeTarget, ORDER_STATUS, riyadhHour, roleHome, todayItems,
  type BranchHome, type ManagerHome, type Notice, type Notices,
} from '@/lib/today-core';
import { color, grad, radius, shadow, space } from '@/lib/theme';

export function TodayScreen() {
  const { t, lang, user, pending } = useSession();
  const qc = useQueryClient();
  const today = riyadhToday();
  const home = roleHome(user?.role);
  const staff = !!user?.staff_id;

  const notes = useQuery({ queryKey: ['notifications'], queryFn: () => api<Notices>('GET', '/api/notifications') });
  const cal = useQuery({ queryKey: ['calendar', 'today', today], queryFn: () => api<CalRange>('GET', `/api/calendar?from=${today}&to=${today}&who=all`) });
  const clock = useQuery({ queryKey: ['hr.today'], enabled: staff, queryFn: async () => ({ data: await api<MyToday>('GET', '/api/hr/me/today'), savedAt: null as string | null }) });
  const branch = useQuery({ queryKey: ['branch.home'], enabled: home === 'branch', queryFn: () => api<BranchHome>('GET', '/api/branch/home') });
  const mgr = useQuery({ queryKey: ['manager.home'], enabled: home === 'manager', queryFn: () => api<ManagerHome>('GET', '/api/manager/home') });

  const refresh = () => { void qc.invalidateQueries(); };
  // Coming back from another screen (an order sent, a delivery received, an approval) shows the new state.
  useFocusEffect(useCallback(() => {
    void notes.refetch(); void cal.refetch();
    if (staff) void clock.refetch();
    if (home === 'branch') void branch.refetch();
    if (home === 'manager') void mgr.refetch();
  }, [staff, home])); // eslint-disable-line react-hooks/exhaustive-deps
  const busy = notes.isRefetching || cal.isRefetching;
  const chev = lang === 'ar' ? 'chevron-back' : 'chevron-forward';
  const c = notes.data;

  const openNotice = (n: Notice) => {
    if (!n.read_at) void api('POST', '/api/notifications/read', { id: n.id }).then(() => qc.invalidateQueries({ queryKey: ['notifications'] })).catch(() => undefined);
    const to = noticeTarget(n);
    if (!to) return;
    if ('web' in to) openScreen(to.web, user?.role);
    else if (to.native === 'inbox') router.push({ pathname: '/inbox/[id]', params: { id: String(to.id) } });
    else router.push({ pathname: '/calendar/[id]', params: { id: String(to.id) } });
  };
  const readAll = () => { void api('POST', '/api/notifications/read', { all: true }).then(() => qc.invalidateQueries({ queryKey: ['notifications'] })).catch(() => undefined); };

  const items = cal.data ? todayItems(cal.data.items, today) : [];
  const unread = (c?.notifications ?? []).filter((n) => !n.read_at).slice(0, 5);
  const d = clock.data?.data;
  const inNow = d ? inNowWith(!!d.clocked_in, pending) : false;

  return (
    <Screen>
      <TopBar title={t('My Day')} icon="sunny" />
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: space.xxl }}
        refreshControl={<RefreshControl refreshing={busy} onRefresh={refresh} tintColor={color.accent} />}>
        <LinearGradient colors={grad.stage.colors} locations={grad.stage.locations} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.hero}>
          <T size="xs" weight="600" color="rgba(255,236,200,0.8)" style={{ letterSpacing: 1.5 }}>SPICY MEAL ERP</T>
          <T size="xxl" color="#fff">{trApp(lang, greeting(riyadhHour()))}{lang === 'ar' ? '،' : ','} <T size="xxl" weight="700" color="#fff">{user?.name}</T></T>
          <T size="sm" weight="500" color="rgba(246,239,226,0.85)">{t('Today')} · {fmtDate(today)}{branch.data ? ` · ${branch.data.branch.branch_name}` : ''}</T>
          {staff && !isHidden(user, '#/me/clock') ? (
            <Pressable onPress={() => router.navigate('/home/clock')} accessibilityRole="button" accessibilityLabel={t('Clock')} style={({ pressed }) => [s.clockRow, pressed && { opacity: 0.85 }]}>
              <Ionicons name="time" size={22} color={color.accent} />
              <View style={ui.grow}>
                <T weight="600">{!d ? '…' : inNow && d.clocked_in ? t('In since {t}', { t: d.clocked_in.since }) : inNow ? t('Clocked in, waiting for a signal') : d.today.out ? t('Out at {t}', { t: d.today.out }) : t('Not clocked in')}</T>
                {d?.today.status.length ? <T size="xs" muted>{d.today.status.map((k) => t(statusOf(k)[0])).join(' · ')}</T> : null}
              </View>
              <View style={s.clockBtn}><T size="sm" weight="700" color="#fff">{t(inNow ? 'Clock out' : 'Clock in')}</T></View>
            </Pressable>
          ) : null}
        </LinearGradient>

        <View style={s.tiles}>
          <Tile icon="chatbubbles" value={c?.unread_threads} label={t('Unread conversations')} onPress={() => router.navigate('/inbox')} />
          <Tile icon="checkmark-done" value={c?.open_requests_for_me} label={t('Requests waiting for you')} hot onPress={() => router.navigate('/inbox')} />
        </View>

        {ffSees(user?.role) ? <FixFirst /> : null}

        {home === 'branch' && branch.data ? (
          <Card title={t('To do today')}>
            {branchTodos(branch.data).map((x) => (
              <Pressable key={x.key} onPress={() => openScreen(x.href, user?.role)} accessibilityRole="button" style={({ pressed }) => [s.row, pressed && { opacity: 0.7 }]}>
                <View style={[s.dot, { backgroundColor: x.tone === 'bad' ? color.bad : x.tone === 'warn' ? color.warn : color.ok }]} />
                <View style={ui.grow}>
                  <T weight="600">{t(x.phrase, { ...x.vars, src: t(String(x.vars?.src ?? '')) })}</T>
                  {x.action ? <T size="xs" color={color.accent} weight="600">{t(x.action)}</T> : null}
                </View>
                {x.status ? <Badge label={t(ORDER_STATUS[x.status]?.[0] ?? x.status)} tone={ORDER_STATUS[x.status]?.[1] ?? 'plain'} /> : null}
                <Ionicons name={chev} size={18} color={color.ink3} />
              </Pressable>
            ))}
          </Card>
        ) : null}

        {home === 'manager' && mgr.data ? (
          <Card title={t(mgr.data.source.code?.toUpperCase().startsWith('F') ? 'Factory' : 'Warehouse')}>
            <View style={s.tiles}>
              {managerTiles(mgr.data).slice(0, 6).map((x) => (
                <Tile key={x.key} value={x.value} label={t(x.phrase)} hot={x.hot} small onPress={() => openScreen(x.href, user?.role)} />
              ))}
            </View>
          </Card>
        ) : null}

        {!home && user && user.role !== 'EMPLOYEE' && !isHidden(user, '#/home') ? (
          <Pressable onPress={() => openScreen('#/home', user.role)} accessibilityRole="button" style={({ pressed }) => [s.link, pressed && { opacity: 0.8 }]}>
            <Ionicons name="grid" size={20} color={color.accent} />
            <T weight="600" style={ui.grow}>{t('Open my overview')}</T>
            <Ionicons name={chev} size={18} color={color.ink3} />
          </Pressable>
        ) : null}

        <AwardCards />

        <Card title={t('Calendar')} right={<Pressable onPress={() => router.navigate('/calendar')} hitSlop={8}><T size="sm" weight="600" color={color.accent}>{t('Open##link')}</T></Pressable>}>
          {cal.isLoading ? <T muted>…</T> : !items.length ? <T muted>{t('Nothing on your calendar today.')}</T> : items.slice(0, 6).map((i, k) => (
            <Pressable key={`${i.id ?? 'r' + i.request_id}-${k}`} style={({ pressed }) => [s.row, pressed && { opacity: 0.7 }]} accessibilityRole="button"
              onPress={() => (i.request_id ? router.push({ pathname: '/inbox/[id]', params: { id: String(i.request_id) } }) : router.push({ pathname: '/calendar/[id]', params: { id: String(i.id) } }))}>
              <View style={[s.bar, { backgroundColor: colorOf(i) }]} />
              <T size="sm" weight="600" style={{ width: 92 }}>{timeOf(i) ?? t('All day')}</T>
              <T style={i.done ? { flex: 1, textDecorationLine: 'line-through', color: color.ink3 } : ui.grow} numberOfLines={2}>{i.title}</T>
            </Pressable>
          ))}
        </Card>

        <Card title={t('Notifications')} right={unread.length ? <Pressable onPress={readAll} hitSlop={8}><T size="sm" weight="600" color={color.accent}>{t('Mark all read')}</T></Pressable> : null}>
          {!c ? <T muted>…</T> : !unread.length ? <T muted>{t('You are all caught up.')}</T> : unread.map((n) => (
            <Pressable key={n.id} onPress={() => openNotice(n)} accessibilityRole="button" style={({ pressed }) => [s.row, pressed && { opacity: 0.7 }]}>
              <Ionicons name={noticeIcon(n.kind)} size={20} color={color.accent} />
              <View style={ui.grow}>
                <T weight="600" numberOfLines={2}>{n.title}</T>
                {n.body ? <T size="xs" muted numberOfLines={2}>{n.body}</T> : null}
              </View>
              <T size="xxs" muted>{ago(n.created_at, t)}</T>
            </Pressable>
          ))}
        </Card>
      </ScrollView>
    </Screen>
  );
}

const noticeIcon = (k: string): IconName => (k.startsWith('REQUEST') ? 'checkmark-done' : k.startsWith('EVENT') || k.startsWith('CAL') ? 'calendar' : k.startsWith('MSG') || k.startsWith('MESSAGE') ? 'chatbubble' : 'notifications');

function Tile({ icon, value, label, hot, small, onPress }: { icon?: IconName; value: number | undefined; label: string; hot?: boolean; small?: boolean; onPress: () => void }) {
  const on = !!hot && !!value;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${label}: ${value ?? ''}`}
      style={({ pressed }) => [s.tile, small && s.tileSmall, on && s.tileHot, pressed && { transform: [{ scale: 0.98 }] }]}>
      {icon ? <Ionicons name={icon} size={20} color={on ? '#fff' : color.accent} /> : null}
      <T size={small ? 'xl' : 'xxl'} weight="700" color={on ? '#fff' : color.ink}>{value ?? '–'}</T>
      <T size="xs" weight="500" color={on ? 'rgba(255,255,255,0.9)' : color.ink2} numberOfLines={small ? 3 : 2}>{label}</T>
    </Pressable>
  );
}

const s = StyleSheet.create({
  hero: { borderRadius: radius.xl, padding: space.lg, gap: space.sm, overflow: 'hidden', ...shadow.card },
  clockRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: '#fff', borderRadius: radius.lg, padding: space.md, marginTop: space.sm },
  clockBtn: { backgroundColor: color.accent, borderRadius: radius.full, paddingHorizontal: 14, paddingVertical: 8 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  tile: { flexGrow: 1, flexBasis: '45%', backgroundColor: '#fff', borderRadius: radius.lg, padding: space.md, gap: 2, borderWidth: 1, borderColor: color.line, ...shadow.card },
  tileSmall: { flexBasis: '30%', padding: space.sm + 2, shadowOpacity: 0, boxShadow: undefined },
  tileHot: { backgroundColor: color.accent, borderColor: color.accent },
  link: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: '#fff', borderRadius: radius.lg, padding: space.md, borderWidth: 1, borderColor: color.line, ...shadow.card },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm },
  dot: { width: 10, height: 10, borderRadius: 5 },
  bar: { width: 4, alignSelf: 'stretch', borderRadius: 2 },
});
