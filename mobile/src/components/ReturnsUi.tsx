// A return from a branch to the warehouse or factory, as a card: who, when, why, the lines (with what arrived), the
// photos and the status. Shared by the branch's Returns tab, the manager's Branch Returns page and head office's report.
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { os } from '@/components/OrdersUi';
import { Photos } from '@/components/StockUi';
import { Badge, Card, SourceTag, T } from '@/components/ui';
import { fmtDateTime } from '@/lib/format';
import { RETURN_REASON, RETURN_STATE, returnShort, type BranchReturn } from '@/lib/orders-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

export function ReturnCard({ r, branch, children }: { r: BranchReturn; branch?: boolean; children?: ReactNode }) {
  const { t } = useSession();
  const st = RETURN_STATE[r.status] ?? [r.status, 'plain' as const];
  return (
    <Card>
      <View style={os.row}>
        {branch ? <T weight="700" style={{ flex: 1 }}>{r.branch_name}</T> : <View style={{ flex: 1 }}><SourceTag code={r.source_code} /></View>}
        <Badge tone={st[1]} label={t(st[0])} />
      </View>
      <T size="xs" muted>{[fmtDateTime(r.created_at), t(RETURN_REASON[r.reason] ?? r.reason), r.note].filter(Boolean).join(' · ')}</T>
      {r.lines.map((l) => (
        <View key={l.item_id} style={{ gap: 2 }}>
          <View style={os.row}><T size="sm" style={{ flex: 1 }}>{l.item_code + ' ' + l.item_name}</T><T size="sm" weight="700">{String(l.quantity)}</T></View>
          {r.status === 'RECEIVED' && returnShort(l) ? <T size="xs" color={color.bad}>{t('({n} arrived)', { n: l.received_quantity ?? 0 })}</T> : null}
        </View>
      ))}
      <Photos ids={r.photo_ids} />
      {r.decide_note || r.decided_by_name ? <T size="xs" muted>{[r.decide_note, r.decided_by_name].filter(Boolean).join(' · ')}</T> : null}
      {children}
    </Card>
  );
}
