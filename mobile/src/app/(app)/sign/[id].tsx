// One document to sign (the website's #/sign/:id): the pages with the signatures already on them, my signature and
// date or name stamps dragged into place and saved, and the record: who was asked, who signed when, fingerprints.
// The pages are drawn in a WebView (src/lib/sign-view.ts); everything around them is native.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Directory, File, Paths } from 'expo-file-system';
import { router, useLocalSearchParams } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useRef, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Failed, os } from '@/components/OrdersUi';
import { PeopleField } from '@/components/PeoplePicker';
import { ScriptWebView, type WebViewHandle, type WebViewMessageEvent } from '@/components/ScriptWebView';
import { SignPad } from '@/components/SignPad';
import { Badge, Button, Card, Loading, Note, Screen, T, TopBar } from '@/components/ui';
import { api, API_URL, authHeaders } from '@/lib/api';
import { trApp } from '@/lib/apps';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { riyadhToday, type Option } from '@/lib/inbox-core';
import { useSession } from '@/lib/session';
import { markKind, partyState, SG_STATUS, shortHash, signActions, signedPdfName, type NewMark, type SignDoc, type SignStamp } from '@/lib/sign-core';
import { viewerHtml } from '@/lib/sign-view';
import { color, space } from '@/lib/theme';

type Msg = { type: 'ready' } | { type: 'pages'; n: number } | { type: 'pending'; n: number } | { type: 'save'; marks: NewMark[] } | { type: 'pdf'; base64: string } | { type: 'error'; message: string };

