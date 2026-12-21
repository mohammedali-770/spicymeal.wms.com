import { Redirect, Stack, useSegments } from 'expo-router';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

// Signed in. A first sign-in must choose a new password before anything else.
export default function AppLayout() {
  const { user } = useSession();
  const segments = useSegments();
  const onPasswordScreen = segments[segments.length - 1] === 'change-password';
  if (user?.must_change_password && !onPasswordScreen) return <Redirect href="/change-password" />;
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.bg } }} />;
}
