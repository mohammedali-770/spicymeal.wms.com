import { useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { AwardCards } from '@/components/AwardCards';
import { Badge, Button, Card, CardDivider, Loading, Note, PageHead, Screen, SectionTitle, SourceTag, T, TopBar, ui } from '@/components/ui';
import type { DriverRoute, Line, Pickup, Stop } from '@/lib/api';

const stopKey = (o: Stop) => `${o.branch_id}-${o.order_date}`;
import { isHidden } from '@/lib/apps';
import { fmtDate } from '@/lib/format';
import { applyPending, isStopRoute } from '@/lib/queue';
import { useSession } from '@/lib/session';
import { color, font, grad, space } from '@/lib/theme';
import { hhmm, useCached } from '@/lib/useCached';

// The driver's day, laid out like the website's "Today's route" (DriverToday in public/app.js).
export default function DriverToday() {
  const { t, send, pending, online, user } = useSession();
  const q = useCached<DriverRoute>('driver.route', '/api/driver/route', isStopRoute);
  const qc = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);

  const body = () => {
    if (q.isPending) return <Loading />;
    if (q.isError || !q.data) {
      return (
        <View style={s.wrap}>
          <Note tone="bad">{t(q.error?.message || 'Something went wrong')}</Note>
          <Button label={t('Try again')} onPress={() => { void q.refetch(); }} />
        </View>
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
      Alert.alert(t('Everything loaded?'), t('The orders for {name} will be marked as on the way.', { name: p.branches.join(' · ') }), [
        { text: t('Cancel'), style: 'cancel' },
        { text: t('Yes, loaded'), onPress: () => act(`load-${p.warehouse_id}-${p.order_date}`, { method: 'POST', path: '/api/driver/pickup', body: { source: p.warehouse_id, date: p.order_date }, label: 'Loaded' }, 'Loaded — on the way') },
      ]);
    };
    const deliver = (o: Stop) => {
      Alert.alert(t('Delivered to {name}?', { name: o.branch_name }), t('The branch will count and confirm the quantities.'), [
        { text: t('Cancel'), style: 'cancel' },
        { text: t('Yes, delivered'), onPress: () => act(`deliver-${stopKey(o)}`, { method: 'POST', path: '/api/driver/stops/delivered', body: { branch_id: o.branch_id, date: o.order_date }, label: `Delivered to ${o.branch_name}` }, 'Delivered') },
      ]);
    };
    const factory = (code: string) => code?.toUpperCase().startsWith('F');

    return (
      <ScrollView
        contentContainerStyle={s.wrap}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }} tintColor={color.accent} />}
      >
        <PageHead
          icon="bus"
          title={t("Today's route")}
          sub={`${r.driver.name} · ${fmtDate(r.today)}`}
          updatedAt={hhmm(q.data.savedAt ?? new Date(q.dataUpdatedAt).toISOString())}
          onRefresh={() => { void q.refetch(); }}
          refreshing={q.isRefetching}
        />
        {!online ? <Note tone="warn">{t('Offline. Changes will be sent when you are back online.')}</Note> : null}
        {pending.length ? <Note tone="info">{t('Waiting to send: {n}', { n: pending.length })}</Note> : null}
        {q.data.savedAt ? <Note tone="info">{t('Showing what was saved at {t}', { t: hhmm(q.data.savedAt) })}</Note> : null}

        {r.open_tasks && !isHidden(user, '#/tasks') ? (
          <Note tone="warn" action={<Button small kind="plain" label={t('View tasks')} onPress={() => router.navigate('/driver/tasks')} />}>
            {r.open_tasks === 1 ? t('You have 1 open task') : t('You have {n} open tasks', { n: r.open_tasks })}
          </Note>
        ) : null}

        {r.pickups.length ? <SectionTitle>1 · {t('Pick up')}</SectionTitle> : null}
        {r.pickups.map((p) => (
          <Card
            key={`${p.warehouse_id}-${p.order_date}`}
            title={<View style={[ui.row, { flexShrink: 1 }]}><SourceTag code={p.source_code} /><T size="md" weight="600" style={{ flexShrink: 1 }}>{factory(p.source_code) ? t('Load at the factory') : t('Load at the warehouse')}</T></View>}
            right={<T size="sm" muted>{fmtDate(p.order_date)}</T>}
          >
            <T muted>{t('Sections: {list}', { list: p.sections.join(' · ') })}</T>
            <T muted>{t('For: {name}', { name: p.branches.join(' · ') })}</T>
            <Lines lines={p.totals} />
            <CardDivider />
            <Button
              icon="checkmark"
              label={p.branches.length === 1 ? t('Loaded — 1 branch') : t('Loaded — {n} branches', { n: p.branches.length })}
              busy={busy === `load-${p.warehouse_id}-${p.order_date}`}
              onPress={() => load(p)}
            />
          </Card>
        ))}

        <SectionTitle extra={todo.length ? <T size="lg" muted>({t('{n} to go', { n: todo.length })})</T> : null}>
          {r.pickups.length ? '2 · ' : ''}{t('Deliveries')}
        </SectionTitle>
        {todo.length ? todo.map((o) => <StopCard key={stopKey(o)} o={o} today={r.today} busy={busy === `deliver-${stopKey(o)}`} onDeliver={() => deliver(o)} />)
          : <Card><T muted style={{ textAlign: 'center' }}>{t('Nothing left to deliver.')}</T></Card>}

        {done.length ? (
          <Card title={t('Delivered today')} right={<T size="sm" muted>{done.length}</T>} bodyStyle={{ paddingVertical: 0, gap: 0 }}>
            {done.map((o, i) => (
              <View key={stopKey(o)} style={[ui.row, s.doneRow, i > 0 && s.rowLine]}>
                <T weight="600" color={color.ink3} style={ui.grow} numberOfLines={1}>{o.branch_name}</T>
                <T size="sm" muted numberOfLines={1} style={{ flexShrink: 1 }}>{o.parts.map((x) => x.section).join(' · ')}</T>
                <T muted style={{ minWidth: 44, textAlign: 'right', fontVariant: ['tabular-nums'] }}>{o.delivered_at ? hhmm(o.delivered_at) : '✓'}</T>
              </View>
            ))}
          </Card>
        ) : null}
        <AwardCards />
      </ScrollView>
    );
  };

  return (
    <Screen>
      <TopBar title={t('My Day')} icon="home" />
      {body()}
    </Screen>
  );
}

