// Shared pieces of the native bank screens.
import { router } from 'expo-router';
import { View } from 'react-native';
import { os } from '@/components/OrdersUi';
import { Button } from '@/components/ui';
import { useSession } from '@/lib/session';

// The links between the bank screens, as the website's buttons above each page.
export function BankNav({ except }: { except: string }) {
  const { t } = useSession();
  const all: [string, string, React.ComponentProps<typeof Button>['icon']][] = [['/bank', 'Bank lines', 'list'], ['/bank/reconcile', 'Reconciliation', 'checkmark-done'], ['/bank/imports', 'Import history', 'time-outline'], ['/bank/accounts', 'Bank accounts', 'business-outline']];
  return (
    <View style={[os.row, { flexWrap: 'wrap' }]}>
      {all.filter(([h]) => h !== except).map(([h, l, i]) => <Button key={h} small kind="plain" icon={i} label={t(l)} onPress={() => router.push(h as never)} />)}
    </View>
  );
}

