// Marketing tabs, part one: overview, post plan, comments / all complaints and the weekly check.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Linking, Share, View } from 'react-native';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Chips, Empty, Failed, os } from '@/components/OrdersUi';
import { Stat, Stats } from '@/components/StockUi';
import { Badge, Button, Card, Field, Loading, Note, T } from '@/components/ui';
import { api } from '@/lib/api';
import { CP_COMP, CP_FAULT, CP_SETTLED, cpSar, followBody, followLines, followState, reportLine, type CpOwner, type CpReport } from '@/lib/complaints-core';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import { IG_CHANNEL, IG_CSTATUS, IG_CTONE, IG_KIND, IG_PSTATUS, IG_PTONE, IG_THEME, IG_TOPIC, captionText, commentsQs, igNum,
  type IgBranch, type IgCheck, type IgComment, type IgOverview, type IgPost, type IgWeek, type MkComplaints } from '@/lib/mkt-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export type Go = (p: Record<string, string>) => void;
const day = (d?: string | null) => (d ? fmtDate(d) : '—');
const opts = (m: Record<string, string>, t: (s: string) => string) => Object.entries(m).map(([value, l]) => ({ value, label: t(l) }));
const Line = ({ label, value }: { label: string; value: string }) => (
  <View style={os.line}><T size="sm" muted style={{ flex: 1 }}>{label}</T><T size="sm" weight="500">{value}</T></View>
);

/** Hands text to the phone's share sheet (Copy, Instagram…). */
export function useShareText() {
  const { t } = useSession();
  return (message: string) => { Share.share({ message }).catch(() => Alert.alert(t('Sharing is not available on this device'))); };
}
export function useDone() {
  const { t } = useSession();
  const qc = useQueryClient();
  return (msg: string) => { void qc.invalidateQueries({ queryKey: ['mkt'] }); Alert.alert(t(msg)); };
}

export function MktOverview({ go }: { go: Go }) {
  const { t } = useSession();
  const qc = useQueryClient();
  const r = useQuery({ queryKey: ['mkt', 'overview'], queryFn: () => api<IgOverview>('GET', '/api/instagram') });
  const [busy, setBusy] = useState(false);
  if (r.isPending) return <Loading />;
  if (r.isError) return <Failed error={r.error} retry={() => { void r.refetch(); }} />;
  const o = r.data;
  const quiet = o.days_since_post == null || o.days_since_post > 3;
  const starter = async () => {
    setBusy(true);
    try {
      const x = await api<{ posts: number; comments: number; branches: number }>('POST', '/api/instagram/starter');
      await qc.invalidateQueries({ queryKey: ['mkt'] });
      Alert.alert(t('Loaded {p} posts, {c} comments and {b} branches', { p: x.posts, c: x.comments, b: x.branches }));
    } catch (e) { Alert.alert(t('Not sent'), t((e as Error).message)); } finally { setBusy(false); }
  };
  return <>
    {o.starter_loaded ? null : (
      <Card title={t('Start with the ready-made plan')} bodyStyle={{ gap: space.sm }}>
        <T size="sm" muted>{t('Four weeks of posts (captions in Arabic and English, what to shoot) and the comments from the 20 December review with a reply drafted for each, and the branch opening hours from the highlight. Offer prices are left as [..] for you to fill in.')}</T>
        <Button label={t('Load the plan')} icon="download-outline" busy={busy} onPress={() => { void starter(); }} />
      </Card>
    )}
    <Stats>
      <Stat value={day(o.last_posted)} label={t('Last post')} />
      <Stat value={igNum(o.open_comments)} label={t('Comments waiting for a reply')} hot={o.open_comments > 0} />
      <Stat value={igNum(o.open_complaints)} label={t('Complaints waiting')} hot={o.open_complaints > 0} />
      <Stat value={`${igNum(o.week.posted)} / ${igNum(o.week.posted + o.week.planned)}`} label={t('Posts this week, done / planned')} />
    </Stats>
    {quiet ? <Note tone="warn">{`${o.last_posted ? t('Nothing posted for {n} days.', { n: o.days_since_post ?? 0 }) : t('No post recorded yet.')} ${t('Aim for three posts a week.')}`}</Note> : null}
    {o.overdue ? <Note tone="warn">{t('{n} planned posts are past their day. Post them or mark them skipped.', { n: o.overdue })}</Note> : null}
    <Card title={t('Next posts')} right={<Button small kind="plain" label={t('Post plan')} onPress={() => go({ tab: 'plan' })} />} bodyStyle={{ gap: 6 }}>
      {o.next.length ? o.next.map((x) => (
        <View key={x.id} style={os.line}>
          <View style={{ flex: 1 }}><T size="sm" weight="500">{x.title}</T><T size="xs" muted>{`${day(x.plan_day)} · ${t(IG_KIND[x.kind] ?? x.kind)}`}</T></View>
          <Badge label={t(IG_PSTATUS[x.status] ?? x.status)} tone={IG_PTONE[x.status] ?? 'plain'} />
        </View>
      )) : <T size="sm" muted>{t('Nothing planned. Add posts in the Post plan.')}</T>}
    </Card>
    <Card title={t('Comments waiting, by subject')} right={<Button small kind="plain" label={t('Comments')} onPress={() => go({ tab: 'comments' })} />} bodyStyle={{ gap: 6 }}>
      {o.open_by_topic.length ? o.open_by_topic.map((x) => <Line key={x.topic} label={t(IG_TOPIC[x.topic] ?? x.topic)} value={igNum(x.n)} />) : <T size="sm" muted>{t('All comments answered')}</T>}
    </Card>
    <T size="xs" muted>{o.last_check ? `${t('Last weekly check')}: ${day(o.last_check.week_start)}` : t('No weekly check yet.')}</T>
  </>;
}

