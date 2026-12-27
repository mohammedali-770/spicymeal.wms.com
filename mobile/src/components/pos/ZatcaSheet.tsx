// The till's link to ZATCA (e-invoicing, phase 2): whether this iPad signs each sale as a simplified tax invoice,
// and the one-time link: the 6-digit code from ZATCA's Fatoora portal, then ZATCA's checks on three test documents,
// then the iPad's own certificate. Linking needs a signal; signing does not.
import { useState } from 'react';
import { View } from 'react-native';
import { Badge, Button, Card, Field, Note, T, ui } from '@/components/ui';
import type { PosTill } from '@/lib/pos';
import { useSession } from '@/lib/session';
import { fmtDate } from '@/lib/format';
import { color } from '@/lib/theme';
import { certInfo } from '@/lib/zatca-core';
import { Sheet } from './Sell';

type Check = { number: string; ok: boolean; status: string; messages: string[] };

export function ZatcaSheet({ till, onClose }: { till: PosTill; onClose: () => void }) {
  const { t } = useSession();
  const [otp, setOtp] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checks, setChecks] = useState<Check[] | null>(null);
  const z = till.boot?.zatca;
  const training = !!till.boot?.terminal.training;
  const status = till.signs ? 'READY' : till.zatca?.status === 'COMPLIANCE' ? 'COMPLIANCE' : 'NONE';
  const waiting = till.outbox.invoices?.length ?? 0;
  const endsAt = status === 'READY' && till.zatca ? certEnds(till.zatca.cert) : null;
  const ending = !!endsAt && Date.parse(endsAt) - Date.now() < 60 * 86400e3; // time to link again
  const ended = !!endsAt && Date.parse(endsAt) < Date.now();

  const link = async () => {
    setBusy(true); setError(null); setChecks(null);
    try {
      const r = await till.linkZatca(otp.trim());
      setChecks(r.results);
      if (r.status === 'READY') setOtp('');
    } catch (e) { setError((e as Error)?.message || 'Something went wrong'); } finally { setBusy(false); }
  };

  return (
    <Sheet visible onClose={onClose} title={t('ZATCA e-invoicing')}>
      <Card title={t('This till')} right={status === 'READY' ? <Badge tone="ok" label={t('Signing every sale')} />
        : status === 'COMPLIANCE' ? <Badge tone="warn" label={t('Checks not passed')} /> : <Badge tone="warn" label={t('Not linked')} />}>
        {status === 'READY'
          ? <T muted>{t('Each sale gets a simplified tax invoice with its QR code on the receipt, and each void a credit note. The WMS reports them to ZATCA.')}</T>
          : <T muted>{t('Until this till is linked, its receipts are test receipts, not tax invoices.')}</T>}
        {z ? <T size="sm" muted>{t('ZATCA environment')}: {z.env === 'production' ? t('Real invoices, reported to ZATCA for tax') : `${z.env === 'simulation' ? t('Simulation') : t('Sandbox')} · ${t('test only, nothing is reported for tax')}`}</T> : null}
        {endsAt ? <T size="sm" muted>{t('ZATCA certificate ends on {date}', { date: fmtDate(endsAt) })}</T> : null}
        {till.zatca && status === 'READY' ? <T size="sm" muted>{t('Invoices signed on this iPad: {n}', { n: till.zatca.icv })}</T> : null}
        {waiting ? <T size="sm" muted>{t('{n} invoices waiting to send', { n: waiting })}</T> : null}
      </Card>

      {till.zatcaError ? <Note tone="bad">{t('The last sale was saved without a tax invoice')}: {t(till.zatcaError)}</Note> : null}
      {till.reissueError ? <Note tone="bad">{t('An invoice the office asked for again could not be issued')}: {t(till.reissueError)}</Note> : null}
      {till.clockOff ? <Note tone="warn">{t('This iPad’s clock is {n} minutes off, so its invoices carry the wrong time. Turn on Set Automatically in the iPad’s Settings, under General, Date & Time.', { n: Math.abs(till.clockOff) })}</Note> : null}
      {ending ? <Note tone={ended ? 'bad' : 'warn'}>{t(ended ? 'This till’s ZATCA certificate has ended. Link it again now: ZATCA does not take its invoices until then.' : 'Link this till again before its ZATCA certificate ends. Do it when no customer is waiting: sales made while it links get no tax invoice.')}</Note> : null}
      {training ? <Note tone="info">{t('A training till does not issue tax invoices')}</Note> : null}
      {!training && z && !z.ready ? <Note tone="warn">{t('The office has not filled in the company’s tax details yet (Branch POS → ZATCA)')}</Note> : null}
      {!z ? <Note tone="info">{t('Tap Send now when online, then open this again.')}</Note> : null}

      {!training && z?.ready && (status !== 'READY' || ending) ? (
        <Card title={t('Link this till to ZATCA')}>
          <T muted>{t('Get a one-time code for a new e-invoicing unit on ZATCA’s Fatoora portal, type it here, then tap Link. This iPad makes its own key; the key never leaves it.')}</T>
          {z.env === 'sandbox' ? <T size="sm" muted>{t('In the sandbox the code is 123345.')}</T> : null}
          <Field label={t('Code from the Fatoora portal')} value={otp} onChangeText={(v) => setOtp(v.replace(/\D/g, '').slice(0, 6))}
            keyboardType="number-pad" maxLength={6} placeholder="123345" />
          <Button icon="link" label={t('Link to ZATCA')} busy={busy} disabled={!/^\d{6}$/.test(otp)} onPress={() => { void link(); }} />
          {error ? <Note tone="bad">{t(error)}</Note> : null}
        </Card>
      ) : null}

      {checks ? (
        <Card title={t('ZATCA’s checks')} edge={checks.every((c) => c.ok) ? color.ok : color.bad}>
          {checks.map((c) => (
            <View key={c.number} style={[ui.row, { flexWrap: 'wrap' }]}>
              <View style={ui.grow}>
                <T weight="600">{c.number}</T>
                {c.messages.length ? <T size="sm" muted>{c.messages.join(' · ')}</T> : null}
              </View>
              <Badge tone={c.ok ? 'ok' : 'bad'} label={c.status} />
            </View>
          ))}
        </Card>
      ) : null}
    </Sheet>
  );
}

/** The day this till's ZATCA certificate ends; null when it cannot be read. */
function certEnds(cert: string) {
  try { return certInfo(cert).endsAt; } catch { return null; }
}
