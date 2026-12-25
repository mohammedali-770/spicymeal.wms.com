// Pieces the maintenance register screens share: an asset in a list, a label–value pair, a list line, and the
// QR label scanner (opens a vehicle or piece of equipment from its label, or from a typed code).
import Ionicons from '@expo/vector-icons/Ionicons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { router } from 'expo-router';
import { useRef, useState, type ReactNode } from 'react';
import { Alert, Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { SheetField, SheetSpec } from '@/components/FormSheet';
import { Badge, Button, Field, T } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { LOC_LABEL, type Meta } from '@/lib/maint-core';
import { A_STATE, assetSub, isOn, placeWord, W_STATE, type Asset } from '@/lib/maint-reg-core';
import { useSession } from '@/lib/session';
import { color, radius, space } from '@/lib/theme';

export function Place({ type, branch }: { type: string | null; branch: string | null }) {
  const { t } = useSession();
  const p = placeWord(type, branch);
  return <>{p.data ?? (p.phrase ? t(p.phrase) : '—')}</>;
}

export function AssetCard({ a, right }: { a: Asset; right?: ReactNode }) {
  const { t, lang } = useSession();
  const st = A_STATE[a.status];
  const w = a.warranty_state ? W_STATE[a.warranty_state] : null;
  const sub = [a.type_label ? t(a.type_label) : '', assetSub(a)].filter(Boolean).join(' · ');
  return (
    <Pressable onPress={() => router.push({ pathname: '/maint/asset/[id]', params: { id: String(a.id) } })} accessibilityRole="button"
      style={({ pressed }) => [s.card, a.status === 'RETIRED' && { opacity: 0.65 }, pressed && { opacity: 0.75 }]}>
      <View style={s.icon}><Ionicons name={a.kind === 'VEHICLE' ? 'car' : 'construct'} size={20} color={color.accent} /></View>
      <View style={{ flex: 1, gap: 3 }}>
        <View style={s.top}>
          <T weight="700" numberOfLines={2} style={{ flex: 1 }}>{a.name}</T>
          {a.code ? <T size="xs" muted>{a.code}</T> : null}
        </View>
        {sub ? <T size="sm" muted numberOfLines={1}>{sub}</T> : null}
        <T size="sm" muted numberOfLines={1}><Place type={a.location_type} branch={a.branch_name} />{a.driver_name ? ` · ${a.driver_name}` : ''}</T>
        <View style={s.badges}>
          {st ? <Badge label={t(st[0])} tone={st[1]} /> : null}
          {w ? <Badge label={`${t(w[0])} · ${fmtDate(a.warranty_until ?? '')}`} tone={w[1]} dot={false} /> : null}
          {a.open_jobs ? <Badge label={t('{n} open job(s)', { n: a.open_jobs })} tone="gold" dot={false} /> : null}
        </View>
        {right}
      </View>
      <Ionicons name={lang === 'ar' ? 'chevron-back' : 'chevron-forward'} size={18} color={color.ink4} style={{ alignSelf: 'center' }} />
    </Pressable>
  );
}

// A label over its value (the website's info grid).
export function Info({ k, children }: { k: string; children: ReactNode }) {
  if (children == null || children === '') return null;
  return (
    <View style={s.info}>
      <T size="xs" muted>{k}</T>
      <T>{children}</T>
    </View>
  );
}

// One line of a small list: words on the left, a figure or badge on the right; pressable when it opens something.
export function Line({ title, sub, right, onPress, dim }: { title: ReactNode; sub?: ReactNode; right?: ReactNode; onPress?: () => void; dim?: boolean }) {
  const body = (
    <>
      <View style={{ flex: 1, gap: 2 }}>
        <T weight="600">{title}</T>
        {sub ? <T size="xs" muted>{sub}</T> : null}
      </View>
      {right ? <View style={{ alignItems: 'flex-end', gap: 3 }}>{right}</View> : null}
    </>
  );
  // a line that opens nothing is a plain box, so a button inside it stays reachable for a screen reader
  if (!onPress) return <View style={[s.line, dim && { opacity: 0.6 }]}>{body}</View>;
  return <Pressable onPress={onPress} style={({ pressed }) => [s.line, dim && { opacity: 0.6 }, pressed && { opacity: 0.75 }]} accessibilityRole="button">{body}</Pressable>;
}

// "Scan label": the camera reads the QR label (or a barcode); a code can be typed too.
export function ScanButton({ small }: { small?: boolean }) {
  const { t } = useSession();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [perm, ask] = useCameraPermissions();
  const [code, setCode] = useState('');
  const busy = useRef(false);
  const find = async (c: string) => {
    if (busy.current || !c.trim()) return;
    busy.current = true;
    try {
      const r = await api<{ id: number }>('GET', `/api/maint/assets/find?any=1&code=${encodeURIComponent(c.trim())}`);
      setOpen(false); setCode('');
      router.push({ pathname: '/maint/asset/[id]', params: { id: String(r.id) } });
    } catch (e) { Alert.alert(t((e as Error).message)); } finally { setTimeout(() => { busy.current = false; }, 1200); }
  };
  return (
    <>
      <Button small={small} kind="plain" icon="qr-code" label={t('Scan label')} onPress={() => { setOpen(true); if (perm && !perm.granted && perm.canAskAgain) void ask(); }} />
      <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setOpen(false)}>
        <View style={[s.sheet, { paddingBottom: insets.bottom + space.lg }]}>
          <View style={s.head}>
            <T size="lg" weight="700" style={{ flex: 1 }}>{t('Scan label')}</T>
            <Pressable onPress={() => setOpen(false)} hitSlop={12} accessibilityRole="button" accessibilityLabel={t('Close')}><Ionicons name="close" size={24} color={color.ink2} /></Pressable>
          </View>
          <View style={s.cam}>
            {perm?.granted ? (
              <CameraView style={{ flex: 1 }} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr', 'code128', 'code39', 'ean13'] }} onBarcodeScanned={(r) => { void find(r.data); }} />
            ) : (
              <View style={s.noCam}>
                <Ionicons name="camera-outline" size={40} color={color.ink3} />
                <T muted style={{ textAlign: 'center' }}>{t('Allow the camera to scan labels.')}</T>
                <Button small label={t('Allow camera')} onPress={() => { void ask(); }} />
              </View>
            )}
          </View>
          <T size="sm" muted>{t('Point the camera at the label, or type the asset code, plate or serial.')}</T>
          <Field label={t('Asset code')} value={code} onChangeText={setCode} autoCapitalize="characters" onSubmitEditing={() => { void find(code); }} returnKeyType="search" />
          <Button label={t('Open##link')} disabled={!code.trim()} onPress={() => { void find(code); }} />
        </View>
      </Modal>
    </>
  );
}

