'use strict';
/* SpicyMeal ERP — Instagram marketing (@spicymeal). Administrator and Marketing.
   The plan of posts, comments waiting for a reply, the weekly check and the branches post.
   Nothing is posted or replied to from here: copy the text, do it on Instagram, then record it here. */

const IG_TABS = [['overview', 'Overview'], ['plan', 'Post plan'], ['comments', 'Comments'], ['week', 'Weekly check'], ['branches', 'Branches post']];
const IG_KIND = { PHOTO: 'Photo', CAROUSEL: 'Carousel', REEL: 'Reel', STORY: 'Story' };
const IG_THEME = { OFFER: 'Offer', QUIZ: 'Question or quiz', PRODUCT: 'Product', BRAND: 'Brand story', BRANCHES: 'Branches', OCCASION: 'Occasion', OTHER: 'Other' };
const IG_PSTATUS = { PLANNED: 'Planned', READY: 'Ready to post', POSTED: 'Posted', SKIPPED: 'Skipped' };
const IG_PBADGE = { PLANNED: 'b-DRAFT', READY: 'b-SUBMITTED', POSTED: 'b-RECEIVED', SKIPPED: 'b-REJECTED' };
const IG_TOPIC = { OFFER: 'Asks for an offer', DELIVERY: 'Delivery complaint', QUALITY: 'Food or taste complaint', NEW_BRANCH: 'Wants a new branch', MENU: 'Menu request', QUESTION: 'Question', PRAISE: 'Praise', SPAM: 'Spam or job request', OTHER: 'Other' };
const IG_CSTATUS = { OPEN: 'Waiting for a reply', REPLIED: 'Replied', DM: 'Moved to private message', HIDDEN: 'Hidden', NO_REPLY: 'No reply needed' };
const IG_CBADGE = { OPEN: 'b-ACCEPTED', REPLIED: 'b-RECEIVED', DM: 'b-RECEIVED', HIDDEN: 'b-DRAFT', NO_REPLY: 'b-DRAFT' };
const igNum = (n) => (n === null || n === undefined || n === '' ? '—' : Number(n).toLocaleString('en-US'));
const igSel = (name, map, cur) => `<select class="input" name="${name}">${Object.entries(map).map(([k, l]) => opt(k, l, cur)).join('')}</select>`;
const igCopy = async (txt) => { try { await navigator.clipboard.writeText(txt); toast('Copied. Paste it on Instagram.'); } catch { toast('Copy did not work. Select the text and copy it by hand.', true); } };

async function Instagram(main, p, q) {
  const tab = IG_TABS.some(([k]) => k === q.tab) ? q.tab : 'overview';
  const tabs = `<div class="seg no-print">${IG_TABS.map(([k, l]) => `<a class="${tab === k ? 'on' : ''}" href="#/instagram?tab=${k}">${l}</a>`).join('')}</div>`;
  const top = (sub) => head('Instagram', sub, '<a class="btn" href="https://www.instagram.com/spicymeal/" target="_blank" rel="noopener">Open @spicymeal</a>') + tabs;
  if (tab === 'plan') return igPlan(main, top('Three posts a week, at least one of them a Reel. Copy the caption, post it on Instagram, then mark it posted with its link.'), q);
  if (tab === 'comments') return igComments(main, top('Every question and complaint gets an answer within a day. Copy the reply, answer on Instagram, then mark it done. Complaints go to private messages.'), q);
  if (tab === 'week') return igWeek(main, top('Once a week: look through the account, record the followers and what people said, and note anything urgent.'));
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

async function igPlan(main, top, q) {
  const r = await GET(`/api/instagram/posts?from=${encodeURIComponent(q.from || '')}&to=${encodeURIComponent(q.to || '')}`);
  const rows = r.posts.map((x) => `<tr><td data-noi18n>${fmtDate(x.plan_day)}</td><td>${esc(IG_KIND[x.kind])}</td><td>${esc(IG_THEME[x.theme])}</td>
    <td><b data-noi18n>${esc(x.title)}</b>${x.caption_ar ? `<div class="muted" dir="rtl" data-noi18n style="white-space:pre-wrap">${esc(x.caption_ar)}</div>` : ''}${x.visual_brief ? `<div class="muted"><span>Shoot</span>: <span data-noi18n>${esc(x.visual_brief)}</span></div>` : ''}</td>
    <td><span class="badge ${IG_PBADGE[x.status]}">${esc(IG_PSTATUS[x.status])}</span>${x.post_url ? `<div><a href="${esc(x.post_url)}" target="_blank" rel="noopener">Open</a></div>` : ''}</td>
    <td class="num" data-noi18n>${x.status === 'POSTED' ? `${igNum(x.likes)} ♥ · ${igNum(x.comments)} 💬${x.views ? ` · ${igNum(x.views)} ▶` : ''}` : ''}</td>
    <td class="no-print">${x.caption_ar ? `<button class="btn" data-copy="${x.id}">Copy caption</button> ` : ''}<button class="btn" data-edit="${x.id}">Edit</button></td></tr>`).join('');
  main.innerHTML = top + `<div class="stack">
    <div class="row no-print"><div class="muted"><span>From</span> <span data-noi18n>${fmtDate(r.from)}</span> <span>to</span> <span data-noi18n>${fmtDate(r.to)}</span></div><div class="grow"></div><button class="btn primary" id="ig-add">Add a post</button></div>
    <div class="card"><div class="tbl-wrap"><table class="t"><thead><tr><th>Date</th><th>Type</th><th>Theme</th><th>What we post</th><th>Status</th><th class="num">Result</th><th></th></tr></thead>
      <tbody>${rows || '<tr><td colspan="7" class="empty">No posts planned yet</td></tr>'}</tbody></table></div></div></div>`;
  const edit = async (x) => {
    const ans = await dialog({ title: x ? 'Edit post' : 'Add a post', wide: true, body: igPostForm(x || { plan_day: riyadhToday() }), onOk: igPostBody });
    if (!ans) return;
    await api(x ? 'PUT' : 'POST', x ? `/api/instagram/posts/${x.id}` : '/api/instagram/posts', ans); toast('Saved'); router();
  };
  $('#ig-add').addEventListener('click', (e) => busy(e.currentTarget, () => edit(null)));
  main.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => busy(b, () => edit(r.posts.find((x) => String(x.id) === b.dataset.edit)))));
  main.querySelectorAll('[data-copy]').forEach((b) => b.addEventListener('click', () => {
    const x = r.posts.find((y) => String(y.id) === b.dataset.copy);
    igCopy([x.caption_ar, x.hashtags].filter(Boolean).join('\n\n'));
  }));
}

