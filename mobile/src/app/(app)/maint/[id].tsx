// One maintenance job, native (the website's MaintJob): what happens next and the buttons for it, the facts,
// the supervisor's assign & plan, cost and parts boxes, notes and history.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Choose } from '@/components/Choose';
import { DateTimeField } from '@/components/DateTimeField';
import { Badge, Button, Card, Field, Loading, Note, Screen, T, TopBar } from '@/components/ui';
import { JobVoice } from '@/components/VoiceNote';
import { api } from '@/lib/api';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import { catIcon, historyLine, M_STATE, nextStep, P_TONE, priorityLabel, whereLine, type Job, type Meta } from '@/lib/maint-core';
import { useSession } from '@/lib/session';
import { color, font, radius, space, text } from '@/lib/theme';

type Ask = { title: string; ok: string; danger?: boolean; intro?: string; fields: { name: string; label: string; required?: boolean; date?: boolean; long?: boolean }[]; run: (v: Record<string, string>) => Promise<unknown>; done: string };
interface PartItem { id: number; item_code: string; item_name: string; unit: string | null; warehouse_name: string }

export default function MaintJobScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, user } = useSession();
  const qc = useQueryClient();
  const role = user?.role;
  const sup = role === 'MAINT_SUPERVISOR';
  const job = useQuery({ queryKey: ['maint', 'job', id], queryFn: () => api<Job>('GET', `/api/maint/jobs/${id}`) });
  const meta = useQuery({ queryKey: ['maint', 'meta'], queryFn: () => api<Meta>('GET', '/api/maint/meta'), enabled: sup });
  const parts = useQuery({ queryKey: ['maint', 'part-items'], queryFn: () => api<PartItem[]>('GET', '/api/maint/part-items'), enabled: !!job.data?.can.parts });
  useFocusEffect(useCallback(() => { void job.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const [ask, setAsk] = useState<Ask | null>(null);
  const [busy, setBusy] = useState('');
  const back = () => (router.canGoBack() ? router.back() : router.replace('/maint'));

  const refresh = async () => { await job.refetch(); void qc.invalidateQueries({ queryKey: ['maint'] }); };
  const act = async (key: string, run: () => Promise<unknown>, msg: string) => {
    setBusy(key);
    try { await run(); void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); await refresh(); if (msg) Alert.alert(t(msg)); } catch (e) { Alert.alert(t('Not saved'), t((e as Error).message)); } finally { setBusy(''); }
  };

  if (job.isPending) return <Screen><TopBar title={t('Maintenance')} icon="construct" onBack={back} /><Loading /></Screen>;
  if (job.isError) return (
    <Screen><TopBar title={t('Maintenance')} icon="construct" onBack={back} />
      <View style={{ padding: space.lg, gap: space.md }}><Note tone="bad">{t(job.error.message)}</Note><Button label={t('Try again')} onPress={() => { void job.refetch(); }} /></View></Screen>
  );
  const j = job.data;
  const st = M_STATE[j.status];
  const pt = P_TONE[j.priority];
  const path = (p: string) => `/api/maint/jobs/${j.id}/${p}`;
  const c = j.can;

  const actions: [string, string, 'primary' | 'plain' | 'dark', () => void][] = [];
  if (c.start) actions.push(['start', 'Start work', 'primary', () => { void act('start', () => api('POST', path('start'), {}), 'Work started'); }]);
  if (c.finish) actions.push(['finish', 'Mark as done', 'primary', () => setAsk({ title: t('Finish {n}', { n: j.number }), ok: t('Mark as done'), fields: [{ name: 'work_note', label: t('What was done?'), required: true, long: true }], run: (v) => api('POST', path('done'), v), done: 'Marked as done' })]);
  if (c.close) actions.push(['close', 'Check & close', 'primary', () => setAsk({
    title: t('Close {n}?', { n: j.number }), ok: t('Close job'),
    intro: t(j.document ? 'Enter the new expiry date to update the document register.' : 'Confirm the work was checked and is complete.'),
    fields: [{ name: 'note', label: t('Note (optional)'), long: true }, ...(j.document ? [{ name: 'new_expires_on', label: `${t('New expiry of')} ${j.document.title}`, date: true }, { name: 'new_reference_no', label: t('New reference no. (optional)') }] : [])],
    run: (v) => api('POST', path('close'), v), done: 'Job closed',
  })]);
  if (c.send_back) actions.push(['back', 'Send back', 'plain', () => setAsk({ title: t('Send back to the technician?'), ok: t('Send back'), fields: [{ name: 'reason', label: t('What still needs doing?'), required: true, long: true }], run: (v) => api('POST', path('send-back'), v), done: 'Sent back' })]);
  if (c.reject) actions.push(['reject', 'Reject', 'plain', () => setAsk({ title: t('Reject {n}?', { n: j.number }), ok: t('Reject'), danger: true, fields: [{ name: 'reason', label: t('Reason (the requester will see it)'), required: true, long: true }], run: (v) => api('POST', path('reject'), v), done: 'Rejected' })]);
  if (c.cancel) actions.push(['cancel', 'Cancel', 'plain', () => Alert.alert(t('Cancel {n}?', { n: j.number }), '', [
    { text: t('Keep'), style: 'cancel' },
    { text: t('Cancel job'), style: 'destructive', onPress: () => { void act('cancel', () => api('POST', path('cancel'), {}), 'Cancelled'); } },
  ])]);

  const info: [string, ReactNode][] = [
    ['Where', <T key="w">{whereLine(j) || '—'}</T>],
    ['Reported by', <View key="r"><T>{j.requested_by_name}</T><T size="xs" muted>{fmtDateTime(j.requested_at)}</T></View>],
    ['Due', <T key="d" color={j.overdue ? color.bad : color.ink}>{j.due_date ? fmtDate(j.due_date) : '—'}</T>],
    ['Technician', <T key="t">{j.tech_name || '—'}</T>],
    ['Contractor', <T key="c">{j.contractor_name || '—'}</T>],
  ];
  if (j.started_at) info.push(['Started', <T key="s">{fmtDateTime(j.started_at)}</T>]);
  if (j.done_at) info.push(['Done', <View key="dn"><T>{fmtDateTime(j.done_at)}</T>{j.done_by_name ? <T size="xs" muted>{j.done_by_name}</T> : null}</View>]);
  if (j.closed_at) info.push([j.status === 'CLOSED' ? 'Closed' : 'Ended', <View key="cl"><T>{fmtDateTime(j.closed_at)}</T>{j.closed_by_name ? <T size="xs" muted>{j.closed_by_name}</T> : null}</View>]);
  if (j.document) info.push(['Document', <View key="doc"><T>{j.document.title}</T><T size="xs" muted>{j.document.doc_type} · {t('expires')} {fmtDate(j.document.expires_on)}</T></View>]);

  return (
    <Screen>
      <TopBar title={j.number} icon="construct" onBack={back} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={s.wrap} keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={job.isRefetching} onRefresh={() => { void job.refetch(); }} tintColor={color.accent} />}>
          <View style={s.head}>
            <View style={s.icon}><Ionicons name={catIcon(j.category) as never} size={26} color="#fff" /></View>
            <View style={{ flex: 1, gap: 4 }}>
              <T size="xl" weight="700">{j.title}</T>
              <T size="sm" muted>{j.number} · {t(j.category_label)}</T>
              <View style={s.badges}>
                {st ? <Badge label={t(st[0])} tone={st[1]} /> : null}
                {pt ? <Badge label={t(priorityLabel(j.priority))} tone={pt} /> : null}
                {j.kind === 'MANDATORY' ? <Badge label={t('Mandatory')} tone="navy" dot={false} /> : null}
              </View>
            </View>
          </View>

          <Card edge={j.overdue ? color.bad : color.gold400} bodyStyle={{ gap: space.md }}>
            <T weight="600" color={j.overdue ? color.bad : color.ink}>
              {j.overdue ? `${t('Overdue.')} ` : ''}{t(nextStep(j, sup))}{j.status === 'REJECTED' && j.reject_reason ? ` ${j.reject_reason}` : ''}
            </T>
            {actions.length ? (
              <View style={s.acts}>
                {actions.map(([k, l, kind, on]) => <Button key={k} label={t(l)} kind={kind} onPress={on} busy={busy === k} style={{ flexGrow: 1 }} />)}
              </View>
            ) : null}
          </Card>

          <Card bodyStyle={s.grid}>
            {info.map(([k, v]) => <View key={k} style={s.cell}><T size="xs" weight="600" muted>{t(k)}</T>{v}</View>)}
          </Card>

          {j.voice_file ? <Card title={t('Voice note')}><JobVoice jobId={j.id} seconds={j.voice_seconds} /></Card> : null}
          {j.description ? <Card title={t('Details')}><T>{j.description}</T></Card> : null}
          {j.work_note ? <Note tone="ok">{t('Work done:')} {j.work_note}</Note> : null}

          {c.edit && meta.data ? <PlanBox j={j} m={meta.data} onSaved={refresh} /> : null}
          {sup && (c.cost || j.cost_h != null) ? <CostBox j={j} onSaved={refresh} /> : null}
          {j.parts.length || c.parts ? <PartsBox j={j} items={parts.data ?? []} onSaved={refresh} /> : null}

          <Card title={t('Notes')} bodyStyle={{ gap: space.md }}>
            {j.notes.length ? j.notes.map((n, i) => (
              <View key={i} style={s.note}>
                <T size="xs" muted>{fmtDateTime(n.at)} · {n.user_name || t('System')}</T>
                <T>{n.note}</T>
              </View>
            )) : <T muted>{t('No notes yet.')}</T>}
            {c.note ? <AddNote onSend={(note) => api('POST', path('note'), { note }).then(refresh)} /> : null}
          </Card>

          <Card title={t('History')} bodyStyle={{ gap: space.sm }}>
            {j.history.map((h, i) => (
              <View key={i} style={s.hist}>
                <View style={s.dot} />
                <View style={{ flex: 1 }}>
                  <T size="xs" muted>{fmtDateTime(h.at)} · {h.user_name || t('System')}</T>
                  <T size="sm">{t(historyLine(h.summary, j.number))}</T>
                </View>
              </View>
            ))}
          </Card>
        </ScrollView>
      </KeyboardAvoidingView>
      <AskSheet ask={ask} onClose={() => setAsk(null)} onDone={async (msg) => { setAsk(null); await refresh(); Alert.alert(t(msg)); }} />
    </Screen>
  );
}

