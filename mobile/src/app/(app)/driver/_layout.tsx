import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { isHidden, trApp } from '@/lib/apps';
import { useSession } from '@/lib/session';
import { color, font } from '@/lib/theme';

// The website's driver areas (Today, My Tasks) as tabs, the rest of the driver's screens (Applications), and the account.
export default function DriverTabs() {
  const { t, lang, pending, user } = useSession();
  const insets = useSafeAreaInsets();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: color.accent,
        tabBarInactiveTintColor: color.ink3,
        tabBarLabelStyle: { fontFamily: font(lang, '600'), fontSize: 11 },
        tabBarStyle: { height: 60 + insets.bottom, backgroundColor: '#fff', borderTopColor: color.line, boxShadow: '0 -6px 18px -12px rgba(52,38,22,0.25)' },
      }}
    >
      <Tabs.Screen name="index" options={{ title: t('Today'), tabBarBadge: pending.length || undefined, tabBarIcon: ({ color: c, focused }) => <Ionicons name={focused ? 'car' : 'car-outline'} color={c as string} size={24} /> }} />
      <Tabs.Screen name="tasks" options={{ title: t('My Tasks'), href: isHidden(user, '#/tasks') ? null : undefined, tabBarIcon: ({ color: c, focused }) => <Ionicons name={focused ? 'checkbox' : 'checkbox-outline'} color={c as string} size={24} /> }} />
      <Tabs.Screen name="clock" options={{ title: t('Clock'), href: user?.staff_id && !isHidden(user, '#/me/clock') ? undefined : null, tabBarIcon: ({ color: c, focused }) => <Ionicons name={focused ? 'time' : 'time-outline'} color={c as string} size={24} /> }} />
      <Tabs.Screen name="apps" options={{ title: trApp(lang, 'Applications'), tabBarIcon: ({ color: c, focused }) => <Ionicons name={focused ? 'apps' : 'apps-outline'} color={c as string} size={24} /> }} />
      <Tabs.Screen name="account" options={{ title: t('Account'), tabBarIcon: ({ color: c, focused }) => <Ionicons name={focused ? 'person-circle' : 'person-circle-outline'} color={c as string} size={24} /> }} />
    </Tabs>
  );
}