function igCommentForm(x = {}, branches = []) {
  return `<label class="f">Comment<textarea class="input" name="comment_text" dir="auto" rows="3" required>${esc(x.comment_text || '')}</textarea></label>
    <div class="form-grid"><label class="f">Instagram name<input class="input" name="author" value="${esc(x.author || '')}"></label>
    <label class="f">Day of the comment<input class="input" type="date" name="comment_day" value="${esc(x.comment_day || riyadhToday())}"></label>
    <label class="f">Subject${igSel('topic', IG_TOPIC, x.topic || 'QUESTION')}</label>
    <label class="f">Branch (if named)<select class="input" name="branch_id"><option value="">—</option>${branches.map((b) => opt(b.branch_id, b.branch_name, x.branch_id)).join('')}</select></label></div>
    <label class="f">Link to the post<input class="input" name="post_url" value="${esc(x.post_url || '')}" placeholder="https://www.instagram.com/p/..."></label>
    <label class="f">Our reply<textarea class="input" name="reply_draft" dir="auto" rows="3">${esc(x.reply_draft || '')}</textarea></label>
    <label class="f">Status${igSel('status', IG_CSTATUS, x.status || 'OPEN')}</label>`;
}
const igCommentBody = (f) => Object.fromEntries(['comment_text', 'author', 'comment_day', 'topic', 'branch_id', 'post_url', 'reply_draft', 'status'].map((k) => [k, f.elements[k].value]));

