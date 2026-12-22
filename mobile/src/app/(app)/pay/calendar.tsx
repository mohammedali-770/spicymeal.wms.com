// Payment calendar and reminders, native (the website's #/pay-calendar): the month's due payments day by day, the
// reminders (seen one by one or all at once), and a calendar file of the next six months for the phone's own calendar.
import Ionicons from '@expo/vector-icons/Ionicons';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Line } from '@/components/MaintRegUi';
import { Failed, os } from '@/components/OrdersUi';
import { OccList, PrNav } from '@/components/PayRepUi';
import { Badge, Button, Card, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { monthName, nextMonth, prevMonth, sar } from '@/lib/me-core';
import { icsOf, monthGrid, PR_STAGE, type Row } from '@/lib/payrep-core';
import { shareText } from '@/lib/share-html';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

type Reminder = Row & { stage: string; days: number; read: boolean };
interface Cal { today: string; from: string; to: string; month: string; week_start: number; rows: Row[]; overdue: Row[]; reminders: { items: Reminder[]; unread: number } }
const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export default function PayCalendar() {
  const p = useLocalSearchParams<{ month?: string }>();
  const { t, lang } = useSession();
  const [month, setMonth] = useState(p.month ?? '');
  const [day, setDay] = useState('');
  const r = useQuery({ queryKey: ['pay', 'calendar', month], placeholderData: keepPreviousData, queryFn: () => api<Cal>('GET', `/api/pay/calendar?month=${month}`) });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const [busy, setBusy] = useState(false);
  const d = r.data;
  const seen = (body: object) => { setBusy(true); api('POST', '/api/pay/reminders/read', body).then(() => r.refetch()).catch((e: Error) => Alert.alert(t(e.message))).finally(() => setBusy(false)); };
  const ics = async () => {
    if (!d) return;
    try {
      const to = new Date(Date.parse(d.today) + 180 * 864e5).toISOString().slice(0, 10);
      const up = await api<Cal>('GET', `/api/pay/calendar?from=${d.today}&to=${to}`);
      const rows = [...up.overdue, ...up.rows.filter((o) => o.status !== 'PAID')];
      if (!rows.length) { Alert.alert(t('Nothing is due in the next 6 months')); return; }
      await shareText(icsOf(rows, sar), `spicymeal-payments-${d.today}.ics`, 'text/calendar', 'public.calendar-event');
    } catch (e) { Alert.alert(t((e as Error).message)); }
  };
  const byDay = new Map<string, Row[]>();
  for (const o of d?.rows ?? []) byDay.set(o.due_date, [...(byDay.get(o.due_date) ?? []), o]);
  const unread = d?.reminders.items.filter((i) => !i.read) ?? [];
  const shown = day ? byDay.get(day) ?? [] : d?.rows ?? [];
  return (
    <Screen>
      <TopBar title={t('Payment Calendar')} icon="calendar" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Payment Calendar')} sub={d ? monthName(d.month, lang) : ''} icon="calendar" />
        <View style={[os.row, { flexWrap: 'wrap' }]}>
          <Button small kind="plain" icon="share-outline" label={t('Calendar file')} onPress={() => { void ics(); }} />
        </View>
        <PrNav except="/pay/calendar" />
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : d ? (
          <>
            <Card title={`${t('Reminders')}${unread.length ? ` · ${unread.length}` : ''}`} right={unread.length ? <Button small kind="plain" label={t('Mark all as seen')} busy={busy} onPress={() => seen({ all: true })} /> : undefined}
              bodyStyle={{ paddingVertical: d.reminders.items.length ? 0 : undefined }}>
              {d.reminders.items.length ? d.reminders.items.map((i) => {
                const [w, tone] = PR_STAGE[i.stage] ?? [i.stage, 'plain'];
                return (
                  <Line key={`${i.id}-${i.stage}`} dim={i.read} onPress={() => router.push({ pathname: '/pay/due/[id]', params: { id: String(i.id) } })} title={i.name}
                    sub={[`${i.code} · ${t('Due')} ${fmtDate(i.due_date)}${i.days < 0 ? ` · ${t('{n} day(s) late', { n: -i.days })}` : ''}`, i.payee].filter(Boolean).join('\n')}
                    right={<>
                      <Badge label={t(w)} tone={tone} />
                      <T weight="700">{sar(i.estimated ? i.payable_h : i.outstanding_h)}</T>
                      {i.read ? <T size="xs" muted>{t('Seen')}</T> : <Button small kind="plain" label={t('Seen')} disabled={busy} onPress={() => seen({ occurrence_id: i.id, stage: i.stage })} />}
                    </>} />
                );
              }) : <T size="sm" muted>{t('No reminders right now.')}</T>}
            </Card>
            <T size="xs" muted>{t('Reminders show here and on the home page for everyone in accounts. They stay until the payment is made or you mark them as seen. Nothing is sent by e-mail, SMS or WhatsApp.')}</T>
            <View style={os.row}>
              <Pressable onPress={() => { setDay(''); setMonth(prevMonth(d.month)); }} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('The month before')}><Ionicons name={lang === 'ar' ? 'chevron-forward' : 'chevron-back'} size={22} color={color.ink2} /></Pressable>
              <T weight="700" style={{ flex: 1, textAlign: 'center' }}>{monthName(d.month, lang)}</T>
              <Pressable onPress={() => { setDay(''); setMonth(nextMonth(d.month)); }} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('The month after')}><Ionicons name={lang === 'ar' ? 'chevron-back' : 'chevron-forward'} size={22} color={color.ink2} /></Pressable>
            </View>
            <Card bodyStyle={{ gap: 4, paddingHorizontal: space.sm }}>
              <View style={{ flexDirection: 'row' }}>{[0, 1, 2, 3, 4, 5, 6].map((i) => <T key={i} size="xs" muted style={{ flex: 1, textAlign: 'center' }}>{t(DAY[(d.week_start + i) % 7])}</T>)}</View>
              {monthGrid(d.month, d.week_start).map((w, wi) => (
                <View key={wi} style={{ flexDirection: 'row', gap: 4 }}>
                  {w.map((x, i) => {
                    const os2 = x ? byDay.get(x) ?? [] : [];
                    const late = os2.some((o) => o.overdue), open = os2.some((o) => o.status !== 'PAID');
                    const dot = !os2.length ? undefined : late ? color.bad : open ? color.gold : color.ok;
                    return (
                      <Pressable key={i} disabled={!x} onPress={() => setDay(day === x ? '' : x ?? '')} accessibilityRole="button" accessibilityLabel={x ? fmtDate(x) : undefined}
                        style={{ flex: 1, aspectRatio: 1, borderRadius: 8, alignItems: 'center', justifyContent: 'center', gap: 2, opacity: x ? 1 : 0,
                          backgroundColor: x && x === day ? color.goldTint : undefined, borderWidth: x === d.today ? 1.5 : 0, borderColor: color.accent }}>
                        <T size="sm" weight={os2.length ? '700' : '400'}>{x ? String(Number(x.slice(8))) : ''}</T>
                        {dot ? <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: dot }} /> : null}
                      </Pressable>
                    );
                  })}
                </View>
              ))}
              <View style={[os.row, { flexWrap: 'wrap', justifyContent: 'center', paddingTop: space.sm }]}>
                {([[color.gold, 'To pay'], [color.bad, 'Overdue'], [color.ok, 'Paid']] as const).map(([c, l]) => (
                  <View key={l} style={[os.row, { gap: 4 }]}><View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c }} /><T size="xs" muted>{t(l)}</T></View>
                ))}
              </View>
            </Card>
            <Card title={day ? fmtDate(day) : `${monthName(d.month, lang)} · ${d.rows.length}`} right={day ? <Button small kind="plain" label={t('Whole month')} onPress={() => setDay('')} /> : undefined}
              bodyStyle={{ paddingVertical: shown.length ? 0 : undefined }}>
              <OccList rows={shown.map((o) => ({ ...o, amount_h: o.status === 'PAID' ? o.paid_h : o.payable_h }))} empty={day ? 'Nothing falls due on this day.' : 'Nothing falls due this month.'} />
            </Card>
          </>
        ) : null}
        <View style={{ height: space.xl }} />
      </ScrollView>
    </Screen>
  );
}
