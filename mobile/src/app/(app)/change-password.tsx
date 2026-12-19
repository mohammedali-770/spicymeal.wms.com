import { useState } from 'react';
import { router } from 'expo-router';
import { KeyboardAvoidingView, Platform, ScrollView } from 'react-native';
import { Button, Card, Field, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

// First sign-in with a temporary password: the person chooses their own (same rules as the website).
export default function ChangePassword() {
  const { t, passwordChanged, signOut } = useSession();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    if (next !== again) return setError('Passwords do not match');
    setBusy(true);
    setError(null);
    try {
      await api('POST', '/api/me/password', { current_password: current, new_password: next });
      passwordChanged();
      router.replace('/');
    } catch (e) { setError(e instanceof ApiError ? e.message : 'Something went wrong'); } finally { setBusy(false); }
  };

  return (
    <Screen>
      <TopBar title={t('Account')} icon="person" />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ flexGrow: 1, padding: space.lg, gap: space.md }} keyboardShouldPersistTaps="handled">
          <PageHead icon="key" title={t('Choose a new password')} />
          <Note tone="gold">{t('This is your first sign-in. Choose your own password to continue.')}</Note>
          <Card bodyStyle={{ gap: space.lg }}>
            <Field label={t('Current password')} value={current} onChangeText={setCurrent} secureTextEntry autoComplete="current-password" />
            <Field label={t('New password')} value={next} onChangeText={setNext} secureTextEntry autoComplete="new-password" textContentType="newPassword" />
            <Field label={t('Type the new password again')} value={again} onChangeText={setAgain} secureTextEntry autoComplete="new-password" />
            {error ? <Note tone="bad">{t(error)}</Note> : null}
            <Button label={t('Save')} onPress={save} busy={busy} disabled={!current || !next || !again} />
          </Card>
          <Button label={t('Sign out')} kind="plain" onPress={signOut} />
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}