async function igComments(main, top, q) {
  const status = q.status || 'OPEN';
  const [r, br] = await Promise.all([GET(`/api/instagram/comments${status === 'ALL' ? '' : `?status=${status}`}`), GET('/api/instagram/branches')]);
  const filt = `<div class="seg no-print">${[['OPEN', 'Waiting'], ['ALL', 'All']].map(([k, l]) => `<a class="${status === k ? 'on' : ''}" href="#/instagram?tab=comments&status=${k}">${l}</a>`).join('')}</div>`;
  const rows = r.comments.map((c) => `<tr><td data-noi18n>${c.comment_day ? fmtDate(c.comment_day) : '—'}</td><td>${esc(IG_TOPIC[c.topic])}${c.branch_name ? `<div class="muted" data-noi18n>${esc(c.branch_name)}</div>` : ''}</td>
    <td><b data-noi18n>${esc(c.author || '')}</b> <span dir="auto" data-noi18n>${esc(c.comment_text)}</span>${c.post_url ? ` <a href="${esc(c.post_url)}" target="_blank" rel="noopener">Open post</a>` : ''}
      ${c.reply_draft ? `<div class="muted"><span>Reply</span>: <span dir="auto" data-noi18n>${esc(c.reply_draft)}</span></div>` : ''}</td>
    <td><span class="badge ${IG_CBADGE[c.status]}">${esc(IG_CSTATUS[c.status])}</span></td>
    <td class="no-print">${c.reply_draft ? `<button class="btn" data-copy="${c.id}">Copy reply</button> ` : ''}${c.status === 'OPEN' ? `<button class="btn" data-done="${c.id}">Done</button> ` : ''}<button class="btn" data-edit="${c.id}">Edit</button></td></tr>`).join('');
  main.innerHTML = top + `<div class="stack">
    <div class="row no-print">${filt}<div class="grow"></div><button class="btn primary" id="ig-addc">Add a comment</button></div>
    <div class="note">Complaints: apologise in public, ask for the order number in a private message, and pass it to the branch manager the same day.</div>
    <div class="card"><div class="tbl-wrap"><table class="t"><thead><tr><th>Date</th><th>Subject</th><th>Comment</th><th>Status</th><th></th></tr></thead>
      <tbody>${rows || '<tr><td colspan="5" class="empty">No comments waiting</td></tr>'}</tbody></table></div></div></div>`;
  const edit = async (x) => {
    const ans = await dialog({ title: x ? 'Edit comment' : 'Add a comment', wide: true, body: igCommentForm(x || {}, br.rows), onOk: igCommentBody });
    if (!ans) return;
    await api(x ? 'PUT' : 'POST', x ? `/api/instagram/comments/${x.id}` : '/api/instagram/comments', ans); toast('Saved'); router();
  };
  $('#ig-addc').addEventListener('click', (e) => busy(e.currentTarget, () => edit(null)));
  main.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => busy(b, () => edit(r.comments.find((x) => String(x.id) === b.dataset.edit)))));
  main.querySelectorAll('[data-copy]').forEach((b) => b.addEventListener('click', () => igCopy(r.comments.find((x) => String(x.id) === b.dataset.copy).reply_draft)));
  main.querySelectorAll('[data-done]').forEach((b) => b.addEventListener('click', () => busy(b, async () => {
    const ans = await dialog({ title: 'How was it answered?', ok: 'Save', body: `<label class="f">Status${igSel('status', { REPLIED: IG_CSTATUS.REPLIED, DM: IG_CSTATUS.DM, HIDDEN: IG_CSTATUS.HIDDEN, NO_REPLY: IG_CSTATUS.NO_REPLY }, 'REPLIED')}</label>`,
      onOk: (f) => ({ status: f.elements.status.value }) });
    if (!ans) return;
    await api('PUT', `/api/instagram/comments/${b.dataset.done}`, ans); router();
  })));
}

async function igWeek(main, top) {
  const r = await GET('/api/instagram/checks');
  const w = r.week;
  const cur = r.checks.find((c) => c.week_start === w.week_start) || {};
  main.innerHTML = top + `<div class="stack">
    <div class="card"><div class="card-h"><h2><span>This week</span> <span data-noi18n>${fmtDate(w.week_start)} – ${fmtDate(w.week_end)}</span></h2></div><div class="card-b">
      <div class="tiles"><div class="card tile"><div class="v" data-noi18n>${igNum(w.posted)}</div><div class="l">Posts made</div></div>
        <div class="card tile"><div class="v" data-noi18n>${igNum(w.likes)}</div><div class="l">Likes on them</div></div>
        <div class="card tile"><div class="v" data-noi18n>${igNum(w.open_complaints)}</div><div class="l">Complaints still waiting (all weeks)</div></div></div>
      <div class="form-grid"><div><h3>Comments by subject</h3><table class="t"><tbody>${w.topics.map((t) => `<tr><td>${esc(IG_TOPIC[t.topic])}</td><td class="num" data-noi18n>${igNum(t.n)}</td></tr>`).join('') || '<tr><td class="empty">None recorded</td></tr>'}</tbody></table></div>
        <div><h3>By branch</h3><table class="t"><thead><tr><th>Branch</th><th class="num">Comments</th><th class="num">Complaints</th></tr></thead><tbody>${w.branches.map((b) => `<tr><td data-noi18n>${esc(b.branch_name)}</td><td class="num" data-noi18n>${igNum(b.n)}</td><td class="num" data-noi18n>${igNum(b.complaints)}</td></tr>`).join('') || '<tr><td colspan="3" class="empty">No branch named</td></tr>'}</tbody></table>
        <div class="muted">Delivery complaints for a branch: compare with its delivery times in Delivery Drivers.</div></div></div></div></div>
    <form class="card card-b no-print" id="ig-check"><h2>Record this week’s check</h2><div class="form-grid">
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
    <div class="card"><div class="tbl-wrap"><table class="t"><thead><tr><th>Branch</th><th>Arabic name</th><th>Area</th><th>Opening hours</th><th>Delivery apps</th><th>In the post</th><th></th></tr></thead><tbody>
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
