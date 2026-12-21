// The Dialed In card inside Claude (v21.17). It draws the `card` that draft_session, post_draft and update_session
// return in structuredContent: a draft you can rate and change right on the card, then Post; or a posted session with
// Open in Dialed In. The flavor shape is the app's own (FlavorShape, src/js/01-flavor-shape.js, put in by build.mjs).
// Changes go back through draft_session (a new draft), so what posts is always what the card shows.
import { App, applyDocumentTheme, applyHostStyleVariables, applyHostFonts } from '@modelcontextprotocol/ext-apps/app-with-deps';

/* global FlavorShape */
const app = new App({ name: 'Dialed In', version: '1.1.0' }, { availableDisplayModes: ['inline', 'fullscreen'] }, { autoResize: true });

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
const sizeUp = () => { try { app.sendSizeChanged({ height: Math.ceil(document.documentElement.getBoundingClientRect().height) }); } catch (e) {} };

const root = document.getElementById('root');
let card = null, edit = false, form = null, busy = '', error = '', spin = null;

// ---- the app's own colors (53-new-look.js: NL_PAL c t k n l, NL_CHIP) and how it picks a session's family
const PAL = {
  dark: { app: ['#141915', '#EEEAE2', '#8DB791', '#EEEAE2', '#959287'], nutty: ['#221913', '#E9DCCD', '#CFA383', '#EED8BF', '#B39A85'], fruity: ['#2E1719', '#EEDDD8', '#DC948A', '#F4CFC6', '#BC968F'], floral: ['#24141F', '#E8CEE0', '#CE8CBB', '#EDC5E1', '#B08CA5'], sweet: ['#241F14', '#EAE0CD', '#D2BA89', '#EFE0C3', '#B2A58A'], spice: ['#251913', '#EBD6CC', '#D6A085', '#F1D1C0', '#B49788'], earthy: ['#201C18', '#E2DBD5', '#BEAC9D', '#E3D8CF', '#A79D95'], fermented: ['#201523', '#E1CFE7', '#BD8ECD', '#E2C6EC', '#A78DAF'], vegetal: ['#1A2016', '#DCE3D2', '#A9C08F', '#D7E5C6', '#9DA690'], herbal: ['#15201D', '#D3E2DD', '#8EC2B3', '#CBE6DD', '#93A9A2'] },
  light: { app: ['#FCF9F3', '#1E2420', '#4E6B52', '#1E2420', '#6E6A61'], nutty: ['#EDE0CF', '#3E2B1F', '#8A5A3B', '#5E3519', '#735846'], fruity: ['#F3DCD5', '#45231E', '#9C4A3F', '#7E2A22', '#85564E'], floral: ['#EDCFE4', '#3C2033', '#70335E', '#591C47', '#6B4860'], sweet: ['#EEE3CD', '#3D331F', '#745D2F', '#5D4619', '#6D6046'], spice: ['#F0D8CC', '#3F281D', '#77452C', '#602E15', '#6F5244'], earthy: ['#E5DDD6', '#352D27', '#615142', '#4A3A2B', '#625950'], fermented: ['#E5D0EC', '#34213B', '#60346F', '#491E58', '#62496A'], vegetal: ['#DFE7D3', '#2C3324', '#4F6638', '#344A20', '#5A6250'], herbal: ['#D3E6E0', '#213430', '#326A5C', '#1F4B40', '#4D625C'] }
};
const CHIP = { fruity: ['#FBE9E4', '#9A3E33'], floral: ['#F5E8F2', '#7E4A74'], sweet: ['#F8EDCF', '#765510'], nutty: ['#F1E5D7', '#6E4A33'], spice: ['#F6E2D3', '#8A4C24'], earthy: ['#ECE6E0', '#5A4A3E'], fermented: ['#EEE3F0', '#6A4A75'], off: ['#E6ECE9', '#4A5A52'], vegetal: ['#E8EFDD', '#4A6131'], herbal: ['#DDEFEA', '#2F6556'], app: ['#E9EEE6', '#4E6B52'] };
const FAM = { 'Fruity': 'fruity', 'Floral': 'floral', 'Sweet': 'sweet', 'Nutty & cocoa': 'nutty', 'Nutty & toasty': 'nutty', 'Spice': 'spice', 'Spice & wood': 'spice', 'Roasted & earthy': 'earthy', 'Earthy & smoky': 'earthy', 'Fermented': 'fermented', 'Vegetal': 'vegetal', 'Herbal': 'herbal', 'Tastes off': 'off' };
const dark = () => document.documentElement.dataset.theme === 'dark';
const hexMix = (a, b, t) => '#' + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('');
// strengths add up per family, "tastes off" never wins, a tie goes to the earliest note (lookFamily in the app)
function familyOf(notes) {
  const sum = new Map(), first = new Map();
  (notes || []).forEach((n, i) => { const f = FAM[n.family]; if (!f || f === 'off') return; sum.set(f, (sum.get(f) || 0) + (n.strength || 2)); if (!first.has(f)) first.set(f, i); });
  let best = 'app', bs = -1, bi = 1e9;
  sum.forEach((v, f) => { if (v > bs || (v === bs && first.get(f) < bi)) { best = f; bs = v; bi = first.get(f); } });
  return best;
}
function pal(fam) { const P = PAL[dark() ? 'dark' : 'light']; const p = P[fam] || P.app; return { c: p[0], t: p[1], k: p[2], n: p[3], l: p[4] }; }
function chipColors(f) { if (dark()) { const p = pal(f === 'off' ? 'earthy' : f); return [hexMix(p.c, '#ffffff', 0.08), p.n]; } return CHIP[f] || CHIP.app; }
// the shape's colors in a box of the session's color (nlShapeTheme(fam, 'box') in the app)
function shapeTheme(fam) {
  const p = pal(fam), s = p.n.slice(1), rgb = [0, 2, 4].map(i => parseInt(s.slice(i, i + 2), 16)).join(',');
  const box = fam === 'app' ? p.c : dark() ? hexMix(p.c, '#ffffff', 0.03) : hexMix(p.c, '#ffffff', 0.88);
  return { line: `rgba(${rgb},0.22)`, muted: p.l, ink: p.t, surface: box, dark: dark() };
}

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const who = a => ({ everyone: 'Everyone', friends: 'Friends', only_me: 'Only you' })[a] || a || '';
const fmtNum = n => (Math.round(Number(n) * 10) / 10).toString();
const word = (label, fallback) => { const m = /^([^(]+?)\s*\(([^)]+)\)\s*$/.exec(String(label || '')); return m ? { w: m[1].toLowerCase(), u: m[2] } : { w: fallback, u: '' }; };
const SLIDERS = [['acidity', 'Acidity'], ['sweetness', 'Sweetness'], ['body', 'Body'], ['finish', 'Finish'], ['bitterness', 'Bitterness'], ['balance', 'Clarity']];
const TEA_NAMES = { acidity: 'Astringency' };
const unitOf = c => c.time_unit === 'h' ? 'h' : c.time_unit === 'm' ? 'min' : 's';

