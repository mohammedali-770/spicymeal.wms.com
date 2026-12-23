// My leave, native (the website's MeLeave): what is left of each kind of leave, the requests, and "Ask for leave"
// with an optional medical report or other document (photo or PDF).
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Badge, Button, Card, Loading, Note, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import { balancePhrase, hrStatus, type MyLeave } from '@/lib/me-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

// With ?staff=ID it is that person's leave (the website's #/me/leave?staff=ID), for HR.
export default function MyLeaveScreen() {
  const { staff } = useLocalSearchParams<{ staff?: string }>();
  const { t, lang, user } = useSession();
  const insets = useSafeAreaInsets();
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const r = useQuery({ queryKey: ['me', 'leave', staff], queryFn: () => api<MyLeave>('GET', `/api/hr/leave${staff ? `?staff_id=${staff}` : ''}`) });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const chev = lang === 'ar' ? 'chevron-back' : 'chevron-forward';

  const ask = () => r.data && setSheet({
    title: t('Ask for leave'), ok: t('Send'), done: 'Sent',
    intro: t('Your manager approves first, then HR. Public holidays and your days off are not counted in working-day leave.'),
    fields: [
      { name: 'type_id', label: t('Leave'), kind: 'choose', required: true, options: r.data.balances.map((b) => ({ value: String(b.type.id), label: t(b.type.name) })) },
      { name: 'start_date', label: t('First day'), kind: 'date', required: true, value: riyadhToday() },
      { name: 'end_date', label: t('Last day'), kind: 'date', required: true, value: riyadhToday() },
      { name: 'file', label: t('Medical report or other document (if needed)'), kind: 'file' },
      { name: 'reason', label: t('Note (optional)'), kind: 'long' },
    ],
    save: async (v, files) => {
      const out = await api<{ warning?: string }>('POST', '/api/hr/leave', { type_id: v.type_id, start_date: v.start_date, end_date: v.end_date, reason: v.reason, data: files.file?.data, staff_id: staff || undefined });
      return out.warning;
    },
  });

  return (
    <Screen>
      <TopBar title={staff ? r.data?.staff.name ?? t('Leave') : t('My leave')} icon="airplane" onBack={back} />
      <ScrollView contentContainerStyle={[s.wrap, { paddingBottom: 110 + insets.bottom }]} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        {r.isPending ? <Loading /> : r.isError ? (
          <View style={{ gap: space.md }}><Note tone="bad">{t(r.error.message)}</Note><Button label={t('Try again')} onPress={() => { void r.refetch(); }} /></View>
        ) : (
          <>
            <Card title={t('What you have')} bodyStyle={{ gap: 0 }}>
              {r.data.balances.map((b) => {
                const p = balancePhrase(b);
                return (
                  <View key={b.type.id} style={s.line}>
                    <View style={{ flex: 1 }}>
                      <T weight="600">{t(b.type.name)}</T>
                      {b.type.needs_doc ? <T size="xs" muted>{t('(document needed)')}</T> : null}
                    </View>
                    <T size="sm" weight={b.known && b.available !== undefined ? '700' : '400'} color={b.known ? color.ink : color.ink3} style={{ flexShrink: 1, textAlign: lang === 'ar' ? 'left' : 'right' }}>{t(p.phrase, p.vars)}</T>
                  </View>
                );
              })}
            </Card>
            <Card title={t('Requests')} bodyStyle={{ gap: 0 }}>
              {r.data.requests.length ? r.data.requests.map((x) => {
                const [w, tone] = hrStatus(x.status);
                return (
                  <Pressable key={x.id} onPress={() => router.push({ pathname: '/me/request/[id]', params: { id: String(x.id) } })} style={({ pressed }) => [s.line, pressed && { backgroundColor: color.sunk }]} accessibilityRole="button">
                    <View style={{ flex: 1, gap: 3 }}>
                      <T weight="600">{t(x.type_name ?? '')}</T>
                      <T size="sm" muted>{fmtDate(x.start_date)} – {fmtDate(x.end_date)} · {t('{n} days', { n: x.days })}</T>
                    </View>
                    <Badge label={t(w)} tone={tone} />
                    <Ionicons name={chev} size={16} color={color.ink4} />
                  </Pressable>
                );
              }) : <T muted>{t('No leave asked for yet.')}</T>}
            </Card>
          </>
        )}
      </ScrollView>
      {/* for someone else, only HR asks on their behalf */}
      {!staff || user?.role === 'HR_MANAGER' ? <View style={[s.fabs, { bottom: insets.bottom + space.lg }]}>
        <Pressable onPress={ask} style={s.fab} accessibilityRole="button" disabled={!r.data}>
          <Ionicons name="airplane-outline" size={19} color="#fff" /><T weight="700" color="#fff">{t('Ask for leave')}</T>
        </Pressable>
      </View> : null}
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg, warning) => { setSheet(null); void r.refetch(); Alert.alert(t(msg), warning ? t(warning) : undefined); }} />
    </Screen>
  );
}

const s = StyleSheet.create({
  wrap: { padding: space.lg, gap: space.md },
  line: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, borderBottomWidth: 1, borderBottomColor: color.line },
  fabs: { position: 'absolute', start: space.lg, end: space.lg, flexDirection: 'row' },
  fab: { flex: 1, height: 50, borderRadius: 25, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: color.accent, boxShadow: '0 10px 22px -10px rgba(52,38,22,0.6)' },
});
