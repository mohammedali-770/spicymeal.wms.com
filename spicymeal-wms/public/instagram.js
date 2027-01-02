'use strict';
/* SpicyMeal ERP — Instagram marketing (@spicymeal). Administrator and Marketing.
   The plan of posts, comments waiting for a reply, the weekly check and the branches post.
   A post with its files and a time is published by the ERP; other posts and the replies are done on Instagram, then recorded here. */

const IG_TABS = [['overview', 'Overview'], ['plan', 'Post plan'], ['comments', 'Comments'], ['complaints', 'All complaints'], ['ratings', 'Ratings'], ['week', 'Weekly check'], ['branches', 'Branches post'], ['offers', 'Offer check'], ['links', 'Links'], ['phone', 'Phone orders']];
const IG_KIND = { PHOTO: 'Photo', CAROUSEL: 'Carousel', REEL: 'Reel', STORY: 'Story' };
const IG_THEME = { OFFER: 'Offer', QUIZ: 'Question or quiz', PRODUCT: 'Product', BRAND: 'Brand story', BRANCHES: 'Branches', OCCASION: 'Occasion', OTHER: 'Other' };
const IG_PSTATUS = { PLANNED: 'Planned', READY: 'Ready to post', POSTED: 'Posted on Instagram', SKIPPED: 'Skipped' };
const IG_PBADGE = { PLANNED: 'b-DRAFT', READY: 'b-SUBMITTED', POSTED: 'b-RECEIVED', SKIPPED: 'b-REJECTED' };
const IG_TOPIC = { OFFER: 'Asks for an offer', DELIVERY: 'Delivery complaint', QUALITY: 'Food or taste complaint', SLOW: 'Slow or late order', PHONE: 'Could not reach us by phone', STAFF: 'Staff or service complaint', NEW_BRANCH: 'Wants a new branch', MENU: 'Menu request', QUESTION: 'Question', PRAISE: 'Praise', SPAM: 'Spam or job request', OTHER: 'Other' };
const IG_COMPLAINTS = ['DELIVERY', 'QUALITY', 'SLOW', 'PHONE', 'STAFF'];
const IG_CHANNEL = { INSTAGRAM: 'Instagram', GOOGLE: 'Google Maps', DELIVERY_APP: 'Delivery app', CALL: 'Phone call', WHATSAPP: 'WhatsApp', OTHER: 'Other' };
const IG_CSTATUS = { OPEN: 'Waiting for a reply', REPLIED: 'Replied', DM: 'Moved to private message', HIDDEN: 'Hidden', NO_REPLY: 'No reply needed' };
const IG_CBADGE = { OPEN: 'b-ACCEPTED', REPLIED: 'b-RECEIVED', DM: 'b-RECEIVED', HIDDEN: 'b-DRAFT', NO_REPLY: 'b-DRAFT' };
const igNum = (n) => (n === null || n === undefined || n === '' ? '—' : Number(n).toLocaleString('en-US'));
const igDay = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const igSel = (name, map, cur) => `<select class="input" name="${name}">${Object.entries(map).map(([k, l]) => opt(k, l, cur)).join('')}</select>`;
const igCopy = async (txt) => { try { await navigator.clipboard.writeText(txt); toast('Copied. Paste it on Instagram.'); } catch { toast('Copy did not work. Select the text and copy it by hand.', true); } };

async function Instagram(main, p, q) {
  const tab = IG_TABS.some(([k]) => k === q.tab) ? q.tab : 'overview';
  const tabs = `<div class="seg no-print">${IG_TABS.map(([k, l]) => `<a class="${tab === k ? 'on' : ''}" href="#/instagram?tab=${k}">${l}</a>`).join('')}</div>`;
  const top = (sub) => head('Marketing', sub, '<a class="btn" href="https://www.instagram.com/spicymeal/" target="_blank" rel="noopener">Open @spicymeal</a>') + tabs;
  if (tab === 'plan') return igPlan(main, top('Three posts a week, at least one of them a Reel. Add the photo or video and a time, and the ERP publishes it. Or copy the caption, post it yourself, then mark it posted with its link.'), q);
  if (tab === 'comments') return igComments(main, top('Every question and complaint gets an answer within a day. Copy the reply, answer on Instagram, then mark it done. Complaints go to private messages.'), q, false);
  if (tab === 'complaints') return igComments(main, top('One list of complaints from Instagram, Google Maps, delivery apps, calls and WhatsApp, with the branch on each. Record every complaint here, then answer it where it was made.'), q, true);
  if (tab === 'ratings') return mktRatings(main, top('The day after an order a few customers are asked on WhatsApp how it was. One tap is enough. 3 stars or less opens a complaint with the order on it.'), q);
  if (tab === 'offers') return mkOffers(main, top('Record each offer with its days and branches. The check compares sales during the offer with the same number of days before it, and with the branches that did not have it.'), q);
  if (tab === 'links') return mkLinks(main, top('Short links for posts, offers and printed QR codes. A link’s short name never changes, but you can change the address it opens, even after it is printed.'), q);
  if (tab === 'phone') return mkPhone(main, top('Orders taken by the call centre, from LazyWait. LazyWait records no calls yet, so missed calls cannot be counted here.'));
  if (tab === 'week') return igWeek(main, top('Once a week: look through the account, record the followers and what people said, and note anything urgent.'), q);
  if (tab === 'branches') return igBranches(main, top('One pinned post listing every branch, its hours and which delivery apps serve it. Fill in each branch once; the text is built for you.'));
  return igOverview(main, top('Where the account stands: when we last posted, what is planned next, and comments still waiting for an answer.'));
}

async function igOverview(main, top) {
  const o = await GET('/api/instagram');
  const quiet = o.days_since_post === null || o.days_since_post > 3;
  main.innerHTML = top + `<div class="stack">
    ${o.starter_loaded ? '' : `<div class="card card-b"><h2>Start with the ready-made plan</h2><div class="muted">Four weeks of posts (captions in Arabic and English, what to shoot) and the comments from the 20 December review with a reply drafted for each, and the branch opening hours from the highlight. Offer prices are left as [..] for you to fill in.</div>
      <div class="row"><div class="grow"></div><button class="btn primary" id="ig-starter">Load the plan</button></div></div>`}
    <div class="tiles">
      <div class="card tile"><div class="v" data-noi18n>${o.last_posted ? fmtDate(o.last_posted) : '—'}</div><div class="l">Last post</div></div>
      <div class="card tile"><div class="v" data-noi18n>${igNum(o.open_comments)}</div><div class="l">Comments waiting for a reply</div></div>
      <div class="card tile"><div class="v" data-noi18n>${igNum(o.open_complaints)}</div><div class="l">Complaints waiting</div></div>
      <div class="card tile"><div class="v" data-noi18n>${igNum(o.week.posted)} / ${igNum(o.week.posted + o.week.planned)}</div><div class="l">Posts this week, done / planned</div></div></div>
    ${quiet ? `<div class="note warn">${o.last_posted ? `<span>Nothing posted for</span> <b data-noi18n>${o.days_since_post}</b> <span>days.</span>` : '<span>No post recorded yet.</span>'} <span>Aim for three posts a week.</span></div>` : ''}
    ${o.overdue ? `<div class="note warn"><b data-noi18n>${o.overdue}</b> <span>planned posts are past their day. Post them or mark them skipped.</span></div>` : ''}
    <div class="card"><div class="card-h"><h2>Next posts</h2><a class="btn" href="#/instagram?tab=plan">Post plan</a></div><div class="tbl-wrap"><table class="t"><tbody>
      ${o.next.map((x) => `<tr><td data-noi18n>${fmtDate(x.plan_day)}</td><td>${esc(IG_KIND[x.kind])}</td><td data-noi18n>${esc(x.title)}</td><td><span class="badge ${IG_PBADGE[x.status]}">${esc(IG_PSTATUS[x.status])}</span></td></tr>`).join('') || '<tr><td class="empty">Nothing planned. Add posts in the Post plan.</td></tr>'}</tbody></table></div></div>
    <div class="card"><div class="card-h"><h2>Comments waiting, by subject</h2><a class="btn" href="#/instagram?tab=comments">Comments</a></div><div class="tbl-wrap"><table class="t"><tbody>
      ${o.open_by_topic.map((r) => `<tr><td>${esc(IG_TOPIC[r.topic])}</td><td class="num" data-noi18n>${igNum(r.n)}</td></tr>`).join('') || '<tr><td class="empty">All comments answered</td></tr>'}</tbody></table></div></div>
    <div class="muted">${o.last_check ? `<span>Last weekly check</span>: <span data-noi18n>${fmtDate(o.last_check.week_start)}</span>` : 'No weekly check yet.'}</div></div>`;
  $('#ig-starter')?.addEventListener('click', (e) => busy(e.currentTarget, async () => {
    const r = await api('POST', '/api/instagram/starter');
    toast(`Loaded ${r.posts} posts, ${r.comments} comments and ${r.branches} branches`); router();
  }));
}