export default function SignDocScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, user, lang } = useSession();
  const qc = useQueryClient();
  const insets = useSafeAreaInsets();
  const q = useQuery({ queryKey: ['sign', 'one', id], queryFn: () => api<SignDoc>('GET', '/api/sign/docs/' + id) });
  const web = useRef<WebViewHandle>(null);
  const signature = useRef<string | null>(null);   // my saved signature as a data URL, fetched once
  const [pending, setPending] = useState(0);
  const [busy, setBusy] = useState('');
  const [pad, setPad] = useState(false);
  const [details, setDetails] = useState(false);
  const [ask, setAsk] = useState<Option[] | null>(null);
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const d = q.data;
  const a = d ? signActions(d) : null;
  const run = (js: string) => web.current?.injectJavaScript(`${js}; true;`);
  const refresh = async () => { await qc.invalidateQueries({ queryKey: ['sign'] }); };
  const act = async (what: string, fn: () => Promise<unknown>, say: string) => {
    setBusy(what);
    try { await fn(); await refresh(); if (say) Alert.alert(t(say)); } catch (e) { Alert.alert(t('Not saved'), t((e as Error).message)); } finally { setBusy(''); }
  };

  const onMessage = async (e: WebViewMessageEvent) => {
    let m: Msg;
    try { m = JSON.parse(e.nativeEvent.data) as Msg; } catch { return; }
    if (!d) return;
    if (m.type === 'pages' && d.pages == null) api('PUT', `/api/sign/docs/${d.id}/pages`, { pages: m.n }).catch(() => {});
    if (m.type === 'pending') setPending(m.n);
    if (m.type === 'error') { setBusy(''); Alert.alert(t('The file could not be shown'), m.message); }
    if (m.type === 'save') {
      if (!m.marks.length) { setBusy(''); return; }
      await act('save', () => api('POST', `/api/sign/docs/${d.id}/sign`, { marks: m.marks }), 'Saved');
      setPending(0);
    }
    if (m.type === 'pdf') {
      try {
        const dir = new Directory(Paths.cache, 'sign');
        if (!dir.exists) dir.create({ intermediates: true });
        const file = new File(dir, signedPdfName(d.title));
        if (file.exists) file.delete();
        await file.write(Uint8Array.from(atob(m.base64), (ch) => ch.charCodeAt(0)));
        if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device');
        await Sharing.shareAsync(file.uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: file.name });
      } catch (err) { Alert.alert(t((err as Error).message)); } finally { setBusy(''); }
    }
  };

  // my signature: the saved one, or drawn now on the pad
  const addSignature = async () => {
    if (!d) return;
    if (!signature.current && d.has_signature) {
      try {
        const r = await fetch(`${API_URL}/api/sign/me/signature`, { headers: authHeaders() });
        if (r.ok) signature.current = await new Promise<string>((ok, no) => { r.blob().then((b) => { const f = new FileReader(); f.onload = () => ok(String(f.result)); f.onerror = () => no(f.error); f.readAsDataURL(b); }).catch(no); });
      } catch { /* drawn below */ }
    }
    if (!signature.current) { setPad(true); return; }
    run(`window.sgAdd('SIGNATURE', ${JSON.stringify(signature.current)})`);
  };
  const addText = (text: string) => run(`window.sgAdd('TEXT', ${JSON.stringify(text).replace(/</g, '\\u003c')})`);
  // the company stamp: its picture is fetched with the sign-in and shown; the server copies the real one when saving
  const stampPictures = useRef<Record<number, string>>({});
  const placeStamp = async (st: SignStamp) => {
    try {
      if (!stampPictures.current[st.id]) {
        const r = await fetch(`${API_URL}/api/sign/stamps/${st.id}/image`, { headers: authHeaders() });
        if (!r.ok) throw new Error('This stamp is not available');
        stampPictures.current[st.id] = await new Promise<string>((ok, no) => { r.blob().then((b) => { const f = new FileReader(); f.onload = () => ok(String(f.result)); f.onerror = () => no(f.error); f.readAsDataURL(b); }).catch(no); });
      }
      run(`window.sgAdd('SIGNATURE', ${JSON.stringify(stampPictures.current[st.id])}, ${st.id})`);
    } catch (e) { Alert.alert(t((e as Error).message)); }
  };
  const addStamp = () => {
    const list = d?.stamps ?? [];
    if (!list.length) return;
    if (list.length === 1) { void placeStamp(list[0]); return; }
    Alert.alert(t('Which stamp?'), '', [...list.map((st) => ({ text: st.name, onPress: () => { void placeStamp(st); } })), { text: t('Cancel'), style: 'cancel' as const }]);
  };

  const askSheet = () => d && setAsk([]);
  const sendAsk = () => d && ask && act('ask', async () => {
    const users = ask.map((o) => ('user' in o.to ? o.to.user : undefined)).filter((u): u is number => typeof u === 'number');
    if (!users.length) throw new Error('Choose who should sign');
    await api('POST', `/api/sign/docs/${d.id}/ask`, { users });
    setAsk(null);
  }, 'Request sent');
  const finish = () => d && Alert.alert(t('Mark this document as finished?'), t('No more signatures can be added after this. Everyone asked to sign is told.'), [
    { text: t('Cancel'), style: 'cancel' }, { text: t('Finish'), onPress: () => { void act('finish', () => api('POST', `/api/sign/docs/${d.id}/finish`), 'Finished'); } }]);
  const decline = () => d && setSheet({ title: t('Decline to sign?'), ok: t('Decline'), done: 'Declined', fields: [{ name: 'reason', label: t('Why (the person who asked sees this)'), kind: 'long', required: true, max: 300 }],
    save: async (v) => { await api('POST', `/api/sign/docs/${d.id}/decline`, { reason: v.reason }); await refresh(); } });
  const cancel = () => d && setSheet({ title: t('Cancel this document?'), ok: t('Cancel the document'), done: 'Cancelled', danger: true, intro: t('The file and any signatures stay on record, marked as cancelled.'),
    fields: [{ name: 'reason', label: t('Reason'), required: true, max: 300 }], save: async (v) => { await api('POST', `/api/sign/docs/${d.id}/cancel`, { reason: v.reason }); await refresh(); } });
  const download = () => { setBusy('pdf'); run('window.sgExport()'); };

  const [statusLabel, statusTone] = d ? SG_STATUS[d.status] ?? ([d.status, 'plain'] as const) : (['', 'plain'] as const);
  const html = d ? viewerHtml({ api: API_URL, token: authHeaders().Authorization?.slice(7) ?? '', id: d.id, mime: d.mime, marks: d.marks, canSign: a?.sign ?? false, lang,
    labels: { load: t('Loading the pages…'), broken: t('The file could not be shown'), remove: t('Remove'), page: t('page') } }) : '';

  return (
    <Screen>
      <TopBar title={d?.title ?? t('Signatures')} icon="create" onBack={() => (router.canGoBack() ? router.back() : router.replace('/sign'))} />
      {q.isPending ? <Loading /> : q.isError ? <Failed error={q.error} retry={() => { void q.refetch(); }} /> : d && a ? (
        <View style={{ flex: 1 }}>
          <View style={s.head}>
            <Badge label={t(statusLabel)} tone={statusTone} />
            <T size="sm" muted style={{ flex: 1 }} numberOfLines={1}>{d.parties.length ? t('{a}/{b} signed', { a: d.parties.filter((p) => p.signed_at).length, b: d.parties.length }) : d.marks.length ? t(d.marks.length === 1 ? '1 signature' : '{n} signatures', { n: d.marks.length }) : t('None yet.')}</T>
            <Button small kind="plain" label={t('Details')} icon="information-circle" onPress={() => setDetails(true)} />
          </View>
          {/* the same signatures after a save: a new key redraws the pages with them */}
          <ScriptWebView key={d.marks.map((m) => m.id).join(',') + ':' + String(a.sign)} ref={web} source={{ html, baseUrl: API_URL }} originWhitelist={['*']} onMessage={(e) => { void onMessage(e); }}
            javaScriptEnabled domStorageEnabled={false} allowFileAccess={false} incognito style={{ flex: 1, backgroundColor: '#e9e4dc' }} />
          {a.sign ? (
            <View style={[s.tools, { paddingBottom: insets.bottom + space.sm }]}>
              {pending ? <>
                <T size="sm" muted style={{ flex: 1 }}>{t(pending === 1 ? '1 signature to save' : '{n} signatures to save', { n: pending })}</T>
                <Button small kind="plain" label={t('Clear')} onPress={() => { run('window.sgClearPending()'); }} />
                <Button small label={t('Save')} icon="checkmark" busy={busy === 'save'} onPress={() => { setBusy('save'); run('window.sgSave()'); }} />
              </> : <>
                <Button small label={t('Add my signature')} icon="create" onPress={() => { void addSignature(); }} style={{ flex: 1 }} />
                {d.stamps?.length ? <Button small kind="plain" label={t('Stamp')} icon="ribbon" onPress={addStamp} /> : null}
                <Button small kind="plain" label={t('Date')} onPress={() => addText(fmtDate(user?.today ?? riyadhToday()))} />
                <Button small kind="plain" label={t('Name')} onPress={() => addText(user?.name ?? '')} />
              </>}
            </View>
          ) : (
            <View style={[s.tools, { paddingBottom: insets.bottom + space.sm }]}><T size="sm" muted>{t(d.status === 'OPEN' ? 'Only the people asked may sign this document.' : 'This document is closed.')}</T></View>
          )}
        </View>
      ) : null}

      {/* the record and the actions */}
      <Modal visible={details && !!d} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setDetails(false)}>
        {d && a ? (
          <View style={{ flex: 1, backgroundColor: color.bg }}>
            <View style={s.sheetHead}>
              <T size="lg" weight="700" style={{ flex: 1 }} numberOfLines={2}>{d.title}</T>
              <Pressable onPress={() => setDetails(false)} hitSlop={12} accessibilityRole="button" accessibilityLabel={t('Close')}><Ionicons name="close" size={24} color={color.ink2} /></Pressable>
            </View>
            <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: insets.bottom + 40 }]}>
              {d.note ? <Note>{d.note}</Note> : null}
              <Card>
                <T size="sm" muted>{t('Uploaded by')}</T>
                <T>{`${d.created_by_name} · ${fmtDateTime(d.created_at)}`}</T>
                <T size="sm" muted>{t('File')}</T>
                <T>{`${d.mime === 'application/pdf' ? 'PDF' : t('Picture')}${d.pages ? ` · ${d.pages} ${t(d.pages === 1 ? 'page' : 'pages')}` : ''} · ${(d.size / 1024).toFixed(0)} KB`}</T>
                <T size="xs" muted>{`${t('Fingerprint')} ${shortHash(d.sha256)}`}</T>
              </Card>
              <Card title={t('Asked to sign')}>
                {d.parties.length ? d.parties.map((p) => { const [st, tone] = partyState(p); return (
                  <View key={p.id} style={s.line}>
                    <View style={{ flex: 1 }}>
                      <T weight="600">{p.name} <T size="xs" muted>{trApp(lang, p.role)}</T></T>
                      <T size="xs" muted>{p.signed_at ? fmtDateTime(p.signed_at) : p.declined_at ? p.decline_reason ?? '' : ''}</T>
                    </View>
                    <Badge label={t(st)} tone={tone} />
                  </View>
                ); }) : <T muted>{t('Nobody yet. Only you sign it, or ask someone below.')}</T>}
              </Card>
              <Card title={t('Signatures on the document')}>
                {d.marks.length ? d.marks.map((m) => (
                  <View key={m.id} style={s.line}>
                    <View style={{ flex: 1 }}>
                      <T weight="600">{`${m.name} · ${t(markKind(m))}${m.stamp_id && m.stamp_name ? ` (${m.stamp_name})` : ''} · ${t('page')} ${m.page}`}</T>
                      <T size="xs" muted>{`${fmtDateTime(m.signed_at)}${m.ip ? ' · ' + m.ip : ''} · ${shortHash(m.sha256)}`}</T>
                    </View>
                  </View>
                )) : <T muted>{t('None yet.')}</T>}
              </Card>
              {d.status === 'DONE' ? <Note tone="ok">{`${t('Finished')} ${fmtDateTime(d.done_at ?? '')}. ${t('Nothing more can be added.')}`}</Note> : null}
              {d.status === 'CANCELLED' ? <Note tone="bad">{`${t('Cancelled')} ${fmtDateTime(d.cancelled_at ?? '')}: ${d.cancel_reason ?? ''}`}</Note> : null}
              <View style={{ gap: space.sm }}>
                {a.download ? <Button label={t('Download the signed PDF')} icon="download" busy={busy === 'pdf'} onPress={() => { setDetails(false); download(); }} /> : null}
                {a.ask ? <Button kind="plain" label={t('Ask someone to sign')} icon="person-add" onPress={askSheet} /> : null}
                {a.finish ? <Button kind="plain" label={t('Mark as finished')} icon="checkmark-done" busy={busy === 'finish'} onPress={finish} /> : null}
                {a.decline ? <Button kind="plain" label={t('Decline to sign')} icon="close-circle" onPress={decline} /> : null}
                {a.cancel ? <Button kind="dark" label={t('Cancel the document')} icon="trash" onPress={cancel} /> : null}
              </View>
            </ScrollView>
            {/* who should sign */}
            <Modal visible={ask !== null} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setAsk(null)}>
              <View style={{ flex: 1, backgroundColor: color.bg }}>
                <View style={s.sheetHead}>
                  <T size="lg" weight="700" style={{ flex: 1 }}>{t('Ask someone to sign')}</T>
                  <Pressable onPress={() => setAsk(null)} hitSlop={12} accessibilityRole="button" accessibilityLabel={t('Close')}><Ionicons name="close" size={24} color={color.ink2} /></Pressable>
                </View>
                <View style={[os.wrap, { flex: 1 }]}>
                  <PeopleField value={ask ?? []} onChange={setAsk} groups={false} />
                  <T size="sm" muted>{t('Each person gets a notification with a link to this document.')}</T>
                  <Button label={t('Send the request')} icon="paper-plane" busy={busy === 'ask'} disabled={!ask?.length} onPress={() => { void sendAsk(); }} />
                </View>
              </View>
            </Modal>
            <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); setDetails(false); Alert.alert(t(msg)); }} />
          </View>
        ) : null}
      </Modal>
      <SignPad open={pad} onClose={() => setPad(false)} onDone={(image) => { setPad(false); signature.current = image; run(`window.sgAdd('SIGNATURE', ${JSON.stringify(image)})`); }} />
    </Screen>
  );
}

const s = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.sm, backgroundColor: color.panel, borderBottomWidth: 1, borderBottomColor: color.line },
  tools: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, paddingTop: space.sm, backgroundColor: color.panel, borderTopWidth: 1, borderTopColor: color.line },
  sheetHead: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingTop: space.lg, paddingBottom: space.sm },
  line: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: color.line },
});
