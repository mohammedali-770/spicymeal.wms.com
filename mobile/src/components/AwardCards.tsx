// The best employee and the best branch of the month on everyone's first screen (the website's awardCards in public/hr.js).
// Shows nothing while loading, on a failure, or when HR has not chosen yet: the first screen never waits for it.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery } from '@tanstack/react-query';
import { StyleSheet, View } from 'react-native';
import { T } from '@/components/ui';
import { api } from '@/lib/api';
import { AWARD_KIND, winnerName, type SeenAward } from '@/lib/awards-core';
import { monthName } from '@/lib/me-core';
import { useSession } from '@/lib/session';
import { color, radius, shadow, space } from '@/lib/theme';

export function AwardCards() {
  const { t, lang } = useSession();
  const q = useQuery({ queryKey: ['awards'], queryFn: () => api<{ awards: SeenAward[] }>('GET', '/api/awards'), staleTime: 600e3, refetchInterval: 600e3, retry: false });
  return (q.data?.awards ?? []).map((a) => (
    <View key={a.kind} style={s.card} accessible>
      <View style={s.star}><Ionicons name="star" size={22} color={color.goldInk} /></View>
      <View style={{ flex: 1, gap: 2 }}>
        <T size="xs" weight="700" color={color.goldInk}>{t(AWARD_KIND[a.kind])} · {monthName(a.month, lang)}</T>
        <T size="md" weight="700">{winnerName(a, lang)}</T>
        {a.kind === 'EMPLOYEE' ? <T size="xs" muted>{[a.job_title ? t(a.job_title) : null, a.place_name].filter(Boolean).join(' · ')}</T> : null}
        {a.message ? <T size="sm">{a.message}</T> : null}
      </View>
    </View>
  ));
}
const s = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: radius.lg, borderWidth: 1, borderColor: color.gold400, backgroundColor: color.panel, ...shadow },
  star: { width: 44, height: 44, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: color.goldTint },
});
