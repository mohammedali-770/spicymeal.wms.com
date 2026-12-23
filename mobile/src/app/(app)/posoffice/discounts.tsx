// Branch POS, Discounts (the website's #/pos?tab=discounts): cashiers can only give a discount from this list. Percent
// or a fixed amount (SAR, VAT included), a minimum order, dates and branches. "Fill from LazyWait" copies the active
// LazyWait discounts not here yet. The administrator and the CFO edit them.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { PosTabs } from '@/components/PosOfficeUi';
import { Badge, Button, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { sar } from '@/lib/me-core';
import { discountValue, nameOf, type PosDiscountsPage } from '@/lib/posoffice2-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

export default function PosDiscountsScreen() {
  const { t, lang } = useSession();
  const qc = useQueryClient();
  const r = useQuery({ queryKey: ['posoffice', 'discounts'], queryFn: () => api<PosDiscountsPage>('GET', '/api/pos/discounts') });
  const [filling, setFilling] = useState(false);
  const d = r.data;
  const bname = new Map((d?.branches ?? []).map((b) => [b.id, b.branch_name]));
  const fill = async () => {
    setFilling(true);
    try {
      const x = await api<{ added: number }>('POST', '/api/pos/discounts/fill');
      await qc.invalidateQueries({ queryKey: ['posoffice', 'discounts'] });
      Alert.alert(t('Filled from LazyWait'), `${t('Discounts added')}: ${x.added}`);
    } catch (e) { Alert.alert(t('Something went wrong'), e instanceof Error ? t(e.message) : String(e)); } finally { setFilling(false); }
  };
  return (
    <Screen>
      <TopBar title={t('Branch POS')} icon="cash-outline" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Discounts')} sub={t('The iPads pick up changes the next time they are online. Amounts include VAT.')} icon="pricetag-outline" />
        <PosTabs on="discounts" f={{}} />
        {d?.can.manage ? <>
          <Note tone="info">{`${t('Cashiers can only give a discount from this list.')} ${t('LazyWait has {n} active discounts; the fill copies the ones not here yet, with VAT added to fixed amounts.', { n: d.lazywait_active })}`}</Note>
          <View style={os.row}>
            <Button small kind="plain" icon="cloud-download-outline" label={t('Fill from LazyWait')} busy={filling} onPress={() => { void fill(); }} style={{ flex: 1 }} />
            <Button small icon="add" label={t('Add discount')} onPress={() => router.push('/posoffice/discount')} style={{ flex: 1 }} />
          </View>
        </> : null}
        {r.isPending ? <Loading /> : r.isError || !d ? <Failed error={r.error ?? new Error(t('Not found'))} retry={() => { void r.refetch(); }} />
          : !d.discounts.length ? <Empty icon="pricetag-outline" text={t('No discounts yet. Fill them from LazyWait, or add one.')} /> : d.discounts.map((x) => (
            <Card key={x.id} title={nameOf(x, lang)} right={d.can.manage ? <Button small kind="plain" icon="create-outline" label={t('Edit')} onPress={() => router.push({ pathname: '/posoffice/discount', params: { id: String(x.id) } })} /> : undefined}>
              <View style={{ gap: 6 }}>
                <View style={[os.row, { flexWrap: 'wrap' }]}>
                  <T size="lg" weight="700" color={color.accent}>{discountValue(x)}</T>
                  <Badge label={t(x.active ? 'Active' : 'Switched off')} tone={x.active ? 'ok' : 'bad'} />
                  {x.from_lazywait ? <Badge label="LazyWait" tone="plain" dot={false} /> : null}
                </View>
                {x.min_spend_h ? <T size="xs" muted>{`${t('Minimum order')}: ${sar(x.min_spend_h)}`}</T> : null}
                {x.valid_from || x.valid_to ? <T size="xs" muted>{`${t('Days')}: ${x.valid_from ? fmtDate(x.valid_from) : '…'} → ${x.valid_to ? fmtDate(x.valid_to) : '…'}`}</T> : null}
                <T size="xs" muted>{`${t('Branches')}: ${x.branch_ids.length ? x.branch_ids.map((b) => bname.get(b) ?? String(b)).join(', ') : t('Every branch')}`}</T>
              </View>
            </Card>
          ))}
      </ScrollView>
    </Screen>
  );
}
