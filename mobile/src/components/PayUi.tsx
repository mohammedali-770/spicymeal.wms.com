// Pieces shared by the recurring and due payment screens: change requests waiting for the CFO, the documents card,
// and sending an entry that the server may call a possible duplicate.
import { Alert, View } from 'react-native';
import { STAY, type SheetSpec } from '@/components/FormSheet';
import { Line } from '@/components/MaintRegUi';
import { os } from '@/components/OrdersUi';
import { Badge, Button, Card, T } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { openAttachment } from '@/lib/mail-file';
import { sar } from '@/lib/me-core';
import { CR_STATUS, CR_TYPE, crDetail, FILE_KIND, type Cr, type FinFile } from '@/lib/rc-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

type Ask = (spec: SheetSpec) => void;
const fileSize = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1000))} KB`);

// A request from accounts: the CFO approves or rejects it, the person who asked may withdraw it.
export function CrCard({ q, canDecide, me, ask, changed, showPayment }: { q: Cr; canDecide: boolean; me: number; ask: Ask; changed: () => void; showPayment?: boolean }) {
  const { t } = useSession();
  const [w, tone] = CR_STATUS[q.status] ?? [q.status, 'plain'];
  const post = (path: string, body: object, msg: string) => api('POST', `/api/change-requests/${q.id}/${path}`, body).then(() => { Alert.alert(t(msg)); changed(); }).catch((e: Error) => Alert.alert(t('Not sent'), t(e.message)));
  const detail = crDetail(q, t, sar, fmtDate);
  return (
    <Card edge={q.status === 'PENDING' ? color.gold : undefined} bodyStyle={{ gap: 6 }}>
      <View style={os.row}><T weight="700" style={{ flex: 1 }}>{t(CR_TYPE[q.type] ?? q.type)}</T><Badge label={t(w)} tone={tone} /></View>
      {showPayment ? <T size="sm" color={color.ink2}>{q.payment_name} · {q.occ_code ? `${q.occ_code} · ${q.due_date ? fmtDate(q.due_date) : ''}` : t('The whole recurring payment')}</T> : null}
      {detail ? <T size="sm">{detail}</T> : null}
      <T size="xs" muted>{q.requested_by_name} · {fmtDateTime(q.requested_at)} · {q.reason}</T>
      {q.decided_by_name ? <T size="xs" muted>{q.decided_by_name}{q.decision_note ? `: ${q.decision_note}` : ''}</T> : null}
      {q.status === 'PENDING' && (canDecide || q.requested_by === me) ? (
        <View style={[os.row, { flexWrap: 'wrap' }]}>
          {canDecide ? <Button small icon="checkmark" label={t('Approve')} onPress={() => Alert.alert(t('Approve this request?'), t('The change is made straight away and recorded under your name.'), [
            { text: t('Cancel'), style: 'cancel' }, { text: t('Approve'), onPress: () => { void post('decide', { decision: 'APPROVE' }, 'Approved'); } }])} /> : null}
          {canDecide ? <Button small kind="plain" label={t('Reject')} onPress={() => ask({
            title: t('Reject this request?'), ok: t('Reject'), danger: true, done: 'Rejected', fields: [{ name: 'note', label: t('Reason'), kind: 'long', required: true }],
            save: async (v) => { await api('POST', `/api/change-requests/${q.id}/decide`, { decision: 'REJECT', note: v.note }); },
          })} /> : null}
          {q.requested_by === me ? <Button small kind="plain" label={t('Withdraw')} onPress={() => { void post('withdraw', {}, 'Withdrawn'); }} /> : null}
        </View>
      ) : null}
    </Card>
  );
}

// Contracts, invoices and payment proofs: open, attach (PDF, JPEG or PNG up to 5 MB) and remove with a reason.
export function FilesCard({ files, canEdit, kinds, owner, ask }: { files: FinFile[]; canEdit: boolean; kinds: string[]; owner: Record<string, number>; ask: Ask }) {
  const { t } = useSession();
  const attach = () => ask({
    title: t('Attach a file'), ok: t('Attach'), done: 'Document attached',
    fields: [{ name: 'kind', label: t('Type'), kind: 'choose', required: true, value: kinds[0], options: kinds.map((k) => ({ value: k, label: t(FILE_KIND[k]) })) }, { name: 'file', label: t('File (PDF, JPEG or PNG)'), kind: 'file', required: true }],
    save: async (v, f) => { await api('POST', '/api/finance-files', { ...owner, kind: v.kind, file_name: f.file?.name, data: f.file?.data }); },
  });
  const remove = (x: FinFile) => ask({
    title: t('Remove this document?'), intro: t('It stays on record as removed, but can no longer be opened.'), ok: t('Remove'), danger: true, done: 'Removed',
    fields: [{ name: 'reason', label: t('Reason'), kind: 'long', required: true }],
    save: async (v) => { await api('POST', `/api/finance-files/${x.id}/remove`, v); },
  });
  return (
    <Card title={t('Documents')} right={canEdit ? <Button small kind="plain" icon="attach" label={t('Attach a file')} onPress={attach} /> : undefined}>
      {files.length ? files.map((x) => (
        <Line key={x.id} dim={!!x.removed} title={x.original_name}
          onPress={x.removed ? undefined : () => { openAttachment(`/api/finance-files/${x.id}`, x.original_name, '').catch((e: Error) => Alert.alert(t(e.message))); }}
          sub={`${t(FILE_KIND[x.kind] ?? x.kind)} · ${fileSize(x.size)} · ${x.by_name} · ${fmtDateTime(x.uploaded_at)}${x.removed ? `\n${t('Removed')}: ${x.remove_reason ?? ''}` : ''}`}
          right={!x.removed && canEdit ? <Button small kind="plain" label={t('Remove')} onPress={() => remove(x)} /> : undefined} />
      )) : <T size="sm" muted>{t('No documents attached. PDF, JPEG or PNG, up to 5 MB each.')}</T>}
      <View style={{ height: space.xs }} />
    </Card>
  );
}

// Sends an entry. When the server answers "this looks like a duplicate", the sheet turns into the duplicate warning:
// the CFO may save anyway with an explanation, everyone else is told nothing was saved.
export async function sendDupAware<R = unknown>(method: 'POST' | 'PUT', path: string, body: object, ask: Ask, done: string, t: (p: string) => string) {
  try { return await api<R>(method, path, body); } catch (e) {
    const d = e instanceof ApiError ? e.data as { duplicate?: boolean; can_override?: boolean; duplicates?: { what: string; detail: string }[] } : {};
    if (!d.duplicate) throw e;
    const found = [t((e as Error).message), ...(d.duplicates ?? []).map((x) => `• ${x.what} — ${x.detail}`)].join('\n');
    if (!d.can_override) {
      Alert.alert(t('Possible duplicate'), `${found}\n\n${t('Nothing was saved. Only the CFO can save it anyway, with an explanation.')}`);
    } else {
      ask({
        title: t('Possible duplicate'), intro: found, ok: t('Save anyway'), danger: true, done,
        fields: [{ name: 'override_reason', label: t('Why this is not a duplicate'), kind: 'long', required: true }],
        save: async (v) => { await api(method, path, { ...body, override_reason: v.override_reason }); },
      });
    }
    throw new Error(STAY);
  }
}
