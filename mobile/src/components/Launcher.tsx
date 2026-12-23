// The website's launcher (#/panel) for the phone: a greeting, a search box, and one tile per application the
// person's role can open. A tile opens the application's screens; an application with one screen opens it.
import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { router, type Href } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Screen as ScreenView, T, TopBar, ui } from '@/components/ui';
import { ordersRoute } from '@/lib/orders-core';
import { stockRoute } from '@/lib/stock-core';
import { buyRoute } from '@/lib/buy-core';
import { mailRoute } from '@/lib/mail-core';
import { maintRoute } from '@/lib/maint-reg-core';
import { hrRoute } from '@/lib/hr-core';
import { payRoute } from '@/lib/pay-core';
import { rcRoute } from '@/lib/rc-core';
import { setupRoute } from '@/lib/setup-core';
import { bankRoute } from '@/lib/bank-core';
import { booksRoute } from '@/lib/books-core';
import { payRepRoute } from '@/lib/payrep-core';
import { finStockRoute } from '@/lib/finstock-core';
import { prodRoute } from '@/lib/prod-core';
import { reportRoute } from '@/lib/report-core';
import { siRoute } from '@/lib/si-core';
import { crmRoute } from '@/lib/crm-core';
import { mktRoute } from '@/lib/mkt-core';
import { mscRoute } from '@/lib/msc-core';
import { smaRoute } from '@/lib/sma-core';
import { schedRoute } from '@/lib/sched-core';
import { adminRoute } from '@/lib/admin-core';
import { admin2Route } from '@/lib/admin2-core';
import { grRoute } from '@/lib/gr-core';
import { quotesRoute } from '@/lib/quotes-core';
import { posOfficeRoute } from '@/lib/posoffice-core';
import { staffRoute } from '@/lib/staff-core';
import { appList, inkFor, ionFor, toneFor, trApp, type App, type Screen } from '@/lib/apps';
import { useSession } from '@/lib/session';
import { color, font, grad, radius, shadow, space, text } from '@/lib/theme';

// The POS till lives only in the app (the website has the office side of it), so it gets a tile of its own.
const POS_HREF = '#app/pos';
const POS_APP: App = { id: 'pos', name: 'POS till', icon: 'money', desc: 'Sell at the counter on this iPad', single: true, sections: [], screens: [[POS_HREF, 'POS till', 'money']] };
const POS_ROLES = ['BRANCH', 'ADMIN'];

