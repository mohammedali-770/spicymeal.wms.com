// In a desktop browser (the preview of the app) the page is shown in a sandboxed frame.
import { createElement } from 'react';

export function HtmlPreview({ html }: { html: string }) {
  return createElement('iframe', { srcDoc: html, sandbox: '', title: 'Preview', style: { flex: 1, border: 0, width: '100%', height: '100%', background: '#fff' } });
}