// Assign & plan (supervisor, while the job is open).
function PlanBox({ j, m, onSaved }: { j: Job; m: Meta; onSaved: () => Promise<void> }) {
  const { t } = useSession();
  const init = () => ({ tech_id: j.tech_id ? String(j.tech_id) : '', contractor_id: j.contractor_id ? String(j.contractor_id) : '', contractor_name: '', due_date: j.due_date ?? '', priority: j.priority, category: j.category });
  const [v, setV] = useState(init);
  useEffect(() => { setV(init()); }, [j.tech_id, j.contractor_id, j.due_date, j.priority, j.category]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k: keyof ReturnType<typeof init>) => (x: string) => setV((o) => ({ ...o, [k]: x }));
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try { await api('PUT', `/api/maint/jobs/${j.id}`, v); await onSaved(); Alert.alert(t('Saved')); } catch (e) { Alert.alert(t('Not saved'), t((e as Error).message)); } finally { setBusy(false); }
  };
  return (
    <Card title={t('Assign & plan')} bodyStyle={{ gap: space.md }}>
      <Choose label={t('Technician')} value={v.tech_id} onChange={set('tech_id')} none={t('— none —')}
        options={(m.technicians ?? []).filter((x) => x.active || x.id === j.tech_id).map((x) => ({ value: String(x.id), label: x.name }))} />
      <Choose label={t('Outside contractor')} value={v.contractor_id} onChange={set('contractor_id')} none={t('— none —')}
        options={(m.contractors ?? []).filter((x) => x.active || x.id === j.contractor_id).map((x) => ({ value: String(x.id), label: x.supplier_name }))} />
      <Field label={t('…or new contractor')} value={v.contractor_name} onChangeText={set('contractor_name')} placeholder={t('Name')} />
      <View style={{ gap: 6 }}>
        <T size="sm" weight="500" color={color.ink2}>{t('Due date')}{v.due_date ? ` · ${fmtDate(v.due_date)}` : ''}</T>
        <View style={s.row}>
          <DateTimeField mode="date" value={v.due_date || riyadhToday()} onChange={set('due_date')} label={t('Due date')} />
          {v.due_date ? <Button small kind="plain" label={t('Clear')} onPress={() => set('due_date')('')} /> : null}
        </View>
      </View>
      <Choose label={t('Priority')} value={v.priority} onChange={set('priority')} options={m.priorities.map((p) => ({ value: p, label: t(priorityLabel(p)) }))} />
      <Choose label={t('Category')} value={v.category} onChange={set('category')} options={m.categories.map((x) => ({ value: x.code, label: t(x.label) }))} />
      <Button label={t('Save')} onPress={save} busy={busy} />
    </Card>
  );
}

