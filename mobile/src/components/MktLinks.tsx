// Marketing, short links: each link with its visits, its QR code to share as a picture, and the public link page.
import { useQuery } from '@tanstack/react-query';
import * as Sharing from 'expo-sharing';
import { useRef, useState, type ComponentRef } from 'react';
import { Alert, Linking, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import { goLink, useShareText, type Go } from '@/components/MktTabs';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { Columns } from '@/components/SiUi';
import { Stat, Stats } from '@/components/StockUi';
import { Badge, Button, Card, Loading, T } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { LK_STATE, igNum, lkSum, lkUrl, qrRuns, type MkLink, type MkLinkDays, type MkLinks, type MkQr } from '@/lib/mkt-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

const SQUARE = 8;
const Line = ({ label, value }: { label: string; value: string }) => (
  <View style={os.line}><T size="sm" muted style={{ flex: 1 }}>{label}</T><T size="sm" weight="500">{value}</T></View>
);

/** The QR code, black on white with the four-square margin scanners need, and a button that shares it as a picture. */
function LinkQr({ id }: { id: number }) {
  const { t } = useSession();
  const view = useRef<ComponentRef<typeof View>>(null);
  const [busy, setBusy] = useState(false);
  const r = useQuery({ queryKey: ['mkt', 'link-qr', id], queryFn: () => api<MkQr>('GET', `/api/marketing/links/${id}/qr`) });
  if (r.isPending) return <Loading />;
  if (r.isError) return <Failed error={r.error} retry={() => { void r.refetch(); }} />;
  const share = async () => {
    setBusy(true);
    try {
      // view-shot's types predate React Native's element type, hence the cast
      const uri = await captureRef(view as any, { format: 'png', result: 'tmpfile', fileName: `qr-${r.data.code}` });
      if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device');
      await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: r.data.name });
    } catch (e) { Alert.alert(t((e as Error).message)); } finally { setBusy(false); }
  };
  return (
    <View style={{ gap: space.sm, alignItems: 'center' }}>
      <View ref={view} collapsable={false} accessible accessibilityRole="image" accessibilityLabel={t('QR code')} style={{ backgroundColor: '#fff', padding: 4 * SQUARE, direction: 'ltr' }}>
        {r.data.rows.map((row, y) => (
          <View key={y} style={{ flexDirection: 'row', height: SQUARE }}>
            {qrRuns(row).map(([dark, n], x) => <View key={x} style={{ width: n * SQUARE, height: SQUARE, backgroundColor: dark ? '#000' : '#fff' }} />)}
          </View>
        ))}
      </View>
      <T size="xs" muted>{t('Scan it once with your phone before you print it. Visits from the QR code are counted separately.')}</T>
      <Button small icon="share-outline" label={t('Share the picture')} busy={busy} onPress={() => { void share(); }} />
    </View>
  );
}

/** Visits a day over the last 30 days. */
function LinkDays({ id }: { id: number }) {
  const { t } = useSession();
  const r = useQuery({ queryKey: ['mkt', 'link-days', id], queryFn: () => api<MkLinkDays>('GET', `/api/marketing/links/${id}/days`) });
  if (r.isPending) return <Loading />;
  if (r.isError) return <Failed error={r.error} retry={() => { void r.refetch(); }} />;
  const d = r.data.days;
  return <View style={{ gap: space.xs }}>
    <T size="sm" weight="500">{t('Visits per day, last 30 days')}</T>
    <Columns cats={d.map((x) => ({ full: fmtDate(x.day), short: x.day.slice(8) }))} bars={[{ name: t('Visits'), values: d.map((x) => x.visits) }, ...(d.some((x) => x.scans) ? [{ name: t('From the QR code'), values: d.map((x) => x.scans) }] : [])]} fmt={igNum} />
  </View>;
}