export function postSheet(t: (s: string) => string, x: IgPost | null, save: (v: Record<string, unknown>) => Promise<void>): SheetSpec {
  const v = (k: keyof IgPost) => (x?.[k] == null ? undefined : String(x[k]));
  return {
    title: t(x ? 'Edit post' : 'Add a post'), ok: t('Save'), done: 'Saved',
    fields: [
      { name: 'plan_day', label: t('Day to post'), kind: 'date', required: true, value: x?.plan_day ?? riyadhToday() },
      { name: 'kind', label: t('Type'), kind: 'choose', required: true, value: x?.kind ?? 'PHOTO', options: opts(IG_KIND, t) },
      { name: 'theme', label: t('Theme'), kind: 'choose', required: true, value: x?.theme ?? 'PRODUCT', options: opts(IG_THEME, t) },
      { name: 'status', label: t('Status'), kind: 'choose', required: true, value: x?.status ?? 'PLANNED', options: opts(IG_PSTATUS, t) },
      { name: 'title', label: t('Title (for us)'), required: true, value: v('title') },
      { name: 'caption_ar', label: t('Arabic caption'), kind: 'long', max: 2200, value: v('caption_ar') },
      { name: 'caption_en', label: t('English caption'), kind: 'long', max: 2200, value: v('caption_en') },
      { name: 'hashtags', label: t('Hashtags'), value: v('hashtags') },
      { name: 'visual_brief', label: t('What to shoot'), kind: 'long', max: 1000, value: v('visual_brief') },
      { name: 'post_url', label: t('Instagram link (after posting)'), value: v('post_url'), placeholder: 'https://www.instagram.com/p/...' },
      { name: 'posted_at', label: t('Day it was posted'), kind: 'date', value: v('posted_at') },
      { name: 'likes', label: t('Likes'), kind: 'number', value: v('likes') },
      { name: 'comments', label: t('Comments'), kind: 'number', value: v('comments') },
      { name: 'views', label: t('Views (Reels)'), kind: 'number', value: v('views') },
      { name: 'notes', label: t('Notes'), kind: 'long', max: 1000, value: v('notes') },
    ],
    save: async (f) => { await save(Object.fromEntries(['plan_day', 'kind', 'theme', 'status', 'title', 'caption_ar', 'caption_en', 'hashtags', 'visual_brief', 'post_url', 'posted_at', 'likes', 'comments', 'views', 'notes'].map((k) => [k, f[k] ?? '']))); },
  };
}

