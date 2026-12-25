// Loyalty Cards at a branch (the website's #/loyalty-cards): scan the customer's card or type the mobile number, give a stamp for a
// receipt, give the reward of a full card, open a card for a new customer.
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { printPoster, QrSheet, ScanCard, StampRow } from '@/components/LoyaltyUi';
import { Chips, Empty, Failed, os } from '@/components/OrdersUi';
import { Badge, Button, Card, Field, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { sar } from '@/lib/me-core';
import { useSession } from '@/lib/session';
import { LC_BACK, LC_CHECK, lookFor, programName, rewardOf, type BranchCard, type BranchHome } from '@/lib/stamps-core';
import { color } from '@/lib/theme';

type Answer = { card: BranchCard; full?: boolean; qr_rows?: string[] };
const OPENED = 'The customer scans this with the phone’s camera and keeps the page. The card is open already, so you can give the first stamp now.';
const SHOWN = 'The customer scans this with the phone’s camera and keeps the page. Show it only to the owner of the card.';
const REPLACED = 'The customer scans this with the phone’s camera and keeps the page. The old card no longer works.';

export default function LoyaltyBranch() {
  const { t, lang } = useSession();
  const [look, setLook] = useState('');
  const [card, setCard] = useState<BranchCard | null>(null);
  const [none, setNone] = useState('');           // the number that has no card
  const [name, setName] = useState('');
  const [cardLang, setCardLang] = useState<'ar' | 'en'>('ar');
  const [receipt, setReceipt] = useState('');
  const [busy, setBusy] = useState('');
  const [qr, setQr] = useState<{ rows: string[]; note: string } | null>(null);
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const r = useQuery({ queryKey: ['loyalty', 'branch'], queryFn: () => api<BranchHome>('GET', '/api/stamps/branch') });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const d = r.data, p = d?.program;

  const run = async (what: string, fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(what);
    try { await fn(); } catch (e) { Alert.alert(t((e as Error).message)); } finally { setBusy(''); }
  };
  // the receipt being typed stays while the same card is on the screen
  const show = (c: BranchCard, given = false) => { if (given || c.id !== card?.id) setReceipt(''); setCard(c); setNone(''); };
  const find = (v: string, what: ReturnType<typeof lookFor> = lookFor(v)) => run('find', async () => {
    const x = await api<{ card: BranchCard | null }>('POST', '/api/stamps/branch/find', what);
    setLook('');                                 // the whole number does not stay on the screen
    if (x.card) show(x.card); else { setCard(null); setNone(v.trim()); setName(''); setCardLang('ar'); }
  });
  const open = () => run('open', async () => {
    const x = await api<Answer>('POST', '/api/stamps/branch/open', { phone: none, name, lang: cardLang });
    show(x.card); if (x.qr_rows) setQr({ rows: x.qr_rows, note: OPENED });
  });
  const give = () => run('give', async () => {
    const x = await api<Answer>('POST', `/api/stamps/branch/cards/${card!.id}/stamp`, { code: card!.code, receipt });
    show(x.card, true); void r.refetch(); Alert.alert(t(x.full ? 'The card is full: a reward is ready' : 'Stamp given'));
  });
  const undo = (kind: string, id: number) => run(`undo${kind}${id}`, async () => { const x = await api<Answer>('POST', '/api/stamps/branch/undo', { kind, id }); show(x.card); void r.refetch(); });
  const link = () => run('link', async () => { const x = await api<Answer>('POST', `/api/stamps/branch/cards/${card!.id}/link`, { code: card!.code }); show(x.card); if (x.qr_rows) setQr({ rows: x.qr_rows, note: SHOWN }); });
  const who = () => { const w = [card?.name, card?.phone].filter(Boolean).join(' · '); return w ? `${w}\n` : ''; };
  const use = (x: BranchCard['rewards'][number]) => setSheet({ title: t('Give the reward?'), ok: t('Give the reward'), done: 'Reward given', fields: [],
    intro: `${who()}${rewardOf(x, lang)}\n${t('Enter it on the till the way you enter a free item, then press the button. The reward can be used once.')}`,
    save: async () => { show((await api<Answer>('POST', `/api/stamps/branch/rewards/${x.id}/use`, { code: card!.code })).card); void r.refetch(); } });
  const replace = () => setSheet({ title: t('Replace this card?'), ok: t('Replace the card'), danger: true, done: '', fields: [],
    intro: `${who()}${t('The customer gets a new card with the same stamps and rewards. The old page, its code and its wallet card stop working.')}\n${t('Do this only when the customer in front of you owns this mobile number.')}`,
    save: async () => { const x = await api<Answer>('POST', `/api/stamps/branch/cards/${card!.id}/link`, { fresh: true, code: card!.code }); show(x.card); if (x.qr_rows) { const rows = x.qr_rows; setTimeout(() => setQr({ rows, note: REPLACED }), 600); } } });

  return (
    <Screen>
      <TopBar title={t('Loyalty Cards')} icon="star" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Loyalty Cards')} sub={t('Scan the customer’s card, or type the mobile number.')} icon="star" />
        {r.isPending ? <Loading /> : r.isError && !d ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : d ? <>
          {!d.keys ? <Note tone="warn">{t('The keys that protect customer numbers are not on the server yet. The administrator adds them.')}</Note> : null}
          {d.active && p ? <Note>{`${programName(p, lang)} · ${t('Stamps for one reward')}: ${p.need} · ${t('Reward')}: ${rewardOf(p, lang)}${p.min_h ? ` · ${t('Smallest order')}: ${sar(p.min_h)} ${t('SAR')}` : ''} · ${t('Most stamps a day')}: ${p.day_max}`}</Note>
            : <Note>{t('The loyalty card is switched off. Rewards that are ready can still be given.')}</Note>}
          <Card>
            <Field label={t('Mobile number or card code')} value={look} onChangeText={setLook} placeholder="05XXXXXXXX" autoCapitalize="characters" autoCorrect={false} maxLength={30} returnKeyType="search" onSubmitEditing={() => { if (look.trim()) void find(look); }} />
            <Button label={t('Find')} busy={busy === 'find'} disabled={!look.trim()} onPress={() => { void find(look); }} />
            <ScanCard onCode={(c) => { void find(c, { code: c }); }} />
          </Card>

          {none ? (
            <Card title={t('This number has no loyalty card')}>
              <T>{`${t('Mobile number')}: ${none}`}</T>
              {d.active ? <>
                <Field label={t('First name (optional)')} value={name} onChangeText={setName} maxLength={60} />
                <T size="sm" weight="600">{t('Language of the card')}</T>
                <Chips items={[['ar', t('Arabic')], ['en', t('English')]]} value={cardLang} onChange={setCardLang} />
                <T size="sm" muted>{t('Ask the customer first. The number is kept encrypted, and the customer can delete the card at any time.')}</T>
                <Button label={t('Open a card for this customer')} busy={busy === 'open'} onPress={() => { void open(); }} />
              </> : <T muted>{t('The loyalty card is switched off, so no new card can be opened.')}</T>}
            </Card>
          ) : null}

          {card ? (
            <Card title={card.name || t('Loyalty card')} right={<T size="sm" muted>{card.phone ?? ''}</T>}>
              {card.unproven ? <Note tone="warn">{t('This card was opened without a cashier, and its number is not confirmed yet. Ask the customer to show the card. If they never opened one, press “Replace a lost card”.')}</Note> : null}
              <StampRow n={card.stamps} need={card.need} />
              <T weight="600">{`${t('Stamps')}: ${card.stamps} / ${card.need}`}</T>
              {card.rewards.map((x) => (
                <Note key={x.id} tone="ok" action={<Button small label={t('Give the reward')} onPress={() => use(x)} />}>{`${t('A reward is ready')}\n${rewardOf(x, lang)}\n${t('Valid until')} ${fmtDate(x.ends_on)}`}</Note>
              ))}
              {!d.active ? <Note>{t('The loyalty card is switched off: no new stamps. Rewards that are ready can still be given.')}</Note>
                : card.day_full ? <Note>{t('This card already has all its stamps for today.')}</Note> : <>
                  <Field label={t('Number on the receipt')} value={receipt} onChangeText={setReceipt} maxLength={40} autoCapitalize="characters" autoCorrect={false} returnKeyType="done" onSubmitEditing={() => { if (receipt.trim()) void give(); }} />
                  <Button label={t('Give a stamp')} busy={busy === 'give'} disabled={!receipt.trim()} onPress={() => { void give(); }} />
                </>}
              {card.undo.map((u) => (
                <View key={`${u.kind}${u.id}`} style={os.row}>
                  <T size="sm" muted style={{ flex: 1 }}>{`${u.kind === 'stamp' ? `${t('Stamp given for receipt')} ${u.receipt ?? ''}` : `${t('Reward given')}: ${rewardOf(u, lang)}`} · ${fmtDateTime(u.at)}`}</T>
                  <Button small kind="plain" label={t('Take back')} busy={busy === `undo${u.kind}${u.id}`} onPress={() => { void undo(u.kind, u.id); }} />
                </View>
              ))}
              <Button kind="plain" icon="qr-code" label={t('Show the card to the customer')} busy={busy === 'link'} onPress={() => { void link(); }} />
              <Button kind="plain" icon="swap-horizontal" label={t('Replace a lost card')} onPress={replace} />
            </Card>
          ) : null}

          {d.active ? <Button kind="plain" icon="print-outline" label={t('Counter sheet')} busy={busy === 'print'} onPress={() => { void run('print', () => printPoster('/api/stamps/branch/poster', t)); }} /> : null}
          {d.active || d.marks.length ? (
            <Card title={t('Stamps given today')}>
              {d.marks.length ? d.marks.map((m) => {
                const c = LC_CHECK[m.check_state] ?? LC_CHECK.WAITING;
                return (
                  <View key={m.id} style={os.line}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <T weight="600">{[m.name, m.phone].filter(Boolean).join(' · ') || '—'}</T>
                      <T size="xs" muted>{`${t('Receipt number')}: ${m.receipt ?? ''} · ${fmtDateTime(m.at)}`}</T>
                      {m.by_name ? <T size="xs" muted>{m.by_name}</T> : null}
                    </View>
                    {m.void_at ? <T size="xs" muted>{LC_BACK[m.void_why ?? ''] ? t(LC_BACK[m.void_why ?? '']) : m.void_why ?? ''}</T> : <Badge label={t(c[0])} tone={c[1]} />}
                  </View>
                );
              }) : <Empty icon="star-outline" text={t('No stamp yet today.')} />}
              <T size="xs" muted>{t('Each receipt number is compared with the till’s orders during the day.')}</T>
            </Card>
          ) : null}
          {d.rewards.length ? (
            <Card title={t('Rewards given today')}>
              {d.rewards.map((x) => (
                <View key={x.id} style={os.line}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <T weight="600">{[x.name, x.phone].filter(Boolean).join(' · ') || '—'}</T>
                    <T size="xs" muted>{`${rewardOf(x, lang)} · ${fmtDateTime(x.at)}${x.by_name ? ` · ${x.by_name}` : ''}`}</T>
                  </View>
                </View>
              ))}
            </Card>
          ) : null}
        </> : null}
      </ScrollView>
      <QrSheet qr={qr} onClose={() => setQr(null)} />
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); if (msg) Alert.alert(t(msg)); }} />
    </Screen>
  );
}
