// Choosing people, jobs or teams: chips for who is chosen, and a sheet to search and pick from.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Loading, Note, T } from '@/components/ui';
import { api } from '@/lib/api';
import { trApp } from '@/lib/apps';
import { options, search, type Directory, type Option } from '@/lib/inbox-core';
import { useSession } from '@/lib/session';
import { color, font, radius, space, text } from '@/lib/theme';

export const useDirectory = () => useQuery({ queryKey: ['people'], queryFn: () => api<Directory>('GET', '/api/people'), staleTime: 300_000 });

export function Avatar({ name, size = 36 }: { name: string; size?: number }) {
  const init = name.split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join('').toUpperCase() || '·';
  // a steady colour per name from the brand family
  const tones = [color.accent, color.ink2, '#7a1430', '#9a6a3a', color.gold, '#5c6b7a'];
  const c = tones[[...name].reduce((a, ch) => a + ch.charCodeAt(0), 0) % tones.length];
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c, alignItems: 'center', justifyContent: 'center' }}>
      <T size={size > 32 ? 'sm' : 'xs'} weight="700" color="#fff">{init}</T>
    </View>
  );
}

// teams: false leaves out teams (a shared mailbox is opened by people or by a job, not by a team).
export function PeopleField({ value, onChange, groups = true, teams = groups }: { value: Option[]; onChange: (v: Option[]) => void; groups?: boolean; teams?: boolean }) {
  const { t } = useSession();
  const [open, setOpen] = useState(false);
  return (
    <View style={{ gap: space.sm }}>
      <View style={s.chips}>
        {value.map((o) => (
          <Pressable key={o.key} onPress={() => onChange(value.filter((x) => x.key !== o.key))} style={s.chip} accessibilityRole="button" accessibilityLabel={`${t('Remove')} ${o.label}`}>
            <Ionicons name={o.kind === 'user' ? 'person' : 'people'} size={14} color={color.accent} />
            <T size="sm" weight="600" color={color.accent2}>{o.label}</T>
            <Ionicons name="close" size={14} color={color.ink3} />
          </Pressable>
        ))}
        <Pressable onPress={() => setOpen(true)} style={[s.chip, s.add]} accessibilityRole="button">
          <Ionicons name="add" size={16} color={color.ink2} />
          <T size="sm" weight="600">{value.length ? t('Add') : t('Choose who')}</T>
        </Pressable>
      </View>
      <PickSheet open={open} groups={groups} teams={teams} chosen={value} onClose={() => setOpen(false)} onPick={(o) => { onChange([...value.filter((x) => x.key !== o.key), o]); setOpen(false); }} />
    </View>
  );
}

function PickSheet({ open, groups, teams, chosen, onClose, onPick }: { open: boolean; groups: boolean; teams: boolean; chosen: Option[]; onClose: () => void; onPick: (o: Option) => void }) {
  const { t, lang } = useSession();
  const insets = useSafeAreaInsets();
  const dir = useDirectory();
  const [q, setQ] = useState('');
  const all = useMemo(() => (dir.data ? options(dir.data, { groups, teams }) : []), [dir.data, groups, teams]);
  const shown = search(all, q, (o) => trApp(lang, o.sub)).filter((o) => !chosen.some((c) => c.key === o.key)).slice(0, 80);
  return (
    <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={[s.sheet, { paddingBottom: insets.bottom + space.md }]}>
        <View style={s.sheetHead}>
          <T size="lg" weight="700" style={{ flex: 1 }}>{t('Who is it for?')}</T>
          <Button small kind="plain" label={t('Done')} onPress={onClose} />
        </View>
        <View style={s.search}>
          <Ionicons name="search" size={18} color={color.ink3} />
          <TextInput value={q} onChangeText={setQ} autoFocus placeholder={t('Type a name, a job or a team…')} placeholderTextColor={color.ink4}
            style={[s.searchIn, { fontFamily: font(lang, '400'), textAlign: lang === 'ar' ? 'right' : 'left' }]} autoCorrect={false} />
        </View>
        {dir.isPending ? <Loading /> : dir.isError ? <Note tone="bad">{t(dir.error.message)}</Note> : (
          <FlatList
            data={shown} keyExtractor={(o) => o.key} keyboardShouldPersistTaps="handled"
            ListEmptyComponent={<T muted style={{ textAlign: 'center', padding: space.xl }}>{t('Nobody matches')}</T>}
            renderItem={({ item: o }) => (
              <Pressable onPress={() => onPick(o)} style={({ pressed }) => [s.opt, pressed && { backgroundColor: color.sunk }]} accessibilityRole="button">
                {o.kind === 'user' ? <Avatar name={o.label} /> : (
                  <View style={s.groupIcon}><Ionicons name={o.kind === 'team' ? 'people' : 'briefcase'} size={18} color="#fff" /></View>
                )}
                <View style={{ flex: 1 }}>
                  <T weight="600">{o.kind === 'role' ? trApp(lang, o.label) : o.label}</T>
                  {o.sub ? <T size="sm" muted numberOfLines={1}>{o.sub.split(' · ').map((x) => (t(x) !== x ? t(x) : trApp(lang, x))).join(' · ')}</T> : null}
                </View>
              </Pressable>
            )}
          />
        )}
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, height: 34, borderRadius: 17, backgroundColor: color.accentSoft, borderWidth: 1, borderColor: color.line2 },
  add: { backgroundColor: color.panel, borderStyle: 'dashed' },
  sheet: { flex: 1, backgroundColor: color.bg, paddingTop: space.lg },
  sheetHead: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.lg, gap: space.md },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, margin: space.lg, paddingHorizontal: 12, height: 44, borderRadius: radius.lg, backgroundColor: color.panel, borderWidth: 1, borderColor: color.line2 },
  searchIn: { flex: 1, fontSize: text.md, color: color.ink },
  opt: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: 10 },
  groupIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: color.ink2, alignItems: 'center', justifyContent: 'center' },
});
