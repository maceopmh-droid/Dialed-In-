// The Dialed In card inside Claude (v21.17). It draws the `card` that draft_session, post_draft and update_session
// return in structuredContent: a draft with Post and Edit, or a posted session with Open in Dialed In. Post calls
// post_draft through Claude (the same draft, so what posts is what was shown) and tells Claude it happened.
import { App, applyDocumentTheme, applyHostStyleVariables, applyHostFonts } from '@modelcontextprotocol/ext-apps/app-with-deps';

const app = new App({ name: 'Dialed In', version: '1.0.0' }, {}, { autoResize: true });

// how far the card gets on the person's screen (the connector logs it; nothing personal: a step name, sizes, the host's
// name). The address is filled in by the connector when it hands Claude this page.
const BEACON = '%%BEACON%%', VID = Math.random().toString(36).slice(2, 8);
function beacon(s, extra) {
  if (!/^https:\/\/|^http:\/\/localhost[:/]/.test(BEACON)) return;
  try {
    const q = new URLSearchParams({ s, v: VID, w: String(innerWidth), h: String(innerHeight), dh: String(Math.round(document.documentElement.scrollHeight)), ...(extra || {}) });
    new Image().src = `${BEACON}?${q}`;
  } catch (e) { /* never in the way */ }
}
beacon('js');
addEventListener('error', e => beacon('error', { e: String((e && e.message) || e).slice(0, 120) }));
addEventListener('unhandledrejection', e => beacon('error', { e: String((e && e.reason && e.reason.message) || (e && e.reason) || '').slice(0, 120) }));
// tell the host the card's height after every draw (autoResize does too; this is in case a host misses it)
const sizeUp = () => { try { app.sendSizeChanged({ height: Math.ceil(document.documentElement.getBoundingClientRect().height) }); } catch (e) {} };
const root = document.getElementById('root');
let card = null, busy = false, error = '';

const FAM = { 'Fruity': 'fruity', 'Floral': 'floral', 'Sweet': 'sweet', 'Nutty & cocoa': 'nutty', 'Spice': 'spice', 'Roasted & earthy': 'roasted', 'Fermented': 'fermented', 'Tastes off': 'off' };
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const who = a => ({ everyone: 'Everyone', friends: 'Friends', only_me: 'Only you' })[a] || a || '';
const fmtNum = n => (Math.round(Number(n) * 10) / 10).toString();

// the session's color: its first note that isn't "tastes off" (off notes never color a card)
function familyOf(c) {
  const n = (c.flavor_notes || []).find(x => x.family && x.family !== 'Tastes off');
  return n ? FAM[n.family] || 'none' : 'none';
}