// Screens already built into the app open natively; every other screen opens the website inside the app.
// As more screens are built natively, they are added here.
const NATIVE: Record<string, Record<string, Href>> = {
  DRIVER: { '#/home': '/driver', '#/tasks': '/driver/tasks', '#/me/clock': '/driver/clock', '#/maintenance': '/maint', '#/maintenance/new': '/maint/new' },
  EMPLOYEE: { '#/home': '/home/clock' },
  ALL: { '#/me/clock': '/home/clock', '#/inbox': '/inbox', '#/calendar': '/calendar',
    '#/me/attendance': '/me/attendance', '#/me/leave': '/me/leave', '#/me/payslips': '/me/payslips', '#/me/requests': '/me/requests' },
  // My Day covers the branch's and the warehouse manager's overview; other roles' overviews still open the website.
  BRANCH: { '#/home': '/home', [POS_HREF]: '/pos', '#/maintenance': '/maint', '#/maintenance/new': '/maint/new' },
  WAREHOUSE_MANAGER: { '#/home': '/home', '#/maintenance': '/maint', '#/maintenance/new': '/maint/new' },
  // Maintenance: the supervisor's overview and job list, the technician's jobs.
  MAINT_SUPERVISOR: { '#/home': '/maint', '#/jobs': '/maint/jobs', '#/maintenance/new': '/maint/new' },
  TECHNICIAN: { '#/home': '/maint' },
  // The office overviews and Cash Collection.
  ADMIN: { [POS_HREF]: '/pos', '#/home': '/office', '#/cash': '/cash' },
  ACCOUNTANT: { '#/home': '/office', '#/cash': '/cash' },
  CFO: { '#/home': '/office', '#/cash': '/cash' },
  HR_MANAGER: { '#/home': '/office' },
  CASH_COLLECTOR: { '#/home': '/cash' },
  GR_OFFICER: { '#/home': '/gr' },
};
export const openScreen = (href: string, role?: string) => {
  const native = role ? NATIVE[role]?.[href] ?? NATIVE.ALL[href] : undefined;
  // Orders & Delivery, Inventory, Purchasing, Email, Maintenance and HR screens, with their parameters
  const orders = native ? null : ordersRoute(href, role) ?? stockRoute(href, role) ?? buyRoute(href, role) ?? mailRoute(href) ?? maintRoute(href, role) ?? hrRoute(href, role) ?? payRoute(href, role) ?? rcRoute(href, role) ?? setupRoute(href, role) ?? bankRoute(href, role) ?? payRepRoute(href, role) ?? booksRoute(href, role) ?? finStockRoute(href, role) ?? prodRoute(href, role) ?? reportRoute(href, role) ?? siRoute(href, role) ?? crmRoute(href, role) ?? mktRoute(href, role) ?? mscRoute(href, role) ?? smaRoute(href, role) ?? staffRoute(href, role) ?? schedRoute(href, role) ?? adminRoute(href, role) ?? admin2Route(href, role) ?? posOfficeRoute(href, role) ?? quotesRoute(href, role) ?? grRoute(href, role);
  if (native) router.navigate(native);
  else if (orders) router.navigate(orders as Href);
  else router.push({ pathname: '/web', params: { to: href } });
};
export const openApp = (a: App, role?: string) => (a.single ? openScreen(a.screens[0][0], role) : router.push({ pathname: '/apps/[id]', params: { id: a.id } }));

export function Jewel({ id, icon, size = 44 }: { id: string; icon: string; size?: number }) {
  const [a, b] = toneFor(id);
  return (
    <LinearGradient colors={[a, b]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[s.jewel, { width: size, height: size, borderRadius: size * 0.3 }]}>
      <Ionicons name={ionFor(icon)} size={size * 0.5} color={inkFor(id)} />
    </LinearGradient>
  );
}

