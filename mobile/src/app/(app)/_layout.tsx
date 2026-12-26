import { Redirect, Stack, usePathname, useSegments } from 'expo-router';
import { View } from 'react-native';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';
import { BrandIntro } from '@/components/BrandIntro';
import { ViewBar } from '@/components/ViewBar';
import { screenHidden } from '@/lib/apps';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

// Signed in. A first sign-in must choose a new password before anything else.
export default function AppLayout() {
  const { user } = useSession();
  const segments = useSegments();
  const path = usePathname();
  const insets = useSafeAreaInsets();
  const onPasswordScreen = segments[segments.length - 1] === 'change-password';
  if (user?.must_change_password && !onPasswordScreen) return <Redirect href="/change-password" />;
  // Opens in the First Taste look, then fades into the Spicy Meal ERP screens.
  return (
    <View style={{ flex: 1 }}>
      {/* While an administrator views the app as another user a bar stays above every screen; the bar then keeps clear of the
          clock and the camera, so the screens below it no longer have to. */}
      <ViewBar />
      <SafeAreaInsetsContext.Provider value={user?.viewing ? { ...insets, top: 0 } : insets}>
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.bg } }} />
      </SafeAreaInsetsContext.Provider>
      {/* The screen of an application the administrator has hidden, however it was reached. */}
      {screenHidden(user, path) ? <Redirect href={{ pathname: '/missing', params: { hidden: '1' } }} /> : null}
      <BrandIntro />
    </View>
  );
}