function StopCard({ o, today, busy, onDeliver }: { o: Stop; today: string; busy: boolean; onDeliver: () => void }) {
  const { t, lang } = useSession();
  const [open, setOpen] = useState(o.stage === 'ON_THE_WAY');
  const units = o.parts.reduce((a, x) => a + x.lines.reduce((b, l) => b + l.quantity, 0), 0);
  const items = o.parts.reduce((a, x) => a + x.lines.length, 0);
  const canDeliver = o.parts.some((x) => x.stage === 'ON_THE_WAY');
  return (
    <Card
      title={(
        <View style={[ui.row, { flexShrink: 1 }]}>
          <LinearGradient colors={grad.lacquer.colors} locations={grad.lacquer.locations} style={s.seq}>
            <T size="sm" weight="700" color="#fff">{o.sequence}</T>
          </LinearGradient>
          <T size="md" weight="600" numberOfLines={1} style={{ flexShrink: 1 }}>{o.branch_name}</T>
        </View>
      )}
      right={<Badge tone={o.stage === 'TO_LOAD' ? 'warn' : 'teal'} label={o.stage === 'TO_LOAD' ? t('To load') : t('On the way')} />}
    >
      <View style={[ui.row, { flexWrap: 'wrap', gap: 6 }]}>
        {o.parts.map((x) => <View key={x.id} style={[ui.row, s.chip]}><SourceTag code={x.source_code} /><T size="sm">{x.section}</T></View>)}
      </View>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} hitSlop={8} style={[ui.row, { gap: 6 }]}>
        <T size="xs">{open ? '▼' : lang === 'ar' ? '◀' : '▶'}</T>
        <T weight="600">{t('{n} items · {u} units', { n: items, u: units })}{o.order_date !== today ? ` · ${fmtDate(o.order_date)}` : ''}</T>
      </Pressable>
      {open ? o.parts.map((x) => (
        <View key={x.id}>
          <T size="sm" muted style={{ marginTop: 6 }}>{x.section}{x.stage === 'TO_LOAD' ? ` — ${t('not loaded yet')}` : ''}</T>
          <Lines lines={x.lines} />
        </View>
      )) : null}
      <CardDivider />
      {canDeliver
        ? <Button kind="dark" label={t('Delivered to {name}', { name: o.branch_name })} busy={busy} onPress={onDeliver} />
        : <T muted>{t('Load it at the pickup first.')}</T>}
    </Card>
  );
}

// Item lines as on the website: code, English and Arabic name, quantity on the end.
function Lines({ lines }: { lines: Line[] }) {
  const { lang } = useSession();
  return (
    <View>
      {lines.map((l, i) => (
        <View key={l.item_code} style={[ui.row, s.line, i > 0 && s.rowLine]}>
          <T style={ui.grow}>
            <T size="sm" color={color.ink2}>{l.item_code}  </T>
            {lang === 'ar' && l.item_name_ar ? l.item_name_ar : l.item_name}
            {lang !== 'ar' && l.item_name_ar ? <T size="sm" color={color.ink2} style={{ fontFamily: font('ar') }}>  {l.item_name_ar}</T> : null}
          </T>
          <T weight="700" size="md" style={{ fontVariant: ['tabular-nums'] }}>{l.quantity}</T>
        </View>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { padding: space.lg, gap: space.md, paddingBottom: space.xxl },
  seq: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', boxShadow: '0 4px 10px -4px rgba(200,16,46,0.7)' },
  line: { paddingVertical: 9 },
  rowLine: { borderTopWidth: 1, borderTopColor: color.line },
  doneRow: { paddingVertical: 12, gap: space.md },
  chip: { gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999, backgroundColor: color.panel2, borderWidth: 1, borderColor: color.line },
});
