// A written warning, native (the website's HrWarning): the letter as it was issued, right to left when it is in
// Arabic. The person it is addressed to confirms reading it; HR can withdraw it with a reason.
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Badge, Button, Card, Loading, Note, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { warnStatus, type Warning } from '@/lib/review-core';
import { useSession } from '@/lib/session';
import { color, shadow, space } from '@/lib/theme';

export default function WarningScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useSession();
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const [busy, setBusy] = useState(false);
  const r = useQuery({ queryKey: ['hr', 'warning', id], queryFn: () => api<Warning>('GET', `/api/hr/warnings/${id}`) });
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const top = <TopBar title={t('Written warning')} icon="document-text" onBack={back} />;
  if (r.isPending) return <Screen>{top}<Loading /></Screen>;
  if (r.isError) return <Screen>{top}<View style={{ padding: space.lg, gap: space.md }}><Note tone="bad">{t(r.error.message)}</Note><Button label={t('Try again')} onPress={() => { void r.refetch(); }} /></View></Screen>;
  const w = r.data;
  const rtl = w.lang === 'ar';
  const align = { textAlign: rtl ? 'right' : 'left', writingDirection: rtl ? 'rtl' : 'ltr' } as const;
  const [word, tone] = warnStatus(w);
  const confirm = async () => {
    setBusy(true);
    try { await api('POST', `/api/hr/warnings/${w.id}/read`); await r.refetch(); Alert.alert(t('Read and confirmed')); } catch (e) { Alert.alert(t((e as Error).message)); } finally { setBusy(false); }
  };
  const withdraw = () => setSheet({
    title: t('Withdraw'), ok: t('Withdraw'), done: 'Withdrawn', danger: true, intro: t('The letter stays on file marked as withdrawn, and the person is told.'),
    fields: [{ name: 'reason', label: t('Reason'), kind: 'long', required: true, max: 300 }],
    save: async (v) => { await api('POST', `/api/hr/warnings/${w.id}/withdraw`, { reason: v.reason }); },
  });
  return (
    <Screen>
      {top}
      <ScrollView contentContainerStyle={s.wrap}>
        <View style={{ flexDirection: 'row' }}><Badge label={t(word)} tone={tone} /></View>
        {w.can.read ? <Note tone="warn">{t('Read the letter, then press “I have read this letter”. This records that you received it, not that you agree with it.')}</Note> : null}
        {w.status === 'WITHDRAWN' ? <Note tone="warn">{t('This written warning was withdrawn.')} {w.withdraw_reason ?? ''}</Note> : null}
        <View style={[s.paper, shadow.card]}>
          <View style={s.head}>
            <T weight="700" style={{ flex: 1 }}>{w.company}</T>
            <View style={{ alignItems: 'flex-end' }}><T size="sm">{w.ref_no}</T><T size="sm" muted>{fmtDate(w.date)}</T></View>
          </View>
          <T style={[{ lineHeight: 26 }, align]}>{w.body}</T>
          <View style={{ marginTop: space.xxl }}>
            <T weight="600" style={align}>{w.signatory || w.issued_by_name || ''}</T>
            <T muted style={align}>{rtl ? 'الموارد البشرية' : 'Human Resources'}</T>
          </View>
        </View>
        {w.can.read ? <Button icon="checkmark" label={t('I have read this letter')} busy={busy} onPress={() => { void confirm(); }} /> : null}
        {w.mine ? null : (
          <Card bodyStyle={{ gap: space.sm }}>
            <T size="sm">{t('Addressed to')}: {w.staff.staff_no} · {w.staff.name}</T>
            <T size="sm">{t('Issued by')}: {w.issued_by_name ?? '—'}</T>
            <T size="sm">{t('Opened by the person')}: {w.seen_at ? fmtDateTime(w.seen_at) : t('Not yet')}</T>
            <T size="sm">{t('Read and confirmed')}: {w.read_at ? fmtDateTime(w.read_at) : t('Not yet')}</T>
          </Card>
        )}
        {w.can.withdraw ? <Button kind="plain" label={t('Withdraw')} onPress={withdraw} /> : null}
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void r.refetch(); Alert.alert(t(msg)); }} />
    </Screen>
  );
}

const s = StyleSheet.create({
  wrap: { padding: space.lg, gap: space.md, paddingBottom: 60 },
  paper: { backgroundColor: '#fff', borderRadius: 12, padding: space.xl, gap: space.lg, borderWidth: 1, borderColor: color.line },
  head: { flexDirection: 'row', gap: space.md, paddingBottom: space.md, borderBottomWidth: 2, borderBottomColor: color.gold400 },
});
