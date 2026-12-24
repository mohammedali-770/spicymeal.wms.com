// A code shown once, large enough to read out (the website's linking-code and cashier-PIN windows), and the row of
// buttons to switch a till or cashier off and on.
import Ionicons from '@expo/vector-icons/Ionicons';
import { Modal, Platform, StyleSheet, View } from 'react-native';
import { Button, Note, T } from '@/components/ui';
import { useSession } from '@/lib/session';
import { color, radius, space } from '@/lib/theme';

export function BigCode({ shown, onClose }: { shown: { title: string; who?: string; code: string; note: string; until?: string } | null; onClose: () => void }) {
  const { t } = useSession();
  if (!shown) return null;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={s.back}>
        <View style={s.box}>
          <View style={s.head}>
            <Ionicons name="key-outline" size={22} color={color.accent} />
            <T size="lg" weight="700" style={{ flex: 1 }}>{shown.title}</T>
          </View>
          {shown.who ? <T weight="600">{shown.who}</T> : null}
          <View style={s.pair}><T size="xxxl" weight="700" style={s.code}>{shown.code}</T></View>
          <Note tone="warn">{shown.note}</Note>
          {shown.until ? <T size="sm" muted>{shown.until}</T> : null}
          <Button label={t('Close')} onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  back: { flex: 1, backgroundColor: 'rgba(20,12,6,0.55)', justifyContent: 'center', padding: space.lg },
  box: { backgroundColor: color.panel, borderRadius: radius.lg, padding: space.xl, gap: space.md, maxWidth: 460, width: '100%', alignSelf: 'center' },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  pair: { alignItems: 'center', padding: space.lg, borderRadius: radius.md, backgroundColor: color.sunk },
  code: { fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }), letterSpacing: 8, writingDirection: 'ltr' },
});
