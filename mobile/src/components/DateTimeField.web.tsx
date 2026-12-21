// Browser preview of DateTimeField: the browser's own date and time inputs.
import { createElement } from 'react';
import { color } from '@/lib/theme';

export function DateTimeField({ mode, value, onChange, min, label }: { mode: 'date' | 'time'; value: string; onChange: (v: string) => void; min?: string; label: string }) {
  return createElement('input', {
    type: mode, value, min, 'aria-label': label, onChange: (e: { target: { value: string } }) => onChange(e.target.value),
    style: { height: 38, borderRadius: 10, border: `1px solid ${color.line2}`, padding: '0 10px', background: color.chip, color: color.ink, fontSize: 15, fontFamily: 'inherit' },
  });
}
