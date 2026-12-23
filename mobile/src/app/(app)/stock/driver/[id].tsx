// One driver (the website's #/drivers/:id): figures for the period, give a task, edit details, tasks and deliveries.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { DateTimeField } from '@/components/DateTimeField';
import { Failed, OrderBadge, os } from '@/components/OrdersUi';
import { DateRange, Stat, Stats, Toggle } from '@/components/StockUi';
import { Badge, Button, Card, Field, Loading, Screen, SourceTag, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import { addDays, taskBadge, type DProfile } from '@/lib/stock-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

const hhmm = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString('en-GB', { timeZone: 'Asia/Riyadh', hour: '2-digit', minute: '2-digit' }) : '—');

export default function DriverProfile() {
  const p = useLocalSearchParams<{ id: string; from?: string; to?: string }>();
  const { t, user } = useSession();
  const qc = useQueryClient();
  const today = user?.today ?? riyadhToday();
  const [from, setFrom] = useState(p.from ?? addDays(today, -30));
  const [to, setTo] = useState(p.to ?? today);
  const q = useQuery({ queryKey: ['drivers', 'profile', p.id, from, to], queryFn: () => api<DProfile>('GET', `/api/drivers/${p.id}/profile?from=${from}&to=${to}`) });
  const d = q.data?.driver;
  const [task, setTask] = useState({ title: '', details: '', due_date: today });
  const [ed, setEd] = useState({ name: '', phone: '', active: true });
  const [busy, setBusy] = useState('');
  useEffect(() => { if (d) setEd({ name: d.name, phone: d.phone ?? '', active: !!d.active }); }, [d]);

  const run = async (key: string, fn: () => Promise<unknown>, done: string) => {
    setBusy(key);
    try { await fn(); await qc.invalidateQueries({ queryKey: ['drivers'] }); Alert.alert(done); }
    catch (e) { Alert.alert(t('Not saved'), t((e as Error).message)); } finally { setBusy(''); }
  };
  const give = () => run('task', async () => {
    await api('POST', '/api/tasks', { ...task, driver_id: Number(p.id) });
    setTask({ title: '', details: '', due_date: today });
  }, t('Task given to {name}', { name: d?.name ?? '' }));
  const save = () => run('ed', () => api('PUT', `/api/drivers/${p.id}`, ed), t('Saved'));
  const cancel = (id: number) => Alert.alert(t('Cancel this task?'), '', [
    { text: t('Keep'), style: 'cancel' },
    { text: t('Cancel task'), style: 'destructive', onPress: () => { void run('c' + id, () => api('POST', `/api/tasks/${id}/cancel`, {}), t('Task cancelled')); } },
  ]);

  return (
    <Screen>
      <TopBar title={d?.name ?? t('Driver')} icon="car" onBack={() => (router.canGoBack() ? router.back() : router.replace('/stock/drivers'))} />
      {q.isPending ? <Loading /> : q.isError ? <Failed error={q.error} retry={() => { void q.refetch(); }} /> : q.data && d ? (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 60 }]} keyboardShouldPersistTaps="handled"
            refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }} tintColor={color.accent} />}>
            <T muted>{[d.phone, d.login ?? t('no login')].filter(Boolean).join(' · ')}</T>
            <DateRange from={from} to={to} onChange={(a, b) => { setFrom(a); setTo(b); }} />
            <Stats>
              <Stat value={d.delivered + ' / ' + d.stops} label={t('Stops delivered')} />
              <Stat value={String(d.diff_orders)} label={t('Orders with receiving differences')} hot={!!d.diff_orders} />
              <Stat value={String(d.units_short)} label={t('Units short (sent − received)')} hot={!!d.units_short} />
              <Stat value={d.tasks_done + ' / ' + d.tasks_assigned} label={t('Tasks done')} />
              <Stat value={String(d.tasks_overdue)} label={t('Tasks overdue')} hot={!!d.tasks_overdue} />
              <Stat value={d.avg_task_hours == null ? '—' : d.avg_task_hours + ' h'} label={t('Avg time to finish a task')} />
            </Stats>
            <Card title={t('Give a task')}>
              <Field required label={t('Task')} value={task.title} onChangeText={(v) => setTask((o) => ({ ...o, title: v }))} maxLength={120} placeholder={t('e.g. Pick up cups from ABC Food')} />
              <Field label={t('Details (optional)')} value={task.details} onChangeText={(v) => setTask((o) => ({ ...o, details: v }))} multiline style={{ minHeight: 64 }} />
              <View style={[os.row, { alignItems: 'center' }]}>
                <T size="sm" weight="500" color={color.ink2}>{t('Due date')}</T>
                <DateTimeField mode="date" label={t('Due date')} value={task.due_date} onChange={(v) => setTask((o) => ({ ...o, due_date: v ?? '' }))} />
                <View style={{ flex: 1 }} />
              </View>
              <Button label={t('Assign task')} icon="send" onPress={() => { void give(); }} busy={busy === 'task'} disabled={!task.title.trim()} />
            </Card>
            <Card title={t('Driver details')}>
              <Field required label={t('Name')} value={ed.name} onChangeText={(v) => setEd((o) => ({ ...o, name: v }))} />
              <Field label={t('Phone')} value={ed.phone} onChangeText={(v) => setEd((o) => ({ ...o, phone: v }))} keyboardType="phone-pad" />
              <View style={os.row}>
                <Toggle on={ed.active} onChange={(v) => setEd((o) => ({ ...o, active: v }))} label={t('Active')} />
                <View style={{ flex: 1 }} />
                <Button small kind="plain" label={t('Save')} onPress={() => { void save(); }} busy={busy === 'ed'} disabled={!ed.name.trim()} />
              </View>
            </Card>
            <Card title={t('Tasks')}>
              {q.data.tasks.map((x) => {
                const [word, tone] = taskBadge(x);
                return (
                  <View key={x.id} style={{ gap: 3, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: color.line }}>
                    <View style={os.row}>
                      <T weight="600" style={{ flex: 1 }}>{x.title}</T>
                      <Badge label={t(word)} tone={tone} />
                    </View>
                    {x.details ? <T size="sm">{x.details}</T> : null}
                    <T size="xs" muted>{[
                      x.due_date ? t('Due {date}', { date: fmtDate(x.due_date) }) : null,
                      t('Given {at}', { at: fmtDateTime(x.created_at) }),
                      x.done_at ? t('Finished {at}', { at: fmtDateTime(x.done_at) }) : null,
                    ].filter(Boolean).join(' · ')}</T>
                    {x.done_note ? <T size="sm" muted>{t('Driver note') + ': ' + x.done_note}</T> : null}
                    {x.status === 'OPEN' ? <View style={{ alignItems: 'flex-start' }}><Button small kind="plain" label={t('Cancel task')} onPress={() => cancel(x.id)} busy={busy === 'c' + x.id} /></View> : null}
                  </View>
                );
              })}
              {!q.data.tasks.length ? <T muted>{t('No tasks yet.')}</T> : null}
            </Card>
            <Card title={t('Deliveries')}>
              <T size="sm" muted>{t('Differences are what branches reported at receiving')}</T>
              {q.data.deliveries.map((o) => (
                <Pressable key={o.id} accessibilityRole="link" onPress={() => router.push({ pathname: '/orders/[id]', params: { id: String(o.id) } })}
                  style={({ pressed }) => [{ gap: 4, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: color.line }, pressed && { opacity: 0.6 }]}>
                  <View style={os.row}>
                    <T weight="600" style={{ flex: 1 }} numberOfLines={1}>{o.sequence + '. ' + o.branch_name}</T>
                    <SourceTag code={o.source_code} />
                    <OrderBadge status={o.status} diffs={o.discrepancies} />
                  </View>
                  <T size="xs" muted>{[
                    fmtDate(o.order_date),
                    t('Loaded {time}', { time: hhmm(o.dispatched_at) }),
                    t('Delivered {time}', { time: hhmm(o.delivered_at) }),
                    o.status === 'RECEIVED' ? t('Units short: {n}', { n: o.net_short }) : null,
                  ].filter(Boolean).join(' · ')}</T>
                </Pressable>
              ))}
              {!q.data.deliveries.length ? <T muted>{t('No deliveries in this period.')}</T> : null}
            </Card>
          </ScrollView>
        </KeyboardAvoidingView>
      ) : null}
    </Screen>
  );
}
