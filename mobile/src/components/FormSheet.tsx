// The website's formModal as a sheet: a title, a short note, a few fields, and one button that saves.
// Field kinds: text, email, long (several lines), number, decimal, date, time, choose (a list) and file (photo or PDF).
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { ActionSheetIOS, Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Choose, type ChoiceOption } from '@/components/Choose';
import { DateTimeField } from '@/components/DateTimeField';
import { Button, Field, T } from '@/components/ui';
import { fmtDate } from '@/lib/format';
import { fileProblem } from '@/lib/me-core';
import { pickDocument, pickPhoto, type Picked } from '@/lib/pick-file';
import { useSession } from '@/lib/session';
import { color, font, radius, space, text } from '@/lib/theme';

export interface SheetField {
  name: string; label: string; kind?: 'text' | 'long' | 'number' | 'decimal' | 'date' | 'time' | 'choose' | 'file' | 'email';
  required?: boolean; value?: string; placeholder?: string; options?: ChoiceOption[]; min?: string; max?: number; // max: longest text (long fields default to 2,000)
}
export interface SheetSpec {
  title: string; ok: string; intro?: string; danger?: boolean; fields: SheetField[];
  save: (v: Record<string, string>, files: Record<string, Picked>) => Promise<string | void>; // a returned string is shown after saving (a warning)
  done: string;
  change?: (name: string, value: string, v: Record<string, string>) => Record<string, string>; // other fields that follow this one
}

// Thrown by save() to keep the sheet open without a message.
export const STAY = 'form-sheet:stay';

