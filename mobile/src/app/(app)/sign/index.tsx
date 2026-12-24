// Signatures (the website's #/sign): the documents I uploaded or was asked to sign, upload a new one, and my saved
// signature. Opening a document goes to /sign/[id], where the signature is placed on the page.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { SignPad } from '@/components/SignPad';
import { Stat, Stats } from '@/components/StockUi';
import { Badge, Button, Card, Loading, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { useSession } from '@/lib/session';
import { SG_STATUS, signCount, signFileProblem, titleFromName, type SignList, type SignRow } from '@/lib/sign-core';
import { color } from '@/lib/theme';

export default function SignDocs() {
  const { t, user } = useSession();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['sign'], queryFn: () => api<SignList>('GET', '/api/sign/docs') });
  useFocusEffect(useCallback(() => { void q.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const [pad, setPad] = useState(false);
  const d = q.data;

  const upload = () => setSheet({
    title: t('Upload a document to sign'), ok: t('Upload'), done: 'Uploaded. Now place your signature on it.',
    intro: t('A PDF or a picture (JPEG or PNG), at most 3 MB. The file itself is never changed: every signature is kept beside it.'),
    fields: [
      { name: 'file', label: t('File (PDF or picture)'), kind: 'file', required: true },
      { name: 'title', label: t('Title'), max: 160, placeholder: t('What this document is (the file name if left empty)') },
      { name: 'note', label: t('Note for the signers (optional)'), kind: 'long', max: 500 },
    ],
    save: async (v, files) => {
      const f = files.file;
      const bad = signFileProblem(f.data);
      if (bad) throw new Error(bad);
      const r = await api<{ id: number }>('POST', '/api/sign/docs', { title: v.title?.trim() || titleFromName(f.name), note: v.note, data: f.data });
      await qc.invalidateQueries({ queryKey: ['sign'] });
      router.push({ pathname: '/sign/[id]', params: { id: String(r.id) } });
    },
  });
  const mine = () => {
    if (!d?.has_signature) { setPad(true); return; }
    Alert.alert(t('My signature'), t('Your signature is only placed where you put it yourself. Nobody else can use it.'), [
      { text: t('Draw it again'), onPress: () => setPad(true) },
      { text: t('Remove'), style: 'destructive', onPress: () => { api('DELETE', '/api/sign/me/signature').then(() => { Alert.alert(t('Signature removed')); void q.refetch(); }).catch((e: Error) => Alert.alert(t(e.message))); } },
      { text: t('Close'), style: 'cancel' },
    ]);
  };

  const row = (x: SignRow) => {
    const n = signCount(x);
    const [label, tone] = SG_STATUS[x.status] ?? [x.status, 'plain'];
    return (
      <Pressable key={x.id} accessibilityRole="link" onPress={() => router.push({ pathname: '/sign/[id]', params: { id: String(x.id) } })} style={({ pressed }) => pressed && { opacity: 0.6 }}>
        <Card>
          <View style={os.row}>
            <T weight="700" style={{ flex: 1 }} numberOfLines={2}>{x.title}</T>
            <Badge label={t(label)} tone={tone} />
          </View>
          <T size="sm" muted>{`${x.created_by_name} · ${fmtDate(x.created_at)}${n ? ' · ' + t(n[0], n[1]) : ''}`}</T>
          {x.to_sign ? <Badge label={t('Waiting for your signature')} tone="warn" /> : null}
        </Card>
      </Pressable>
    );
  };
  const waiting = (d?.docs ?? []).filter((x) => x.to_sign), rest = (d?.docs ?? []).filter((x) => !x.to_sign);

  return (
    <Screen>
      <TopBar title={t('Signatures')} icon="create" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 60 }]}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }} tintColor={color.accent} />}>
        <T muted>{t('Upload a document, put your signature on it, and ask others to sign it. Every signature is kept with who signed, when and where.')}</T>
        <View style={os.row}>
          <Button small label={t('Upload a document')} icon="cloud-upload" onPress={upload} style={{ flex: 1 }} />
          <Button small kind="plain" label={t('My signature')} icon="create" onPress={mine} style={{ flex: 1 }} />
        </View>
        {q.isPending ? <Loading /> : q.isError ? <Failed error={q.error} retry={() => { void q.refetch(); }} /> : d ? <>
          <Stats>
            <Stat value={String(d.to_sign)} label={t('Waiting for my signature')} hot={d.to_sign > 0} />
            <Stat value={String(d.open)} label={t('Open documents')} />
            <Stat value={String(d.done)} label={t('Finished')} />
          </Stats>
          {waiting.length ? <T weight="700">{t('Waiting for my signature')}</T> : null}
          {waiting.map(row)}
          {waiting.length && rest.length ? <T weight="700">{t('Other documents')}</T> : null}
          {rest.map(row)}
          {!d.docs.length ? <Empty icon="create-outline" text={t('No documents yet. Upload a PDF or a picture to sign it.')} /> : null}
          <T size="xs" muted>{t(user?.role === 'ADMIN' ? 'Only the person who uploaded a document and the people asked to sign it can open it.' : 'Only the person who uploaded a document and the people asked to sign it can open it; the administrator sees all documents.')}</T>
        </> : null}
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); Alert.alert(t(msg)); }} />
      <SignPad open={pad} forceKeep onClose={() => setPad(false)} onDone={() => { setPad(false); Alert.alert(t('Signature saved')); void q.refetch(); }} />
    </Screen>
  );
}