// the flavor shape, seen from above: one point per slider that was set
function shape(taste, fam) {
  const keys = ['acidity', 'sweetness', 'body', 'finish', 'bitterness', 'clarity'];
  if (!taste || !Object.keys(taste).length) return '';
  const pts = keys.map((k, i) => {
    const v = taste[k] != null ? Number(taste[k]) : 5, a = -Math.PI / 2 + i * Math.PI / 3, r = 6 + 24 * Math.max(1, Math.min(10, v)) / 10;
    return `${(32 + r * Math.cos(a)).toFixed(1)},${(32 + r * Math.sin(a)).toFixed(1)}`;
  }).join(' ');
  const ring = keys.map((k, i) => { const a = -Math.PI / 2 + i * Math.PI / 3; return `${(32 + 30 * Math.cos(a)).toFixed(1)},${(32 + 30 * Math.sin(a)).toFixed(1)}`; }).join(' ');
  return `<svg class="shape fam-${fam}" viewBox="0 0 64 64" aria-hidden="true"><polygon points="${ring}" fill="none" stroke="var(--color-border-tertiary, rgba(31,30,29,.15))" stroke-width="1"/>` +
    `<polygon points="${pts}" fill="var(--fam-bg)" stroke="var(--fam)" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
}

// the app's own words for each number ("Pull (g)" → pull, g), so the card reads like the Log
const word = (label, fallback) => { const m = /^([^(]+?)\s*\(([^)]+)\)\s*$/.exec(String(label || '')); return m ? { w: m[1].toLowerCase(), u: m[2] } : { w: fallback, u: '' }; };
function tiles(c) {
  const t = [], L = c.labels || {};
  const d = word(L.dose, 'dose'), y = word(L.yield, 'water'), tm = word(L.time, 'time');
  const unit = c.time_unit === 'h' ? 'h' : c.time_unit === 'm' ? 'min' : 's';
  if (c.grind) t.push([esc(c.grind), 'grind']);
  if (c.dose_g) t.push([`${fmtNum(c.dose_g)}<small>${esc(d.u || 'g')}</small>`, esc(d.w)]);
  if (c.yield_g) t.push([`${fmtNum(c.yield_g)}<small>${esc(y.u || 'g')}</small>`, `${esc(y.w)}${c.ratio ? ` · ${esc(String(c.ratio).replace(/\.0$/, ''))}` : ''}`]);
  if (c.time) t.push([`${fmtNum(c.time)}<small>${unit}</small>`, esc(tm.w.replace(/^total /, ''))]);
  if (c.temp_c && t.length < 4) t.push([`${fmtNum(c.temp_c)}<small>°C</small>`, 'water temp']);
  return t.length ? `<div class="tiles">${t.slice(0, 4).map(([v, l]) => `<div class="tile"><b>${v}</b><span>${l}</span></div>`).join('')}</div>` : '';
}

function stars(r) {
  if (!r) return '<span class="norate">No rating yet</span>';
  return `<span class="stars" aria-label="${r} out of 5"><span class="bg">★★★★★</span><span class="fg" style="width:${(Math.max(0, Math.min(5, r)) / 5 * 100).toFixed(0)}%">★★★★★</span></span><span>${fmtNum(r)}</span>`;
}

function render() {
  if (!card) return;
  const c = card, fam = familyOf(c);
  const method = [c.method, c.kind, c.brewer].filter(Boolean).join(' · ');
  const subBits = [c.coffee.roaster, c.coffee.owner ? `${c.coffee.owner}'s` : ''].filter(Boolean).map(esc).join(' · ');
  const state = c.state === 'draft' ? '<span class="state">Draft · not posted</span>'
    : `<span class="state ok">${c.state === 'updated' ? 'Updated' : 'Posted'} ✓</span>`;
  const photo = c.photo && c.photo.url ? `<div class="photo"><img src="${esc(c.photo.url)}" alt="Photo of the cup"></div>` : '';
  const chips = (c.flavor_notes || []).length ? `<div class="chips">${c.flavor_notes.map(n => `<span class="chip fam-${FAM[n.family] || 'none'}">${esc(n.name)}<span class="str" aria-hidden="true">${[1, 2, 3].map(k => `<i class="${k <= (n.strength || 2) ? 'on' : ''}"></i>`).join('')}</span></span>`).join('')}</div>` : '';
  const seen = c.who_sees === 'only_me' ? 'Only you' : `${who(c.who_sees)}${c.notes_seen_by === c.photo_seen_by ? ` · notes and photo: ${who(c.notes_seen_by)}` : ` · notes: ${who(c.notes_seen_by)} · photo: ${who(c.photo_seen_by)}`}`;
  const actions = c.state === 'draft'
    ? `<div class="actions"><button class="primary" id="post" ${busy ? 'disabled' : ''}>${busy ? 'Posting…' : 'Post'}</button><button class="secondary" id="edit" ${busy ? 'disabled' : ''}>Edit</button></div>`
    : `<div class="actions"><button class="primary" id="open">Open in Dialed In</button></div>`;
  root.innerHTML = `<div class="card fam-${fam}">
    <div class="top"><span class="pill">${esc(method)}</span>${state}</div>
    <div class="head"><div class="t"><p class="name">${esc(c.coffee.name)}${c.coffee.is_new ? '<span class="new">New</span>' : ''}</p>${subBits ? `<div class="sub">${subBits}</div>` : ''}</div>${photo ? '' : shape(c.taste, fam)}</div>
    ${photo}${tiles(c)}
    <div class="rate">${stars(c.rating)}</div>
    ${chips}${c.notes ? `<div class="notes">“${esc(c.notes)}”</div>` : ''}
    <div class="who"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>${esc(seen)}</div>
    <div class="err" id="err">${esc(error)}</div>
    ${actions}
  </div>`;
  const $ = id => document.getElementById(id);
  if ($('post')) $('post').onclick = post;
  if ($('edit')) $('edit').onclick = () => app.sendMessage({ role: 'user', content: [{ type: 'text', text: 'I want to change something in this draft before posting.' }] }).catch(() => {});
  if ($('open')) $('open').onclick = () => app.openLink({ url: c.link }).catch(() => {});
}

