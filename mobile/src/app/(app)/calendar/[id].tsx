// One calendar entry: when, where, who sees it, who is invited and their answers, "Are you going?", change or remove.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Avatar } from '@/components/PeoplePicker';
import { Badge, Button, Loading, Note, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { CAL_COLORS, REMIND_LABEL, REPEAT_LABEL, RESP_LABEL, VIS_LABEL, type CalDetail } from '@/lib/calendar-core';
import { fmtDate } from '@/lib/format';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function EntryView() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, user } = useSession();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['cal-event', id], queryFn: () => api<CalDetail>('GET', `/api/calendar/${id}`) });
  const back = () => (router.canGoBack() ? router.back() : router.replace('/calendar'));
  if (q.isPending) return <Screen><TopBar title={t('Calendar')} icon="calendar" onBack={back} /><Loading /></Screen>;
  if (q.isError || !q.data) return <Screen><TopBar title={t('Calendar')} icon="calendar" onBack={back} /><View style={{ padding: space.lg }}><Note tone="bad">{t(q.error?.message ?? 'Something went wrong')}</Note></View></Screen>;
  const { event: e, invites } = q.data;
  const c = CAL_COLORS[e.color ?? ''] ?? CAL_COLORS.red;
  const me = invites.find((x) => x.user_id === user?.id);
  const d0 = e.starts_at.slice(0, 10), d1 = e.ends_at.slice(0, 10);
  const when = e.all_day ? `${fmtDate(d0)}${d1 !== d0 ? ` – ${fmtDate(d1)}` : ''} · ${t('All day')}` : `${fmtDate(d0)} · ${e.starts_at.slice(11, 16)}–${d1 !== d0 ? `${fmtDate(d1)} ` : ''}${e.ends_at.slice(11, 16)}`;
  const repeat = REPEAT_LABEL.find(([k]) => k === e.repeat)?.[1];
  const remind = REMIND_LABEL.find(([k]) => k === (e.remind_minutes == null ? '' : String(e.remind_minutes)))?.[1];
  const changed = async () => { await q.refetch(); void qc.invalidateQueries({ queryKey: ['calendar'] }); };

  const respond = async (r: 'YES' | 'MAYBE' | 'NO') => {
    try { await api('POST', `/api/calendar/${id}/respond`, { response: r }); void Haptics.selectionAsync(); await changed(); } catch (x) { Alert.alert(t('Something went wrong'), t((x as Error).message)); }
  };
  const remove = () => Alert.alert(t('Remove this entry?'), invites.length ? t('The people invited are told it is cancelled.') : undefined, [
    { text: t('Back'), style: 'cancel' },
    { text: t('Remove'), style: 'destructive', onPress: async () => { try { await api('POST', `/api/calendar/${id}/delete`, {}); void qc.invalidateQueries({ queryKey: ['calendar'] }); back(); } catch (x) { Alert.alert(t('Something went wrong'), t((x as Error).message)); } } },
  ]);

  return (
    <Screen>
      <TopBar title={t('Calendar')} icon="calendar" onBack={back} />
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: space.xxl }}>
        <View style={[s.hero, { borderStartColor: c }]}>
          <T size="xxl" weight="700">{e.title}</T>
          <Line icon="time-outline" text={`${when}${repeat && e.repeat !== 'NONE' ? ` · ${t(repeat)}${e.repeat_until ? ` ${t('until')} ${fmtDate(e.repeat_until)}` : ''}` : ''}`} />
          {e.location ? <Line icon="location-outline" text={e.location} /> : null}
          <Line icon={`${VIS_LABEL[e.visibility][0]}-outline` as 'lock-closed-outline'} text={`${t(VIS_LABEL[e.visibility][1])}${e.share_label ? ` (${e.share_label})` : ''}`} />
          <Line icon="person-outline" text={`${t('Made by')} ${e.owner_name}`} />
          {remind && e.remind_minutes != null ? <Line icon="notifications-outline" text={t(remind)} /> : null}
          {e.notes ? <T style={{ marginTop: space.sm }}>{e.notes}</T> : null}
        </View>

        {me ? (
          <View style={s.card}>
            <T weight="700">{t('Are you going?')}</T>
            <View style={s.resp}>
              {(['YES', 'MAYBE', 'NO'] as const).map((k) => (
                <Pressable key={k} onPress={() => respond(k)} style={[s.respBtn, me.response === k && { backgroundColor: k === 'NO' ? color.bad : k === 'YES' ? color.ok : color.gold, borderColor: 'transparent' }]} accessibilityRole="radio" accessibilityState={{ checked: me.response === k }}>
                  <T weight="700" color={me.response === k ? '#fff' : color.ink2}>{t(RESP_LABEL[k])}</T>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}

        {invites.length ? (
          <View style={s.card}>
            <T weight="700">{t('Invited')}</T>
            {invites.map((x) => (
              <View key={x.user_id} style={s.person}>
                <Avatar name={x.name} size={30} />
                <T style={{ flex: 1 }}>{x.name}</T>
                <Badge label={t(RESP_LABEL[x.response])} tone={x.response === 'YES' ? 'ok' : x.response === 'NO' ? 'bad' : x.response === 'MAYBE' ? 'gold' : 'plain'} />
              </View>
            ))}
          </View>
        ) : null}

        <View style={{ gap: space.sm }}>
          {e.can_edit ? <Button icon="create-outline" label={t('Change')} onPress={() => router.push({ pathname: '/calendar/edit', params: { id: String(e.id) } })} /> : null}
          {e.owner_id !== user?.id ? <Button kind="plain" icon="chatbubble-outline" label={t('Message')} onPress={() => router.push({ pathname: '/inbox/new', params: { kind: 'MESSAGE' } })} /> : null}
          {e.can_edit ? <Button kind="plain" icon="trash-outline" label={t('Remove')} onPress={remove} /> : null}
        </View>
      </ScrollView>
    </Screen>
  );
}

function Line({ icon, text }: { icon: 'time-outline' | 'location-outline' | 'person-outline' | 'notifications-outline' | 'lock-closed-outline'; text: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' }}>
      <Ionicons name={icon} size={18} color={color.ink3} style={{ marginTop: 2 }} />
      <T style={{ flex: 1 }} color={color.ink2}>{text}</T>
    </View>
  );
}

const s = StyleSheet.create({
  hero: { backgroundColor: color.panel, borderRadius: 18, padding: space.lg, gap: space.sm, borderWidth: 1, borderColor: color.line, borderStartWidth: 5 },
  card: { backgroundColor: color.panel, borderRadius: 16, padding: space.lg, gap: space.md, borderWidth: 1, borderColor: color.line },
  resp: { flexDirection: 'row', gap: space.sm },
  respBtn: { flex: 1, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: color.line2, backgroundColor: color.panel },
  person: { flexDirection: 'row', alignItems: 'center', gap: space.md },
});
