// What a scanned equipment label opens for everyone below the supervisor (the website's AssetScan): what it is,
// where it belongs, whether it works, what is already reported, and a short form to say it needs maintenance —
// by voice or in words. No costs, supplier, purchase, warranty or history: those stay on the full page.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, RefreshControl, ScrollView, TextInput, View } from 'react-native';
import { Info, Place } from '@/components/MaintRegUi';
import { Failed, os } from '@/components/OrdersUi';
import { Toggle } from '@/components/StockUi';
import { Badge, Button, Card, Field, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { VoiceRecorder, type Voice } from '@/components/VoiceNote';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { M_STATE } from '@/lib/maint-core';
import { A_STATE, canReport, openReports, type ScanView } from '@/lib/maint-reg-core';
import { useSession } from '@/lib/session';
import { color, font, radius, text } from '@/lib/theme';

export function AssetScan({ id }: { id: string }) {
  const { t, lang } = useSession();
  const qc = useQueryClient();
  const a = useQuery({ queryKey: ['maint', 'scan', id], queryFn: () => api<ScanView>('GET', `/api/maint/assets/${id}/scan`) });
  useFocusEffect(useCallback(() => { void a.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [down, setDown] = useState(false);
  const [voice, setVoice] = useState<Voice | null>(null);
  const [rec, setRec] = useState(0);   // a new key clears the recorder after sending
  const [busy, setBusy] = useState(false);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const d = a.data;

  const send = async () => {
    if (!d || !canReport(title, !!voice)) { Alert.alert(t('Record a voice note or type the problem')); return; }
    setBusy(true);
    try {
      const r = await api<{ number: string }>('POST', `/api/maint/assets/${d.id}/report`, { title: title.trim(), description, asset_down: down ? '1' : '', ...(voice ?? {}) });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Alert.alert(t('{n} sent', { n: r.number }));
      setTitle(''); setDescription(''); setDown(false); setVoice(null); setRec((k) => k + 1);
      void qc.invalidateQueries({ queryKey: ['maint'] });
    } catch (e) { Alert.alert(t('Not sent'), t((e as Error).message)); } finally { setBusy(false); }
  };

  if (a.isPending) return <Screen><TopBar title={t('Report a problem')} icon="construct" onBack={back} /><Loading /></Screen>;
  if (a.isError || !d) return <Screen><TopBar title={t('Report a problem')} icon="construct" onBack={back} /><Failed error={a.error ?? new Error('Not found')} retry={() => { void a.refetch(); }} /></Screen>;
  const st = A_STATE[d.status];
  const open = openReports(d);
  return (
    <Screen>
      <TopBar title={d.code ?? t('Report a problem')} icon={d.kind === 'VEHICLE' ? 'car' : 'construct'} onBack={back} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={a.isRefetching} onRefresh={() => { void a.refetch(); }} />}>
          <PageHead title={d.name} sub={d.type_label ? t(d.type_label) : t(d.kind === 'VEHICLE' ? 'Vehicle' : 'Equipment')} icon={d.kind === 'VEHICLE' ? 'car' : 'construct'} />
          {st ? <View style={os.row}><Badge label={t(st[0])} tone={st[1]} /></View> : null}
          {d.status === 'OUT_OF_ORDER' ? <Note tone="warn">{t('Out of order: reported as not working and waiting for repair.')}</Note> : null}
          {d.status === 'UNDER_REPAIR' ? <Note tone="info">{t('Under repair: maintenance is working on it.')}</Note> : null}
          <Card>
            <Info k={t('Asset code')}>{d.code}</Info>
            <Info k={t('Where')}><Place type={d.location_type} branch={d.branch_name} /></Info>
            <Info k={t('Plate / serial')}>{d.tag}</Info>
            <Info k={t('Brand')}>{d.brand}</Info>
            <Info k={t('Model')}>{d.model}</Info>
          </Card>
          {d.requests.length ? (
            <Card title={t(open.length ? 'Already reported' : 'Your recent reports')}>
              {d.requests.map((r) => {
                const ms = M_STATE[r.status as keyof typeof M_STATE];
                return (
                  <View key={r.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 }}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <T weight="600">{r.title === 'Voice note' ? t('Voice note') : r.title}{r.mine ? <T muted size="sm"> {t('(you)')}</T> : null}</T>
                      <T size="xs" muted>{r.number} · {fmtDate(r.requested_at.slice(0, 10))}</T>
                    </View>
                    {ms ? <Badge label={t(ms[0])} tone={ms[1]} /> : null}
                  </View>
                );
              })}
            </Card>
          ) : null}
          {d.can_report ? (
            <Card title={t('Report a problem')}>
              <View style={{ gap: 14 }}>
                {open.length ? <Note tone="gold">{t('This is already reported. Send a new report only if it is a different problem.')}</Note> : null}
                <T weight="600" size="sm">{t('Say what is wrong')}</T>
                <VoiceRecorder key={rec} onChange={setVoice} />
                <Field label={t('Or type it')} value={title} onChangeText={setTitle} maxLength={150} placeholder={t('e.g. Not cooling, door does not close')} />
                <View style={{ gap: 6 }}>
                  <T size="sm" weight="500" color={color.ink2}>{t('Details (optional)')}</T>
                  <TextInput value={description} onChangeText={setDescription} multiline maxLength={2000} placeholder={t('Since when, anything already tried')} placeholderTextColor={color.ink4}
                    style={{ minHeight: 80, borderWidth: 1, borderColor: color.line2, borderRadius: radius.md, padding: 12, backgroundColor: '#fff', fontSize: text.base, color: color.ink, textAlignVertical: 'top', fontFamily: font(lang), textAlign: lang === 'ar' ? 'right' : 'left' }}
                    accessibilityLabel={t('Details (optional)')} />
                </View>
                <Toggle on={down} onChange={setDown} label={t('It has stopped working')} tone={color.bad} />
                <T size="sm" muted>{t('Your report goes to the maintenance supervisor. You are told when it is done.')}</T>
                <Button icon="send" label={t('Send report')} onPress={() => { void send(); }} busy={busy} disabled={!canReport(title, !!voice)} />
              </View>
            </Card>
          ) : <Note tone="info">{t('This has been retired and is no longer looked after.')}</Note>}
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}