// ---- drawing
function tilesHtml(c) {
  const t = [], L = c.labels || {}, d = word(L.dose, 'dose'), y = word(L.yield, 'water'), tm = word(L.time, 'time');
  if (c.grind) t.push([esc(c.grind), 'grind']);
  if (c.dose_g) t.push([`${fmtNum(c.dose_g)}<small>${esc(d.u || 'g')}</small>`, esc(d.w)]);
  if (c.yield_g) t.push([`${fmtNum(c.yield_g)}<small>${esc(y.u || 'g')}</small>`, `${esc(y.w)}${c.ratio ? ` · ${esc(String(c.ratio).replace(/\.0$/, ''))}` : ''}`]);
  if (c.time) t.push([`${fmtNum(c.time)}<small>${unitOf(c)}</small>`, esc(tm.w.replace(/^total /, ''))]);
  if (c.temp_c && t.length < 4) t.push([`${fmtNum(c.temp_c)}<small>°C</small>`, 'water temp']);
  return t.length ? `<div class="tiles">${t.slice(0, 4).map(([v, l]) => `<div class="tile"><b>${v}</b><span>${l}</span></div>`).join('')}</div>` : '';
}
function starsHtml(r, tappable) {
  const w = (Math.max(0, Math.min(5, r || 0)) / 5 * 100).toFixed(0);
  const stars = `<span class="stars${tappable ? ' tap' : ''}" ${tappable ? 'id="stars" role="slider" aria-label="Rating" aria-valuemin="0" aria-valuemax="5" aria-valuenow="' + (r || 0) + '" tabindex="0"' : ''}><span class="bg">★★★★★</span><span class="fg" style="width:${w}%">★★★★★</span></span>`;
  if (!r) return `${tappable ? stars : ''}<span class="norate">${tappable ? 'Tap a star to rate' : 'No rating yet'}</span>`;
  return `${stars}<span class="rv">${fmtNum(r)}</span>`;
}
function chipsHtml(notes, editing) {
  if (!notes.length && !editing) return '';
  return `<div class="chips">${notes.map((n, i) => { const f = FAM[n.family] || 'app', [bg, fg] = chipColors(f);
    return `<span class="chip${editing ? ' ed' : ''}" data-i="${i}" style="background:${bg};color:${fg}"${editing ? ' role="button" tabindex="0" aria-label="' + esc(n.name) + ', strength ' + (n.strength || 2) + ' of 3. Tap to change."' : ''}>${esc(n.name)}<span class="str" aria-hidden="true">${[1, 2, 3].map(k => `<i class="${k <= (n.strength || 2) ? 'on' : ''}"></i>`).join('')}</span>${editing ? `<button class="x" data-x="${i}" aria-label="Remove ${esc(n.name)}">×</button>` : ''}</span>`; }).join('')}${editing ? '<span class="addnote"><input id="noteIn" placeholder="Add a note" maxlength="30" enterkeyhint="done"><button id="noteAdd" class="mini">Add</button></span>' : ''}</div>`;
}
const seenText = c => c.who_sees === 'only_me' ? 'Only you' : `${who(c.who_sees)}${c.notes_seen_by === c.photo_seen_by ? ` · notes and photo: ${who(c.notes_seen_by)}` : ` · notes: ${who(c.notes_seen_by)} · photo: ${who(c.photo_seen_by)}`}`;
const EYE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';

