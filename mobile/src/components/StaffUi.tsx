// Pieces shared by the staff screens: the row of staff pages, a multiple choice of chips, and a label with its value.
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Chips, os } from '@/components/OrdersUi';
import { T } from '@/components/ui';
import { useSession } from '@/lib/session';
import { color, radius, space } from '@/lib/theme';

type StaffPage = '/staff' | '/staff/check' | '/staff/import' | '/staff/imports';
// Workplaces, rules and schedules are not native yet: these still open the website's pages.
type WebPage = '#/staff/places' | '#/staff/rules' | '#/staff/schedules';
const PAGES: [StaffPage | WebPage, string][] = [['/staff', 'Staff list'], ['/staff/check', 'Facts check'], ['#/staff/places', 'Workplaces'], ['#/staff/rules', 'Rules'],
  ['#/staff/schedules', 'Schedules'], ['/staff/import', 'Import'], ['/staff/imports', 'Import history']];

export function StaffNav({ cur }: { cur: StaffPage }) {
  const { t } = useSession();
  const go = (v: StaffPage | WebPage) => {
    if (v === cur) return;
    if (v.startsWith('#')) router.push({ pathname: '/web', params: { to: v } });
    else router.replace(v as StaffPage);
  };
  return <Chips items={PAGES.map(([k, l]) => [k, t(l)] as [StaffPage | WebPage, string])} value={cur} onChange={go} />;
}

/** Several choices at once, as chips that turn on and off. */
export function MultiChips({ options, value, onChange }: { options: [string, string][]; value: string[]; onChange: (v: string) => void }) {
  return (
    <View style={s.wrap}>
      {options.map(([v, l]) => {
        const on = value.includes(v);
        return (
          <Pressable key={v} onPress={() => onChange(v)} style={[s.chip, on && s.on]} accessibilityRole="checkbox" accessibilityState={{ checked: on }}>
            <T size="sm" weight={on ? '600' : '400'} color={on ? '#fff' : color.ink2}>{l}</T>
          </Pressable>
        );
      })}
    </View>
  );
}

export function KV({ label, children, none }: { label: string; children?: ReactNode; none: string }) {
  const empty = children == null || children === '' || children === false;
  return (
    <View style={[os.line, { alignItems: 'flex-start', paddingVertical: 5 }]}>
      <T size="sm" muted style={{ width: 130 }}>{label}</T>
      {empty ? <T size="sm" muted style={{ flex: 1 }}>{none}</T> : typeof children === 'string' ? <T size="sm" style={{ flex: 1 }}>{children}</T> : <View style={{ flex: 1 }}>{children}</View>}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.lg, borderWidth: 1, borderColor: color.line2, backgroundColor: color.panel },
  on: { backgroundColor: color.accent, borderColor: color.accent },
});
export const ss = { gap: space.sm };
