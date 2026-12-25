// AI Settings (the website's #/ai, administrator only): Claude (Anthropic) inside the system: which model, how much it
// may spend each month, which features are on, and what it has cost. The API key is never typed here: it is a server setting.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { useLeaveGuard } from '@/components/LeaveGuard';
import { Failed, os } from '@/components/OrdersUi';
import { Toggle } from '@/components/StockUi';
import { Badge, Button, Card, CardDivider, Field, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { AI_FEATURE, BRIEF_HOURS, aiChanged, aiForm, aiSaveBody, aiState, aiUsd, capUsed, type AiForm, type AiStatus } from '@/lib/ai-core';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { useSession } from '@/lib/session';
import { color, radius, space } from '@/lib/theme';

export default function AiSettings() {
  const { t } = useSession();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['ai', 'settings'], queryFn: () => api<AiStatus>('GET', '/api/ai') });
  const [saved, setSaved] = useState<AiForm | null>(null);
  const [v, setV] = useState<AiForm | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!q.data) return;
    if (saved && v && aiChanged(saved, v)) return; // keep what is typed
    const f = aiForm(q.data.settings);
    setSaved(f); setV(f);
  }, [q.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const changed = !!(saved && v && aiChanged(saved, v));
  useLeaveGuard(changed, t('Leave without saving?'), t('Your changes are not saved yet.'));
  const set = <K extends keyof AiForm>(k: K) => (x: AiForm[K]) => setV((o) => (o ? { ...o, [k]: x } : o));
  const save = async () => {
    if (!v) return;
    setBusy(true);
    try {
      await api('PUT', '/api/ai', aiSaveBody(v));
      setSaved(v);
      void qc.invalidateQueries({ queryKey: ['ai'] });
      Alert.alert(t('Saved'));
    } catch (e) { Alert.alert(t('Not sent'), t((e as Error).message)); } finally { setBusy(false); }
  };
  const s = q.data;
  const [state, tone] = s ? aiState(s) : ['', 'warn' as const];
  const used = s ? capUsed(s.spent_micro, s.cap_micro) : 0;

  return (
    <Screen>
      <TopBar title={t('AI Settings')} icon="star-outline" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 60 }]} keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('AI Settings')} sub={t('Claude (Anthropic) inside the system: which model, how much it may spend, and what it has cost.')} icon="star-outline" />
        {q.isPending || (s && !v) ? <Loading /> : q.isError ? <Failed error={q.error} retry={() => { void q.refetch(); }} /> : s && v ? <>
          <Note tone={tone}>{t(state)}</Note>

          <Card title={t('1. Key on the server')} bodyStyle={{ gap: space.sm }}>
            <View style={os.row}>
              <Badge label={s.key_set ? t('Set') : t('Missing')} tone={s.key_set ? 'ok' : 'bad'} />
              <T size="sm" weight="600">ANTHROPIC_API_KEY</T>
            </View>
            <T size="sm" muted>{t('the Claude API key from console.anthropic.com')}</T>
            <T size="sm" muted>{t('For safety the key is never typed into this screen or kept in the database. It is added to the server\'s settings (Vercel → Settings → Environment Variables), then the system is published again.')}</T>
          </Card>

          <Card title={t('2. Settings')} bodyStyle={{ gap: space.md }}>
            <Toggle on={v.enabled} onChange={set('enabled')} label={t('AI switched on')} />
            <Choose label={t('AI model')} value={v.model} onChange={set('model')}
              options={s.models.map((m) => ({ value: m.id, label: `${m.label} ($${m.in} / $${m.out} ${t('per million tokens')})` }))} />
            <Field label={t('Monthly spend cap (US dollars)')} value={v.cap} onChangeText={set('cap')} inputMode="numeric" />
            <Toggle on={v.brief_enabled} onChange={set('brief_enabled')} label={t('Write the daily brief')} />
            <Choose label={t('Daily brief after (Riyadh time)')} value={v.brief_hour} onChange={set('brief_hour')} options={BRIEF_HOURS.map((h) => ({ value: h, label: h + ':00' }))} />
            <Toggle on={v.receipts_enabled} onChange={set('receipts_enabled')} label={t('Read receipts and supplier invoices (accounts)')} />
            <Toggle on={v.email_enabled} onChange={set('email_enabled')} label={t('Email helper: summary and draft reply (everyone with email)')} />
            <Toggle on={v.assistant_enabled} onChange={set('assistant_enabled')} label={t('Ask the ERP assistant (administrator and CFO)')} />
            <Toggle on={v.handbook_enabled} onChange={set('handbook_enabled')} label={t('Ask the handbook (all staff, from the published handbook pages only)')} />
            <Button icon="checkmark" label={t('Save')} onPress={() => { void save(); }} busy={busy} disabled={!changed} />
          </Card>

          <Card title={t('This month')} right={<T size="sm" muted>{s.month}</T>} bodyStyle={{ gap: space.sm }}>
            <T><T weight="700">{aiUsd(s.spent_micro)}</T> <T muted>{t('of')}</T> <T weight="700">{aiUsd(s.cap_micro)}</T></T>
            <View style={{ height: 8, borderRadius: radius.full, backgroundColor: color.line, overflow: 'hidden' }}>
              <View style={{ width: `${used}%`, height: 8, backgroundColor: used >= 100 ? color.bad : color.accent }} />
            </View>
            <T size="sm" muted>{t('When the cap is reached, AI stops until next month or until the cap is raised, and you get a notification.')}</T>
            <CardDivider />
            {s.by_feature.length ? s.by_feature.map((f) => (
              <View key={f.feature} style={os.row}>
                <T weight="600" style={{ flex: 1 }}>{t(AI_FEATURE[f.feature] ?? f.feature)}</T>
                <T size="sm" muted>{t('Calls')} {f.calls}{f.failed ? ` · ${t('Failed')} ${f.failed}` : ''}</T>
                <T size="sm" weight="600">{aiUsd(f.cost_micro)}</T>
              </View>
            )) : <T muted>{t('Nothing yet')}</T>}
          </Card>

          <Card title={t('Last calls')} bodyStyle={{ gap: space.sm }}>
            {s.recent.length ? s.recent.map((r, i) => (
              <View key={i} style={{ gap: 2, paddingBottom: space.sm, borderBottomWidth: i < s.recent.length - 1 ? 1 : 0, borderBottomColor: color.line }}>
                <View style={os.row}>
                  <T weight="600" style={{ flex: 1 }}>{t(AI_FEATURE[r.feature] ?? r.feature)}</T>
                  <Badge label={r.status === 'OK' ? 'OK' : t('Failed')} tone={r.status === 'OK' ? 'ok' : 'bad'} />
                </View>
                <T size="sm" muted>{[fmtDateTime(r.at), r.name ?? t('Scheduled'), `${r.input_tokens} / ${r.output_tokens}`, aiUsd(r.cost_micro)].join(' · ')}</T>
                {r.status !== 'OK' && r.error ? <T size="sm" color={color.bad}>{r.error}</T> : null}
              </View>
            )) : <T muted>{t('Nothing yet')}</T>}
          </Card>
        </> : null}
      </ScrollView>
    </Screen>
  );
}
