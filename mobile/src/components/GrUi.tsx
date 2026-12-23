// Pieces shared by the GR screens: state badges, the menu between them, and the forms the GR officer fills in
// (a licence or certificate, its renewal, a task, a fee) as FormSheet specs.
import { router } from 'expo-router';
import { View } from 'react-native';
import type { SheetSpec } from '@/components/FormSheet';
import { os } from '@/components/OrdersUi';
import { Badge, Button } from '@/components/ui';
import { api } from '@/lib/api';
import { grCan, GR_FEE_ST, GR_TASK_ST, taskDue, taskFromPaper, amountOk, type GrMeta, type GrPaper, type GrTask } from '@/lib/gr-core';
import { LOC_LABEL } from '@/lib/maint-core';
import { useSession } from '@/lib/session';

type Translate = (p: string, v?: Record<string, string | number>) => string;

export function GrTaskBadge({ status }: { status: string }) {
  const { t } = useSession();
  const [w, tone] = GR_TASK_ST[status] ?? [status, 'plain'];
  return <Badge label={t(w)} tone={tone} />;
}
export function GrFeeBadge({ status }: { status: string }) {
  const { t } = useSession();
  const [w, tone] = GR_FEE_ST[status] ?? [status, 'plain'];
  return <Badge label={t(w)} tone={tone} />;
}
// Buttons to the other GR screens, for the roles that see them.
export function GrNav({ except }: { except: 'board' | 'tasks' | 'fees' }) {
  const { t, user } = useSession();
  const c = grCan(user?.role);
  const links: ['board' | 'tasks' | 'fees', string, string, string][] = [
    ['board', 'Government Relations', 'document-text', '/gr'], ['tasks', 'GR Tasks', 'checkbox', '/gr/tasks'], ['fees', 'Government Fees', 'cash', '/gr/fees'],
  ];
  const show = links.filter(([k]) => k !== except && (k === 'fees' ? c.fees : c.board));
  if (!show.length) return null;
  return (
    <View style={os.row}>
      {show.map(([k, l, icon, href]) => <Button key={k} small kind="plain" icon={icon as never} label={t(l)} onPress={() => router.push(href as never)} style={{ flex: 1 }} />)}
    </View>
  );
}

const opt = (rows: [string | number, string][]) => rows.map(([value, label]) => ({ value: String(value), label }));
const branchOpts = (m: GrMeta) => opt([['', '—'], ...m.branches.map((b) => [b.id, b.branch_name] as [number, string])]);

