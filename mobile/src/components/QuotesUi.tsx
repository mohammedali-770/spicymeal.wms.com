// Pieces shared by the quotation screens: the state badge and the sheet that sets who sells an item.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Badge, Button, Field, T } from '@/components/ui';
import { api } from '@/lib/api';
import { QT_STATE, waText, type ItemSuppliers, type QuoteStatus, type SupDraft, type SupItem } from '@/lib/quotes-core';
import { useSession } from '@/lib/session';
import { color, radius, space } from '@/lib/theme';

export function QtBadge({ status }: { status: QuoteStatus }) {
  const { t } = useSession();
  const [w, tone] = QT_STATE[status];
  return <Badge label={t(w)} tone={tone} />;
}

let key = 1;
// The suppliers of one item: name, WhatsApp number and contact person. The first is the usual one.
// A supplier already in the system brings its number along. Calls saved() with the new lists.
export function ItemSuppliersSheet({ item, suppliers, onClose, saved }: {
  item: SupItem | null; suppliers: ItemSuppliers['suppliers']; onClose: () => void; saved: (d: ItemSuppliers) => void;
}) {
  const { t } = useSession();
  const insets = useSafeAreaInsets();
  const [rows, setRows] = useState<SupDraft[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!item) return;
    setRows(item.suppliers.length ? item.suppliers.map((s) => ({ key: key++, name: s.supplier_name, wa: waText(s.whatsapp), contact: s.contact_name ?? '' })) : [{ key: key++, name: '', wa: '', contact: '' }]);
  }, [item]);
  const set = (k: number, patch: Partial<SupDraft>) => setRows((x) => x.map((r) => {
    if (r.key !== k) return r;
    const n = { ...r, ...patch };
    if (patch.name !== undefined) {
      // A supplier already in the system brings its own number; moving away from one clears the number it brought,
      // so one supplier's number is never saved under another's name.
      const find = (name: string) => suppliers.find((y) => y.supplier_name.toLowerCase() === name.trim().toLowerCase());
      const was = find(r.name), now = find(patch.name);
      if (now && now !== was) { n.wa = now.whatsapp ? '+' + now.whatsapp : now.phone ?? ''; n.contact = now.contact_name ?? ''; }
      else if (!now && was) { n.wa = ''; n.contact = ''; }
    }
    return n;
  }));
  const save = async () => {
    if (!item) return;
    setBusy(true);
    try {
      const list = rows.map((r) => ({ supplier_name: r.name.trim(), whatsapp: r.wa.trim(), contact_name: r.contact.trim() })).filter((r) => r.supplier_name);
      saved(await api<ItemSuppliers>('PUT', '/api/item-suppliers/' + item.id, { suppliers: list }));
    } catch (e) { Alert.alert(t('Not saved'), t((e as Error).message)); } finally { setBusy(false); }
  };
  return (
    <Modal visible={!!item} animationType="slide" transparent onRequestClose={onClose}>
      <View style={s.back}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={[s.sheet, { paddingBottom: insets.bottom + space.md }]}>
          <View style={s.head}>
            <T size="lg" weight="700" style={{ flex: 1 }}>{item?.item_name ?? ''}</T>
            <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('Close')}><Ionicons name="close" size={24} color={color.ink2} /></Pressable>
          </View>
          <ScrollView contentContainerStyle={{ gap: space.md, padding: space.lg }} keyboardShouldPersistTaps="handled">
            <T size="sm" muted>{t('The first supplier is the usual one. Each of them can be asked for a price.')}</T>
            {rows.map((r, i) => (
              <View key={r.key} style={s.row}>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <T size="sm" weight="700" style={{ flex: 1 }}>{t('Supplier {n}', { n: i + 1 })}</T>
                  <Pressable onPress={() => setRows((x) => x.filter((y) => y.key !== r.key))} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('Remove')}><Ionicons name="trash-outline" size={20} color={color.ink3} /></Pressable>
                </View>
                <Field label={t('Supplier')} value={r.name} placeholder={t('e.g. ABC Food')} onChangeText={(v) => set(r.key, { name: v })} />
                {r.name.trim() && !r.wa ? (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                    {suppliers.filter((x) => x.supplier_name.toLowerCase().includes(r.name.trim().toLowerCase()) && x.supplier_name !== r.name).slice(0, 4).map((x) => (
                      <Pressable key={x.id} onPress={() => set(r.key, { name: x.supplier_name })} style={s.chip} accessibilityRole="button"><T size="xs">{x.supplier_name}</T></Pressable>
                    ))}
                  </View>
                ) : null}
                <Field label={t('WhatsApp number')} value={r.wa} placeholder="05XXXXXXXX" keyboardType="phone-pad" onChangeText={(v) => set(r.key, { wa: v })} />
                <Field label={t('Contact person')} value={r.contact} onChangeText={(v) => set(r.key, { contact: v })} />
              </View>
            ))}
            <Button small kind="plain" icon="add" label={t('Add supplier')} onPress={() => setRows((x) => [...x, { key: key++, name: '', wa: '', contact: '' }])} style={{ alignSelf: 'flex-start' }} />
            <Button label={t('Save')} onPress={() => { void save(); }} busy={busy} />
          </ScrollView>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  back: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: { maxHeight: '92%', backgroundColor: color.bg, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
  head: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.lg, paddingTop: space.lg, paddingBottom: space.sm, borderBottomWidth: 1, borderBottomColor: color.line },
  row: { gap: space.sm, paddingBottom: space.md, borderBottomWidth: 1, borderBottomColor: color.line },
  chip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: radius.full, borderWidth: 1, borderColor: color.line, backgroundColor: color.panel },
});
