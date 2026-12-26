// A handbook page's text: headings, paragraphs, points and numbered steps, in the direction of its own language.
import { View } from 'react-native';
import { T } from '@/components/ui';
import { hbBlocks, type Lang } from '@/lib/handbook-core';
import { font, space } from '@/lib/theme';

/** Text that keeps its own language's side, direction and typeface, whatever the app's language is. */
export const ownSide = (lang: Lang, weight: '400' | '700' = '400') => ({ fontFamily: font(lang, weight), textAlign: lang === 'ar' ? 'right' : 'left', writingDirection: lang === 'ar' ? 'rtl' : 'ltr' }) as const;

export function HandbookText({ text, lang }: { text: string; lang: Lang }) {
  const side = ownSide(lang);
  return (
    <View style={{ gap: space.sm, direction: lang === 'ar' ? 'rtl' : 'ltr' }}>
      {hbBlocks(text).map((b, i) => (b.kind === 'heading' ? <T key={i} size="md" style={{ ...ownSide(lang, '700'), marginTop: i ? space.sm : 0 }}>{b.text}</T>
        : b.kind === 'text' ? <T key={i} style={{ ...side, lineHeight: 24 }}>{b.text}</T>
          : (
            <View key={i} style={{ flexDirection: 'row', gap: space.sm }}>
              <T style={{ minWidth: 20, lineHeight: 24, textAlign: 'center' }}>{b.kind === 'step' ? `${b.n}.` : '•'}</T>
              <T style={{ ...side, flex: 1, lineHeight: 24 }}>{b.text}</T>
            </View>
          )))}
    </View>
  );
}