function igPostForm(x = {}) {
  return `<div class="form-grid">
    <label class="f">Day to post<input class="input" type="date" name="plan_day" value="${esc(x.plan_day || '')}" required></label>
    <label class="f">Type${igSel('kind', IG_KIND, x.kind || 'PHOTO')}</label>
    <label class="f">Theme${igSel('theme', IG_THEME, x.theme || 'PRODUCT')}</label>
    <label class="f">Status${igSel('status', IG_PSTATUS, x.status || 'PLANNED')}</label></div>
    <label class="f">Title (for us)<input class="input" name="title" value="${esc(x.title || '')}" maxlength="120" required></label>
    <label class="f">Arabic caption<textarea class="input" name="caption_ar" dir="rtl" rows="5">${esc(x.caption_ar || '')}</textarea></label>
    <label class="f">English caption<textarea class="input" name="caption_en" rows="3">${esc(x.caption_en || '')}</textarea></label>
    <label class="f">Hashtags<input class="input" name="hashtags" dir="auto" value="${esc(x.hashtags || '')}"></label>
    <label class="f">What to shoot<textarea class="input" name="visual_brief" rows="3">${esc(x.visual_brief || '')}</textarea></label>
    <div class="form-grid"><label class="f">Instagram link (after posting)<input class="input" name="post_url" value="${esc(x.post_url || '')}" placeholder="https://www.instagram.com/p/..."></label>
    <label class="f">Day it was posted<input class="input" type="date" name="posted_at" value="${esc(x.posted_at || '')}"></label></div>
    <div class="form-grid"><label class="f">Likes<input class="input" type="number" min="0" name="likes" value="${esc(x.likes ?? '')}"></label>
    <label class="f">Comments<input class="input" type="number" min="0" name="comments" value="${esc(x.comments ?? '')}"></label>
    <label class="f">Views (Reels)<input class="input" type="number" min="0" name="views" value="${esc(x.views ?? '')}"></label></div>
    <label class="f">Notes<textarea class="input" name="notes" rows="2">${esc(x.notes || '')}</textarea></label>`;
}
const igPostBody = (f) => Object.fromEntries(['plan_day', 'kind', 'theme', 'status', 'title', 'caption_ar', 'caption_en', 'hashtags', 'visual_brief', 'post_url', 'posted_at', 'likes', 'comments', 'views', 'notes'].map((k) => [k, f.elements[k].value]));

// ───────────────────────── publishing a post from here ─────────────────────────
const igWaits = (p) => !!p && ['SCHEDULED', 'PREPARING', 'READY'].includes(p.state);
/** Under the status of a post: when it goes out by itself, or why it did not. */
function igGoes(p) {
  if (igWaits(p)) return `<div class="muted"><span>Goes out by itself</span> <span data-noi18n>${fmtTime(p.publish_at)}</span></div>`;
  if (p?.state === 'PUBLISHING') return '<div class="muted">Being published now</div>';
  if (p?.state === 'FAILED') return `<div style="color:var(--bad)"><span>It was not published</span>: <span>${esc(p.error || '')}</span></div>`;
  return '';
}
/** A picture as Instagram takes it: a JPEG at most 1440 wide. */
async function igJpeg(file) {
  let bmp;
  try { bmp = await createImageBitmap(file); } catch { throw new Error('That picture could not be read. Save it as a JPEG and try again.'); }
  const scale = Math.min(1, 1440 / bmp.width), c = document.createElement('canvas');
  c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height); bmp.close();
  const blob = await new Promise((ok) => { c.toBlob(ok, 'image/jpeg', 0.92); });
  if (!blob) throw new Error('That picture could not be read. Save it as a JPEG and try again.');
  return { blob, info: { mime: 'image/jpeg', size: blob.size, width: c.width, height: c.height } };
}
/** Length and size of a video, as far as this browser can read it (some phone videos it cannot; Instagram still takes them). */
const igVideo = (file) => new Promise((ok) => {
  const v = document.createElement('video'), url = URL.createObjectURL(file);
  const end = () => { clearTimeout(t); URL.revokeObjectURL(url); ok({ blob: file, info: { mime: file.type || (/\.mov$/i.test(file.name) ? 'video/quicktime' : 'video/mp4'), size: file.size, seconds: v.duration || null, width: v.videoWidth || null, height: v.videoHeight || null } }); };
  const t = setTimeout(end, 8e3);
  v.preload = 'metadata'; v.onloadedmetadata = end; v.onerror = end; v.src = url;
});
async function igUpload(postId, file, say) {
  const video = file.type.startsWith('video/') || /\.(mp4|mov)$/i.test(file.name);
  const { blob, info } = video ? await igVideo(file) : await igJpeg(file);
  const up = await api('POST', `/api/instagram/posts/${postId}/files`, info);
  for (let n = 0; n < up.parts; n += 1) {
    say(Math.round((n / up.parts) * 100));
    await msSendPart(`/api/instagram/files/${up.id}/parts/${n}`, await msReadPart(blob.slice(n * up.part_size, (n + 1) * up.part_size)));
  }
  say(100);
  return api('POST', `/api/instagram/files/${up.id}/finish`);
}