export function MktPlan() {
  const { t } = useSession();
  const shareText = useShareText();
  const done = useDone();
  const r = useQuery({ queryKey: ['mkt', 'posts'], queryFn: () => api<{ from: string; to: string; posts: IgPost[] }>('GET', '/api/instagram/posts?from=&to=') });
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const edit = (x: IgPost | null) => setSheet(postSheet(t, x, async (b) => { await api(x ? 'PUT' : 'POST', x ? `/api/instagram/posts/${x.id}` : '/api/instagram/posts', b); }));
  return <>
    {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : <>
      <View style={os.row}>
        <T size="sm" muted style={{ flex: 1 }}>{`${day(r.data.from)} – ${day(r.data.to)}`}</T>
        <Button small label={t('Add a post')} icon="add" onPress={() => edit(null)} />
      </View>
      {r.data.posts.length ? r.data.posts.map((x) => (
        <Card key={x.id} title={x.title} right={<Badge label={t(IG_PSTATUS[x.status] ?? x.status)} tone={IG_PTONE[x.status] ?? 'plain'} />} bodyStyle={{ gap: 4 }}>
          <T size="xs" muted>{`${day(x.plan_day)} · ${t(IG_KIND[x.kind] ?? x.kind)} · ${t(IG_THEME[x.theme] ?? x.theme)}`}</T>
          {x.caption_ar ? <T size="sm" style={{ writingDirection: 'rtl', textAlign: 'right' }} numberOfLines={5}>{x.caption_ar}</T> : null}
          {x.visual_brief ? <T size="xs" muted>{`${t('Shoot')}: ${x.visual_brief}`}</T> : null}
          {x.publish && ['SCHEDULED', 'PREPARING', 'READY'].includes(x.publish.state) ? <T size="xs">{`${t('Goes out by itself')}: ${fmtDateTime(x.publish.publish_at)}. ${t('Take it off the schedule on the website to change it.')}`}</T> : null}
          {x.publish?.state === 'PUBLISHING' ? <T size="xs">{t('Being published now')}</T> : null}
          {x.publish?.state === 'FAILED' ? <T size="xs">{`${t('It was not published')}: ${t(x.publish.error ?? '')}`}</T> : null}
          {x.status === 'POSTED' ? <T size="sm">{`${igNum(x.likes)} ♥ · ${igNum(x.comments)} 💬${x.views ? ` · ${igNum(x.views)} ▶` : ''}`}</T> : null}
          <View style={[os.row, { flexWrap: 'wrap', gap: space.sm, marginTop: 4 }]}>
            {x.caption_ar ? <Button small kind="plain" icon="share-outline" label={t('Share the caption')} onPress={() => shareText(captionText(x))} /> : null}
            {x.post_url ? <Button small kind="plain" icon="open-outline" label={t('Open on Instagram')} onPress={() => { void Linking.openURL(x.post_url!); }} /> : null}
            <Button small kind="plain" icon="create-outline" label={t('Edit')} onPress={() => edit(x)} />
          </View>
        </Card>
      )) : <Empty icon="calendar-outline" text={t('No posts planned yet')} />}
    </>}
    <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); done(msg); }} />
  </>;
}