function render() {
  if (!card) return;
  const c = edit ? form : card, fam = familyOf(c.flavor_notes), p = pal(fam);
  const method = [c.method, c.kind, c.brewer].filter(Boolean).join(' · ');
  const subBits = [c.coffee.roaster, c.coffee.owner ? `${c.coffee.owner}'s` : ''].filter(Boolean).map(esc).join(' · ');
  const state = card.state === 'draft' ? `<span class="state">${edit ? 'Changing the draft' : 'Draft · not posted'}</span>` : `<span class="state ok">${card.state === 'updated' ? 'Updated' : 'Posted'} ✓</span>`;
  const set = (c.shape && c.shape.set) || [];
  const showShape = edit || set.length > 0;
  const media = c.photo && c.photo.url && !edit ? `<div class="photo"><img src="${esc(c.photo.url)}" alt="Photo of the cup"></div>`
    : showShape ? `<div class="shapebox" style="background:${shapeTheme(fam).surface}"><canvas id="shape" aria-label="Flavor shape"></canvas></div>` : '';
  let body;
  if (!edit) {
    body = `${media}${tilesHtml(c)}
      <div class="rate">${starsHtml(c.rating, card.state === 'draft')}</div>
      ${chipsHtml(c.flavor_notes || [], false)}${c.notes ? `<div class="notes">“${esc(c.notes)}”</div>` : ''}
      <div class="who">${EYE}${esc(seenText(c))}</div>
      <div class="err" id="err">${esc(error)}</div>
      ${card.state === 'draft'
        ? `<div class="actions"><button class="primary" id="post" ${busy ? 'disabled' : ''}>${busy === 'post' ? 'Posting…' : busy === 'save' ? 'Saving…' : 'Post'}</button><button class="secondary" id="edit" ${busy ? 'disabled' : ''}>Edit</button></div>`
        : `<div class="actions"><button class="primary" id="open">Open in Dialed In</button></div>`}`;
  } else {
    const L = c.labels || {}, d = word(L.dose, 'dose'), y = word(L.yield, 'water'), tm = word(L.time, 'time'), F = c.fields || {};
    const num = (id, label, v, unit, step) => `<label class="tile in"><input id="${id}" type="number" inputmode="decimal" step="${step || 'any'}" min="0" value="${v === undefined || v === null || v === '' || v === 0 ? '' : esc(v)}" placeholder="–"><span>${esc(label)}${unit ? ` (${esc(unit)})` : ''}</span></label>`;
    const recipe = [F.grind !== false ? `<label class="tile in"><input id="f_grind" type="text" value="${esc(c.grind || '')}" placeholder="–" maxlength="24" autocomplete="off"><span>grind</span></label>` : '',
      F.dose !== false ? num('f_dose', d.w, c.dose_g, d.u || 'g', '0.1') : '', F.yield !== false ? num('f_yield', y.w, c.yield_g, y.u || 'g', '0.1') : '',
      F.time !== false ? num('f_time', tm.w.replace(/^total /, ''), c.time, unitOf(c), unitOf(c) === 's' ? '1' : '0.1') : '', F.temp ? num('f_temp', 'water', c.temp_c, '°C', '1') : ''].filter(Boolean).join('');
    const names = c.coffee.kind === 'tea' ? TEA_NAMES : {};
    const sliders = SLIDERS.map(([k, label]) => { const on = set.includes(k), v = c.shape.values[k];
      return `<div class="sl${on ? '' : ' off'}"><span class="sk">${names[k] || label}</span><input type="range" min="1" max="10" step="0.5" value="${v}" data-k="${k}" aria-label="${names[k] || label}"><span class="sv">${on ? fmtNum(v) : '–'}</span></div>`; }).join('');
    const segs = [['everyone', 'Everyone'], ['friends', 'Friends'], ['only_me', 'Only me']].map(([v, l]) => `<button class="seg${c.who_sees === v ? ' on' : ''}" data-who="${v}" aria-pressed="${c.who_sees === v}">${l}</button>`).join('');
    body = `${recipe ? `<div class="lab">Recipe</div><div class="tiles ed">${recipe}</div>` : ''}
      <div class="lab">Rating</div><div class="rate big">${starsHtml(c.rating, true)}</div>
      <div class="lab">Taste</div>${media}<div class="sliders">${sliders}</div>
      <div class="lab">Flavor notes</div>${chipsHtml(c.flavor_notes || [], true)}
      <div class="lab">Notes</div><textarea id="f_notes" rows="3" maxlength="2000" placeholder="How was it?">${esc(c.notes || '')}</textarea>
      <div class="lab">Who sees it</div><div class="segs" role="group" aria-label="Who sees it">${segs}</div>
      <div class="err" id="err">${esc(error)}</div>
      <div class="actions"><button class="primary" id="done" ${busy ? 'disabled' : ''}>${busy === 'save' ? 'Saving…' : 'Done'}</button><button class="secondary" id="cancel" ${busy ? 'disabled' : ''}>Cancel</button></div>`;
  }
  root.innerHTML = `<div class="card" style="--k:${p.k};--kon:${dark() ? '#10140F' : '#FFFFFF'};--pill-bg:${chipColors(fam)[0]};--pill:${chipColors(fam)[1]}">
    <div class="top"><span class="pill">${esc(method)}</span>${state}</div>
    <div class="head"><p class="name">${esc(c.coffee.name)}${c.coffee.is_new ? '<span class="new">New</span>' : ''}</p>${subBits ? `<div class="sub">${subBits}</div>` : ''}</div>
    ${body}
  </div>`;
  wire();
  mountShape(fam);
  sizeUp();
}

