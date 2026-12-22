// Connecting or changing a mailbox, native (the website's mailbox dialog): the address and password, the mail host
// (which fills in the servers), the names shown, the signature, and for a shared mailbox who can open it.
// The server checks the connection before it saves.
import { useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { ActionBar, Failed, os } from '@/components/OrdersUi';
import { PeopleField, useDirectory } from '@/components/PeoplePicker';
import { Toggle } from '@/components/StockUi';
import { Button, Card, Field, Loading, Note, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import type { Option } from '@/lib/inbox-core';
import { htmlToText, IMAP_PORTS, plainToHtml, presetHosts, presetOf, PRESETS, richSignature, SMTP_PORTS, type MailAccount } from '@/lib/mail-core';
import { useMailAccounts } from '@/lib/mail-hooks';
import { useSession } from '@/lib/session';
import { color, font, radius, space, text } from '@/lib/theme';

export default function Mailbox() {
  const { t, lang } = useSession();
  const qc = useQueryClient();
  const { id, kind = 'PERSONAL' } = useLocalSearchParams<{ id?: string; kind?: string }>();
  const shared = kind === 'SHARED';
  const acc = useMailAccounts();
  const dir = useDirectory();
  const [list, setList] = useState<MailAccount[] | null>(null);
  const [failed, setFailed] = useState<Error | null>(null);
  useEffect(() => {
    if (!id) return setList([]);
    if (shared) api<{ accounts: MailAccount[] }>('GET', '/api/mail/shared').then((d) => setList(d.accounts), (e: Error) => setFailed(e));
    else if (acc.data) setList(acc.data.accounts);
  }, [id, shared, acc.data]);
  const old = id && list ? list.find((x) => String(x.id) === id) ?? null : null;

  const [v, setV] = useState({ email: '', password: '', preset: 'zoho', label: '', from_name: '', username: '', imap_host: '', imap_port: '993', smtp_host: '', smtp_port: '465', save_sent: true, signature: '' });
  const [access, setAccess] = useState<Option[]>([]);
  const [servers, setServers] = useState(false);
  const [sigTouched, setSigTouched] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const started = useRef(false);
  useEffect(() => {
    if (started.current || list == null || (shared && !dir.data)) return;
    started.current = true;
    if (old) {
      const p = presetOf(old.imap_host);
      setV({ email: old.email, password: '', preset: p, label: old.label, from_name: old.from_name ?? '', username: old.username !== old.email ? old.username : '',
        imap_host: old.imap_host, imap_port: String(old.imap_port), smtp_host: old.smtp_host, smtp_port: String(old.smtp_port), save_sent: old.save_sent, signature: htmlToText(old.signature) });
      setServers(p === 'other');
      const people = dir.data?.people ?? [], roles = dir.data?.roles ?? [];
      setAccess((old.access ?? []).map((x): Option => (x.role
        ? { key: `r${x.role}`, to: { role: x.role }, label: t(roles.find((r) => r.role === x.role)?.label ?? x.role), sub: '', kind: 'role', find: '' }
        : { key: `u${x.user_id}`, to: { user: x.user_id ?? 0 }, label: x.name ?? people.find((p2) => p2.id === x.user_id)?.name ?? '', sub: '', kind: 'user', find: '' })));
    } else {
      const h = presetHosts('zoho', '');
      if (h) setV((x) => ({ ...x, ...h }));
    }
  }, [list, old, shared, dir.data, t]);

  const set = (k: keyof typeof v) => (val: string | boolean) => { setV((x) => ({ ...x, [k]: val })); setDirty(true); };
  const fill = (preset: string, email: string) => {
    const h = presetHosts(preset, email);
    if (!h) { setServers(true); return; }
    setV((x) => ({ ...x, ...h, imap_port: '993', smtp_port: '465' }));
  };
  const leave = () => {
    const go = () => (router.canGoBack() ? router.back() : router.replace('/mail/settings'));
    if (!dirty) return go();
    Alert.alert(t('Leave without saving?'), t('The mailbox details you entered are not saved.'), [{ text: t('Stay'), style: 'cancel' }, { text: t('Leave'), style: 'destructive', onPress: go }]);
  };
  const title = t(old ? (shared ? 'Change shared mailbox' : 'Change my mailbox') : (shared ? 'Add a shared mailbox' : 'Connect my mailbox'));
  const top = <TopBar title={title} icon="mail-outline" onBack={leave} />;
  if (failed || acc.isError) return <Screen>{top}<Failed error={(failed ?? acc.error)!} retry={() => router.replace({ pathname: '/mail/mailbox', params: { id, kind } })} /></Screen>;
  if (list == null || (shared && dir.isPending)) return <Screen>{top}<Loading /></Screen>;
  if (id && !old) return <Screen>{top}<View style={os.wrap}><Note tone="bad">{t('Mailbox not found')}</Note></View></Screen>;
  const rich = !!old && richSignature(old.signature);

  const save = async () => {
    setBusy(true);
    try {
      const body = {
        kind: shared ? 'SHARED' : 'PERSONAL', email: v.email, password: v.password, label: v.label, from_name: v.from_name, username: v.username,
        imap_host: v.imap_host, imap_port: Number(v.imap_port), smtp_host: v.smtp_host, smtp_port: Number(v.smtp_port), save_sent: v.save_sent,
        // A signature with the website's formatting is kept as it is unless it is changed here.
        signature: old && !sigTouched ? old.signature : v.signature.trim() ? plainToHtml(v.signature.trim()) : '',
        access: shared ? access.map((x) => ('role' in x.to ? { role: x.to.role } : 'user' in x.to ? { user_id: x.to.user } : null)).filter(Boolean) : undefined,
      };
      if (old) await api('PUT', `/api/mail/accounts/${old.id}`, body); else await api('POST', '/api/mail/accounts', body);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      void qc.invalidateQueries({ queryKey: ['mail-accounts'] }); void qc.invalidateQueries({ queryKey: ['mail-shared'] });
      setDirty(false);
      Alert.alert(t(old ? 'Mailbox saved' : 'Mailbox connected'));
      router.canGoBack() ? router.back() : router.replace('/mail');
    } catch (e) { Alert.alert(t('Not saved'), t((e as Error).message)); } finally { setBusy(false); }
  };

  return (
    <Screen>
      {top}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 30 }]} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
          <Card>
            <Field label={t('Email address')} required value={v.email} onChangeText={(x) => { set('email')(x); if (v.preset === 'cpanel' || !v.imap_host) fill(v.preset, x); }}
              keyboardType="email-address" autoCapitalize="none" autoCorrect={false} placeholder="name@company.com" textContentType="emailAddress" />
            <Field label={t('Password')} required={!old} value={v.password} onChangeText={set('password')} secureTextEntry autoCapitalize="none" autoCorrect={false}
              textContentType="password" placeholder={old ? t('Leave empty to keep the saved password') : undefined} />
            <Choose label={t('Mail host')} value={v.preset} onChange={(p) => { set('preset')(p); fill(p, v.email); }} options={PRESETS.map((p) => ({ value: p[0], label: t(p[1]), sub: p[2] || undefined }))} />
            <Field label={t('Name shown in the list')} value={v.label} onChangeText={set('label')} maxLength={60} placeholder={t(shared ? 'For example: Purchasing' : 'For example: My work email')} />
            <Field label={t('Sender name')} value={v.from_name} onChangeText={set('from_name')} maxLength={80} placeholder={t(shared ? 'For example: SpicyMeal Purchasing' : 'Your name')} />
            <Field label={t('User name')} value={v.username} onChangeText={set('username')} autoCapitalize="none" autoCorrect={false} placeholder={t('Usually the email address')} />
          </Card>
          <Card title={t('Servers')} right={<Button small kind="plain" icon={servers ? 'chevron-up' : 'chevron-down'} label={t(servers ? 'Hide' : 'Show')} onPress={() => setServers(!servers)} />}>
            {servers ? <>
              <Field label={t('Incoming server (IMAP)')} value={v.imap_host} onChangeText={set('imap_host')} autoCapitalize="none" autoCorrect={false} keyboardType="url" />
              <Choose label={t('Port')} value={v.imap_port} onChange={set('imap_port')} options={IMAP_PORTS.map((p) => ({ value: String(p), label: String(p) }))} />
              <Field label={t('Outgoing server (SMTP)')} value={v.smtp_host} onChangeText={set('smtp_host')} autoCapitalize="none" autoCorrect={false} keyboardType="url" />
              <Choose label={t('Port')} value={v.smtp_port} onChange={set('smtp_port')} options={SMTP_PORTS.map((p) => ({ value: String(p), label: String(p) }))} />
              <Toggle on={v.save_sent} onChange={(x) => set('save_sent')(x)} label={t('Keep a copy of sent email in the Sent folder (turn off if your mail host already does)')} />
            </> : <T size="sm" muted>{v.imap_host ? `${v.imap_host}:${v.imap_port} · ${v.smtp_host}:${v.smtp_port}` : t('Other (enter the servers)')}</T>}
          </Card>
          <Card title={t('Signature')}>
            {rich && !sigTouched ? <Note tone="info">{t('This signature has formatting from the website. It stays as it is unless you change it here.')}</Note> : null}
            <TextInput value={v.signature} onChangeText={(x) => { set('signature')(x); setSigTouched(true); }} multiline textAlignVertical="top" accessibilityLabel={t('Signature')}
              style={[s.sig, { fontFamily: font(lang), textAlign: lang === 'ar' ? 'right' : 'left' }]} />
          </Card>
          {shared ? (
            <Card title={t('Who can open it')}>
              <PeopleField value={access} onChange={(x) => { setAccess(x); setDirty(true); }} teams={false} />
              <T size="sm" muted>{t('The administrator can always open it.')}</T>
            </Card>
          ) : null}
          <T size="sm" muted>{t('The password is kept encrypted. The connection is checked before it is saved.')}</T>
        </ScrollView>
        <ActionBar>
          <Button icon="checkmark" label={t(old ? 'Check and save' : 'Check and connect')} onPress={() => void save()} busy={busy}
            disabled={!v.email.trim() || (!old && !v.password) || !v.imap_host.trim() || !v.smtp_host.trim()} style={{ flex: 1 }} />
        </ActionBar>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const s = StyleSheet.create({
  sig: { minHeight: 90, borderWidth: 1, borderColor: color.line2, borderRadius: radius.md, backgroundColor: color.panel, padding: space.md, fontSize: text.md, color: color.ink },
});
