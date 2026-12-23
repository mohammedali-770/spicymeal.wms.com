// Sales Intelligence: one alert, its facts and possible explanations, and the follow-up (status and note) kept from one
// night to the next. An alert is a signal to look at, never a finding about a person.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { useLeaveGuard } from '@/components/LeaveGuard';
import { Failed, os } from '@/components/OrdersUi';
import { SiCard } from '@/components/SiUi';
import { Badge, Button, Field, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { useSession } from '@/lib/session';
import { SI_SEV_TONE, SI_TRIAGE, alertNum, branchName, num, range, triageLabel, type SiAlerts, type SiMeta } from '@/lib/si-core';
import { space } from '@/lib/theme';

export default function SiAlertScreen() {
  const { t, lang } = useSession();
  const qc = useQueryClient();
  const { key = '' } = useLocalSearchParams<{ key: string }>();
  const meta = useQuery({ queryKey: ['si', 'meta'], queryFn: () => api<SiMeta>('GET', '/api/si/meta') });
  const r = useQuery({ queryKey: ['si', 'alerts', 'status=all'], queryFn: () => api<SiAlerts>('GET', '/api/si/alerts?status=all') });
  const a = r.data?.alerts.find((x) => x.alert_key === key);
  const [status, setStatus] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const dirty = !!a && ((status != null && status !== a.triage.status) || (note != null && note !== (a.triage.note ?? '')));
  const release = useLeaveGuard(dirty, t('Leave without saving?'), t('Your changes to the follow-up are not saved yet.'));
  const save = async () => {
    if (!a) return;
    setBusy(true);
    try {
      await api('PUT', `/api/si/alerts/${encodeURIComponent(a.alert_key)}/triage`, { status: status ?? a.triage.status, note: note ?? a.triage.note ?? '' });
      await qc.invalidateQueries({ queryKey: ['si'] });
      release();
      Alert.alert(t('Saved'));
      setStatus(null); setNote(null);
    } catch (e) { Alert.alert(t('Something went wrong'), e instanceof Error ? t(e.message) : String(e)); }
    finally { setBusy(false); }
  };
  const row = (k: string, v: string) => <View key={k} style={os.line}><T size="sm" muted style={{ width: 120 }}>{t(k)}</T><T size="sm" style={{ flex: 1 }}>{v}</T></View>;
  const list = (title: string, xs: string[] | undefined) => (xs?.length ? <SiCard title={t(title)}>{xs.map((x) => <T key={x} size="sm">{`• ${x}`}</T>)}</SiCard> : null);
  return (
    <Screen>
      <TopBar title={t('Alert')} icon="alert-circle-outline" onBack={() => (router.canGoBack() ? router.back() : router.replace('/si'))} />
      <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled">
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : !a ? <Note tone="warn">{t('This alert is no longer in the list.')}</Note> : <>
          <PageHead title={(lang === 'ar' && a.title_ar) || a.title_en} icon="alert-circle-outline" />
          <View style={[os.row, { flexWrap: 'wrap' }]}><Badge label={t(a.severity)} tone={SI_SEV_TONE[a.severity] ?? 'plain'} /><Badge label={t(a.category)} dot={false} /><Badge label={t(triageLabel(a.triage.status))} dot={false} /></View>
          <Note tone="info">{t('An alert is a statistical signal to look at, not a finding about any person.')}</Note>
          <SiCard title={t('Details')}>
            <View>
              {row('Branch', a.lw_branch ? branchName(meta.data, a.lw_branch, lang) : '—')}
              {row('Period', range(a.period_from, a.period_to, lang))}
              {row('Compared with', t(a.baseline))}
              {row('Observed', `${alertNum(a.observed?.value)} ${a.observed?.unit ? t(a.observed.unit) : ''}`)}
              {row('Expected', `${alertNum(a.expected?.value)}${a.expected?.n_obs ? ` (${t('from {n} earlier periods', { n: a.expected.n_obs })})` : ''}`)}
              {a.expected?.range ? row('Normal range', `${alertNum(a.expected.range[0])} – ${alertNum(a.expected.range[1])}`) : null}
              {row('Difference', [alertNum(a.variance?.abs), a.variance?.pct != null ? `${num(a.variance.pct, 1)}%` : '', a.variance?.z != null ? `z ${num(a.variance.z, 1)}` : ''].filter(Boolean).join(' · '))}
              {row('First detected', fmtDateTime(a.first_detected_at))}
              {row('Last detected', fmtDateTime(a.detected_at))}
            </View>
          </SiCard>
          {list('Facts', a.facts)}
          {list('Possible explanations (not checked)', a.hypotheses)}
          {list('What to look at', a.recommended)}
          {a.lw_branch && a.period_to ? <Button kind="plain" icon="receipt-outline" label={t('Open the orders of the last day')} onPress={() => router.push({ pathname: '/si/day', params: { branch: a.lw_branch ?? '', date: a.period_to } })} /> : null}
          <SiCard title={t('Follow-up')}>
            <View style={{ gap: space.sm }}>
              <Choose label={t('Status')} value={status ?? a.triage.status} options={SI_TRIAGE.map(([v, l]) => ({ value: v, label: t(l) }))} onChange={setStatus} />
              <Field label={t('Note')} value={note ?? a.triage.note ?? ''} onChangeText={setNote} multiline />
              {a.triage.by ? <T size="xs" muted>{`${t('Last change:')} ${a.triage.by} · ${a.triage.at ? fmtDateTime(a.triage.at) : ''}`}</T> : null}
              <Button label={t('Save')} icon="checkmark" busy={busy} disabled={!dirty} onPress={() => { void save(); }} />
            </View>
          </SiCard>
          {(a.history?.length ?? 0) > 1 ? <SiCard title={t('Follow-up history')}>
            {a.history!.map((h, i) => <T key={i} size="sm">{`• ${fmtDateTime(h.at)} · ${h.by ?? ''} · ${t(triageLabel(h.status))}${h.note ? ` · ${h.note}` : ''}`}</T>)}
          </SiCard> : null}
        </>}
      </ScrollView>
    </Screen>
  );
}
