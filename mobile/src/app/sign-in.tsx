import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { Image, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Field, Note, T, Wordmark } from '@/components/ui';
import { ApiError } from '@/lib/api';
import { publicPage, type PublicPage } from '@/lib/links';
import { useSession } from '@/lib/session';
import { company, font, radius, space, text } from '@/lib/theme';
import { setTvMode } from '@/lib/tv-mode';

// Sign-in and unlock wear the company's own look (First Taste); the signed-in screens wear the brand's.
const { color, grad } = company;

// First Taste sign-in: the maroon stage, the brand mark in a white disc, the FIRST TASTE wordmark, a white card.
export default function SignIn() {
  const { signIn, t, notice, lang, setLang } = useSession();
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [needCode, setNeedCode] = useState(false); // administrators also give the code from their authenticator app
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!email.trim() || !password) return;
    setBusy(true);
    setError(null);
    try { await signIn(email.trim(), password, needCode ? code.trim() : undefined); } catch (e) {
      if (e instanceof ApiError && e.data.need_code) { setNeedCode(true); setCode(''); }
      setError(e instanceof ApiError ? e.message : 'Something went wrong');
    } finally { setBusy(false); }
  };

  return (
    <LinearGradient colors={grad.stage.colors} locations={grad.stage.locations} start={{ x: 0.1, y: 0 }} end={{ x: 0.6, y: 1 }} style={{ flex: 1 }}>
      <View style={[s.rings, { top: insets.top + 40 }]} pointerEvents="none">
        {[360, 300, 240].map((d) => <View key={d} style={[s.ring, { width: d, height: d, borderRadius: d / 2 }]} />)}
      </View>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={[s.wrap, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 24 }]} keyboardShouldPersistTaps="handled">
          <Pressable accessibilityRole="button" onPress={() => setLang(lang === 'ar' ? 'en' : 'ar')} style={s.lang} hitSlop={10}>
            <Text style={[s.langText, { fontFamily: font(lang === 'ar' ? 'en' : 'ar', '600') }]}>{lang === 'ar' ? 'English' : 'العربية'}</Text>
          </Pressable>
          <View style={s.brand}>
            <View style={s.logoRing}>
              <View style={s.logoDisc}><Image source={require('../../assets/mark.png')} style={s.logo} accessibilityIgnoresInvertColors /></View>
            </View>
            <Wordmark width={190} />
            <Text style={[s.title, { fontFamily: font(lang, '500') }]}>{t('ERP System')}</Text>
          </View>
          <View style={s.card}>
            <View style={{ gap: 4 }}>
              <T size="xl" weight="600">{t('Sign in')}</T>
              <T muted>{t('Use the account provided by the warehouse.')}</T>
            </View>
            {notice ? <Note tone="info">{t(notice)}</Note> : null}
            <Field label={t('Username')} required value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false}
              autoComplete="username" textContentType="username" returnKeyType="next" />
            <Field label={t('Password')} required value={password} onChangeText={setPassword} secureTextEntry
              autoComplete="current-password" textContentType="password" returnKeyType="go" onSubmitEditing={submit} />
            {needCode ? <Field label={t('Code from your authenticator app')} required value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={6}
              autoComplete="one-time-code" textContentType="oneTimeCode" returnKeyType="go" onSubmitEditing={submit} autoFocus /> : null}
            {error ? <Note tone="bad">{t(error)}</Note> : null}
            <Button company label={t('Sign in')} onPress={submit} busy={busy} disabled={!email.trim() || !password || (needCode && code.trim().length !== 6)} />
          </View>
          <View style={s.links}>
            {([['privacy', 'Privacy policy'], ['support', 'Support']] as [PublicPage, string][]).map(([page, label]) => (
              <Pressable key={page} accessibilityRole="link" onPress={() => { void Linking.openURL(publicPage(page, lang)); }} style={({ pressed }) => [s.link, pressed && { opacity: 0.7 }]}>
                <Text style={[s.linkText, { fontFamily: font(lang, '500') }]}>{t(label)}</Text>
              </Pressable>
            ))}
          </View>
          {/* A tablet or TV in a branch can play a menu screen instead (src/app/tv.tsx). */}
          <Pressable accessibilityRole="link" onPress={() => { void setTvMode(true); }} style={({ pressed }) => [s.link, s.tvLink, pressed && { opacity: 0.7 }]}>
            <Text style={[s.linkText, { fontFamily: font(lang, '500') }]}>{t('Use this device as a menu screen')}</Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </LinearGradient>
  );
}

const s = StyleSheet.create({
  wrap: { flexGrow: 1, paddingHorizontal: space.xl, gap: space.xl },
  rings: { position: 'absolute', alignSelf: 'center', alignItems: 'center', justifyContent: 'center', width: 360, height: 360 },
  ring: { position: 'absolute', borderWidth: 1, borderColor: 'rgba(255,255,255,0.09)' },
  lang: { alignSelf: 'flex-end', paddingHorizontal: 14, height: 32, borderRadius: 16, justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.14)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.28)' },
  langText: { color: '#fff', fontSize: 13 },
  brand: { alignItems: 'center', gap: space.lg, marginTop: space.xl },
  logoRing: { width: 132, height: 132, borderRadius: 66, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(246,224,168,0.45)', backgroundColor: 'rgba(255,255,255,0.06)' },
  logoDisc: { width: 104, height: 104, borderRadius: 52, backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: color.gold400, boxShadow: '0 10px 24px -8px rgba(48,20,24,0.6)' },
  logo: { width: 66, height: 66 },
  title: { color: color.gold200, fontSize: 15, textAlign: 'center', letterSpacing: 0.4, marginTop: -space.sm },
  links: { flexDirection: 'row', justifyContent: 'center', gap: space.lg },
  link: { minHeight: 44, justifyContent: 'center', paddingHorizontal: space.sm },
  tvLink: { alignSelf: 'center', marginTop: -space.lg },
  linkText: { color: '#fff', fontSize: text.base, textDecorationLine: 'underline' },
  card: { backgroundColor: '#fff', borderRadius: radius.xl, padding: space.xl, gap: space.lg, borderWidth: 1, borderColor: 'rgba(246,224,168,0.6)', boxShadow: '0 4px 10px -2px rgba(48,33,34,0.08), 0 24px 52px -10px rgba(48,20,24,0.45)' },
});
