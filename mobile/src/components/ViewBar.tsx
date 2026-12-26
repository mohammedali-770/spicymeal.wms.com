// View as: the bar above every screen while an administrator looks at the app as another user. Nothing can be changed
// until they stop (the server refuses it).
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { Alert, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ROLE_WORD } from '@/lib/admin-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';
import { Button, T } from './ui';

export function ViewBar() {
  const { user, t, viewAs } = useSession();
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState(false);
  const v = user?.viewing;
  if (!v) return null;
  const stop = async () => {
    setBusy(true);
    try { await viewAs(null); router.replace('/admin/users'); } catch (e) { Alert.alert(t('Something went wrong'), t((e as Error).message)); } finally { setBusy(false); }
  };
  return (
    <View accessibilityRole="summary" style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingTop: insets.top + space.sm, paddingBottom: space.sm, paddingHorizontal: space.lg, backgroundColor: color.warnSoft, borderBottomWidth: 1, borderBottomColor: color.warn }}>
      <StatusBar style="dark" />
      <Ionicons name="eye-outline" size={18} color={color.warn} />
      <View style={{ flex: 1 }}>
        <T size="sm" weight="700" numberOfLines={1}>{t('Viewing as {name}', { name: v.name })}</T>
        <T size="xs" muted numberOfLines={1}>{`${t(ROLE_WORD[v.role] ?? v.role)} · ${t('Nothing can be changed')}`}</T>
      </View>
      <Button small kind="plain" label={t('Stop viewing')} busy={busy} onPress={() => { void stop(); }} />
    </View>
  );
}
