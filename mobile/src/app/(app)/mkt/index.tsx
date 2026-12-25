// Marketing, native (the website's #/instagram, administrator and marketing): the Instagram post plan, comments and
// complaints, the weekly check, the branches post, the offer check, short links and phone orders. Nothing is posted from here:
// the text goes to Instagram through the share sheet, and the person records what they did.
import { useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, ScrollView } from 'react-native';
import { MktComments, MktOverview, MktPlan, MktWeek, openAccount } from '@/components/MktTabs';
import { MktRatings } from '@/components/MktRatings';
import { MktBranches, MktOffers, MktPhone } from '@/components/MktTabs2';
import { MktLinks } from '@/components/MktLinks';
import { Chips, os } from '@/components/OrdersUi';
import { Button, PageHead, Screen, TopBar } from '@/components/ui';
import { IG_ACCOUNT, MKT_TABS, type MktTab } from '@/lib/mkt-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

const SUB: Record<MktTab, string> = {
  overview: 'Where the account stands: when we last posted, what is planned next, and comments still waiting for an answer.',
  plan: 'Three posts a week, at least one of them a Reel. Share the caption to Instagram, post it there, then mark it posted with its link.',
  comments: 'Every question and complaint gets an answer within a day. Share the reply to Instagram, answer there, then mark it done. Complaints go to private messages.',
  complaints: 'One list of complaints from Instagram, Google Maps, delivery apps, calls and WhatsApp, with the branch on each. Record every complaint here, then answer it where it was made.',
  ratings: 'The day after an order a few customers are asked on WhatsApp how it was. One tap is enough. 3 stars or less opens a complaint with the order on it.',
  week: 'Once a week: look through the account, record the followers and what people said, and note anything urgent.',
  branches: 'One pinned post listing every branch, its hours and which delivery apps serve it. Fill in each branch once; the text is built for you.',
  offers: 'Record each offer with its days and branches. The check compares sales during the offer with the same number of days before it, and with the branches that did not have it.',
  links: 'Short links for posts, offers and printed QR codes. A link’s short name never changes, but you can change the address it opens, even after it is printed.',
  phone: 'Orders taken by the call centre, from LazyWait. LazyWait records no calls yet, so missed calls cannot be counted here.',
};

export default function Marketing() {
  const { t } = useSession();
  const p = useLocalSearchParams<{ tab?: string; status?: string; offer?: string; link?: string; days?: string; low?: string }>();
  const tab: MktTab = MKT_TABS.some(([k]) => k === p.tab) ? (p.tab as MktTab) : 'overview';
  const qc = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const refresh = async () => { setRefreshing(true); try { await qc.invalidateQueries({ queryKey: ['mkt'] }); } finally { setRefreshing(false); } };
  const go = (x: Record<string, string>) => router.setParams(x);
  return (
    <Screen>
      <TopBar title={t('Marketing')} icon="logo-instagram" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { void refresh(); }} tintColor={color.accent} />}>
        <PageHead title={t('Marketing')} sub={t(SUB[tab])} icon="logo-instagram" />
        <Button small kind="plain" icon="logo-instagram" label={t('Open @spicymeal')} onPress={() => openAccount(IG_ACCOUNT)} style={{ alignSelf: 'flex-start' }} />
        <Chips items={MKT_TABS.map(([k, l]) => [k, t(l)] as [MktTab, string])} value={tab} onChange={(v) => go({ tab: v, status: '', offer: '', link: '', days: '', low: '' })} />
        {tab === 'overview' ? <MktOverview go={go} /> : tab === 'plan' ? <MktPlan /> : tab === 'comments' ? <MktComments all={false} status={p.status ?? ''} go={go} />
          : tab === 'complaints' ? <MktComments all status={p.status ?? ''} go={go} /> : tab === 'ratings' ? <MktRatings days={p.days ?? ''} low={p.low === '1'} go={go} /> : tab === 'week' ? <MktWeek /> : tab === 'branches' ? <MktBranches />
          : tab === 'offers' ? <MktOffers offer={p.offer ?? ''} go={go} /> : tab === 'links' ? <MktLinks link={p.link ?? ''} go={go} /> : <MktPhone />}
      </ScrollView>
    </Screen>
  );
}