// Cost excl. VAT and the contractor's invoice number (supervisor).
function CostBox({ j, onSaved }: { j: Job; onSaved: () => Promise<void> }) {
  const { t } = useSession();
  const [cost, setCost] = useState(j.cost_h != null ? (j.cost_h / 100).toFixed(2) : '');
  const [inv, setInv] = useState(j.invoice_no ?? '');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try { await api('PUT', `/api/maint/jobs/${j.id}/cost`, { cost, invoice_no: inv }); await onSaved(); Alert.alert(t('Cost saved')); } catch (e) { Alert.alert(t('Not saved'), t((e as Error).message)); } finally { setBusy(false); }
  };
  return (
    <Card title={t('Cost')} bodyStyle={{ gap: space.md }}>
      <Field label={t('Cost excl. VAT (SAR)')} value={cost} onChangeText={setCost} inputMode="decimal" placeholder="0.00" editable={j.can.cost} />
      <Field label={t('Contractor invoice no.')} value={inv} onChangeText={setInv} editable={j.can.cost} placeholder={j.contractor_id ? '' : t('Only for contractors')} />
      <T size="sm" muted>{t(j.contractor_id ? 'Contractor bills go to accounts for checking and payment.' : 'Own technician cost (parts, materials).')}</T>
      {j.can.cost ? <Button label={t('Save cost')} onPress={save} busy={busy} /> : null}
    </Card>
  );
}

