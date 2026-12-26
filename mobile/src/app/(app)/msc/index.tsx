// Menu Screens, native (the website's #/menu-screens, administrator and marketing): the TV screens in each branch,
// what each plays and when, the playlists, campaigns and groups, the pictures and videos, and the play log. The TVs
// themselves run this app in TV mode (or open the website).
import { useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, ScrollView } from 'react-native';
import { MscCampaigns, MscGroups } from '@/components/MscPlan';
import { MscPlays } from '@/components/MscPlays';
import { MscFiles, MscPlaylists, MscScreens } from '@/components/MscTabs';
import { Chips, os } from '@/components/OrdersUi';
import { PageHead, Screen, TopBar } from '@/components/ui';
import { MSC_TABS, type MscTab } from '@/lib/msc-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

const SUB: Record<MscTab, string> = {
  screens: 'The two TV screens in each branch. Choose what each one plays and at which times; a screen picks up a change within a minute.',
  playlists: 'A playlist is the pictures and videos a screen plays, in order, again and again. Pictures show for the seconds you choose; videos play to the end.',
  campaigns: 'A campaign plays a playlist on many screens for some days, for example a Ramadan offer. While it runs it plays instead of what the screens usually play, and stops by itself after its last day.',
  groups: 'A group is a set of screens with a name, for example the screens of one city. Use it to choose many screens with one click and to aim a campaign.',
  plays: 'What the screens showed: which picture or video, on which screens, how many times and for how long.',
  files: 'Upload the menu pictures and videos here once, then put them in playlists. Make them the size of the TV: 1920 × 1080, or 1080 × 1920 for a screen standing up.',
};

export default function MenuScreens() {
  const { t } = useSession();
  const p = useLocalSearchParams<{ tab?: string }>();
  const tab: MscTab = MSC_TABS.some(([k]) => k === p.tab) ? (p.tab as MscTab) : 'screens';
  const qc = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const refresh = async () => { setRefreshing(true); try { await qc.invalidateQueries({ queryKey: ['msc'] }); } finally { setRefreshing(false); } };
  return (
    <Screen>
      <TopBar title={t('Menu Screens')} icon="tv-outline" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { void refresh(); }} tintColor={color.accent} />}>
        <PageHead title={t('Menu Screens')} sub={t(SUB[tab])} icon="tv-outline" />
        <Chips items={MSC_TABS.map(([k, l]) => [k, t(l)] as [MscTab, string])} value={tab} onChange={(v) => router.setParams({ tab: v })} />
        {tab === 'screens' ? <MscScreens /> : tab === 'playlists' ? <MscPlaylists /> : tab === 'campaigns' ? <MscCampaigns /> : tab === 'groups' ? <MscGroups /> : tab === 'plays' ? <MscPlays /> : <MscFiles />}
      </ScrollView>
    </Screen>
  );
}