async function igPublish(id) {
  let d = await GET(`/api/instagram/posts/${id}/publish`), changed = false, loading = false;
  const post = d.post, many = post.kind === 'CAROUSEL', waits = igWaits(d.publish), story = post.kind === 'STORY';
  const need = { PHOTO: 'One picture. Instagram takes shapes from 4:5 (tall) to 1.91:1 (wide).', CAROUSEL: '2 to 10 pictures or videos, shown in this order. Instagram takes picture shapes from 4:5 (tall) to 1.91:1 (wide).',
    REEL: 'One video, MP4 or MOV, 9:16 (tall), up to 50 MB. Its sound must already be in it.', STORY: 'One picture or video, 9:16 (tall). A video can be up to 60 seconds and 50 MB. A story has no caption, stickers or links.' }[post.kind];
  const files = () => d.files.map((f, i) => `<div class="card" style="width:128px;overflow:hidden">
      <div style="height:128px;background:var(--bg);display:grid;place-items:center;overflow:hidden">${f.kind === 'IMAGE' ? `<img src="/api/instagram/files/${f.id}" alt="" style="width:100%;height:100%;object-fit:contain">` : `<a href="/api/instagram/files/${f.id}" target="_blank" rel="noopener">▶ <span>Video</span>${f.seconds ? ` <span data-noi18n>${f.seconds} s</span>` : ''}</a>`}</div>
      ${waits ? '' : `<div class="row" style="padding:6px;gap:4px;justify-content:center">${many && i ? `<button type="button" class="btn sm" data-first="${i}" aria-label="${esc(tr('Move earlier'))}" title="${esc(tr('Move earlier'))}">${say('←', '→')}</button>` : ''}<button type="button" class="btn sm" data-drop="${f.id}">Remove</button></div>`}</div>`).join('')
    || '<div class="muted">No picture or video yet</div>';
  const room = () => !waits && (many ? 10 : 1) > d.files.length;
  const riyadh = (iso) => new Date(Date.parse(iso) + 3 * 3600e3).toISOString().slice(0, 16);
  const start = d.publish ? riyadh(d.publish.publish_at) : `${post.plan_day}T18:00`;
  const soon = riyadh(new Date().toISOString());
  const text = (en) => [post.caption_ar, (en || !post.caption_ar) && post.caption_en, post.hashtags].filter(Boolean).join('\n\n');
  const ans = await dialog({ title: waits ? 'Scheduled post' : 'Publish from here', wide: true, ok: waits ? 'Take it off the schedule' : say('Schedule', 'جدولة'), okClass: waits ? 'danger' : 'primary', cancel: 'Close',
    body: `<div style="display:grid;gap:12px"><div><b data-noi18n>${esc(post.title)}</b> · <span>${esc(IG_KIND[post.kind])}</span></div>
      ${d.storage ? '' : '<div class="note warn">The file storage is not set up on this server, so posts cannot be published from here</div>'}
      ${d.connected ? '' : '<div class="note warn">Instagram is not connected yet. The administrator connects it under Customer Inbox, Connections.</div>'}
      ${d.publish?.state === 'FAILED' ? `<div class="note bad"><span>It was not published</span>: <span>${esc(d.publish.error || '')}</span></div>` : ''}
      ${waits ? `<div class="note"><span>Goes out by itself</span> <b data-noi18n>${fmtTime(d.publish.publish_at)}</b></div>` : `<div class="muted">${need}</div>`}
      <div class="row" id="igp-files" style="flex-wrap:wrap;gap:10px;align-items:flex-start"></div>
      ${waits ? '' : `<div class="row" id="igp-add"><label class="btn" style="cursor:pointer"><span>${many ? 'Add pictures or videos' : post.kind === 'REEL' ? 'Add the video' : story ? 'Add the picture or video' : 'Add the picture'}</span><input type="file" id="igp-file" accept="${post.kind === 'REEL' ? 'video/mp4,video/quicktime' : post.kind === 'PHOTO' ? 'image/*' : 'image/*,video/mp4,video/quicktime'}" ${many ? 'multiple' : ''} hidden></label></div>
      <div class="muted" id="igp-say" role="status" aria-live="polite"></div>
      <div class="form-grid"><label class="f">${say('When', 'متى')}<select class="input" name="when"><option value="at">At a day and time</option><option value="now">Now</option></select></label>
        <label class="f" id="igp-at">Day and time (Riyadh)<input class="input" type="datetime-local" name="at" value="${esc(start > soon ? start : '')}" min="${esc(soon)}" required></label></div>`}
      ${story ? '' : `${!waits && post.caption_ar && post.caption_en ? '<label class="row" style="gap:8px"><input type="checkbox" name="english"> <span>Add the English caption under the Arabic one</span></label>' : ''}
      <div class="f">Caption on Instagram<div class="card card-b" id="igp-text" dir="auto" data-noi18n style="white-space:pre-wrap;unicode-bidi:plaintext;max-height:180px;overflow:auto"></div></div>`}</div>`,
    onOpen: (form) => {
      const paint = () => { $('#igp-files', form).innerHTML = files(); const a = $('#igp-add', form); if (a) a.hidden = !room(); };
      const words = () => { const t = $('#igp-text', form); if (t) t.textContent = text(waits ? d.publish.english : form.elements.english?.checked) || '—'; };
      const err = (m) => { const e = $('.dlg-err', form); e.textContent = m || ''; e.hidden = !m; };
      paint(); words();
      form.elements.english?.addEventListener('change', words);
      form.elements.when?.addEventListener('change', (e) => { const now = e.target.value === 'now'; $('#igp-at', form).hidden = now; $('[data-ok]', form).textContent = now ? tr('Publish now') : say('Schedule', 'جدولة'); });
      $('#igp-file', form)?.addEventListener('change', async (e) => {
        const list = [...e.target.files].slice(0, many ? 10 - d.files.length : 1), line = $('#igp-say', form), ok = $('[data-ok]', form);
        e.target.value = ''; if (!list.length || loading) return;
        loading = true; ok.disabled = true; err('');
        try {
          for (const [i, f] of list.entries()) { d = await igUpload(id, f, (p) => { line.textContent = `${tr('Uploading')} ${i + 1}/${list.length}: ${p}%`; }); changed = true; paint(); }
        } catch (x) { err(tr(x.message)); }
        loading = false; ok.disabled = false; line.textContent = '';
      });
      $('#igp-files', form).addEventListener('click', (e) => {
        const out = e.target.closest('[data-drop]'), up = e.target.closest('[data-first]');
        if (!out && !up) return;
        busy(out || up, async () => {
          err('');
          try {
            if (out) d = await api('DELETE', `/api/instagram/files/${out.dataset.drop}`);
            else { const o = d.files.map((f) => f.id), i = Number(up.dataset.first); [o[i - 1], o[i]] = [o[i], o[i - 1]]; d = await api('PUT', `/api/instagram/posts/${id}/files`, { order: o }); }
            changed = true; paint();
          } catch (x) { err(tr(x.message)); }
        });
      });
    },
    onOk: async (form) => {
      if (loading) return false;
      if (waits) { await api('DELETE', `/api/instagram/posts/${id}/publish`); return { off: true }; }
      const now = form.elements.when.value === 'now';
      await api('POST', `/api/instagram/posts/${id}/publish`, { ...(now ? { now: true } : { at: `${form.elements.at.value}:00+03:00` }), english: !!form.elements.english?.checked });
      return { now };
    } });
  if (ans) toast(ans.off ? 'Taken off the schedule' : ans.now ? 'It goes out within a few minutes' : 'Scheduled');
  if (ans || changed) router();
}

async function igPlan(main, top, q) {
  const r = await GET(`/api/instagram/posts?from=${encodeURIComponent(q.from || '')}&to=${encodeURIComponent(q.to || '')}`);
  const rows = r.posts.map((x) => `<tr><td data-noi18n>${fmtDate(x.plan_day)}</td><td>${esc(IG_KIND[x.kind])}</td><td>${esc(IG_THEME[x.theme])}</td>
    <td><b data-noi18n>${esc(x.title)}</b>${x.caption_ar ? `<div class="muted" dir="rtl" data-noi18n style="white-space:pre-wrap">${esc(x.caption_ar)}</div>` : ''}${x.visual_brief ? `<div class="muted"><span>Shoot</span>: <span data-noi18n>${esc(x.visual_brief)}</span></div>` : ''}</td>
    <td><span class="badge ${IG_PBADGE[x.status]}">${esc(IG_PSTATUS[x.status])}</span>${igGoes(x.publish)}${x.post_url ? `<div><a href="${esc(x.post_url)}" target="_blank" rel="noopener">${say('Open', 'فتح')}</a></div>` : ''}</td>
    <td class="num" data-noi18n>${x.status === 'POSTED' ? `${igNum(x.likes)} ♥ · ${igNum(x.comments)} 💬${x.views ? ` · ${igNum(x.views)} ▶` : ''}` : ''}</td>
    <td class="no-print">${x.caption_ar ? `<button class="btn" data-copy="${x.id}">Copy caption</button> ` : ''}${['PLANNED', 'READY'].includes(x.status) ? `<button class="btn" data-pub="${x.id}">Publish from here</button> ` : ''}<button class="btn" data-edit="${x.id}">Edit</button></td></tr>`).join('');
  main.innerHTML = top + `<div class="stack">
    <div class="row no-print"><div class="muted"><span>From</span> <span data-noi18n>${fmtDate(r.from)}</span> <span>to</span> <span data-noi18n>${fmtDate(r.to)}</span></div><a class="btn" href="#/instagram?tab=plan&from=${igDay(r.from, -60)}&to=${igDay(r.to, -60)}">Earlier</a><a class="btn" href="#/instagram?tab=plan&from=${igDay(r.from, 60)}&to=${igDay(r.to, 60)}">Later</a><div class="grow"></div><button class="btn primary" id="ig-add">Add a post</button></div>
    <div class="card"><div class="tbl-wrap"><table class="t"><thead><tr><th>Date</th><th>Type</th><th>Theme</th><th>What we post</th><th>Status</th><th class="num">Result</th><th></th></tr></thead>
      <tbody>${rows || '<tr><td colspan="7" class="empty">No posts planned yet</td></tr>'}</tbody></table></div></div></div>`;
  const edit = async (x) => {
    const ans = await dialog({ title: x ? 'Edit post' : 'Add a post', wide: true, body: igPostForm(x || { plan_day: riyadhToday() }), onOk: igPostBody });
    if (!ans) return;
    await api(x ? 'PUT' : 'POST', x ? `/api/instagram/posts/${x.id}` : '/api/instagram/posts', ans); toast('Saved'); router();
  };
  $('#ig-add').addEventListener('click', (e) => busy(e.currentTarget, () => edit(null)));
  main.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => busy(b, () => edit(r.posts.find((x) => String(x.id) === b.dataset.edit)))));
  main.querySelectorAll('[data-pub]').forEach((b) => b.addEventListener('click', () => busy(b, () => igPublish(b.dataset.pub))));
  main.querySelectorAll('[data-copy]').forEach((b) => b.addEventListener('click', () => {
    const x = r.posts.find((y) => String(y.id) === b.dataset.copy);
    igCopy([x.caption_ar, x.hashtags].filter(Boolean).join('\n\n'));
  }));
}

