// Maintenance, native (the website's public/maintenance.js): job states, labels and the small rules the screens share.
// Pure functions only, so they can be tested without a phone.

export type MState = 'OPEN' | 'ASSIGNED' | 'IN_PROGRESS' | 'DONE' | 'CLOSED' | 'REJECTED' | 'CANCELLED';
export type Tone = 'ok' | 'bad' | 'warn' | 'info' | 'plain' | 'gold' | 'violet' | 'navy' | 'teal';

// The website's M_STATE words, with the badge colour each uses there.
export const M_STATE: Record<MState, [string, Tone]> = {
  OPEN: ['New', 'info'], ASSIGNED: ['Assigned', 'ok'], IN_PROGRESS: ['In progress', 'gold'], DONE: ['Done — to check', 'warn'],
  CLOSED: ['Closed', 'ok'], REJECTED: ['Rejected', 'bad'], CANCELLED: ['Cancelled', 'plain'],
};
export const P_TONE: Record<string, Tone | null> = { URGENT: 'bad', HIGH: 'warn', NORMAL: null, LOW: 'plain' };
export const priorityLabel = (p: string) => p[0] + p.slice(1).toLowerCase();

// Ionicons in place of the website's emoji.
export const CAT_ICON: Record<string, string> = {
  VEHICLE: 'car', HARDWARE: 'print', SOFTWARE: 'laptop', LIGHTING: 'bulb', SWITCHES: 'toggle', ELECTRICAL: 'flash',
  PLUMBING: 'water', GOVERNMENT: 'document-text', OTHER: 'construct',
};
export const catIcon = (c: string) => CAT_ICON[c] ?? 'construct';
export const LOC_LABEL: Record<string, string> = { BRANCH: 'Branch', WAREHOUSE: 'Warehouse', FACTORY: 'Factory', COMPANY: 'Company / head office' };

export interface JobRow {
  id: number; number: string; title: string; category: string; category_label: string; kind: 'REQUEST' | 'MANDATORY'; voice_file?: string | null;
  status: MState; priority: string; requested_at: string; due_date: string | null; overdue?: boolean | number;
  location_type: string; location_name: string | null; asset_name?: string | null; asset_tag?: string | null;
  tech_name?: string | null; contractor_name?: string | null;
}
export interface Note { at: string; user_name: string | null; user_role: string | null; note: string }
export interface Part { item_code: string; item_name: string; warehouse_name: string; quantity: number; unit: string | null; issue_date: string; issued_by_name: string }
export interface Job extends JobRow {
  description: string | null; work_note: string | null; reject_reason: string | null; voice_seconds?: number | null;
  requested_by_name: string; started_at: string | null; done_at: string | null; done_by_name: string | null; closed_at: string | null; closed_by_name: string | null;
  tech_id: number | null; contractor_id: number | null; cost_h?: number | null; invoice_no?: string | null; parts_h?: number | null;
  document: { title: string; doc_type: string; expires_on: string } | null;
  notes: Note[]; history: { at: string; user_name: string | null; summary: string }[]; parts: Part[];
  can: { edit: boolean; start: boolean; finish: boolean; close: boolean; send_back: boolean; reject: boolean; cancel: boolean; note: boolean; parts: boolean; cost: boolean; check: boolean };
}
export interface Meta {
  categories: { code: string; label: string }[]; priorities: string[];
  assets: { id: number; name: string; tag: string | null; kind: string; driver_id?: number | null; driver_name?: string | null; branch_name?: string | null }[];
  branches?: { id: number; branch_name: string }[];
  technicians?: { id: number; name: string; active: number | boolean }[];
  contractors?: { id: number; supplier_name: string; active: number | boolean }[];
}
export interface SupHome {
  today: string;
  counts: Record<'new' | 'urgent' | 'overdue' | 'assigned' | 'in_progress' | 'to_close' | 'docs_expired' | 'docs_expiring' | 'closed_30d', number>;
  attention: JobRow[];
  documents: { title: string; location_name: string; asset_name: string | null; status: string; expires_on: string; days_left: number }[];
  upcoming: { title: string; location_name: string; asset_name: string | null; next_due: string; open_job_id: number | null; every_n: number; every_unit: string }[];
}

