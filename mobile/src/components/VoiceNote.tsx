// A voice note on a maintenance request: say the problem instead of typing it (staff who cannot type Arabic or
// English), and play it back on the job. The same as the website's voiceRecorder and playVoice (maintenance.js).
// Recorded as AAC in an .m4a file (iPhone and Android alike), one channel at 32 kbps: 2 minutes is about 0.5 MB.
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus, useAudioRecorder, useAudioRecorderState, type RecordingOptions } from 'expo-audio';
import { File } from 'expo-file-system';
import { useEffect, useRef, useState } from 'react';
import { Alert, View } from 'react-native';
import { Badge, Button, T } from '@/components/ui';
import { authSource } from '@/lib/api';
import { mmss, VOICE_MAX_S } from '@/lib/maint-reg-core';
import { useSession } from '@/lib/session';

const VOICE: RecordingOptions = { ...RecordingPresets.HIGH_QUALITY, numberOfChannels: 1, sampleRate: 22050, bitRate: 32000 };
export interface Voice { voice: string; voice_seconds: number }

/** The Record button, then the recording with Play and Delete. `onChange` gets the note (base64 data URL) or null. */
export function VoiceRecorder({ onChange }: { onChange: (v: Voice | null) => void }) {
  const { t } = useSession();
  const rec = useAudioRecorder(VOICE);
  const st = useAudioRecorderState(rec, 250);
  const [uri, setUri] = useState<string | null>(null);
  const [secs, setSecs] = useState(0);
  const stopping = useRef(false);

  const start = async () => {
    const p = await requestRecordingPermissionsAsync();
    if (!p.granted) { Alert.alert(t('Allow the microphone to record a voice note')); return; }
    await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true });
    await rec.prepareToRecordAsync();
    rec.record();
  };
  const stop = async () => {
    if (stopping.current) return;
    stopping.current = true;
    try {
      const s = Math.max(1, Math.round((st.durationMillis || 0) / 1000));
      await rec.stop();
      await setAudioModeAsync({ allowsRecording: false });
      const u = rec.uri;
      if (!u) return;
      const b64 = await new File(u).base64();
      setUri(u); setSecs(s);
      onChange({ voice: `data:audio/mp4;base64,${b64}`, voice_seconds: s });
    } finally { stopping.current = false; }
  };
  // stops by itself at 2 minutes
  useEffect(() => { if (st.isRecording && st.durationMillis >= VOICE_MAX_S * 1000) void stop(); }, [st.durationMillis]); // eslint-disable-line react-hooks/exhaustive-deps
  const drop = () => { setUri(null); setSecs(0); onChange(null); };

  if (st.isRecording) {
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <Button small icon="stop" label={t('Stop')} onPress={() => { void stop(); }} />
        <Badge label={mmss((st.durationMillis || 0) / 1000)} tone="bad" />
        <T muted size="sm">{t('Recording… speak now')}</T>
      </View>
    );
  }
  if (uri) {
    return (
      <View style={{ gap: 8 }}>
        <VoicePlay source={uri} seconds={secs} />
        <Button small kind="plain" icon="trash" label={t('Delete and record again')} onPress={drop} />
      </View>
    );
  }
  return (
    <View style={{ gap: 6 }}>
      <Button icon="mic" label={t('Record a voice note')} onPress={() => { void start().catch((e: Error) => Alert.alert(t(e.message))); }} />
      <T muted size="sm">{t('Up to 2 minutes, in any language')}</T>
    </View>
  );
}

/** Play and pause, with the length. */
function VoicePlay({ source, seconds }: { source: Parameters<typeof useAudioPlayer>[0]; seconds?: number | null }) {
  const { t } = useSession();
  const player = useAudioPlayer(source);
  const ps = useAudioPlayerStatus(player);
  const toggle = () => {
    if (ps.playing) { player.pause(); return; }
    void setAudioModeAsync({ playsInSilentMode: true });
    if (ps.didJustFinish || (ps.duration > 0 && ps.currentTime >= ps.duration - 0.2)) void player.seekTo(0);
    player.play();
  };
  const total = seconds || (ps.duration > 0 && Number.isFinite(ps.duration) ? ps.duration : 0);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <Button small icon={ps.playing ? 'pause' : 'play'} label={t(ps.playing ? 'Pause' : 'Play')} onPress={toggle} />
      <T muted>{mmss(ps.currentTime || 0)}{total ? ` / ${mmss(total)}` : ''}</T>
    </View>
  );
}

/** A job's voice note, played from the server (signed in with the app's token). */
export function JobVoice({ jobId, seconds }: { jobId: number; seconds?: number | null }) {
  return <VoicePlay source={authSource(`/api/maint/jobs/${jobId}/voice`)} seconds={seconds} />;
}
