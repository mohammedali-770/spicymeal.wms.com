import { router } from 'expo-router';
import { Loading, Screen, TopBar } from '@/components/ui';
import { CashierLogin, LinkTill, OpenShift } from '@/components/pos/PosParts';
import { Sell } from '@/components/pos/Sell';
import { usePosTill } from '@/lib/pos';
import { useSession } from '@/lib/session';

// The branch POS on the iPad: link the iPad to a till once, then each cashier signs in with their PIN,
// opens a shift and sells. Sales are kept on the iPad and sent to the WMS when it is online.
export default function PosTillScreen() {
  const { t } = useSession();
  const till = usePosTill();
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

  const body = () => {
    if (till.phase === 'loading') return <Loading />;
    if (till.phase === 'unlinked') return <LinkTill till={till} />;
    if (!till.cashier) return <CashierLogin till={till} />;
    if (!till.shift) return <OpenShift till={till} />;
    return <Sell till={till} />;
  };

  return (
    <Screen>
      <TopBar title={t('POS till')} icon="cash" onBack={back} />
      {body()}
    </Screen>
  );
}
