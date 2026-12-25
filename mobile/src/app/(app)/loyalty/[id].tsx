// One loyalty card (the website's #/loyalty-cards/<id>): what is on it, everything that happened, and the corrections.
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { StampRow } from '@/components/LoyaltyUi';
import { Info } from '@/components/MaintRegUi';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { Badge, Button, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { useSession } from '@/lib/session';
import { LC_BACK, LC_CHECK, LC_KIND, LC_REWARD, rewardOf, type CardView, type Mark } from '@/lib/stamps-core';
import { color } from '@/lib/theme';

export default function LoyaltyCard() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, lang } = useSession();
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const r = useQuery({ queryKey: ['loyalty', 'card', id], queryFn: () => api<CardView>('GET', `/api/stamps/cards/${id}`) });
  const c = r.data, back = () => (router.canGoBack() ? router.back() : router.replace('/loyalty'));
  const who = c && (c.name || c.phone) ? `${[c.name, c.phone].filter(Boolean).join(' · ')}\n` : '';
  const why = { name: 'note', label: t('Why?'), required: true, kind: 'long' as const, max: 200 };

  const fix = () => setSheet({ title: t('Correct the stamps'), ok: t('Save'), done: 'Saved', intro: `${who}${t('Stamps taken back come off the card first. If there are too few, a reward that is not used yet goes too.')}`, fields: [
    { name: 'way', label: t('Add or take back'), kind: 'choose', required: true, value: '1', options: [{ value: '1', label: t('Add stamps') }, { value: '-1', label: t('Take stamps back') }] },
    { name: 'n', label: t('How many?'), kind: 'number', required: true, value: '1' }, why],
  save: async (v) => { await api('POST', `/api/stamps/cards/${id}/correct`, { n: Number(v.way) * Number(v.n), note: v.note }); } });
  const remove = () => setSheet({ title: t('Delete this loyalty card?'), ok: t('Delete the card'), danger: true, done: 'Card deleted', fields: [], intro: `${who}${t('The customer’s name and number are erased, and the stamps and rewards are lost. This cannot be undone. The results keep their figures.')}`,
    save: async () => { await api('DELETE', `/api/stamps/cards/${id}`); } });
  const takeBack = (m: Mark) => setSheet({ title: t('Take this stamp back?'), ok: t('Take back'), danger: true, done: 'Taken back', fields: [why], intro: `${who}${fmtDate(m.biz_date)}${m.receipt ? ` · ${t('Receipt number')}: ${m.receipt}` : ''}\n${t('If it completed a reward that is not used yet, the reward goes too.')}`,
    save: async (v) => { await api('POST', `/api/stamps/marks/${m.id}/void`, { note: v.note }); } });

  return (
    <Screen>
      <TopBar title={t('Loyalty card')} icon="star" onBack={back} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Loyalty card')} icon="star" />
        {r.isPending ? <Loading /> : r.isError && !c ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : c ? <>
          <Card>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
              <Info k={t('Customer')}>{c.name || '—'}</Info>
              <Info k={t('Mobile number')}>{c.phone || '—'}</Info>
              <Info k={t('Card code')}>{c.code}</Info>
              <Info k={t('Opened')}>{`${fmtDateTime(c.since)}${c.joined_branch ? ` · ${c.joined_branch}` : ''}`}</Info>
              <Info k={t('Stamps from the till')}>{t(c.confirmed ? 'The number is confirmed' : 'After the first stamped receipt with this number')}</Info>
            </View>
            <StampRow n={c.stamps} need={c.need} />
            <T weight="600">{`${t('Stamps')}: ${c.stamps} / ${c.need}`}</T>
            {c.owes ? <Note tone="warn">{`${t('Stamps were taken back after their reward was used. The next stamps make up for them first')}: ${c.owes}`}</Note> : null}
            <Button kind="plain" icon="create-outline" label={t('Correct the stamps')} onPress={fix} />
            <Button kind="plain" icon="trash-outline" label={t('Delete the card')} onPress={remove} />
          </Card>
          <Card title={t('Rewards')}>
            {c.rewards.length ? c.rewards.map((x) => {
              const st = LC_REWARD[x.state] ?? LC_REWARD.READY;
              return (
                <View key={x.id} style={os.line}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <T weight="600">{rewardOf(x, lang)}</T>
                    <T size="xs" muted>{`${t('Ready since')} ${fmtDateTime(x.ready_at)} · ${t('Valid until')} ${fmtDate(x.ends_on)}`}</T>
                    {x.used_at ? <T size="xs" muted>{`${t('Given by')}: ${[x.by_name, fmtDateTime(x.used_at), x.branch_name].filter(Boolean).join(' · ')}`}</T> : null}
                  </View>
                  <Badge label={t(st[0])} tone={st[1]} />
                </View>
              );
            }) : <Empty icon="gift-outline" text={t('No reward yet.')} />}
          </Card>
          <Card title={t('Stamps')}>
            {c.marks.length ? c.marks.map((m) => {
              const k = LC_CHECK[m.check_state] ?? LC_CHECK.WAITING, gone = m.void_why && LC_BACK[m.void_why] ? t(LC_BACK[m.void_why]) : [m.void_why, m.void_by_name].filter(Boolean).join(' · ');
              return (
                <View key={m.id} style={[os.line, m.void_at ? { opacity: 0.65 } : null]}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <T weight="600">{`${m.n > 0 ? '+' : ''}${m.n} · ${fmtDate(m.biz_date)}`}</T>
                    <T size="xs" muted>{[t(LC_KIND[m.kind] ?? m.kind), m.receipt ? `${t('Receipt number')}: ${m.receipt}` : '', m.branch_name, m.by_name].filter(Boolean).join(' · ')}</T>
                    {m.note ? <T size="xs">{m.note}</T> : null}
                    {m.void_at ? <T size="xs">{`${t('Taken back')}: ${gone}`}</T> : null}
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 6 }}>
                    {!m.void_at && m.kind === 'BRANCH' ? <Badge label={t(k[0])} tone={k[1]} /> : null}
                    {!m.void_at && m.kind !== 'CORRECTION' ? <Button small kind="plain" label={t('Take back')} onPress={() => takeBack(m)} /> : null}
                  </View>
                </View>
              );
            }) : <Empty icon="star-outline" text={t('No stamp yet.')} />}
          </Card>
        </> : null}
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); Alert.alert(t(msg)); if (msg === 'Card deleted') back(); else void r.refetch(); }} />
    </Screen>
  );
}