async function post() {
  if (!card || busy) return;
  busy = true; error = ''; render();
  try {
    const r = await app.callServerTool({ name: 'post_draft', arguments: { draft_id: card.draft_id } });
    const sc = r && r.structuredContent;
    if (r.isError || !sc || !sc.card) throw new Error((r.content && r.content[0] && r.content[0].text) || 'It didn’t post.');
    card = sc.card; busy = false; render();
    app.updateModelContext({ content: [{ type: 'text', text: `They tapped Post on the card: draft ${sc.card.draft_id || ''} is posted to Dialed In as session ${sc.session_id}. Don't post it again.` }] }).catch(() => {});
  } catch (e) {
    busy = false; error = String(e && e.message || e).slice(0, 200); render();
  }
}

function applyContext(ctx) {
  if (!ctx) return;
  if (ctx.theme) { applyDocumentTheme(ctx.theme); document.documentElement.dataset.theme = ctx.theme; }
  if (ctx.styles && ctx.styles.variables) applyHostStyleVariables(ctx.styles.variables);
  if (ctx.styles && ctx.styles.css && ctx.styles.css.fonts) applyHostFonts(ctx.styles.css.fonts);
  const s = ctx.safeAreaInsets, d = document.body.style;
  if (s) { d.setProperty('--safe-t', `${s.top || 0}px`); d.setProperty('--safe-r', `${s.right || 0}px`); d.setProperty('--safe-b', `${s.bottom || 0}px`); d.setProperty('--safe-l', `${s.left || 0}px`); }
}

app.ontoolresult = r => {
  const sc = r && r.structuredContent;
  beacon('result', { e: sc && sc.card ? sc.card.state : 'nocard' });
  if (sc && sc.card) { card = sc.card; error = ''; render(); sizeUp(); beacon('drawn'); setTimeout(() => { sizeUp(); beacon('later'); }, 2000); }
  else if (r && r.isError) root.innerHTML = `<div class="card"><div class="err">${esc((r.content && r.content[0] && r.content[0].text) || 'Something went wrong.')}</div></div>`;
};
app.onhostcontextchanged = applyContext;
if (!document.documentElement.dataset.theme) document.documentElement.dataset.theme = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
(async () => {
  await app.connect();
  const ctx = app.getHostContext() || {}, hv = app.getHostVersion() || {}, cd = ctx.containerDimensions || {};
  applyContext(ctx);
  beacon('connected', { p: String(ctx.platform || ''), m: String(ctx.displayMode || ''), t: String(ctx.theme || ''), cw: String(cd.width || cd.maxWidth || ''), ch: String(cd.height || cd.maxHeight || ''), hn: String(hv.name || ''), hv: String(hv.version || '') });
})().catch(e => beacon('error', { e: 'connect: ' + String((e && e.message) || e).slice(0, 100) }));