// the app's own turning shape (the Session screen's look: no box lines, the soft disc under it, a finger turns it)
function mountShape(fam) {
  if (spin && spin.destroy) spin.destroy();
  spin = null;
  const cv = document.getElementById('shape');
  if (!cv || typeof FlavorShape === 'undefined' || !FlavorShape.spin) return;
  const c = edit ? form : card, th = shapeTheme(fam), now = () => (edit ? form : card) || c;
  spin = FlavorShape.spin(cv, { id: `claude-${(card && (card.draft_id || card.session_id)) || 'x'}`, values: () => now().shape.values, isSet: k => (now().shape.set || []).includes(k),
    names: c.coffee.kind === 'tea' ? 'tea' : null, theme: () => th, labels: false, lines: false, interactive: true, fit: true, zoom: 1, fps: 0, speed: 0.45, ring: 'disc', cy: 0.55, padB: 6 });
}

function wire() {
  const $ = id => document.getElementById(id);
  const stars = $('stars');
  if (stars) {
    const pick = e => { const r = stars.getBoundingClientRect(), x = (e.clientX - r.left) / r.width; return Math.max(0.5, Math.min(5, Math.ceil(x * 10) / 2)); };
    stars.onclick = e => { const v = pick(e); if (edit) { form.rating = v; render(); } else save({ rating: v }); };
    stars.onkeydown = e => { const cur = (edit ? form : card).rating || 0; const v = e.key === 'ArrowRight' ? Math.min(5, cur + 0.5) : e.key === 'ArrowLeft' ? Math.max(0.5, cur - 0.5) : null; if (v === null) return; e.preventDefault(); if (edit) { form.rating = v; render(); } else save({ rating: v }); };
  }
  if ($('post')) $('post').onclick = post;
  if ($('edit')) $('edit').onclick = startEdit;
  if ($('open')) $('open').onclick = () => app.openLink({ url: card.link }).catch(() => {});
  if (!edit) return;
  if ($('cancel')) $('cancel').onclick = () => { edit = false; form = null; error = ''; render(); full(false); };
  if ($('done')) $('done').onclick = finishEdit;
  const keep = (id, f) => { const el = $(id); if (el) el.oninput = () => f(el.value); };
  keep('f_grind', v => { form.grind = v.trim(); });
  keep('f_dose', v => { form.dose_g = v === '' ? 0 : Number(v); });
  keep('f_yield', v => { form.yield_g = v === '' ? 0 : Number(v); });
  keep('f_time', v => { form.time = v === '' ? 0 : Number(v); });
  keep('f_temp', v => { form.temp_c = v === '' ? 0 : Number(v); });
  keep('f_notes', v => { form.notes = v; });
  document.querySelectorAll('.sliders input[type=range]').forEach(el => {
    el.oninput = () => { const k = el.dataset.k; form.shape.values[k] = Number(el.value); if (!form.shape.set.includes(k)) form.shape.set.push(k);
      const row = el.closest('.sl'); row.classList.remove('off'); row.querySelector('.sv').textContent = fmtNum(el.value); if (spin && spin.redraw) spin.redraw(); };
  });
  document.querySelectorAll('.seg').forEach(b => { b.onclick = () => { form.who_sees = b.dataset.who; render(); }; });
  document.querySelectorAll('.chip.ed').forEach(ch => {
    ch.onclick = e => { if (e.target.closest('.x')) return; const n = form.flavor_notes[Number(ch.dataset.i)]; n.strength = (n.strength || 2) % 3 + 1; render(); };
  });
  document.querySelectorAll('.chip .x').forEach(x => { x.onclick = () => { form.flavor_notes.splice(Number(x.dataset.x), 1); render(); }; });
  const addNote = () => { const el = $('noteIn'), v = el && el.value.trim(); if (!v) return; if (!form.flavor_notes.some(n => n.name.toLowerCase() === v.toLowerCase())) form.flavor_notes.push({ name: v, strength: 2, family: '' }); render(); const again = $('noteIn'); if (again) again.focus(); };
  if ($('noteAdd')) $('noteAdd').onclick = addNote;
  if ($('noteIn')) $('noteIn').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); addNote(); } };
}