function commentSheet(t: (s: string) => string, x: IgComment | null, all: boolean, branches: IgBranch[]): SheetSpec {
  const v = (k: keyof IgComment) => (x?.[k] == null ? undefined : String(x[k]));
  return {
    title: t(x ? 'Edit comment' : all ? 'Add a complaint' : 'Add a comment'), ok: t('Save'), done: 'Saved',
    fields: [
      { name: 'comment_text', label: t('Comment'), kind: 'long', max: 2200, required: true, value: v('comment_text') },
      { name: 'channel', label: t('Where it was made'), kind: 'choose', required: true, value: x?.channel ?? (all ? 'GOOGLE' : 'INSTAGRAM'), options: opts(IG_CHANNEL, t) },
      { name: 'author', label: t('Customer name or account'), value: v('author') },
      { name: 'comment_day', label: t('Day of the comment'), kind: 'date', value: x?.comment_day ?? riyadhToday() },
      { name: 'topic', label: t('Subject'), kind: 'choose', required: true, value: x?.topic ?? (all ? 'QUALITY' : 'QUESTION'), options: opts(IG_TOPIC, t) },
      { name: 'branch_id', label: t('Branch (if named)'), kind: 'choose', value: v('branch_id') ?? '', options: [{ value: '', label: '—' }, ...branches.map((b) => ({ value: String(b.branch_id), label: b.branch_name }))] },
      { name: 'post_url', label: t('Link (post or review)'), value: v('post_url'), placeholder: 'https://...' },
      { name: 'reply_draft', label: t('Our reply'), kind: 'long', max: 2200, value: v('reply_draft') },
      { name: 'status', label: t('Status'), kind: 'choose', required: true, value: x?.status ?? 'OPEN', options: opts(IG_CSTATUS, t) },
    ],
    save: async (f) => {
      const body = Object.fromEntries(['comment_text', 'channel', 'author', 'comment_day', 'topic', 'branch_id', 'post_url', 'reply_draft', 'status'].map((k) => [k, f[k] ?? '']));
      await api(x ? 'PUT' : 'POST', x ? `/api/instagram/comments/${x.id}` : '/api/instagram/comments', body);
    },
  };
}

