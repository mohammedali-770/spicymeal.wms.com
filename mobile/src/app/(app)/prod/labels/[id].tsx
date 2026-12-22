// Batch labels, native (the website's #/labels/:id): a 60 × 40 mm label for each product of a production batch, with
// its batch number, production and use-by dates and a barcode. Choose how many of each, then share or print.
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { MailBody } from '@/components/MailBody';
import { ActionBar, Failed, ItemName, os } from '@/components/OrdersUi';
import { Button, Card, Field, Loading, Note, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { batchLabelsHtml, labelCount, type Batch } from '@/lib/prod-core';
import { useSession } from '@/lib/session';
import { shareHtml } from '@/lib/share-html';
import { space } from '@/lib/theme';

export default function BatchLabels() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useSession();
  const b = useQuery({ queryKey: ['prod', 'batch', id], queryFn: () => api<Batch>('GET', `/api/factory/batches/${id}`) });
  const [counts, setCounts] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (b.data && !counts.length) setCounts(b.data.outputs.map(() => '1')); }, [b.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const n = counts.map(labelCount);
  const total = n.reduce((a, x) => a + x, 0);
  const html = b.data ? batchLabelsHtml(b.data, n, { batch: t('Batch'), produced: t('Produced'), useBy: t('Use by') }, fmtDate) : '';
  const share = async () => {
    setBusy(true);
    try { await shareHtml(html, `labels-${id}.html`); } catch (e) { Alert.alert(t((e as Error).message)); } finally { setBusy(false); }
  };
  return (
    <Screen>
      <TopBar title={t('Labels')} icon="barcode" onBack={() => (router.canGoBack() ? router.back() : router.replace('/prod'))} />
      {b.isPending ? <Loading /> : b.isError ? <Failed error={b.error} retry={() => { void b.refetch(); }} /> : (
        <>
          <ScrollView style={{ maxHeight: '50%' }} contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled">
            <T weight="700">{`#${b.data.id} · ${fmtDate(b.data.production_date)}`}</T>
            <Note tone="info">{t('Labels are 60 × 40 mm. In the print window choose your label printer, or print on plain paper and cut.')}</Note>
            {b.data.outputs.map((o, i) => (
              <Card key={o.item_id} bodyStyle={{ gap: space.xs }}>
                <ItemName name={o.item_name} ar={o.item_name_ar} code={o.item_code} />
                <T size="sm" muted>{`${t('Produced')}: ${o.quantity} · ${t('Use by')}: ${o.expiry_date ? fmtDate(o.expiry_date) : t('not entered')}`}</T>
                <View style={[os.row, { alignItems: 'flex-end' }]}>
                  <View style={{ width: 120 }}><Field label={t('Labels to print')} value={counts[i] ?? ''} keyboardType="number-pad" onChangeText={(v) => setCounts((x) => x.map((y, k) => (k === i ? v : y)))} /></View>
                  <Button small kind="plain" label={t('One per unit')} onPress={() => setCounts((x) => x.map((y, k) => (k === i ? String(o.quantity) : y)))} style={{ marginBottom: 12 }} />
                </View>
              </Card>
            ))}
          </ScrollView>
          <View style={{ flex: 1 }}><MailBody mail={{ html, text: '' }} /></View>
          <ActionBar summary={<T size="sm" weight="600">{t('{n} label(s)', { n: total })}</T>}>
            <Button style={{ flex: 1 }} icon="share-outline" label={t('Share or print')} busy={busy} disabled={!total} onPress={() => { void share(); }} />
          </ActionBar>
        </>
      )}
    </Screen>
  );
}
