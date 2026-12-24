import { router, useLocalSearchParams } from 'expo-router';
import { Empty } from '@/components/OrdersUi';
import { Button, Screen, TopBar } from '@/components/ui';
import { useSession } from '@/lib/session';

// A link with no screen in the app (for example an old notification). Every menu entry has its own screen, so this
// should be rare; the app never opens the website instead.
export default function Missing() {
  const { t } = useSession();
  const { hidden } = useLocalSearchParams<{ hidden?: string }>(); // the administrator keeps this application out of sight
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  return (
    <Screen>
      <TopBar title={t(hidden ? 'Not available yet' : 'Not in the app')} icon="help-circle-outline" onBack={back} />
      <Empty icon="help-circle-outline" text={t(hidden ? 'This application is not available yet.' : 'This link has no screen in the app. Open it from the menu, or on the website on a computer.')}
        action={<Button icon="home-outline" label={t('Back')} onPress={back} />} />
    </Screen>
  );
}
