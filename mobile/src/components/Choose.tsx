// A choice from a list (the website's <select>): a field that opens a sheet with the options, with a search box when the list is long.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { T } from '@/components/ui';
import { useSession } from '@/lib/session';
import { color, font, radius, space, text } from '@/lib/theme';

export interface ChoiceOption { value: string; label: string; sub?: string; group?: string }

export function Choose({ label, value, options, onChange, required, none, placeholder }: {
  label: string; value: string; options: ChoiceOption[]; onChange: (v: string) => void; required?: boolean;
  none?: string; // a first "nothing" option with this wording
  placeholder?: string;
}) {
  const { t, lang } = useSession();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const cur = options.find((o) => o.value === value);
  const all = none != null ? [{ value: '', label: none }, ...options] : options;
  const w = q.trim().toLowerCase();
  const shown = w ? all.filter((o) => `${o.label} ${o.sub ?? ''} ${o.group ?? ''}`.toLowerCase().includes(w)) : all;
  const pick = (v: string) => { onChange(v); setOpen(false); setQ(''); };

  return (
    <View style={{ gap: 6 }}>
      <T size="sm" weight="500" color={color.ink2}>{label}{required ? <Text style={{ color: color.accent }}> *</Text> : null}</T>
      <Pressable onPress={() => setOpen(true)} style={({ pressed }) => [s.field, pressed && { opacity: 0.8 }]} accessibilityRole="button" accessibilityLabel={label} accessibilityValue={{ text: cur?.label ?? '' }}>
        <T numberOfLines={1} style={{ flex: 1 }} color={cur ? color.ink : color.ink4}>{cur ? cur.label : (value === '' && none) || placeholder || t('Choose')}</T>
        <Ionicons name="chevron-down" size={16} color={color.ink3} />
      </Pressable>
      <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setOpen(false)}>
        <View style={[s.sheet, { paddingBottom: insets.bottom }]}>
          <View style={s.head}>
            <T size="lg" weight="700" style={{ flex: 1 }}>{label}</T>
            <Pressable onPress={() => setOpen(false)} hitSlop={12} accessibilityRole="button" accessibilityLabel={t('Close')}><Ionicons name="close" size={24} color={color.ink2} /></Pressable>
          </View>
          {all.length > 8 ? (
            <View style={s.search}>
              <Ionicons name="search" size={17} color={color.ink3} />
              <TextInput value={q} onChangeText={setQ} placeholder={t('Search')} placeholderTextColor={color.ink4} autoFocus
                style={[s.searchIn, { fontFamily: font(lang), textAlign: lang === 'ar' ? 'right' : 'left' }]} />
            </View>
          ) : null}
          <FlatList
            data={shown}
            keyExtractor={(o) => o.value || '_none'}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: space.xl }}
            renderItem={({ item, index }) => (
              <>
                {item.group && item.group !== shown[index - 1]?.group ? <T size="xs" weight="700" muted style={s.group}>{item.group}</T> : null}
                <Pressable onPress={() => pick(item.value)} style={({ pressed }) => [s.row, pressed && { backgroundColor: color.sunk }]} accessibilityRole="radio" accessibilityState={{ checked: item.value === value }}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <T weight={item.value === value ? '700' : '400'} color={item.value === '' ? color.ink3 : color.ink}>{item.label}</T>
                    {item.sub ? <T size="xs" muted>{item.sub}</T> : null}
                  </View>
                  {item.value === value ? <Ionicons name="checkmark" size={20} color={color.accent} /> : null}
                </Pressable>
              </>
            )}
            ListEmptyComponent={<T muted style={{ padding: space.lg, textAlign: 'center' }}>{t('Nothing found.')}</T>}
          />
        </View>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  field: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 46, paddingHorizontal: 12, borderWidth: 1, borderColor: color.line2, borderRadius: radius.md, backgroundColor: '#fff' },
  sheet: { flex: 1, backgroundColor: color.bg },
  head: { flexDirection: 'row', alignItems: 'center', padding: space.lg, borderBottomWidth: 1, borderBottomColor: color.line },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, margin: space.lg, marginBottom: space.sm, paddingHorizontal: 12, height: 42, borderRadius: radius.lg, backgroundColor: color.panel, borderWidth: 1, borderColor: color.line2 },
  searchIn: { flex: 1, fontSize: text.base, color: color.ink },
  group: { marginTop: space.md, marginBottom: 4, textTransform: 'uppercase', letterSpacing: 0.5 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 13, paddingHorizontal: space.sm, borderBottomWidth: 1, borderBottomColor: color.line, borderRadius: 8 },
});