export const OPEN_STATES = 'OPEN,ASSIGNED,IN_PROGRESS,DONE';
export const assetLabel = (a: { name: string; tag: string | null }) => `${a.name}${a.tag ? ` (${a.tag})` : ''}`;
export const where = (j: JobRow) => j.location_name || LOC_LABEL[j.location_type] || '';
export const whereLine = (j: JobRow) => [where(j), j.asset_name ? `${j.asset_name}${j.asset_tag ? ` (${j.asset_tag})` : ''}` : ''].filter(Boolean).join(' · ');

// Which home the role gets: the technician's list, the supervisor's overview, or the requester's list.
export type MaintView = 'tech' | 'sup' | 'requests';
export const maintView = (role: string | undefined): MaintView => (role === 'TECHNICIAN' ? 'tech' : role === 'MAINT_SUPERVISOR' ? 'sup' : 'requests');

// The technician's three groups, in the website's order.
export function techSections(list: JobRow[]): [string, JobRow[]][] {
  return [
    ['In progress', list.filter((j) => j.status === 'IN_PROGRESS')],
    ['To do', list.filter((j) => j.status === 'ASSIGNED')],
    ['Done — waiting for the supervisor', list.filter((j) => j.status === 'DONE')],
  ];
}

// The supervisor's tiles: [count key, words, list filter (status / priority / overdue), hot when not zero].
export const SUP_TILES: [keyof SupHome['counts'], string, { status?: string; priority?: string; overdue?: '1' } | null, boolean][] = [
  ['new', 'New requests to assign', { status: 'OPEN' }, true],
  ['urgent', 'Urgent and open', { status: 'OPEN,ASSIGNED,IN_PROGRESS', priority: 'URGENT' }, true],
  ['overdue', 'Overdue', { overdue: '1' }, true],
  ['assigned', 'Assigned, not started', { status: 'ASSIGNED' }, false],
  ['in_progress', 'In progress', { status: 'IN_PROGRESS' }, false],
  ['to_close', 'Done — check & close', { status: 'DONE' }, true],
  ['docs_expired', 'Documents expired', null, true],
  ['docs_expiring', 'Documents expiring soon', null, true],
  ['closed_30d', 'Closed in the last 30 days', { status: 'CLOSED' }, false],
];

// The supervisor's job list tabs (the website's Jobs screen).
export const JOB_TABS: [string, string][] = [[OPEN_STATES, 'Open'], ['OPEN', 'New'], ['ASSIGNED', 'Assigned'], ['IN_PROGRESS', 'In progress'], ['DONE', 'To close'], ['CLOSED', 'Closed'], ['', 'All']];

// What happens next, in words (the website's nextStep).
export function nextStep(j: Pick<Job, 'status' | 'reject_reason'>, sup: boolean): string {
  switch (j.status) {
    case 'OPEN': return sup ? 'Assign a technician or contractor.' : 'Waiting for the maintenance supervisor.';
    case 'ASSIGNED': return 'Waiting for the work to start.';
    case 'IN_PROGRESS': return 'Work in progress.';
    case 'DONE': return sup ? 'Work is done — check it and close the job.' : 'Work is done — the supervisor will check it.';
    case 'CLOSED': return 'Finished.';
    case 'REJECTED': return 'Rejected:';
    default: return 'Cancelled.';
  }
}

// The query string for the job list.
export function jobsQuery(f: { status?: string; q?: string; overdue?: string; sort?: string; tech_id?: string; asset_id?: string }): string {
  const p = Object.entries(f).filter(([, v]) => v != null && v !== '').map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`);
  return p.length ? `?${p.join('&')}` : '';
}

// A driver must pick a vehicle and only sees vehicles; everyone else may leave it empty.
export function assetsFor(m: Meta, role: string | undefined) {
  return role === 'DRIVER' ? m.assets.filter((a) => a.kind === 'VEHICLE') : m.assets;
}

// The history line without the job number in front (as the website shows it).
export const historyLine = (summary: string, number: string) => summary.replace(`${number} `, '').replace(`${number}: `, '');

// Whether the new-job form can be sent.
export function canSend(v: { category: string; title: string; asset_id: string; location_type?: string; branch_id?: string }, role: string | undefined, hasVoice = false): boolean {
  if (!v.category || (!v.title.trim() && !hasVoice)) return false;   // a voice note can stand in for the words
  if (role === 'DRIVER' && !v.asset_id) return false;
  if (role === 'MAINT_SUPERVISOR' && v.location_type === 'BRANCH' && !v.branch_id && !v.asset_id) return false;
  return true;
}