// changing the draft gets the whole screen where Claude allows it (a tall card is cut off inline on a phone)
function full(on) {
  const ctx = app.getHostContext() || {}, modes = ctx.availableDisplayModes || [];
  if (!modes.includes('fullscreen')) return;
  app.requestDisplayMode({ mode: on ? 'fullscreen' : 'inline' }).catch(() => {});
}
function startEdit() {
  form = JSON.parse(JSON.stringify(card));
  form.shape = form.shape || { values: { acidity: 5, sweetness: 5, body: 5, finish: 5, bitterness: 5, balance: 5 }, set: [] };
  form.flavor_notes = form.flavor_notes || [];
  edit = true; error = ''; render(); full(true);
}
// what changed, as draft_session's arguments
function changes() {
  const a = card, b = form, ch = {}, mult = unitOf(a) === 'h' ? 3600 : unitOf(a) === 'min' ? 60 : 1;
  if ((b.grind || '') !== (a.grind || '')) ch.grind = b.grind || '';
  if ((b.dose_g || 0) !== (a.dose_g || 0)) ch.dose_g = b.dose_g || 0;
  if ((b.yield_g || 0) !== (a.yield_g || 0)) ch.yield_g = b.yield_g || 0;
  if ((b.time || 0) !== (a.time || 0)) ch.time_s = Math.round((b.time || 0) * mult);
  if ((b.temp_c || 0) !== (a.temp_c || 0) && b.temp_c) ch.temp_c = b.temp_c;
  if ((b.rating || 0) !== (a.rating || 0)) ch.rating = b.rating || 0;
  if ((b.notes || '') !== (a.notes || '')) ch.notes = b.notes || '';
  if (b.who_sees !== a.who_sees) ch.who_sees = b.who_sees;
  const taste = {};
  (b.shape.set || []).forEach(k => { const was = a.shape && (a.shape.set || []).includes(k) ? a.shape.values[k] : null; if (was !== b.shape.values[k]) taste[k === 'balance' ? 'clarity' : k] = b.shape.values[k]; });
  if (Object.keys(taste).length) ch.taste = taste;
  const fa = JSON.stringify((a.flavor_notes || []).map(n => [n.name, n.strength || 2])), fb = JSON.stringify((b.flavor_notes || []).map(n => [n.name, n.strength || 2]));
  if (fa !== fb) ch.flavor_notes = b.flavor_notes.map(n => ({ name: n.name, strength: n.strength || 2 }));
  return ch;
}
async function finishEdit() {
  const ch = changes();
  if (!Object.keys(ch).length) { edit = false; form = null; render(); full(false); return; }
  const ok = await save(ch, true);
  if (ok) full(false);
}
const brief = c => [`${c.method}${c.kind ? ` (${c.kind})` : ''} on ${c.coffee.name}`, c.rating ? `${c.rating}★` : 'no rating yet', c.grind ? `grind ${c.grind}` : '', c.dose_g && c.yield_g ? `${c.dose_g} g → ${c.yield_g} g` : '', c.time ? `${c.time} ${unitOf(c)}` : ''].filter(Boolean).join(', ');
// a change on the card makes a new draft (so a yes in the chat posts what the card shows)
async function save(ch, leaveEdit) {
  if (!card || busy) return false;
  busy = 'save'; error = ''; render();
  try {
    const r = await app.callServerTool({ name: 'draft_session', arguments: { draft_id: card.draft_id, ...ch } });
    const sc = r && r.structuredContent;
    if (r.isError || !sc || !sc.card) throw new Error((r.content && r.content[0] && r.content[0].text) || 'That change didn’t go through.');
    card = sc.card; busy = '';
    if (leaveEdit) { edit = false; form = null; }
    render();
    app.updateModelContext({ content: [{ type: 'text', text: `They changed the draft on the card. The newest draft is ${card.draft_id} (${brief(card)}); the earlier draft id won't post. If they say post, post ${card.draft_id}.` }] }).catch(() => {});
    return true;
  } catch (e) { busy = ''; error = String(e && e.message || e).slice(0, 200); render(); return false; }
}
async function post() {
  if (!card || busy) return;
  busy = 'post'; error = ''; render();
  try {
    const r = await app.callServerTool({ name: 'post_draft', arguments: { draft_id: card.draft_id } });
    const sc = r && r.structuredContent;
    if (r.isError || !sc || !sc.card) throw new Error((r.content && r.content[0] && r.content[0].text) || 'It didn’t post.');
    const was = card.draft_id;
    card = sc.card; busy = ''; render();
    beacon('posted');
    app.updateModelContext({ content: [{ type: 'text', text: `They tapped Post on the card: draft ${was} is posted to Dialed In as session ${sc.session_id}. Don't post it again.` }] }).catch(() => {});
  } catch (e) { busy = ''; error = String(e && e.message || e).slice(0, 200); render(); }
}

