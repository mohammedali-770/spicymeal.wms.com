// Maintenance, native (the website's public/maintenance.js). One screen, three faces:
// - branch, warehouse manager, driver: their requests (Open / All) and "Report a problem";
// - technician: My Jobs, grouped (in progress, to do, done);
// - supervisor: the overview (tiles, needs attention, documents to renew, mandatory work).
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaintJobCard } from '@/components/MaintJobCard';
import { AssetCard, ScanButton } from '@/components/MaintRegUi';
import { Badge, Button, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { openScreen } from '@/components/Launcher';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { maintView, OPEN_STATES, SUP_TILES, techSections, type JobRow, type SupHome } from '@/lib/maint-core';
import type { Asset } from '@/lib/maint-reg-core';
import { useSession } from '@/lib/session';
import { color, radius, space } from '@/lib/theme';

export default function Maintenance() {
  const { t, user } = useSession();
  const view = maintView(user?.role);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  return (
    <Screen>
      <TopBar title={t(view === 'tech' ? 'My Jobs' : 'Maintenance')} icon="construct" onBack={back} />
      {view === 'tech' ? <TechJobs /> : view === 'sup' ? <SupOverview /> : <Requests />}
    </Screen>
  );
}

function Failed({ error, retry }: { error: Error; retry: () => void }) {
  const { t } = useSession();
  return <View style={{ padding: space.lg, gap: space.md }}><Note tone="bad">{t(error.message)}</Note><Button label={t('Try again')} onPress={retry} /></View>;
}

function Empty({ icon, text }: { icon: string; text: string }) {
  return (
    <View style={s.empty}>
      <Ionicons name={icon as never} size={44} color={color.line3} />
      <T muted style={{ textAlign: 'center' }}>{text}</T>
    </View>
  );
}

// ── requesters ──
function Requests() {
  const { t, user } = useSession();
  const insets = useSafeAreaInsets();
  const p = useLocalSearchParams<{ show?: string }>();
  const [show, setShow] = useState<'open' | 'all' | 'equipment'>(p.show === 'all' || p.show === 'equipment' ? p.show : 'open');
  const list = useQuery({ queryKey: ['maint', 'jobs', show], enabled: show !== 'equipment', queryFn: () => api<JobRow[]>('GET', `/api/maint/jobs${show === 'open' ? `?status=${OPEN_STATES}` : ''}`) });
  const gear = useQuery({ queryKey: ['maint', 'assets'], enabled: show === 'equipment', queryFn: () => api<Asset[]>('GET', '/api/maint/assets') });
  useFocusEffect(useCallback(() => { void (show === 'equipment' ? gear.refetch() : list.refetch()); }, [show])); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <ScrollView contentContainerStyle={[s.wrap, { paddingBottom: 110 + insets.bottom }]}
        refreshControl={<RefreshControl refreshing={list.isRefetching || gear.isRefetching} onRefresh={() => { void (show === 'equipment' ? gear.refetch() : list.refetch()); }} tintColor={color.accent} />}>
        <PageHead title={t('Maintenance')} sub={t('Report a problem and follow it until it is fixed')} icon="construct" />
        <View style={s.seg}>
          {(['open', 'all', 'equipment'] as const).map((k) => (
            <Pressable key={k} onPress={() => setShow(k)} style={[s.segBtn, show === k && s.segOn]} accessibilityRole="tab" accessibilityState={{ selected: show === k }}>
              <T size="sm" weight="600" color={show === k ? '#fff' : color.ink2}>{t(k === 'open' ? 'Open' : k === 'all' ? 'All' : 'Equipment')}</T>
            </Pressable>
          ))}
        </View>
        {show === 'equipment' ? (
          <>
            <View style={{ flexDirection: 'row' }}><ScanButton small /></View>
            {gear.isPending ? <Loading /> : gear.isError ? <Failed error={gear.error} retry={() => { void gear.refetch(); }} /> : gear.data.length ? (
              gear.data.map((a) => <AssetCard key={a.id} a={a} />)
            ) : <Empty icon="car-outline" text={t('No vehicles or equipment are listed for you yet.')} />}
          </>
        ) : list.isPending ? <Loading /> : list.isError ? <Failed error={list.error} retry={() => { void list.refetch(); }} /> : list.data.length ? (
          list.data.map((j) => <MaintJobCard key={j.id} j={j} showWhere={user?.role !== 'BRANCH'} />)
        ) : <Empty icon="construct-outline" text={t(show === 'open' ? 'No open maintenance requests.' : 'No requests yet.')} />}
      </ScrollView>
      <View style={[s.fabs, { bottom: insets.bottom + space.lg }]}>
        <Pressable onPress={() => router.push('/maint/new')} style={s.fab} accessibilityRole="button">
          <Ionicons name="add" size={20} color="#fff" /><T weight="700" color="#fff">{t('Report a problem')}</T>
        </Pressable>
      </View>
    </>
  );
}

