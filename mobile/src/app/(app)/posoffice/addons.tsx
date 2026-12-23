// Branch POS, Add-ons (the website's #/pos?tab=addons): groups of extras the tills offer on chosen menu items, with
// how many the cashier must or may pick. LazyWait's menu has no add-on list, so "Fill from LazyWait" uses the
// extras seen in its orders. Prices include VAT. The administrator and the CFO edit them.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { PosTabs } from '@/components/PosOfficeUi';
import { Badge, Button, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { sar } from '@/lib/me-core';
import { nameOf, pickRule, type PosAddonsPage } from '@/lib/posoffice2-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

export default function PosAddonsScreen() {
  const { t, lang } = useSession();
  const qc = useQueryClient();
  const r = useQuery({ queryKey: ['posoffice', 'addons'], queryFn: () => api<PosAddonsPage>('GET', '/api/pos/addons') });
  const [filling, setFilling] = useState(false);
  const d = r.data;
  const menuName = new Map((d?.menu ?? []).map((m) => [m.menu_item_id, nameOf(m, lang) || m.menu_item_id]));
  const fill = async () => {
    setFilling(true);
    try {
      const x = await api<{ groups_added: number; addons_added: number; items_linked: number }>('POST', '/api/pos/addons/fill');
      await qc.invalidateQueries({ queryKey: ['posoffice', 'addons'] });
      Alert.alert(t('Filled from LazyWait'), `${t('Groups added')}: ${x.groups_added}\n${t('Add-ons added')}: ${x.addons_added}\n${t('Items linked')}: ${x.items_linked}`);
    } catch (e) { Alert.alert(t('Something went wrong'), e instanceof Error ? t(e.message) : String(e)); } finally { setFilling(false); }
  };
  return (
    <Screen>
      <TopBar title={t('Branch POS')} icon="cash-outline" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Add-ons')} sub={t('The iPads pick up changes the next time they are online. Prices include VAT.')} icon="add-circle-outline" />
        <PosTabs on="addons" f={{}} />
        {d?.can.manage ? <>
          <Note tone="info">{t('LazyWait’s menu has no add-on list, so the fill uses the extras seen in its orders: items sold with the same extras share one group. Filling again only adds what is new.')}</Note>
          <View style={os.row}>
            <Button small kind="plain" icon="cloud-download-outline" label={t('Fill from LazyWait')} busy={filling} onPress={() => { void fill(); }} style={{ flex: 1 }} />
            <Button small icon="add" label={t('Add group')} onPress={() => router.push('/posoffice/addon')} style={{ flex: 1 }} />
          </View>
        </> : null}
        {r.isPending ? <Loading /> : r.isError || !d ? <Failed error={r.error ?? new Error(t('Not found'))} retry={() => { void r.refetch(); }} />
          : !d.groups.length ? <Empty icon="add-circle-outline" text={t('No add-on groups yet. Fill them from LazyWait, or add one.')} /> : d.groups.map((g) => {
            const on = g.addons.filter((a) => a.active);
            return (
              <Card key={g.id} title={nameOf(g, lang)} right={d.can.manage ? <Button small kind="plain" icon="create-outline" label={t('Edit')} onPress={() => router.push({ pathname: '/posoffice/addon', params: { id: String(g.id) } })} /> : undefined}>
                <View style={{ gap: 6 }}>
                  <View style={[os.row, { flexWrap: 'wrap' }]}>
                    {!g.active ? <Badge label={t('Switched off')} tone="bad" /> : null}
                    <T size="xs" muted>{pickRule(g).map((x) => t(x.phrase, x.vars)).join(' · ')}</T>
                  </View>
                  <View style={[os.row, { flexWrap: 'wrap' }]}>
                    {on.length ? on.map((a) => <Badge key={a.id} label={`${nameOf(a, lang)} · ${a.price_h ? sar(a.price_h) : t('free')}`} tone="gold" dot={false} />) : <T size="sm" muted>{t('No add-ons')}</T>}
                  </View>
                  <T size="xs" muted>{`${t('Offered on')}: ${g.items.length ? g.items.map((i) => menuName.get(i) ?? i).join(', ') : '—'}`}</T>
                </View>
              </Card>
            );
          })}
      </ScrollView>
    </Screen>
  );
}
