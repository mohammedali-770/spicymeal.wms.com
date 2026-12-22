// Shared pieces of the factory screens: the links between them (by role) and a batch's lines (used / produced).
import { router } from 'expo-router';
import { View } from 'react-native';
import { os } from '@/components/OrdersUi';
import { Button, T } from '@/components/ui';
import { isFactoryMgr, kg } from '@/lib/prod-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

type Icon = React.ComponentProps<typeof Button>['icon'];
export function ProdNav({ except }: { except: string }) {
  const { t, user } = useSession();
  const fac = isFactoryMgr(user), fin = user?.role === 'ACCOUNTANT' || user?.role === 'CFO';
  const all: [string, string, Icon, boolean][] = [
    ['/prod', 'Production', 'cut-outline', fac], ['/prod/plan', 'Production Plan', 'calendar-outline', fac],
    ['/prod/yield', 'Factory Yield', 'stats-chart-outline', fin], ['/prod/recipes', 'Recipes', 'list-outline', true], ['/prod/yield-check', 'Yield Check', 'checkmark-done-outline', true],
  ];
  return <View style={[os.row, { flexWrap: 'wrap' }]}>{all.filter(([h, , , ok]) => ok && h !== except).map(([h, l, i]) => <Button key={h} small kind="plain" icon={i} label={t(l)} onPress={() => router.push(h as never)} />)}</View>;
}

// one line of a batch: "Whole chicken −40 · 52.5 kg"
export function BatchLine({ name, qty, sign, weightG }: { name: string; qty: number; sign: 1 | -1 | 0; weightG?: number | null }) {
  return (
    <View style={[os.row, { gap: 6 }]}>
      <T size="sm" style={{ flex: 1 }} numberOfLines={2}>{name}</T>
      <T size="sm" weight="700" color={sign < 0 ? color.bad : sign > 0 ? color.ok : color.ink}>{`${sign < 0 ? '−' : sign > 0 ? '+' : ''}${qty}`}</T>
      {weightG ? <T size="xs" muted>{`${kg(weightG)} kg`}</T> : null}
    </View>
  );
}
