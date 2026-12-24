// Connections, native (the website's #/social/connections): which accounts are connected, what the AI may do
// (administrator), and the facts it answers from (marketing too). Connecting an account needs a sign-in at Meta or
// Google and keys on the server, so that part is done on the website.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useLeaveGuard } from '@/components/LeaveGuard';
import { Failed, os } from '@/components/OrdersUi';
import { Badge, Button, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { useSession } from '@/lib/session';
import { SO_MODES, SO_PLATFORM, soNextText, type AiMode, type SoConnections } from '@/lib/social-core';
import { color, font, radius, space, text } from '@/lib/theme';

export default function SocialSettings() {
  const { t, lang } = useSession();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['social', 'connections'], queryFn: () => api<SoConnections>('GET', '/api/social/connections') });
  const d = q.data;
  const [facts, setFacts] = useState('');
  const start = useRef('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (!d) return; const next = d.settings.ai_facts, was = start.current; start.current = next; setFacts((f) => soNextText(f, was, next)); }, [d]);
  useLeaveGuard(facts !== start.current, 'Leave without saving?', 'What you typed here and have not sent will be lost.');
  const title = t(d && !d.is_admin ? 'Facts for the AI' : 'Connections');
  const top = <TopBar title={title} icon="settings-outline" onBack={() => (router.canGoBack() ? router.back() : router.replace('/social'))} />;
  if (q.isPending) return <Screen>{top}<Loading /></Screen>;
  if (!d) return <Screen>{top}<Failed error={q.error ?? new Error('Something went wrong')} retry={() => { void q.refetch(); }} /></Screen>;
  const save = async (body: object) => {
    setBusy(true);
    try { await api('PUT', '/api/social/settings', body); await qc.invalidateQueries({ queryKey: ['social'] }); Alert.alert(t('Saved')); } catch (e) { Alert.alert(t('Not saved'), t((e as Error).message)); } finally { setBusy(false); }
  };
  const mode = (m: AiMode) => {
    if (m === d.settings.ai_mode || busy) return;
    if (m !== 'AUTO') { void save({ ai_mode: m }); return; }
    Alert.alert(t('Let the AI answer customers by itself?'), t('Its answers go out at once, without a person reading them first. You can switch back to the trial at any time.'),
      [{ text: t('Cancel##go back'), style: 'cancel' }, { text: t('Switch to automatic'), onPress: () => { void save({ ai_mode: m }); } }]);
  };
  return (
    <Screen>
      {top}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
          <PageHead title={title} sub={t(d.is_admin ? 'Connect the company’s Instagram, Google Maps and WhatsApp to the Customer Inbox, and choose what the AI may do.' : 'What the AI may use when it answers customers.')} icon="settings-outline" />
          {d.is_admin ? <>
            <Card title={t('Accounts')}>
              {['INSTAGRAM', 'GOOGLE'].map((p) => {
                const a = d.accounts.find((x) => x.platform === p);
                return (
                  <View key={p} style={os.line}>
                    <View style={{ flex: 1 }}>
                      <T weight="600">{t(SO_PLATFORM[p])}</T>
                      <T size="sm" muted>{a ? `${a.name ?? ''}${a.last_ok_at ? ` · ${t('Last read')} ${fmtDateTime(a.last_ok_at)}` : ''}` : t('Connect it on the website.')}</T>
                      {a?.last_error ? <T size="sm" color={color.bad}>{t(a.last_error)}</T> : null}
                    </View>
                    <Badge tone={a ? 'ok' : 'plain'} label={t(a ? 'Connected' : 'Not connected')} />
                  </View>
                );
              })}
              <View style={os.line}><T weight="600" style={{ flex: 1 }}>{t('WhatsApp')}</T><Badge tone={d.settings.wa_on ? 'ok' : 'plain'} label={t(d.settings.wa_on ? 'Connected' : 'Not connected')} /></View>
            </Card>
            <Card title={t('AI answers')}>
              {d.ai_ready ? null : <Note tone="warn">{t('AI is switched off, so nothing is written yet.')}</Note>}
              {SO_MODES.map(([k, l, sub]) => {
                const on = d.settings.ai_mode === k;
                return (
                  <Pressable key={k} onPress={() => mode(k)} style={[s.mode, on && s.modeOn]} accessibilityRole="radio" accessibilityState={{ checked: on, busy }}>
                    <Ionicons name={on ? 'radio-button-on' : 'radio-button-off'} size={20} color={on ? color.accent : color.ink3} />
                    <View style={{ flex: 1 }}><T weight="600">{t(l)}</T><T size="sm" muted>{t(sub)}</T></View>
                  </Pressable>
                );
              })}
              <T size="sm" muted>{t('What customers write is sent to Claude (Anthropic) to prepare the answer, without their name or number. The privacy page says so.')}</T>
            </Card>
          </> : null}
          <Card title={t('Facts for the AI')}>
            <T size="sm" muted>{t('The AI already knows the branches and their hours, the menu with prices, and the offers running now. Write here anything else customers ask about. It never answers from anything that is not written.')}</T>
            <TextInput value={facts} onChangeText={setFacts} multiline maxLength={6000} textAlignVertical="top" accessibilityLabel={t('Other facts')} placeholderTextColor={color.ink4}
              placeholder={t('For example: parking, family sections, catering, how to send a job application')} style={[s.input, { fontFamily: font(lang) }]} />
            <Button label={t('Save')} busy={busy} onPress={() => { void save({ ai_facts: facts }); }} />
          </Card>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const s = StyleSheet.create({
  mode: { flexDirection: 'row', gap: space.md, padding: space.md, borderWidth: 1, borderColor: color.line2, borderRadius: radius.md },
  modeOn: { borderColor: color.accent, backgroundColor: color.goldTint },
  input: { minHeight: 150, borderWidth: 1, borderColor: color.line2, borderRadius: radius.md, backgroundColor: color.panel, padding: space.md, fontSize: text.md, color: color.ink },
});
