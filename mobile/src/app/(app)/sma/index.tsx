// Spicy Meal App, native (the website's #/sma screens, administrator only): the customer ordering app's console inside the
// ERP. Orders, the menu, the POS link, branches (pause delivery), the sales report, promo codes, comped
// customers and banners. Changes are made by the server as the app's ERP account, so the app's own rules apply.
import { useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, ScrollView } from 'react-native';
import { Chips, Failed, os } from '@/components/OrdersUi';
import { SmaBranchesTab, SmaMenuTab, SmaOrdersTab, SmaOverviewTab, useSmaStatus } from '@/components/SmaTabs';
import { SmaBannersTab, SmaCompsTab, SmaCouponsTab, SmaLoyaltyTab, SmaPosTab, SmaPushTab, SmaReportTab, SmaStaffTab, SmaHealthTab, SmaSettingsTab, SmaPaymentTab, SmaMessagingTab, SmaLegalTab } from '@/components/SmaTabs2';
import { Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { SMA_TABS, type SmaTab } from '@/lib/sma-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

const SUB: Record<SmaTab, string> = {
  overview: 'Orders from the customer app for one day (Riyadh time), and the orders open right now',
  orders: 'Orders placed in the customer app, newest first',
  menu: 'Categories, items, sizes and prices as customers see them in the app',
  pos: 'How app orders reach the LazyWait tills: the connection, the POS menu, and which app item is which POS item',
  branches: 'Each branch in the customer app: open for pickup and delivery, fees and delivery time',
  report: 'Sales from the customer app between two days (Riyadh time, at most 92 days). Cancelled orders are left out of the money.',
  coupons: 'Codes customers can enter at checkout, and how often each was used',
  comps: 'Customers whose app orders are free (hospitality)',
  banners: 'The pictures at the top of the app’s home screen, in the order customers see them',
  push: 'Offers sent to customers’ phones',
  loyalty: 'Points customers earn on app orders and spend at checkout',
  payment: 'The customer app\'s card payment connection (Moyasar): keys, test or live, and a connection test',
  messages: 'How the customer app sends sign-in codes on WhatsApp and its emails, with a test send',
  legal: 'The privacy policy, terms and other policies customers read in the app, in English and Arabic',
  settings: 'How customers pay, the support contacts in the app, order limits and VAT',
  health: 'Is the customer app working? Each part of it, what needs attention, and order problems',
  staff: 'Who can use the customer app\'s console: administrators, accountants and branch accounts',
};

export default function SpicyMealApp() {
  const { t } = useSession();
  const p = useLocalSearchParams<Record<string, string>>();
  const tab: SmaTab = SMA_TABS.some(([k]) => k === p.tab) ? (p.tab as SmaTab) : 'overview';
  const qc = useQueryClient();
  const s = useSmaStatus();
  const [refreshing, setRefreshing] = useState(false);
  const refresh = async () => { setRefreshing(true); try { await qc.invalidateQueries({ queryKey: ['sma'] }); } finally { setRefreshing(false); } };
  const go = (x: Record<string, string>) => router.setParams(x);
  const can = !!s.data?.can_edit;
  return (
    <Screen>
      <TopBar title={t('Spicy Meal App')} icon="phone-portrait-outline" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { void refresh(); }} tintColor={color.accent} />}>
        <PageHead title={t('Spicy Meal App')} sub={t(SUB[tab])} icon="phone-portrait-outline" />
        {s.isPending ? <Loading /> : s.isError ? <Failed error={s.error} retry={() => { void s.refetch(); }} /> : !s.data.connected ? (
          <Note tone="warn">
            <T weight="600">{t('The Spicy Meal App is not connected yet.')}</T>{'\n'}
            {t('The ERP server needs the app\'s Supabase address and service key (SMA_SUPABASE_URL and SMA_SERVICE_ROLE_KEY). Ask the administrator to add them to the server settings.')}
          </Note>
        ) : <>
          <Chips items={SMA_TABS.map(([k, l]) => [k, t(l)] as [SmaTab, string])} value={tab}
            onChange={(v) => go({ tab: v, status: '', branch: '', type: '', date: '', q: '', page: '', from: '', to: '' })} />
          {tab === 'overview' ? <SmaOverviewTab date={p.date ?? ''} go={go} />
            : tab === 'orders' ? <SmaOrdersTab key={p.q ?? ''} q={p} go={go} />
            : tab === 'menu' ? <SmaMenuTab />
            : tab === 'pos' ? <SmaPosTab />
            : tab === 'branches' ? <SmaBranchesTab can={can} />
            : tab === 'report' ? <SmaReportTab from={p.from ?? ''} to={p.to ?? ''} go={go} />
            : tab === 'coupons' ? <SmaCouponsTab />
            : tab === 'comps' ? <SmaCompsTab can={can} />
            : tab === 'push' ? <SmaPushTab />
            : tab === 'loyalty' ? <SmaLoyaltyTab />
            : tab === 'staff' ? <SmaStaffTab />
            : tab === 'health' ? <SmaHealthTab />
            : tab === 'settings' ? <SmaSettingsTab />
            : tab === 'payment' ? <SmaPaymentTab /> : tab === 'messages' ? <SmaMessagingTab /> : tab === 'legal' ? <SmaLegalTab /> : <SmaBannersTab />}
        </>}
      </ScrollView>
    </Screen>
  );
}
