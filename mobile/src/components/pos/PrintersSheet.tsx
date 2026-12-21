// The till's printers: find the Epson printers on the branch network (or type one's IP address), choose which one
// prints the customer's receipts and which the kitchen tickets (it can be the same printer), whether each prints on
// its own after a sale, a test print, and the slips that did not print.
import { useState } from 'react';
import { View } from 'react-native';
import { Badge, Button, Card, Field, Note, T, ui } from '@/components/ui';
import { printerFromIp, stuckJobs, type PrinterRef, type PrinterRole } from '@/lib/print-core';
import type { Printing } from '@/lib/print';
import { findPrinters, printingAvailable } from '@/lib/printer';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';
import { Chip } from './PosParts';
import { Sheet } from './Sell';

const ROLE_LABEL: Record<PrinterRole, string> = { receipt: 'Receipts', kitchen: 'Kitchen tickets' };

export function PrintersSheet({ printing, onClose }: { printing: Printing; onClose: () => void }) {
  const { t } = useSession();
  const [found, setFound] = useState<PrinterRef[] | null>(null);
  const [looking, setLooking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ip, setIp] = useState('');
  const st = printing.settings;
  const typed = printerFromIp(ip);

  const look = async () => {
    setLooking(true); setError(null);
    try { setFound(await findPrinters()); } catch (e) { setError((e as Error)?.message || 'Printer error'); } finally { setLooking(false); }
  };
  const use = (role: PrinterRole, p: PrinterRef | null) => printing.save({ ...st, [role]: p });
  const stuck = stuckJobs(printing.queue);
  const candidates = [...(found ?? []), ...(typed && !found?.some((f) => f.target === typed.target) ? [typed] : [])];

  return (
    <Sheet visible onClose={onClose} title={t('Printers')}>
      {!printingAvailable ? <Note tone="info">{t('Printing works in the iPad app.')}</Note> : null}

      {(['receipt', 'kitchen'] as PrinterRole[]).map((role) => {
        const p = st[role];
        const auto = role === 'receipt' ? st.autoReceipt : st.autoKitchen;
        return (
          <Card key={role} title={t(ROLE_LABEL[role])} right={p ? <Badge tone="ok" label={t('Set')} /> : <Badge tone="warn" label={t('Not set')} />}>
            <T muted>{p ? `${p.name}${p.ip ? ` · ${p.ip}` : ''}` : t('Choose a printer below.')}</T>
            <View style={[ui.row, { flexWrap: 'wrap' }]}>
              <Chip label={t('Print after each sale')} on={auto} onPress={() => printing.save(role === 'receipt' ? { ...st, autoReceipt: !auto } : { ...st, autoKitchen: !auto })} />
              {p ? <Button small kind="plain" icon="print" label={t('Test print')} onPress={() => { void printing.test(role, p); }} /> : null}
              {p ? <Button small kind="plain" label={t('Remove')} onPress={() => { void use(role, null); }} /> : null}
            </View>
          </Card>
        );
      })}

      <Card title={t('Find a printer')}>
        <T muted>{t('The printer and this iPad must be on the same branch network (cable or Wi-Fi).')}</T>
        <Button icon="search" label={t('Find printers')} busy={looking} disabled={!printingAvailable} onPress={() => { void look(); }} />
        {error ? <Note tone="bad">{t(error)}</Note> : null}
        {found && !found.length ? <Note tone="warn">{t('No printer found. Check it is on and on the network, or type its IP address.')}</Note> : null}
        <Field label={t('Or type the printer’s IP address')} value={ip} onChangeText={setIp} keyboardType="numbers-and-punctuation" autoCapitalize="none" autoCorrect={false} placeholder="192.168.1.50" maxLength={15} />
        {candidates.map((p) => (
          <View key={p.target} style={[ui.row, { flexWrap: 'wrap', paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: color.line }]}>
            <View style={ui.grow}><T weight="600">{p.name}</T><T size="sm" muted>{p.ip ?? p.target}</T></View>
            <Button small kind="plain" label={t('Use for receipts')} onPress={() => { void use('receipt', p); }} />
            <Button small kind="plain" label={t('Use for kitchen')} onPress={() => { void use('kitchen', p); }} />
          </View>
        ))}
      </Card>

      {stuck.length ? (
        <Card title={t('Did not print')} edge={color.bad}>
          {stuck.map((j) => (
            <View key={j.id} style={[ui.row, { flexWrap: 'wrap' }]}>
              <View style={ui.grow}>
                <T weight="600">{t(ROLE_LABEL[j.role])} · {j.slip.receiptNo}</T>
                <T size="sm" muted>{t(j.error ?? '')}{j.next_at ? ` · ${t('Trying again')}` : ''}</T>
              </View>
              <Button small kind="plain" icon="print" label={t('Print again')} onPress={() => { void printing.retry(j.id); }} />
              <Button small kind="plain" label={t('Remove')} onPress={() => { void printing.drop(j.id); }} />
            </View>
          ))}
        </Card>
      ) : null}
    </Sheet>
  );
}