// Parts taken from stock for this job (supervisor can take more).
function PartsBox({ j, items, onSaved }: { j: Job; items: PartItem[]; onSaved: () => Promise<void> }) {
  const { t } = useSession();
  const [item, setItem] = useState('');
  const [qty, setQty] = useState('');
  const [date, setDate] = useState(riyadhToday());
  const [busy, setBusy] = useState(false);
  const take = async () => {
    setBusy(true);
    try {
      await api('POST', `/api/maint/jobs/${j.id}/parts`, { date, lines: [{ item_id: item, quantity: qty }] });
      setItem(''); setQty(''); await onSaved(); Alert.alert(t('Taken from stock'));
    } catch (e) { Alert.alert(t('Not saved'), t((e as Error).message)); } finally { setBusy(false); }
  };
  return (
    <Card title={t('Parts from stock')} bodyStyle={{ gap: space.md }}>
      {j.parts.map((p, i) => (
        <View key={i} style={s.part}>
          <View style={{ flex: 1 }}>
            <T weight="600">{p.item_name}</T>
            <T size="xs" muted>{p.item_code} · {p.warehouse_name} · {fmtDate(p.issue_date)} · {p.issued_by_name}</T>
          </View>
          <T weight="700">{p.quantity} {p.unit ?? ''}</T>
        </View>
      ))}
      {j.can.parts ? (
        <>
          <Choose label={t('Item')} required value={item} onChange={setItem} placeholder={t('— choose —')}
            options={items.map((i) => ({ value: String(i.id), label: `${i.item_code} · ${i.item_name}${i.unit ? ` (${i.unit})` : ''}`, group: i.warehouse_name }))} />
          <Field label={t('Quantity')} required value={qty} onChangeText={setQty} inputMode="numeric" />
          <View style={{ gap: 6 }}>
            <T size="sm" weight="500" color={color.ink2}>{t('Date taken')} · {fmtDate(date)}</T>
            <DateTimeField mode="date" value={date} onChange={setDate} label={t('Date taken')} />
          </View>
          <T size="sm" muted>{t('The part leaves that stock at its cost price and counts as a maintenance cost of this job.')}</T>
          <Button label={t('Take from stock')} onPress={take} busy={busy} disabled={!item || !qty} />
        </>
      ) : null}
    </Card>
  );
}

function AddNote({ onSend }: { onSend: (note: string) => Promise<unknown> }) {
  const { t, lang } = useSession();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async () => {
    if (!note.trim()) return;
    setBusy(true);
    try { await onSend(note.trim()); setNote(''); } catch (e) { Alert.alert(t('Not sent'), t((e as Error).message)); } finally { setBusy(false); }
  };
  return (
    <View style={s.addNote}>
      <TextInput value={note} onChangeText={setNote} placeholder={t('Add a note or update')} placeholderTextColor={color.ink4} maxLength={1000} multiline
        style={[s.noteIn, { fontFamily: font(lang), textAlign: lang === 'ar' ? 'right' : 'left' }]} accessibilityLabel={t('Add a note or update')} />
      <Button small label={t('Add note')} onPress={send} busy={busy} disabled={!note.trim()} />
    </View>
  );
}

