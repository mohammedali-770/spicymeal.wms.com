// Users (the website's #/users, administrator only): everyone who can sign in. Add a user, change a name or switch
// someone off, reset a password or an authenticator. A new or reset password is shown once.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { TempPassword } from '@/components/AdminUi';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { SearchBox } from '@/components/StockUi';
import { Badge, Button, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { ADMIN_ROLES, ROLE_WORD, canViewAs, matches, userBody, userStatus, type AdminBranch, type AdminUser, type TempLogin } from '@/lib/admin-core';
import { api } from '@/lib/api';
import { srcWord, type Source } from '@/lib/orders-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function AdminUsers() {
  const { t, viewAs } = useSession();
  const qc = useQueryClient();
  const r = useQuery({ queryKey: ['admin', 'users'], queryFn: () => api<AdminUser[]>('GET', '/api/admin/users') });
  const br = useQuery({ queryKey: ['admin', 'branches'], queryFn: () => api<AdminBranch[]>('GET', '/api/admin/branches') });
  const srcs = useQuery({ queryKey: ['sources'], queryFn: () => api<Source[]>('GET', '/api/sources'), staleTime: 10 * 60e3 });
  const [q, setQ] = useState('');
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const afterSave = useRef<() => void>(() => undefined); // what to show once the sheet has saved
  const reloadOnClose = useRef(false);
  const [shown, setShown] = useState<{ title: string; login: TempLogin } | null>(null);
  const list = useMemo(() => (r.data ?? []).filter((u) => matches(q, u.name, u.username)), [r.data, q]);
  const reload = () => { void qc.invalidateQueries({ queryKey: ['admin'] }); };
  const where = (u: AdminUser) => (u.branch_name ? u.branch_name : u.role === 'WAREHOUSE_MANAGER' ? t(srcWord(u.source_code ?? '')) : '');

  const add = () => {
    let made: TempLogin | null = null;
    afterSave.current = () => { if (made) setShown({ title: t('User created'), login: made }); };
    setSheet({
      title: t('Add user'), ok: t('Create user'), done: '', intro: t('A temporary password is created for you to hand over.'),
      fields: [
        { name: 'name', label: t('Name'), required: true, max: 80 },
        { name: 'username', label: t('Username'), required: true, placeholder: t('e.g. ali'), max: 30 },
        { name: 'role', label: t('Role'), kind: 'choose', required: true, value: 'BRANCH', options: ADMIN_ROLES.map(([v, l]) => ({ value: v, label: t(l) })) },
        { name: 'branch_id', label: t('Branch (for a branch user)'), kind: 'choose', options: (br.data ?? []).filter((b) => b.active).map((b) => ({ value: String(b.id), label: b.branch_name })) },
        { name: 'warehouse_id', label: t('Warehouse or factory (for a manager)'), kind: 'choose', options: (srcs.data ?? []).map((s) => ({ value: String(s.id), label: t(srcWord(s.code)) })) },
      ],
      save: async (v) => { made = await api<TempLogin>('POST', '/api/admin/users', userBody(v)); },
    });
  };
  const edit = (u: AdminUser) => {
    afterSave.current = () => { Alert.alert(t('Saved')); };
    setSheet({
      title: `${t('Edit')} ${u.name}`, ok: t('Save'), done: '', intro: u.role === 'EMPLOYEE' ? t('A demo account sees and can message only other demo accounts, for example for an app store reviewer.') : undefined,
      fields: [
        { name: 'name', label: t('Name'), required: true, value: u.name, max: 80 },
        { name: 'active', label: t('Can sign in'), kind: 'choose', required: true, value: u.active ? '1' : '0', options: [{ value: '1', label: t('Yes') }, { value: '0', label: t('No') }] },
        ...(u.role === 'EMPLOYEE' ? [{ name: 'demo', label: t('Demo account'), kind: 'choose' as const, required: true, value: u.demo ? '1' : '0', options: [{ value: '1', label: t('Yes') }, { value: '0', label: t('No') }] }] : []),
      ],
      save: async (v) => { await api('PUT', `/api/admin/users/${u.id}`, { name: v.name.trim(), active: v.active, ...(v.demo !== undefined ? { demo: v.demo } : {}) }); },
    });
  };
  const reset = (u: AdminUser) => {
    let out: TempLogin | null = null;
    // nothing is read again until the password has been noted: resetting your own password ends this session
    afterSave.current = () => { if (out) { reloadOnClose.current = true; setShown({ title: t('New temporary password'), login: out }); } };
    setSheet({
      title: `${t('Reset password for')} ${u.name}?`, ok: t('Reset password'), danger: true, done: '', fields: [],
      intro: t('They are signed out everywhere and must use a new temporary password.'),
      save: async () => { out = await api<TempLogin>('POST', `/api/admin/users/${u.id}/reset-password`, {}); },
    });
  };
  const resetMfa = (u: AdminUser) => {
    afterSave.current = () => { Alert.alert(t('Authenticator reset')); };
    setSheet({
      title: `${t('Reset authenticator for')} ${u.name}?`, ok: t('Reset authenticator'), danger: true, done: '', fields: [],
      intro: t('Use this when they lost their phone. They are signed out everywhere and scan a new QR code at their next sign-in.'),
      save: async () => { await api('POST', `/api/admin/users/${u.id}/reset-authenticator`, {}); },
    });
  };
  const view = (u: AdminUser) => {
    afterSave.current = () => { reloadOnClose.current = true; router.replace('/'); };
    setSheet({
      title: t('View the ERP as {name}?', { name: u.name }), ok: t('View as this user'), done: '', fields: [],
      intro: `${t('You see the applications and screens this user sees, on this device only. Nothing can be changed until you stop viewing.')}\n\n${t('Email, pay and personal files stay closed. The change log records when you start and stop.')}`,
      save: async () => { await viewAs(u.id); },
    });
  };

  return (
    <Screen>
      <TopBar title={t('Users')} icon="people-outline" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Users')} sub={t('Everyone who can sign in')} icon="people-outline" />
        <Button icon="person-add-outline" label={t('Add user')} onPress={add} disabled={!br.data || !srcs.data} />
        <SearchBox value={q} onChange={setQ} placeholder={t('Search name or username…')} />
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : !list.length ? <Empty icon="people-outline" text={t('Nothing matches your search.')} /> : (
          <Card>
            {list.map((u) => {
              const [st, tone] = userStatus(u);
              return (
                <View key={u.id} style={{ paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: color.line, gap: 6, opacity: u.active ? 1 : 0.6 }}>
                  <View style={os.row}>
                    <T weight="700" style={{ flex: 1 }}>{u.name}</T>
                    {u.demo ? <Badge label={t('Demo')} tone="plain" /> : null}
                    <Badge label={t(st)} tone={tone} />
                  </View>
                  <T size="sm" muted>{[u.username, t(ROLE_WORD[u.role] ?? u.role), where(u)].filter(Boolean).join(' · ')}</T>
                  <View style={[os.row, { flexWrap: 'wrap', gap: space.xs }]}>
                    <Button small kind="plain" icon="create-outline" label={t('Edit')} onPress={() => edit(u)} />
                    {u.active ? <Button small kind="plain" icon="key-outline" label={t('Reset password')} onPress={() => reset(u)} /> : null}
                    {u.has_authenticator ? <Button small kind="plain" icon="phone-portrait-outline" label={t('Reset authenticator')} onPress={() => resetMfa(u)} /> : null}
                    {canViewAs(u) ? <Button small kind="plain" icon="eye-outline" label={t('View as')} onPress={() => view(u)} /> : null}
                  </View>
                </View>
              );
            })}
          </Card>
        )}
        <Note tone="info">{t('Drivers are added by the warehouse manager under Drivers, and technicians by the maintenance supervisor. You can reset their passwords here.')}</Note>
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={() => { setSheet(null); afterSave.current(); if (!reloadOnClose.current) reload(); }} />
      <TempPassword title={shown?.title ?? ''} login={shown?.login ?? null} onClose={() => { setShown(null); if (reloadOnClose.current) { reloadOnClose.current = false; reload(); } }} />
    </Screen>
  );
}
