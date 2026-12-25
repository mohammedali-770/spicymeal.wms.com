// The Fix First list at the top of My Day, for the administrator and the CFO: what needs action, the most urgent first.
// Each line opens the screen where the work is done, and is gone from here when it is done there.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { openScreen } from '@/components/Launcher';
import { Badge, Card, T, ui } from '@/components/ui';
import { api } from '@/lib/api';
import { isHidden } from '@/lib/apps';
import { FF_LEVEL, FF_TITLE, FF_TOP, ffDetail, ffLines, type FfList } from '@/lib/fixfirst-core';
import { fmtDate } from '@/lib/format';
import { sar } from '@/lib/me-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export function FixFirst() {
  const { t, lang, user } = useSession();
  const [all, setAll] = useState(false);
  const q = useQuery({ queryKey: ['fix-first'], queryFn: () => api<FfList>('GET', '/api/fix-first') });
  const { refetch } = q;
  useFocusEffect(useCallback(() => { void refetch(); }, [refetch]));   // back from the screen where it was fixed
  const hidden = (h: string) => isHidden(user, h), lines = ffLines(q.data?.lines ?? [], hidden), failed = ffLines(q.data?.failed ?? [], hidden);
  const shown = all ? lines : lines.slice(0, FF_TOP);
  return (
    <Card title={t('Fix First')}>
      {q.isError && !q.data ? (
        <Pressable onPress={() => { void refetch(); }} accessibilityRole="button" style={s.again}>
          <T muted>{t('The list could not be read.')}</T><T weight="600" color={color.accent}>{t('Try again')}</T>
        </Pressable>
      ) : !q.data ? <T muted>{t('Looking for what needs you…')}</T> : !lines.length ? <T muted>{t(failed.length ? 'Nothing else needs you now.' : 'Nothing needs you now.')}</T> : null}
      {shown.map((l, i) => {
        const [label, tone] = FF_LEVEL[l.level], detail = ffDetail(l, lang, t, fmtDate);
        return (
          <Pressable key={l.key} onPress={() => openScreen(l.href, user?.role)} accessibilityRole="button" style={({ pressed }) => [s.row, i === shown.length - 1 && s.last, pressed && { opacity: 0.7 }]}>
            <View style={[ui.grow, { gap: 3 }]}>
              <View style={s.head}><Badge label={t(label)} tone={tone} /><View style={ui.grow} />
                {l.amount_h ? <T size="xs" muted>SAR {sar(l.amount_h)}</T> : null}<T weight="700">{l.n}</T></View>
              <T weight="600">{t(FF_TITLE[l.key] ?? l.key)}</T>
              {detail ? <T size="xs" muted>{detail}</T> : null}
            </View>
            <Ionicons name={lang === 'ar' ? 'chevron-back' : 'chevron-forward'} size={18} color={color.ink3} />
          </Pressable>
        );
      })}
      {failed.length ? <T size="xs" muted>{t('Could not be checked now:')} {failed.map((k) => t(FF_TITLE[k.key] ?? k.key)).join(' · ')}</T> : null}
      {q.isError && q.data ? (
        <Pressable onPress={() => { void refetch(); }} accessibilityRole="button" style={s.again}>
          <T size="xs" muted>{t('Could not be refreshed just now. This is the last list.')}</T><T weight="600" color={color.accent}>{t('Try again')}</T>
        </Pressable>
      ) : null}
      {lines.length > FF_TOP ? (
        <Pressable onPress={() => setAll(!all)} accessibilityRole="button" accessibilityState={{ expanded: all }} style={({ pressed }) => [s.more, pressed && { opacity: 0.7 }]}>
          <T weight="600" color={color.accent}>{all ? t('Show only the first 5') : t('Show all {n}', { n: lines.length })}</T>
        </Pressable>
      ) : null}
    </Card>
  );
}
const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm, borderBottomWidth: 1, borderBottomColor: color.line },
  last: { borderBottomWidth: 0 },
  again: { minHeight: 44, justifyContent: 'center', gap: space.xs },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  more: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