// ── technician ──
function TechJobs() {
  const { t, user } = useSession();
  const list = useQuery({ queryKey: ['maint', 'tech'], queryFn: () => api<JobRow[]>('GET', '/api/maint/jobs?status=ASSIGNED,IN_PROGRESS,DONE') });
  useFocusEffect(useCallback(() => { void list.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <ScrollView contentContainerStyle={s.wrap} refreshControl={<RefreshControl refreshing={list.isRefetching} onRefresh={() => { void list.refetch(); }} tintColor={color.accent} />}>
      <PageHead title={t('My Jobs')} sub={`${user?.name ?? ''} · ${fmtDate(user?.today ?? '')}`} icon="construct" />
      {list.isPending ? <Loading /> : list.isError ? <Failed error={list.error} retry={() => { void list.refetch(); }} /> : techSections(list.data).map(([title, rows]) => (
        <View key={title} style={{ gap: space.sm }}>
          <View style={s.secHead}><T size="lg" weight="600">{t(title)}</T><T muted>({rows.length})</T></View>
          {rows.length ? rows.map((j) => <MaintJobCard key={j.id} j={j} showStatus={false} />) : <View style={s.nothing}><T muted>{t('Nothing here.')}</T></View>}
        </View>
      ))}
    </ScrollView>
  );
}

// ── supervisor ──
function SupOverview() {
  const { t, user } = useSession();
  const insets = useSafeAreaInsets();
  const h = useQuery({ queryKey: ['maint', 'home'], queryFn: () => api<SupHome>('GET', '/api/maint/home') });
  useFocusEffect(useCallback(() => { void h.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const role = user?.role;
  return (
    <>
      <ScrollView contentContainerStyle={[s.wrap, { paddingBottom: 110 + insets.bottom }]}
        refreshControl={<RefreshControl refreshing={h.isRefetching} onRefresh={() => { void h.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Maintenance')} sub={h.data ? `${t('Today')} · ${fmtDate(h.data.today)}` : undefined} icon="construct" />
        {h.isPending ? <Loading /> : h.isError ? <Failed error={h.error} retry={() => { void h.refetch(); }} /> : (
          <>
            <View style={s.tiles}>
              {SUP_TILES.map(([k, words, filter, hot]) => {
                const v = h.data.counts[k] ?? 0;
                const on = hot && v > 0;
                return (
                  <Pressable key={k} style={({ pressed }) => [s.tile, on && s.tileHot, pressed && { opacity: 0.8 }]} accessibilityRole="button"
                    onPress={() => (filter ? router.push({ pathname: '/maint/jobs', params: filter }) : router.push({ pathname: '/maint/documents', params: { status: k === 'docs_expired' ? 'EXPIRED' : 'EXPIRING' } }))}>
                    <T size="xxl" weight="700" color={on ? '#fff' : color.ink}>{v}</T>
                    <T size="xs" numberOfLines={3} color={on ? 'rgba(255,255,255,0.9)' : color.ink3}>{t(words)}</T>
                  </Pressable>
                );
              })}
            </View>
            <View style={s.regs}>
              {REGS.map(([href, words, icon]) => (
                <Pressable key={href} onPress={() => router.push(href)} style={({ pressed }) => [s.reg, pressed && { opacity: 0.8 }]} accessibilityRole="button">
                  <Ionicons name={icon as never} size={18} color={color.accent} />
                  <T size="sm" weight="600" numberOfLines={2} style={{ flexShrink: 1 }}>{t(words)}</T>
                </Pressable>
              ))}
            </View>
            <Card title={t('Needs attention')} right={<Button small kind="plain" label={t('All jobs')} onPress={() => router.push('/maint/jobs')} />} bodyStyle={{ gap: space.sm }}>
              {h.data.attention.length ? h.data.attention.map((j) => <MaintJobCard key={j.id} j={j} />) : <T muted>{t('Nothing needs attention.')}</T>}
            </Card>
            <Card title={t('Documents to renew')} right={<Button small kind="plain" label={t('Register')} onPress={() => router.push('/maint/documents')} />} bodyStyle={{ gap: space.md }}>
              {h.data.documents.length ? h.data.documents.map((d, i) => (
                <View key={i} style={s.line}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <T weight="600">{d.title}</T>
                    <T size="xs" muted>{d.location_name}{d.asset_name ? ` · ${d.asset_name}` : ''}</T>
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 3 }}>
                    <Badge label={t(d.status === 'EXPIRED' ? 'Expired' : d.status === 'EXPIRING' ? 'Expiring soon' : 'Valid')} tone={d.status === 'EXPIRED' ? 'bad' : d.status === 'EXPIRING' ? 'warn' : 'ok'} />
                    <T size="xs" color={d.days_left < 0 ? color.bad : color.ink3}>{fmtDate(d.expires_on)} · {d.days_left < 0 ? t('{n} days ago', { n: -d.days_left }) : t('in {n} days', { n: d.days_left })}</T>
                  </View>
                </View>
              )) : <T muted>{t('All documents are valid.')}</T>}
            </Card>
            <Card title={t('Mandatory work — next 30 days')} right={<Button small kind="plain" label={t('Schedules')} onPress={() => router.push('/maint/schedules')} />} bodyStyle={{ gap: space.md }}>
              {h.data.upcoming.length ? h.data.upcoming.map((u, i) => (
                <Pressable key={i} style={s.line} disabled={!u.open_job_id} onPress={() => u.open_job_id && router.push({ pathname: '/maint/[id]', params: { id: String(u.open_job_id) } })}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <T weight="600">{u.title}</T>
                    <T size="xs" muted>{u.location_name}{u.asset_name ? ` · ${u.asset_name}` : ''}</T>
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 3 }}>
                    <T size="sm" weight="600">{fmtDate(u.next_due)}</T>
                    {u.open_job_id ? <Badge label={t('Job open')} tone="ok" /> : null}
                  </View>
                </Pressable>
              )) : <T muted>{t('Nothing scheduled.')}</T>}
            </Card>
          </>
        )}
      </ScrollView>
      <View style={[s.fabs, { bottom: insets.bottom + space.lg }]}>
        <Pressable onPress={() => router.push('/maint/new')} style={s.fab} accessibilityRole="button">
          <Ionicons name="add" size={20} color="#fff" /><T weight="700" color="#fff">{t('New job')}</T>
        </Pressable>
      </View>
    </>
  );
}

// The supervisor's registers (the website's side menu).
const REGS: [string, string, string][] = [
  ['/maint/schedules', 'Schedules', 'calendar'], ['/maint/documents', 'Licenses & Documents', 'document-text'], ['/maint/assets', 'Vehicles & Equipment', 'car'],
  ['/maint/technicians', 'Technicians', 'people'], ['/maint/costs', 'Costs', 'cash'],
];

const s = StyleSheet.create({
  regs: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  reg: { flexGrow: 1, flexBasis: '45%', flexDirection: 'row', alignItems: 'center', gap: 8, padding: space.md, borderRadius: radius.lg, backgroundColor: color.panel, borderWidth: 1, borderColor: color.line },
  wrap: { padding: space.lg, gap: space.md, paddingBottom: 60 },
  seg: { flexDirection: 'row', gap: 6 },
  segBtn: { paddingHorizontal: 16, height: 34, borderRadius: 17, justifyContent: 'center', backgroundColor: color.panel, borderWidth: 1, borderColor: color.line2 },
  segOn: { backgroundColor: color.accent, borderColor: color.accent },
  empty: { alignItems: 'center', gap: space.sm, paddingVertical: 50, paddingHorizontal: space.xl },
  secHead: { flexDirection: 'row', alignItems: 'baseline', gap: 6, marginTop: space.sm },
  nothing: { padding: space.lg, borderRadius: 14, borderWidth: 1, borderStyle: 'dashed', borderColor: color.line2, alignItems: 'center' },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tile: { width: '31.5%', flexGrow: 1, minHeight: 92, padding: space.md, gap: 4, borderRadius: radius.lg, backgroundColor: color.panel, borderWidth: 1, borderColor: color.line },
  tileHot: { backgroundColor: color.accent, borderColor: color.accent },
  line: { flexDirection: 'row', gap: space.md, alignItems: 'center' },
  fabs: { position: 'absolute', start: space.lg, end: space.lg, flexDirection: 'row' },
  fab: { flex: 1, height: 50, borderRadius: 25, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: color.accent, boxShadow: '0 10px 22px -10px rgba(52,38,22,0.6)' },
});
