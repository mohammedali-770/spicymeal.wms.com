import { router, Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { BackHandler, View } from 'react-native';
import { Button, Loading, Screen, T, TopBar, ui } from '@/components/ui';
import { CashierLogin, LinkTill, OpenShift } from '@/components/pos/PosParts';
import { PrintHost } from '@/components/pos/PrintHost';
import { Sell, Sheet } from '@/components/pos/Sell';
import { usePrinting } from '@/lib/print';
import { usePosTill } from '@/lib/pos';
import { useSession } from '@/lib/session';

// The branch POS on the iPad: link the iPad to a till once, then each cashier signs in with their PIN,
// opens a shift and sells. Sales are kept on the iPad and sent to the WMS when it is online.
// The till has no back arrow: leaving it is an Exit that asks first, so a tap by mistake does not close the till.
export default function PosTillScreen() {
  const { t } = useSession();
  const till = usePosTill();
  const printing = usePrinting(till);
  const [asking, setAsking] = useState(false);
  // the swipe back (iPad) and the back button (Android) ask too
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { setAsking(true); return true; });
    return () => sub.remove();
  }, []);
  const leave = () => { setAsking(false); till.signOut(); if (router.canGoBack()) router.back(); else router.replace('/'); };

  const body = () => {
    if (till.phase === 'loading') return <Loading />;
    if (till.phase === 'unlinked') return <LinkTill till={till} />;
    if (!till.cashier) return <CashierLogin till={till} />;
    if (!till.shift) return <OpenShift till={till} />;
    return <Sell till={till} printing={printing} />;
  };

  return (
    <Screen>
      <Stack.Screen options={{ gestureEnabled: false }} />
      <TopBar title={t('POS till')} icon="cash" exit={{ label: t('Exit'), onPress: () => setAsking(true) }} />
      {body()}
      {/* slips keep printing while cashiers change */}
      <PrintHost printing={printing} />
      <Sheet visible={asking} onClose={() => setAsking(false)} title={t('Leave the POS till?')}>
        <T muted>{t('The cashier is signed out. Sales waiting to be sent stay on this iPad and are sent when the till is opened again.')}</T>
        <View style={[ui.row, { gap: 12 }]}>
          <View style={ui.grow}><Button kind="plain" label={t('Stay')} onPress={() => setAsking(false)} /></View>
          <View style={ui.grow}><Button icon="log-out" label={t('Exit')} onPress={leave} /></View>
        </View>
      </Sheet>
    </Screen>
  );
}
