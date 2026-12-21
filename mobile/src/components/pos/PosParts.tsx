// Pieces of the POS till screens: the link form, the cashier sign-in with a PIN pad, opening a shift, and small helpers.
import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Badge, Button, Card, Field, Note, T, ui } from '@/components/ui';
import { parseSar, sar } from '@/lib/pos-core';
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
  const { t } = useSession();
  // typed on the till's own number pad (big keys, no keyboard sliding over the sheet); at most 2 decimals
  const press = (k: string) => {
    if (k === '⌫') return onChange(value.slice(0, -1));
    if (k === '.' && (value.includes('.') || !value)) return onChange(value.includes('.') ? value : '0.');
    const dot = value.indexOf('.');
    if (dot >= 0 && value.length - dot > 2) return;
    if (value.replace('.', '').length >= 7) return;
    onChange(value === '0' && k !== '.' ? k : value + k);
  };
  return (
    <View style={{ gap: 6 }}>
      <T size="sm" weight="500">{label}</T>
      <View style={s.amount} accessibilityRole="text" accessibilityLabel={`${label}: ${value || '0.00'}`}>
        <T size="xxl" weight="700" color={value ? color.ink : color.ink3} style={{ textAlign: 'center' }}>{value || '0.00'}</T>
      </View>
      <View style={s.pad}>
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', '⌫'].map((d) => (
          <Pressable key={d} onPress={() => press(d)} accessibilityRole="button" accessibilityLabel={d === '⌫' ? t('Delete') : d}
            style={({ pressed }) => [s.key, s.keySmall, pressed && { backgroundColor: color.sunk }]}>
            <T size="xl" weight="600">{d}</T>
          </Pressable>
        ))}
      </View>
    </View>
  );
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

// ── the cashier types their PIN; each cashier of a branch has a different PIN, so the PIN says who is selling ──
export function CashierLogin({ till }: { till: PosTill }) {
  const { t } = useSession();
  const [pin, setPin] = useState('');
  const [wrong, setWrong] = useState(false);
  const cashiers = till.boot?.cashiers ?? [];
  const fixed = !!till.boot?.terminal.training; // a training till is always in training mode
  const [switchErr, setSwitchErr] = useState<string | null>(null);
  const press = async (d: string) => {
    setWrong(false);
    const next = d === '⌫' ? pin.slice(0, -1) : (pin + d).slice(0, 4);
    setPin(next);
    if (next.length === 4) {
      const ok = await till.signInWithPin(next);
      if (!ok) { setWrong(true); setPin(''); }
    }
  };
  return (
    <ScrollView contentContainerStyle={s.center}>
      <Card title={t('Type your PIN')} style={{ width: '100%', maxWidth: 420 }}>
        {cashiers.length ? null : <Note tone="info">{t('No cashiers for this branch yet. Add them in the office: Branch POS › Cashiers.')}</Note>}
        <View style={[ui.row, { justifyContent: 'center', gap: 14, marginVertical: space.sm }]}>
          {[0, 1, 2, 3].map((i) => <View key={i} style={[s.dot, i < pin.length && s.dotOn]} />)}
        </View>
        {wrong ? <Note tone="bad">{t('Wrong PIN')}</Note> : <T muted style={{ textAlign: 'center' }}>{t('Type your 4-digit PIN')}</T>}
        <View style={s.pad}>
          {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].map((d, i) => d ? (
            <Pressable key={i} onPress={() => { void press(d); }} disabled={!cashiers.length} accessibilityRole="button" accessibilityLabel={d === '⌫' ? t('Delete') : d}
              style={({ pressed }) => [s.key, !cashiers.length && { opacity: 0.4 }, pressed && { backgroundColor: color.sunk }]}>
              <T size="xxl" weight="600">{d}</T>
            </Pressable>
          ) : <View key={i} style={[s.key, { borderWidth: 0, backgroundColor: 'transparent' }]} />)}
        </View>
        {fixed ? null : (
          <View style={{ gap: 6, marginTop: space.sm }}>
            <Button kind={till.training ? 'primary' : 'plain'} icon="school"
              label={till.training ? t('Leave training mode') : t('Practise in training mode')}
              onPress={() => { setSwitchErr(null); void till.setTraining(!till.training).catch((e: Error) => setSwitchErr(e.message)); }} />
            <T muted size="sm" style={{ textAlign: 'center' }}>
              {till.training ? t('Sales now are practice: not real, no tax invoice, not in the reports.') : t('For new staff: practice sales on this iPad, kept apart from real ones.')}
            </T>
            {switchErr ? <Note tone="bad">{t(switchErr)}</Note> : null}
          </View>
        )}
      </Card>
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
      <Card title={till.cashier ? `${t('Open your shift')} · ${till.cashier.name}` : t('Open your shift')} style={{ width: '100%', maxWidth: 520 }}>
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
    <View>
    {till.training ? (
      <View style={s.training} accessibilityRole="alert">
        <T weight="700" color="#fff">{t('TRAINING MODE · practice sales, not real')}</T>
      </View>
    ) : null}
    <View style={s.strip}>
      <View style={[ui.row, { flexWrap: 'wrap', flex: 1 }]}>
        <T weight="700">{b ? `${b.terminal.letter} · ${b.terminal.name}` : '…'}</T>
        <T muted>{b?.terminal.branch_name ?? ''}</T>
        {b?.terminal.training ? <Badge tone="warn" label={t('Training till')} /> : till.training ? <Badge tone="warn" label={t('Training mode')} /> : null}
        {till.cashier ? <Badge tone="info" label={till.cashier.name} /> : null}
        {till.waiting ? <Badge tone="warn" label={t('{n} waiting to send', { n: till.waiting })} /> : <Badge tone="ok" label={t('All sent')} />}
        {till.lastSync && !till.lastSync.ok ? <Badge tone="bad" label={t('Offline')} /> : null}
      </View>
      {actions}
    </View>
    </View>
  );
}

export const money = (h: number) => sar(h);

const s = StyleSheet.create({
  center: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: space.lg, gap: space.md },
  chip: { paddingHorizontal: 14, height: 38, borderRadius: radius.full, borderWidth: 1, borderColor: color.line2, backgroundColor: '#fff', justifyContent: 'center' },
  chipOn: { backgroundColor: color.accent, borderColor: color.accent },
  dot: { width: 16, height: 16, borderRadius: 8, borderWidth: 2, borderColor: color.line3 },
  dotOn: { backgroundColor: color.ink, borderColor: color.ink },
  pad: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10, direction: 'ltr' }, // a keypad reads 1 2 3 in Arabic too
  amount: { borderWidth: 1, borderColor: color.line, borderRadius: radius.md, backgroundColor: color.goldTint, paddingVertical: 10 },
  keySmall: { height: 52 },
  key: { width: '30%', height: 64, borderRadius: radius.lg, borderWidth: 1, borderColor: color.line, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', ...shadow.btn },
  training: { backgroundColor: color.warn, paddingVertical: 6, alignItems: 'center' },
  strip: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.sm, backgroundColor: color.panel2, borderBottomWidth: 1, borderBottomColor: color.line },
});
