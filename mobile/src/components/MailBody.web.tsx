// In a desktop browser (the preview of the app) the email is shown in a sandboxed frame.
import { createElement } from 'react';
import { bodyDoc, type Mail } from '@/lib/mail-core';

export function MailBody({ mail }: { mail: Pick<Mail, 'html' | 'text'> }) {
  return createElement('iframe', { srcDoc: bodyDoc(mail), sandbox: 'allow-popups allow-popups-to-escape-sandbox', referrerPolicy: 'no-referrer', title: 'Email', style: { flex: 1, border: 0, width: '100%', height: '100%', background: 'transparent' } });
}
