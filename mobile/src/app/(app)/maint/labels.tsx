// Asset labels, native (the website's AssetLabels): the QR labels for the chosen vehicles and equipment. Scanning a
// label with a phone camera opens the asset. Share sends the sheet to the phone's share sheet (print, save, send).
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, View } from 'react-native';
import { MailBody } from '@/components/MailBody';
import { ActionBar, Failed } from '@/components/OrdersUi';
import { Button, Loading, Note, Screen, TopBar } from '@/components/ui';
import { api, API_URL } from '@/lib/api';
import { labelsHtml, type Label } from '@/lib/maint-reg-core';
import { useSession } from '@/lib/session';
import { shareHtml } from '@/lib/share-html';
import { space } from '@/lib/theme';

export default function Labels() {
  const { ids = '' } = useLocalSearchParams<{ ids?: string }>();
  const { t } = useSession();
  // the labels open the system's own address, as the website's do
  const list = useQuery({ queryKey: ['maint', 'labels', ids], queryFn: () => api<Label[]>('POST', '/api/maint/assets/labels', { ids, base: API_URL }) });
  const [busy, setBusy] = useState(false);
  const html = list.data ? labelsHtml(list.data, t('Maintenance')) : '';
  const share = async () => {
    setBusy(true);
    try { await shareHtml(html, 'asset-labels.html'); } catch (e) { Alert.alert(t((e as Error).message)); } finally { setBusy(false); }
  };
  return (
    <Screen>
      <TopBar title={t('Asset labels')} icon="qr-code" onBack={() => (router.canGoBack() ? router.back() : router.replace('/maint/assets'))} />
      {list.isPending ? <Loading /> : list.isError ? <Failed error={list.error} retry={() => { void list.refetch(); }} /> : (
        <>
          <View style={{ padding: space.lg, paddingBottom: 0 }}><Note tone="info">{t('Print, cut out and stick on. Scanning a label with a phone camera opens the asset.')}</Note></View>
          <View style={{ flex: 1 }}><MailBody mail={{ html, text: '' }} /></View>
          <ActionBar><Button style={{ flex: 1 }} icon="share-outline" label={t('Share or print')} busy={busy} onPress={() => { void share(); }} /></ActionBar>
        </>
      )}
    </Screen>
  );
}