// Add or edit a licence or certificate (Maintenance's document list).
export function docSheet(t: Translate, m: GrMeta, d: GrPaper | null): SheetSpec {
  const types = [...new Set([...(m.doc_types ?? []), ...(d ? [d.kind] : [])])];
  return {
    title: d ? `${t('Edit')}: ${d.title ?? d.label}` : t('Add licence or certificate'), ok: t('Save'), done: 'Saved',
    fields: [
      { name: 'doc_type', label: t('Type'), kind: 'choose', value: d?.kind ?? types[0] ?? '', options: opt(types.map((x) => [x, x])) },
      { name: 'title', label: t('Name'), value: d?.title ?? '', placeholder: t('e.g. Jish Baladiya license') },
      { name: 'location_type', label: t('Where'), kind: 'choose', value: d?.location_type ?? 'BRANCH', options: opt(Object.entries(LOC_LABEL).map(([k, l]) => [k, t(l)])) },
      { name: 'branch_id', label: t('Branch (if Where = Branch)'), kind: 'choose', value: d?.branch_id ? String(d.branch_id) : '', options: branchOpts(m) },
      { name: 'asset_id', label: t('Vehicle / equipment (optional)'), kind: 'choose', value: d?.asset_id ? String(d.asset_id) : '',
        options: opt([['', '—'], ...(m.assets ?? []).map((a) => [a.id, `${a.name}${a.tag ? ` (${a.tag})` : ''}`] as [number, string])]) },
      { name: 'reference_no', label: t('Reference / license no.'), value: d?.reference ?? '' },
      { name: 'issued_on', label: t('Issued on'), kind: 'date', value: d?.issued_on ?? '' },
      { name: 'expires_on', label: t('Expires on'), kind: 'date', value: d?.expires_on ?? '', required: true },
      { name: 'remind_days', label: t('Warn … days before'), kind: 'number', value: String(d?.remind_days ?? 30) },
      { name: 'notes', label: t('Notes'), kind: 'long', value: d?.notes ?? '' },
    ],
    save: async (v) => { await api(d ? 'PUT' : 'POST', '/api/gr/documents' + (d ? '/' + d.id : ''), v); },
  };
}
export function renewSheet(t: Translate, d: GrPaper, today: string, fmt: (d: string) => string): SheetSpec {
  return {
    title: `${t('Renewed')}: ${d.title ?? d.label}`, ok: t('Save renewal'), done: 'Renewal saved', intro: t('Current expiry {date}.', { date: fmt(d.expires_on) }),
    fields: [
      { name: 'expires_on', label: t('New expiry date'), kind: 'date', required: true, min: today },
      { name: 'reference_no', label: t('New reference no. (optional)') },
      { name: 'issued_on', label: t('Issued on'), kind: 'date', value: today },
      { name: 'note', label: t('Note') },
    ],
    save: async (v) => { await api('POST', `/api/gr/documents/${d.id}/renew`, v); },
  };
}
// A task started from a paper on the board: opens it once saved.
export function startSheet(t: Translate, p: GrPaper, today: string): SheetSpec {
  return {
    title: `${t('Start task')}: ${p.title ?? p.label}`, ok: t('Start task'), done: 'Task started',
    fields: [
      { name: 'due_date', label: t('Due'), kind: 'date', value: taskDue(p, today), required: true },
      { name: 'gov_ref', label: t('Government transaction no. (optional)') },
      { name: 'notes', label: t('Notes'), kind: 'long' },
    ],
    save: async (v) => {
      const made = await api<{ id: number }>('POST', '/api/gr/tasks', taskFromPaper(p, v));
      router.push({ pathname: '/gr/task/[id]', params: { id: String(made.id) } });
    },
  };
}
export function taskSheet(t: Translate, m: GrMeta, today: string, cur: GrTask | null, saved: (id: number) => void): SheetSpec {
  return {
    title: cur ? `${t('Edit')}: ${cur.number}` : t('New GR task'), ok: cur ? t('Save') : t('Add task'), done: cur ? 'Saved' : 'Task added',
    fields: [
      { name: 'kind', label: t('What'), kind: 'choose', value: cur?.kind ?? 'IQAMA_RENEWAL', options: opt(m.kinds.map((k) => [k.code, t(k.label)])) },
      { name: 'staff_id', label: t('Employee (for employee work)'), kind: 'choose', value: cur?.staff_id ? String(cur.staff_id) : '',
        options: opt([['', '—'], ...(m.staff ?? []).map((s) => [s.id, `${s.name} · ${s.staff_no}${s.place ? ` · ${s.place}` : ''}`] as [number, string])]) },
      { name: 'branch_id', label: t('Branch (optional)'), kind: 'choose', value: cur?.branch_id ? String(cur.branch_id) : '', options: branchOpts(m) },
      { name: 'title', label: t('Title (optional)'), value: cur?.title ?? '', placeholder: t('Filled in from what and who when left empty') },
      { name: 'due_date', label: t('Due'), kind: 'date', value: cur?.due_date ?? today, required: true },
      { name: 'return_by', label: t('Must be back by (exit re-entry)'), kind: 'date', value: cur?.return_by ?? '' },
      { name: 'gov_ref', label: t('Government transaction no.'), value: cur?.gov_ref ?? '' },
      { name: 'notes', label: t('Notes'), kind: 'long', value: cur?.notes ?? '' },
    ],
    save: async (v) => {
      const r = await api<{ id: number }>(cur ? 'PUT' : 'POST', '/api/gr/tasks' + (cur ? '/' + cur.id : ''), v);
      saved(r.id ?? cur?.id ?? 0);
    },
  };
}
export function feeSheet(t: Translate, lang: string, m: GrMeta, today: string, task: GrTask | null): SheetSpec {
  return {
    title: task ? `${t('Record a fee')}: ${task.number}` : t('Record a government fee'), ok: t('Record fee'), done: 'Fee recorded. Accounts are told.',
    fields: [
      { name: 'category_id', label: t('Type'), kind: 'choose', value: String(m.categories[0]?.id ?? ''), options: opt(m.categories.map((c) => [c.id, lang === 'ar' && c.name_ar ? c.name_ar : c.name_en])) },
      { name: 'amount', label: t('Amount (SAR)'), kind: 'decimal', required: true },
      { name: 'fee_date', label: t('Paid on'), kind: 'date', value: today, required: true },
      { name: 'receipt_no', label: t('SADAD / receipt no.') },
      { name: 'branch_id', label: t('Branch (optional)'), kind: 'choose', value: task?.branch_id ? String(task.branch_id) : '', options: branchOpts(m) },
      { name: 'description', label: t('What it was for'), required: true, value: task?.title ?? '' },
    ],
    save: async (v) => {
      if (!amountOk(v.amount ?? '')) throw new Error(t('Enter an amount like 12.50'));
      await api('POST', '/api/gr/fees', { ...v, amount: v.amount.trim().replace(/,/g, ''), task_id: task?.id });
    },
  };
}
