// Workplaces (the website's #/staff/places, administrator only): what the schedule needs to know about each branch and
// other workplace. Tapping a workplace opens its facts to fill in.
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Pressable, RefreshControl, ScrollView, Share, View } from 'react-native';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { StaffNav } from '@/components/StaffUi';
import { Badge, Button, Card, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { SF_PATTERN, shiftTimes, type PlaceRow } from '@/lib/staff-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function StaffPlaces() {
  const { t } = useSession();
  const r = useQuery({ queryKey: ['staff', 'places'], queryFn: () => api<{ places: PlaceRow[] }>('GET', '/api/staff/places') });
  const list = r.data?.places ?? [];
  const share = () => {
    const rows = [[t('Workplace'), t('People'), t('Shifts'), t('Support priority')].join('\t'),
      ...list.map((p) => [p.label, p.staff, p.shift_pattern ? t(SF_PATTERN[p.shift_pattern] ?? p.shift_pattern) : '', p.ss_rank ?? ''].join('\t'))];
    void Share.share({ message: rows.join('\n') });
  };
  const has = (o: object) => Object.keys(o).length > 0;
  const Rec = ({ on, label }: { on: boolean; label: string }) => <Badge label={label} tone={on ? 'ok' : 'plain'} dot={on} />;
  return (
    <Screen>
      <TopBar title={t('Workplaces')} icon="business-outline" onBack={() => (router.canGoBack() ? router.back() : router.replace('/staff'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Workplaces')} sub={t('What the schedule needs to know about each branch and other workplace')} icon="business-outline" />
        <StaffNav cur="/staff/places" />
        {list.length ? <Button small kind="plain" icon="share-outline" label={t('Share the list')} onPress={share} style={{ alignSelf: 'flex-start' }} /> : null}
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : !list.length ? <Empty icon="business-outline" text={t('No workplaces yet.')} /> : (
          <Card>
            {list.map((p) => (
              <Pressable key={p.ref} onPress={() => router.push({ pathname: '/staff/place', params: { ref: p.ref } })} accessibilityRole="button"
                style={{ paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: color.line, gap: 4 }}>
                <View style={os.line}>
                  <T weight="700" style={{ flex: 1 }}>{p.label}{p.branch ? '' : <T size="sm" muted>{` (${t('not a branch')})`}</T>}</T>
                  <T size="sm" muted>{`${p.staff} ${t('people')}`}</T>
                </View>
                <T size="sm" muted={!p.shift_pattern}>{[p.shift_pattern ? t(SF_PATTERN[p.shift_pattern] ?? p.shift_pattern) : t('Shifts not recorded'), shiftTimes(p),
                  p.ss_rank != null ? `${t('Support priority')} ${p.ss_rank}` : ''].filter(Boolean).join(' · ')}</T>
                <View style={[os.row, { gap: space.xs, flexWrap: 'wrap' }]}>
                  <Rec on={has(p.hours)} label={t('Opening hours')} />
                  <Rec on={has(p.needs)} label={t('People needed')} />
                  <Rec on={has(p.busy)} label={t('Busy days')} />
                </View>
              </Pressable>
            ))}
          </Card>
        )}
      </ScrollView>
    </Screen>
  );
}
