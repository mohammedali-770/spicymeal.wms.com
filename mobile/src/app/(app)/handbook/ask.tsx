// Ask the handbook (the website's #/handbook/ask): a question answered by Claude from the published handbook pages only,
// naming the pages it read. When they do not answer it, it says so.
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Pressable } from 'react-native';
import { AskChat } from '@/components/AskChat';
import { Failed } from '@/components/OrdersUi';
import { Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { askHandbook, hbTitle, type HbList, type HbTurn } from '@/lib/handbook-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

export default function AskHandbook() {
  const { t, lang } = useSession();
  const q = useQuery({ queryKey: ['handbook', 'list', ''], queryFn: () => api<HbList>('GET', '/api/handbook?q=') });
  const d = q.data;
  if (q.isError && !d) return <Screen><TopBar title={t('Ask the handbook')} icon="document-text-outline" onBack={() => (router.canGoBack() ? router.back() : router.replace('/handbook'))} /><Failed error={q.error} retry={() => { void q.refetch(); }} /></Screen>;
  return (
    <AskChat<HbTurn> title={t('Ask the handbook')} sub={t('Answers come only from the published pages of the staff handbook')} icon="document-text-outline" home="/handbook"
      kept={askHandbook} max={1000} examples={(d?.pages ?? []).slice(0, 4).map((p) => t('What does the handbook say about “{title}”?', { title: hbTitle(p, lang) }))}
      on={!!d?.ask_ready} off={d ? t(d.total ? 'Questions are not switched on. You can still read and search the pages.' : 'No page is published yet.') : null}
      foot={t('An answer can be wrong. Open the page it names before you act on it. The ERP does not save your question.')}
      send={async (question, history) => {
        const r = await api<{ found: boolean; answer: string; pages: HbTurn['pages'] }>('POST', '/api/handbook/ask', { question, history });
        return r.found ? { text: r.answer, pages: r.pages } : { text: t('The handbook does not answer this. Ask your manager.') };
      }}
      under={(m) => (m.pages?.length ? <>
        <T size="sm" muted>{t('From:')}</T>
        {m.pages.map((p) => (
          <Pressable key={p.id} accessibilityRole="link" hitSlop={6} onPress={() => router.push({ pathname: '/handbook/[id]', params: { id: String(p.id) } })}>
            <T size="sm" weight="600" color={color.accent}>{hbTitle(p, lang)}</T>
          </Pressable>
        ))}
      </> : null)} />
  );
}
