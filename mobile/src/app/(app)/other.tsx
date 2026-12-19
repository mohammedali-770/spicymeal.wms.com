import * as Linking from 'expo-linking';
import { ScrollView } from 'react-native';
import { AccountBody } from '@/components/AccountScreen';
import { Button, Card, PageHead, Screen, T, TopBar } from '@/components/ui';
import { API_URL } from '@/lib/api';
import { useSession } from '@/lib/session';
import { space } from '@/lib/theme';

// Roles whose screens are not in the app yet (they come in the next steps of the plan).
export default function Other() {
  const { t } = useSession();
  return (
    <Screen>
      <TopBar title={t('SpicyMeal')} icon="home" />
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md }}>
        <PageHead icon="phone-portrait" title={t('SpicyMeal')} />
        <Card>
          <T>{t('Your screens are coming to the app soon. Until then, use the website.')}</T>
          <Button icon="open-outline" label={t('Open the website')} onPress={() => Linking.openURL(API_URL)} />
        </Card>
        <AccountBody />
      </ScrollView>
    </Screen>
  );
}