function igCommentForm(x = {}, branches = []) {
  return `<label class="f">Comment<textarea class="input" name="comment_text" dir="auto" rows="3" required>${esc(x.comment_text || '')}</textarea></label>
    <div class="form-grid"><label class="f">Where it was made${igSel('channel', IG_CHANNEL, x.channel || 'INSTAGRAM')}</label>
    <label class="f">Customer name or account<input class="input" name="author" value="${esc(x.author || '')}"></label>
    <label class="f">Day of the comment<input class="input" type="date" name="comment_day" value="${esc(x.comment_day || riyadhToday())}"></label>
    <label class="f">Subject${igSel('topic', IG_TOPIC, x.topic || 'QUESTION')}</label>
    <label class="f">Branch (if named)<select class="input" name="branch_id"><option value="">—</option>${branches.map((b) => opt(b.branch_id, b.branch_name, x.branch_id)).join('')}</select></label></div>
    <label class="f">Link (post or review)<input class="input" name="post_url" value="${esc(x.post_url || '')}" placeholder="https://..."></label>
    <label class="f">Our reply<textarea class="input" name="reply_draft" dir="auto" rows="3">${esc(x.reply_draft || '')}</textarea></label>
    <label class="f">Status${igSel('status', IG_CSTATUS, x.status || 'OPEN')}</label>`;
}
const igCommentBody = (f) => Object.fromEntries(['comment_text', 'channel', 'author', 'comment_day', 'topic', 'branch_id', 'post_url', 'reply_draft', 'status'].map((k) => [k, f.elements[k].value]));

async function igComments(main, top, q, all) {
  const status = q.status || 'OPEN';
  const tabName = all ? 'complaints' : 'comments';
  const qs = new URLSearchParams(all ? { complaints: '1' } : { channel: 'INSTAGRAM' });
  if (status !== 'ALL') qs.set('status', status);
  const [r, br, sum, rep, own] = await Promise.all([GET(`/api/instagram/comments?${qs}`), GET('/api/instagram/branches'), all ? GET('/api/marketing/complaints?days=30') : null,
    all ? GET('/api/complaints/report') : null, all ? GET('/api/complaints/owners') : null]);
  const filt = `<div class="seg no-print">${[['OPEN', 'Waiting'], ...(all ? [['FOLLOW', 'To settle']] : []), ['ALL', 'All']].map(([k, l]) => `<a class="${status === k ? 'on' : ''}" href="#/instagram?tab=${tabName}&status=${k}">${l}</a>`).join('')}</div>`;
  const chans = Object.keys(IG_CHANNEL);
  const summary = sum ? `<div class="card"><div class="card-h"><h2>Complaints in the last 30 days, by branch</h2></div><div class="tbl-wrap"><table class="t">
    <thead><tr><th>Branch</th>${chans.map((c) => `<th class="num">${esc(IG_CHANNEL[c])}</th>`).join('')}<th class="num">Total</th><th class="num">Waiting</th></tr></thead><tbody>
    ${sum.branches.map((b) => `<tr><td>${b.branch_name ? `<span data-noi18n>${esc(b.branch_name)}</span>` : 'No branch named'}</td>${chans.map((c) => `<td class="num" data-noi18n>${b.channels[c] ? igNum(b.channels[c]) : ''}</td>`).join('')}
      <td class="num" data-noi18n><b>${igNum(b.total)}</b></td><td class="num" data-noi18n>${b.open ? igNum(b.open) : ''}</td></tr>`).join('') || `<tr><td colspan="${chans.length + 3}" class="empty">No complaints recorded</td></tr>`}</tbody></table></div>
    ${sum.topics.length ? `<div class="card-b muted">${sum.topics.map((t) => `<span>${esc(IG_TOPIC[t.topic])}</span>: <b data-noi18n>${igNum(t.n)}</b>`).join(' · ')}</div>` : ''}</div>` : '';
  const rows = r.comments.map((c) => `<tr><td data-noi18n>${c.comment_day ? fmtDate(c.comment_day) : '—'}</td><td>${esc(IG_TOPIC[c.topic])}${all ? `<div class="muted">${esc(IG_CHANNEL[c.channel] || c.channel)}</div>` : ''}${c.branch_name ? `<div class="muted" data-noi18n>${esc(c.branch_name)}</div>` : ''}</td>
    <td><b data-noi18n>${esc(c.author || '')}</b> <span dir="auto" data-noi18n>${esc(c.comment_text)}</span>${c.post_url ? ` <a href="${esc(c.post_url)}" target="_blank" rel="noopener">Open link</a>` : ''}
      ${c.reply_draft ? `<div class="muted"><span>Reply</span>: <span dir="auto" data-noi18n>${esc(c.reply_draft)}</span></div>` : ''}</td>
    <td><span class="badge ${IG_CBADGE[c.status]}">${esc(IG_CSTATUS[c.status])}</span></td>${all ? `<td>${c.follow ? cpFollowCell(c.follow) : ''}</td>` : ''}
    <td class="no-print">${c.follow ? `<button class="btn" data-follow="${c.id}">Follow up</button> ` : ''}${c.reply_draft ? `<button class="btn" data-copy="${c.id}">Copy reply</button> ` : ''}${c.status === 'OPEN' ? `<button class="btn" data-done="${c.id}">Done</button> ` : ''}<button class="btn" data-edit="${c.id}">Edit</button></td></tr>`).join('');
  const cols = all ? 6 : 5;
  main.innerHTML = top + `<div class="stack">${summary}${rep ? cpReportCard(rep) : ''}
    <div class="row no-print">${filt}<div class="grow"></div><button class="btn primary" id="ig-addc">${all ? 'Add a complaint' : 'Add a comment'}</button></div>
    <div class="note">Complaints: apologise in public, ask for the order number in a private message, and pass it to the branch manager the same day.${all ? ' <span>Each complaint has a person responsible and a deadline: press “Follow up” to set them, to record the compensation and its cost, and to settle it. The branch sees the complaints about it and writes its answer.</span>' : ''}</div>
    <div class="card"><div class="tbl-wrap"><table class="t"><thead><tr><th>Date</th><th>Subject</th><th>Comment</th><th>Status</th>${all ? '<th>Follow-up</th>' : ''}<th></th></tr></thead>
      <tbody>${rows || `<tr><td colspan="${cols}" class="empty">${status === 'FOLLOW' ? 'No complaints to settle' : status !== 'ALL' ? 'No comments waiting' : all ? 'No complaints recorded' : 'No comments recorded yet'}</td></tr>`}</tbody></table></div></div></div>`;
  const edit = async (x) => {
    const ans = await dialog({ title: x ? 'Edit comment' : (all ? 'Add a complaint' : 'Add a comment'), wide: true,
      body: igCommentForm(x || (all ? { channel: 'GOOGLE', topic: 'QUALITY' } : {}), br.rows), onOk: igCommentBody });
    if (!ans) return;
    await api(x ? 'PUT' : 'POST', x ? `/api/instagram/comments/${x.id}` : '/api/instagram/comments', ans); toast('Saved'); router();
  };
  $('#ig-addc').addEventListener('click', (e) => busy(e.currentTarget, () => edit(null)));
  main.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => busy(b, () => edit(r.comments.find((x) => String(x.id) === b.dataset.edit)))));
  main.querySelectorAll('[data-copy]').forEach((b) => b.addEventListener('click', () => igCopy(r.comments.find((x) => String(x.id) === b.dataset.copy).reply_draft)));
  main.querySelectorAll('[data-follow]').forEach((b) => b.addEventListener('click', () => busy(b, async () => {
    if (await cpFollowDialog(r.comments.find((x) => String(x.id) === b.dataset.follow), own.owners)) { toast('Saved'); router(); }
  })));
  main.querySelectorAll('[data-done]').forEach((b) => b.addEventListener('click', () => busy(b, async () => {
    const ans = await dialog({ title: 'How was it answered?', ok: 'Save', body: `<label class="f">Status${igSel('status', { REPLIED: IG_CSTATUS.REPLIED, DM: IG_CSTATUS.DM, HIDDEN: IG_CSTATUS.HIDDEN, NO_REPLY: IG_CSTATUS.NO_REPLY }, 'REPLIED')}</label>`,
      onOk: (f) => ({ status: f.elements.status.value }) });
    if (!ans) return;
    await api('PUT', `/api/instagram/comments/${b.dataset.done}`, ans); router();
  })));
}

