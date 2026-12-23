// In a desktop browser (the preview of the app) the level's contact file downloads like any file.
import { API_URL, authHeaders } from './api';
import { fileNameOf } from './crm-core';

export async function downloadLevelFile(path: string, body: unknown) {
  const r = await fetch(API_URL + path, { method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) });
  if (!r.ok) {
    let m = 'Something went wrong';
    try { m = ((await r.json()) as { error?: string }).error || m; } catch { /* not JSON */ }
    throw new Error(m);
  }
  const url = URL.createObjectURL(await r.blob());
  const a = document.createElement('a'); a.href = url; a.download = fileNameOf(r.headers.get('content-disposition')); a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30e3);
}
