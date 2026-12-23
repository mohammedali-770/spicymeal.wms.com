// Dashboard, native (the website's #/dashboard, administrator and CFO): this month so far against the same days last
// month, stock and what is owed, what is waiting for someone, the last 14 days issued to branches, the top branches and
// the budgets. Each figure opens the screen behind it.
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { openScreen } from '@/components/Launcher';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { Button, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { monthName, sar } from '@/lib/me-core';
import { barHeights, dashTiles, waitingRows, type Dashboard } from '@/lib/report-core';
import { useSession } from '@/lib/session';
import { color, radius, shadow, space } from '@/lib/theme';

export default function DashboardScreen() {
  const { t, lang, user } = useSession();
  const role = user?.role ?? '';
  const r = useQuery({ queryKey: ['reports', 'dashboard'], queryFn: () => api<Dashboard>('GET', '/api/dashboard') });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const open = (href: string) => openScreen(href, role);
  const d = r.data;
  const trend = d?.trend ?? [];
  const h = barHeights(trend.map((x) => x.value_h));
  return (
    <Screen>
      <TopBar title={t('Dashboard')} icon="speedometer" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Dashboard')} sub={d ? `${monthName(d.month, lang)} · ${t('this month so far, compared with the same days last month')}` : undefined} icon="speedometer" />
        <View style={[os.row, { flexWrap: 'wrap' }]}><Button small kind="plain" icon="podium-outline" label={t('Branch scorecard')} onPress={() => router.push('/reports/scorecard')} /></View>
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : d ? <>
          <View style={s.grid}>
            {dashTiles(d, role).map((x) => {
              const body = <>
                <T size="lg" weight="700" color={x.hot ? '#fff' : color.ink} numberOfLines={1}>{x.value}</T>
                <T size="xs" weight="500" color={x.hot ? 'rgba(255,255,255,0.9)' : color.ink2} numberOfLines={2}>{t(x.phrase)}</T>
                {x.delta === 'none' ? <T size="xs" muted>{t('No figure last month')}</T>
                  : x.delta ? <T size="xs" weight="600" color={x.delta.pct === 0 ? color.ink3 : x.delta.good ? color.ok : color.bad}>{x.delta.pct === 0 ? t('Same as last month') : `${x.delta.pct > 0 ? '▲' : '▼'} ${Math.abs(x.delta.pct)}% ${t('vs last month')}`}</T> : null}
                {x.key === 'owed' ? <T size="xs" weight="600" color={x.hot ? '#fff' : color.ink3}>{d.overdue_h ? `${t('Overdue')}: ${sar(d.overdue_h)}` : t('Nothing overdue')}</T> : null}
              </>;
              return x.href ? <Pressable key={x.key} onPress={() => open(x.href)} accessibilityRole="button" style={({ pressed }) => [s.tile, x.hot && s.hot, pressed && { opacity: 0.85 }]}>{body}</Pressable>
                : <View key={x.key} style={[s.tile, x.hot && s.hot]}>{body}</View>;
            })}
          </View>
          {d.missing_costs ? <Note tone="warn">{t('Some items have no cost price, so the money figures are lower than the truth. Accounts can add the prices in Item Costs.')}</Note> : null}
          <Card title={t('Issued to branches, last 14 days')}>
            {trend.length ? <>
              <View style={s.chart} accessible accessibilityLabel={t('Value issued per day')}>
                {trend.map((x, i) => (
                  <View key={x.date} style={s.col}>
                    <View style={{ flex: 1, justifyContent: 'flex-end', width: '100%' }}><View style={[s.bar, { height: `${Math.max(h[i] * 100, x.value_h ? 3 : 0)}%` }]} /></View>
                    <T size="xs" muted>{x.date.slice(8)}</T>
                  </View>
                ))}
              </View>
              {(() => { const top = trend.reduce((a, x) => (x.value_h > a.value_h ? x : a), trend[0]); return <T size="xs" muted>{`${t('Highest')}: ${fmtDate(top.date)} · ${sar(top.value_h)} · ${top.orders} ${t('Orders')}`}</T>; })()}
            </> : <T muted>—</T>}
          </Card>
          <Card title={t('Waiting for someone')} bodyStyle={{ gap: 0 }}>
            {waitingRows(d).map(([n, label, href]) => (
              <Pressable key={label} disabled={!n || !href} onPress={() => open(href)} style={os.line} accessibilityRole={n && href ? 'button' : undefined}>
                <T style={{ flex: 1 }}>{t(label)}</T><T weight="700" color={n ? color.ink : color.ink3}>{String(n)}</T>
              </Pressable>
            ))}
          </Card>
          <Card title={t('Top branches this month')} bodyStyle={{ gap: 0 }}>
            {d.top_branches.length ? d.top_branches.map((b) => <View key={b.branch_name} style={os.line}><T weight="600" style={{ flex: 1 }}>{b.branch_name}</T><T>{sar(b.total_value_h)}</T></View>)
              : <Empty icon="podium-outline" text={t('No valued issues yet this month.')} />}
          </Card>
          <Card title={t('Budgets this month')} bodyStyle={{ gap: space.sm }}>
            {d.budgets.length ? d.budgets.map((a) => (
              <View key={a.area} style={{ gap: 4 }}>
                <View style={os.row}><T weight="600" style={{ flex: 1 }}>{t(a.label)}</T><T size="sm" weight="700" color={a.over ? color.bad : color.ink2}>{`${a.used_pct ?? 0}%`}</T></View>
                <View style={s.track}><View style={{ width: `${Math.min(a.used_pct ?? 0, 100)}%`, height: 8, backgroundColor: a.over ? color.bad : (a.used_pct ?? 0) >= 85 ? color.gold400 : color.ok }} /></View>
                <T size="xs" muted>{`${sar(a.spent_h + a.on_order_h)} / ${a.budget_h == null ? '—' : sar(a.budget_h)}`}</T>
              </View>
            )) : <T muted>{t('No budgets set yet. The CFO sets them in Budgets.')}</T>}
          </Card>
        </> : null}
      </ScrollView>
    </Screen>
  );
}

const s = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tile: { flexGrow: 1, flexBasis: '45%', minHeight: 92, backgroundColor: '#fff', borderRadius: radius.lg, padding: space.md, gap: 2, borderWidth: 1, borderColor: color.line, ...shadow.card },
  hot: { backgroundColor: color.accent, borderColor: color.accent },
  chart: { flexDirection: 'row', alignItems: 'flex-end', height: 140, gap: 3 },
  col: { flex: 1, alignItems: 'center', height: '100%', gap: 2 },
  bar: { width: '100%', borderTopLeftRadius: 3, borderTopRightRadius: 3, backgroundColor: color.accent },
  track: { height: 8, borderRadius: 4, backgroundColor: color.line, overflow: 'hidden' },
});