const s = StyleSheet.create({
  card: { flexDirection: 'row', gap: space.md, padding: space.md, borderRadius: radius.lg, backgroundColor: color.panel, borderWidth: 1, borderColor: color.line },
  icon: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: color.goldTint },
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2 },
  info: { flexBasis: '45%', flexGrow: 1, gap: 2 },
  line: { flexDirection: 'row', gap: space.md, alignItems: 'center', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: color.line },
  sheet: { flex: 1, backgroundColor: color.bg, padding: space.lg, gap: space.md },
  head: { flexDirection: 'row', alignItems: 'center' },
  cam: { height: 300, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: color.chip },
  noCam: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.sm, padding: space.lg },
});

type Translate = ReturnType<typeof useSession>['t'];
// The place fields every register form shares (the website's locFields).
// A retired vehicle or piece of equipment is no longer in the list, but a record that already has it keeps it.
export function locFields(m: Meta, t: Translate, cur?: { asset_id: number | null; asset_name: string | null } | null): SheetField[] {
  const kept = cur?.asset_id && !m.assets.some((a) => a.id === cur.asset_id) ? [{ value: String(cur.asset_id), label: cur.asset_name || `#${cur.asset_id}` }] : [];
  return [
    { name: 'location_type', label: t('Where'), kind: 'choose', options: Object.entries(LOC_LABEL).map(([value, l]) => ({ value, label: t(l) })) },
    { name: 'branch_id', label: t('Branch (if Where = Branch)'), kind: 'choose', options: [{ value: '', label: '—' }, ...(m.branches ?? []).map((b) => ({ value: String(b.id), label: b.branch_name }))] },
    { name: 'asset_id', label: t('Vehicle / equipment (optional)'), kind: 'choose', options: [{ value: '', label: '—' }, ...m.assets.map((a) => ({ value: String(a.id), label: `${a.name}${a.tag ? ` (${a.tag})` : ''}` })), ...kept] },
  ];
}
export const techOptions = (m: Meta, t: Translate) => [{ value: '', label: t('— none —') }, ...(m.technicians ?? []).filter((x) => isOn(x.active)).map((x) => ({ value: String(x.id), label: x.name }))];
export const contractorOptions = (m: Meta, t: Translate) => [{ value: '', label: t('— none —') }, ...(m.contractors ?? []).map((c) => ({ value: String(c.id), label: c.supplier_name }))];