async function igWeek(main, top, q) {
  const r = await GET(`/api/instagram/checks?week=${encodeURIComponent(q.week || '')}`);
  const w = r.week;
  const thisWeek = w.week_start <= riyadhToday() && riyadhToday() <= w.week_end;
  const go = (n) => `#/instagram?tab=week&week=${igDay(w.week_start, n)}`;
  const cur = r.checks.find((c) => c.week_start === w.week_start) || {};
  main.innerHTML = top + `<div class="stack">
    <div class="card"><div class="card-h"><h2><span>${thisWeek ? 'This week' : 'Week'}</span> <span data-noi18n>${fmtDate(w.week_start)} – ${fmtDate(w.week_end)}</span></h2><div class="row no-print"><a class="btn" href="${go(-7)}">Week before</a>${thisWeek ? '' : `<a class="btn" href="${go(7)}">Week after</a>`}</div></div><div class="card-b">
      <div class="tiles"><div class="card tile"><div class="v" data-noi18n>${igNum(w.posted)}</div><div class="l">Posts made</div></div>
        <div class="card tile"><div class="v" data-noi18n>${igNum(w.likes)}</div><div class="l">Likes on them</div></div>
        <div class="card tile"><div class="v" data-noi18n>${igNum(w.open_complaints)}</div><div class="l">Complaints still waiting (all weeks)</div></div></div>
      <div class="form-grid"><div><h3>Comments by subject</h3><table class="t"><tbody>${w.topics.map((t) => `<tr><td>${esc(IG_TOPIC[t.topic])}</td><td class="num" data-noi18n>${igNum(t.n)}</td></tr>`).join('') || '<tr><td class="empty">None recorded</td></tr>'}</tbody></table></div>
        <div><h3>By branch</h3><table class="t"><thead><tr><th>Branch</th><th class="num">Comments</th><th class="num">Complaints</th></tr></thead><tbody>${w.branches.map((b) => `<tr><td data-noi18n>${esc(b.branch_name)}</td><td class="num" data-noi18n>${igNum(b.n)}</td><td class="num" data-noi18n>${igNum(b.complaints)}</td></tr>`).join('') || '<tr><td colspan="3" class="empty">No branch named</td></tr>'}</tbody></table>
        <div class="muted">Delivery complaints for a branch: compare with its delivery times in Delivery Drivers.</div></div></div></div></div>
    <form class="card card-b no-print" id="ig-check"><h2>${thisWeek ? 'Record this week’s check' : 'Record the check for this earlier week'}</h2><div class="form-grid">
      <label class="f">Followers<input class="input" type="number" min="0" name="followers" value="${esc(cur.followers ?? '')}"></label>
      <label class="f">Posts this week<input class="input" type="number" min="0" name="posts_in_week" value="${esc(cur.posts_in_week ?? w.posted)}"></label></div>
      <label class="f">What people said, what worked<textarea class="input" name="summary" rows="4" dir="auto" required>${esc(cur.summary || '')}</textarea></label>
      <label class="f">Urgent (for the manager)<textarea class="input" name="urgent" rows="2" dir="auto">${esc(cur.urgent || '')}</textarea></label>
      <div class="row"><div class="grow"></div><button class="btn primary">Save</button></div></form>
    <div class="card"><div class="card-h"><h2>Earlier weeks</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Week of</th><th class="num">Followers</th><th class="num">Posts</th><th>Summary</th><th>Urgent</th></tr></thead><tbody>
      ${r.checks.map((c) => `<tr><td data-noi18n>${fmtDate(c.week_start)}</td><td class="num" data-noi18n>${igNum(c.followers)}</td><td class="num" data-noi18n>${igNum(c.posts_in_week)}</td><td dir="auto" data-noi18n style="white-space:pre-wrap">${esc(c.summary)}</td><td dir="auto" data-noi18n>${esc(c.urgent || '')}</td></tr>`).join('') || '<tr><td colspan="5" class="empty">No weekly check yet</td></tr>'}</tbody></table></div></div></div>`;
  $('#ig-check').addEventListener('submit', (e) => { e.preventDefault(); busy(e.submitter, async () => {
    const f = e.target.elements;
    await api('POST', '/api/instagram/checks', { week_start: w.week_start, followers: f.followers.value, posts_in_week: f.posts_in_week.value, summary: f.summary.value, urgent: f.urgent.value });
    toast('Saved'); router();
  }); });
}

async function igBranches(main, top) {
  const r = await GET('/api/instagram/branches');
  main.innerHTML = top + `<div class="stack">
    <div class="card"><div class="tbl-wrap"><table class="t"><thead><tr><th>Branch</th><th>Arabic name</th><th>Area or district</th><th>Opening hours</th><th>Delivery apps</th><th>In the post</th><th></th></tr></thead><tbody>
      ${r.rows.map((b) => `<tr><td data-noi18n>${esc(b.branch_name)}</td><td dir="rtl" data-noi18n>${esc(b.name_ar || '')}</td><td data-noi18n>${esc(b.area || '')}</td><td data-noi18n>${esc(b.hours || '')}</td><td data-noi18n>${esc(b.delivery_apps || '')}</td>
        <td>${Number(b.show_in_post) ? 'Yes' : 'No'}</td><td class="no-print"><button class="btn" data-edit="${b.branch_id}">Edit</button></td></tr>`).join('')}</tbody></table></div></div>
    <div class="form-grid"><div class="card card-b"><div class="card-h"><h2>Arabic text</h2><button class="btn" data-copyt="ar">Copy</button></div><pre class="code" dir="rtl" data-noi18n style="white-space:pre-wrap">${esc(r.caption_ar)}</pre></div>
      <div class="card card-b"><div class="card-h"><h2>English text</h2><button class="btn" data-copyt="en">Copy</button></div><pre class="code" data-noi18n style="white-space:pre-wrap">${esc(r.caption_en)}</pre></div></div>
    <div class="row no-print"><div class="grow"></div><button class="btn primary" id="ig-planb">Add to the post plan for today</button></div></div>`;
  main.querySelectorAll('[data-copyt]').forEach((b) => b.addEventListener('click', () => igCopy(b.dataset.copyt === 'ar' ? r.caption_ar : r.caption_en)));
  main.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => busy(b, async () => {
    const x = r.rows.find((y) => String(y.branch_id) === b.dataset.edit);
    const ans = await dialog({ title: x.branch_name, rawTitle: true, body: `<label class="f">Arabic name<input class="input" name="name_ar" dir="rtl" value="${esc(x.name_ar || '')}"></label>
      <label class="f">Area or district<input class="input" name="area" dir="auto" value="${esc(x.area || '')}"></label>
      <label class="f">Opening hours<input class="input" name="hours" dir="auto" value="${esc(x.hours || '')}" placeholder="4 PM – 3 AM"></label>
      <label class="f">Delivery apps<input class="input" name="delivery_apps" dir="auto" value="${esc(x.delivery_apps || '')}"></label>
      <label class="f">Map link<input class="input" name="map_url" value="${esc(x.map_url || '')}" placeholder="https://maps.app.goo.gl/..."></label>
      <label class="f"><span><input type="checkbox" name="show" ${Number(x.show_in_post) ? 'checked' : ''}> Show in the post</span></label>`,
      onOk: (f) => ({ name_ar: f.elements.name_ar.value, area: f.elements.area.value, hours: f.elements.hours.value, delivery_apps: f.elements.delivery_apps.value, map_url: f.elements.map_url.value, show_in_post: f.elements.show.checked }) });
    if (!ans) return;
    await api('PUT', `/api/instagram/branches/${x.branch_id}`, ans); toast('Saved'); router();
  })));
  $('#ig-planb').addEventListener('click', (e) => busy(e.currentTarget, async () => {
    await api('POST', '/api/instagram/branches/plan', {}); toast('Added to the post plan'); location.hash = '#/instagram?tab=plan';
  }));
}

/* ---------- Offer check and phone orders (sales from LazyWait) ---------- */

