// Asks before leaving a screen with unsaved changes, however the person leaves: the back button in the top bar,
// Android's back button, or the iOS swipe back.
import { useNavigation } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Alert } from 'react-native';
import { useSession } from '@/lib/session';

export function useLeaveGuard(dirty: boolean, title: string, message: string) {
  const { t } = useSession();
  // The stack's "beforeRemove" event (React Navigation), typed here for what this hook uses.
  type Removing = { preventDefault: () => void; data: { action: object } };
  const nav = useNavigation() as unknown as { addListener: (ev: 'beforeRemove', fn: (e: Removing) => void) => () => void; dispatch: (a: object) => void };
  const ref = useRef(dirty);
  ref.current = dirty;
  useEffect(() => nav.addListener('beforeRemove', (e) => {
    if (!ref.current) return;
    e.preventDefault();
    Alert.alert(t(title), t(message), [
      { text: t('Stay'), style: 'cancel' },
      { text: t('Leave'), style: 'destructive', onPress: () => { ref.current = false; nav.dispatch(e.data.action); } },
    ]);
  }), [nav, t, title, message]);
  // Lets a screen leave on purpose (after sending or saving) without asking.
  return () => { ref.current = false; };
}
