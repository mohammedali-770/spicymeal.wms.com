// The website's overview tiles for the phone: a number or an amount, what it counts, red when it needs someone.
// A tile with a screen opens it (natively when the app has it, else the website).
import { Pressable, StyleSheet, View } from 'react-native';
import { T } from '@/components/ui';
import type { Tile } from '@/lib/office-core';
import { useSession } from '@/lib/session';
import { color, radius, shadow, space } from '@/lib/theme';

export function Tiles({ tiles, onOpen }: { tiles: Tile[]; onOpen?: (href: string) => void }) {
  const { t } = useSession();
  return (
    <View style={s.grid}>
      {tiles.map((x) => {
        const label = t(x.phrase, x.vars);
        const body = <>
          <T size={x.value.length > 7 ? 'lg' : 'xl'} weight="700" color={x.hot ? '#fff' : color.ink} numberOfLines={1}>{x.value || '—'}</T>
          <T size="xs" weight="500" color={x.hot ? 'rgba(255,255,255,0.9)' : color.ink2} numberOfLines={3}>{label}</T>
        </>;
        return x.href && onOpen ? (
          <Pressable key={x.key} onPress={() => onOpen(x.href)} accessibilityRole="button" accessibilityLabel={`${label}: ${x.value}`}
            style={({ pressed }) => [s.tile, x.hot && s.hot, pressed && { transform: [{ scale: 0.98 }] }]}>{body}</Pressable>
        ) : <View key={x.key} style={[s.tile, x.hot && s.hot]} accessible accessibilityLabel={`${label}: ${x.value}`}>{body}</View>;
      })}
    </View>
  );
}

const s = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tile: { flexGrow: 1, flexBasis: '45%', minHeight: 84, backgroundColor: '#fff', borderRadius: radius.lg, padding: space.md, gap: 2, borderWidth: 1, borderColor: color.line, ...shadow.card },
  hot: { backgroundColor: color.accent, borderColor: color.accent },
});
