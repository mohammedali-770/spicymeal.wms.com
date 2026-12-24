// A date or a time as the phone's own picker: the compact iOS picker, the Android dialog.
// Values are plain "YYYY-MM-DD" / "HH:MM" strings, read and written in the phone's own clock, like the website's inputs.
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { T } from '@/components/ui';
import { fmtDate } from '@/lib/format';
import { useSession } from '@/lib/session';
import { color, radius } from '@/lib/theme';

const toDate = (mode: 'date' | 'time', v: string) => {
  const d = new Date();
  if (mode === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(v)) d.setFullYear(Number(v.slice(0, 4)), Number(v.slice(5, 7)) - 1, Number(v.slice(8, 10)));
  if (mode === 'time' && /^\d{2}:\d{2}$/.test(v)) d.setHours(Number(v.slice(0, 2)), Number(v.slice(3, 5)), 0, 0);
  return d;
};
const p2 = (n: number) => String(n).padStart(2, '0');
const fromDate = (mode: 'date' | 'time', d: Date) => (mode === 'date' ? `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}` : `${p2(d.getHours())}:${p2(d.getMinutes())}`);

export function DateTimeField({ mode, value, onChange, min, label }: { mode: 'date' | 'time'; value: string; onChange: (v: string) => void; min?: string; label: string }) {
  const { lang } = useSession();
  if (Platform.OS === 'ios') {
    return (
      <View accessibilityLabel={label}>
        <DateTimePicker mode={mode} display="compact" value={toDate(mode, value)} minimumDate={min ? toDate('date', min) : undefined} accentColor={color.accent}
          locale={lang === 'ar' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-GB'} onChange={(_, d) => { if (d) onChange(fromDate(mode, d)); }} />
      </View>
    );
  }
  const open = () => DateTimePickerAndroid.open({ mode, value: toDate(mode, value), is24Hour: true, minimumDate: min ? toDate('date', min) : undefined,
    onChange: (e, d) => { if (e.type === 'set' && d) onChange(fromDate(mode, d)); } });
  return (
    <Pressable onPress={open} style={s.pill} accessibilityRole="button" accessibilityLabel={label}>
      <T weight="600">{(mode === 'date' ? fmtDate(value) : value) || '—'}</T>
    </Pressable>
  );
}

const s = StyleSheet.create({
  pill: { paddingHorizontal: 14, height: 38, borderRadius: radius.md, backgroundColor: color.chip, justifyContent: 'center' },
});