const mkMoney = (h) => (h === null || h === undefined ? '—' : (h / 100).toLocaleString('en-US', { maximumFractionDigits: 0 }));
const mkPct = (x) => (x === null || x === undefined ? '—' : `<bdi dir="ltr">${x > 0 ? '+' : ''}${(x * 100).toFixed(1)}%</bdi>`);
const mkPctCell = (x) => `<td class="num" data-noi18n style="color:${x === null || x === undefined ? 'inherit' : x >= 0 ? 'var(--ok, #157347)' : 'var(--bad, #b42318)'}">${mkPct(x)}</td>`;
const mkName = (b) => esc(b.name_en || b.lw_branch);

function mkOfferForm(x = {}, branches = [], pic = '') {
  const sel = x.lw_branches ? JSON.parse(x.lw_branches) : [];
  return `<label class="f">Offer name<input class="input" name="name" dir="auto" value="${esc(x.name || '')}" maxlength="120" required></label>
    <div class="form-grid"><label class="f">First day<input class="input" type="date" name="start_day" value="${esc(x.start_day || '')}" required></label>
    <label class="f">Last day of the offer<input class="input" type="date" name="end_day" value="${esc(x.end_day || '')}" required></label>
    <label class="f">Code (if any)<input class="input" name="code" value="${esc(x.code || '')}" maxlength="40"></label></div>
    <div class="f"><span>Branches (none ticked = every branch)</span><div class="form-grid">${branches.map((b) => `<label><input type="checkbox" name="br" value="${esc(b.lw_id)}" ${sel.includes(b.lw_id) ? 'checked' : ''}> <span data-noi18n>${esc(b.name_en || b.lw_id)}</span></label>`).join('')}</div></div>
    <label class="f">Notes (what the offer was, where it was announced)<textarea class="input" name="notes" dir="auto" rows="2">${esc(x.notes || '')}</textarea></label>
    <h4 style="margin:18px 0 0">What customers see</h4>
    <div class="muted" style="margin-bottom:8px">The website, the offers page and the AI that answers customers show this from the first day to the last day. The offer name, the code and the notes are never shown.</div>
    <label><input type="checkbox" name="web_show" ${x.web_show ? 'checked' : ''}> <span>Show this offer to customers</span></label>
    <div class="form-grid" style="margin-top:12px"><label class="f">Title in Arabic<input class="input" name="title_ar" dir="rtl" lang="ar" value="${esc(x.title_ar || '')}" maxlength="80"></label>
    <label class="f">Title in English<input class="input" name="title_en" dir="ltr" lang="en" value="${esc(x.title_en || '')}" maxlength="80"></label>
    <label class="f">Text in Arabic<textarea class="input" name="text_ar" dir="rtl" lang="ar" rows="3" maxlength="600">${esc(x.text_ar || '')}</textarea></label>
    <label class="f">Text in English<textarea class="input" name="text_en" dir="ltr" lang="en" rows="3" maxlength="600">${esc(x.text_en || '')}</textarea></label></div>
    ${pic}`;
}
const mkOfferBody = (f) => ({ name: f.elements.name.value, start_day: f.elements.start_day.value, end_day: f.elements.end_day.value, code: f.elements.code.value,
  notes: f.elements.notes.value, lw_branches: [...f.querySelectorAll('input[name=br]:checked')].map((i) => i.value),
  web_show: f.elements.web_show.checked, title_ar: f.elements.title_ar.value, title_en: f.elements.title_en.value, text_ar: f.elements.text_ar.value, text_en: f.elements.text_en.value });

async function mkOffers(main, top, q) {
  const r = await GET('/api/marketing/offers');
  const id = q.offer || (r.offers[0] && String(r.offers[0].id));
  const c = id ? await GET(`/api/marketing/offers/${encodeURIComponent(id)}/check`) : null;
  const list = r.offers.map((o) => `<tr class="${String(o.id) === id ? 'sel' : ''}"><td><a href="#/instagram?tab=offers&offer=${o.id}" data-noi18n>${esc(o.name)}</a>${o.web_show ? ' <span class="badge b-RECEIVED">Shown to customers</span>' : ''}</td>
    <td data-noi18n>${fmtDate(o.start_day)} – ${fmtDate(o.end_day)}</td><td>${o.lw_branches ? `<span data-noi18n>${JSON.parse(o.lw_branches).length}</span> <span>branches</span>` : 'Every branch'}</td>
    <td class="no-print"><button class="btn" data-edit="${o.id}">Edit</button></td></tr>`).join('');
  const per = (k) => (c ? `<span data-noi18n>${fmtDate(c[k].from)} – ${fmtDate(c[k].to)}</span>` : '');
  const res = c ? `<div class="card"><div class="card-h"><h2 data-noi18n>${esc(c.offer.name)}</h2></div><div class="card-b">
      ${c.last_day ? '' : '<div class="note warn">No LazyWait sales in the ERP yet. Connect LazyWait in Settings first.</div>'}
      ${c.during_complete ? '' : `<div class="note warn"><span>The offer is not over, or its days are not in the ERP yet. Sales are in up to</span> <b data-noi18n>${c.last_day ? fmtDate(c.last_day) : '—'}</b>. <span>${c.days_in ? 'The figures use the offer days so far, against as many days before it.' : 'No offer day is in yet.'}</span></div>`}
      <div class="muted"><span>Before</span>: ${per('before')} · <span>During</span>: ${per('during')} · <span>After</span>: ${per('after')}${c.after_ready ? '' : ' <span>(not in yet)</span>'}</div>
      ${c.day_tags?.length ? `<div class="muted"><span>Sales day tags in these dates</span>: ${c.day_tags.map((t) => `<span>${DAY_TAG[t.kind] || 'Other'}</span>${t.name && t.name.trim().toLowerCase() !== (DAY_TAG[t.kind] || '').toLowerCase() ? ` <span data-noi18n>(${esc(t.name)})</span>` : ''} <span data-noi18n>${fmtDate(t.from)}${t.to !== t.from ? ` – ${fmtDate(t.to)}` : ''}</span>${t.branch ? ` <span data-noi18n>${esc(t.name_en || t.branch)}</span>` : ''} (${t.periods.map((k) => `<span>${{ before: 'Before', during: 'During', after: 'After' }[k]}</span>`).join(', ')})`).join(' · ')}</div>` : ''}
      <div class="tiles">
        <div class="card tile"><div class="v" data-noi18n>${mkPct(c.total.sales_change)}</div><div class="l">Sales change, offer branches</div></div>
        <div class="card tile"><div class="v" data-noi18n>${mkPct(c.total.orders_change)}</div><div class="l">Orders change, offer branches</div></div>
        ${c.others ? `<div class="card tile"><div class="v" data-noi18n>${mkPct(c.others.sales_change)}</div><div class="l">Sales change, other branches</div></div>
        <div class="card tile"><div class="v" data-noi18n>${mkPct(c.lift)}</div><div class="l">Difference made by the offer</div></div>` : ''}
        ${c.after_ready ? `<div class="card tile"><div class="v" data-noi18n>${mkPct(c.total.after_sales_change)}</div><div class="l">Sales after the offer, against before</div></div>` : ''}</div>
      ${c.links.length ? `<div class="muted"><span>Visits to this offer’s links on its days</span>: ${c.links.map((l) => `<a href="#/instagram?tab=links&link=${l.id}" data-noi18n dir="auto">${esc(l.name)}</a> <b data-noi18n>${igNum(l.visits)}</b>${l.scans ? ` (<span>from the QR code</span> <span data-noi18n>${igNum(l.scans)}</span>)` : ''}`).join(' · ')}</div>` : ''}
      ${c.all_branches ? '<div class="muted">Every branch had this offer, so there is nothing to compare it with. A season or holiday can look like an offer effect.</div>' : ''}
      </div><div class="tbl-wrap"><table class="t"><thead><tr><th>Branch</th><th class="num">Orders a day before</th><th class="num">Orders a day during</th><th class="num">Orders change</th>
        <th class="num">Sales a day before (SAR)</th><th class="num">Sales a day during (SAR)</th><th class="num">Sales change</th><th class="num">Average order during (SAR)</th><th class="num">Discounted orders during</th>${c.after_ready ? '<th class="num">Sales after, against before</th>' : ''}</tr></thead><tbody>
      ${c.branches.map((b) => `<tr><td><span data-noi18n>${mkName(b)}</span>${b.new_branch ? ' <span class="badge b-SUBMITTED">New</span>' : ''}</td>
        <td class="num" data-noi18n>${b.before.orders_per_day.toFixed(1)}</td><td class="num" data-noi18n>${b.during.orders_per_day.toFixed(1)}</td>${mkPctCell(b.orders_change)}
        <td class="num" data-noi18n>${mkMoney(b.before.sales_per_day_h)}</td><td class="num" data-noi18n>${mkMoney(b.during.sales_per_day_h)}</td>${mkPctCell(b.sales_change)}
        <td class="num" data-noi18n>${mkMoney(b.during.avg_ticket_h)}</td><td class="num" data-noi18n>${b.during.discounted_share === null ? '—' : (b.during.discounted_share * 100).toFixed(0) + '%'}</td>
        ${c.after_ready ? mkPctCell(b.after_sales_change) : ''}</tr>`).join('') || '<tr><td colspan="9" class="empty">No sales in these days</td></tr>'}</tbody></table></div></div>` : '';
  main.innerHTML = top + `<div class="stack">
    <div class="row no-print"><div class="grow"></div><button class="btn primary" id="mk-add">Record an offer</button></div>
    <div class="card"><div class="tbl-wrap"><table class="t"><thead><tr><th>Offer</th><th>Days</th><th>Branches</th><th></th></tr></thead>
      <tbody>${list || '<tr><td colspan="4" class="empty">No offers recorded yet</td></tr>'}</tbody></table></div></div>${res}</div>`;
  const edit = async (x) => {
    const pic = itemPicField(x, { base: '/api/marketing/offers', size: 1080 });
    let made = x; // a new offer whose picture did not go through is saved again, not recorded twice
    const o = await dialog({ title: x ? 'Edit offer' : 'Record an offer', wide: true, body: mkOfferForm(x || {}, r.branches, pic.html), onOpen: pic.wire, onOk: async (f) => {
      made = await api(made ? 'PUT' : 'POST', made ? `/api/marketing/offers/${made.id}` : '/api/marketing/offers', mkOfferBody(f));
      await pic.save(made.id);
      return made;
    } });
    if (!o) return;
    toast('Saved');
    location.hash = `#/instagram?tab=offers&offer=${o.id}`; router();
  };
  $('#mk-add').addEventListener('click', (e) => busy(e.currentTarget, () => edit(null)));
  main.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => busy(b, () => edit(r.offers.find((o) => String(o.id) === b.dataset.edit)))));
}

