// "Company Sales" (the website's #/company-sales): the companies that may order meals or goods from us, by stage, the
// ones to follow up first. Marketing, the managers, the CFO and the administrator add leads; accounts see them.
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { leadSheet, NextDay } from '@/components/CompanyUi';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Tiles } from '@/components/OfficeUi';
import { Chips, Empty, Failed, os } from '@/components/OrdersUi';
import { Badge, Button, Card, Field, Loading, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { CB_QUOTE, CB_STAGE, CB_TABS, tabsFor, wonShare, type Lead, type LeadList, type StageTab } from '@/lib/companysales-core';
import { riyadhToday } from '@/lib/inbox-core';
import { sar } from '@/lib/me-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

export default function CompanySales() {
  const p = useLocalSearchParams<{ stage?: string; owner?: string; q?: string }>();
  const { t, user } = useSession();
  const [stage, setStage] = useState<StageTab>(CB_TABS.some(([k]) => k === p.stage) ? p.stage as StageTab : 'OPEN');
  const [owner, setOwner] = useState(p.owner ?? '');
  const [find, setFind] = useState(p.q ?? '');
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const q = useQuery({ queryKey: ['company', 'list', stage, owner, find.trim()], placeholderData: keepPreviousData, queryFn: () => api<LeadList>('GET', `/api/company-sales?stage=${stage}&owner=${owner}&q=${encodeURIComponent(find.trim())}`) });
  useFocusEffect(useCallback(() => { void q.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const d = q.data, n = d?.totals, today = user?.today ?? riyadhToday();
  const add = () => { if (d) setSheet(leadSheet(t, null, d.owners, user?.id, today, (x: Lead) => { setSheet(null); router.push({ pathname: '/company/[id]', params: { id: String(x.id) } }); })); };
  return (
    <Screen>
      <TopBar title={t('Company Sales')} icon="paper-plane" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 60 }]} keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }} tintColor={color.accent} />}>
        <T muted>{t('Companies that may order meals or goods from us, from the first contact to the invoice')}</T>
        <View style={[os.row, { flexWrap: 'wrap' }]}>
          {d?.can.edit ? <Button small label={t('New lead')} icon="add" onPress={add} style={{ flexGrow: 1 }} /> : null}
          {user?.role !== ('MARKETING' as string) ? <Button small kind="plain" label={t('Direct Sales')} icon="pricetag-outline" onPress={() => router.push('/direct')} /> : null}
        </View>
        {q.isPending ? <Loading /> : q.isError || !d || !n ? <Failed error={q.error as Error} retry={() => { void q.refetch(); }} /> : <>
          <Tiles tiles={[
            { key: 'open', value: String(n.open), phrase: 'Open leads', href: '', hot: false }, { key: 'due', value: String(n.due), phrase: 'To follow up today or late', href: '', hot: n.due > 0 },
            { key: 'value', value: sar(n.open_value_h), phrase: 'Open leads, before VAT (SAR)', href: '', hot: false }, { key: 'won', value: sar(n.won_month_h), phrase: 'Won this month, before VAT (SAR)', href: '', hot: false },
            { key: 'share', value: wonShare(n), phrase: 'Won out of all closed, last 90 days', href: '', hot: false },
          ]} />
          <Chips items={tabsFor(d.counts, stage).map(([k, l]) => [k, `${t(l)} ${d.counts[k]}`] as [StageTab, string])} value={stage} onChange={setStage} />
          <Card>
            <Choose label={t('Who follows up')} value={owner} none={t('Everyone')} options={d.owners.map((o) => ({ value: String(o.id), label: o.name }))} onChange={setOwner} />
            <Field label={t('Search')} value={find} placeholder={t('Company or number')} onChangeText={setFind} autoCorrect={false} />
          </Card>
          {d.rows.map((l) => (
            <Pressable key={l.id} accessibilityRole="link" onPress={() => router.push({ pathname: '/company/[id]', params: { id: String(l.id) } })} style={({ pressed }) => pressed && { opacity: 0.6 }}>
              <Card>
                <View style={os.row}>
                  <T weight="700" style={{ flex: 1 }}>{l.company}</T>
                  <Badge label={t(CB_STAGE[l.stage][0])} tone={CB_STAGE[l.stage][1]} />
                </View>
                <T size="sm" numberOfLines={2} style={{ alignSelf: 'flex-start' }}>{l.wants}</T>
                {l.quote?.status === 'PRICE_APPROVAL' ? <T size="sm" color={color.info}>{t(CB_QUOTE.PRICE_APPROVAL[0])}</T> : null}
                {l.next_date ? <View style={[os.row, { flexWrap: 'wrap' }]}><NextDay l={l} />{l.next_step ? <T size="sm" muted>{l.next_step}</T> : null}</View> : null}
                <View style={os.row}>
                  <T size="sm" muted style={{ flex: 1 }}>{`${l.number} · ${l.owner_name}`}</T>
                  <T weight="700">{l.quote ? sar(l.quote.subtotal_h) : l.value_h == null ? '—' : sar(l.value_h)}</T>
                </View>
              </Card>
            </Pressable>
          ))}
          {!d.rows.length ? <Empty icon="paper-plane-outline" text={t(d.counts.ALL ? 'No leads here.' : d.can.edit ? 'No leads yet. Add the first company that asked for meals or goods.' : 'No leads yet.')} /> : null}
          {d.rows.length ? <T size="xs" muted>{t('The amount is the last quote, or the expected value while there is no quote.')}</T> : null}
          {d.partial ? <T size="xs" muted>{t('You see the companies you added or follow up, and those with a quote for goods from your warehouse or factory. The figures above count only these.')}</T> : null}
          {d.more ? <T size="xs" muted>{t('Only the first 500 are shown. Use the search to find the others.')}</T> : null}
        </>}
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void q.refetch(); Alert.alert(t(msg)); }} />
    </Screen>
  );
}
