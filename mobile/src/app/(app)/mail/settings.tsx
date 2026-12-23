// Mailbox settings, native (the website's #/mail/settings): the person's own mailboxes, the shared mailboxes they
// can open, and for the administrator every shared mailbox and who can open it. Change or disconnect each.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { Failed, os } from '@/components/OrdersUi';
import { useDirectory } from '@/components/PeoplePicker';
import { Badge, Button, Card, Loading, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import type { MailAccount } from '@/lib/mail-core';
import { useMailAccounts } from '@/lib/mail-hooks';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

export default function MailSettings() {
  const { t } = useSession();
  const qc = useQueryClient();
  const acc = useMailAccounts();
  const admin = !!acc.data?.is_admin;
  const shared = useQuery({ queryKey: ['mail-shared'], queryFn: () => api<{ accounts: MailAccount[] }>('GET', '/api/mail/shared'), enabled: admin });
  const dir = useDirectory();
  const jobName = (role: string) => t(dir.data?.roles.find((r) => r.role === role)?.label ?? role);
  const [busy, setBusy] = useState<number | null>(null);
  useFocusEffect(useCallback(() => { void acc.refetch(); if (admin) void shared.refetch(); }, [admin])); // eslint-disable-line react-hooks/exhaustive-deps
  const back = () => (router.canGoBack() ? router.back() : router.replace('/mail'));
  const top = <TopBar title={t('Mailbox settings')} icon="settings-outline" onBack={back} />;
  if (acc.isPending || (admin && shared.isPending)) return <Screen>{top}<Loading /></Screen>;
  if (acc.isError || shared.isError) return <Screen>{top}<Failed error={(acc.error ?? shared.error)!} retry={() => { void acc.refetch(); void shared.refetch(); }} /></Screen>;
  const mine = acc.data.accounts.filter((x) => x.kind === 'PERSONAL');
  const others = acc.data.accounts.filter((x) => x.kind === 'SHARED');
  const edit = (x: MailAccount | null, kind: 'PERSONAL' | 'SHARED') => router.push({ pathname: '/mail/mailbox', params: x ? { id: String(x.id), kind: x.kind } : { kind } });
  const remove = (x: MailAccount) => Alert.alert(t('Disconnect this mailbox?'), `${x.email}\n\n${t('The email stays on the mail host. Only the connection to this system is removed.')}`, [
    { text: t('Cancel'), style: 'cancel' },
    { text: t('Disconnect'), style: 'destructive', onPress: async () => {
      setBusy(x.id);
      try {
        await api('POST', `/api/mail/accounts/${x.id}/remove`);
        void qc.invalidateQueries({ queryKey: ['mail-accounts'] }); void qc.invalidateQueries({ queryKey: ['mail-shared'] });
        Alert.alert(t('Mailbox disconnected'));
      } catch (e) { Alert.alert(t('Not saved'), t((e as Error).message)); } finally { setBusy(null); }
    } },
  ]);
  const row = (x: MailAccount, manage: boolean, extra?: React.ReactNode) => (
    <View key={x.id} style={{ gap: 4, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: color.line }}>
      <View style={os.row}>
        <View style={{ flex: 1 }}><T weight="700">{x.label}</T><T size="sm" muted>{x.email}</T></View>
        {x.last_error ? <Badge tone="bad" label={t('Needs attention')} /> : <Badge tone="ok" label={t('Connected')} />}
      </View>
      {x.last_error ? <T size="sm" color={color.bad}>{x.last_error}</T> : null}
      {extra}
      {manage ? (
        <View style={os.row}>
          <Button small kind="plain" icon="create-outline" label={t('Edit')} onPress={() => edit(x, x.kind)} />
          <Button small kind="plain" icon="unlink-outline" label={t('Disconnect')} busy={busy === x.id} onPress={() => remove(x)} />
        </View>
      ) : null}
    </View>
  );
  const whoCan = (x: MailAccount) => (
    <T size="sm" color={color.ink2}>{t('Who can open it')}: {x.access?.length ? x.access.map((y) => (y.role ? jobName(y.role) : y.name ?? '')).join(', ') : t('Only the administrator')}</T>
  );

  return (
    <Screen>
      {top}
      <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 40 }]} refreshControl={<RefreshControl refreshing={acc.isRefetching} onRefresh={() => { void acc.refetch(); if (admin) void shared.refetch(); }} tintColor={color.accent} />}>
        <T muted>{t('Connect email addresses to read and send mail inside the system.')}</T>
        <Card title={t('My mailboxes')} right={acc.data.can_add_personal ? <Button small icon="add" label={t('Connect my mailbox')} onPress={() => edit(null, 'PERSONAL')} /> : undefined}>
          {mine.length ? mine.map((x) => row(x, true)) : <T muted>{t('No mailbox of your own yet')}{acc.data.can_add_personal ? ` · ${t('Connect your work email address with its password.')}` : ''}</T>}
        </Card>
        {others.length && !admin ? <Card title={t('Shared mailboxes you can open')}>{others.map((x) => row(x, false))}</Card> : null}
        {admin ? (
          <Card title={t('Shared mailboxes')} right={<Button small icon="add" label={t('Add a shared mailbox')} onPress={() => edit(null, 'SHARED')} />}>
            {shared.data?.accounts.length ? shared.data.accounts.map((x) => row(x, true, whoCan(x)))
              : <T muted>{t('No shared mailbox yet')} · {t('Add one for a team address such as purchasing@ or accounts@, and choose who can open it.')}</T>}
          </Card>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
