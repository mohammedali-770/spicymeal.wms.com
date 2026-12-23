// Settings (the website's #/settings for the administrator): the LazyWait connection, the order cut-off, purchase
// orders, payments to suppliers and recurring payments. Each box saves on its own and keeps what is typed in the others.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, AppState, Linking, RefreshControl, ScrollView, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { useLeaveGuard } from '@/components/LeaveGuard';
import { Chips, Failed, os } from '@/components/OrdersUi';
import { TimeOrNone } from '@/components/StaffUi';
import { Toggle } from '@/components/StockUi';
import { Button, Card, Field, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import {
  CUTOFF_CHOICES, REMINDERS, WEEK_DAYS, changedBoxes, settingsForm, settingsSave,
  type Cutoff, type LwStatus, type PaySettings, type Purchasing, type RcSettings, type SettingsBox, type SettingsForm,
} from '@/lib/admin-core';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function AdminSettings() {
  const { t } = useSession();
  const qc = useQueryClient();
  const r = useQuery({
    queryKey: ['admin', 'settings'],
    queryFn: async () => {
      const [c, p, pay, rc] = await Promise.all([api<Cutoff>('GET', '/api/admin/settings'), api<Purchasing>('GET', '/api/admin/purchasing'),
        api<PaySettings>('GET', '/api/admin/payments'), api<RcSettings>('GET', '/api/recurring/options')]);
      return settingsForm(c, p, pay, rc);
    },
  });
  const lw = useQuery({ queryKey: ['admin', 'lazywait'], queryFn: () => api<LwStatus>('GET', '/api/admin/lazywait') });
  const [saved, setSaved] = useState<SettingsForm | null>(null);
  const [v, setV] = useState<SettingsForm | null>(null);
  const [busy, setBusy] = useState<SettingsBox | 'lw' | null>(null);
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  // fresh values from the server fill the form when nothing is typed in it
  useEffect(() => {
    if (!r.data) return;
    if (saved && v && changedBoxes(saved, v).length) return;
    setSaved(r.data); setV(r.data);
  }, [r.data]); // eslint-disable-line react-hooks/exhaustive-deps
  // back from the LazyWait sign-in in the browser: read the connection again
  const lwAgain = lw.refetch;
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') void lwAgain(); });
    return () => sub.remove();
  }, [lwAgain]);
  const changed = saved && v ? changedBoxes(saved, v) : [];
  useLeaveGuard(changed.length > 0, t('Leave without saving?'), t('Your changes are not saved yet.'));
  const set = <K extends keyof SettingsForm>(k: K) => (x: SettingsForm[K]) => setV((o) => (o ? { ...o, [k]: x } : o));

  const save = async (box: SettingsBox) => {
    if (!v || !saved) return;
    setBusy(box);
    try {
      const { path, body } = settingsSave(box, v);
      await api('PUT', path, body);
      // only this box counts as saved; what is typed in the others stays as it is
      const keep = changedBoxes(saved, v).filter((b) => b !== box);
      const next = { ...v };
      for (const b of keep) {
        const k = { cutoff: ['cutoff_time', 'cutoff_days'], purchasing: ['approval_limit', 'lead_days', 'cover_days'], payments: ['owner_approval_above'], recurring: ['horizon_days', 'week_start', 'reminders'] }[b] as (keyof SettingsForm)[];
        for (const key of k) (next as Record<string, unknown>)[key] = saved[key];
      }
      setSaved(next);
      qc.setQueryData(['admin', 'settings'], next); // reopening the screen shows what was saved
      void qc.invalidateQueries({ queryKey: ['office'] });
      Alert.alert(t('Settings saved'));
    } catch (e) { Alert.alert(t('Not sent'), t((e as Error).message)); } finally { setBusy(null); }
  };
  const connect = async () => {
    setBusy('lw');
    try { const o = await api<{ url: string }>('POST', '/api/admin/lazywait/connect', {}); await Linking.openURL(o.url); } catch (e) { Alert.alert(t('Not sent'), t((e as Error).message)); } finally { setBusy(null); }
  };
  const disconnect = () => setSheet({
    title: t('Disconnect LazyWait?'), ok: t('Disconnect'), danger: true, done: 'LazyWait disconnected', fields: [],
    intro: t('Nothing new will arrive from LazyWait until you connect it again. What is already in the WMS stays.'),
    save: async () => { await api('POST', '/api/admin/lazywait/disconnect', {}); },
  });
  const SaveBtn = ({ box, label }: { box: SettingsBox; label: string }) =>
    <Button label={label} icon="checkmark" onPress={() => { void save(box); }} busy={busy === box} disabled={!changed.includes(box) || (busy != null && busy !== box)} />;
  const c = lw.data;

  return (
    <Screen>
      <TopBar title={t('Settings')} icon="settings-outline" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={lw.isRefetching} onRefresh={() => { void lw.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Settings')} sub={t('Rules that apply to every branch')} icon="settings-outline" />

        <Card title={t('LazyWait connection')}>
          <T size="sm" muted>{t('Sales Intelligence, Delivery Drivers and Customer insights read the restaurant orders from LazyWait. The WMS can only read: it asks LazyWait for read-only access and never changes anything there.')}</T>
          {lw.isPending ? <Loading /> : lw.isError ? <Failed error={lw.error} retry={() => { void lw.refetch(); }} /> : c ? <>
            {c.connected
              ? <Note tone="ok">{[t(c.via === 'key' ? 'Connected with a fixed key on the server' : 'Connected'), c.connected_at ? fmtDateTime(c.connected_at) : '', c.connected_by ?? ''].filter(Boolean).join(' · ')}</Note>
              : <Note tone="warn">{t('Not connected. Nothing new arrives from LazyWait until you connect it.')}</Note>}
            {c.last_error ? <Note tone="bad">{c.last_error}</Note> : null}
            <View style={[os.row, { flexWrap: 'wrap' }]}>
              {c.connected && c.via === 'signin' ? <Button small kind="plain" label={t('Disconnect')} onPress={disconnect} /> : null}
              {c.via !== 'key' ? <Button small icon="link-outline" label={t(c.connected ? 'Connect again' : 'Connect LazyWait')} onPress={() => { void connect(); }} busy={busy === 'lw'} /> : null}
            </View>
            {c.via !== 'key' ? <T size="xs" muted>{t('The LazyWait sign-in opens in the browser. Come back here when it is done.')}</T> : null}
          </> : null}
        </Card>

        {r.isPending || !v ? (r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : <Loading />) : <>
          <Card title={t('Order cut-off')} bodyStyle={{ gap: space.md }}>
            <T size="sm" muted>{t('After this time, branches can no longer send or change an order for that delivery day. The warehouse can still adjust accepted quantities.')}</T>
            <TimeOrNone label={t('Ordering closes at (leave empty for no cut-off)')} value={v.cutoff_time} onChange={set('cutoff_time')} />
            <Choose label={t('On which day')} value={v.cutoff_days} onChange={set('cutoff_days')} options={CUTOFF_CHOICES.map(([x, l]) => ({ value: x, label: t(l) }))} />
            <Note tone="info">{t('Example: 22:00 and "the day before delivery" means Wednesday\'s order must be sent by Tuesday 22:00.')}</Note>
            <SaveBtn box="cutoff" label={t('Save settings')} />
          </Card>

          <Card title={t('Purchase orders')} bodyStyle={{ gap: space.md }}>
            <T size="sm" muted>{t('Orders to suppliers above the limit wait for your approval. Smaller ones are approved automatically.')}</T>
            <Field label={t('Approval needed above (SAR)')} value={v.approval_limit} onChangeText={set('approval_limit')} inputMode="decimal" />
            <T weight="700">{t('Reorder suggestions')}</T>
            <T size="sm" muted>{t('Used to suggest what to order and how much.')}</T>
            <Field label={t('Days a supplier takes to deliver')} value={v.lead_days} onChangeText={set('lead_days')} inputMode="numeric" />
            <Field label={t('Days of stock to keep after a delivery')} value={v.cover_days} onChangeText={set('cover_days')} inputMode="numeric" />
            <SaveBtn box="purchasing" label={t('Save purchasing settings')} />
          </Card>

          <Card title={t('Payments to suppliers')} bodyStyle={{ gap: space.md }}>
            <T size="sm" muted>{t('Every payment is approved by the CFO. Payments above this amount also need your approval before they can be paid.')}</T>
            <Field label={t('Your approval needed above (SAR): leave empty to switch off')} value={v.owner_approval_above} onChangeText={set('owner_approval_above')} inputMode="decimal" placeholder={t('Switched off')} />
            <SaveBtn box="payments" label={t('Save payment settings')} />
          </Card>

          <Card title={t('Recurring payments')} bodyStyle={{ gap: space.md }}>
            <T size="sm" muted>{t('Due periods of rent, salaries, bills and other recurring payments are created ahead of time, so they show in the calendar before they fall due.')}</T>
            <Field label={t('Create due periods this many days ahead')} value={v.horizon_days} onChangeText={set('horizon_days')} inputMode="numeric" />
            <T size="sm" weight="500" color={color.ink2}>{t('The week in the weekly report starts on')}</T>
            <Chips items={WEEK_DAYS.map((d, i) => [String(i), t(d)] as [string, string])} value={String(v.week_start)} onChange={(x) => set('week_start')(Number(x))} />
            <T size="sm" weight="500" color={color.ink2}>{t('Show a reminder')}</T>
            <View style={[os.row, { flexWrap: 'wrap' }]}>
              {REMINDERS.map(([k, l]) => <Toggle key={k} label={t(l)} on={v.reminders[k]} onChange={(on) => set('reminders')({ ...v.reminders, [k]: on })} />)}
            </View>
            <T size="xs" muted>{t('Reminders appear inside the system only. Nothing is sent by e-mail, SMS or WhatsApp.')}</T>
            <View style={[os.row, { flexWrap: 'wrap' }]}>
              <Button small kind="plain" label={t('Cost Centers')} onPress={() => router.push('/pay/cost-centers')} />
              <Button small kind="plain" label={t('Expense Categories')} onPress={() => router.push('/pay/categories')} />
            </View>
            <SaveBtn box="recurring" label={t('Save')} />
          </Card>
        </>}
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void lw.refetch(); Alert.alert(t(msg)); }} />
    </Screen>
  );
}
