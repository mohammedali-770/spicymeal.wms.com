// Building blocks in the website's look (components.css): page head with a lacquer icon tile and a gold rule,
// cards with a gold-barred header, lacquer buttons with a red glow, dotted status badges, notes with a coloured edge.
import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import type { ComponentProps, ReactNode } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, TextInput, View, type TextInputProps, type TextStyle, type ViewStyle } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSession } from '@/lib/session';
import { color, company, font, grad, radius, shadow, space, TAP, text } from '@/lib/theme';

export type IconName = ComponentProps<typeof Ionicons>['name'];

export function Screen({ children, edges = [] }: { children: ReactNode; edges?: ('top' | 'bottom')[] }) {
  return <SafeAreaView edges={edges} style={s.screen}>{children}</SafeAreaView>;
}

type Weight = '400' | '500' | '600' | '700';
export function T({ children, style, muted, weight = '400', size = 'base', numberOfLines, color: c }: {
  children: ReactNode; style?: TextStyle | TextStyle[]; muted?: boolean; weight?: Weight; size?: keyof typeof text; numberOfLines?: number; color?: string;
}) {
  const { lang } = useSession();
  return (
    <Text numberOfLines={numberOfLines} style={[{ fontFamily: font(lang, weight), fontSize: text[size], lineHeight: Math.round(text[size] * 1.45), color: c ?? (muted ? color.ink3 : color.ink), textAlign: 'auto', writingDirection: 'auto' }, style]}>
      {children}
    </Text>
  );
}

// The company's name exactly as on its identity file: FIRST TASTE over الطعم الأول (658 x 222).
export function Wordmark({ tone = 'light', width = 180 }: { tone?: 'light' | 'dark'; width?: number }) {
  return (
    <Image source={tone === 'light' ? require('../../assets/wordmark-white.png') : require('../../assets/wordmark.png')}
      style={{ width, height: Math.round((width * 222) / 658) }} resizeMode="contain" accessibilityLabel="First Taste" />
  );
}

// The onyx bar at the top of every signed-in screen (Spicy Meal look): logo, the area's name, and the person's initials.
export function TopBar({ title, icon, onBack, exit }: { title: string; icon: IconName; onBack?: () => void; exit?: { label: string; onPress: () => void } }) {
  const { user, t, lang } = useSession();
  const insets = useSafeAreaInsets();
  const initials = (user?.name ?? '').split(/\s+/).filter((w) => w && !/^test$/i.test(w)).map((w) => w[0]).slice(0, 2).join('').toUpperCase() || '·';
  return (
    <View>
      <LinearGradient colors={grad.onyx.colors} locations={grad.onyx.locations} style={[s.bar, { paddingTop: insets.top + 8 }]}>
        {exit ? (
          <Pressable onPress={exit.onPress} accessibilityRole="button" accessibilityLabel={exit.label} hitSlop={8} style={({ pressed }) => [s.barPill, pressed && { opacity: 0.7 }]}>
            <Ionicons name="log-out-outline" size={18} color={color.onOnyx} style={lang === 'ar' ? undefined : { transform: [{ scaleX: -1 }] }} />
            <T weight="600" size="md" color={color.onOnyx}>{exit.label}</T>
          </Pressable>
        ) : onBack ? (
          <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel={t('Back')} hitSlop={8} style={({ pressed }) => [s.barLogo, s.barBack, pressed && { opacity: 0.7 }]}>
            <Ionicons name={lang === 'ar' ? 'chevron-forward' : 'chevron-back'} size={22} color={color.onOnyx} />
          </Pressable>
        ) : <View style={s.barLogo}><Image source={require('../../assets/spicy-meal-logo.png')} style={{ width: 28, height: 30 }} resizeMode="contain" accessibilityLabel="Spicy Meal" /></View>}
        <View style={s.barPill}>
          <LinearGradient colors={grad.lacquer.colors} locations={grad.lacquer.locations} style={s.barPillIcon}><Ionicons name={icon} size={14} color="#fff" /></LinearGradient>
          <T weight="600" size="md" color={color.onOnyx} numberOfLines={1}>{title}</T>
        </View>
        <View style={{ flex: 1 }} />
        <View style={s.avatar}><Text style={s.avatarText}>{initials}</Text></View>
      </LinearGradient>
      <LinearGradient colors={grad.goldEdge.colors} locations={grad.goldEdge.locations} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ height: 1 }} />
    </View>
  );
}

