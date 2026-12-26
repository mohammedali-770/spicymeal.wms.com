// Scheduled Reports, native (the website's #/report-mail, CFO and administrator): reports the ERP emails by itself, as Excel
// files, every day, week or month to the people chosen. Three tabs, as on the website: the schedules, what was sent, the
// email addresses. Only the administrator chooses the mailbox they are sent from and each person's address.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Choose } from '@/components/Choose';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Chips, Empty, Failed, os } from '@/components/OrdersUi';
import { Badge, Button, Card, Field, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { ROLE_LABEL } from '@/lib/hr-core';
import { RM_DAYS, RM_EVERY, RM_STATUS, RM_TABS, RM_WHY, rmBody, rmForm, rmHour, rmPeople, rmPeriodName, rmPickReport, rmReportName, rmTab, rmWas, rmWhen, type RmForm, type RmOverview, type RmPerson, type RmSchedule } from '@/lib/reportmail-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function ReportMailScreen() {
  const p = useLocalSearchParams<{ tab?: string }>();
  const { t, lang } = useSession();
  const [tab, setTab] = useState(rmTab(p.tab));
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const [form, setForm] = useState<{ of: RmSchedule | null } | null>(null);
  const [busy, setBusy] = useState('');
  const r = useQuery({ queryKey: ['reports', 'mail'], queryFn: () => api<RmOverview>('GET', '/api/report-mail') });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const d = r.data;
  const role = (x: string) => t(ROLE_LABEL[x] ?? x);

  const rtl = lang === 'ar' ? '\u200F' : ''; // a line that starts with a Latin name still reads from the right
  const run = async (key: string, bad: string, fn: () => Promise<string>) => {
    setBusy(key);
    try { const msg = await fn(); void r.refetch(); Alert.alert(msg); } catch (e) { Alert.alert(t(bad), t((e as Error).message)); } finally { setBusy(''); }
  };
  const about = (s: RmSchedule) => `${rmReportName(d!, s.report, lang)}\n${rmWhen(s, t)}`;
  const sendMe = (s: RmSchedule) => run(`me${s.id}`, 'Not sent', async () => t('Sent to {email}', { email: (await api<{ email: string }>('POST', `/api/report-mail/schedules/${s.id}/send-me`)).email }));
  const start = (s: RmSchedule) => run(`on${s.id}`, 'Not saved', async () => { await api('POST', `/api/report-mail/schedules/${s.id}/active`, { active: true }); return t('Started again'); });
  const pause = (s: RmSchedule) => setSheet({
    title: t('Pause this schedule?'), ok: t('Pause'), done: 'Paused', intro: `${about(s)}\n\n${t('Nothing is sent until you start it again. What was due in between is not sent later.')}`, fields: [],
    save: async () => { await api('POST', `/api/report-mail/schedules/${s.id}/active`, { active: false }); },
  });
  const remove = (s: RmSchedule) => setSheet({
    title: t('Remove this schedule?'), ok: t('Remove'), danger: true, done: 'Removed', intro: `${about(s)}\n\n${t('Its emails stop. What was already sent stays in the Sent tab.')}`, fields: [],
    save: async () => { await api('DELETE', `/api/report-mail/schedules/${s.id}`); },
  });
  const address = (x: RmPerson) => setSheet({
    title: t('Email address for reports'), ok: t('Save'), done: 'Saved', intro: `${x.name} · ${role(x.role)}\n\n${t('Leave it empty to use the person’s own mailbox in Email, if they have one.')}`,
    fields: [{ name: 'email', label: t('Email address'), kind: 'email', value: x.typed ? x.email ?? '' : '', max: 254 }],
    save: async (v) => { await api('PUT', `/api/report-mail/addresses/${x.id}`, { email: v.email ?? '' }); },
  });
  const box = () => setSheet({
    title: t('Mailbox the reports are sent from'), ok: t('Save'), done: 'Saved', intro: t('The shared mailboxes added in Email. People who get a report see this address as the sender.'),
    fields: [{ name: 'account_id', label: t('Shared mailbox'), kind: 'choose', required: true, value: d?.mailbox ? String(d.mailbox.id) : '', options: (d?.mailboxes ?? []).map((m) => ({ value: String(m.id), label: m.label, sub: m.email })) }],
    save: async (v) => { await api('PUT', '/api/report-mail/mailbox', { account_id: v.account_id }); },
  });

  return (
    <Screen>
      <TopBar title={t('Scheduled Reports')} icon="mail-outline" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Scheduled Reports')} sub={t('Reports the ERP emails by itself to the people you choose')} icon="mail-outline" />
        <Chips items={RM_TABS.map(([k, l]) => [k, t(l)])} value={tab} onChange={setTab} />
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : d ? <>
          {tab === 'schedules' ? <>
            {d.mailbox ? <View style={os.row}><Button small icon="add" label={t('Add a schedule')} onPress={() => setForm({ of: null })} /></View> : (
              <Note tone="warn" action={d.can.admin ? <Button small kind="plain" label={t('Choose the mailbox they are sent from')} onPress={() => setTab('addresses')} /> : undefined}>
                {d.can.admin ? t('No report can be sent without a mailbox.') : `${t('No report can be sent without a mailbox.')} ${t('The administrator first chooses the mailbox they are sent from.')}`}
              </Note>
            )}
            {d.schedules.length ? d.schedules.map((s) => (
              <Card key={s.id} title={rmReportName(d, s.report, lang)} right={s.active ? undefined : <Badge label={t('Paused')} />} bodyStyle={{ gap: 6 }}>
                <T weight="600">{rmWhen(s, t)}</T>
                <T size="sm" muted>{`${rmPeriodName(d, s.period, lang)} · ${t(s.lang === 'ar' ? 'In Arabic' : 'In English')}`}</T>
                <T size="sm">{`${t('Sent to')}: ${s.people.map((x) => x.name).join(lang === 'ar' ? '، ' : ', ')}`}</T>
                {s.people.filter((x) => x.blocked).map((x) => <T key={x.id} size="sm" color={color.bad}>{`${rtl}${x.name}: ${t(RM_WHY[x.blocked!] ?? x.blocked!)}`}</T>)}
                {!s.active ? null : !d.mailbox ? <T size="sm" muted>{t('No mailbox')}</T> : s.people.every((x) => x.blocked) ? <T size="sm" color={color.bad}>{t('Nobody to send to')}</T> : s.next_at ? <T size="sm" muted>{`${t('Next email')}: ${fmtDateTime(s.next_at)}`}</T> : null}
                <View style={[os.row, { flexWrap: 'wrap' }]}>
                  <Button small kind="plain" icon="create-outline" label={t('Edit')} onPress={() => setForm({ of: s })} />
                  {d.mailbox && d.me.email ? <Button small kind="plain" icon="send-outline" label={t('Send it to me now')} busy={busy === `me${s.id}`} onPress={() => { void sendMe(s); }} /> : null}
                  {s.active ? <Button small kind="plain" icon="pause-outline" label={t('Pause')} onPress={() => pause(s)} /> : <Button small kind="plain" icon="play-outline" label={t('Start again')} busy={busy === `on${s.id}`} onPress={() => { void start(s); }} />}
                  <Button small kind="plain" icon="trash-outline" label={t('Remove')} onPress={() => remove(s)} />
                </View>
              </Card>
            )) : <Empty icon="mail-outline" text={t('No reports are scheduled yet.')} />}
            <T size="xs" muted>{t('Each person gets their own email with the report as an Excel file. Just before each email the ERP checks again that the person may still get that report.')}</T>
            {d.mailbox && !d.me.email ? <T size="xs" muted>{t(d.can.admin ? 'You have no email address yet. Add it under Email addresses' : 'You have no email address yet. The administrator adds it under Email addresses')}</T> : null}
          </> : null}

          {tab === 'sent' ? <>
            {d.sends.length ? d.sends.map((x) => {
              const st = RM_STATUS[x.status];
              return (
                <Card key={x.id} bodyStyle={{ gap: 4 }}>
                  <View style={os.row}><T weight="700" style={{ flex: 1 }}>{rmReportName(d, x.report, lang)}</T><Badge label={t(st?.[0] ?? x.status)} tone={st?.[1] ?? 'plain'} /></View>
                  <T size="sm">{rtl + (x.email ? `${x.name} · ${x.email}` : x.name)}</T>
                  <T size="sm" muted>{`${t('Planned for')} ${fmtDateTime(x.due_at)}`}</T>
                  {x.reason ? <T size="sm" color={x.status === 'FAILED' ? color.bad : undefined}>{t(RM_WHY[x.reason] ?? x.reason)}</T> : null}
                </Card>
              );
            }) : <Empty icon="mail-open-outline" text={t('Nothing has been sent yet.')} />}
            <T size="xs" muted>{t('An email that fails is tried again twice, 15 minutes apart; then the administrator and whoever made the schedule get a notification. A sales report waits up to 6 hours for the last day of sales. The newest 200 lines are shown, without the emails of “Send it to me now”.')}</T>
          </> : null}

          {tab === 'addresses' ? <>
            <Card title={t('Mailbox the reports are sent from')} bodyStyle={{ gap: 6 }}>
              {d.mailbox ? <View><T weight="700">{d.mailbox.label}</T><T size="sm" muted>{d.mailbox.email}</T></View>
                : <T>{[t('Not chosen yet.'), !d.can.admin ? t('The administrator chooses it.') : d.mailboxes.length ? '' : t('First add a shared mailbox in Email.')].filter(Boolean).join(' ')}</T>}
              {d.can.admin && d.mailboxes.length ? <View style={os.row}><Button small kind="plain" label={d.mailbox ? t('Edit') : t('Choose')} onPress={box} /></View> : null}
            </Card>
            <Card title={t('Where each person gets their reports')}>
              {d.people.map((x) => (
                <View key={x.id} style={[os.row, { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: color.line }]}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <T weight="700">{x.name}</T>
                    <T size="sm" muted>{role(x.role)}</T>
                    <T size="sm" muted={!x.email}>{x.email ?? t('No email address')}</T>
                    {x.email && !x.typed ? <T size="xs" muted>{t('Their own mailbox in Email')}</T> : null}
                  </View>
                  {d.can.admin ? <Button small kind="plain" label={x.email ? t('Edit') : t('Add')} onPress={() => address(x)} /> : null}
                </View>
              ))}
            </Card>
            <T size="xs" muted>{[t('Only people whose role may open at least one of the reports are listed.'), d.can.admin ? '' : t('The administrator sets the addresses.')].filter(Boolean).join(' ')}</T>
          </> : null}
        </> : null}
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void r.refetch(); Alert.alert(t(msg)); }} />
      {d && form ? <ScheduleSheet d={d} of={form.of} role={role} onClose={() => setForm(null)} onDone={() => { setForm(null); void r.refetch(); Alert.alert(t('Saved')); }} /> : null}
    </Screen>
  );
}