export function Launcher() {
  const { user, lang } = useSession();
  const [q, setQ] = useState('');
  const apps = useMemo(() => (user ? [...(POS_ROLES.includes(user.role) ? [POS_APP] : []), ...appList(user)] : []), [user]);
  const tr = (w: string, n?: number) => trApp(lang, w, n);
  const hour = Number(new Date().toLocaleString('en-GB', { timeZone: 'Asia/Riyadh', hour: '2-digit', hour12: false }));
  const hello = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  const w = q.trim().toLowerCase();
  const has = (x: string) => x.toLowerCase().includes(w) || tr(x).toLowerCase().includes(w);
  const hitApps = w ? apps.filter((a) => has(a.name) || (a.desc && has(a.desc))) : apps;
  const hitScreens: [Screen, App][] = w ? apps.flatMap((a) => (a.single ? [] : a.screens.filter((n) => has(n[1])).map((n) => [n, a] as [Screen, App]))) : [];

  return (
    <View style={{ gap: space.md }}>
      <LinearGradient colors={grad.stage.colors} locations={grad.stage.locations} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.hero}>
        <T size="xs" weight="600" color="rgba(255,236,200,0.8)" style={{ letterSpacing: 1.5 }}>SPICY MEAL ERP</T>
        <T size="xxl" weight="400" color="#fff">{tr(hello)}{lang === 'ar' ? '،' : ','} <T size="xxl" weight="700" color="#fff">{user?.name}</T></T>
        <View style={s.search}>
          <Ionicons name="search" size={18} color={color.ink3} />
          <TextInput
            value={q} onChangeText={setQ} placeholder={tr('Search applications and screens')} placeholderTextColor={color.ink3}
            style={[s.searchInput, { fontFamily: font(lang, '400'), textAlign: lang === 'ar' ? 'right' : 'left' }]}
            autoCorrect={false} autoCapitalize="none" returnKeyType="search" accessibilityLabel={tr('Search applications and screens')}
          />
          {q ? <Pressable onPress={() => setQ('')} hitSlop={10} accessibilityLabel="Clear"><Ionicons name="close-circle" size={18} color={color.ink3} /></Pressable> : null}
        </View>
      </LinearGradient>

      {!hitApps.length && !hitScreens.length ? <T muted style={{ textAlign: 'center', marginTop: space.lg }}>{tr('Nothing matches — try another word.')}</T> : null}

      {hitApps.length ? <Heading label={tr('Applications')} /> : null}
      <View style={s.grid}>
        {hitApps.map((a) => (
          <Pressable key={a.id} onPress={() => openApp(a, user?.role)} accessibilityRole="button" accessibilityLabel={tr(a.name)}
            style={({ pressed }) => [s.tile, pressed && { transform: [{ scale: 0.98 }], opacity: 0.92 }]}>
            <Jewel id={a.id} icon={a.icon} />
            <T weight="600" size="md" numberOfLines={2}>{tr(a.name)}</T>
            {a.desc ? <T size="xs" muted numberOfLines={2}>{tr(a.desc)}</T> : null}
            <View style={[ui.row, { marginTop: 'auto', paddingTop: space.sm }]}>
              <T size="xxs" weight="600" color={color.ink3} style={{ flex: 1 }}>{a.single ? '' : tr('{n} screens', a.screens.length)}</T>
              <Ionicons name={lang === 'ar' ? 'chevron-back' : 'chevron-forward'} size={16} color={color.accent} />
            </View>
          </Pressable>
        ))}
      </View>

      {hitScreens.length ? <Heading label={tr('Screens')} /> : null}
      {hitScreens.map(([n, a]) => <ScreenRow key={a.id + n[0]} n={n} app={a} sub={tr(a.name)} />)}
    </View>
  );
}

function Heading({ label }: { label: string }) {
  return <T size="xs" weight="700" color={color.ink3} style={{ letterSpacing: 1, textTransform: 'uppercase', marginTop: space.sm }}>{label}</T>;
}

export function ScreenRow({ n, app, sub }: { n: Screen; app: App; sub?: string }) {
  const { lang, user } = useSession();
  return (
    <Pressable onPress={() => openScreen(n[0], user?.role)} accessibilityRole="button" accessibilityLabel={trApp(lang, n[1])}
      style={({ pressed }) => [s.row, pressed && { backgroundColor: color.bg }]}>
      <Jewel id={app.id} icon={n[2]} size={34} />
      <View style={ui.grow}>
        <T weight="600">{trApp(lang, n[1])}</T>
        {sub ? <T size="xs" muted>{sub}</T> : null}
      </View>
      <Ionicons name={lang === 'ar' ? 'chevron-back' : 'chevron-forward'} size={18} color={color.ink3} />
    </Pressable>
  );
}

const s = StyleSheet.create({
  hero: { borderRadius: radius.xl, padding: space.lg, gap: space.sm, overflow: 'hidden', ...shadow.card },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#fff', borderRadius: radius.md, paddingHorizontal: 12, height: 44, marginTop: space.sm },
  searchInput: { flex: 1, fontSize: text.base, color: color.ink, height: 44, outlineWidth: 0 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  tile: { width: '47.5%', minHeight: 168, backgroundColor: '#fff', borderRadius: radius.lg, padding: space.md, gap: 6, borderWidth: 1, borderColor: color.line, ...shadow.card },
  jewel: { alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(212,175,55,0.55)', marginBottom: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: '#fff', borderRadius: radius.md, padding: space.md, borderWidth: 1, borderColor: color.line },
});

// The launcher as a whole screen (a tab of its own for every role).
export function LauncherScreen() {
  const { t } = useSession();
  return (
    <ScreenView>
      <TopBar title={t('Spicy Meal ERP')} icon="apps" />
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: space.xxl }} keyboardShouldPersistTaps="handled">
        <Launcher />
      </ScrollView>
    </ScreenView>
  );
}
