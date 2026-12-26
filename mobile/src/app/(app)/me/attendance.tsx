// My attendance, native (the website's HrPersonMonth for oneself): the month's totals, each day with its shift,
// in/out, worked time and status, the punches of a day with their selfies, and "Ask for a fix".
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Image, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Badge, Button, Card, Loading, Note, Screen, T, TopBar } from '@/components/ui';
import { api, authSource } from '@/lib/api';
import { hmm, statusOf } from '@/lib/clock-core';
import { fmtDate } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import { monthName, nextMonth, prevMonth, type Attendance, type Punch } from '@/lib/me-core';
import { useSession } from '@/lib/session';
import { color, radius, space } from '@/lib/theme';

// With ?staff=ID it is that person's month (the website's #/hr/attendance/ID), for HR and their manager.
export default function MyAttendance() {
  const p = useLocalSearchParams<{ staff?: string; month?: string }>();
  const { t, lang, user } = useSession();
  const other = p.staff ? Number(p.staff) : null;
  const files = ['HR_MANAGER', 'ACCOUNTANT', 'CFO', 'ADMIN'].includes(user?.role ?? '');
  const thisMonth = riyadhToday().slice(0, 7);
  const [month, setMonth] = useState(p.month ?? thisMonth);
  const [day, setDay] = useState<string | null>(null);
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const r = useQuery({ queryKey: ['me', 'attendance', month, other], queryFn: () => api<Attendance>('GET', `/api/hr/attendance?month=${month}${other ? `&staff_id=${other}` : ''}`) });
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const chevL = lang === 'ar' ? 'chevron-forward' : 'chevron-back';
  const chevR = lang === 'ar' ? 'chevron-back' : 'chevron-forward';

  const askFix = () => setSheet({
    title: t(other ? 'Fix a day' : 'Ask for a fix'), ok: t('Send'), done: 'Sent',
    intro: t(other ? 'HR approves it. The original punches stay on record.' : 'Your manager and then HR approve it. The original punches stay on record.'),
    fields: [
      { name: 'day', label: t('Day'), kind: 'date', required: true, value: riyadhToday() },
      { name: 'in_time', label: t('Right clock in time (optional)'), kind: 'time' },
      { name: 'out_time', label: t('Right clock out time (optional)'), kind: 'time' },
      { name: 'reason', label: t('Reason'), kind: 'long', required: true },
    ],
    save: async (v) => { await api('POST', '/api/hr/fixes', other ? { ...v, staff_id: other } : v); },
  });

  return (
    <Screen>
      <TopBar title={other ? r.data?.staff.name ?? t('Attendance') : t('My attendance')} icon="calendar" onBack={back} />
      <ScrollView contentContainerStyle={s.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <View style={s.month}>
          <Pressable onPress={() => setMonth(prevMonth(month))} hitSlop={10} style={s.arrow} accessibilityRole="button" accessibilityLabel={t('Previous month')}><Ionicons name={chevL} size={20} color={color.ink2} /></Pressable>
          <View style={{ flex: 1, alignItems: 'center' }}>
            <T size="xl" weight="700">{monthName(month, lang)}</T>
            {r.data?.closed ? <Badge label={t('Closed by HR')} tone="plain" /> : null}
          </View>
          <Pressable onPress={() => setMonth(nextMonth(month))} disabled={month >= thisMonth} hitSlop={10} style={[s.arrow, month >= thisMonth && { opacity: 0.3 }]} accessibilityRole="button" accessibilityLabel={t('Next month')}><Ionicons name={chevR} size={20} color={color.ink2} /></Pressable>
        </View>
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <Button style={{ flex: 1 }} icon="create-outline" kind="plain" label={t(other ? 'Fix a day' : 'Ask for a fix')} onPress={askFix} />
          {other && files ? <Button style={{ flex: 1 }} icon="person-outline" kind="plain" label={t('File')} onPress={() => router.push({ pathname: '/hr/person/[id]', params: { id: String(other) } })} /> : null}
        </View>

        {r.isPending ? <Loading /> : r.isError ? (
          <View style={{ gap: space.md }}><Note tone="bad">{t(r.error.message)}</Note><Button label={t('Try again')} onPress={() => { void r.refetch(); }} /></View>
        ) : (
          <>
            <View style={s.tiles}>
              {([
                ['Hours worked', String(Math.round(r.data.totals.worked_min / 6) / 10), false],
                ['Days late', String(r.data.totals.late_days), r.data.totals.late_days > 0],
                ['Time late', hmm(r.data.totals.late_min), false],
                ['Days absent', String(r.data.totals.absent_days), r.data.totals.absent_days > 0],
                ['Missing punches', String(r.data.totals.missing_punch), r.data.totals.missing_punch > 0],
                ['Days on leave', String(r.data.totals.leave_days), false],
                ['Approved overtime', hmm(r.data.totals.overtime_min), false],
              ] as const).map(([l, v, hot]) => (
                <View key={l} style={[s.tile, hot && s.tileHot]}>
                  <T size="xl" weight="700" color={hot ? '#fff' : color.ink}>{v}</T>
                  <T size="xs" numberOfLines={2} color={hot ? 'rgba(255,255,255,0.9)' : color.ink3}>{t(l)}</T>
                </View>
              ))}
            </View>
            <Card title={t('Days')} bodyStyle={{ gap: 0 }}>
              {r.data.days.length ? r.data.days.slice().reverse().map((d) => (
                <Pressable key={d.day} disabled={!d.punches} onPress={() => setDay(d.day)} style={({ pressed }) => [s.day, pressed && { backgroundColor: color.sunk }]} accessibilityRole={d.punches ? 'button' : undefined}>
                  <View style={{ width: 92 }}>
                    <T weight="600">{fmtDate(d.day)}</T>
                    <T size="xs" muted numberOfLines={1}>{d.shift ? `${d.shift.label}` : d.holiday ? d.holiday : '—'}</T>
                    {d.shift?.from ? <T size="xs" muted>{d.shift.from}–{d.shift.to ?? ''}</T> : null}
                  </View>
                  <View style={{ flex: 1, gap: 4 }}>
                    <T size="sm" weight="600">{d.in || '—'} – {d.out || '—'}<T size="sm" muted>  ·  {hmm(d.worked_min)}</T></T>
                    <View style={s.badges}>
                      {d.status.map((k) => { const [w, tone] = statusOf(k); return <Badge key={k} label={t(w)} tone={tone} />; })}
                      {d.late_min ? <T size="xs" muted>+{d.late_min}m</T> : null}
                      {d.leave?.type ? <T size="xs" muted>{d.leave.type}</T> : null}
                    </View>
                  </View>
                  {d.punches ? <Ionicons name={lang === 'ar' ? 'chevron-back' : 'chevron-forward'} size={16} color={color.ink4} /> : null}
                </Pressable>
              )) : <T muted>{t('No days yet this month.')}</T>}
            </Card>
          </>
        )}
      </ScrollView>
      <Punches day={day} staffId={r.data?.staff.id} photoAt={r.data?.staff.photo_at} onClose={() => setDay(null)} />
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void r.refetch(); Alert.alert(t(msg)); }} />
    </Screen>
  );
}

