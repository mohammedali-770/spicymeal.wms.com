// Pieces of the POS till screens: the link form, the cashier sign-in with a PIN pad, opening a shift, and small helpers.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Badge, Button, Card, Field, Note, T, ui } from '@/components/ui';
import { parseSar, sar, type PosCashier } from '@/lib/pos-core';
import type { PosTill } from '@/lib/pos';
import { useSession } from '@/lib/session';
import { color, font, radius, shadow, space } from '@/lib/theme';

export function Chip({ label, on, onPress }: { label: string; on?: boolean; onPress: () => void }) {
  const { lang } = useSession();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: !!on }} accessibilityLabel={label}
      style={({ pressed }) => [s.chip, on && s.chipOn, pressed && { opacity: 0.85 }]}>
      <T weight="600" size="sm" color={on ? '#fff' : color.ink2} style={{ fontFamily: font(lang, '600') }}>{label}</T>
    </Pressable>
  );
}

/** Amount in SAR, typed on the till's own keyboard (decimal pad). */
export function AmountField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return <Field label={label} value={value} onChangeText={onChange} keyboardType="decimal-pad" placeholder="0.00" />;
}

// ── linking the iPad to its till ──
export function LinkTill({ till }: { till: PosTill }) {
  const { t } = useSession();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const go = async () => {
    setBusy(true); setErr(null);
    try { await till.link(code); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <ScrollView contentContainerStyle={s.center}>
      <Card title={t('Link this iPad to a till')} style={{ width: '100%', maxWidth: 520 }}>
        <T muted>{t('In the office, Branch POS › Tills gives an 8-character linking code. Type it here once, signed in with the branch login.')}</T>
        <Field label={t('Linking code')} value={code} onChangeText={(v) => setCode(v.toUpperCase())} autoCapitalize="characters" autoCorrect={false} maxLength={9} placeholder="ABCD-EFGH" />
        {err ? <Note tone="bad">{t(err)}</Note> : null}
        <Button icon="link" label={t('Link iPad')} onPress={go} busy={busy} disabled={code.replace(/[^A-Za-z0-9]/g, '').length !== 8} />
      </Card>
    </ScrollView>
  );
}

// ── the cashier taps their name and types their PIN ──
export function CashierLogin({ till }: { till: PosTill }) {
  const { t } = useSession();
  const [who, setWho] = useState<PosCashier | null>(null);
  const [pin, setPin] = useState('');
  const [wrong, setWrong] = useState(false);
  const cashiers = till.boot?.cashiers ?? [];
  const press = async (d: string) => {
    if (!who) return;
    setWrong(false);
    const next = d === '⌫' ? pin.slice(0, -1) : (pin + d).slice(0, 4);
    setPin(next);
    if (next.length === 4) {
      const ok = await till.signIn(who, next);
      if (!ok) { setWrong(true); setPin(''); }
    }
  };
  return (
    <ScrollView contentContainerStyle={s.center}>
      <View style={[s.loginWrap]}>
        <Card title={t('Who is selling?')} style={{ flex: 1, minWidth: 280 }}>
          {cashiers.length ? cashiers.map((c) => (
            <Pressable key={c.id} onPress={() => { setWho(c); setPin(''); setWrong(false); }} accessibilityRole="button" accessibilityLabel={c.name}
              style={[s.person, who?.id === c.id && s.personOn]}>
              <Ionicons name="person-circle" size={28} color={who?.id === c.id ? color.accent : color.ink3} />
              <T weight="600" size="md">{c.name}</T>
            </Pressable>
          )) : <Note tone="info">{t('No cashiers for this branch yet. Add them in the office: Branch POS › Cashiers.')}</Note>}
        </Card>
        <Card title={who ? who.name : t('PIN')} style={{ flex: 1, minWidth: 280 }}>
          <View style={[ui.row, { justifyContent: 'center', gap: 14, marginVertical: space.sm }]}>
            {[0, 1, 2, 3].map((i) => <View key={i} style={[s.dot, i < pin.length && s.dotOn]} />)}
          </View>
          {wrong ? <Note tone="bad">{t('Wrong PIN')}</Note> : <T muted style={{ textAlign: 'center' }}>{who ? t('Type your 4-digit PIN') : t('Tap your name first')}</T>}
          <View style={s.pad}>
            {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].map((d, i) => d ? (
              <Pressable key={i} onPress={() => { void press(d); }} disabled={!who} accessibilityRole="button" accessibilityLabel={d === '⌫' ? t('Delete') : d}
                style={({ pressed }) => [s.key, !who && { opacity: 0.4 }, pressed && { backgroundColor: color.sunk }]}>
                <T size="xxl" weight="600">{d}</T>
              </Pressable>
            ) : <View key={i} style={[s.key, { borderWidth: 0, backgroundColor: 'transparent' }]} />)}
          </View>
        </Card>
      </View>
    </ScrollView>
  );
}

