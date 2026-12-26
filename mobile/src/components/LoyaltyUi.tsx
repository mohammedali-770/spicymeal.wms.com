// Pieces of the Loyalty Cards screens: the row of stamps, the QR code of a customer's card, and the camera that reads one.
import Ionicons from '@expo/vector-icons/Ionicons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Print from 'expo-print';
import { useRef, useState } from 'react';
import { Alert, Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, T } from '@/components/ui';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { posterHtml, runs, type Poster } from '@/lib/stamps-core';
import { color, radius, space } from '@/lib/theme';

export function StampRow({ n, need }: { n: number; need: number }) {
  return (
    <View style={s.stamps} accessible accessibilityLabel={`${n} / ${need}`}>
      {Array.from({ length: need }, (_, i) => (
        <View key={i} style={[s.stamp, i < n && s.on]}>{i < n ? <Ionicons name="star" size={18} color={color.gold} /> : <T size="xs" muted>{i + 1}</T>}</View>
      ))}
    </View>
  );
}

// The code is drawn from plain squares, so it is sharp on every phone.
function QrCode({ rows, size }: { rows: string[]; size: number }) {
  const cell = Math.floor(size / (rows.length + 8)), side = cell * rows.length;
  return (
    <View style={{ backgroundColor: '#fff', padding: cell * 4, borderRadius: radius.md, direction: 'ltr' }} accessible accessibilityRole="image" accessibilityLabel="QR">
      <View style={{ width: side, height: side }}>
        {rows.map((r, y) => runs(r).map(([x, w]) => <View key={`${y}-${x}`} style={{ position: 'absolute', left: x * cell, top: y * cell, width: w * cell, height: cell, backgroundColor: '#000' }} />))}
      </View>
    </View>
  );
}

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const { t } = useSession();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={[s.sheet, { paddingTop: Math.max(insets.top, space.lg), paddingBottom: insets.bottom + space.lg }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <T size="lg" weight="700" style={{ flex: 1 }}>{title}</T>
          <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel={t('Close')}><Ionicons name="close" size={24} color={color.ink2} /></Pressable>
        </View>
        {children}
      </View>
    </Modal>
  );
}

export function QrSheet({ qr, onClose }: { qr: { rows: string[]; note: string } | null; onClose: () => void }) {
  const { t } = useSession();
  if (!qr) return null;
  return (
    <Sheet title={t('The customer’s card')} onClose={onClose}>
      <View style={{ alignItems: 'center', gap: space.lg, paddingTop: space.lg }}>
        <QrCode rows={qr.rows} size={300} />
        <T style={{ textAlign: 'center' }}>{t(qr.note)}</T>
      </View>
    </Sheet>
  );
}

export function ScanCard({ onCode }: { onCode: (code: string) => void }) {
  const { t } = useSession();
  const [open, setOpen] = useState(false);
  const [perm, ask] = useCameraPermissions();
  const done = useRef(false);
  const read = (code: string) => { if (done.current || !code.trim()) return; done.current = true; setOpen(false); onCode(code.trim()); };
  return (
    <>
      <Button kind="plain" icon="qr-code" label={t('Scan the card')} onPress={() => { done.current = false; setOpen(true); if (perm && !perm.granted && perm.canAskAgain) void ask(); }} />
      {open ? (
        <Sheet title={t('Scan the card')} onClose={() => setOpen(false)}>
          <View style={s.cam}>
            {perm?.granted ? <CameraView style={{ flex: 1 }} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={(r) => read(r.data)} /> : (
              <View style={s.noCam}>
                <Ionicons name="camera-outline" size={40} color={color.ink3} />
                <T muted style={{ textAlign: 'center' }}>{t('Allow the camera to scan the customer’s card.')}</T>
                <Button small label={t('Allow camera')} onPress={() => { void ask(); }} />
              </View>
            )}
          </View>
          <T size="sm" muted>{t('Point the camera at the code on the customer’s phone. Without it, close this and type the mobile number.')}</T>
        </Sheet>
      ) : null}
    </>
  );
}

/** Prints the sheet for the counter. */
export async function printPoster(path: string, t: (p: string) => string) {
  try { await Print.printAsync({ html: posterHtml(await api<Poster>('GET', path)) }); } catch (e) { Alert.alert(t('Not printed'), e instanceof Error ? t(e.message) : String(e)); }
}

const s = StyleSheet.create({
  stamps: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  stamp: { width: 38, height: 38, borderRadius: 19, borderWidth: 1, borderStyle: 'dashed', borderColor: color.line2, alignItems: 'center', justifyContent: 'center' },
  on: { borderStyle: 'solid', borderColor: color.gold400, backgroundColor: color.goldTint },
  sheet: { flex: 1, backgroundColor: color.bg, padding: space.lg, gap: space.md },
  cam: { height: 320, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: color.chip },
  noCam: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.sm, padding: space.lg },
});