// The "Status" choice shown only when editing (Active / Paused or Inactive).
export const activeField = (label: string, opts: [string, string][] | null): SheetField[] =>
  (opts ? [{ name: 'active', label, kind: 'choose', options: opts.map(([value, label]) => ({ value, label })) }] : []);

// Add or edit a vehicle / piece of equipment (the website's assetForm). Where it is kept is set only when adding;
// later it changes with "Move".
export function assetSheet(m: Meta & { asset_types: { code: string; label: string }[] }, drivers: { id: number; name: string }[], a: Asset | null, t: (p: string) => string,
  saved: (r: { id: number }) => void): SheetSpec {
  const v: Record<string, string> = {
    kind: a?.kind ?? 'EQUIPMENT', category: a?.category ?? '', name: a?.name ?? '', code: a?.code ?? '', brand: a?.brand ?? '', model: a?.model ?? '', tag: a?.tag ?? '',
    location_type: 'BRANCH', branch_id: '', driver_id: a?.driver_id ? String(a.driver_id) : '', purchase_date: a?.purchase_date ?? '',
    supplier_id: a?.supplier_id ? String(a.supplier_id) : '', warranty_until: a?.warranty_until ?? '', notes: a?.notes ?? '',
  };
  const none = { value: '', label: '—' };
  const fields: SheetField[] = [
    { name: 'kind', label: t('Vehicle or equipment'), kind: 'choose', options: [{ value: 'EQUIPMENT', label: t('Equipment') }, { value: 'VEHICLE', label: t('Vehicle') }] },
    { name: 'category', label: t('Type'), kind: 'choose', options: [none, ...m.asset_types.map((x) => ({ value: x.code, label: t(x.label) }))] },
    { name: 'name', label: t('Name'), required: true, placeholder: t('e.g. Fryer 2 / Walk-in freezer / Van 1') },
    { name: 'code', label: t('Asset code'), placeholder: t('Automatic') },
    { name: 'brand', label: t('Brand') }, { name: 'model', label: t('Model') }, { name: 'tag', label: t('Plate / serial no.') },
    ...(a ? [] : [
      { name: 'location_type', label: t('Kept at'), kind: 'choose', options: Object.entries(LOC_LABEL).map(([value, l]) => ({ value, label: t(l) })) },
      { name: 'branch_id', label: t('Branch (if kept at a branch)'), kind: 'choose', options: [none, ...(m.branches ?? []).map((b) => ({ value: String(b.id), label: b.branch_name }))] },
    ] as SheetField[]),
    { name: 'driver_id', label: t('Driver (vehicles)'), kind: 'choose', options: [none, ...drivers.map((d) => ({ value: String(d.id), label: d.name }))] },
    { name: 'purchase_date', label: t('Bought on'), kind: 'date' },
    { name: 'supplier_id', label: t('Bought from'), kind: 'choose', options: [none, ...(m.contractors ?? []).map((c) => ({ value: String(c.id), label: c.supplier_name }))] },
    { name: 'warranty_until', label: t('Warranty until'), kind: 'date' },
    { name: 'notes', label: t('Notes'), kind: 'long' },
  ];
  return {
    title: a ? `${t('Edit')} ${a.code ?? a.name}` : t('Add vehicle or equipment'), ok: t('Save'), done: 'Saved',
    intro: a ? undefined : t('Leave the asset code empty and the system gives the next one (EQ-0001 for equipment, VH-0001 for vehicles).'),
    fields: fields.map((f) => ({ ...f, value: v[f.name] ?? '' })),
    save: async (x) => { saved(await api<{ id: number }>(a ? 'PUT' : 'POST', `/api/maint/assets${a ? `/${a.id}` : ''}`, x)); },
  };
}