// ── opening a shift with the cash in the drawer ──
export function OpenShift({ till }: { till: PosTill }) {
  const { t } = useSession();
  const [cash, setCash] = useState('');
  const [busy, setBusy] = useState(false);
  const h = cash.trim() === '' ? 0 : parseSar(cash);
  return (
    <ScrollView contentContainerStyle={s.center}>
      <Card title={t('Open your shift')} style={{ width: '100%', maxWidth: 520 }}>
        <T muted>{t('Count the cash in the drawer before you start. Your shift stays open on every till of the branch until you close it.')}</T>
        <AmountField label={t('Opening cash (SAR)')} value={cash} onChange={setCash} />
        {h == null ? <Note tone="bad">{t('Type an amount, like 150 or 150.50')}</Note> : null}
        <View style={ui.row}>
          <Button kind="plain" label={t('Not me')} onPress={till.signOut} style={ui.grow} />
          <Button icon="play" label={t('Open shift')} busy={busy} disabled={h == null} style={ui.grow}
            onPress={() => { setBusy(true); void till.openShift(h ?? 0).finally(() => setBusy(false)); }} />
        </View>
      </Card>
    </ScrollView>
  );
}

/** The strip under the top bar: till, branch, cashier, and how many records are waiting to be sent. */
export function TillStrip({ till, actions }: { till: PosTill; actions?: ReactNode }) {
  const { t } = useSession();
  const b = till.boot;
  return (
    <View style={s.strip}>
      <View style={[ui.row, { flexWrap: 'wrap', flex: 1 }]}>
        <T weight="700">{b ? `${b.terminal.letter} · ${b.terminal.name}` : '…'}</T>
        <T muted>{b?.terminal.branch_name ?? ''}</T>
        {b?.terminal.training ? <Badge tone="warn" label={t('Training till')} /> : null}
        {till.cashier ? <Badge tone="info" label={till.cashier.name} /> : null}
        {till.waiting ? <Badge tone="warn" label={t('{n} waiting to send', { n: till.waiting })} /> : <Badge tone="ok" label={t('All sent')} />}
        {till.lastSync && !till.lastSync.ok ? <Badge tone="bad" label={t('Offline')} /> : null}
      </View>
      {actions}
    </View>
  );
}

export const money = (h: number) => sar(h);

const s = StyleSheet.create({
  center: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: space.lg, gap: space.md },
  chip: { paddingHorizontal: 14, height: 38, borderRadius: radius.full, borderWidth: 1, borderColor: color.line2, backgroundColor: '#fff', justifyContent: 'center' },
  chipOn: { backgroundColor: color.accent, borderColor: color.accent },
  loginWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.lg, width: '100%', maxWidth: 900 },
  person: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: color.line },
  personOn: { borderColor: color.accent, backgroundColor: color.accentSoft },
  dot: { width: 16, height: 16, borderRadius: 8, borderWidth: 2, borderColor: color.line3 },
  dotOn: { backgroundColor: color.ink, borderColor: color.ink },
  pad: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10, direction: 'ltr' }, // a keypad reads 1 2 3 in Arabic too
  key: { width: '30%', height: 64, borderRadius: radius.lg, borderWidth: 1, borderColor: color.line, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', ...shadow.btn },
  strip: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.sm, backgroundColor: color.panel2, borderBottomWidth: 1, borderBottomColor: color.line },
});
