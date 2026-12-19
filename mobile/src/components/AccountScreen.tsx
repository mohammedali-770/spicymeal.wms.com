import { ScrollView, Switch, View } from 'react-native';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';
import { Button, Card, PageHead, Screen, T, TopBar, ui } from './ui';

const ROLE: Record<string, string> = { DRIVER: 'Driver', BRANCH: 'Branch', WAREHOUSE_MANAGER: 'Warehouse Manager', ACCOUNTANT: 'Accountant', CFO: 'CFO', MAINT_SUPERVISOR: 'Maintenance Supervisor', TECHNICIAN: 'Technician', ADMIN: 'Administrator' };

export function AccountBody() {
  const { user, t, lang, setLang, biometricAvailable, biometricOn, setBiometricOn, signOut } = useSession();
  return (
    <View style={{ gap: space.md }}>
      <Card title={user?.name ?? ''} right={<T size="sm" muted>{t(ROLE[user?.role ?? ''] ?? '')}</T>}>
        <View style={ui.row}><T muted style={ui.grow}>{t('Username')}</T><T weight="600">{user?.email}</T></View>
      </Card>
      <Card title={t('Language')}>
        <View style={ui.row}>
          <Button label="English" kind={lang === 'en' ? 'primary' : 'plain'} onPress={() => setLang('en')} style={ui.grow} />
          <Button label="العربية" kind={lang === 'ar' ? 'primary' : 'plain'} onPress={() => setLang('ar')} style={ui.grow} />
        </View>
      </Card>
      {biometricAvailable ? (
        <Card>
          <View style={ui.row}>
            <T style={ui.grow}>{t('Ask for Face ID or fingerprint when the app opens')}</T>
            <Switch value={biometricOn} onValueChange={setBiometricOn} trackColor={{ true: color.accent, false: color.line3 }}
              accessibilityLabel={t('Ask for Face ID or fingerprint when the app opens')} />
          </View>
        </Card>
      ) : null}
      <Button icon="log-out-outline" label={t('Sign out')} kind="plain" onPress={signOut} />
    </View>
  );
}

export default function AccountScreen() {
  const { t } = useSession();
  return (
    <Screen>
      <TopBar title={t('Account')} icon="person" />
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md }}>
        <PageHead icon="person" title={t('Account')} />
        <AccountBody />
      </ScrollView>
    </Screen>
  );
}
