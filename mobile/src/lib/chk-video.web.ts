// Web version of chk-video.ts (the browser preview): the video is held in memory for as long as the page is open.
import { API_URL, authHeaders } from './api';
import { guidePart, type GuideVideo } from './checklists-core';

const held = new Map<number, string>();
export async function chkVideoFile(v: GuideVideo): Promise<string> {
  const have = held.get(v.id);
  if (have) return have;
  const parts: Blob[] = [];
  for (let n = 0; n < v.parts; n += 1) {
    const res = await fetch(API_URL + guidePart(v.id, n), { headers: authHeaders() }).catch(() => null);
    if (!res || !res.ok) throw new Error('The video could not be loaded');
    parts.push(await res.blob());
  }
  const uri = URL.createObjectURL(new Blob(parts, { type: v.mime === 'video/quicktime' ? 'video/mp4' : v.mime }));
  held.set(v.id, uri);
  return uri;
}