// Page title with the lacquer icon tile, a line under it, and the gold rule (the website's .page-head).
export function PageHead({ title, sub, icon, updatedAt, onRefresh, refreshing }: {
  title: string; sub?: string; icon: IconName; updatedAt?: string | null; onRefresh?: () => void; refreshing?: boolean;
}) {
  const { t } = useSession();
  return (
    <View style={{ gap: space.md, marginBottom: space.sm }}>
      <View style={[ui.row, { gap: space.md, alignItems: 'center' }]}>
        <LinearGradient colors={grad.lacquer.colors} locations={grad.lacquer.locations} style={[s.headIcon, shadow.glowRed]}>
          <Ionicons name={icon} size={24} color="#fff" />
        </LinearGradient>
        <View style={ui.grow}>
          <T size="xxxl" weight="600" style={{ lineHeight: 36, letterSpacing: -0.5 }}>{title}</T>
          {sub ? <T size="md" muted>{sub}</T> : null}
        </View>
      </View>
      {updatedAt ? (
        <View style={[ui.row, { gap: 6 }]}>
          <View style={s.dot} />
          <T size="xs" muted>{t('Updated')} {updatedAt}</T>
        </View>
      ) : null}
      {onRefresh ? <Button label={t('Refresh')} kind="plain" onPress={onRefresh} busy={refreshing} /> : null}
      <GoldRule />
    </View>
  );
}

export function GoldRule() {
  const { lang } = useSession();
  return <LinearGradient colors={grad.goldRule.colors} locations={grad.goldRule.locations} start={{ x: lang === 'ar' ? 1 : 0, y: 0 }} end={{ x: lang === 'ar' ? 0 : 1, y: 0 }} style={{ height: 1, marginTop: space.xs }} />;
}

// A small gold bar before a heading.
export function GoldBar({ h = 16 }: { h?: number }) {
  return <LinearGradient colors={grad.goldBar.colors} locations={grad.goldBar.locations} style={{ width: 3, height: h, borderRadius: 2 }} />;
}

export function SectionTitle({ children, extra }: { children: ReactNode; extra?: ReactNode }) {
  return (
    <View style={[ui.row, { gap: 10, marginTop: space.lg }]}>
      <GoldBar />
      <T size="lg" weight="600">{children}</T>
      {extra}
    </View>
  );
}

export function Button({ label, onPress, kind = 'primary', busy, disabled, style, icon, small, company: co }: {
  label: string; onPress: () => void; kind?: 'primary' | 'dark' | 'plain'; busy?: boolean; disabled?: boolean; style?: ViewStyle; icon?: IconName; small?: boolean;
  company?: boolean; // the First Taste look (sign-in and unlock only)
}) {
  const { lang } = useSession();
  const fg = kind === 'primary' ? '#fff' : kind === 'dark' ? color.gold200 : color.ink;
  const G = co ? company.grad : grad;
  const g = kind === 'primary' ? G.lacquer : kind === 'dark' ? G.onyx : G.satin;
  const h = small ? 34 : TAP;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!(disabled || busy), busy: !!busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [
        { borderRadius: small ? radius.sm : radius.lg, opacity: disabled ? 0.45 : 1, transform: [{ scale: pressed ? 0.97 : 1 }] },
        kind === 'primary' && !disabled ? (co ? company.shadow.glowRed : shadow.glowRed) : kind === 'dark' ? shadow.onyx : shadow.btn,
        style,
      ]}
    >
      <LinearGradient
        colors={g.colors}
        locations={g.locations}
        style={[s.btn, { minHeight: h, borderRadius: small ? radius.sm : radius.lg, paddingHorizontal: small ? 11 : 24 },
          kind === 'plain' && { borderWidth: 1, borderColor: color.line2 },
          kind === 'dark' && { borderWidth: 1, borderColor: 'rgba(212,175,55,0.45)' }]}
      >
        {busy ? <ActivityIndicator color={fg} /> : (
          <>
            {icon ? <Ionicons name={icon} size={small ? 15 : 18} color={fg} /> : null}
            <Text style={{ color: fg, fontFamily: font(lang, '600'), fontSize: small ? text.sm : text.md }}>{label}</Text>
          </>
        )}
      </LinearGradient>
    </Pressable>
  );
}

// A card; with a title it gets the website's header row (gold bar, title, something on the right, line under it).
export function Card({ children, title, right, style, edge, bodyStyle }: {
  children?: ReactNode; title?: ReactNode; right?: ReactNode; style?: ViewStyle; edge?: string; bodyStyle?: ViewStyle;
}) {
  return (
    <View style={[s.card, shadow.card, edge ? { borderStartWidth: 3, borderStartColor: edge } : null, style]}>
      {title ? (
        <View style={s.cardHead}>
          <View style={[ui.row, { gap: 10, flexShrink: 1 }]}>
            <GoldBar h={15} />
            {typeof title === 'string' ? <T size="md" weight="600" style={{ flexShrink: 1 }}>{title}</T> : title}
          </View>
          {right}
        </View>
      ) : null}
      {children ? <View style={[s.cardBody, bodyStyle]}>{children}</View> : null}
    </View>
  );
}
export function CardDivider() {
  return <View style={{ height: 1, backgroundColor: color.line, marginHorizontal: -space.xl }} />;
}

