// Reviews and warnings of one person, native (the website's HrReviewPerson): the reviews (tap one to read it), the
// written warnings (tap one to open its letter), "New review" and "Issue a written warning", and for HR the list of
// who opened these records.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Failed } from '@/components/OrdersUi';
import { Badge, Button, Card, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { period, reviewBody, score, scoreChoices, VIEW_WHAT, warnStatus, type Review, type ReviewPerson, type ReviewRow } from '@/lib/review-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function HrReviewPerson() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, lang } = useSession();
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const [open, setOpen] = useState<Review | null>(null);
  const [busy, setBusy] = useState(0);
  const r = useQuery({ queryKey: ['hr', 'review-person', id], queryFn: () => api<ReviewPerson>('GET', `/api/hr/reviews/person/${id}`) });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const back = () => (router.canGoBack() ? router.back() : router.replace('/hr/reviews'));
  const chev = lang === 'ar' ? 'chevron-back' : 'chevron-forward';
  const top = <TopBar title={t('Reviews and warnings')} icon="ribbon" onBack={back} />;
  if (r.isPending) return <Screen>{top}<Loading /></Screen>;
  if (r.isError) return <Screen>{top}<Failed error={r.error} retry={() => { void r.refetch(); }} /></Screen>;
  const d = r.data, p = d.staff;

  const reviewForm = (cur: Review | null) => setSheet({
    title: t(cur ? 'Change the review' : 'New review'), ok: t('Save'), done: 'Saved',
    intro: t('Score each line from 1 to 5. The person does not see the review.'),
    fields: [
      { name: 'period_from', label: t('Period from'), kind: 'date', required: true, value: cur?.period_from ?? d.default_period.from },
      { name: 'period_to', label: t('Period to'), kind: 'date', required: true, value: cur?.period_to ?? d.default_period.to },
      ...d.criteria.map(([k, label]) => ({ name: 's_' + k, label: t(label), kind: 'choose' as const, required: true, value: cur ? String(cur.scores[k] ?? '') : '', options: scoreChoices(d.score_words, t) })),
      { name: 'strengths', label: t('Strengths'), kind: 'long', max: 1000, value: cur?.strengths ?? '' },
      { name: 'improve', label: t('To improve'), kind: 'long', max: 1000, value: cur?.improve ?? '' },
      { name: 'goals', label: t('Goals for the next period'), kind: 'long', max: 1000, value: cur?.goals ?? '' },
    ],
    save: async (v) => { await api(cur ? 'PUT' : 'POST', cur ? `/api/hr/reviews/${cur.id}` : '/api/hr/reviews', reviewBody(p.id, d.criteria, v)); setOpen(null); },
  });
  const warn = () => setSheet({
    title: t('Issue a written warning'), ok: t('Issue'), done: 'Written warning issued',
    intro: t('The person is told at once and reads the letter here. Only HR can withdraw a written warning.'),
    fields: [
      { name: 'level', label: t('Written warning'), kind: 'choose', required: true, value: d.next_level, options: d.levels.map(([v, l]) => ({ value: v, label: t(l) })) },
      { name: 'reason_kind', label: t('Reason'), kind: 'choose', required: true, options: d.reasons.map(([v, l]) => ({ value: v, label: t(l) })) },
      { name: 'incident_date', label: t('Date of the incident'), kind: 'date', required: true, value: d.today },
      { name: 'lang', label: t('Language'), kind: 'choose', required: true, value: 'en', options: [{ value: 'en', label: 'English' }, { value: 'ar', label: 'العربية' }] },
      { name: 'details', label: t('What happened'), kind: 'long', required: true, max: 1500 },
      { name: 'expected', label: t('What is expected from now on (optional)'), kind: 'long', max: 1000 },
    ],
    save: async (v) => { await api('POST', '/api/hr/warnings', { staff_id: p.id, ...v }); },
  });
  // Reading a review is written down by the server, so it is fetched only when the line is pressed.
  const read = async (x: ReviewRow, then: 'show' | 'edit') => {
    if (then === 'show' && open?.id === x.id) return setOpen(null);
    setBusy(x.id);
    try {
      const full = await api<Review>('GET', `/api/hr/reviews/${x.id}`);
      if (then === 'edit') reviewForm(full); else setOpen(full);
    } catch (e) { Alert.alert(t((e as Error).message)); } finally { setBusy(0); }
  };
  const fact = (label: string, n?: number) => <T size="sm" muted>{t(label)}: {n ?? 0}</T>;
  const words = (label: string, v: string | null) => (v ? <View style={{ gap: 2 }}><T size="xs" muted>{t(label)}</T><T size="sm">{v}</T></View> : null);

  return (
    <Screen>
      {top}
      <ScrollView contentContainerStyle={s.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={p.name} icon="person" sub={[p.staff_no, p.job_title, p.place, p.status === 'LEFT' ? t('Has left') : null].filter(Boolean).join(' · ')} />
        {d.can.write ? (
          <View style={s.acts}>
            <Button small kind="plain" icon="document-text-outline" label={t('Issue a written warning')} onPress={warn} style={{ flexGrow: 1 }} />
            <Button small icon="add" label={t('New review')} onPress={() => reviewForm(null)} style={{ flexGrow: 1 }} />
          </View>
        ) : null}
        <Card title={t('Reviews')} bodyStyle={{ gap: 0 }}>
          {d.reviews.length ? d.reviews.map((x) => (
            <View key={x.id} style={s.block}>
              <Pressable onPress={() => { void read(x, 'show'); }} style={s.top} accessibilityRole="button">
                <View style={{ flex: 1, gap: 2 }}>
                  <T weight="600">{period(x)}</T>
                  <T size="xs" muted>{t('Written by')}: {x.by_name ?? '—'} · {fmtDateTime(x.created_at)}</T>
                </View>
                <T weight="700" size="lg">{score(x.overall)}</T>
                <Ionicons name={open?.id === x.id ? 'chevron-up' : 'chevron-down'} size={16} color={color.ink4} />
              </Pressable>
              {busy === x.id ? <Loading /> : null}
              {open?.id === x.id ? (
                <View style={{ gap: space.sm }}>
                  {open.lines.map((l) => (
                    <View key={l.key} style={s.top}><T size="sm" style={{ flex: 1 }}>{t(l.label)}</T><T size="sm" weight="700">{l.score ?? '—'}</T><T size="xs" muted>{l.word ? t(l.word) : ''}</T></View>
                  ))}
                  {fact('Late days in the period', open.facts.late_days)}
                  {fact('Absent days in the period', open.facts.absent_days)}
                  {fact('Leave days in the period', open.facts.leave_days)}
                  {fact('Written warnings in the period', open.facts.warnings)}
                  {words('Strengths', open.strengths)}
                  {words('To improve', open.improve)}
                  {words('Goals for the next period', open.goals)}
                  {x.can_edit ? <View style={s.acts}><Button small kind="plain" icon="create-outline" label={t('Change the review')} onPress={() => reviewForm(open)} style={{ flexGrow: 1 }} /></View> : null}
                </View>
              ) : null}
            </View>
          )) : <T muted>{t('No reviews yet.')}</T>}
        </Card>
        <Card title={t('Written warnings')} bodyStyle={{ gap: 0 }}>
          {d.warnings.length ? d.warnings.map((w) => {
            const [word, tone] = warnStatus(w);
            return (
              <Pressable key={w.id} onPress={() => router.push({ pathname: '/hr/warning/[id]', params: { id: String(w.id) } })} style={({ pressed }) => [s.line, pressed && { backgroundColor: color.sunk }]} accessibilityRole="button">
                <View style={{ flex: 1, gap: 3 }}>
                  <T weight="600">{t(w.level_label)}</T>
                  <T size="xs" muted>{w.ref_no} · {t(w.reason_label)} · {fmtDate(w.incident_date)}</T>
                  <T size="xs" muted>{t('Issued by')}: {w.issued_by_name ?? '—'}</T>
                  <View style={{ flexDirection: 'row' }}><Badge label={t(word)} tone={tone} /></View>
                </View>
                <Ionicons name={chev} size={16} color={color.ink4} />
              </Pressable>
            );
          }) : <T muted>{t('No written warnings.')}</T>}
        </Card>
        {d.views ? (
          <Card title={t('Who opened these records')} bodyStyle={{ gap: 0 }}>
            {d.views.length ? d.views.map((v, i) => (
              <View key={i} style={s.line}>
                <View style={{ flex: 1, gap: 2 }}><T size="sm" weight="600">{v.by_name}</T><T size="xs" muted>{fmtDateTime(v.at)}</T></View>
                <T size="sm" muted>{t(VIEW_WHAT[v.what] ?? v.what)}</T>
              </View>
            )) : <T muted>{t('Nobody has opened them yet.')}</T>}
          </Card>
        ) : null}
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void r.refetch(); Alert.alert(t(msg)); }} />
    </Screen>
  );
}

const s = StyleSheet.create({
  wrap: { padding: space.lg, gap: space.md, paddingBottom: 60 },
  acts: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  line: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, borderBottomWidth: 1, borderBottomColor: color.line },
  block: { gap: space.sm, paddingVertical: space.md, borderBottomWidth: 1, borderBottomColor: color.line },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.md },
});
