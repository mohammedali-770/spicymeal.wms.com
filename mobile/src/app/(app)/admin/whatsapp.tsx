// WhatsApp (the website's #/whatsapp, administrator only): notifications and reminders on WhatsApp, and replies from
// WhatsApp straight into the conversation. The keys live on the server only; this screen shows which are there,
// changes the settings, sends a test message and shows who switched it on and the last messages.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { useLeaveGuard } from '@/components/LeaveGuard';
import { Failed, os } from '@/components/OrdersUi';
import { Stat, Stats, Toggle } from '@/components/StockUi';
import { Badge, Button, Card, Field, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { WA_DELIVERY, WA_HOURS, WA_KEYS, WA_LANGS, WA_SENT, WA_STAT, waBody, type WaSettings, type WaStatus } from '@/lib/admin2-core';
import { api, API_URL } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

// The steps are written whole in each language (as on the website: too long to translate piece by piece)
function steps(lang: string, template: string): string[] {
  const hook = `${API_URL}/api/whatsapp/webhook`, body = 'SpicyMeal: {{1}}';
  return lang === 'ar' ? [
    'افتح حساب Meta Business وحساب WhatsApp Business للشركة، برقم الهاتف الذي سترسل منه الشركة. لا يمكن استخدام هذا الرقم أيضًا في تطبيق واتساب العادي.',
    'في Meta for Developers أنشئ تطبيقًا من نوع Business وأضف إليه WhatsApp. انسخ Phone number ID (معرّف رقم الهاتف).',
    'أنشئ رمز وصول دائمًا (مستخدم نظام لديه صلاحية إرسال رسائل واتساب). انسخ App secret (السر الخاص بالتطبيق). اختر كلمة عشوائية طويلة لتكون رمز التحقق.',
    `أنشئ قالب رسالة باسم ${template} من فئة Utility، باللغة المختارة أعلاه، بهذا النص: ${body}. انتظر حتى توافق Meta عليه.`,
    `في Webhooks اجعل عنوان الاستدعاء ${hook}، ورمز التحقق كلمتك العشوائية، واشترك في messages.`,
    'أعطِ المفاتيح الأربعة للشخص المسؤول عن الخادم. بعد إعادة التشغيل، فعّل واتساب هنا واضغط «أرسل لي رسالة تجريبية» (أضف رقمك أولًا في «إشعاراتي»).',
  ] : [
    'Open a Meta Business account and a WhatsApp Business account for the company, with the phone number the company will send from. That number cannot also be used in the normal WhatsApp app.',
    'In Meta for Developers, create an app of type Business and add WhatsApp to it. Copy the Phone number ID.',
    'Create a permanent access token (a system user with the WhatsApp messaging permission). Copy the app\'s App secret. Make up a long random word to use as the verify token.',
    `Create a message template named ${template}, category Utility, in the language chosen above, with this text: ${body}. Wait until Meta approves it.`,
    `Under Webhooks, set the callback address to ${hook}, the verify token to your random word, and subscribe to messages.`,
    'Give the four keys to whoever looks after the server. After the restart, switch WhatsApp on here and press "Send me a test message" (add your own number under My notifications first).',
  ];
}

export default function AdminWhatsApp() {
  const { t, lang } = useSession();
  const qc = useQueryClient();
  const r = useQuery({ queryKey: ['admin', 'whatsapp'], queryFn: () => api<WaStatus>('GET', '/api/whatsapp') });
  const s = r.data;
  const [start, setStart] = useState<WaSettings | null>(null);
  const [v, setV] = useState<WaSettings | null>(null);
  const [busy, setBusy] = useState<'save' | 'test' | null>(null);
  useEffect(() => { if (s && !start) { setStart(s.settings); setV(s.settings); } }, [s, start]);
  const dirty = !!v && !!start && JSON.stringify(v) !== JSON.stringify(start);
  useLeaveGuard(dirty, t('Leave without saving?'), t('Your changes are not saved yet.'));
  const save = async () => {
    if (!v) return;
    setBusy('save');
    try {
      await api('PUT', '/api/whatsapp', waBody(v));
      setStart(v); await qc.invalidateQueries({ queryKey: ['admin', 'whatsapp'] }); Alert.alert(t('Saved'));
    } catch (e) { Alert.alert(t('Not sent'), t((e as Error).message)); } finally { setBusy(null); }
  };
  const test = async () => {
    setBusy('test');
    try {
      const x = await api<WaStatus>('POST', '/api/whatsapp/test', {});
      const ok = x.recent[0]?.status === 'SENT';
      Alert.alert(t(ok ? 'Test message sent: check your WhatsApp' : 'Could not send: see Last messages'));
      void qc.invalidateQueries({ queryKey: ['admin', 'whatsapp'] });
    } catch (e) { Alert.alert(t('Not sent'), t((e as Error).message)); } finally { setBusy(null); }
  };
  return (
    <Screen>
      <TopBar title={t('WhatsApp')} icon="logo-whatsapp" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('WhatsApp')} sub={t('Notifications and reminders on WhatsApp, and replies from WhatsApp straight into the conversation.')} icon="logo-whatsapp" />
        {r.isPending || (s && !v) ? <Loading /> : r.isError || !s || !v ? <Failed error={r.error ?? new Error(t('Not found'))} retry={() => { void r.refetch(); }} /> : <>
          <Note tone={s.ready ? 'ok' : 'warn'}>{t(s.ready ? 'WhatsApp is connected and switched on. People who added their number under My notifications get messages.' : 'WhatsApp is not working yet. Below is what is missing.')}</Note>
          {s.ready ? <Button kind="plain" icon="send-outline" label={t('Send me a test message')} onPress={() => { void test(); }} busy={busy === 'test'} /> : null}

          <Card title={t('1. Keys on the server')} bodyStyle={{ gap: space.sm }}>
            {WA_KEYS.map(([k, name, what]) => (
              <View key={k} style={[os.row, { alignItems: 'flex-start' }]}>
                <Ionicons name={s.keys[k] ? 'checkmark-circle' : 'close-circle'} size={18} color={s.keys[k] ? color.ok : color.bad} />
                <View style={{ flex: 1 }}><T size="sm" weight="700">{name}</T><T size="sm" muted>{t(what)}</T></View>
              </View>
            ))}
            <T size="xs" muted>{t('For safety these keys are never typed into this screen or kept in the database. Whoever looks after the server adds them to its settings, then restarts it.')}</T>
          </Card>

          <Card title={t('2. Settings')} bodyStyle={{ gap: space.md }}>
            <Toggle label={t('WhatsApp messages are on')} on={v.enabled} onChange={(on) => setV({ ...v, enabled: on })} />
            <Field label={t('Message template name')} value={v.template} onChangeText={(x) => setV({ ...v, template: x })} autoCapitalize="none" autoCorrect={false} maxLength={512} />
            <Choose label={t('Template language')} value={v.lang} onChange={(x) => setV({ ...v, lang: x })} options={WA_LANGS.map(([x, l]) => ({ value: x, label: t(l) }))} />
            <Choose label={t('Morning summary at')} value={v.digest_hour} onChange={(x) => setV({ ...v, digest_hour: x })} options={WA_HOURS.map((h) => ({ value: h, label: h }))} />
            <Button icon="checkmark" label={t('Save')} onPress={() => { void save(); }} busy={busy === 'save'} disabled={!dirty || !v.template.trim()} />
          </Card>

          <Stats>{WA_STAT.map(([k, l]) => <Stat key={k} value={String(s.stats[k] ?? 0)} label={t(l)} hot={k === 'FAILED' && (s.stats[k] ?? 0) > 0} />)}</Stats>

          <Card title={t('How to connect it (done once)')} bodyStyle={{ gap: space.sm }}>
            {steps(lang, s.settings.template).map((x, i) => (
              <View key={i} style={[os.row, { alignItems: 'flex-start' }]}><T weight="700" color={color.accent}>{`${i + 1}.`}</T><T size="sm" style={{ flex: 1 }}>{x}</T></View>
            ))}
            <Note tone="info">{t('Meta charges the company per conversation it starts. Messages only go to people who switched WhatsApp on for themselves.')}</Note>
          </Card>

          <Card title={t('People who switched it on')} right={<Badge label={String(s.people.length)} tone="plain" dot={false} />}>
            {s.people.length ? s.people.map((x, i) => (
              <View key={i} style={os.line}><T weight="600" style={{ flex: 1 }}>{x.name}</T><T size="sm" muted>{x.phone}</T></View>
            )) : <T size="sm" muted>{t('Nobody yet')}</T>}
          </Card>

          <Card title={t('Last messages')}>
            {s.recent.length ? s.recent.map((x) => {
              const [st, tone] = WA_SENT[x.status] ?? [x.status, 'plain'];
              return (
                <View key={x.id} style={{ paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: color.line, gap: 4 }}>
                  <View style={os.row}>
                    <T weight="600" style={{ flex: 1 }}>{x.name} <T size="sm" muted>{x.phone}</T></T>
                    <Badge label={t(st)} tone={tone} />
                  </View>
                  <T size="xs" muted>{[fmtDateTime(x.created_at), x.delivery ? `${t('Delivery status')}: ${t(WA_DELIVERY[x.delivery] ?? x.delivery)}` : ''].filter(Boolean).join(' · ')}</T>
                  {x.last_error ? <T size="xs" color={color.bad}>{x.last_error}</T> : null}
                </View>
              );
            }) : <T size="sm" muted>{t('Nothing sent yet')}</T>}
          </Card>
        </>}
      </ScrollView>
    </Screen>
  );
}
