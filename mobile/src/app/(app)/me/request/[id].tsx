// One HR request, native (the website's HrRequest, as the person who asked sees it): what it is, the leave
// balance it uses, who else is away, the approval steps, and Cancel request while it can still be cancelled.
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Badge, Button, Card, Loading, Note, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { openAttachment } from '@/lib/mail-file';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { DECISION_WORD, hmmOrDash, hrStatus, requestWhat, STEP_WORD, type HrRequest } from '@/lib/me-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function HrRequestScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useSession();
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const r = useQuery({ queryKey: ['me', 'request', id], queryFn: () => api<HrRequest>('GET', `/api/hr/requests/${id}`) });
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const top = <TopBar title={t('Request')} icon="document-text" onBack={back} />;
  if (r.isPending) return <Screen>{top}<Loading /></Screen>;
  if (r.isError) return <Screen>{top}<View style={{ padding: space.lg, gap: space.md }}><Note tone="bad">{t(r.error.message)}</Note><Button label={t('Try again')} onPress={() => { void r.refetch(); }} /></View></Screen>;
  const x = r.data;
  const [w, tone] = hrStatus(x.status);
  const what = requestWhat(x);
  const cancel = () => setSheet({
    title: t('Cancel request'), ok: t('Cancel request'), danger: true, done: 'Cancelled',
    fields: [{ name: 'reason', label: t('Reason'), kind: 'long', required: x.status === 'APPROVED' }],
    save: async (v) => { await api('POST', `/api/hr/requests/${x.id}/cancel`, v); },
  });
  const minutes = typeof x.data.minutes === 'number' ? x.data.minutes : null;
  const approve = () => setSheet({
    title: t('Approve'), ok: t('Approve'), done: 'Approved',
    fields: [
      ...(x.kind === 'OVERTIME' && minutes != null ? [{ name: 'minutes', label: t('Minutes approved (asked: {n})', { n: minutes }), kind: 'number' as const, value: String(minutes) }] : []),
      { name: 'note', label: t('Note (optional)'), kind: 'long' },
    ],
    save: async (v) => { await api('POST', `/api/hr/requests/${x.id}/decide`, { approve: true, note: v.note, minutes: v.minutes !== undefined && v.minutes !== '' ? Number(v.minutes) : undefined }); },
  });
  const refuse = () => setSheet({
    title: t('Refuse'), ok: t('Refuse'), danger: true, done: 'Refused',
    fields: [{ name: 'note', label: t('Reason'), kind: 'long', required: true }],
    save: async (v) => { await api('POST', `/api/hr/requests/${x.id}/decide`, { approve: false, note: v.note }); },
  });
  const kv = (k: string, v: string | null | undefined) => (v ? <View key={k} style={s.cell}><T size="xs" weight="600" muted>{t(k)}</T><T>{v}</T></View> : null);

  return (
    <Screen>
      {top}
      <ScrollView contentContainerStyle={s.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <View style={{ gap: 6 }}>
          <T size="xl" weight="700">{t(x.label)} <T muted>#{x.id}</T></T>
          <View style={s.badges}><T muted>{x.name}</T><Badge label={t(w)} tone={tone} /></View>
        </View>
        <Card bodyStyle={s.grid}>
          {kv('What', t(what.phrase, what.vars))}{kv('Reason', x.reason)}{kv('Workplace', x.place)}{kv('Asked by', x.created_by_name)}
          {kv('Letter', x.letter?.ref_no)}
        </Card>
        {x.data.doc ? <Button kind="plain" icon="attach" label={t('Open the document')} onPress={() => { openAttachment(`/api/hr/leave/${x.id}/document`, `request-${x.id}`, '').catch((e: Error) => Alert.alert(t(e.message))); }} /> : null}
        {x.letter ? <Button kind="plain" icon="document-text-outline" label={t('Open the letter')} onPress={() => router.push({ pathname: '/me/letter/[id]', params: { id: String(x.letter!.id) } })} /> : null}
        {x.leave ? (
          <Card bodyStyle={{ gap: space.md }}>
            <View style={s.grid}>
              {x.leave.balance?.available !== undefined ? <>{kv('Available before', String(x.leave.balance.available))}{kv('Left after', String(x.leave.after))}</> : null}
              <View style={s.cell}>
                <T size="xs" weight="600" muted>{t('Others in the team away')}</T>
                {x.leave.team_away.length ? x.leave.team_away.map((a, i) => <T key={i}>{a.name} · {fmtDate(a.start_date)}–{fmtDate(a.end_date)}</T>) : <T muted>{t('Nobody')}</T>}
              </View>
            </View>
            {x.leave.warning ? <Note tone="warn">{t(x.leave.warning)}</Note> : null}
          </Card>
        ) : null}
        <Card title={t('Steps')} bodyStyle={{ gap: space.md }}>
          {x.steps.map((st, i) => (
            <View key={i} style={s.step}>
              <View style={[s.dot, { backgroundColor: st.decision === 'REFUSED' ? color.bad : st.decision === 'APPROVED' ? color.ok : color.gold400 }]} />
              <View style={{ flex: 1, gap: 2 }}>
                <T weight="600">{st.step === 'ASK' ? t('Asked') : `${t(STEP_WORD[st.step] ?? st.step)} · ${t(DECISION_WORD[st.decision] ?? st.decision)}`}{st.data?.minutes_ok !== undefined ? ` (${hmmOrDash(st.data.minutes_ok)})` : ''}</T>
                <T size="xs" muted>{fmtDateTime(st.at)} · {st.by_name}</T>
                {st.note ? <T size="sm">{st.note}</T> : null}
              </View>
            </View>
          ))}
        </Card>
        {x.can.decide ? (
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <Button style={{ flex: 1 }} kind="plain" label={t('Refuse')} onPress={refuse} />
            <Button style={{ flex: 1 }} icon="checkmark" label={t('Approve')} onPress={approve} />
          </View>
        ) : null}
        {x.can.cancel ? <Button kind="plain" label={t('Cancel request')} onPress={cancel} /> : null}
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void r.refetch(); Alert.alert(t(msg)); }} />
    </Screen>
  );
}

const s = StyleSheet.create({
  wrap: { padding: space.lg, gap: space.md, paddingBottom: 60 },
  badges: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: space.md, columnGap: space.md },
  cell: { width: '46%', flexGrow: 1, gap: 2 },
  step: { flexDirection: 'row', gap: space.sm },
  dot: { width: 10, height: 10, borderRadius: 5, marginTop: 5 },
});
