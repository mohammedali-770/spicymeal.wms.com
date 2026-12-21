'use strict';
/* Claude (AI): the daily business brief (administrator and CFO) and the administrator's AI settings and usage.
   The brief is written by Claude in both languages; the page shows the one the screen is in, with a switch to the other. */

const aiUsd = (micro) => `$${(Number(micro || 0) / 1e6).toFixed(micro && micro < 1e4 ? 4 : 2)}`;

// ───────────────────────── the daily brief ─────────────────────────
async function DailyBrief(main, params, query) {
  const d = await GET('/api/ai/brief?' + qs({ day: query.day }));
  const b = d.brief, show = query.lang === 'en' || query.lang === 'ar' ? query.lang : LANG;
  const other = show === 'ar' ? 'en' : 'ar';
  const link = (o) => '#/brief?' + qs({ day: b?.biz_date, ...o });
  const actions = (d.can_write ? `<button class="btn" id="bwrite" ${d.ai_ready ? '' : 'disabled'}>${icon('star')}<span>Write it now</span></button>` : '')
    + (b?.status === 'DONE' ? `<a class="btn" href="${link({ lang: other })}"><span data-noi18n>${other === 'ar' ? 'عرض بالعربية' : 'Show in English'}</span></a>` : '');
  const days = d.days.length ? `<label class="f">Business day<select class="input" id="bday">${d.days.map((x) => opt(x.biz_date, x.biz_date + (x.status === 'DONE' ? '' : x.status === 'FAILED' ? ' ✕' : ' …'), b?.biz_date)).join('')}</select></label>` : '';
  let body;
  if (!b) {
    body = `<div class="card empty big">${icon('star')}<b>No brief yet</b><div>${d.ai_ready
      ? `The first brief is written after ${esc(d.brief_hour)}:00 (Riyadh time), once yesterday's sales are in the system.`
      : 'AI is not switched on yet. The administrator sets it up under AI Settings.'}</div></div>`;
  } else if (b.status !== 'DONE') {
    body = `<div class="note ${b.status === 'FAILED' ? 'bad' : ''}">${b.status === 'FAILED' ? `The brief for this day could not be written: <span data-noi18n>${esc(b.error || '')}</span>` : 'The brief is being written. Refresh in a minute.'}</div>`;
  } else {
    const c = b.content[show] || b.content.en;
    const list = (title, items, cls) => (items.length ? `<div class="card"><div class="card-h"><h3>${title}</h3></div><div class="card-b"><ul class="brief-list ${cls}" data-noi18n dir="${show === 'ar' ? 'rtl' : 'ltr'}">${items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div></div>` : '');
    body = `<div class="stack">
      <div class="card"><div class="card-b"><div class="brief-headline" data-noi18n dir="${show === 'ar' ? 'rtl' : 'ltr'}">${esc(c.headline)}</div></div></div>
      ${list('What went well', c.highlights, 'good')}${list('Needs attention', c.concerns, 'warn')}${list('Suggested next steps', c.actions, '')}
      <div class="muted small">Written by Claude from the figures in the system (Sales Intelligence, approvals, maintenance and stock). Check a figure on its own screen before acting on it.
        <span data-noi18n>· ${esc(b.model || '')} · ${fmtTime(b.updated_at)}${b.by_name ? ' · ' + esc(b.by_name) : ''}</span></div></div>`;
  }
  main.innerHTML = head('Daily Brief', 'A short summary of the last business day, written each morning by AI.', actions)
    + `<div class="stack">${days ? `<div class="row">${days}</div>` : ''}${body}</div>`;
  $('#bday', main)?.addEventListener('change', (e) => { location.hash = '#/brief?' + qs({ day: e.target.value, lang: query.lang }); });
  $('#bwrite', main)?.addEventListener('click', (e) => busy(e.currentTarget, async () => {
    const r = await api('POST', '/api/ai/brief/write', {});
    toast('The brief is written');
    location.hash = '#/brief?' + qs({ day: r.brief?.biz_date });
    router();
  }));
}

// ───────────────────────── administrator: AI settings and usage ─────────────────────────
async function AdminAI(main) {
  const s = await GET('/api/ai');
  const st = s.settings, used = s.cap_micro ? Math.min(100, Math.round((s.spent_micro / s.cap_micro) * 100)) : 100;
  const key = (ok, name, what) => `<li class="${ok ? 'ok' : 'miss'}"><span class="ck">${icon(ok ? 'check' : 'x')}</span><span><code data-noi18n>${name}</code> — <span>${what}</span></span></li>`;
  const featureName = { brief: 'Daily Brief', receipts: 'Reading receipts', email: 'Email helper', assistant: 'Ask the ERP' };
  main.innerHTML = head('AI Settings', 'Claude (Anthropic) inside the system: which model, how much it may spend, and what it has cost.')
    + `<div class="stack"><div class="note ${s.ready ? 'ok' : 'warn'}">${s.ready ? 'AI is connected and switched on.' : !s.key_set ? 'AI is not working yet: the key is not on the server.' : 'AI is switched off.'}</div>
    <div class="grid2"><div class="card"><div class="card-h"><h3>1. Key on the server</h3></div><div class="card-b stack">
        <ul class="checklist">${key(s.key_set, 'ANTHROPIC_API_KEY', 'the Claude API key from console.anthropic.com')}</ul>
        <div class="muted small">For safety the key is never typed into this screen or kept in the database. It is added to the server's settings (Vercel → Settings → Environment Variables), then the system is published again.</div></div></div>
      <form class="card" id="aiset"><div class="card-h"><h3>2. Settings</h3></div><div class="card-b stack">
        <label class="switch"><input type="checkbox" name="enabled" ${st.enabled ? 'checked' : ''}><span></span><b>AI switched on</b></label>
        <div class="form-grid"><label class="f">Model<select class="input" name="model">${s.models.map((m) => opt(m.id, `${m.label} ($${m.in} / $${m.out} per million tokens)`, st.model)).join('')}</select></label>
        <label class="f">Monthly spend cap (US dollars)<input class="input" name="cap" type="number" min="0" max="1000" step="1" value="${esc(st.monthly_cap_usd)}" data-noi18n></label></div>
        <label class="switch"><input type="checkbox" name="brief_enabled" ${st.brief_enabled ? 'checked' : ''}><span></span><b>Write the daily brief</b></label>
        <label class="f">Daily brief after (Riyadh time)<select class="input" name="brief_hour">${Array.from({ length: 24 }, (_, h) => String(h).padStart(2, '0')).map((h) => opt(h, h + ':00', st.brief_hour)).join('')}</select></label>
        <label class="switch"><input type="checkbox" name="receipts_enabled" ${st.receipts_enabled !== false ? 'checked' : ''}><span></span><b>Read receipts and supplier invoices (accounts)</b></label>
        <label class="switch"><input type="checkbox" name="email_enabled" ${st.email_enabled !== false ? 'checked' : ''}><span></span><b>Email helper: summary and draft reply (everyone with email)</b></label>
        <label class="switch"><input type="checkbox" name="assistant_enabled" ${st.assistant_enabled !== false ? 'checked' : ''}><span></span><b>Ask the ERP assistant (administrator and CFO)</b></label>
        <div class="row"><button class="btn primary">Save</button></div></div></form></div>
    <div class="card"><div class="card-h"><h3>This month</h3><span class="badge" data-noi18n>${esc(s.month)}</span></div><div class="card-b stack">
      <div><b data-noi18n dir="ltr">${aiUsd(s.spent_micro)}</b> <span class="muted">of</span> <b data-noi18n dir="ltr">${aiUsd(s.cap_micro)}</b></div>
      <div class="meter"><span style="width:${used}%"></span></div>
      <div class="muted small">When the cap is reached, AI stops until next month or until the cap is raised, and you get a notification.</div>
      <div class="tbl-wrap"><table class="t"><thead><tr><th>Feature</th><th>Calls</th><th>Failed</th><th>Cost</th></tr></thead><tbody>
        ${s.by_feature.map((f) => `<tr><td>${esc(featureName[f.feature] || f.feature)}</td><td>${f.calls}</td><td>${f.failed}</td><td data-noi18n>${aiUsd(f.cost_micro)}</td></tr>`).join('') || '<tr><td colspan="4" class="empty">Nothing yet</td></tr>'}</tbody></table></div></div></div>
    <div class="card"><div class="card-h"><h3>Last calls</h3></div><div class="tbl-wrap"><table class="t"><thead><tr><th>When</th><th>Feature</th><th>By</th><th>Tokens in / out</th><th>Cost</th><th>Status</th></tr></thead><tbody>
      ${s.recent.map((r) => `<tr><td data-noi18n>${fmtTime(r.at)}</td><td>${esc(featureName[r.feature] || r.feature)}</td><td>${r.name ? `<span data-noi18n>${esc(r.name)}</span>` : 'Scheduled'}</td><td data-noi18n>${r.input_tokens} / ${r.output_tokens}</td><td data-noi18n>${aiUsd(r.cost_micro)}</td><td>${r.status === 'OK' ? '<span class="badge b-DONE">OK</span>' : `<span class="badge b-REJECTED">Failed</span> <span class="small muted" data-noi18n>${esc(r.error || '')}</span>`}</td></tr>`).join('') || '<tr><td colspan="6" class="empty">Nothing yet</td></tr>'}</tbody></table></div></div></div>`;
  const f = $('#aiset', main);
  f.onsubmit = (e) => { e.preventDefault(); busy($('button.primary', f), async () => {
    await api('PUT', '/api/ai', { enabled: f.enabled.checked, model: f.model.value, monthly_cap_usd: f.cap.value, brief_enabled: f.brief_enabled.checked, brief_hour: f.brief_hour.value,
      receipts_enabled: f.receipts_enabled.checked, email_enabled: f.email_enabled.checked, assistant_enabled: f.assistant_enabled.checked });
    aiAvailCache = null;
    toast('Saved'); router(); }); };
}

// ───────────────────────── shared AI helpers for other screens ─────────────────────────
// Which AI buttons to show this person (the server checks again on every call).
let aiAvailCache = null;
async function aiAvail() {
  if (!aiAvailCache) aiAvailCache = GET('/api/ai/available').catch(() => ({}));
  return aiAvailCache;
}
// Ask for a photo or a PDF. Photos are made smaller first; resolves to { data, photo } or null if nothing was chosen.
function aiPickFile() {
  return new Promise((resolve, reject) => {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = 'image/*,application/pdf';
    inp.addEventListener('cancel', () => resolve(null));
    inp.onchange = async () => {
      const f = inp.files?.[0];
      if (!f) return resolve(null);
      try {
        if (f.type === 'application/pdf') {
          if (f.size > 3e6) throw new Error(tr('The file is too large (at most 3 MB)'));
          const data = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(f); });
          resolve({ data, photo: null });
        } else { const data = await shrinkPhoto(f); resolve({ data, photo: data }); }
      } catch (e) { reject(e); }
    };
    inp.click();
  });
}
const aiDoubts = (list) => (list || []).length ? `<ul class="brief-list warn">${list.map((d) => `<li data-noi18n>${esc(d)}</li>`).join('')}</ul>` : '';
