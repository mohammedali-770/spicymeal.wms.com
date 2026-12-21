// A letter from HR, native (the website's HrLetter): the company, the reference and date, and the text,
// right to left when the letter is in Arabic.
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Button, Loading, Note, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import type { Letter } from '@/lib/me-core';
import { useSession } from '@/lib/session';
import { color, shadow, space } from '@/lib/theme';

export default function LetterScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useSession();
  const r = useQuery({ queryKey: ['me', 'letter', id], queryFn: () => api<Letter>('GET', `/api/hr/letters/${id}`) });
  const back = () => (router.canGoBack() ? router.back() : router.replace('/me/requests'));
  const top = <TopBar title={t('Letter')} icon="document-text" onBack={back} />;
  if (r.isPending) return <Screen>{top}<Loading /></Screen>;
  if (r.isError) return <Screen>{top}<View style={{ padding: space.lg, gap: space.md }}><Note tone="bad">{t(r.error.message)}</Note><Button label={t('Try again')} onPress={() => { void r.refetch(); }} /></View></Screen>;
  const l = r.data;
  const rtl = l.lang === 'ar';
  const align = { textAlign: rtl ? 'right' : 'left', writingDirection: rtl ? 'rtl' : 'ltr' } as const;
  return (
    <Screen>
      {top}
      <ScrollView contentContainerStyle={s.wrap}>
        <View style={[s.paper, shadow.card]}>
          <View style={s.head}>
            <T weight="700" style={{ flex: 1 }}>{l.company}</T>
            <View style={{ alignItems: 'flex-end' }}><T size="sm">{l.ref_no}</T><T size="sm" muted>{fmtDate(l.date)}</T></View>
          </View>
          <T weight="700" size="lg" style={align}>{l.title}</T>
          <T style={[{ lineHeight: 26 }, align]}>{l.body}</T>
          <View style={{ marginTop: space.xxl }}>
            <T weight="600" style={align}>{l.signatory || l.issued_by_name || ''}</T>
            <T muted style={align}>{rtl ? 'الموارد البشرية' : 'Human Resources'}</T>
          </View>
        </View>
      </ScrollView>
    </Screen>
  );
}

const s = StyleSheet.create({
  wrap: { padding: space.lg, paddingBottom: 60 },
  paper: { backgroundColor: '#fff', borderRadius: 12, padding: space.xl, gap: space.lg, borderWidth: 1, borderColor: color.line },
  head: { flexDirection: 'row', gap: space.md, paddingBottom: space.md, borderBottomWidth: 2, borderBottomColor: color.gold400 },
});