// Add or edit a schedule. The days and the people offered follow the report chosen, so this is its own sheet.
function ScheduleSheet({ d, of, role, onClose, onDone }: { d: RmOverview; of: RmSchedule | null; role: (x: string) => string; onClose: () => void; onDone: () => void }) {
  const { t, lang } = useSession();
  const insets = useSafeAreaInsets();
  const [f, setF] = useState<RmForm>(() => rmForm(d, of, lang));
  const [find, setFind] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: 'period' | 'every' | 'weekday' | 'month_day' | 'hour' | 'lang') => (v: string) => setF((o) => ({ ...o, [k]: v }));
  const rep = d.reports.find((x) => x.id === f.report);
  const body = rmBody(d, f, of), chosen = new Set(body.people), was = rmWas(of, f.report);
  // whoever was on it already and may not get it any more is listed last, so that they can be taken off
  const list = [...rmPeople(d, f.report, find).map((x) => ({ ...x, why: null as string | null })), ...was.filter((x) => !rmPeople(d, f.report).some((y) => y.id === x.id) && x.name.toLowerCase().includes(find.trim().toLowerCase())).map((x) => ({ id: x.id, name: x.name, role: '', email: null, why: x.blocked }))];
  const save = async () => {
    setBusy(true);
    try { await api(of ? 'PUT' : 'POST', of ? `/api/report-mail/schedules/${of.id}` : '/api/report-mail/schedules', body); onDone(); }
    catch (e) { Alert.alert(t('Not saved'), t((e as Error).message)); } finally { setBusy(false); }
  };
  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1, backgroundColor: color.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={{ flexDirection: 'row', alignItems: 'center', padding: space.lg, borderBottomWidth: 1, borderBottomColor: color.line }}>
          <T size="lg" weight="700" style={{ flex: 1 }}>{of ? t('Edit schedule') : t('Add a schedule')}</T>
          <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel={t('Close')}><Ionicons name="close" size={24} color={color.ink2} /></Pressable>
        </View>
        <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: insets.bottom + 40 }} keyboardShouldPersistTaps="handled">
          <Choose label={t('Report')} required value={f.report} onChange={(v) => setF((o) => rmPickReport(d, o, v))} options={d.reports.map((x) => ({ value: x.id, label: lang === 'ar' ? x.name_ar : x.name_en }))} />
          <Choose label={t('Days in the report')} required value={f.period} onChange={set('period')} options={(rep?.periods ?? []).map((x) => ({ value: x, label: rmPeriodName(d, x, lang) }))} />
          <Choose label={t('How often')} required value={f.every} onChange={set('every')} options={RM_EVERY.map(([value, l]) => ({ value, label: t(l) }))} />
          {f.every === 'WEEK' ? <Choose label={t('Day of the week')} required value={f.weekday} onChange={set('weekday')} options={RM_DAYS.map((x, i) => ({ value: String(i), label: t(x) }))} /> : null}
          {f.every === 'MONTH' ? <Choose label={t('Day of the month')} required value={f.month_day} onChange={set('month_day')} options={Array.from({ length: 28 }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }))} /> : null}
          <Choose label={t('Hour (Riyadh time)')} required value={f.hour} onChange={set('hour')} options={Array.from({ length: 24 }, (_, h) => ({ value: String(h), label: rmHour(h) }))} />
          <Choose label={t('Language of the report')} required value={f.lang} onChange={set('lang')} options={[{ value: 'en', label: t('In English') }, { value: 'ar', label: t('In Arabic') }]} />
          <View style={{ gap: space.sm }}>
            <T weight="700">{`${t('Sent to')} · ${chosen.size}`}</T>
            <Field label={t('Find a person')} value={find} onChangeText={setFind} autoCorrect={false} />
            {list.map((x) => {
              const on = chosen.has(x.id), off = !x.email && !was.some((y) => y.id === x.id);
              return (
                <Pressable key={x.id} disabled={off} onPress={() => setF((o) => ({ ...o, people: on ? o.people.filter((id) => id !== x.id) : [...o.people, x.id] }))}
                  accessibilityRole="checkbox" accessibilityState={{ checked: on, disabled: off }} accessibilityLabel={x.name}
                  style={({ pressed }) => [os.row, { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: color.line }, pressed && { opacity: 0.8 }]}>
                  <Ionicons name={on ? 'checkbox' : 'square-outline'} size={22} color={on ? color.accent : off ? color.line3 : color.ink3} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <T weight="600" muted={!x.email}>{x.name}</T>
                    <T size="sm" muted>{[x.role ? role(x.role) : '', x.email ?? t(RM_WHY[x.why ?? ''] ?? 'No email address')].filter(Boolean).join(' · ')}</T>
                  </View>
                </Pressable>
              );
            })}
            <T size="xs" muted>{t('Only people who may get this report are listed. Someone without an email address cannot be chosen: the administrator sets it under Email addresses.')}</T>
            {of ? <T size="xs" muted>{t('Whoever is already on the schedule stays on it until you take them off.')}</T> : null}
          </View>
          <Button label={t('Save')} onPress={() => { void save(); }} busy={busy} disabled={!chosen.size} />
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}