// The website's form modal, as a sheet: a few fields, then the button.
function AskSheet({ ask, onClose, onDone }: { ask: Ask | null; onClose: () => void; onDone: (msg: string) => Promise<void> }) {
  const { t, lang } = useSession();
  const insets = useSafeAreaInsets();
  const [v, setV] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => { setV({}); }, [ask]);
  if (!ask) return null;
  const ok = ask.fields.every((f) => !f.required || (v[f.name] ?? '').trim());
  const go = async () => {
    setBusy(true);
    try { await ask.run(v); void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); await onDone(ask.done); } catch (e) { Alert.alert(t('Not saved'), t((e as Error).message)); } finally { setBusy(false); }
  };
  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1, backgroundColor: color.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={s.sheetHead}>
          <T size="lg" weight="700" style={{ flex: 1 }}>{ask.title}</T>
          <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel={t('Close')}><Ionicons name="close" size={24} color={color.ink2} /></Pressable>
        </View>
        <ScrollView contentContainerStyle={[s.wrap, { paddingBottom: insets.bottom + 40 }]} keyboardShouldPersistTaps="handled">
          {ask.intro ? <T muted>{ask.intro}</T> : null}
          {ask.fields.map((f) => f.date ? (
            <View key={f.name} style={{ gap: 6 }}>
              <T size="sm" weight="500" color={color.ink2}>{f.label}{v[f.name] ? ` · ${fmtDate(v[f.name])}` : ''}</T>
              <DateTimeField mode="date" value={v[f.name] || riyadhToday()} onChange={(x) => setV((o) => ({ ...o, [f.name]: x }))} label={f.label} />
            </View>
          ) : f.long ? (
            <View key={f.name} style={{ gap: 6 }}>
              <T size="sm" weight="500" color={color.ink2}>{f.label}{f.required ? <T color={color.accent}> *</T> : null}</T>
              <TextInput value={v[f.name] ?? ''} onChangeText={(x) => setV((o) => ({ ...o, [f.name]: x }))} multiline autoFocus={f.required} maxLength={2000}
                style={[s.body, { fontFamily: font(lang), textAlign: lang === 'ar' ? 'right' : 'left' }]} accessibilityLabel={f.label} />
            </View>
          ) : (
            <Field key={f.name} label={f.label} required={f.required} value={v[f.name] ?? ''} onChangeText={(x) => setV((o) => ({ ...o, [f.name]: x }))} />
          ))}
          <Button label={ask.ok} onPress={go} busy={busy} disabled={!ok} kind={ask.danger ? 'dark' : 'primary'} />
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const s = StyleSheet.create({
  wrap: { padding: space.lg, gap: space.md, paddingBottom: 60 },
  head: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start' },
  icon: { width: 52, height: 52, borderRadius: 16, backgroundColor: color.accent, alignItems: 'center', justifyContent: 'center' },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  acts: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: space.md, columnGap: space.md },
  cell: { width: '46%', flexGrow: 1, gap: 2 },
  note: { gap: 2, paddingBottom: space.sm, borderBottomWidth: 1, borderBottomColor: color.line },
  hist: { flexDirection: 'row', gap: space.sm },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: color.gold400, marginTop: 5 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  part: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingBottom: space.sm, borderBottomWidth: 1, borderBottomColor: color.line },
  addNote: { gap: space.sm },
  noteIn: { minHeight: 70, borderWidth: 1, borderColor: color.line2, borderRadius: radius.md, padding: 12, backgroundColor: '#fff', fontSize: text.base, color: color.ink, textAlignVertical: 'top' },
  body: { minHeight: 110, borderWidth: 1, borderColor: color.line2, borderRadius: radius.md, padding: 12, backgroundColor: '#fff', fontSize: text.base, color: color.ink, textAlignVertical: 'top' },
  sheetHead: { flexDirection: 'row', alignItems: 'center', padding: space.lg, borderBottomWidth: 1, borderBottomColor: color.line },
});
