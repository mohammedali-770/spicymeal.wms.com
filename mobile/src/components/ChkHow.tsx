// How a checklist line is done right (the website's "Show me how"): a picture, a video and short steps.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useEventListener } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Note, T } from '@/components/ui';
import { authSource } from '@/lib/api';
import { chkVideoFile } from '@/lib/chk-video';
import { chkLine, hasHow, howPicture, howSteps, type GuideVideo, type RunItem } from '@/lib/checklists-core';
import { useSession } from '@/lib/session';
import { color, radius, space, TAP } from '@/lib/theme';

/** The line's button with its small picture; nothing when the line has no explanation. */
export function ChkHowButton({ item, onPress }: { item: RunItem; onPress: () => void }) {
  const { t, lang } = useSession();
  if (!hasHow(item)) return null;
  const pic = howPicture(item);
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${t('Show me how')}: ${chkLine(item, lang)}`} style={({ pressed }) => [s.btn, pressed && { backgroundColor: color.sunk }]}>
      {pic ? <Image source={authSource(pic)} style={s.thumb} resizeMode="cover" /> : null}
      {item.guide_video ? <Ionicons name="play-circle" size={20} color={color.accent} /> : null}
      <T size="sm" weight="600" color={color.accent}>{t('Show me how')}</T>
    </Pressable>
  );
}

export function ChkHowSheet({ item: open, onClose }: { item: RunItem | null; onClose: () => void }) {
  const [item, setItem] = useState(open); // the last one stays while the sheet slides away
  if (open && open !== item) setItem(open);
  const { t, lang } = useSession();
  const insets = useSafeAreaInsets();
  const pic = item ? howPicture(item) : null;
  const steps = item ? howSteps(item, lang) : [];
  return (
    <Modal visible={!!open} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={[s.sheet, { paddingBottom: insets.bottom }]}>
        <View style={s.head}>
          <T size="lg" weight="700" style={{ flex: 1 }}>{item ? chkLine(item, lang) : ''}</T>
          <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel={t('Close')}><Ionicons name="close" size={24} color={color.ink2} /></Pressable>
        </View>
        {item ? (
          <ScrollView contentContainerStyle={s.body}>
            {pic ? <Image source={authSource(pic)} style={[s.pic, item.guide_photo_id ? s.own : null]} resizeMode="contain" accessibilityLabel={item.guide_photo_id ? t('Photo') : t('Left: the wrong way. Right: the right way.')} /> : null}
            {item.guide_video && open ? <GuideVideoBox key={item.guide_video.id} video={item.guide_video} /> : null}
            {steps.map((x, n) => (
              <View key={n} style={s.step}>
                <View style={s.num}><T size="sm" weight="700" color={color.accent}>{String(n + 1)}</T></View>
                <T style={{ flex: 1 }}>{x}</T>
              </View>
            ))}
          </ScrollView>
        ) : null}
      </View>
    </Modal>
  );
}

function GuideVideoBox({ video }: { video: GuideVideo }) {
  const { t } = useSession();
  const [uri, setUri] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let here = true;
    chkVideoFile(video).then((u) => { if (here) setUri(u); }, (e: Error) => { if (here) setError(e.message); });
    return () => { here = false; };
  }, [video]);
  if (error) return <Note tone="bad">{t(error)}</Note>;
  return uri ? <Player uri={uri} onError={() => setError('This video cannot be played here')} />
    : <View style={[s.video, s.wait]}><ActivityIndicator color={color.accent} /><T size="sm" muted>{t('Loading the video…')}</T></View>;
}
function Player({ uri, onError }: { uri: string; onError: () => void }) {
  const player = useVideoPlayer(uri);
  useEventListener(player, 'statusChange', ({ status }) => { if (status === 'error') onError(); });
  return <VideoView player={player} style={s.video} contentFit="contain" nativeControls />;
}

const s = StyleSheet.create({
  btn: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: space.sm, minHeight: TAP, paddingEnd: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: color.line2, backgroundColor: color.panel, overflow: 'hidden' },
  thumb: { width: 88, height: TAP },
  sheet: { flex: 1, backgroundColor: color.bg },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderBottomWidth: 1, borderBottomColor: color.line },
  body: { padding: space.lg, paddingBottom: space.xl, gap: space.md },
  pic: { width: '100%', aspectRatio: 960 / 470, borderRadius: radius.md },
  own: { aspectRatio: 1 }, // the office's own photo is often upright
  video: { width: '100%', aspectRatio: 16 / 9, borderRadius: radius.md, backgroundColor: color.sunk },
  wait: { alignItems: 'center', justifyContent: 'center', gap: space.sm },
  step: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  num: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: color.panel },
});
