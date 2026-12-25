// A conversation with the AI on one screen (Ask the ERP, Ask the handbook): the website's askChat. The conversation stays on
// the phone until the app closes, the person signs out or "New conversation" is pressed, and is sent back with each question.
import { router } from 'expo-router';
import { useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, View, type ScrollViewInstance } from 'react-native';
import { Empty, os } from '@/components/OrdersUi';
import { Button, Card, Field, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import type { AskKept, AskTurn } from '@/lib/ai-core';
import { useSession } from '@/lib/session';
import { color, radius, space } from '@/lib/theme';

export function AskChat<A extends AskTurn>({ title, sub, icon, kept, examples, on, off, foot, max = 2000, home = '/', send, under }: {
  title: string; sub: string; icon: 'chatbubbles-outline' | 'document-text-outline'; kept: AskKept<A>; examples: string[];
  on: boolean; off: string | null; foot: string; max?: number; home?: '/' | '/handbook'; // off: why it cannot be asked, null while that is still being looked up
  send: (question: string, history: AskTurn[]) => Promise<Omit<A, 'role'>>; under?: (m: A) => ReactNode;
}) {
  const { t } = useSession();
  const [hist, setHist] = useState<A[]>(kept.turns);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const scroll = useRef<ScrollViewInstance>(null);
  // kept while the app is open, like the website's browser tab; a cleared conversation never comes back
  const keep = (gen: number, h: A[]) => { if (kept.store(gen, h)) setHist(kept.turns()); return gen === kept.gen(); };
  const ask = async (raw: string) => {
    const q = raw.trim();
    if (!q || busy) return;
    const gen = kept.gen(), past = hist, mine = { role: 'user', text: q } as A;
    keep(gen, [...past, mine]);
    setText(''); setErr(null); setBusy(true);
    try {
      const r = await send(q, past.map((m) => ({ role: m.role, text: m.text })));
      keep(gen, [...past, mine, { ...r, role: 'assistant' } as A]);
    } catch (e) {
      if (keep(gen, past)) { setText(q); setErr(t((e as Error).message)); }
    } finally { setBusy(false); }
  };
  const restart = () => { kept.clear(); setHist([]); setErr(null); };

  return (
    <Screen>
      <TopBar title={title} icon={icon} onBack={() => (router.canGoBack() ? router.back() : router.replace(home))} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView ref={scroll} contentContainerStyle={[os.wrap, { paddingBottom: 40 }]} keyboardShouldPersistTaps="handled"
          onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}>
          <PageHead title={title} sub={sub} icon={icon} />
          {!on && off ? <Note tone="bad">{off}</Note> : null}
          {hist.length ? <Button small kind="plain" label={t('New conversation')} onPress={restart} /> : null}
          {hist.length ? hist.map((m, i) => (
            <View key={i} style={{ alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start', maxWidth: '88%' }}>
              <View style={{ gap: space.xs, backgroundColor: m.role === 'user' ? color.accent : color.panel, borderRadius: radius.lg, padding: space.md, borderWidth: m.role === 'user' ? 0 : 1, borderColor: color.line }}>
                <T color={m.role === 'user' ? '#fff' : undefined}>{m.text}</T>
                {m.role === 'assistant' && under ? under(m) : null}
              </View>
            </View>
          )) : <Empty icon="star-outline" text={t('Ask a question to start')} />}
          {busy ? <View style={{ alignSelf: 'flex-start', padding: space.md }}><ActivityIndicator color={color.accent} /></View> : null}
          {!hist.length && on ? (
            <View style={{ gap: space.sm }}>
              {examples.map((x) => (
                <Pressable key={x} accessibilityRole="button" onPress={() => { void ask(x); }} style={({ pressed }) => [{ borderWidth: 1, borderColor: color.line, borderRadius: radius.full, paddingHorizontal: space.md, paddingVertical: space.sm }, pressed && { opacity: 0.6 }]}>
                  <T size="sm" weight="500">{x}</T>
                </Pressable>
              ))}
            </View>
          ) : null}
          {err ? <Note tone="bad">{err}</Note> : null}
          <Card bodyStyle={{ gap: space.sm }}>
            <Field label={t('Your question')} placeholder={t('Type a question')} value={text} onChangeText={setText} multiline maxLength={max} editable={on && !busy} />
            <Button icon="send" label={t('Ask')} onPress={() => { void ask(text); }} busy={busy} disabled={!on || !text.trim()} />
          </Card>
          <T size="sm" muted>{foot}</T>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}
