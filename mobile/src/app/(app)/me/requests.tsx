// Advances, letters and documents, native (the website's MeRequests): what you have and asked for, and three
// requests: an advance, a letter, and a renewed document (photo or PDF) for HR.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { CustodyCard } from '@/components/HrCustody';
import { Badge, Button, Card, Loading, Note, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import type { Custody } from '@/lib/hr-core';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { DOC_KIND, hrStatus, LETTER_KIND, sar, type MyAdvances, type MyDoc, type MyLetters } from '@/lib/me-core';
import { warnStatus, type MyWarning } from '@/lib/review-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function MyRequests() {
  const { t, lang, user } = useSession();
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const staffId = user?.staff_id;
  const r = useQuery({
    queryKey: ['me', 'requests', staffId],
    queryFn: async () => {
      const [a, l, mw, me] = await Promise.all([
        api<MyAdvances>('GET', '/api/hr/me/advances'), api<MyLetters>('GET', '/api/hr/me/letters'), api<{ warnings: MyWarning[] }>('GET', '/api/hr/me/warnings'),
        staffId ? api<{ documents?: MyDoc[]; custody?: Custody }>('GET', `/api/hr/people/${staffId}`) : Promise.resolve({ documents: [] as MyDoc[], custody: undefined }),
      ]);
      return { a, l, warnings: mw.warnings, docs: me.documents ?? [], custody: me.custody };
    },
  });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const chev = lang === 'ar' ? 'chevron-back' : 'chevron-forward';
  const openReq = (id: number) => router.push({ pathname: '/me/request/[id]', params: { id: String(id) } });

  const askAdvance = () => setSheet({
    title: t('Ask for an advance'), ok: t('Send'), done: 'Sent', intro: t('It is repaid from your salary each month, starting the month after it is paid.'),
    fields: [{ name: 'amount', label: t('Amount (SAR)'), kind: 'decimal', required: true }, { name: 'months', label: t('Repay over (months)'), kind: 'number', required: true, value: '3' }, { name: 'reason', label: t('Reason'), kind: 'long', required: true }],
    save: async (v) => { await api('POST', '/api/hr/advances', { ...v, months: Number(v.months) }); },
  });
  const askLetter = () => setSheet({
    title: t('Ask for a letter'), ok: t('Send to HR'), done: 'Sent',
    fields: [
      { name: 'kind', label: t('Letter'), kind: 'choose', required: true, options: Object.entries(LETTER_KIND).map(([k, w]) => ({ value: k, label: t(w) })) },
      { name: 'lang', label: t('Language'), kind: 'choose', value: lang, options: [{ value: 'en', label: t('English') }, { value: 'ar', label: t('Arabic') }] },
      { name: 'addressee', label: t('Addressed to (optional)'), placeholder: t('To whom it may concern') },
      { name: 'reason', label: t('What it is for (optional)'), kind: 'long' },
    ],
    save: async (v) => { await api('POST', '/api/hr/letters', v); },
  });
  const uploadDoc = () => staffId && setSheet({
    title: t('Upload a renewed document'), ok: t('Send to HR'), done: 'Sent to HR',
    fields: [
      { name: 'kind', label: t('Document'), kind: 'choose', required: true, options: Object.entries(DOC_KIND).map(([k, w]) => ({ value: k, label: t(w) })) },
      { name: 'expiry_date', label: t('New expiry date'), kind: 'date' },
      { name: 'file', label: t('Photo or PDF'), kind: 'file', required: true },
    ],
    save: async (v, files) => { await api('POST', `/api/hr/people/${staffId}/documents`, { kind: v.kind, expiry_date: v.expiry_date, data: files.file.data, file_name: files.file.name }); },
  });

  return (
    <Screen>
      <TopBar title={t('Advances, letters and documents')} icon="document-text" onBack={back} />
      <ScrollView contentContainerStyle={s.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <View style={s.acts}>
          <Button small kind="plain" icon="cash-outline" label={t('Ask for an advance')} onPress={askAdvance} style={{ flexGrow: 1 }} />
          <Button small kind="plain" icon="mail-outline" label={t('Ask for a letter')} onPress={askLetter} style={{ flexGrow: 1 }} />
          {staffId ? <Button small kind="plain" icon="cloud-upload-outline" label={t('Upload a renewed document')} onPress={uploadDoc} style={{ flexGrow: 1 }} /> : null}
        </View>
        {r.isPending ? <Loading /> : r.isError ? (
          <View style={{ gap: space.md }}><Note tone="bad">{t(r.error.message)}</Note><Button label={t('Try again')} onPress={() => { void r.refetch(); }} /></View>
        ) : (
          <>
            <Card title={t('Advances')} bodyStyle={{ gap: 0 }}>
              {r.data.a.advances.length ? r.data.a.advances.map((x, i) => (
                <View key={i} style={s.line}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <T weight="700">{t('SAR')} {sar(x.amount_h)}</T>
                    <T size="xs" muted>{t('{n} months', { n: x.months })} · {t('Paid out')} {x.paid_date ? fmtDate(x.paid_date) : '—'}</T>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}><T size="xs" muted>{t('Still to repay (SAR)')}</T><T weight="700">{sar(x.left_h)}</T></View>
                </View>
              )) : <T muted>{t('No advances.')}</T>}
              {r.data.a.requests.map((x) => <ReqLine key={x.id} title={`${t('SAR')} ${sar(x.data.amount_h)}`} sub={fmtDateTime(x.created_at)} status={x.status} chev={chev} onPress={() => openReq(x.id)} />)}
            </Card>
            <CustodyCard c={r.data.custody} />
            <Card title={t('Letters')} bodyStyle={{ gap: 0 }}>
              {r.data.l.requests.map((x) => <ReqLine key={`r${x.id}`} title={t(LETTER_KIND[x.data.kind] ?? '')} sub={fmtDateTime(x.created_at)} status={x.status} chev={chev} onPress={() => openReq(x.id)} />)}
              {r.data.l.letters.map((x) => (
                <Pressable key={`l${x.id}`} onPress={() => router.push({ pathname: '/me/letter/[id]', params: { id: String(x.id) } })} style={({ pressed }) => [s.line, pressed && { backgroundColor: color.sunk }]} accessibilityRole="button">
                  <Ionicons name="document-text-outline" size={20} color={color.accent} />
                  <View style={{ flex: 1, gap: 2 }}><T weight="600">{x.title}</T><T size="xs" muted>{x.ref_no} · {fmtDateTime(x.issued_at)}</T></View>
                  <Ionicons name={chev} size={16} color={color.ink4} />
                </Pressable>
              ))}
              {!r.data.l.requests.length && !r.data.l.letters.length ? <T muted>{t('No letters yet.')}</T> : null}
            </Card>
            {r.data.warnings.length ? (
              <Card title={t('Written warnings')} bodyStyle={{ gap: 0 }}>
                {r.data.warnings.map((x) => {
                  const [w, tone] = warnStatus(x);
                  return (
                    <Pressable key={x.id} onPress={() => router.push({ pathname: '/hr/warning/[id]', params: { id: String(x.id) } })} style={({ pressed }) => [s.line, pressed && { backgroundColor: color.sunk }]} accessibilityRole="button">
                      <Ionicons name="document-text-outline" size={20} color={color.accent} />
                      <View style={{ flex: 1, gap: 2 }}><T weight="600">{t(x.level_label)}</T><T size="xs" muted>{x.ref_no} · {fmtDateTime(x.issued_at)}</T></View>
                      <Badge label={t(w)} tone={tone} />
                      <Ionicons name={chev} size={16} color={color.ink4} />
                    </Pressable>
                  );
                })}
              </Card>
            ) : null}
            <Card title={t('My documents')} bodyStyle={{ gap: 0 }}>
              {r.data.docs.length ? r.data.docs.map((d, i) => {
                const [w, tone] = hrStatus(d.status);
                return (
                  <View key={i} style={s.line}>
                    <View style={{ flex: 1, gap: 3 }}>
                      <T weight="600">{t(d.label)}</T>
                      <View style={s.badges}>
                        <T size="xs" muted>{t('Expires')} {d.expiry_date ? fmtDate(d.expiry_date) : '—'}</T>
                        {d.alert === 'EXPIRED' ? <Badge label={t('Expired')} tone="bad" /> : d.alert === 'SOON' ? <Badge label={t('Soon')} tone="warn" /> : null}
                      </View>
                    </View>
                    <Badge label={t(w)} tone={tone} />
                  </View>
                );
              }) : <T muted>{t('No documents in your file yet.')}</T>}
            </Card>
          </>
        )}
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void r.refetch(); Alert.alert(t(msg)); }} />
    </Screen>
  );
}

function ReqLine({ title, sub, status, chev, onPress }: { title: string; sub: string; status: string; chev: 'chevron-back' | 'chevron-forward'; onPress: () => void }) {
  const { t } = useSession();
  const [w, tone] = hrStatus(status);
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [s.line, pressed && { backgroundColor: color.sunk }]} accessibilityRole="button">
      <View style={{ flex: 1, gap: 2 }}><T weight="600">{title}</T><T size="xs" muted>{sub}</T></View>
      <Badge label={t(w)} tone={tone} />
      <Ionicons name={chev} size={16} color={color.ink4} />
    </Pressable>
  );
}

const s = StyleSheet.create({
  wrap: { padding: space.lg, gap: space.md, paddingBottom: 60 },
  acts: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  line: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, borderBottomWidth: 1, borderBottomColor: color.line },
  badges: { flexDirection: 'row', alignItems: 'center', gap: 6 },
});
