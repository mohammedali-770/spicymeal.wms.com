// The fields that name where HR money was paid from, read just before a form opens, so the list is today's.
import { Alert } from 'react-native';
import type { SheetSpec } from '@/components/FormSheet';
import { api } from '@/lib/api';
import { paySourceFields, type PaySources } from '@/lib/hr-core';

type Fields = ReturnType<typeof paySourceFields>;
export function withPaySource(t: (p: string) => string, kinds: ('BANK' | 'CASH')[], open: (s: SheetSpec) => void, make: (f: Fields) => SheetSpec, back = false) {
  api<PaySources>('GET', '/api/hr/pay-sources').then((src) => open(make(paySourceFields(src, kinds, t, back)))).catch((e: Error) => Alert.alert(t(e.message)));
}
