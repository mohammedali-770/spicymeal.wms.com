// Expense categories, native (the website's #/expense-categories): how recurring payments are grouped. The
// administrator adds and changes them; one in use is switched off, not deleted.
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Line } from '@/components/MaintRegUi';
import { Failed, os } from '@/components/OrdersUi';
import { Badge, Button, Card, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import type { Cat } from '@/lib/rc-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function Categories() {
  const { t, lang } = useSession();
  const r = useQuery({ queryKey: ['rc', 'cats', 'admin'], queryFn: () => api<{ categories: Cat[]; can_edit: boolean }>('GET', '/api/expense-categories') });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const edit = (c: Omit<Cat, 'subs'> | null, parent: Cat | null) => setSheet({
    title: c ? t('Edit category') : parent ? t('Add subcategory to {name}', { name: parent.name_en }) : t('Add category'), ok: t('Save'), done: 'Saved',
    fields: [{ name: 'name_en', label: t('English name'), required: true, value: c?.name_en ?? '' }, { name: 'name_ar', label: t('Arabic name'), value: c?.name_ar ?? '' },
      ...(c ? [{ name: 'active', label: t('Status'), kind: 'choose' as const, value: String(c.active), options: [{ value: '1', label: t('Active') }, { value: '0', label: t('Switched off') }] }] : [])],
    save: async (v) => { await api(c ? 'PUT' : 'POST', `/api/expense-categories${c ? `/${c.id}` : ''}`, { ...v, active: v.active === undefined ? undefined : v.active === '1', parent_id: parent?.id }); },
  });
  const name = (c: Omit<Cat, 'subs'>) => (lang === 'ar' && c.name_ar ? `${c.name_ar} · ${c.name_en}` : `${c.name_en}${c.name_ar ? ` · ${c.name_ar}` : ''}`);
  const can = !!r.data?.can_edit;
  return (
    <Screen>
      <TopBar title={t('Expense Categories')} icon="pricetags" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Expense Categories')} sub={t('How recurring payments are grouped in lists and reports')} icon="pricetags" />
        {can ? <Button icon="add" label={t('Add category')} onPress={() => edit(null, null)} /> : null}
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : r.data.categories.map((c) => (
          <Card key={c.id} title={name(c)} right={<Badge label={t(c.active ? 'Active' : 'Switched off')} tone={c.active ? 'ok' : 'plain'} />}>
            {c.used ? <T size="xs" muted>{t('Used by {n}', { n: c.used })}</T> : null}
            {c.subs.map((s) => (
              <Line key={s.id} dim={!s.active} title={name(s)} sub={s.used ? t('Used by {n}', { n: s.used }) : undefined} onPress={can ? () => edit(s, null) : undefined}
                right={s.active ? undefined : <Badge label={t('Switched off')} tone="plain" />} />
            ))}
            {can ? (
              <View style={[os.row, { flexWrap: 'wrap', marginTop: space.sm }]}>
                <Button small kind="plain" icon="add" label={t('Add subcategory')} onPress={() => edit(null, c)} />
                <Button small kind="plain" icon="create-outline" label={t('Edit')} onPress={() => edit(c, null)} />
              </View>
            ) : null}
          </Card>
        ))}
        <T size="xs" muted>{t(can ? 'A category that is in use is switched off, not deleted, so past payments keep their category.' : 'Categories are managed by the administrator.')}</T>
        <View style={{ height: space.xl }} />
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void r.refetch(); Alert.alert(t(msg)); }} />
    </Screen>
  );
}