/* ---------- Short links, QR codes and the link page (src/links.js) ---------- */
const LK_STATE = { ON: ['In use', 'b-RECEIVED'], ENDED: ['Ended', 'b-ACCEPTED'], OFF: ['Switched off', 'b-DRAFT'] };
const lkCopy = async (url) => { try { await navigator.clipboard.writeText(url); toast('Link copied'); } catch { toast('Copy did not work. Select the link and copy it by hand.', true); } };

function lkForm(x, r) {
  return `<div class="stack"><label class="f">Link name (only staff see it)<input class="input" name="name" dir="auto" value="${esc(x.name || '')}" maxlength="120" required></label>
    <label class="f">Address it opens<input class="input" name="target" dir="ltr" value="${esc(x.target || '')}" maxlength="1000" placeholder="https://" required><span class="muted small">A web address starting with https://, or a phone number.</span></label>
    ${r.pages.length ? `<label class="f">Or one of our information pages<select class="input" name="info" data-noi18n>${opt('', '—', x.target || '')}${r.pages.map((p) => opt(p.path, LANG === 'ar' ? p.title_ar : p.title_en, x.target || '')).join('')}</select></label>` : ''}
    <div class="form-grid">
      ${x.id ? `<div class="f"><span>Short name</span><b data-noi18n dir="ltr">${esc(x.code)}</b></div>` : '<label class="f">Short name (empty = made for you)<input class="input" name="code" dir="ltr" maxlength="30" autocapitalize="none" spellcheck="false"></label>'}
      <label class="f">Works until (empty = no end)<input class="input" type="date" name="last_day" value="${esc(x.last_day || '')}"></label>
      <label class="f">Offer it belongs to<select class="input" name="offer_id" data-noi18n>${opt('', '—', x.offer_id || '')}${r.offers.map((o) => opt(o.id, `${o.name} (${fmtDate(o.start_day)})`, x.offer_id || '')).join('')}</select></label></div>
    <div><label class="switch"><input type="checkbox" name="on_page" ${x.on_page ? 'checked' : ''}><span></span><b>Show it on the link page</b></label></div>
    <div class="form-grid" data-page ${x.on_page ? '' : 'hidden'}>
      <label class="f">Arabic title on the page<input class="input" name="title_ar" dir="rtl" value="${esc(x.title_ar || '')}" maxlength="80" required></label>
      <label class="f">English title on the page<input class="input" name="title_en" dir="ltr" value="${esc(x.title_en || '')}" maxlength="80" required></label>
      <label class="f">Place on the page (1 = first)<input class="input" name="place" type="number" min="1" max="99" value="${x.place || ''}"></label></div>
    ${x.id ? `<div><label class="switch"><input type="checkbox" name="active" ${x.active ? 'checked' : ''}><span></span><b>The link is switched on</b></label></div>` : ''}
    <div class="muted">A link that has ended or is switched off opens the link page. Links are never deleted, because a printed QR code may still be scanned.</div></div>`;
}
const lkBody = (f) => { const e = f.elements, b = { name: e.name.value, target: e.target.value, last_day: e.last_day.value, offer_id: e.offer_id.value, on_page: e.on_page.checked, title_ar: e.title_ar.value, title_en: e.title_en.value, place: e.place.value };
  if (e.code) b.code = e.code.value; if (e.active) b.active = e.active.checked; return b; };

/** The QR code as a PNG, 24 pixels to a square with the white margin scanners need. */
function lkPng(rows) {
  const px = 24, m = 4, n = rows.length, c = document.createElement('canvas');
  c.width = c.height = (n + 2 * m) * px;
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#000';
  rows.forEach((row, y) => [...row].forEach((d, x) => { if (d === '1') g.fillRect((x + m) * px, (y + m) * px, px, px); }));
  return c.toDataURL('image/png');
}
async function lkQr(id) {
  const q = await GET(`/api/marketing/links/${id}/qr`), png = lkPng(q.rows);
  await dialog({ title: q.name, rawTitle: true, ok: '', cancel: 'Close', body: `<div class="stack"><div class="lk-qr"><img src="${png}" alt="${esc(tr('QR code'))}"><b data-noi18n dir="ltr">${esc(q.url)}</b></div>
      <div class="muted">Scan it once with your phone before you print it. Visits from the QR code are counted separately.</div>
      <div class="row"><a class="btn" download="qr-${esc(q.code)}.png" href="${png}">Download the picture (PNG)</a><a class="btn" download="qr-${esc(q.code)}.svg" href="data:image/svg+xml;base64,${btoa(q.svg)}">Download for a print shop (SVG)</a></div></div>` });
}