export function MktComments({ all, status, go }: { all: boolean; status: string; go: Go }) {
  const { t } = useSession();
  const shareText = useShareText();
  const done = useDone();
  const st = status || 'OPEN';
  const qs = commentsQs(all, st);
  const r = useQuery({ queryKey: ['mkt', 'comments', qs], queryFn: () => api<{ comments: IgComment[] }>('GET', `/api/instagram/comments?${qs}`) });
  const br = useQuery({ queryKey: ['mkt', 'branches'], queryFn: () => api<{ rows: IgBranch[] }>('GET', '/api/instagram/branches') });
  const sum = useQuery({ queryKey: ['mkt', 'complaints'], enabled: all, queryFn: () => api<MkComplaints>('GET', '/api/marketing/complaints?days=30') });
  const rep = useQuery({ queryKey: ['mkt', 'complaints-report'], enabled: all, queryFn: () => api<CpReport>('GET', '/api/complaints/report') });
  const own = useQuery({ queryKey: ['mkt', 'complaint-owners'], enabled: all, queryFn: () => api<{ owners: CpOwner[] }>('GET', '/api/complaints/owners') });
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const answered = (c: IgComment) => setSheet({
    title: t('How was it answered?'), ok: t('Save'), done: 'Saved',
    fields: [{ name: 'status', label: t('Status'), kind: 'choose', required: true, value: 'REPLIED', options: ['REPLIED', 'DM', 'HIDDEN', 'NO_REPLY'].map((k) => ({ value: k, label: t(IG_CSTATUS[k]) })) }],
    save: async (v) => { await api('PUT', `/api/instagram/comments/${c.id}`, { status: v.status }); },
  });
  // the follow-up of one complaint: owner, deadline, order, what the customer was given and its cost, settled or not
  const followUp = (c: IgComment) => {
    const f = c.follow!;
    setSheet({
      title: t('Complaint follow-up'), ok: t('Save'), done: 'Saved',
      fields: [
        { name: 'owner_id', label: t('Person responsible'), kind: 'choose', value: f.owner_id == null ? '' : String(f.owner_id), options: [{ value: '', label: t('Nobody yet') }, ...(own.data?.owners ?? []).map((o) => ({ value: String(o.id), label: o.name }))] },
        { name: 'due_day', label: t('Deadline'), kind: 'date', required: true, value: f.due_day },
        { name: 'order_ref', label: t('Order number'), max: 40, value: f.order_ref ?? undefined },
        { name: 'customer_phone', label: t('Customer phone'), max: 30, value: f.customer_phone ?? undefined },
        { name: 'comp_kind', label: t('Compensation'), kind: 'choose', required: true, value: f.comp_kind, options: opts(CP_COMP, t) },
        { name: 'comp_cost', label: t('Compensation cost (SAR)'), kind: 'decimal', value: f.comp_kind === 'NONE' ? undefined : (f.comp_cost_h / 100).toFixed(2) },
        { name: 'comp_note', label: t('Compensation details'), max: 200, value: f.comp_note ?? undefined },
        { name: 'fault', label: t('Was the branch at fault?'), kind: 'choose', required: true, value: f.fault, options: opts(CP_FAULT, t) },
        { name: 'settle', label: t('Follow-up state'), kind: 'choose', required: true, value: f.state === 'SETTLED' ? '1' : '0', options: [{ value: '0', label: t('To settle') }, { value: '1', label: t(CP_SETTLED) }] },
        { name: 'outcome', label: t('What was done'), kind: 'long', max: 600, value: f.outcome ?? undefined },
      ],
      save: async (v) => { await api('PUT', `/api/complaints/${c.id}`, followBody(v)); },
    });
  };
  const s = sum.data;
  const cp = rep.data;
  return <>
    {all && s ? (
      <Card title={t('Complaints in the last 30 days, by branch')} bodyStyle={{ gap: 6 }}>
        {s.branches.length ? s.branches.map((b, i) => (
          <View key={i} style={{ gap: 2 }}>
            <View style={os.line}>
              <T size="sm" weight="500" style={{ flex: 1 }}>{b.branch_name || t('No branch named')}</T>
              <T size="sm" weight="600">{igNum(b.total)}</T>
            </View>
            <T size="xs" muted>{[...Object.entries(b.channels).filter(([, n]) => n).map(([c, n]) => `${t(IG_CHANNEL[c] ?? c)} ${igNum(n)}`), b.open ? `${t('Waiting for a reply')} ${igNum(b.open)}` : ''].filter(Boolean).join(' · ')}</T>
          </View>
        )) : <T size="sm" muted>{t('No complaints recorded')}</T>}
        {s.topics.length ? <T size="xs" muted>{s.topics.map((x) => `${t(IG_TOPIC[x.topic] ?? x.topic)}: ${igNum(x.n)}`).join(' · ')}</T> : null}
      </Card>
    ) : null}
    {all && cp ? (
      <Card title={t('Follow-up and compensation in the last 30 days, by branch')} bodyStyle={{ gap: 6 }}>
        <Stats>
          <Stat label={t('Complaints to settle')} value={String(cp.totals.open)} />
          <Stat label={t('Past the deadline')} value={String(cp.totals.late)} hot={cp.totals.late > 0} />
          <Stat label={t('Nobody responsible')} value={String(cp.totals.no_owner)} />
          <Stat label={t('Compensation cost (SAR)')} value={cpSar(cp.totals.cost_h)} />
        </Stats>
        {cp.branches.length ? cp.branches.map((b, i) => (
          <View key={i} style={{ gap: 2 }}>
            <View style={os.line}>
              <T size="sm" weight="500" style={{ flex: 1 }}>{b.branch_name || t('No branch named')}</T>
              <T size="sm" weight="600">{igNum(b.complaints)}</T>
            </View>
            <T size="xs" muted>{reportLine(b, t)}</T>
          </View>
        )) : <T size="sm" muted>{t('No complaints recorded')}</T>}
        {cp.kinds.length ? <T size="xs" muted>{cp.kinds.map((k) => `${t(CP_COMP[k.kind] ?? k.kind)}: ${igNum(k.n)} · ${cpSar(k.cost_h)} ${t('SAR')}`).join(' · ')}</T> : null}
      </Card>
    ) : null}
    <View style={os.row}>
      <View style={{ flex: 1 }}><Chips items={all ? [['OPEN', t('Waiting for a reply')], ['FOLLOW', t('To settle')], ['ALL', t('All')]] : [['OPEN', t('Waiting for a reply')], ['ALL', t('All')]]} value={st === 'ALL' ? 'ALL' : all && st === 'FOLLOW' ? 'FOLLOW' : 'OPEN'} onChange={(v) => go({ status: v })} /></View>
      <Button small label={t(all ? 'Add a complaint' : 'Add a comment')} icon="add" disabled={!br.data} onPress={() => setSheet(commentSheet(t, null, all, br.data?.rows ?? []))} />
    </View>
    <Note tone="info">{t('Complaints: apologise in public, ask for the order number in a private message, and pass it to the branch manager the same day.')}</Note>
    {all ? <Note>{t('Each complaint has a person responsible and a deadline: press “Follow up” to set them, to record the compensation and its cost, and to settle it. The branch sees the complaints about it and writes its answer.')}</Note> : null}
    {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : r.data.comments.length ? r.data.comments.map((c) => (
      <Card key={c.id} title={t(IG_TOPIC[c.topic] ?? c.topic)} right={<Badge label={t(IG_CSTATUS[c.status] ?? c.status)} tone={IG_CTONE[c.status] ?? 'plain'} />} bodyStyle={{ gap: 4 }}>
        <T size="xs" muted>{[day(c.comment_day), all ? t(IG_CHANNEL[c.channel] ?? c.channel) : '', c.branch_name ?? ''].filter(Boolean).join(' · ')}</T>
        <T size="sm">{c.author ? `${c.author}: ${c.comment_text}` : c.comment_text}</T>
        {c.reply_draft ? <T size="sm" color={color.ink2}>{`${t('Reply')}: ${c.reply_draft}`}</T> : null}
        {c.follow ? <View style={[os.row, { flexWrap: 'wrap', gap: space.sm }]}><Badge label={t(followState(c.follow)[0])} tone={followState(c.follow)[1]} /><T size="xs" muted style={{ flex: 1 }}>{followLines(c.follow, t, day).join(' · ')}</T></View> : null}
        {c.follow?.branch_note ? <T size="sm" color={color.ink2}>{`${t('The branch’s answer')}: ${c.follow.branch_note}`}</T> : null}
        <View style={[os.row, { flexWrap: 'wrap', gap: space.sm, marginTop: 4 }]}>
          {c.reply_draft ? <Button small kind="plain" icon="share-outline" label={t('Share the reply')} onPress={() => shareText(c.reply_draft!)} /> : null}
          {c.post_url ? <Button small kind="plain" icon="open-outline" label={t('Open link')} onPress={() => { void Linking.openURL(c.post_url!); }} /> : null}
          {c.status === 'OPEN' ? <Button small icon="checkmark" label={t('Done')} onPress={() => answered(c)} /> : null}
          {c.follow ? <Button small kind="plain" icon="flag-outline" label={t('Follow up')} disabled={!own.data} onPress={() => followUp(c)} /> : null}
          <Button small kind="plain" icon="create-outline" label={t('Edit')} disabled={!br.data} onPress={() => setSheet(commentSheet(t, c, all, br.data?.rows ?? []))} />
        </View>
      </Card>
    )) : <Empty icon="chatbubbles-outline" text={t(all && st === 'FOLLOW' ? 'No complaints to settle' : 'No comments waiting')} />}
    <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); done(msg); }} />
  </>;
}

