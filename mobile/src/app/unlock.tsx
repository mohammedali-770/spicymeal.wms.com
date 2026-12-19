import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/ui';
import { useSession } from '@/lib/session';
import { color, font, grad, radius, space } from '@/lib/theme';

// Shown when the app opens and Face ID / fingerprint is switched on.
export default function Unlock() {
  const { unlock, signOut, t, user, lang } = useSession();
  const [busy, setBusy] = useState(false);
  const go = async () => { setBusy(true); try { await unlock(); } finally { setBusy(false); } };
  useEffect(() => { void go(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <LinearGradient colors={grad.stage.colors} locations={grad.stage.locations} start={{ x: 0.1, y: 0 }} end={{ x: 0.6, y: 1 }} style={s.wrap}>
      <View style={s.logoDisc}><Image source={require('../../assets/icon.png')} style={s.logo} accessibilityIgnoresInvertColors /></View>
      <Text style={[s.title, { fontFamily: font(lang, '700') }]}>{t('Unlock SpicyMeal')}</Text>
      {user ? <Text style={[s.sub, { fontFamily: font(lang, '500') }]}>{user.name}</Text> : null}
      <View style={s.card}>
        <Button icon="finger-print" label={t('Unlock')} onPress={go} busy={busy} />
        <Button label={t('Use password instead')} kind="plain" onPress={signOut} />
      </View>
    </LinearGradient>
  );
}

const s = StyleSheet.create({
  wrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl, gap: space.lg },
  logoDisc: { width: 104, height: 104, borderRadius: 52, backgroundColor: '#fbf7ef', alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: color.gold400 },
  logo: { width: 84, height: 84, borderRadius: 42 },
  title: { color: '#fff', fontSize: 24 },
  sub: { color: color.gold200, fontSize: 15 },
  card: { alignSelf: 'stretch', backgroundColor: '#fff', borderRadius: radius.xl, padding: space.xl, gap: space.md },
});
