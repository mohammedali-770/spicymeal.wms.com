// Attendance months, native (the website's HrAttendance): each person's hours, lateness, absence, leave and overtime
// for a month, best first. HR closes the month before payroll and can reopen it with a reason.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Line } from '@/components/MaintRegUi';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { Button, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { hrFiles, isHrM, type MonthRow, type MonthState } from '@/lib/hr-core';
import { hmmOrDash, monthName, nextMonth, prevMonth } from '@/lib/me-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function HrMonths() {
  const p = useLocalSearchParams<{ month?: string }>();
  const { t, lang, user } = useSession();
  const hrm = isHrM(user?.role);
  const [m, setM] = useState(p.month || prevMonth((user?.today ?? '').slice(0, 7)));
  const r = useQuery({ queryKey: ['hr', 'month', m], queryFn: () => api<{ month: string; rows: MonthRow[] }>('GET', `/api/hr/reports/attendance?month=${m}`) });
  const st = useQuery({ queryKey: ['hr', 'month-state', m], enabled: hrFiles(user?.role), queryFn: () => api<MonthState>('GET', `/api/hr/months?month=${m}`) });
  useFocusEffect(useCallback(() => { void r.refetch(); void st.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const [busy, setBusy] = useState(false);
  const s = st.data;
  const reload = () => { void r.refetch(); void st.refetch(); };
  const close = () => Alert.alert(t('Close {m}?', { m: monthName(m, lang) }),
    s?.waiting.length ? t('{n} request(s) are still waiting. Close anyway?', { n: s.waiting.length }) : t('Attendance, fixes and leave for this month can no longer change unless HR reopens it.'), [
      { text: t('Cancel'), style: 'cancel' },
      { text: t('Close month'), onPress: () => { setBusy(true); api('POST', '/api/hr/months/close', { month: m, confirm: true }).then(() => { Alert.alert(t('Closed')); reload(); }).catch((e: Error) => Alert.alert(t(e.message))).finally(() => setBusy(false)); } },
    ]);
  const reopen = () => setSheet({
    title: t('Reopen month'), ok: t('Reopen'), done: 'Reopened',
    fields: [{ name: 'reason', label: t('Reason'), kind: 'long', required: true }],
    save: async (v) => { await api('POST', '/api/hr/months/reopen', { month: m, reason: v.reason }); },
  });
  const thisMonth = (user?.today ?? '').slice(0, 7);
  return (
    <Screen>
      <TopBar title={t('Attendance')} icon="lock-closed" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={reload} tintColor={color.accent} />}>
        <PageHead title={t('Attendance')} sub={monthName(m, lang)} icon="lock-closed" />
        <View style={os.row}>
          <Pressable onPress={() => setM(prevMonth(m))} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('Previous month')}>
            <Ionicons name={lang === 'ar' ? 'chevron-forward' : 'chevron-back'} size={22} color={color.ink2} />
          </Pressable>
          <T weight="700" style={{ flex: 1, textAlign: 'center' }}>{monthName(m, lang)}</T>
          <Pressable disabled={m >= thisMonth} onPress={() => setM(nextMonth(m))} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('Next month')} style={{ opacity: m >= thisMonth ? 0.3 : 1 }}>
            <Ionicons name={lang === 'ar' ? 'chevron-back' : 'chevron-forward'} size={22} color={color.ink2} />
          </Pressable>
        </View>
        {s ? (
          <Note tone={s.closed ? 'ok' : 'warn'}>
            {s.closed
              ? `${t('Closed')} · ${s.record?.closed_by_name ?? ''} · ${s.record ? fmtDateTime(s.record.closed_at) : ''}. ${t('Payroll can be made for this month.')}`
              : `${t('Open.')} ${s.waiting.length ? t('{n} request(s) for this month are still waiting.', { n: s.waiting.length }) : t('Nothing is waiting.')} ${t('HR closes the month before payroll.')}`}
          </Note>
        ) : null}
        {s && hrm ? (s.closed
          ? <Button kind="plain" icon="lock-open-outline" label={t('Reopen month')} onPress={reopen} />
          : <Button icon="lock-closed-outline" label={t('Close month')} disabled={!s.ended} busy={busy} onPress={close} />) : null}
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={reload} /> : (
          <Card title={t('People, best first')}>
            {r.data.rows.length ? r.data.rows.map((x) => (
              <Line key={x.staff_id} onPress={() => router.push({ pathname: '/me/attendance', params: { staff: String(x.staff_id), month: m } })}
                title={<>{x.name}  <T size="xs" muted>{x.staff_no}</T></>}
                sub={[
                  `${t('Hours')} ${x.worked_h}`, x.late_days ? `${t('Late')} ${x.late_days} (${hmmOrDash(x.late_min)})` : '', x.absent_days ? `${t('Absent')} ${x.absent_days}` : '',
                  x.missing_punch ? `${t('Missing punch')} ${x.missing_punch}` : '', x.leave_days ? `${t('Leave days')} ${x.leave_days}` : '', x.overtime_min ? `${t('Overtime')} ${hmmOrDash(x.overtime_min)}` : '',
                ].filter(Boolean).join(' · ')}
                right={x.place ? <T size="xs" muted>{x.place}</T> : null} />
            )) : <Empty icon="calendar-outline" text={t('Nobody to show.')} />}
          </Card>
        )}
        <View style={{ height: space.xl }} />
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); reload(); Alert.alert(t(msg)); }} />
    </Screen>
  );
}
