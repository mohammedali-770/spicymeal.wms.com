// Leave and public holidays, native (the website's HrLeaveSetup): the leave types (from the Saudi Labor Law), this
// year's public holidays and everyone's annual leave balance. HR changes a type, adds or removes a holiday and sets an
// opening balance.
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Line } from '@/components/MaintRegUi';
import { Failed, os } from '@/components/OrdersUi';
import { Button, Card, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { isHrM, LEAVE_PAY, LEAVE_PER, type LeaveBal, type LeaveType, type People } from '@/lib/hr-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function HrLeaveSetup() {
  const { t, lang, user } = useSession();
  const hrm = isHrM(user?.role);
  const y = (user?.today ?? '').slice(0, 4);
  const types = useQuery({ queryKey: ['hr', 'leave-types'], queryFn: () => api<LeaveType[]>('GET', '/api/hr/leave-types') });
  const hol = useQuery({ queryKey: ['hr', 'holidays', y], queryFn: () => api<{ holidays: { day: string; name: string }[] }>('GET', `/api/hr/holidays?year=${y}`) });
  const bal = useQuery({ queryKey: ['hr', 'leave-report'], queryFn: () => api<{ rows: LeaveBal[] }>('GET', '/api/hr/reports/leave') });
  const reload = () => { void types.refetch(); void hol.refetch(); void bal.refetch(); };
  useFocusEffect(useCallback(reload, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const yesNo = [{ value: '1', label: t('Yes') }, { value: '0', label: t('No') }];
  const change = (x: LeaveType) => setSheet({
    title: t('Change {name}', { name: lang === 'ar' && x.name_ar ? x.name_ar : t(x.name) }), ok: t('Save'), done: 'Saved',
    fields: [
      { name: 'name', label: t('Name'), required: true, value: x.name }, { name: 'name_ar', label: t('Arabic name'), value: x.name_ar ?? '' },
      { name: 'days', label: t('Days (0 = no limit)'), kind: 'number', value: String(x.days) }, { name: 'days_after5', label: t('Days after 5 years'), kind: 'number', value: x.days_after5 == null ? '' : String(x.days_after5) },
      { name: 'counts', label: t('Counted in'), kind: 'choose', value: x.counts, options: [{ value: 'WORK', label: t('Working days') }, { value: 'CAL', label: t('Calendar days') }] },
      { name: 'needs_doc', label: t('Document needed'), kind: 'choose', value: x.needs_doc ? '1' : '0', options: yesNo },
      { name: 'min_service_months', label: t('Months of service before it can be taken'), kind: 'number', value: String(x.min_service_months) },
      { name: 'active', label: t('Active'), kind: 'choose', value: x.active ? '1' : '0', options: yesNo },
    ],
    save: async (v) => { await api('PUT', `/api/hr/leave-types/${x.id}`, { ...v, needs_doc: v.needs_doc === '1', active: v.active === '1' }); },
  });
  const addHoliday = () => setSheet({
    title: t('Add public holiday'), ok: t('Save'), done: 'Saved',
    fields: [{ name: 'name', label: t('Holiday'), required: true }, { name: 'from', label: t('First day'), kind: 'date', required: true }, { name: 'to', label: t('Last day'), kind: 'date' }],
    save: async (v) => { await api('POST', '/api/hr/holidays', v); },
  });
  const removeHoliday = (day: string) => Alert.alert(t('Remove this holiday?'), fmtDate(day), [
    { text: t('Cancel'), style: 'cancel' },
    { text: t('Remove'), style: 'destructive', onPress: () => { api('DELETE', `/api/hr/holidays/${day}`).then(reload).catch((e: Error) => Alert.alert(t(e.message))); } },
  ]);
  const opening = async () => {
    try {
      const people = (await api<People>('GET', '/api/hr/people')).employees;
      setSheet({
        title: t('Opening leave balance'), ok: t('Save'), done: 'Saved', intro: t('Days left on a date, from the records kept before this system. Leave builds up from that date.'),
        fields: [
          { name: 'staff_id', label: t('Person'), kind: 'choose', required: true, options: people.map((x) => ({ value: String(x.id), label: `${x.staff_no} · ${x.name}` })) },
          { name: 'type_id', label: t('Leave'), kind: 'choose', required: true, options: (types.data ?? []).map((x) => ({ value: String(x.id), label: lang === 'ar' && x.name_ar ? x.name_ar : t(x.name) })) },
          { name: 'as_of', label: t('On'), kind: 'date', required: true, value: user?.today }, { name: 'days', label: t('Days left'), kind: 'decimal', required: true },
        ],
        save: async (v) => { await api('PUT', '/api/hr/leave-opening', v); },
      });
    } catch (e) { Alert.alert(t((e as Error).message)); }
  };
  const err = types.error ?? hol.error ?? bal.error;
  return (
    <Screen>
      <TopBar title={t('Leave & Holidays')} icon="calendar" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={types.isRefetching} onRefresh={reload} tintColor={color.accent} />}>
        <PageHead title={t('Leave & Holidays')} sub={t('Starts from the Saudi Labor Law. Check each figure with HR before go-live.')} icon="calendar" />
        {hrm ? (
          <View style={[os.row, { flexWrap: 'wrap' }]}>
            <Button small kind="plain" icon="add" label={t('Add public holiday')} onPress={addHoliday} />
            <Button small kind="plain" icon="create-outline" label={t('Opening balance')} onPress={() => { void opening(); }} />
          </View>
        ) : null}
        {err ? <Failed error={err} retry={reload} /> : !types.data || !hol.data || !bal.data ? <Loading /> : (
          <>
            <Card title={t('Leave types')}>
              {types.data.map((x) => (
                <Line key={x.id} dim={!x.active} title={lang === 'ar' && x.name_ar ? x.name_ar : t(x.name)}
                  sub={[x.days ? `${x.days} ${t('days')}${x.days_after5 != null ? ` (${x.days_after5} ${t('after 5 years')})` : ''}` : t('No limit'), t(x.counts === 'WORK' ? 'Working days' : 'Calendar days'),
                    t(LEAVE_PAY[x.pay] ?? x.pay), t(LEAVE_PER[x.per] ?? x.per), x.needs_doc ? t('Document needed') : '', x.active ? '' : t('Not active')].filter(Boolean).join(' · ')}
                  right={hrm ? <Button small kind="plain" label={t('Edit')} onPress={() => change(x)} /> : null} />
              ))}
            </Card>
            <Card title={`${t('Public holidays')} ${y}`}>
              {hol.data.holidays.length ? hol.data.holidays.map((h) => (
                <Line key={h.day} title={h.name} sub={fmtDate(h.day)} right={hrm ? <Button small kind="plain" label={t('Remove')} onPress={() => removeHoliday(h.day)} /> : null} />
              )) : <T muted>{t('No public holidays entered for this year yet (Eid al-Fitr, Eid al-Adha, Founding Day, National Day).')}</T>}
            </Card>
            <Card title={t('Annual leave balances')}>
              {bal.data.rows.map((x) => (
                <Line key={x.id} onPress={() => router.push({ pathname: '/me/leave', params: { staff: String(x.id) } })}
                  title={<>{x.name}  <T size="xs" muted>{x.staff_no}</T></>}
                  sub={x.annual?.known ? `${t('Since')} ${fmtDate(x.annual.since)} · ${t('Earned')} ${x.annual.earned + x.annual.opening} · ${t('Taken')} ${x.annual.used} · ${t('Waiting##approval')} ${x.annual.pending}${x.annual.over_carry ? ` · ${t('Above the carry-over limit')} ${x.annual.over_carry}` : ''}` : t('No start date in the file')}
                  right={x.annual?.known ? <T weight="700">{x.annual.available}</T> : null} />
              ))}
            </Card>
          </>
        )}
        <View style={{ height: space.xl }} />
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); reload(); Alert.alert(t(msg)); }} />
    </Screen>
  );
}