// The punches of one day, with the selfie of each, and the reference photo from the file to compare them with.
function Punches({ day, staffId, photoAt, onClose }: { day: string | null; staffId?: number; photoAt?: string | null; onClose: () => void }) {
  const { t } = useSession();
  const insets = useSafeAreaInsets();
  const list = useQuery({ queryKey: ['me', 'punches', day, staffId], queryFn: () => api<Punch[]>('GET', `/api/hr/punches?day=${day}${staffId ? `&staff_id=${staffId}` : ''}`), enabled: !!day });
  return (
    <Modal visible={!!day} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: color.bg }}>
        <View style={s.head}>
          <T size="lg" weight="700" style={{ flex: 1 }}>{t('Punches')} {day ? fmtDate(day) : ''}</T>
          <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel={t('Close')}><Ionicons name="close" size={24} color={color.ink2} /></Pressable>
        </View>
        <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.sm, paddingBottom: insets.bottom + 30 }}>
          {photoAt && staffId ? (
            <View style={s.punch}>
              <Image source={authSource(`/api/hr/people/${staffId}/photo?v=${encodeURIComponent(photoAt)}`)} style={s.selfie} accessibilityLabel={t('Reference photo')} />
              <View style={{ flex: 1, justifyContent: 'center' }}><T weight="600">{t('Reference photo')}</T><T size="xs" muted>{t('Reference photo from the employee file. Compare it with each selfie.')}</T></View>
            </View>
          ) : null}
          {list.isPending ? <Loading /> : list.isError ? <Note tone="bad">{t(list.error.message)}</Note> : list.data.map((p) => (
            <View key={p.id} style={[s.punch, p.void_at ? { opacity: 0.5 } : null]}>
              {p.has_selfie ? <Image source={authSource(`/api/hr/punches/${p.id}/selfie`)} style={s.selfie} accessibilityLabel={t('Selfie')} /> : <View style={[s.selfie, s.noSelfie]}><Ionicons name="person" size={24} color={color.line3} /></View>}
              <View style={{ flex: 1, gap: 3 }}>
                <View style={s.badges}>
                  <T size="lg" weight="700" style={p.void_at ? { textDecorationLine: 'line-through' } : undefined}>{p.time}</T>
                  <Badge label={t(p.kind === 'IN' ? 'Clock in' : 'Clock out')} tone={p.kind === 'IN' ? 'ok' : 'gold'} />
                </View>
                <T size="xs" muted>{t(p.source === 'FIX' ? 'Fix' : 'App')}{p.sent_late ? ` · ${t('sent late')}` : ''}{p.distance_m != null ? ` · ${p.distance_m} m` : ''}</T>
                {p.flags || p.void_reason ? <T size="xs" muted>{[p.flags, p.void_reason].filter(Boolean).join(' ')}</T> : null}
              </View>
            </View>
          ))}
        </ScrollView>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  wrap: { padding: space.lg, gap: space.md, paddingBottom: 60 },
  month: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  arrow: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: color.panel, borderWidth: 1, borderColor: color.line2 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tile: { width: '22%', flexGrow: 1, minHeight: 74, padding: space.sm, gap: 2, borderRadius: radius.lg, backgroundColor: color.panel, borderWidth: 1, borderColor: color.line },
  tileHot: { backgroundColor: color.accent, borderColor: color.accent },
  day: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, borderBottomWidth: 1, borderBottomColor: color.line },
  badges: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  head: { flexDirection: 'row', alignItems: 'center', padding: space.lg, borderBottomWidth: 1, borderBottomColor: color.line },
  punch: { flexDirection: 'row', gap: space.md, padding: space.md, borderRadius: 14, backgroundColor: color.panel, borderWidth: 1, borderColor: color.line },
  selfie: { width: 64, height: 64, borderRadius: 10 },
  noSelfie: { backgroundColor: color.sunk, alignItems: 'center', justifyContent: 'center' },
});