function applyContext(ctx) {
  if (!ctx) return;
  const was = document.documentElement.dataset.theme;
  if (ctx.theme) { applyDocumentTheme(ctx.theme); document.documentElement.dataset.theme = ctx.theme; }
  if (ctx.styles && ctx.styles.variables) applyHostStyleVariables(ctx.styles.variables);
  if (ctx.styles && ctx.styles.css && ctx.styles.css.fonts) applyHostFonts(ctx.styles.css.fonts);
  const s = ctx.safeAreaInsets, d = document.body.style;
  if (s) { d.setProperty('--safe-t', `${s.top || 0}px`); d.setProperty('--safe-r', `${s.right || 0}px`); d.setProperty('--safe-b', `${s.bottom || 0}px`); d.setProperty('--safe-l', `${s.left || 0}px`); }
  if (ctx.displayMode) document.body.classList.toggle('fs', ctx.displayMode === 'fullscreen');
  if (card && was !== document.documentElement.dataset.theme) render();
}

app.ontoolresult = r => {
  const sc = r && r.structuredContent;
  beacon('result', { e: sc && sc.card ? sc.card.state : 'nocard' });
  if (sc && sc.card) {
    card = sc.card; edit = false; form = null; error = ''; render();
    beacon('drawn', { gl: document.getElementById('shape') ? 'shape' : 'none' });
    setTimeout(() => { sizeUp(); beacon('later'); }, 2000);
  } else if (r && r.isError) root.innerHTML = `<div class="card"><div class="err">${esc((r.content && r.content[0] && r.content[0].text) || 'Something went wrong.')}</div></div>`;
};
app.onhostcontextchanged = applyContext;
if (!document.documentElement.dataset.theme) document.documentElement.dataset.theme = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
(async () => {
  await app.connect();
  const ctx = app.getHostContext() || {}, hv = app.getHostVersion() || {}, cd = ctx.containerDimensions || {};
  applyContext(ctx);
  beacon('connected', { p: String(ctx.platform || ''), m: String(ctx.displayMode || ''), t: String(ctx.theme || ''), cw: String(cd.width || cd.maxWidth || ''), ch: String(cd.height || cd.maxHeight || ''), hn: String(hv.name || ''), hv: String(hv.version || '') });
})().catch(e => beacon('error', { e: 'connect: ' + String((e && e.message) || e).slice(0, 100) }));
