// Administration pieces: the one-time temporary password sheet (the website's showTempPassword).
import Ionicons from '@expo/vector-icons/Ionicons';
import { Modal, Platform, Share, StyleSheet, View } from 'react-native';
import { Button, Note, T } from '@/components/ui';
import type { TempLogin } from '@/lib/admin-core';
import { useSession } from '@/lib/session';
import { color, radius, space } from '@/lib/theme';

// Shows a username and its temporary password once, large enough to read out, with a button to share them.
export function TempPassword({ title, login, onClose }: { title: string; login: TempLogin | null; onClose: () => void }) {
  const { t } = useSession();
  if (!login) return null;
  const share = () => { void Share.share({ message: `${t('Username')}: ${login.username}\n${t('Temporary password')}: ${login.temp_password}` }); };
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={s.back}>
        <View style={s.box}>
          <View style={s.head}>
            <Ionicons name="key-outline" size={22} color={color.accent} />
            <T size="lg" weight="700" style={{ flex: 1 }}>{title}</T>
          </View>
          <T muted>{t('Give these to the person. They will choose their own password when they first sign in.')}</T>
          <View style={s.pair}>
            <T size="sm" muted>{t('Username')}</T>
            <T size="xl" weight="700" style={s.code}>{login.username}</T>
          </View>
          <View style={s.pair}>
            <T size="sm" muted>{t('Temporary password')}</T>
            <T size="xl" weight="700" style={s.code}>{login.temp_password}</T>
          </View>
          <Note tone="warn">{t('This password is shown only now. If it is lost, use "Reset password".')}</Note>
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <Button kind="plain" icon="share-outline" label={t('Share the login')} onPress={share} style={{ flex: 1 }} />
            <Button label={t('Close')} onPress={onClose} style={{ flex: 1 }} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  back: { flex: 1, backgroundColor: 'rgba(20,12,6,0.55)', justifyContent: 'center', padding: space.lg },
  box: { backgroundColor: color.panel, borderRadius: radius.lg, padding: space.xl, gap: space.md, maxWidth: 460, width: '100%', alignSelf: 'center' },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  pair: { gap: 2, padding: space.md, borderRadius: radius.md, backgroundColor: color.sunk },
  code: { fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }), letterSpacing: 0.5, writingDirection: 'ltr', textAlign: 'left' },
});
