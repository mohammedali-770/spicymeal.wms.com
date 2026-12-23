// "Drivers" (the website's #/drivers): deliveries, receiving differences and tasks per driver, and adding a driver.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Failed, os } from '@/components/OrdersUi';
import { DateRange } from '@/components/StockUi';
import { Badge, Button, Card, Field, Loading, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { riyadhToday } from '@/lib/inbox-core';
import { addDays, pct, type DriverStat } from '@/lib/stock-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

export default function Drivers() {
  const p = useLocalSearchParams<{ from?: string; to?: string }>();
  const { t, user } = useSession();
  const qc = useQueryClient();
  const today = user?.today ?? riyadhToday();
  const [from, setFrom] = useState(p.from ?? addDays(today, -30));
  const [to, setTo] = useState(p.to ?? today);
  const q = useQuery({ queryKey: ['drivers', from, to], queryFn: () => api<{ drivers: DriverStat[] }>('GET', `/api/drivers/stats?from=${from}&to=${to}`) });
  const [nd, setNd] = useState({ name: '', phone: '', email: '', password: '' });
  const [busy, setBusy] = useState(false);
  const add = async () => {
    if (!nd.name.trim()) return;
    if (nd.password && nd.password.length < 8) return Alert.alert(t('Password must be at least 8 characters'));
    setBusy(true);
    try {
      await api('POST', '/api/drivers', nd);
      setNd({ name: '', phone: '', email: '', password: '' });
      await qc.invalidateQueries({ queryKey: ['drivers'] });
      Alert.alert(t('Driver added'));
    } catch (e) { Alert.alert(t('Not saved'), t((e as Error).message)); } finally { setBusy(false); }
  };
  const set = (k: keyof typeof nd) => (v: string) => setNd((o) => ({ ...o, [k]: v }));

  return (
    <Screen>
      <TopBar title={t('Drivers')} icon="car" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 60 }]} keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }} tintColor={color.accent} />}>
          <T muted>{t('Deliveries, receiving differences and tasks per driver')}</T>
          <DateRange from={from} to={to} onChange={(a, b) => { setFrom(a); setTo(b); }} />
          {q.isPending ? <Loading /> : q.isError ? <Failed error={q.error} retry={() => { void q.refetch(); }} /> : (q.data?.drivers ?? []).map((d) => (
            <Pressable key={d.id} accessibilityRole="link" onPress={() => router.push({ pathname: '/stock/driver/[id]', params: { id: String(d.id), from, to } })}
              style={({ pressed }) => [pressed && { opacity: 0.6 }, !d.active && { opacity: 0.55 }]}>
              <Card>
                <View style={os.row}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <T weight="700" size="md">{d.name}</T>
                    <T size="xs" muted>{[d.phone, d.login ?? t('— no login')].filter(Boolean).join(' · ')}</T>
                  </View>
                  {!d.active ? <Badge label={t('Inactive')} /> : null}
                </View>
                <View style={[os.row, { flexWrap: 'wrap', gap: 14 }]}>
                  <Fig v={d.delivered + ' / ' + d.stops} l={t('Delivered')} />
                  <Fig v={String(d.diff_orders) + (d.received ? ' (' + pct(d.diff_orders, d.received) + ')' : '')} l={t('Orders with differences')} hot={!!d.diff_orders} />
                  <Fig v={String(d.units_short)} l={t('Units short')} hot={!!d.units_short} />
                  <Fig v={d.tasks_done + ' / ' + d.tasks_assigned} l={t('Tasks done')} />
                  <Fig v={String(d.tasks_open)} l={t('Open')} />
                  <Fig v={String(d.tasks_overdue)} l={t('Overdue')} hot={!!d.tasks_overdue} />
                  <Fig v={d.avg_task_hours == null ? '—' : d.avg_task_hours + ' h'} l={t('Avg task time')} />
                </View>
              </Card>
            </Pressable>
          ))}
          {q.data && !q.data.drivers.length ? <Card><T muted>{t('No drivers yet.')}</T></Card> : null}
          <Card title={t('Add driver')}>
            <T size="sm" muted>{t("A username and password create the driver's login")}</T>
            <Field required label={t('Name')} value={nd.name} onChangeText={set('name')} />
            <Field label={t('Phone')} value={nd.phone} onChangeText={set('phone')} keyboardType="phone-pad" />
            <Field label={t('Login username')} value={nd.email} onChangeText={set('email')} autoCapitalize="none" autoCorrect={false} placeholder="driver4" />
            <Field label={t('Password')} value={nd.password} onChangeText={set('password')} autoCapitalize="none" autoCorrect={false} placeholder={t('min 8 characters')} />
            <Button label={t('Add driver')} icon="person-add" onPress={() => { void add(); }} busy={busy} disabled={!nd.name.trim()} />
          </Card>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

function Fig({ v, l, hot }: { v: string; l: string; hot?: boolean }) {
  return (
    <View style={{ minWidth: 70 }}>
      <T weight="700" color={hot ? color.bad : color.ink}>{v}</T>
      <T size="xs" muted>{l}</T>
    </View>
  );
}
