import { Redirect, Stack, useSegments } from 'expo-router';
import { View } from 'react-native';
import { BrandIntro } from '@/components/BrandIntro';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

// Signed in. A first sign-in must choose a new password before anything else.
export default function AppLayout() {
  const { user } = useSession();
  const segments = useSegments();
  const onPasswordScreen = segments[segments.length - 1] === 'change-password';
  if (user?.must_change_password && !onPasswordScreen) return <Redirect href="/change-password" />;
  // Opens in the First Taste look, then fades into the Spicy Meal ERP screens.
  return (
    <View style={{ flex: 1 }}>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.bg } }} />
      <BrandIntro />
    </View>
  );
}
