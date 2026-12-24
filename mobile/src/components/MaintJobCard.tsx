// One maintenance job in a list (the website's job row / technician card), tapping opens the job.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { Badge, T } from '@/components/ui';
import { fmtDate } from '@/lib/format';
import { catIcon, M_STATE, P_TONE, priorityLabel, whereLine, type JobRow } from '@/lib/maint-core';
import { useSession } from '@/lib/session';
import { color, radius, space } from '@/lib/theme';

export function MaintJobCard({ j, showWhere = true, showStatus = true, open = true }: { j: JobRow; showWhere?: boolean; showStatus?: boolean; open?: boolean }) {
  const { t, lang } = useSession();
  const st = M_STATE[j.status];
  const pt = P_TONE[j.priority];
  const who = j.tech_name || j.contractor_name;
  return (
    <Pressable disabled={!open} onPress={() => router.push({ pathname: '/maint/[id]', params: { id: String(j.id) } })}
      style={({ pressed }) => [s.card, j.overdue ? s.late : null, pressed && { opacity: 0.75 }]} accessibilityRole="button" accessibilityLabel={`${j.number} ${j.title}`}>
      <View style={s.icon}><Ionicons name={catIcon(j.category) as never} size={20} color={color.accent} /></View>
      <View style={{ flex: 1, gap: 3 }}>
        <View style={s.top}>
          <T weight="700" numberOfLines={2} style={{ flex: 1 }}>{j.title}{j.voice_file ? ' 🎤' : ''}</T>
          <T size="xs" muted>{j.number}</T>
        </View>
        <T size="sm" muted numberOfLines={1}>{t(j.category_label)}{showWhere && whereLine(j) ? ` · ${whereLine(j)}` : ''}</T>
        <View style={s.badges}>
          {showStatus && st ? <Badge label={t(st[0])} tone={st[1]} /> : null}
          {pt ? <Badge label={t(priorityLabel(j.priority))} tone={pt} /> : null}
          {j.kind === 'MANDATORY' ? <Badge label={t('Mandatory')} tone="navy" dot={false} /> : null}
          {j.overdue ? <Badge label={t('Overdue')} tone="bad" /> : null}
        </View>
        <View style={s.foot}>
          <T size="xs" color={j.overdue ? color.bad : color.ink3}>{j.due_date ? `${t('Due')} ${fmtDate(j.due_date)}` : t('No due date')}</T>
          {who ? <T size="xs" muted numberOfLines={1} style={{ flexShrink: 1 }}>· {who}</T> : null}
        </View>
      </View>
      {open ? <Ionicons name={lang === 'ar' ? 'chevron-back' : 'chevron-forward'} size={18} color={color.ink4} style={{ alignSelf: 'center' }} /> : null}
    </Pressable>
  );
}

const s = StyleSheet.create({
  card: { flexDirection: 'row', gap: space.md, padding: space.md, borderRadius: 14, backgroundColor: color.panel, borderWidth: 1, borderColor: color.line },
  late: { borderStartWidth: 3, borderStartColor: color.bad },
  icon: { width: 40, height: 40, borderRadius: radius.md, backgroundColor: color.accentSoft, alignItems: 'center', justifyContent: 'center' },
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2 },
  foot: { flexDirection: 'row', gap: 4, marginTop: 2 },
});