// dir: a text of one language keeps its own direction whatever the app's language is (an English and an Arabic field side by side).
// tall: a long text, several lines high from the start.
export function Field({ label, required, dir, tall, ...props }: TextInputProps & { label: string; required?: boolean; dir?: 'ltr' | 'rtl'; tall?: boolean }) {
  const { lang } = useSession();
  const rtl = dir ? dir === 'rtl' : lang === 'ar';
  return (
    <View style={{ gap: 6 }}>
      <T size="sm" weight="500" color={color.ink2}>{label}{required ? <Text style={{ color: color.accent }}> *</Text> : null}</T>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={color.ink4}
        style={[s.input, { textAlign: rtl ? 'right' : 'left', fontFamily: font(dir ? (rtl ? 'ar' : 'en') : lang) }, dir ? { writingDirection: dir } : null, tall ? s.tall : null]}
        multiline={tall}
        {...props}
      />
    </View>
  );
}

const TONES = {
  plain: { bg: color.chip, fg: color.ink2 },
  ok: { bg: color.okSoft, fg: color.ok },
  bad: { bg: color.badSoft, fg: color.bad },
  info: { bg: color.infoSoft, fg: color.info },
  warn: { bg: color.warnSoft, fg: color.warn },
  teal: { bg: color.tealSoft, fg: color.teal },
  violet: { bg: color.violetSoft, fg: color.violet },
  navy: { bg: color.navySoft, fg: color.navy },
  gold: { bg: color.goldSoft, fg: color.goldInk },
} as const;
export type Tone = keyof typeof TONES;

// Status badge with a dot (the website's .badge.b-*); without a dot for tags such as Warehouse / Factory.
export function Badge({ label, tone = 'plain', dot = true }: { label: string; tone?: Tone; dot?: boolean }) {
  const { lang } = useSession();
  const c = TONES[tone];
  return (
    <View style={[s.badge, { backgroundColor: c.bg }]}>
      {dot ? <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: c.fg }} /> : null}
      <Text style={{ color: c.fg, fontSize: text.xs, fontFamily: font(lang, '500') }}>{label}</Text>
    </View>
  );
}

// Warehouse or factory, coloured like the website's source tags.
export function SourceTag({ code }: { code: string }) {
  const { t } = useSession();
  const factory = code?.toUpperCase().startsWith('F');
  return <Badge dot={false} tone={factory ? 'gold' : 'navy'} label={factory ? t('Factory') : t('Warehouse')} />;
}

// A note with a coloured edge (the website's .note), optionally with a small button on the end.
export function Note({ children, tone = 'gold', action }: { children: ReactNode; tone?: 'gold' | 'warn' | 'bad' | 'ok' | 'info'; action?: ReactNode }) {
  const m = {
    gold: { edge: color.gold400, bg: color.goldTint, fg: color.ink2 },
    warn: { edge: color.warn, bg: color.warnSoft, fg: '#6a3f06' },
    bad: { edge: color.bad, bg: color.badSoft, fg: '#8f1427' },
    ok: { edge: color.ok, bg: color.okSoft, fg: '#1b5f2e' },
    info: { edge: color.info, bg: color.infoSoft, fg: '#0d4a86' },
  }[tone];
  return (
    <View accessibilityRole="alert" style={[s.note, { borderStartColor: m.edge, backgroundColor: m.bg }]}>
      <T weight="600" color={m.fg} style={{ flex: 1 }}>{children}</T>
      {action}
    </View>
  );
}

export function Loading() {
  return <View style={s.center}><ActivityIndicator size="large" color={color.accent} /></View>;
}

export const ui = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  grow: { flex: 1 },
  stack: { gap: space.md },
});

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingBottom: 10 },
  barLogo: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(212,175,55,0.6)' },
  barPill: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 38, paddingStart: 5, paddingEnd: 14, borderRadius: 19, backgroundColor: 'rgba(255,255,255,0.09)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', flexShrink: 1 },
  barBack: { backgroundColor: 'rgba(255,255,255,0.09)', borderColor: 'rgba(255,255,255,0.18)' },
  barPillIcon: { width: 28, height: 28, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  avatar: { width: 34, height: 34, borderRadius: 17, borderWidth: 1.5, borderColor: color.gold400, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.06)' },
  avatarText: { color: color.gold200, fontSize: 12, fontWeight: '700' },
  headIcon: { width: 52, height: 52, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: color.ok, boxShadow: '0 0 6px rgba(26,127,55,0.7)' },
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 },
  card: { backgroundColor: color.panel, borderRadius: radius.lg, borderWidth: 1, borderColor: color.line, overflow: 'hidden' },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, minHeight: 54, paddingVertical: 13, paddingHorizontal: space.xl, borderBottomWidth: 1, borderBottomColor: color.line },
  cardBody: { paddingVertical: space.lg, paddingHorizontal: space.xl, gap: space.md },
  input: { minHeight: 42, borderWidth: 1, borderColor: color.line2, borderRadius: radius.md, paddingHorizontal: 11, fontSize: text.base, color: color.ink, backgroundColor: '#fff', boxShadow: 'inset 0 1px 2px rgba(52,38,22,0.07)' },
  tall: { minHeight: 180, paddingVertical: 10, textAlignVertical: 'top' },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 22, paddingHorizontal: 9, borderRadius: radius.full, alignSelf: 'flex-start' },
  note: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 12, paddingHorizontal: 14, borderStartWidth: 3, borderRadius: radius.lg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
