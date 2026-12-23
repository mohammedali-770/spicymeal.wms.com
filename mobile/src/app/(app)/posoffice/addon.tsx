// One add-on group (the website's add-on group window on #/pos?tab=addons): its names, how many to pick, the add-ons
// with their prices (SAR, VAT included) and the menu items it is offered on. Without an id this makes a new group.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { useLeaveGuard } from '@/components/LeaveGuard';
import { Failed, os } from '@/components/OrdersUi';
import { SearchBox, Toggle } from '@/components/StockUi';
import { Button, Card, Field, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { groupBody, groupForm, groupProblem, menuFind, nameOf, type GroupForm, type PosAddonsPage } from '@/lib/posoffice2-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

let seq = 0;
export default function PosAddonGroup() {
  const { t, lang } = useSession();
  const qc = useQueryClient();
  const p = useLocalSearchParams<{ id?: string }>();
  const id = p.id ? Number(p.id) : null;
  const r = useQuery({ queryKey: ['posoffice', 'addons'], queryFn: () => api<PosAddonsPage>('GET', '/api/pos/addons') });
  const group = id ? r.data?.groups.find((g) => g.id === id) ?? null : null;
  const [start, setStart] = useState<GroupForm | null>(null);
  const [f, setF] = useState<GroupForm | null>(null);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (r.data && !start) { const x = groupForm(group); if (!x.addons.length) x.addons.push({ key: `n${++seq}`, id: null, name_en: '', name_ar: '', price: '0.00' }); setStart(x); setF(x); }
  }, [r.data, start, group]);
  const dirty = !!f && !!start && JSON.stringify(f) !== JSON.stringify(start);
  const release = useLeaveGuard(dirty, t('Leave without saving?'), t('Your changes are not saved yet.'));
  const menu = useMemo(() => (r.data?.menu ?? []).filter((m) => menuFind(m, q)), [r.data, q]);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/posoffice/addons'));
  const setRow = (key: string, patch: Partial<GroupForm['addons'][number]>) => f && setF({ ...f, addons: f.addons.map((a) => (a.key === key ? { ...a, ...patch } : a)) });
  const save = async () => {
    if (!f) return;
    const bad = groupProblem(f);
    if (bad) { Alert.alert(t(bad)); return; }
    setBusy(true);
    try {
      await api(id ? 'PUT' : 'POST', id ? `/api/pos/addons/${id}` : '/api/pos/addons', groupBody(f));
      await qc.invalidateQueries({ queryKey: ['posoffice', 'addons'] });
      release(); Alert.alert(t('Saved')); back();
    } catch (e) { Alert.alert(t('Not sent'), t((e as Error).message)); } finally { setBusy(false); }
  };
  const title = id ? t('Edit add-on group') : t('Add an add-on group');
  return (
    <Screen>
      <TopBar title={title} icon="add-circle-outline" onBack={back} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled">
          <PageHead title={title} icon="add-circle-outline" />
          {r.isPending || (r.data && !f) ? <Loading /> : r.isError || !f || (id && !group) ? <Failed error={r.error ?? new Error(t('Not found'))} retry={() => { void r.refetch(); }} /> : <>
            <Card bodyStyle={{ gap: space.md }}>
              <Field label={t('Name (English)')} required value={f.name_en} onChangeText={(v) => setF({ ...f, name_en: v })} maxLength={80} />
              <Field label={t('Name (Arabic)')} value={f.name_ar} onChangeText={(v) => setF({ ...f, name_ar: v })} maxLength={80} style={{ writingDirection: 'rtl', textAlign: 'right' }} />
              <View style={os.row}>
                <View style={{ flex: 1 }}><Field label={t('Least to pick')} value={f.min_pick} onChangeText={(v) => setF({ ...f, min_pick: v.replace(/\D/g, '') })} keyboardType="number-pad" maxLength={2} /></View>
                <View style={{ flex: 1 }}><Field label={t('Most to pick (0 = no limit)')} value={f.max_pick} onChangeText={(v) => setF({ ...f, max_pick: v.replace(/\D/g, '') })} keyboardType="number-pad" maxLength={2} /></View>
              </View>
              <Toggle label={t('Offered on the tills')} on={f.active} onChange={(on) => setF({ ...f, active: on })} />
            </Card>
            <Card title={t('Add-ons')} bodyStyle={{ gap: space.md }}>
              <T size="xs" muted>{t('Name, name in Arabic, price in SAR with VAT.')}</T>
              {f.addons.map((a, i) => (
                <View key={a.key} style={{ gap: space.sm, paddingBottom: space.sm, borderBottomWidth: 1, borderBottomColor: color.line }}>
                  <View style={os.row}>
                    <T size="sm" weight="600" style={{ flex: 1 }}>{`${t('Add-on')} ${i + 1}`}</T>
                    <Pressable onPress={() => setF({ ...f, addons: f.addons.filter((x) => x.key !== a.key) })} accessibilityRole="button" accessibilityLabel={t('Remove')} hitSlop={8}>
                      <Ionicons name="close-circle-outline" size={22} color={color.ink3} />
                    </Pressable>
                  </View>
                  <Field label={t('Name (English)')} value={a.name_en} onChangeText={(v) => setRow(a.key, { name_en: v })} maxLength={80} />
                  <Field label={t('Name (Arabic)')} value={a.name_ar} onChangeText={(v) => setRow(a.key, { name_ar: v })} maxLength={80} style={{ writingDirection: 'rtl', textAlign: 'right' }} />
                  <Field label={t('Price (SAR)')} value={a.price} onChangeText={(v) => setRow(a.key, { price: v })} keyboardType="decimal-pad" maxLength={10} />
                </View>
              ))}
              <Button small kind="plain" icon="add" label={t('Add an add-on')} onPress={() => setF({ ...f, addons: [...f.addons, { key: `n${++seq}`, id: null, name_en: '', name_ar: '', price: '0.00' }] })} />
            </Card>
            <Card title={`${t('Offered on these menu items')} · ${f.items.length}`} bodyStyle={{ gap: space.sm }}>
              <SearchBox value={q} onChange={setQ} placeholder={t('Search the menu')} />
              {menu.map((m) => {
                const on = f.items.includes(m.menu_item_id);
                return (
                  <Pressable key={m.menu_item_id} onPress={() => setF({ ...f, items: on ? f.items.filter((x) => x !== m.menu_item_id) : [...f.items, m.menu_item_id] })}
                    accessibilityRole="checkbox" accessibilityState={{ checked: on }} style={[os.row, { paddingVertical: 6, gap: space.sm }]}>
                    <Ionicons name={on ? 'checkbox' : 'square-outline'} size={22} color={on ? color.accent : color.ink3} />
                    <View style={{ flex: 1 }}>
                      <T weight="600">{nameOf(m, lang) || m.menu_item_id}</T>
                      {m.category_en ? <T size="xs" muted>{m.category_en}</T> : null}
                    </View>
                  </Pressable>
                );
              })}
            </Card>
            <Button icon="checkmark" label={t('Save')} onPress={() => { void save(); }} busy={busy} disabled={!f.name_en.trim() || !dirty} />
          </>}
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}
