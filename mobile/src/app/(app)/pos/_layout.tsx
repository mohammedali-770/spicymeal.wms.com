import { Stack } from 'expo-router';

// The POS till: one full screen that moves from linking the iPad, to the cashier's PIN, to the shift, to selling.
export default function PosLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}
