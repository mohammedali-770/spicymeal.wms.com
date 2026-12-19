import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { Badge, Banner, Button, Card, Loading, Screen, T, ui } from '@/components/ui';
import type { DriverRoute, Line, Pickup, Stop } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { applyPending } from '@/lib/queue';
import { useSession } from '@/lib/session';
import { color, radius, space } from '@/lib/theme';
import { hhmm, useCached } from '@/lib/useCached';

// The driver's day: what to load at each pickup, then the stops in order. Mirrors DriverToday on the website.
export default function DriverToday() {
  const { t, lang, send, pending, online } = useSession();
  const q = useCached<DriverRoute>('driver.route', '/api/driver/route');
  const qc = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);

  if (q.isPending) return <Screen><Loading /></Screen>;
  if (q.isError || !q.data) {
    return (
      <Screen>
        <View style={{ padding: space.lg, gap: space.md }}>
          <Banner tone="bad">{t(q.error?.message || 'Something went wrong')}</Banner>
          <Button label={t('Try again')} onPress={() => q.refetch()} />
        </View>
      </Screen>
    );
  }

  const r = applyPending(q.data.data, pending);
  const todo = r.stops.filter((x) => x.stage !== 'DELIVERED');
  const done = r.stops.filter((x) => x.stage === 'DELIVERED');

  const act = async (key: string, action: Parameters<typeof send>[0], doneMsg: string) => {
    setBusy(key);
    try {
      const how = await send(action);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      if (how === 'queued') Alert.alert(t(doneMsg), t('Saved on the phone. It will be sent when you are back online.'));
      else await qc.invalidateQueries({ queryKey: ['driver.route'] });
    } catch (e) {
      Alert.alert(t('Something went wrong'), t((e as Error).message));
      await qc.invalidateQueries({ queryKey: ['driver.route'] });
    } finally { setBusy(null); }
  };

  const load = (p: Pickup) => {
    const n = p.order_ids.length;
    Alert.alert(t('Everything loaded?'), t('{n} orders will be marked as on the way.', { n }), [
      { text: t('Cancel'), style: 'cancel' },
      { text: t('Yes, loaded'), onPress: () => act(`load-${p.warehouse_id}-${p.order_date}`, { method: 'POST', path: '/api/driver/pickup', body: { source: p.warehouse_id, date: p.order_date }, label: 'Loaded' }, 'Loaded — on the way') },
    ]);
  };
  const deliver = (o: Stop) => {
    Alert.alert(t('Delivered to {name}?', { name: o.branch_name }), t('The branch will count and confirm the quantities.'), [
      { text: t('Cancel'), style: 'cancel' },
      { text: t('Yes, delivered'), onPress: () => act(`deliver-${o.id}`, { method: 'POST', path: `/api/driver/orders/${o.id}/delivered`, body: {}, label: `Delivered to ${o.branch_name}` }, 'Delivered') },
    ]);
  };

  const sourceLabel = (code: string) => (code?.startsWith('F') ? t('Load at the factory') : t('Load at the warehouse'));

  return (
    <Screen>
      {!online ? <Banner>{t('Offline. Changes will be sent when you are back online.')}</Banner> : null}
      {pending.length ? <Banner tone="info">{t('Waiting to send: {n}', { n: pending.length })}</Banner> : null}
      {q.data.savedAt ? <Banner tone="info">{t('Showing what was saved at {t}', { t: hhmm(q.data.savedAt) })}</Banner> : null}
      <ScrollView
        contentContainerStyle={s.wrap}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }} tintColor={color.accent} />}
      >
        <View>
          <T size="xxl" bold>{t("Today's route")}</T>
          <T muted>{r.driver.name} · {fmtDate(r.today, lang)}</T>
        </View>

        {r.open_tasks ? (
          <Pressable accessibilityRole="link" onPress={() => router.navigate('/driver/tasks')}>
            <Banner tone="warn">{r.open_tasks === 1 ? t('You have 1 open task') : t('You have {n} open tasks', { n: r.open_tasks })}</Banner>
          </Pressable>
        ) : null}

        {r.pickups.length ? <T size="lg" bold>1 · {t('Pick up')}</T> : null}
        {r.pickups.map((p) => (
          <Card key={`${p.warehouse_id}-${p.order_date}`}>
            <View style={ui.row}>
              <T bold size="lg" style={ui.grow}>{sourceLabel(p.source_code)}</T>
              <T muted>{fmtDate(p.order_date, lang)}</T>
            </View>
            <T muted>{t('For: {name}', { name: p.branches.join(' · ') })}</T>
            <Lines lines={p.totals} />
            <Button
              label={p.order_ids.length === 1 ? t('Loaded — 1 order') : t('Loaded — {n} orders', { n: p.order_ids.length })}
              busy={busy === `load-${p.warehouse_id}-${p.order_date}`}
              onPress={() => load(p)}
            />
          </Card>
        ))}

        <View style={ui.row}>
          <T size="lg" bold>{r.pickups.length ? '2 · ' : ''}{t('Deliveries')}</T>
          {todo.length ? <T muted>({t('{n} to go', { n: todo.length })})</T> : null}
        </View>
        {todo.length ? todo.map((o) => <StopCard key={o.id} o={o} today={r.today} busy={busy === `deliver-${o.id}`} onDeliver={() => deliver(o)} />)
          : <Card><T muted>{t('Nothing left to deliver.')}</T></Card>}

        {done.length ? (
          <Card>
            <T bold>{t('Delivered today')} · {done.length}</T>
            {done.map((o) => (
              <View key={o.id} style={[ui.row, s.doneRow]}>
                <T style={ui.grow}>{o.branch_name}</T>
                <T muted>{o.delivered_at ? hhmm(o.delivered_at) : '✓'}</T>
              </View>
            ))}
          </Card>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

function StopCard({ o, today, busy, onDeliver }: { o: Stop; today: string; busy: boolean; onDeliver: () => void }) {
  const { t, lang } = useSession();
  const [open, setOpen] = useState(o.stage === 'ON_THE_WAY');
  const units = o.lines.reduce((a, l) => a + l.quantity, 0);
  return (
    <Card>
      <View style={ui.row}>
        <View style={s.seq}><T bold style={{ color: color.onAccent }}>{o.sequence}</T></View>
        <T bold size="lg" style={ui.grow} numberOfLines={2}>{o.branch_name}</T>
        <Badge label={o.stage === 'TO_LOAD' ? t('To load') : t('On the way')} tone={o.stage === 'TO_LOAD' ? 'plain' : 'info'} />
      </View>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} hitSlop={8}>
        <T muted>{open ? '▾' : lang === 'ar' ? '◂' : '▸'} {t('{n} items · {u} units', { n: o.lines.length, u: units })}{o.order_date !== today ? ` · ${fmtDate(o.order_date, lang)}` : ''}</T>
      </Pressable>
      {open ? <Lines lines={o.lines} /> : null}
      {o.stage === 'ON_THE_WAY' ? <Button kind="dark" label={t('Delivered to {name}', { name: o.branch_name })} busy={busy} onPress={onDeliver} /> : null}
      {o.stage === 'TO_LOAD' ? <T muted>{t('Load it at the pickup first.')}</T> : null}
    </Card>
  );
}

function Lines({ lines }: { lines: Line[] }) {
  const { lang } = useSession();
  return (
    <View style={s.lines}>
      {lines.map((l) => (
        <View key={l.item_code} style={[ui.row, s.line]}>
          <T size="xs" muted style={s.code}>{l.item_code}</T>
          <T style={ui.grow}>{lang === 'ar' && l.item_name_ar ? l.item_name_ar : l.item_name}</T>
          <T bold size="lg">{l.quantity}</T>
        </View>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { padding: space.lg, gap: space.md, paddingBottom: space.xxl },
  seq: { minWidth: 30, height: 30, borderRadius: 15, backgroundColor: color.accent, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  lines: { backgroundColor: color.sunk, borderRadius: radius.md, paddingHorizontal: space.md },
  line: { paddingVertical: space.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: color.line2 },
  code: { minWidth: 48, fontVariant: ['tabular-nums'] },
  doneRow: { paddingVertical: space.xs },
});
