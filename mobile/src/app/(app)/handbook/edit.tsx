// Writing a handbook page, native (the website's #/handbook/new and #/handbook/edit/:id): the topic, the title and the text in
// English and Arabic. A manager saves a draft and sends it; the administrator publishes it or sends it back with a reason.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { Choose } from '@/components/Choose';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { HandbookText, ownSide } from '@/components/HandbookText';
import { useLeaveGuard } from '@/components/LeaveGuard';
import { ActionBar, Failed, os } from '@/components/OrdersUi';
import { Button, Card, Field, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { HB_TOPIC, hbChanged, hbComplete, hbForm, hbTitle, type HbForm, type HbList, type HbPage, type HbVersion, type Lang } from '@/lib/handbook-core';
import { useSession } from '@/lib/session';
import { space } from '@/lib/theme';

export default function HandbookEditScreen() {
  const { id, from } = useLocalSearchParams<{ id?: string; from?: string }>();
  const { t, lang, user } = useSession();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['handbook', 'edit', id ?? 'new', from ?? ''], gcTime: 0,
    queryFn: async (): Promise<{ page: HbPage | null; old: HbVersion | null; can_write: boolean }> => {
      if (!id) return { page: null, old: null, can_write: (await api<HbList>('GET', '/api/handbook?q=')).can_write };
      const page = await api<HbPage>('GET', `/api/handbook/${encodeURIComponent(id)}`);
      const old = from && page.can_write && !page.working ? await api<HbVersion>('GET', `/api/handbook/${encodeURIComponent(id)}/versions/${encodeURIComponent(from)}`) : null;
      return { page, old, can_write: page.can_write };
    },
  });
  const [saved, setSaved] = useState<HbForm | null>(null);
  const [f, setF] = useState<HbForm | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [look, setLook] = useState(false);
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const d = q.data, p = d?.page ?? null, w = p?.working ?? null, adm = user?.role === 'ADMIN';
  useEffect(() => {
    if (!d) return;
    if (saved && f && hbChanged(saved, f)) return; // keep what is typed
    const x = hbForm(d.page, d.old);
    setSaved(x); setF(x);
  }, [d]); // eslint-disable-line react-hooks/exhaustive-deps
  const leave = useLeaveGuard(!!(saved && f && hbChanged(saved, f)), 'Leave without saving?', 'Your changes are not saved yet.');
  const back = () => (router.canGoBack() ? router.back() : router.replace('/handbook'));
  if (d && (!d.can_write || p?.archived)) return <Redirect href={p?.live ? { pathname: '/handbook/[id]', params: { id: String(p.id) } } : '/handbook'} />;

  const set = (k: keyof HbForm) => (x: string) => setF((o) => (o ? { ...o, [k]: x } : o));
  const save = async (action: 'draft' | 'send' | 'publish') => {
    setBusy(action);
    try {
      const r = await api<{ id: number }>(p ? 'PUT' : 'POST', `/api/handbook${p ? `/${p.id}` : ''}`, { ...f, action, stamp: w?.stamp });
      setSaved(f); leave();
      Alert.alert(t(action === 'publish' ? 'The page is published' : action === 'send' ? 'Sent to the administrator' : 'Draft saved'));
      await qc.invalidateQueries({ queryKey: ['handbook'] });
      if (action === 'publish') router.replace({ pathname: '/handbook/[id]', params: { id: String(r.id) } });
      else if (action === 'send') back();
      else if (!p) router.replace({ pathname: '/handbook/edit', params: { id: String(r.id) } });
    } catch (e) { Alert.alert(t((e as Error).message)); } finally { setBusy(null); }
  };
  const act = (action: 'send' | 'publish') => {
    if (!hbComplete(f!)) { Alert.alert(t('Write the title and the text in English and Arabic first')); return; }
    if (action === 'send') { void save('send'); return; }
    Alert.alert(t('Publish this page?'), `${hbTitle(f!, lang)}\n\n${t('Every employee can read it at once, in English and Arabic.')}`, [{ text: t('Cancel'), style: 'cancel' }, { text: t('Publish'), onPress: () => { void save('publish'); } }]);
  };
  const drop = () => Alert.alert(t('Remove this draft?'), `${hbTitle(w!, lang)}\n\n${t(p?.live ? 'The new text is lost. The published page stays as it is.' : 'The page was never published, so its text is lost.')}`, [{ text: t('Cancel'), style: 'cancel' },
    { text: t('Remove the draft'), style: 'destructive', onPress: () => { void (async () => {
      setBusy('drop');
      try { await api('DELETE', `/api/handbook/${p!.id}/draft`); leave(); Alert.alert(t('Draft removed')); void qc.invalidateQueries({ queryKey: ['handbook', 'list'] }); back(); }
      catch (e) { Alert.alert(t((e as Error).message)); setBusy(null); }
    })(); } }]);
  const giveBack = () => setSheet({ title: t('Send this page back'), ok: t('Send back'), intro: `${hbTitle(w!, lang)}${saved && f && hbChanged(saved, f) ? `\n\n${t('Your own changes to the text are not kept.')}` : ''}`, done: 'Sent back to the writer',
    fields: [{ name: 'reason', label: t('What should change?'), kind: 'long', required: true, max: 300 }],
    save: async (v) => { await api('POST', `/api/handbook/${p!.id}/return`, { reason: v.reason }); } });
  const part = (l: Lang) => {
    const title = f![`title_${l}`], body = f![`body_${l}`];
    return <View key={l} style={{ gap: space.sm }}><T size="lg" style={ownSide(l, '700')}>{title || '—'}</T><HandbookText text={body} lang={l} /></View>;
  };
  const name = t(!p ? 'New handbook page' : p.live ? 'Change a handbook page' : 'Handbook page');

  return (
    <Screen>
      <TopBar title={t('Staff Handbook')} icon="document-text-outline" onBack={back} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled">
          <PageHead title={name} sub={t(p?.live ? 'Staff see the published page until the new text is published' : 'Staff see the page once the administrator publishes it')} icon="document-text-outline" />
          {q.isPending || (d && !f) ? <Loading /> : q.isError ? <Failed error={q.error} retry={() => { void q.refetch(); }} /> : f ? <>
            {w?.status === 'RETURNED' ? <Note tone="bad">{`${t('Sent back by the administrator:')} ${w.return_reason ?? ''}`}</Note> : null}
            {w?.status === 'WAITING' ? <Note tone="warn">{t(adm ? 'This page is waiting for you: publish it, or send it back with what should change.' : 'This page is waiting for the administrator. Saving it as a draft takes it back.')}</Note> : null}
            {d?.old ? <Note>{t('An earlier text is in the form. Check it, then save it.')}</Note> : null}
            <Card bodyStyle={{ gap: space.md }}>
              <Choose label={t('Topic')} value={f.topic} onChange={set('topic')} options={Object.entries(HB_TOPIC).map(([value, l]) => ({ value, label: t(l) }))} />
              {p?.live ? <Field label={t('What changed')} value={f.note} onChangeText={set('note')} maxLength={300} /> : null}
              <Field label={t('Title (English)')} dir="ltr" value={f.title_en} onChangeText={set('title_en')} maxLength={120} />
              <Field label={t('Text (English)')} dir="ltr" value={f.body_en} onChangeText={set('body_en')} maxLength={20000} tall />
              <Field label={t('Title (Arabic)')} dir="rtl" value={f.title_ar} onChangeText={set('title_ar')} maxLength={120} />
              <Field label={t('Text (Arabic)')} dir="rtl" value={f.body_ar} onChangeText={set('body_ar')} maxLength={20000} tall />
              <T size="sm" muted>{t('Start a line with “# ” for a heading, “- ” for a point and “1. ” for a numbered step. An empty line starts a new paragraph. Do not write passwords, salaries or anyone’s private details here: every employee reads this.')}</T>
            </Card>
            <View style={[os.row, { flexWrap: 'wrap' }]}>
              <Button small kind="plain" label={t(look ? 'Close the preview' : 'Preview')} onPress={() => setLook(!look)} />
              {w?.can_drop ? <Button small kind="plain" label={t('Remove the draft')} onPress={drop} busy={busy === 'drop'} disabled={busy != null} /> : null}
              {adm && w?.status === 'WAITING' ? <Button small kind="plain" label={t('Send back')} onPress={giveBack} disabled={busy != null} /> : null}
            </View>
            {look ? <Card title={t('Preview')} bodyStyle={{ gap: space.xl }}>{(['en', 'ar'] as const).map(part)}</Card> : null}
          </> : null}
        </ScrollView>
        {f ? (
          <ActionBar>
            <Button kind="plain" style={{ flex: 1 }} label={t('Save as a draft')} onPress={() => { void save('draft'); }} busy={busy === 'draft'} disabled={busy != null} />
            <Button style={{ flex: 1.4 }} label={t(adm ? 'Publish' : 'Send to be published')} onPress={() => act(adm ? 'publish' : 'send')} busy={busy === 'send' || busy === 'publish'} disabled={busy != null} />
          </ActionBar>
        ) : null}
      </KeyboardAvoidingView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); leave(); Alert.alert(t(msg)); void qc.invalidateQueries({ queryKey: ['handbook', 'list'] }); back(); }} />
    </Screen>
  );
}
