// The permissions tree (the website's public/permtree.js, administrator only): tasks, sub-tasks and the people on them.
// A task can open a feature for everyone under it. Pure functions only, so they can be tested without a phone.
import type { NativeRoute } from './orders-core';

// GET /api/admin/permissions
export interface PermNode { id: number; parent_id: number | null; name: string; name_ar: string | null; feature: string | null; active: number; sort_order: number }
export interface PermMember { node_id: number; user_id: number; name: string; username: string; role: string; active: number }
export interface PermPerson { id: number; name: string; username: string; role: string; branch_name: string | null }
export interface PermFeature { key: string; en: string; ar: string; as: string; admin_level: boolean; warning: string | null }
export interface PermTreePage { nodes: PermNode[]; members: PermMember[]; people: PermPerson[]; features: PermFeature[] }

export function permRoute(href: string, role: string | undefined): NativeRoute | null {
  return role === 'ADMIN' && href.split('?')[0] === '#/permissions' ? { pathname: '/admin/permissions', params: {} } : null;
}

const MAX = 8; // deeper than the server allows: only a guard against a loop
export const taskName = (n: Pick<PermNode, 'name' | 'name_ar'>, lang: string) => (lang === 'ar' && n.name_ar ? n.name_ar : n.name);
export const featureName = (d: PermTreePage, key: string | null, lang: string) => { const f = d.features.find((x) => x.key === key); return f ? (lang === 'ar' ? f.ar : f.en) : ''; };
/** What to know before giving a feature: whether their login needs the authenticator code, and what it opens. */
export function featureWarnings(d: PermTreePage, key: string | null): string[] {
  const f = d.features.find((x) => x.key === key);
  return f ? [f.admin_level ? 'Their login needs the authenticator code.' : '', f.warning ?? ''].filter(Boolean) : [];
}

export interface TreeRow { node: PermNode; depth: number; off: boolean; people: PermMember[] }
/** The tree from the top down, each task followed by its sub-tasks. off: the task, or one above it, is switched off. */
export function treeRows(d: PermTreePage): TreeRow[] {
  const out: TreeRow[] = [];
  const walk = (pid: number | null, depth: number, off: boolean) => {
    if (depth > MAX) return;
    for (const n of d.nodes.filter((x) => (x.parent_id ?? null) === pid)) {
      const o = off || !n.active;
      out.push({ node: n, depth, off: o, people: d.members.filter((m) => m.node_id === n.id) });
      walk(n.id, depth + 1, o);
    }
  };
  walk(null, 0, false);
  return out;
}

/** The tasks a task can hang under: not itself nor anything below it. */
export function parentChoices(d: PermTreePage, id: number | null): PermNode[] {
  const rows = treeRows(d), at = rows.findIndex((r) => r.node.id === id);
  if (at < 0) return rows.map((r) => r.node);
  let end = at + 1;
  while (end < rows.length && rows[end].depth > rows[at].depth) end += 1;
  return rows.filter((_r, i) => i < at || i >= end).map((r) => r.node);
}

export interface PersonGets { user_id: number; name: string; username: string; role: string; active: number; tasks: PermNode[]; features: string[] }
/** One row per person on the tree: their tasks, and the features those and the tasks above them give. */
export function whoGetsWhat(d: PermTreePage): PersonGets[] {
  const nodes = new Map(d.nodes.map((n) => [n.id, n]));
  const rows = new Map<number, PersonGets>();
  for (const m of d.members) {
    const r = rows.get(m.user_id) ?? { user_id: m.user_id, name: m.name, username: m.username, role: m.role, active: m.active, tasks: [], features: [] };
    const n = nodes.get(m.node_id);
    if (!n) continue;
    r.tasks.push(n);
    const got: string[] = [];
    let off = false;
    for (let x: PermNode | undefined = n, i = 0; x && i <= MAX; x = x.parent_id == null ? undefined : nodes.get(x.parent_id), i++) {
      if (!x.active) { off = true; break; }
      if (x.feature) got.push(x.feature);
    }
    if (!off) r.features = [...new Set([...r.features, ...got])];
    rows.set(m.user_id, r);
  }
  return [...rows.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** The task form as the server takes it. */
export function nodeBody(v: Record<string, string>, isNew: boolean) {
  const o: Record<string, string> = { name: (v.name ?? '').trim(), name_ar: (v.name_ar ?? '').trim(), feature: v.feature ?? '', parent_id: v.parent_id ?? '' };
  if (!isNew) o.active = v.active ?? '1';
  return o;
}
