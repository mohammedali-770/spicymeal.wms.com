// The signature pad (the website's sgPadDialog): a sheet with a white canvas to sign on with a finger, Clear, and
// "Use this signature". The drawing is a transparent PNG cropped to the strokes. With `keep`, the person can also
// save it as their signature for next time; with `forceKeep` it is always saved (the "My signature" screen).
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRef, useState } from 'react';
import { Alert, Modal, Pressable, StyleSheet, Switch, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ScriptWebView, type WebViewHandle, type WebViewMessageEvent } from '@/components/ScriptWebView';
import { Button, T } from '@/components/ui';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { padHtml } from '@/lib/sign-view';
import { color, space } from '@/lib/theme';

export function SignPad({ open, forceKeep, onClose, onDone }: { open: boolean; forceKeep?: boolean; onClose: () => void; onDone: (image: string, kept: boolean) => void }) {
  const { t, lang } = useSession();
  const insets = useSafeAreaInsets();
  const web = useRef<WebViewHandle>(null);
  const [strokes, setStrokes] = useState(0);
  const [keep, setKeep] = useState(true);
  const [busy, setBusy] = useState(false);
  const run = (js: string) => web.current?.injectJavaScript(`${js}; true;`);

  const onMessage = async (e: WebViewMessageEvent) => {
    let m: { type: string; n?: number; image?: string | null };
    try { m = JSON.parse(e.nativeEvent.data) as typeof m; } catch { return; }
    if (m.type === 'strokes') setStrokes(m.n ?? 0);
    if (m.type === 'png') {
      if (!m.image) { setBusy(false); Alert.alert(t('Draw your signature first')); return; }
      try {
        const kept = forceKeep || keep;
        if (kept) await api('PUT', '/api/sign/me/signature', { image: m.image });
        onDone(m.image, kept);
      } catch (err) { Alert.alert(t('Not saved'), t((err as Error).message)); } finally { setBusy(false); }
    }
  };

  return (
    <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: color.bg }}>
        <View style={s.head}>
          <T size="lg" weight="700" style={{ flex: 1 }}>{t('Draw your signature')}</T>
          <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel={t('Close')}><Ionicons name="close" size={24} color={color.ink2} /></Pressable>
        </View>
        <View style={{ padding: space.lg, gap: space.md, flex: 1 }}>
          <T muted>{t('Sign above the line with your finger. Turn the phone sideways for more room.')}</T>
          <View style={s.pad}>
            <ScriptWebView ref={web} source={{ html: padHtml(lang) }} originWhitelist={['about:*', 'data:*']} onMessage={(e) => { void onMessage(e); }} scrollEnabled={false} bounces={false}
              javaScriptEnabled domStorageEnabled={false} allowFileAccess={false} incognito style={{ flex: 1, backgroundColor: '#fff' }} />
          </View>
          {!forceKeep ? (
            <View style={s.row}>
              <T style={{ flex: 1 }}>{t('Save as my signature for next time')}</T>
              <Switch value={keep} onValueChange={setKeep} trackColor={{ true: color.accent }} />
            </View>
          ) : null}
          <View style={[s.row, { paddingBottom: insets.bottom }]}>
            <Button kind="plain" label={t('Clear')} icon="refresh" onPress={() => { run('window.sgClear()'); }} disabled={!strokes} />
            <Button label={t('Use this signature')} icon="checkmark" busy={busy} disabled={!strokes} onPress={() => { setBusy(true); run('window.sgPng()'); }} style={{ flex: 1 }} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingTop: space.lg, paddingBottom: space.sm },
  pad: { height: 220, borderRadius: 14, overflow: 'hidden', borderWidth: 1, borderColor: color.line2, backgroundColor: '#fff' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
});