export function MktLinks({ link, go }: { link: string; go: Go }) {
  const { t } = useSession();
  const shareText = useShareText();
  const [qr, setQr] = useState(0);
  const r = useQuery({ queryKey: ['mkt', 'links'], queryFn: () => api<MkLinks>('GET', '/api/marketing/links') });
  if (r.isPending) return <Loading />;
  if (r.isError) return <Failed error={r.error} retry={() => { void r.refetch(); }} />;
  const { base, links, page } = r.data;
  const card = (l: MkLink) => {
    const [label, tone] = LK_STATE[l.state], url = lkUrl(base, l.code), open = String(l.id) === link;
    return (
      <Card key={l.id} title={l.name} right={<Badge label={t(label)} tone={tone} />} bodyStyle={{ gap: 4 }}>
        <T size="sm" weight="500">{url}</T>
        <T size="xs" muted>{`${t('Opens')}: ${l.target}`}</T>
        {l.offer_name ? <T size="xs" muted>{`${t('Offer')}: ${l.offer_name}`}</T> : null}
        {l.state === 'ON' && l.last_day ? <T size="xs" muted>{`${t('Works until')}: ${fmtDate(l.last_day)}`}</T> : null}
        {l.on_page ? <T size="xs" muted>{t('On the link page')}</T> : null}
        <Line label={t('Visits, 7 days')} value={igNum(l.week.visits)} />
        <Line label={t('Visits, 30 days')} value={igNum(l.month.visits)} />
        <Line label={t('QR visits, 30 days')} value={igNum(l.month.scans)} />
        <View style={[os.row, { marginTop: 4, flexWrap: 'wrap' }]}>
          <Button small icon="share-outline" label={t('Share the link')} onPress={() => shareText(url)} />
          <Button small kind="plain" icon="qr-code-outline" label={t(qr === l.id ? 'Hide the QR code' : 'QR code')} onPress={() => setQr(qr === l.id ? 0 : l.id)} />
          <Button small kind="plain" icon="bar-chart-outline" label={t(open ? 'Hide the days' : 'Day by day')} onPress={() => go({ link: open ? '' : String(l.id) })} />
          <Button small kind="plain" icon="create-outline" label={t('Edit')} onPress={() => goLink(l.id)} />
        </View>
        {qr === l.id ? <LinkQr id={l.id} /> : null}
        {open ? <LinkDays id={l.id} /> : null}
      </Card>
    );
  };
  return <>
    <View style={os.row}><View style={{ flex: 1 }} /><Button small label={t('Add a link')} icon="add" onPress={() => goLink()} /></View>
    <Stats>
      <Stat value={igNum(lkSum(links, 'week', 'visits'))} label={t('Link visits, last 7 days')} hot />
      <Stat value={igNum(lkSum(links, 'month', 'visits'))} label={t('Link visits, last 30 days')} />
      <Stat value={igNum(lkSum(links, 'month', 'scans'))} label={t('Of these, from QR codes')} />
      <Stat value={igNum(page.month.visits)} label={t('Link page visits, last 30 days')} />
    </Stats>
    <Card title={t('The link page')} bodyStyle={{ gap: 4 }}>
      <T size="sm" weight="500">{`${base}/links`}</T>
      <T size="xs" muted>{t('One public page with the links you chose to show on it, for the Instagram profile.')}</T>
      <View style={[os.row, { marginTop: 4, flexWrap: 'wrap' }]}>
        <Button small icon="share-outline" label={t('Share the link')} onPress={() => shareText(`${base}/links`)} />
        <Button small kind="plain" icon="open-outline" label={t('Open the link page')} onPress={() => { void Linking.openURL(`${base}/links`); }} />
        <Button small kind="plain" icon="bar-chart-outline" label={t(link === 'page' ? 'Hide the days' : 'Day by day')} onPress={() => go({ link: link === 'page' ? '' : 'page' })} />
      </View>
      {link === 'page' ? <LinkDays id={0} /> : null}
    </Card>
    {links.length ? links.map(card) : <Empty icon="link-outline" text={t('No links yet. Add one for the Instagram profile, an offer or a printed QR code.')} />}
    <T size="xs" muted color={color.ink3}>{t('A visit is one opening of the link. Nothing about the visitor is kept, so one person who opens a link twice counts twice.')}</T>
  </>;
}
