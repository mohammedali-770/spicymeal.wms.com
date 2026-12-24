// Ask the ERP (the website's #/ask, administrator and CFO): questions about sales, menu items, approvals and supplier
// balances, answered by Claude from the figures in the system. Claude can only read. The conversation stays on the phone
// until the app closes or "New conversation" is pressed, and is sent back with each question.
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, View, type ScrollViewInstance } from 'react-native';
import { Empty, os } from '@/components/OrdersUi';
import { Button, Card, Field, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { ASK_EXAMPLES, askGen, askTurns, clearAsk, storeAsk, type AskTurn } from '@/lib/ai-core';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { color, radius, space } from '@/lib/theme';

export default function AskErp() {
  const { t } = useSession();
  const av = useQuery({ queryKey: ['ai', 'available'], queryFn: () => api<{ assistant?: boolean }>('GET', '/api/ai/available') });
  const [hist, setHist] = useState<AskTurn[]>(askTurns);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const scroll = useRef<ScrollViewInstance>(null);
  const on = !!av.data?.assistant;
  // kept while the app is open, like the website's browser tab; a cleared conversation never comes back
  const keep = (gen: number, h: AskTurn[]) => { if (storeAsk(gen, h)) setHist(askTurns()); return gen === askGen(); };
  const send = async (raw: string) => {
    const q = raw.trim();
    if (!q || busy) return;
    const gen = askGen();
    const past = hist;
    keep(gen, [...past, { role: 'user', text: q }]);
    setText(''); setErr(null); setBusy(true);
    try {
      const r = await api<{ answer: string }>('POST', '/api/ai/ask', { question: q, history: past });
      keep(gen, [...past, { role: 'user', text: q }, { role: 'assistant', text: r.answer }]);
    } catch (e) {
      if (keep(gen, past)) { setText(q); setErr(t((e as Error).message)); }
    } finally { setBusy(false); }
  };
  const restart = () => { clearAsk(); setHist([]); setErr(null); };

  return (
    <Screen>
      <TopBar title={t('Ask the ERP')} icon="chatbubbles-outline" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView ref={scroll} contentContainerStyle={[os.wrap, { paddingBottom: 40 }]} keyboardShouldPersistTaps="handled"
          onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}>
          <PageHead title={t('Ask the ERP')} sub={t('Ask about sales, menu items, approvals and supplier balances. Answers come from the figures in the system.')} icon="chatbubbles-outline" />
          {av.data && !on ? <Note tone="bad">{t('AI is not switched on yet. The administrator sets it up under AI Settings.')}</Note> : null}
          {hist.length ? <Button small kind="plain" label={t('New conversation')} onPress={restart} /> : null}
          {hist.length ? hist.map((m, i) => (
            <View key={i} style={{ alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start', maxWidth: '88%' }}>
              <View style={{ backgroundColor: m.role === 'user' ? color.accent : color.panel, borderRadius: radius.lg, padding: space.md, borderWidth: m.role === 'user' ? 0 : 1, borderColor: color.line }}>
                <T color={m.role === 'user' ? '#fff' : undefined}>{m.text}</T>
              </View>
            </View>
          )) : <Empty icon="star-outline" text={t('Ask a question to start')} />}
          {busy ? <View style={{ alignSelf: 'flex-start', padding: space.md }}><ActivityIndicator color={color.accent} /></View> : null}
          {!hist.length && on ? (
            <View style={{ gap: space.sm }}>
              {ASK_EXAMPLES.map((x) => (
                <Pressable key={x} accessibilityRole="button" onPress={() => { void send(t(x)); }} style={({ pressed }) => [{ borderWidth: 1, borderColor: color.line, borderRadius: radius.full, paddingHorizontal: space.md, paddingVertical: space.sm }, pressed && { opacity: 0.6 }]}>
                  <T size="sm" weight="500">{t(x)}</T>
                </Pressable>
              ))}
            </View>
          ) : null}
          {err ? <Note tone="bad">{err}</Note> : null}
          <Card bodyStyle={{ gap: space.sm }}>
            <Field label={t('Your question')} placeholder={t('Type a question')} value={text} onChangeText={setText} multiline maxLength={2000} editable={on && !busy} />
            <Button icon="send" label={t('Ask')} onPress={() => { void send(text); }} busy={busy} disabled={!on || !text.trim()} />
          </Card>
          <T size="sm" muted>{t('Claude can only read; it cannot change, approve or send anything. Check a figure on its own screen before acting on it.')}</T>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}