export function FormSheet({ spec, onClose, onDone }: { spec: SheetSpec | null; onClose: () => void; onDone: (msg: string, warning?: string) => void }) {
  const { t, lang } = useSession();
  const insets = useSafeAreaInsets();
  const [v, setV] = useState<Record<string, string>>({});
  const [files, setFiles] = useState<Record<string, Picked>>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setV(Object.fromEntries((spec?.fields ?? []).filter((f) => f.value != null).map((f) => [f.name, f.value!])));
    setFiles({});
  }, [spec]);
  if (!spec) return null;
  const set = (k: string) => (x: string) => setV((o) => ({ ...o, [k]: x, ...spec.change?.(k, x, o) }));
  const ok = spec.fields.every((f) => !f.required || (f.kind === 'file' ? !!files[f.name] : (v[f.name] ?? '').trim()));

  const attach = (name: string) => {
    const run = async (how: 'camera' | 'photos' | 'file') => {
      try {
        const p = how === 'file' ? await pickDocument() : await pickPhoto(how === 'camera');
        if (!p) return;
        const bad = fileProblem(p.data);
        if (bad) { Alert.alert(t(bad)); return; }
        setFiles((o) => ({ ...o, [name]: p }));
      } catch (e) { Alert.alert(t((e as Error).message)); }
    };
    const opts = [t('Take a photo'), t('Choose a photo'), t('Choose a file (PDF)')];
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions({ options: [...opts, t('Cancel')], cancelButtonIndex: 3 }, (i) => { if (i < 3) void run((['camera', 'photos', 'file'] as const)[i]); });
    } else if (Platform.OS === 'web') {
      void run('file');
    } else {
      Alert.alert(t('Add a document'), '', [
        { text: opts[0], onPress: () => { void run('camera'); } }, { text: opts[1], onPress: () => { void run('photos'); } }, { text: opts[2], onPress: () => { void run('file'); } },
        { text: t('Cancel'), style: 'cancel' },
      ]);
    }
  };

  const go = async () => {
    setBusy(true);
    try {
      const warning = await spec.save(v, files);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      onDone(spec.done, warning || undefined);
    } catch (e) {
      // STAY: the person stepped back from a last check; the sheet stays open with what they typed
      if ((e as Error).message !== STAY) Alert.alert(t('Not sent'), t((e as Error).message));
    } finally { setBusy(false); }
  };

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1, backgroundColor: color.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={s.head}>
          <T size="lg" weight="700" style={{ flex: 1 }}>{spec.title}</T>
          <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel={t('Close')}><Ionicons name="close" size={24} color={color.ink2} /></Pressable>
        </View>
        <ScrollView contentContainerStyle={[s.wrap, { paddingBottom: insets.bottom + 40 }]} keyboardShouldPersistTaps="handled">
          {/* a line each, so a Latin name in the first one does not turn the Arabic below it */}
          {spec.intro ? <View>{spec.intro.split('\n').map((x, i) => <T key={i} muted>{x}</T>)}</View> : null}
          {spec.fields.map((f) => {
            const label = <T size="sm" weight="500" color={color.ink2}>{f.label}{f.required ? <T color={color.accent}> *</T> : null}</T>;
            if (f.kind === 'date' || f.kind === 'time') {
              return (
                <View key={f.name} style={{ gap: 6 }}>
                  <T size="sm" weight="500" color={color.ink2}>{f.label}{f.required ? <T color={color.accent}> *</T> : null}{f.kind === 'date' && v[f.name] ? ` · ${fmtDate(v[f.name])}` : f.kind === 'time' && v[f.name] ? ` · ${v[f.name]}` : ''}</T>
                  <View style={s.row}>
                    <DateTimeField mode={f.kind} value={v[f.name] || (f.kind === 'date' ? (f.min ?? '') : '')} min={f.min} onChange={set(f.name)} label={f.label} />
                    {v[f.name] && !f.required ? <Button small kind="plain" label={t('Clear')} onPress={() => set(f.name)('')} /> : null}
                  </View>
                </View>
              );
            }
            if (f.kind === 'choose') return <Choose key={f.name} label={f.label} required={f.required} value={v[f.name] ?? ''} onChange={set(f.name)} options={f.options ?? []} placeholder={f.placeholder} />;
            if (f.kind === 'long') {
              return (
                <View key={f.name} style={{ gap: 6 }}>
                  {label}
                  <TextInput value={v[f.name] ?? ''} onChangeText={set(f.name)} multiline maxLength={f.max ?? 2000} placeholder={f.placeholder} placeholderTextColor={color.ink4}
                    style={[s.body, { fontFamily: font(lang), textAlign: lang === 'ar' ? 'right' : 'left' }]} accessibilityLabel={f.label} />
                </View>
              );
            }
            if (f.kind === 'file') {
              const p = files[f.name];
              return (
                <View key={f.name} style={{ gap: 6 }}>
                  {label}
                  <Pressable onPress={() => attach(f.name)} style={({ pressed }) => [s.file, p && s.fileOn, pressed && { opacity: 0.8 }]} accessibilityRole="button" accessibilityLabel={f.label}>
                    <Ionicons name={p ? 'document-attach' : 'attach'} size={20} color={p ? color.ok : color.accent} />
                    <T weight="600" numberOfLines={1} style={{ flex: 1 }} color={p ? color.ok : color.accent}>{p ? p.name : t('Add a photo or PDF')}</T>
                    {p ? <Pressable onPress={() => setFiles((o) => { const n = { ...o }; delete n[f.name]; return n; })} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('Remove')}><Ionicons name="close-circle" size={20} color={color.ink3} /></Pressable> : null}
                  </Pressable>
                </View>
              );
            }
            return (
              <Field key={f.name} label={f.label} required={f.required} value={v[f.name] ?? ''} onChangeText={set(f.name)} placeholder={f.placeholder} maxLength={f.max}
                inputMode={f.kind === 'number' ? 'numeric' : f.kind === 'decimal' ? 'decimal' : f.kind === 'email' ? 'email' : undefined}
                {...(f.kind === 'email' ? { autoCapitalize: 'none' as const, autoCorrect: false } : {})} />
            );
          })}
          <Button label={spec.ok} onPress={go} busy={busy} disabled={!ok} kind={spec.danger ? 'dark' : 'primary'} />
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const s = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', padding: space.lg, borderBottomWidth: 1, borderBottomColor: color.line },
  wrap: { padding: space.lg, gap: space.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  body: { minHeight: 96, borderWidth: 1, borderColor: color.line2, borderRadius: radius.md, padding: 12, backgroundColor: '#fff', fontSize: text.base, color: color.ink, textAlignVertical: 'top' },
  file: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, paddingHorizontal: 12, borderWidth: 1.5, borderStyle: 'dashed', borderColor: color.line3, borderRadius: radius.md, backgroundColor: color.panel },
  fileOn: { borderStyle: 'solid', borderColor: color.ok, backgroundColor: color.okSoft },
});
