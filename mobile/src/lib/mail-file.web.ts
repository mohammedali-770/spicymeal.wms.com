// In a desktop browser (the preview of the app) the attachment is downloaded like any file.
import { API_URL, authHeaders } from './api';

export async function openAttachment(path: string, name: string) {
  const r = await fetch(API_URL + path, { headers: authHeaders() });
  if (!r.ok) throw new Error('Could not open the attachment');
  const url = URL.createObjectURL(await r.blob());
  const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30e3);
}