async function mkLinks(main, top, q) {
  const r = await GET('/api/marketing/links');
  const sel = q.link === 'page' ? 0 : r.links.find((l) => String(l.id) === q.link)?.id ?? null;
  const one = sel === null ? null : await GET(`/api/marketing/links/${sel}/days`);
  const sum = (k, f) => r.links.reduce((t, l) => t + l[k][f], 0);
  const tile = (v, l, href) => `<${href ? `a href="${href}"` : 'div'} class="card tile"><div class="v" data-noi18n>${igNum(v)}</div><div class="l">${l}</div></${href ? 'a' : 'div'}>`;
  const rows = r.links.map((l) => `<tr class="${l.id === sel ? 'sel' : ''}"><td><a href="#/instagram?tab=links&link=${l.id}" data-noi18n dir="auto">${esc(l.name)}</a><div class="muted small"><bdi data-noi18n dir="ltr">${esc(`${r.base}/go/${l.code}`)}</bdi></div>
      <div class="small"><span class="muted">Opens</span> <a class="lk-to" href="${esc(l.target)}" target="_blank" rel="noopener" data-noi18n dir="ltr">${esc(l.target)}</a></div></td>
    <td>${l.offer_name ? `<a href="#/instagram?tab=offers&offer=${l.offer_id}" data-noi18n dir="auto">${esc(l.offer_name)}</a>` : '<span data-noi18n>—</span>'}</td>
    <td><span class="badge ${LK_STATE[l.state][1]}">${LK_STATE[l.state][0]}</span>${l.state === 'ON' && l.last_day ? `<div class="muted small"><span>works until</span> <span data-noi18n>${fmtDate(l.last_day)}</span></div>` : ''}${l.on_page ? '<div class="muted small">On the link page</div>' : ''}</td>
    <td class="num" data-noi18n>${igNum(l.week.visits)}</td><td class="num" data-noi18n>${igNum(l.month.visits)}</td><td class="num" data-noi18n>${igNum(l.month.scans)}</td>
    <td class="no-print"><div class="row"><button class="btn sm" data-copy="${l.id}">Copy link</button><button class="btn sm" data-qr="${l.id}">QR code</button><button class="btn sm" data-edit="${l.id}">Edit</button></div></td></tr>`).join('');
  main.innerHTML = top + `<div class="stack">
    <div class="row no-print"><a class="btn" href="${esc(r.page_url)}" target="_blank" rel="noopener">Open the link page</a><button class="btn" id="lk-pagecopy">Copy the link page’s link</button><div class="grow"></div><button class="btn primary" id="lk-add">Add a link</button></div>
    ${r.links.some((l) => l.on_page) ? '<div class="muted">A change shows on the link page within about a minute. Social accounts show as round icons at the top, the rest as buttons in their place order.</div>'
    : `<div class="card card-b"><h2>Start with the usual links</h2><div class="muted">The link page now shows its built-in links. Load them here (apps, menu, branches, phone, website, social accounts), then change, add or switch off any of them.</div>
      <div class="row"><div class="grow"></div><button class="btn primary" id="lk-starter">Load the usual links</button></div></div>`}
    <div class="tiles">${tile(sum('week', 'visits'), 'Link visits, last 7 days')}${tile(sum('month', 'visits'), 'Link visits, last 30 days')}${tile(sum('month', 'scans'), 'Of these, from QR codes')}${tile(r.page.month.visits, 'Visits to the ERP’s own link page, last 30 days', '#/instagram?tab=links&link=page')}</div>
    <div class="card"><div class="tbl-wrap"><table class="t"><thead><tr><th>Short link</th><th>Offer</th><th>Status</th><th class="num">Visits, 7 days</th><th class="num">Visits, 30 days</th><th class="num">QR visits, 30 days</th><th></th></tr></thead>
      <tbody>${rows || '<tr><td colspan="7" class="empty">No links yet. Add one for the Instagram profile, an offer or a printed QR code.</td></tr>'}</tbody></table></div>
      <div class="card-b muted">A visit is one opening of the link. Nothing about the visitor is kept, so one person who opens a link twice counts twice.</div></div>
    ${one ? `<div class="card"><div class="card-h">${sel ? `<h2 data-noi18n dir="auto">${esc(r.links.find((l) => l.id === sel).name)}</h2>` : '<h2>The link page</h2>'}<span class="muted">Visits per day, last 30 days</span></div><div class="card-b" id="lk-days"></div></div>` : ''}</div>`;
  if (one) vizColumns($('#lk-days', main), { label: 'Visits per day, last 30 days', fmt: igNum, cats: one.days.map((d) => ({ label: fmtDate(d.day), short: d.day.slice(8), notes: [['From the QR code', igNum(d.scans)]] })), bars: [{ name: 'Visits', values: one.days.map((d) => d.visits) }] });
  const edit = async (x) => {
    const ans = await dialog({ title: x ? 'Edit link' : 'Add a link', wide: true, body: lkForm(x || {}, r), onOpen: (f) => { const p = f.querySelector('[data-page]'), e = f.elements; e.on_page.addEventListener('change', () => { p.hidden = !e.on_page.checked; }); if (!e.info) return; const own = (v) => r.pages.some((p) => p.path === v);
        e.info.addEventListener('change', () => { if (e.info.value || own(e.target.value)) e.target.value = e.info.value; }); e.target.addEventListener('input', () => { e.info.value = own(e.target.value) ? e.target.value : ''; }); },
      onOk: (f) => api(x ? 'PUT' : 'POST', x ? `/api/marketing/links/${x.id}` : '/api/marketing/links', lkBody(f)) });
    if (!ans) return;
    toast('Saved'); const to = `#/instagram?tab=links&link=${ans.id}`; if (location.hash === to) router(); else location.hash = to;
  };
  const link = (b, k) => r.links.find((l) => String(l.id) === b.dataset[k]);
  $('#lk-starter')?.addEventListener('click', (e) => busy(e.currentTarget, async () => { await api('POST', '/api/marketing/links/starter'); toast('Saved'); router(); }));
  $('#lk-add').addEventListener('click', (e) => busy(e.currentTarget, () => edit(null)));
  $('#lk-pagecopy').addEventListener('click', () => lkCopy(r.page_url));
  main.querySelectorAll('[data-copy]').forEach((b) => b.addEventListener('click', () => lkCopy(`${r.base}/go/${link(b, 'copy').code}`)));
  main.querySelectorAll('[data-qr]').forEach((b) => b.addEventListener('click', () => busy(b, () => lkQr(b.dataset.qr))));
  main.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => busy(b, () => edit(link(b, 'edit')))));
}

async function mkPhone(main, top) {
  const r = await GET('/api/marketing/phone-orders');
  if (!r.last_day) { main.innerHTML = top + '<div class="note warn">No LazyWait sales in the ERP yet. Connect LazyWait in Settings first.</div>'; return; }
  const WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const order = [6, 0, 1, 2, 3, 4, 5];   // show Sunday first, the restaurant's week
  const max = Math.max(1, ...r.grid.map((g) => g.avg_n));
  const cell = (wd, h) => { const g = r.grid.find((x) => x.weekday === wd && x.hour === h); const v = g ? g.avg_n : 0;
    return `<td class="num" data-noi18n style="background:rgba(200,16,46,${(v / max * 0.85).toFixed(2)});color:${v / max > 0.5 ? '#fff' : 'inherit'}">${v ? v.toFixed(0) : ''}</td>`; };
  const hours = [...Array(24).keys()].map((i) => (i + 10) % 24);   // 10 AM → 9 AM, so the night sits together
  main.innerHTML = top + `<div class="stack">
    <div class="tiles"><div class="card tile"><div class="v" data-noi18n>${igNum(r.orders)}</div><div class="l">Phone orders in the last 28 days</div></div>
      <div class="card tile"><div class="v" data-noi18n>${r.share === null ? '—' : (r.share * 100).toFixed(0) + '%'}</div><div class="l">Share of all sales</div></div>
      <div class="card tile"><div class="v" data-noi18n>${fmtDate(r.last_day)}</div><div class="l">Sales in up to</div></div></div>
    <div class="note">Missed calls: LazyWait has a call-centre module that sends a WhatsApp menu to every missed call, but it records no calls for SpicyMeal yet. Ask LazyWait to connect the 920031495 line to it; then missed calls and orders won back appear in LazyWait.</div>
    <div class="card"><div class="card-h"><h2>Average phone orders by day and hour</h2></div><div class="tbl-wrap"><table class="t">
      <thead><tr><th></th>${hours.map((h) => `<th class="num" data-noi18n>${h}</th>`).join('')}</tr></thead>
      <tbody>${order.map((wd) => `<tr><td>${WD[wd]}</td>${hours.map((h) => cell(wd, h)).join('')}</tr>`).join('')}</tbody></table></div>
      <div class="card-b muted">Staff the phones for the darkest hours. Business days start at the branch cut-off hour.</div></div>
    <div class="card"><div class="card-h"><h2>Phone orders by branch</h2></div><div class="tbl-wrap"><table class="t">
      <thead><tr><th>Branch</th><th class="num">Last 28 days</th><th class="num">28 days before</th><th class="num">Change</th><th class="num">Sales (SAR)</th><th class="num">Share of the branch's sales</th></tr></thead><tbody>
      ${r.branches.map((b) => `<tr><td data-noi18n>${mkName(b)}</td><td class="num" data-noi18n>${igNum(b.orders)}</td><td class="num" data-noi18n>${igNum(b.prev_orders)}</td>${mkPctCell(b.change)}
        <td class="num" data-noi18n>${mkMoney(b.sales_h)}</td><td class="num" data-noi18n>${b.share_of_sales === null ? '—' : (b.share_of_sales * 100).toFixed(0) + '%'}</td></tr>`).join('') || '<tr><td colspan="6" class="empty">No phone orders</td></tr>'}</tbody></table></div></div></div>`;
}
