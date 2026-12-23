// Customers & Campaigns, native (the website's #/customers): one profile per customer mobile number built from LazyWait
// orders, WhatsApp campaigns cut into levels, looking up one customer, opt-outs and the data's health.
// Administrator and marketing see contact files and full numbers (logged); the CFO sees masked numbers only.
import { useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, ScrollView } from 'react-native';
import { CrmCampaignsTab, CrmFindTab, CrmHealthTab, CrmOptOutsTab, CrmOverviewTab } from '@/components/CrmTabs';
import { Chips, os } from '@/components/OrdersUi';
import { PageHead, Screen, TopBar } from '@/components/ui';
import { CRM_TABS, type CrmTab } from '@/lib/crm-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

const SUB: Record<CrmTab, string> = {
  overview: 'One profile per customer mobile number, built from LazyWait orders. Revenue is before VAT and after discounts. It is not profit.',
  campaigns: 'WhatsApp campaigns, each cut into levels. One level at a time: download its file, send it from LazyWait, and see who came back after 14 days.',
  find: 'Look up one customer by their mobile number. The number stays masked.',
  optouts: 'Customers who asked to stop messages. An opt-out is permanent: the number never goes in a file again.',
  health: 'Is the LazyWait data complete? Campaign lists and results only use days where every branch matches LazyWait’s own totals.',
};

export default function Customers() {
  const { t } = useSession();
  const p = useLocalSearchParams<{ tab?: string }>();
  const tab: CrmTab = CRM_TABS.some(([k]) => k === p.tab) ? (p.tab as CrmTab) : 'overview';
  const qc = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const refresh = async () => { setRefreshing(true); try { await qc.invalidateQueries({ queryKey: ['crm'] }); } finally { setRefreshing(false); } };
  return (
    <Screen>
      <TopBar title={t('Customers & Campaigns')} icon="people-circle-outline" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { void refresh(); }} tintColor={color.accent} />}>
        <PageHead title={t('Customers & Campaigns')} sub={t(SUB[tab])} icon="people-circle-outline" />
        <Chips items={CRM_TABS.map(([k, l]) => [k, t(l)] as [CrmTab, string])} value={tab} onChange={(v) => router.setParams({ tab: v })} />
        {tab === 'overview' ? <CrmOverviewTab /> : tab === 'campaigns' ? <CrmCampaignsTab /> : tab === 'find' ? <CrmFindTab />
          : tab === 'optouts' ? <CrmOptOutsTab /> : <CrmHealthTab />}
      </ScrollView>
    </Screen>
  );
}