export function MktWeek() {
  const { t } = useSession();
  const qc = useQueryClient();
  const r = useQuery({ queryKey: ['mkt', 'checks'], queryFn: () => api<{ week: IgWeek; checks: IgCheck[] }>('GET', '/api/instagram/checks') });
  const w = r.data?.week;
  const cur = r.data?.checks.find((c) => c.week_start === w?.week_start);
  const [f, setF] = useState({ followers: '', posts: '', summary: '', urgent: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => {
    if (w) setF({ followers: cur?.followers == null ? '' : String(cur.followers), posts: String(cur?.posts_in_week ?? w.posted), summary: cur?.summary ?? '', urgent: cur?.urgent ?? '' });
  }, [w?.week_start, cur?.summary]); // eslint-disable-line react-hooks/exhaustive-deps
  if (r.isPending) return <Loading />;
  if (r.isError || !w) return <Failed error={r.error ?? new Error('Something went wrong')} retry={() => { void r.refetch(); }} />;
  const set = (k: keyof typeof f) => (v: string) => setF((o) => ({ ...o, [k]: v }));
  const save = async () => {
    setBusy(true); setErr('');
    try {
      await api('POST', '/api/instagram/checks', { week_start: w.week_start, followers: f.followers, posts_in_week: f.posts, summary: f.summary, urgent: f.urgent });
      await qc.invalidateQueries({ queryKey: ['mkt'] });
      Alert.alert(t('Saved'));
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return <>
    <Card title={`${t('This week')} ${day(w.week_start)} – ${day(w.week_end)}`} bodyStyle={{ gap: space.sm }}>
      <Stats>
        <Stat value={igNum(w.posted)} label={t('Posts made')} />
        <Stat value={igNum(w.likes)} label={t('Likes on them')} />
        <Stat value={igNum(w.open_complaints)} label={t('Complaints still waiting (all weeks)')} hot={w.open_complaints > 0} />
      </Stats>
      <T size="sm" weight="600">{t('Comments by subject')}</T>
      {w.topics.length ? w.topics.map((x) => <Line key={x.topic} label={t(IG_TOPIC[x.topic] ?? x.topic)} value={igNum(x.n)} />) : <T size="sm" muted>{t('None recorded')}</T>}
      <T size="sm" weight="600">{t('By branch')}</T>
      {w.branches.length ? w.branches.map((b) => <Line key={b.branch_name} label={b.branch_name} value={`${igNum(b.n)} · ${t('Complaints')} ${igNum(b.complaints)}`} />) : <T size="sm" muted>{t('No branch named')}</T>}
      <T size="xs" muted>{t('Delivery complaints for a branch: compare with its delivery times in Delivery Drivers.')}</T>
    </Card>
    <Card title={t('Record this week’s check')} bodyStyle={{ gap: space.sm }}>
      <Field label={t('Followers')} value={f.followers} onChangeText={set('followers')} keyboardType="number-pad" />
      <Field label={t('Posts this week')} value={f.posts} onChangeText={set('posts')} keyboardType="number-pad" />
      <Field label={t('What people said, what worked')} value={f.summary} onChangeText={set('summary')} multiline numberOfLines={4} />
      <Field label={t('Urgent (for the manager)')} value={f.urgent} onChangeText={set('urgent')} multiline numberOfLines={2} />
      {err ? <Note tone="bad">{t(err)}</Note> : null}
      <Button label={t('Save')} icon="checkmark" busy={busy} disabled={!f.summary.trim()} onPress={() => { void save(); }} />
    </Card>
    <Card title={t('Earlier weeks')} bodyStyle={{ gap: space.sm }}>
      {r.data.checks.length ? r.data.checks.map((c) => (
        <View key={c.week_start} style={{ gap: 2 }}>
          <T size="sm" weight="600">{`${day(c.week_start)} · ${t('Followers')} ${igNum(c.followers)} · ${t('Posts')} ${igNum(c.posts_in_week)}`}</T>
          <T size="sm">{c.summary}</T>
          {c.urgent ? <T size="sm" color={color.bad}>{c.urgent}</T> : null}
        </View>
      )) : <T size="sm" muted>{t('No weekly check yet')}</T>}
    </Card>
  </>;
}

export const openAccount = (url: string) => { void Linking.openURL(url); };
export const goLink = (id?: number) => router.push(id ? { pathname: '/mkt/link', params: { id: String(id) } } : '/mkt/link');
export const goOffer = (id?: number) => router.push(id ? { pathname: '/mkt/offer', params: { id: String(id) } } : '/mkt/offer');
