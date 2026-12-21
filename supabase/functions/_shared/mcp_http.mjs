// The Dialed In connector for Claude (v21.17, Dec 20, 2026; Maceo: "a way for Claude to be able to connect to dialed in to
// log shots and stuff … it posts even with a photo if provided to Claude"). A remote MCP server: Claude (chat, projects,
// Cowork, Claude Code) adds it as a custom connector, the person signs in with their Dialed In account (Supabase's OAuth
// 2.1 server, the consent page is oauth/consent/ on the website), and Claude can then read their coffees and sessions and
// add coffees and sessions for them, the same events the app's Log sends (push_event), so they show up like any other.
//
// This file is the web side only, shared by the Deno function (supabase/functions/mcp), the local stand-in
// (supabase/dev_server.js) and the tests (supabase/test_mcp.js). Everything that touches the database or storage comes in
// `deps`, so the same code runs everywhere:
//   deps.publicUrl  the address Claude uses (…/functions/v1/mcp)
//   deps.authServer the sign-in server (…/auth/v1); deps.site the website (for the photo page and session links)
//   deps.vocab      the app's words (supabase/functions/_shared/vocab.mjs, from tools/connector_vocab.js)
//   deps.rpc(token, fn, args)   a database function as the person the token belongs to (throws { status, message })
//   deps.asUser(uid)            { pull(), push(ev) } as that person, for a photo arriving through its ticket (no token)
//   deps.putPhoto(name, bytes, mime)  store a photo in the "photos" bucket at that name
//   deps.secret     the key tickets are signed with (never leaves the server)
//   deps.drafts     { save(uid, id, data), get(uid, id) → { data, created_at, posted_session } | null, patch(uid, id, obj),
//                     posted(uid, id, sessionId) }: drafts kept by the server (internal.connector_drafts)
//   deps.sign(token, names, seconds)  short-lived links to photos the person may see (null where there's none)
//   deps.card       the in-chat card (an MCP App: supabase/functions/_shared/card.mjs, from tools/card)
//
// Nothing goes to the feed without the person's yes (Maceo, Dec 20: "it should have a pop-up of what the post will look
// like and then a post button and then it goes"): draft_session saves nothing and returns a preview, shown as a card
// where Claude can draw one; post_draft posts exactly that draft, once.
//
// Photos: Claude can't hand a chat attachment to a connector (tool arguments are text). So add_photo gives a one-time
// upload address: Claude's code tool can send the file there with curl, or the person taps the link and picks the photo
// (photo/ on the website). The ticket says whose session and which file, is signed, and runs out after a day.

const PROTOCOLS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const MAX_PHOTO = 10 * 1024 * 1024;
const GIF = Uint8Array.from(atob('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'), c => c.charCodeAt(0));

const json = (status, body, headers = {}) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });
const b64u = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = s => { const t = String(s).replace(/-/g, '+').replace(/_/g, '/'); return Uint8Array.from(atob(t + '='.repeat((4 - t.length % 4) % 4)), c => c.charCodeAt(0)); };
const clip = (s, n) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, n);
const num = (v, lo, hi) => { const n = Number(v); return Number.isFinite(n) && n >= lo && n <= hi ? n : null; };
const lower = s => String(s || '').trim().toLowerCase();
const jwtSub = token => { try { return JSON.parse(new TextDecoder().decode(unb64u(String(token).split('.')[1]))).sub || ''; } catch (e) { return ''; } };

async function hmac(secret, text) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64u(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text)));
}
async function makeTicket(secret, t) { const body = b64u(new TextEncoder().encode(JSON.stringify(t))); return `${body}.${await hmac(secret, body)}`; }
async function readTicket(secret, ticket, nowS) {
  const [body, sig] = String(ticket || '').split('.');
  if (!body || !sig || sig !== await hmac(secret, body)) return { error: 'This photo link isn\'t valid.' };
  let t; try { t = JSON.parse(new TextDecoder().decode(unb64u(body))); } catch (e) { return { error: 'This photo link isn\'t valid.' }; }
  if (!t || !t.u || !(t.s || t.p) || !t.n || !(t.e > nowS)) return { error: 'This photo link has run out. Ask Claude for a new one.' };
  return { t };
}

// ---- the words: methods (with the app's spellings), kinds, notes
function words(vocab) {
  const methods = vocab.methods, all = [...vocab.coffeeMethods, ...vocab.teaMethods];
  const alias = {
    'pour over': 'Pour Over', pourover: 'Pour Over', 'pour-over': 'Pour Over', v60: 'Pour Over', chemex: 'Pour Over', kalita: 'Pour Over', 'kalita wave': 'Pour Over',
    origami: 'Pour Over', 'april brewer': 'Pour Over', filter: 'Pour Over', drip: 'Pour Over', 'aero press': 'Aeropress', aeropress: 'Aeropress', moka: 'Moka Pot',
    'moka pot': 'Moka Pot', 'stovetop': 'Moka Pot', 'french press': 'French Press', 'cafetiere': 'French Press', 'cold brew': 'Cold Brew', 'cold-brew': 'Cold Brew',
    oxo: 'OXO Rapid Brewer', 'rapid brewer': 'OXO Rapid Brewer', phin: 'Phin', 'vietnamese phin': 'Phin', 'vietnamese': 'Phin', instant: 'Instant',
    cafe: 'Café', 'café': 'Café', 'coffee shop': 'Café', 'cafe drink': 'Café', espresso: 'Espresso', shot: 'Espresso', 'gong fu': 'Gongfu', gongfu: 'Gongfu',
    western: 'Western', 'cold steep': 'Cold Steep', simmered: 'Simmered', chai: 'Simmered', matcha: 'Matcha'
  };
  const method = m => { const k = lower(m); return all.find(x => lower(x) === k) || alias[k] || ''; };
  const noteMap = new Map();
  const famMap = new Map();
  vocab.notes.forEach(([n, fam, grp]) => { noteMap.set(lower(n), n); noteMap.set(lower(grp), grp); noteMap.set(lower(fam), fam); [n, grp, fam].forEach(x => famMap.set(lower(x), fam)); });
  return { methods, all, method, note: n => noteMap.get(lower(n)) || '', family: n => famMap.get(lower(n)) || '' };
}

const BREWERS = ['V60', 'Kalita Wave', 'Chemex', 'Origami', 'April', 'Orea', 'Other'];   // the Log's Brewer menu (12-methods-recipes-guide.js)
const brewerOf = x => { const k = lower(x).replace(/\s+brewer$/, ''); if (!k) return ''; return BREWERS.find(b => lower(b) === k) || ({ kalita: 'Kalita Wave', 'hario v60': 'V60', v6: 'V60' })[k] || 'Other'; };
const TASTE = [['acidity', 'acidity'], ['sweetness', 'sweetness'], ['body', 'body'], ['finish', 'finish'], ['bitterness', 'bitterness'], ['clarity', 'balance']];

const INSTRUCTIONS = `Dialed In is the person's coffee (and tea) log, shared with their friends in a feed. Use these tools to log what they brewed or drank, in their own account.
- Nothing goes to their feed without their yes. To log, call draft_session: it saves nothing and returns a preview (shown as a card where Claude can show one). Always also write the draft out in your reply, short (coffee, recipe, rating or "no rating yet", who sees it, photo): the card doesn't show on every device. If there's no rating, ask for one (don't turn words like "awesome" into stars). Call post_draft only after they tap Post or say yes; never in the same turn as their description unless they told you to post it. To change something, call draft_session again with the draft_id and only what changes, and show the new preview.
- Find the coffee with get_my_coffees (match roaster and name loosely: spoken names can come out wrong, like "sun gas" for Sunergos). If it isn't there, put it in the draft as new_coffee; from a photo of the bag, read the roaster, name, origin, variety, process, roast level and roast date.
- Use only what they said or what is clearly on the bag. Never make up numbers. If the method isn't clear, ask. A rating is out of 5, in half steps.
- Taste sliders are 1 to 10, 5 in the middle: acidity (flat to bright), sweetness (dry to syrupy), body (thin to heavy), finish (short to lingering), bitterness (clean to harsh), clarity (muddy to crystal clear). Set only the ones they described. Flavor notes: the wheel's words where they fit (Blueberry, Lemon, Jasmine, Caramel, Milk chocolate, Hazelnut, Sour, Bitter and so on). Vague words ("some fruits") stay in their notes and don't become a flavor note.
- Grind settings belong to one person's grinder: only ever compare a grind with this person's own sessions.
- Who sees it: by default like their last session. The preview says who sees the session, its notes and its photo; change it if they ask.
- Photos: an image in the chat can't be passed to this connector directly. If they shared a photo of the cup or the brew and you can run code with internet access: call start_photo, shrink the image to about 1600 px on the long side if you can, send it to the upload URL with an HTTP PUT (curl --data-binary) and check the answer is {"ok":true}, then pass the photo_id to draft_session so the preview shows it. If you can't, post first, then call add_photo and give them the link to tap. Say which happened. If the image doesn't look like their coffee or brew, ask before using it.
- Times: pass their time zone (like America/Chicago) as timezone when you know it; otherwise times are UTC.
- To fix a session that's already posted, use update_session (it changes the post right away, so only when they ask).`;

const CARD_URI = 'ui://dialed-in/session-card', CARD_MIME = 'text/html;profile=mcp-app';
const CARD_META = { ui: { resourceUri: CARD_URI }, 'ui/resourceUri': CARD_URI };
function toolList(vocab) {
  const tasteProps = Object.fromEntries(TASTE.map(([k]) => [k, { type: 'number', minimum: 1, maximum: 10 }]));
  const notesSchema = { type: 'array', maxItems: 12, items: { anyOf: [{ type: 'string' }, { type: 'object', properties: { name: { type: 'string' }, strength: { type: 'integer', minimum: 1, maximum: 3 } }, required: ['name'] }] },
    description: 'Flavor notes, from the flavor wheel where they fit (strength 1 to 3, default 2). Other words are kept as written.' };
  const tz = { type: 'string', description: 'Their time zone (IANA, like America/Chicago), so times read in their own clock. Default: UTC.' };
  const brewFields = {
    method: { type: 'string', description: `Coffee: ${vocab.coffeeMethods.join(', ')} (V60, Chemex and other drippers are Pour Over; a drink bought at a café is Café). Tea: ${vocab.teaMethods.join(', ')}.` },
    kind: { type: 'string', description: 'Optional kind of the method: Espresso: Ristretto, Lungo, Turbo, Soup, Allongé, Salami; Pour Over, Instant, Phin: Iced; Cold Brew: Immersion, Slow drip; OXO Rapid Brewer: Hot, Cold. For Café, the drink: Latte, Iced latte, Cappuccino, Flat white, Cortado, Americano, Espresso, Mocha, Drip coffee, Cold brew.' },
    grind: { type: 'string', description: 'The grinder setting as the person says it ("12", "3B", "2.5"). Theirs only.' },
    dose_g: { type: 'number', description: 'Coffee (or tea leaf) in grams.' },
    yield_g: { type: 'number', description: 'Espresso: the shot\'s weight in grams. Other methods: water in grams (or ml).' },
    time_s: { type: 'number', description: 'Brew time in seconds (a cold brew\'s steep too: 18 hours = 64800).' },
    temp_c: { type: 'number', description: 'Water temperature in °C, where the method has one.' },
    rating: { type: 'number', minimum: 0, maximum: 5, description: 'Out of 5, in half steps. Ask them if they didn\'t say.' },
    taste: { type: 'object', properties: tasteProps, description: 'Taste sliders, 1 to 10 (5 = middle). Only the ones they described.' },
    flavor_notes: notesSchema,
    notes: { type: 'string', description: 'Their words about the cup, as they said them.' },
    brewer: { type: 'string', description: `Pour Over only, the dripper: ${BREWERS.join(', ')}.` },
    brewed_at: { type: 'string', description: 'When, as an ISO date and time with its UTC offset (2026-12-20T09:30:00-06:00). Default: when it\'s posted.' },
    roast_date: { type: 'string', description: 'Roast date of the bag (YYYY-MM-DD), if they said it.' },
    who_sees: { type: 'string', enum: ['everyone', 'friends', 'only_me'], description: 'Who sees the session. Default: like their last session.' },
    notes_seen_by: { type: 'string', enum: ['everyone', 'friends'] },
    photo_seen_by: { type: 'string', enum: ['everyone', 'friends'] }
  };
  const newCoffee = { type: 'object', description: 'A coffee (or tea) that isn\'t on their shelf yet: it\'s added when the draft is posted.', required: ['name'], properties: {
    kind: { type: 'string', enum: ['coffee', 'tea'] }, roaster: { type: 'string', description: 'Roaster (for tea, the brand).' }, name: { type: 'string', description: 'The coffee\'s name on the bag.' },
    origin: { type: 'string', description: 'Country, and region if given ("Ethiopia, Guji").' }, variety: { type: 'string' }, process: { type: 'string', description: 'Washed, Natural, Honey, Anaerobic…' },
    roast: { type: 'string', description: 'Roast level: Light, Medium-light, Medium, Medium-dark, Dark.' }, roast_date: { type: 'string', description: 'YYYY-MM-DD' },
    tea_type: { type: 'string', description: `For tea: ${vocab.teaTypes.join(', ')}.` } } };
  return [
    { name: 'get_my_coffees', title: 'Get my coffees', description: 'The coffees and teas on the person\'s Dialed In shelf (ones they added, and friends\' coffees they brewed, marked with whose they are), most recently brewed first: the bag\'s details and roast date (with days since roasting), how many sessions, and their last and best-rated recipe on it with stars and ratio. Use it to find the coffee_id for draft_session.',
      inputSchema: { type: 'object', properties: { kind: { type: 'string', enum: ['coffee', 'tea', 'all'] }, limit: { type: 'integer', minimum: 1, maximum: 100 }, timezone: tz } },
      annotations: { readOnlyHint: true, openWorldHint: false } },
    { name: 'get_recent_sessions', title: 'Get recent sessions', description: 'The person\'s own recent sessions (newest first), each with the full recipe (grind, dose → yield with ratio, time, temperature), rating, taste sliders, flavor notes, their written notes, who sees the session, its notes and its photo, and whether it has a photo. Optionally for one coffee or method.',
      inputSchema: { type: 'object', properties: { coffee_id: { type: 'string' }, method: { type: 'string' }, limit: { type: 'integer', minimum: 1, maximum: 50 }, timezone: tz } },
      annotations: { readOnlyHint: true, openWorldHint: false } },
    { name: 'draft_session', title: 'Draft a session', description: 'Make a draft of a brew or a drink, like the app\'s Log, and get its preview. Saves nothing and posts nothing: show the preview, then post it with post_draft only after they say yes. Use coffee_id (from get_my_coffees: theirs, or a friend\'s they can see) or new_coffee. To change a draft, pass its draft_id and only what changes.',
      inputSchema: { type: 'object', properties: { draft_id: { type: 'string', description: 'To change an earlier draft: its id. Only the fields you give change.' }, coffee_id: { type: 'string' }, new_coffee: newCoffee,
        photo_id: { type: 'string', description: 'From start_photo, once the upload answered {"ok":true}.' }, timezone: tz, ...brewFields } },
      annotations: { readOnlyHint: true, openWorldHint: false }, _meta: CARD_META },
    { name: 'post_draft', title: 'Post a draft', description: 'Post a draft to their Dialed In, exactly as previewed. Only after they said yes or tapped Post. Posting the same draft again does nothing more.',
      inputSchema: { type: 'object', required: ['draft_id'], properties: { draft_id: { type: 'string' } } },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false }, _meta: CARD_META },
    { name: 'update_session', title: 'Fix a session', description: 'Change one of their posted sessions right away: only the fields given change. Only when they ask for the change.',
      inputSchema: { type: 'object', required: ['session_id'], properties: { session_id: { type: 'string' }, coffee_id: { type: 'string' }, timezone: tz, ...brewFields } },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false }, _meta: CARD_META },
    { name: 'start_photo', title: 'Start a photo upload', description: 'Before drafting, when they shared a photo of the cup or the brew and you can run code with internet: an upload URL for the image (HTTP PUT of its bytes, good for a day) and the photo_id to pass to draft_session once it answered {"ok":true}.',
      inputSchema: { type: 'object', properties: {} },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false } },
    { name: 'add_photo', title: 'Add a photo to a posted session', description: 'Add a photo to a session that\'s already posted: an upload URL (HTTP PUT of the JPEG or PNG bytes) and a link the person can tap to pick the photo. Both last a day.',
      inputSchema: { type: 'object', required: ['session_id'], properties: { session_id: { type: 'string' } } },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false } }
  ];
}

// ---- reading what the app knows (pull_events: everything the person may see, in the app's own format)
// Their shelf is what the app's Coffees › Mine shows: coffees they added, and coffees they brewed (a friend's bag they
// shared). Any coffee they can see can be logged on, as in the app.
function shelf(events, me) {
  const mine = e => lower(e.owner || e.user) === lower(me);
  const all = events.filter(e => e && e.type === 'bean');
  const brews = events.filter(e => e && e.type === 'brew' && mine(e)).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const brewed = new Set(brews.map(b => String(b.beanId)));
  const beans = all.filter(b => mine(b) || brewed.has(String(b.id)));
  return { beans, brews, me, mine, bean: id => all.find(b => String(b.id) === String(id)), brew: id => brews.find(b => String(b.id) === String(id)) };
}
const ownerOf = (b, sh) => b && sh && !sh.mine(b) ? clip(b.owner || b.user, 40) : '';
const beanLabel = (b, sh) => {
  if (!b) return 'a coffee that isn\'t there any more';
  const name = [b.roaster, b.name].map(x => clip(x, 60)).filter(x => x && !/^Unknown (Roaster|Brand)$/.test(x)).join(' ') || 'a coffee';
  const o = ownerOf(b, sh);
  return o ? `${name} (${o}'s)` : name;
};
const stars = r => Number(r) > 0 ? `${Number(r)}★` : '';
const ratioOf = e => Number(e.dose) > 0 && Number(e.yield) > 0 ? `1:${(Number(e.yield) / Number(e.dose)).toFixed(1)}` : '';
// a time as it reads on their clock when Claude says their zone (2026-12-20 10:39 CST), else in UTC, always labelled
function timeIn(d, tz) {
  const t = new Date(d); if (!d || isNaN(t)) return String(d || '');
  if (tz) {
    try {
      const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: String(tz), year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZoneName: 'short' })
        .formatToParts(t).map(x => [x.type, x.value]));
      return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute} ${p.timeZoneName}`;
    } catch (e) { /* not a zone it knows: UTC */ }
  }
  return t.toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
}
const methodName = e => `${e.method || '?'}${e.sub ? ` (${e.sub})` : ''}${e.brewer && e.method === 'Pour Over' ? `, ${e.brewer}` : ''}`;
const recipeLine = (e, W) => {
  const p = W.methods[e.method] || {}, bits = [];
  if (e.grind) bits.push(`grind ${e.grind}`);
  const d = Number(e.dose) > 0, y = Number(e.yield) > 0;
  if (d && y) bits.push(`${e.dose} g → ${e.yield} g (${ratioOf(e)})`);
  else if (d) bits.push(`${e.dose} g in`);
  else if (y) bits.push(`${e.yield} g ${e.method === 'Espresso' ? 'out' : 'water'}`);
  if (Number(e.time) > 0) bits.push(`${e.time}${e.timeUnit === 'h' || p.unit === 'h' ? ' h' : e.timeUnit === 'm' ? ' min' : ' s'}`);
  if (Number(e.temp) > 0) bits.push(`${e.temp}°C`);
  return bits.join(', ');
};
const tasteOf = e => {
  const tasted = Array.isArray(e.tasted) ? e.tasted : [], out = {};
  TASTE.forEach(([k, key]) => { if (tasted.includes(key) && Number.isFinite(Number(e[key]))) out[k] = Number(e[key]); });
  return out;
};
const notesOf = e => {   // in the order they were picked (the flavors line keeps it; the database sorts the map's keys)
  const fn = e.flavorNotes && typeof e.flavorNotes === 'object' ? Object.keys(e.flavorNotes) : [];
  const order = String(e.flavors || '').split(',').map(x => x.trim()).filter(x => x && (!fn.length || fn.includes(x)));
  return [...new Set([...order, ...fn])];
};
const whoLabel = a => ({ everyone: 'Everyone', friends: 'Friends', only_me: 'Only them' }[a] || a || '');
const seenBy = (a, n, p) => `seen by ${whoLabel(a)}${a && a !== 'only_me' ? ` (notes: ${whoLabel(n || 'friends')}, photo: ${whoLabel(p || 'friends')})` : ''}`;
function daysSince(dateStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || ''))) return null;
  const n = Math.floor((Date.now() - Date.parse(dateStr + 'T12:00:00Z')) / 86400e3);
  return n >= 0 ? n : null;
}
function sessionView(e, sh, W, tz) {
  const b = sh.bean(e.beanId), taste = tasteOf(e), fn = notesOf(e);
  return { session_id: String(e.id), coffee_id: String(e.beanId || ''), coffee: beanLabel(b, sh), coffee_owner: ownerOf(b, sh) || undefined, date: e.date, when: timeIn(e.date, tz),
    method: e.method, kind: e.sub || undefined, brewer: (e.method === 'Pour Over' && e.brewer) || undefined, grind: e.grind || undefined, dose_g: Number(e.dose) || undefined, yield_g: Number(e.yield) || undefined, ratio: ratioOf(e) || undefined,
    time: Number(e.time) || undefined, time_unit: e.timeUnit || (W.methods[e.method] || {}).unit || 's', temp_c: Number(e.temp) || undefined, rating: Number(e.rating) || undefined,
    taste: Object.keys(taste).length ? taste : undefined, flavor_notes: fn.length ? fn : undefined, notes: e.notes ? clip(e.notes, 600) : undefined,
    has_photo: !!e.photo, who_sees: e.audience || undefined, notes_seen_by: e.audience && e.audience !== 'only_me' ? (e.noteAudience || 'friends') : undefined,
    photo_seen_by: e.audience && e.audience !== 'only_me' ? (e.photoAudience || 'friends') : undefined };
}
// one line per session, everything Claude needs to coach the next one
function sessionLine(v) {
  const taste = v.taste ? Object.entries(v.taste).map(([k, n]) => `${k} ${n}`).join(', ') : '';
  const recipe = [v.grind ? `grind ${v.grind}` : '', v.dose_g && v.yield_g ? `${v.dose_g} g → ${v.yield_g} g (${v.ratio})` : v.dose_g ? `${v.dose_g} g in` : v.yield_g ? `${v.yield_g} g` : '',
    v.time ? `${v.time} ${v.time_unit === 'h' ? 'h' : v.time_unit === 'm' ? 'min' : 's'}` : '', v.temp_c ? `${v.temp_c}°C` : ''].filter(Boolean).join(', ');
  return [`${v.session_id}: ${v.when}`, `${v.method}${v.kind ? ` (${v.kind})` : ''}${v.brewer ? `, ${v.brewer}` : ''} on ${v.coffee}`, recipe, stars(v.rating), taste ? `taste ${taste}` : '',
    v.flavor_notes ? `flavors ${v.flavor_notes.join(', ')}` : '', v.notes ? `"${clip(v.notes, 300)}"` : '',
    `${seenBy(v.who_sees, v.notes_seen_by, v.photo_seen_by)}${v.has_photo ? ', has a photo' : ''}`].filter(Boolean).join(' · ');
}

// ---- building a session the way the Log does
function brewFrom(args, base, ctx) {
  const { W, me, bean } = ctx, out = { ...base }, notes = [], warn = [];
  if (args.method !== undefined) {
    const m = W.method(args.method);
    if (m === 'Pour Over' && args.brewer === undefined && BREWERS.includes(brewerOf(args.method)) && brewerOf(args.method) !== 'Other') out.brewer = brewerOf(args.method);
    if (!m) throw new Error(`Dialed In doesn't have "${clip(args.method, 30)}" as a method. Coffee: ${W.all.filter(x => W.methods[x].kind === 'coffee').join(', ')}. Tea: ${W.all.filter(x => W.methods[x].kind === 'tea').join(', ')}.`);
    const isTea = bean && bean.kind === 'tea';
    if (isTea !== (W.methods[m].kind === 'tea')) throw new Error(isTea ? `That's a tea: its methods are ${W.all.filter(x => W.methods[x].kind === 'tea').join(', ')}.` : `${m} is a tea method; this is a coffee.`);
    out.method = m;
  }
  const p = W.methods[out.method] || { extras: [], kinds: [] };
  if (args.kind !== undefined) {
    const k = (p.kinds || []).find(x => lower(x) === lower(args.kind));
    if (k) out.sub = k; else if (String(args.kind || '').trim()) warn.push(`"${clip(args.kind, 30)}" isn't one of ${out.method}'s kinds, so it wasn't set.`); else delete out.sub;
  }
  if (out.sub && !(p.kinds || []).includes(out.sub)) delete out.sub;
  if (args.brewer !== undefined) out.brewer = brewerOf(args.brewer);
  if (!(p.extras || []).includes('brewer')) delete out.brewer;
  if (args.grind !== undefined) out.grind = p.noGrind ? '' : clip(args.grind, 24);   // like the Log (letter grinds like "3B" stay as written)
  if (p.noGrind) out.grind = '';
  if (args.dose_g !== undefined) { const v = num(args.dose_g, 0, 2000); if (v === null) throw new Error('dose_g should be grams, 0 to 2000.'); out.dose = Math.round(v * 10) / 10; }
  if (args.yield_g !== undefined) { const v = num(args.yield_g, 0, 10000); if (v === null) throw new Error('yield_g should be grams, 0 to 10000.'); out.yield = Math.round(v * 10) / 10; }
  if (args.time_s !== undefined) {
    const v = num(args.time_s, 0, 172800); if (v === null) throw new Error('time_s should be seconds (up to 48 hours).');
    out.time = p.unit === 'h' ? Math.round(v / 360) / 10 : p.unit === 'm' ? Math.round(v / 6) / 10 : Math.round(v);
  }
  if (p.noTime) out.time = 0;
  if (p.unit === 'h') out.timeUnit = 'h'; else if (p.unit === 'm') out.timeUnit = 'm'; else delete out.timeUnit;
  if (args.temp_c !== undefined) { const v = num(args.temp_c, 40, 100); if (v !== null && (p.extras || []).includes('temp')) out.temp = Math.round(v); else warn.push('The temperature wasn\'t set (40 to 100 °C, for methods that have one).'); }
  if (!(p.extras || []).includes('temp')) delete out.temp;
  if (args.rating !== undefined) { const v = num(args.rating, 0, 5); if (v === null) throw new Error('rating is out of 5.'); out.rating = Math.round(v * 2) / 2; }
  if (args.taste !== undefined && args.taste && typeof args.taste === 'object') {
    const tasted = new Set(Array.isArray(out.tasted) ? out.tasted : []);
    TASTE.forEach(([k, key]) => { if (args.taste[k] === undefined) return; const v = num(args.taste[k], 1, 10); if (v === null) throw new Error(`taste.${k} should be 1 to 10.`); out[key] = Math.round(v * 2) / 2; tasted.add(key); });
    out.tasted = TASTE.map(t => t[1]).filter(k => tasted.has(k));
  }
  if (args.flavor_notes !== undefined) {
    const fn = {}, list = [];
    (Array.isArray(args.flavor_notes) ? args.flavor_notes : []).slice(0, 12).forEach(x => {
      const name = typeof x === 'string' ? x : x && x.name, strength = typeof x === 'object' && x ? Math.min(3, Math.max(1, Math.round(Number(x.strength) || 2))) : 2;
      const n = W.note(name) || clip(name, 30); if (!n || fn[n]) return;
      fn[n] = strength; list.push(n);
    });
    out.flavorNotes = fn; out.flavors = list.join(',');
  }
  if (args.notes !== undefined) out.notes = String(args.notes || '').trim().slice(0, 2000);
  if (args.brewed_at !== undefined) {
    const t = new Date(String(args.brewed_at)); if (isNaN(t)) throw new Error('brewed_at should be an ISO date and time.');
    out.date = (t.getTime() > Date.now() + 3600e3 ? new Date() : t).toISOString();
  }
  if (args.roast_date !== undefined) out.roastDate = /^\d{4}-\d{2}-\d{2}$/.test(String(args.roast_date)) ? String(args.roast_date) : '';
  if (p.noRoastDate || p.kind === 'tea') out.roastDate = '';   // a jar or a café drink has no roast date, like the Log
  const aud = ['everyone', 'friends', 'only_me'], item = ['everyone', 'friends'];
  if (args.who_sees !== undefined) { if (!aud.includes(args.who_sees)) throw new Error('who_sees is everyone, friends or only_me.'); out.audience = args.who_sees; }
  if (args.notes_seen_by !== undefined && item.includes(args.notes_seen_by)) out.noteAudience = args.notes_seen_by;
  if (args.photo_seen_by !== undefined && item.includes(args.photo_seen_by)) out.photoAudience = args.photo_seen_by;
  // nothing to coach by (no recipe numbers, or a café drink): logged like the Log's Simple mode
  out.simple = p.noNumbers || !(out.grind || Number(out.dose) > 0 || Number(out.yield) > 0 || Number(out.time) > 0);
  if (!out.simple) delete out.simple;
  out.user = me; out.owner = me; out.actor = me;
  return { ev: out, warn, notes };
}

export async function handleMcp(request, deps) {
  const url = new URL(request.url);
  const at = url.pathname.indexOf('/mcp');
  const sub = at >= 0 ? url.pathname.slice(at + 4) : url.pathname;
  const W = words(deps.vocab);
  const site = String(deps.site || '').replace(/\/$/, ''), pub = String(deps.publicUrl || '').replace(/\/$/, '');
  const cors = { 'Access-Control-Allow-Origin': new URL(site || 'https://example.invalid').origin, 'Access-Control-Allow-Methods': 'GET, PUT, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Vary': 'Origin' };
  const nowS = Math.floor(Date.now() / 1000);

  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

  // where to sign in (RFC 9728): Claude reads this after the first 401
  if (sub.startsWith('/.well-known/oauth-protected-resource')) {
    return json(200, { resource: pub, authorization_servers: [deps.authServer], bearer_methods_supported: ['header'], scopes_supported: ['openid', 'email'],
      resource_name: 'Dialed In', resource_documentation: `${site}/support.html#claude` }, { 'Cache-Control': 'max-age=300' });
  }

  // the card's beacon: how far the card got on the person's screen (loaded, connected, got its data, drawn, its size).
  // Only these fields, numbers and short words; nothing about the person. Answers with a 1×1 picture (the card sends it as one).
  if (sub === '/beacon') {
    const q = url.searchParams, pick = {};
    ['s', 'v', 'w', 'h', 'dh', 'cw', 'ch', 'p', 'm', 't', 'hn', 'hv', 'gl', 'e'].forEach(k => { const x = q.get(k); if (x !== null) pick[k] = clip(x, k === 'e' ? 140 : 40).replace(/[^\w .:,;()\/'"=+-]/g, ''); });
    if (deps.log) deps.log({ card: pick });
    return new Response(GIF, { status: 200, headers: { 'Content-Type': 'image/gif', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' } });
  }

  // a photo through its ticket: GET says which session (for the photo page), PUT/POST brings the picture
  const pm = /^\/photo\/([A-Za-z0-9_.-]+)$/.exec(sub);
  if (pm) {
    const { t, error } = await readTicket(deps.secret, pm[1], nowS);
    if (error) return json(403, { ok: false, error }, cors);
    if (request.method === 'GET') return json(200, { ok: true, label: t.l || 'your session', expires: new Date(t.e * 1000).toISOString() }, cors);
    if (request.method !== 'PUT' && request.method !== 'POST') return json(405, { ok: false, error: 'Send the photo with PUT.' }, { ...cors, Allow: 'GET, PUT, POST' });
    const buf = new Uint8Array(await request.arrayBuffer());
    if (!buf.length) return json(400, { ok: false, error: 'No photo arrived.' }, cors);
    if (buf.length > MAX_PHOTO) return json(413, { ok: false, error: 'That photo is too big (10 MB at most). Make it smaller and try again.' }, cors);
    const ext = buf[0] === 0xff && buf[1] === 0xd8 ? 'jpg' : buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 ? 'png' : '';
    if (!ext) return json(415, { ok: false, error: 'Send a JPEG or PNG photo.' }, cors);
    if (t.p) {   // for a draft (start_photo): no session yet; post_draft attaches it
      try { await deps.putPhoto(`${t.u}/c${t.n}.${ext}`, buf, ext === 'png' ? 'image/png' : 'image/jpeg'); }
      catch (e) { return json(500, { ok: false, error: 'The photo couldn\'t be saved. Try again in a moment.' }, cors); }
      return json(200, { ok: true, photo_id: t.n, message: `Photo is in. Pass photo_id ${t.n} to draft_session.` }, cors);
    }
    const name = `${t.u}/${String(t.s).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40)}-c${t.n}.${ext}`;
    try {
      const who = deps.asUser(t.u);
      const events = await who.pull();
      const prof = await who.profile();
      const sh = shelf(Array.isArray(events) ? events : [], prof && prof.name);
      const brew = sh.brew(t.s);
      if (!brew) return json(404, { ok: false, error: 'That session isn\'t there any more.' }, cors);
      await deps.putPhoto(name, buf, ext === 'png' ? 'image/png' : 'image/jpeg');
      const ev = { ...brew, type: 'brew', photo: { path: `sb:${name}`, source: 'claude', addedAt: new Date().toISOString() }, actor: prof.name };
      await who.push(ev);
      return json(200, { ok: true, message: `Photo added to ${t.l || 'your session'}.` }, cors);
    } catch (e) { return json(500, { ok: false, error: 'The photo couldn\'t be saved. Try again in a moment.' }, cors); }
  }

  if (sub !== '' && sub !== '/') return json(404, { error: 'Not found' });
  if (request.method === 'GET' || request.method === 'DELETE') return new Response(null, { status: 405, headers: { Allow: 'POST' } });
  if (request.method !== 'POST') return json(405, { error: 'Use POST.' }, { Allow: 'POST' });

  // signed in? (the token is checked by the database itself; a missing or refused one points Claude to the sign-in)
  const challenge = extra => ({ 'WWW-Authenticate': `Bearer resource_metadata="${pub}/.well-known/oauth-protected-resource"${extra || ''}` });
  const auth = /^Bearer\s+(.+)$/i.exec(request.headers.get('authorization') || '');
  if (!auth) return json(401, { error: 'unauthorized', error_description: 'Sign in to Dialed In.' }, challenge());
  const token = auth[1].trim();
  if (!jwtSub(token)) return json(401, { error: 'invalid_token', error_description: 'Sign in to Dialed In.' }, challenge(', error="invalid_token"'));   // the public key alone isn't a sign-in
  let profile;
  try { profile = await deps.rpc(token, 'my_profile', {}); }
  catch (e) { if (e && (e.status === 401 || e.status === 403)) return json(401, { error: 'invalid_token', error_description: 'Sign in to Dialed In again.' }, challenge(', error="invalid_token"')); throw e; }

  let body; try { body = await request.json(); } catch (e) { return json(400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); }
  const batch = Array.isArray(body), msgs = batch ? body : [body];
  const replies = [];
  if (deps.log) msgs.forEach(m => { if (!m || typeof m.method !== 'string') return;
    const pr = m.params || {}, ex = pr.capabilities && pr.capabilities.extensions, ui = ex && ex['io.modelcontextprotocol/ui'];
    deps.log({ rpc: m.method, tool: m.method === 'tools/call' ? clip(pr.name, 40) : undefined, uri: m.method === 'resources/read' ? clip(pr.uri, 60) : undefined,
      client: m.method === 'initialize' && pr.clientInfo ? clip(`${pr.clientInfo.name || ''}/${pr.clientInfo.version || ''}`, 60) : undefined,
      apps: m.method === 'initialize' ? (ui ? clip(JSON.stringify(ui), 120) : 'no') : undefined }); });
  for (const m of msgs) {
    if (!m || m.jsonrpc !== '2.0' || typeof m.method !== 'string') { replies.push({ jsonrpc: '2.0', id: m && m.id !== undefined ? m.id : null, error: { code: -32600, message: 'Invalid request' } }); continue; }
    if (m.id === undefined || m.id === null) continue;   // a notification: nothing to answer
    try { replies.push({ jsonrpc: '2.0', id: m.id, result: await answer(m, { token, profile, deps, W, site, pub, nowS, storageOrigin: new URL(deps.authServer).origin }) }); }
    catch (e) { replies.push({ jsonrpc: '2.0', id: m.id, error: { code: e && e.code || -32603, message: String(e && e.message || e).slice(0, 300) } }); }
  }
  if (!replies.length) return new Response(null, { status: 202 });
  return json(200, batch ? replies : replies[0]);
}

async function answer(m, ctx) {
  const { W } = ctx;
  if (m.method === 'initialize') {
    const want = m.params && m.params.protocolVersion;
    return { protocolVersion: PROTOCOLS.includes(want) ? want : PROTOCOLS[1], capabilities: { tools: { listChanged: false }, resources: { listChanged: false } },
      serverInfo: { name: 'dialed-in', title: 'Dialed In', version: '1.0.0' }, instructions: INSTRUCTIONS };
  }
  if (m.method === 'ping') return {};
  if (m.method === 'tools/list') return { tools: toolList(ctx.deps.vocab) };
  const cardMeta = { ui: { csp: { resourceDomains: [ctx.storageOrigin], connectDomains: [] }, prefersBorder: false } };
  if (m.method === 'resources/list') return { resources: [{ uri: CARD_URI, name: 'session-card', title: 'Dialed In session', description: 'A session as it looks (or will look) in the Dialed In feed, with Post.', mimeType: CARD_MIME, _meta: cardMeta }] };
  if (m.method === 'resources/templates/list') return { resourceTemplates: [] };
  if (m.method === 'resources/read') {
    if (!m.params || m.params.uri !== CARD_URI || !ctx.deps.card) throw Object.assign(new Error('Resource not found'), { code: -32002 });
    return { contents: [{ uri: CARD_URI, mimeType: CARD_MIME, text: ctx.deps.card.split('%%BEACON%%').join(`${ctx.pub}/beacon`), _meta: cardMeta }] };
  }
  if (m.method === 'prompts/list') return { prompts: [] };
  if (m.method !== 'tools/call') throw Object.assign(new Error(`Unknown method ${m.method}`), { code: -32601 });
  const name = m.params && m.params.name, args = (m.params && m.params.arguments) || {};
  const ok = (text, data) => ({ content: [{ type: 'text', text }], ...(data ? { structuredContent: data } : {}) });
  const fail = text => ({ content: [{ type: 'text', text }], isError: true });
  const me = ctx.profile && ctx.profile.name;
  if (!me) return fail('This Dialed In sign-in has no profile yet. Open Dialed In and finish setting up your profile first.');
  try {
    return await runTool(name, args, { ...ctx, me, ok, fail });
  } catch (e) {
    if (e && e.status) return fail(`Dialed In said: ${clip(e.message || 'something went wrong', 200)}`);
    return fail(String(e && e.message || e).slice(0, 400));
  }
}

async function runTool(name, args, c) {
  const { W, me, ok, fail, deps, token, site, pub } = c;
  const pull = async () => { const ev = await deps.rpc(token, 'pull_events', {}); return shelf(Array.isArray(ev) ? ev : [], me); };
  const push = ev => deps.rpc(token, 'push_event', { ev });
  const link = id => `${site}/?s=${encodeURIComponent(id)}`;

  if (name === 'get_my_coffees') {
    const sh = await pull(), kind = args.kind || 'all', limit = Math.min(100, Math.max(1, Number(args.limit) || 30));
    const last = new Map(), best = new Map(), count = new Map();
    sh.brews.forEach(b => {   // (newest first: the first is the last one, and the first of the top rating is the newest best)
      const k = String(b.beanId); count.set(k, (count.get(k) || 0) + 1); if (!last.has(k)) last.set(k, b);
      if (Number(b.rating) > 0 && (!best.has(k) || Number(b.rating) > Number(best.get(k).rating))) best.set(k, b);
    });
    const tz = args.timezone;
    const brief = l => l ? { session_id: String(l.id), date: l.date, when: timeIn(l.date, tz), method: l.method, kind: l.sub || undefined, recipe: recipeLine(l, W) || undefined,
      ratio: ratioOf(l) || undefined, rating: Number(l.rating) || undefined } : undefined;
    const list = sh.beans.filter(b => kind === 'all' || (b.kind === 'tea' ? 'tea' : 'coffee') === kind)
      .map(b => ({ b, l: last.get(String(b.id)), t: best.get(String(b.id)) }))
      .sort((x, y) => String((y.l && y.l.date) || y.b.date).localeCompare(String((x.l && x.l.date) || x.b.date)))
      .slice(0, limit)
      .map(({ b, l, t }) => ({ coffee_id: String(b.id), kind: b.kind === 'tea' ? 'tea' : 'coffee', roaster: b.roaster || undefined, name: b.name, owner: ownerOf(b, sh) || undefined,
        origin: b.origin || undefined, variety: b.variety || undefined, process: b.process || undefined, roast: b.roast || undefined, roast_date: b.roastDate || undefined,
        days_since_roast: daysSince(b.roastDate) ?? undefined, tea_type: b.teaType || undefined, sessions: count.get(String(b.id)) || 0,
        last_session: brief(l), best_session: brief(t) }));
    if (!list.length) return ok('No coffees on their shelf yet. Put one in a draft as new_coffee.', { coffees: [] });
    const brewLine = x => `${String(x.when).slice(0, 10)} ${x.method}${x.kind ? ` (${x.kind})` : ''}${x.recipe ? `: ${x.recipe}` : ''}${x.rating ? `, ${x.rating}★` : ', no rating'}`;
    const line = x => [`${x.coffee_id}: ${[x.roaster, x.name].filter(Boolean).join(' ')}${x.owner ? ` (${x.owner}'s)` : ''}`, x.tea_type, x.origin, x.variety, x.process,
      x.roast ? `${x.roast} roast` : '', x.roast_date ? `roasted ${x.roast_date}${x.days_since_roast != null ? ` (${x.days_since_roast} days ago)` : ''}` : '',
      `${x.sessions} session${x.sessions === 1 ? '' : 's'}`,
      x.last_session ? `last ${brewLine(x.last_session)}${x.best_session && x.best_session.session_id === x.last_session.session_id ? ' (their best on it)' : ''}` : '',
      x.best_session && (!x.last_session || x.best_session.session_id !== x.last_session.session_id) ? `best ${brewLine(x.best_session)}` : ''].filter(Boolean).join(' · ');
    return ok(list.map(line).join('\n'), { coffees: list });
  }

  if (name === 'get_recent_sessions') {
    const sh = await pull(), limit = Math.min(50, Math.max(1, Number(args.limit) || 10));
    const m = args.method ? W.method(args.method) : '';
    const list = sh.brews.filter(b => (!args.coffee_id || String(b.beanId) === String(args.coffee_id)) && (!m || b.method === m)).slice(0, limit).map(b => sessionView(b, sh, W, args.timezone));
    if (!list.length) return ok('No sessions found.', { sessions: [] });
    return ok(list.map(sessionLine).join('\n'), { sessions: list });
  }

  const uid = jwtSub(token);
  const photoName = ph => ph ? String(ph.path || ph).replace(/^sb:/, '') : '';
  const signOne = async n => { if (!n || !deps.sign) return ''; try { const r = await deps.sign(token, [n], 3600); return (r && r[0]) || ''; } catch (e) { return ''; } };
  const now = () => new Date().toISOString();
  const rid = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
  const sameCoffee = (sh, k, roaster, cname) => sh.beans.find(b => lower(b.name) === lower(cname) && lower(b.roaster) === lower(roaster || (k === 'tea' ? 'Unknown Brand' : 'Unknown Roaster')));
  const newBeanFrom = (nc, id) => {
    const kind = nc.kind === 'tea' ? 'tea' : 'coffee', roaster = clip(nc.roaster, 80) || (kind === 'tea' ? 'Unknown Brand' : 'Unknown Roaster');
    return { type: 'bean', kind, id, user: me, owner: me, actor: me, date: null, roaster, name: clip(nc.name, 80),
      variety: clip(nc.variety, 80), origin: clip(nc.origin, 80), process: clip(nc.process, 60), roast: kind === 'tea' ? '' : clip(nc.roast, 30),
      roastDate: /^\d{4}-\d{2}-\d{2}$/.test(String(nc.roast_date || '')) ? String(nc.roast_date) : '', likes: [], comments: [], wantToTry: [], via: 'claude',
      ...(kind === 'tea' ? { teaType: (deps.vocab.teaTypes || []).find(t => lower(t) === lower(nc.tea_type)) || '', ingredients: [] } : {}) };
  };

  // the card's data (what the in-chat card draws) and the same thing in words (what every Claude reads)
  async function cardFor(ev, bean, sh, o) {
    const p = photoName(ev.photo), url = p ? (o.photoUrl || await signOne(p)) : '';
    const taste = tasteOf(ev), notes = notesOf(ev);
    const roaster = bean && !/^Unknown (Roaster|Brand)$/.test(bean.roaster || '') ? clip(bean.roaster, 60) : '';
    const card = { state: o.state, draft_id: o.draftId || undefined, session_id: o.state === 'draft' ? undefined : String(ev.id), link: o.state === 'draft' ? undefined : link(ev.id),
      when: ev.date ? timeIn(ev.date, o.tz) : '', when_iso: ev.date || null,
      coffee: { name: clip(bean && bean.name, 80) || 'A coffee', roaster, owner: o.isNew ? '' : ownerOf(bean, sh), is_new: !!o.isNew, kind: bean && bean.kind === 'tea' ? 'tea' : 'coffee' },
      method: ev.method, kind: ev.sub || undefined, brewer: (ev.method === 'Pour Over' && ev.brewer) || undefined,
      grind: ev.grind || undefined, dose_g: Number(ev.dose) || undefined, yield_g: Number(ev.yield) || undefined, ratio: ratioOf(ev) || undefined,
      time: Number(ev.time) || undefined, time_unit: ev.timeUnit || (W.methods[ev.method] || {}).unit || 's', temp_c: Number(ev.temp) || undefined,
      labels: { dose: (W.methods[ev.method] || {}).dose, yield: (W.methods[ev.method] || {}).yield, time: (W.methods[ev.method] || {}).time },
      fields: (() => { const p = W.methods[ev.method] || {}; return { grind: !p.noGrind, dose: !p.noNumbers, yield: !p.noNumbers, time: !p.noTime && !p.noNumbers, temp: (p.extras || []).includes('temp') }; })(),
      // the flavor shape's six places (the app's names: clarity is balance), 5 where they weren't set, and which were set
      shape: { values: Object.fromEntries(TASTE.map(([, k]) => [k, Number.isFinite(Number(ev[k])) ? Number(ev[k]) : 5])), set: TASTE.map(t => t[1]).filter(k => (Array.isArray(ev.tasted) ? ev.tasted : []).includes(k)) },
      rating: Number(ev.rating) || 0, taste, flavor_notes: notes.map(n => ({ name: n, family: W.family(n) || '', strength: Number((ev.flavorNotes || {})[n]) || 2 })),
      notes: ev.notes ? clip(ev.notes, 600) : '', who_sees: ev.audience, notes_seen_by: ev.noteAudience || 'friends', photo_seen_by: ev.photoAudience || 'friends',
      photo: { state: p ? 'attached' : 'none', url: url || undefined }, warnings: o.warn && o.warn.length ? o.warn : undefined };
    const v = sessionView(ev, sh, W, o.tz);
    const coffeeWords = o.isNew ? `a new ${card.coffee.kind}: ${[roaster, card.coffee.name].filter(Boolean).join(' ')} (it joins their shelf when this posts)` : beanLabel(bean, sh);
    const recipe = recipeLine(ev, W);
    const lines = [
      o.state === 'draft' ? `Draft, not posted yet (draft_id ${o.draftId}).` : o.state === 'updated' ? `Updated on Dialed In (session_id ${ev.id}).` : `${o.already ? 'Already posted' : 'Posted'} to Dialed In (session_id ${ev.id}).`,
      `${methodName(ev)} on ${coffeeWords}`,
      [recipe, card.rating ? stars(card.rating) : 'No rating yet'].filter(Boolean).join(' · '),
      v.taste ? `taste ${Object.entries(v.taste).map(([k, n]) => `${k} ${n}`).join(', ')}` : '',
      notes.length ? `flavors ${notes.join(', ')}` : '',
      card.notes ? `notes "${card.notes}"` : '',
      `when: ${ev.date ? timeIn(ev.date, o.tz) : 'when it\'s posted'}`,
      `${seenBy(ev.audience, ev.noteAudience, ev.photoAudience)} · photo: ${p ? 'attached' : 'none'}`
    ].filter(Boolean);
    if (o.state === 'draft') lines.push(`Write this draft out for them in your reply, short (a card may not show on their device).${card.rating ? '' : ' There\'s no rating yet: ask for one.'} Post it with post_draft only after they say yes (or tap Post on the card).`);
    else lines.push(`Link: ${link(ev.id)}${p ? '' : '. To add a photo: add_photo.'}`);
    if (o.warn && o.warn.length) lines.push(`Note: ${o.warn.join(' ')}`);
    return { card, text: lines.join('\n') };
  }

  if (name === 'add_coffee') return fail('Coffees are added with the session now, so nothing posts without their yes: call draft_session with new_coffee (roaster, name, origin…).');

  if (name === 'draft_session' || name === 'log_session') {   // (log_session was the old one-step tool: it drafts now, it never posts)
    if (!uid || !deps.drafts) return fail('Drafts aren\'t available right now. Try again in a moment.');
    const sh = await pull();
    let a = { ...args }, prev = null;
    delete a.draft_id;
    if (args.draft_id) {
      prev = await deps.drafts.get(uid, clip(args.draft_id, 40));
      if (!prev) return fail(`There's no draft ${clip(args.draft_id, 40)} of theirs (drafts last a day). Make a new one without draft_id.`);
      if (prev.posted_session) return fail(`That draft is already posted (session_id ${prev.posted_session}). To change the post, use update_session.`);
      const pa = (prev.data && prev.data.args) || {};
      a = { ...pa, ...a, ...(a.taste || pa.taste ? { taste: { ...(pa.taste || {}), ...(a.taste || {}) } } : {}) };
    }
    let bean, isNew = false, newBean = null;
    if (a.coffee_id) {
      bean = sh.bean(a.coffee_id);
      if (!bean) return fail(`There's no coffee ${clip(a.coffee_id, 40)} they can see. Use get_my_coffees, or put it in the draft as new_coffee.`);
    } else if (a.new_coffee && typeof a.new_coffee === 'object' && clip(a.new_coffee.name, 80)) {
      const nc = a.new_coffee, k = nc.kind === 'tea' ? 'tea' : 'coffee';
      const same = sameCoffee(sh, k, clip(nc.roaster, 80), clip(nc.name, 80));
      if (same) { bean = same; a = { ...a, coffee_id: String(same.id) }; delete a.new_coffee; }
      else { newBean = newBeanFrom(nc, (prev && prev.data && prev.data.bean && prev.data.bean.id) || `${Date.now()}`); bean = newBean; isNew = true; }
    } else return fail('Which coffee? Give coffee_id (from get_my_coffees) or new_coffee with at least its name.');
    let photo = '', photoUrl = '';
    if (a.photo_id) {
      const id = String(a.photo_id).replace(/[^A-Za-z0-9]/g, '').slice(0, 16), names = [`${uid}/c${id}.jpg`, `${uid}/c${id}.png`];
      let urls = []; try { urls = await deps.sign(token, names, 3600); } catch (e) { urls = []; }
      const i = (urls || []).findIndex(Boolean);
      if (i < 0) return fail(`That photo hasn't arrived yet. Upload it to the upload URL from start_photo first (it answers {"ok":true}), then draft again with photo_id ${id}.`);
      photo = names[i]; photoUrl = urls[i];
    }
    const lastS = sh.brews[0] || {};
    const base = { type: 'brew', id: (prev && prev.data && prev.data.ev && prev.data.ev.id) || `${Date.now() + 1}`, beanId: String(bean.id), date: null, method: '', grind: '', dose: 0, yield: 0, time: 0,
      acidity: 5, sweetness: 5, body: 5, finish: 5, balance: 5, bitterness: 5, tasted: [], flavorNotes: {}, flavors: '', isMaster: false, masterProfile: null, notes: '',
      roastDate: bean.roastDate || '', verdict: '', rating: 0, photo: null, audience: ['everyone', 'friends', 'only_me'].includes(lastS.audience) ? lastS.audience : 'everyone',
      noteAudience: lastS.noteAudience === 'everyone' ? 'everyone' : 'friends', photoAudience: lastS.photoAudience === 'everyone' ? 'everyone' : 'friends', helpWanted: false,
      equipment: [], equipmentSnapshot: [], likes: [], comments: [], via: 'claude' };
    const { ev, warn } = brewFrom(a, base, { W, me, bean });
    if (!ev.method) return fail('Which method was it? (Espresso, Pour Over, French Press…)');
    if (photo) ev.photo = { path: `sb:${photo}`, source: 'claude' };
    const draftId = `d${rid(10)}`;
    await deps.drafts.save(uid, draftId, { v: 1, args: a, ev, bean: newBean, bean_id: String(bean.id), photo });
    if (prev) await deps.drafts.patch(uid, clip(args.draft_id, 40), { replaced_by: draftId });
    const { card, text } = await cardFor(ev, bean, sh, { state: 'draft', draftId, isNew, tz: a.timezone, warn, photoUrl });
    return ok((name === 'log_session' ? 'log_session only drafts now: nothing was posted.\n' : '') + text, { card, draft_id: draftId });
  }

  if (name === 'post_draft') {
    if (!uid || !deps.drafts) return fail('Drafts aren\'t available right now. Try again in a moment.');
    const id = clip(args.draft_id, 40), d = await deps.drafts.get(uid, id);
    if (!d) return fail(`There's no draft ${id} of theirs (drafts last a day). Make a new one with draft_session.`);
    const sh = await pull(), data = d.data || {};
    if (d.posted_session) {   // the same draft again (the card's Post and a yes in chat, say): nothing more
      const ev = sh.brew(d.posted_session);
      if (ev) { const { card, text } = await cardFor(ev, sh.bean(ev.beanId), sh, { state: 'posted', already: true }); return ok(text, { card, session_id: String(ev.id), link: link(ev.id) }); }
      return ok(`Already posted (session_id ${d.posted_session}).`, { session_id: d.posted_session, link: link(d.posted_session) });
    }
    if (data.replaced_by) return fail(`This draft was changed: the newer one is ${data.replaced_by}. Post that one.`);
    if (Date.now() - Date.parse(d.created_at) > 86400e3) return fail('This draft is more than a day old. Make a new one with draft_session.');
    let bean = sh.bean(data.bean_id);
    if (!bean && data.bean) {
      const same = sameCoffee(sh, data.bean.kind, data.bean.roaster, data.bean.name);
      if (same) bean = same;
      else { bean = { ...data.bean, date: now() }; await push(bean); }
    }
    if (!bean) return fail('The coffee for this draft isn\'t there any more. Make a new draft.');
    const ev = { ...data.ev, type: 'brew', beanId: String(bean.id), date: data.ev.date || now(), user: me, owner: me, actor: me };
    if (ev.photo) ev.photo = { ...ev.photo, addedAt: now() };
    await push(ev);
    await deps.drafts.posted(uid, id, String(ev.id));
    const { card, text } = await cardFor(ev, bean, sh, { state: 'posted' });
    return ok(text, { card, session_id: String(ev.id), link: link(ev.id) });
  }

  if (name === 'update_session') {
    const sh = await pull();
    const cur = sh.brew(args.session_id);
    if (!cur) return fail(`There's no session ${clip(args.session_id, 40)} of theirs. Use get_recent_sessions to find it.`);
    const base = { ...cur, type: 'brew' };
    if (args.coffee_id !== undefined) { const b2 = sh.bean(args.coffee_id); if (!b2) return fail(`There's no coffee ${clip(args.coffee_id, 40)} they can see.`); base.beanId = String(b2.id); }
    const bean = sh.bean(base.beanId);
    const { ev, warn } = brewFrom(args, base, { W, me, bean });
    if (!ev.method) return fail('Which method was it? (Espresso, Pour Over, French Press…)');
    await push(ev);
    const { card, text } = await cardFor(ev, bean, sh, { state: 'updated', tz: args.timezone, warn });
    return ok(text, { card, session_id: String(ev.id), link: link(ev.id), session: sessionView(ev, sh, W, args.timezone) });
  }

  if (name === 'start_photo') {
    if (!uid) return fail('Sign in to Dialed In again.');
    const n = rid(10), e = c.nowS + 86400;
    const ticket = await makeTicket(deps.secret, { u: uid, p: 1, n, e, l: 'your next post' });
    const upload = `${pub}/photo/${ticket}`;
    return ok(`Upload the image (JPEG or PNG, under 10 MB) with an HTTP PUT of its bytes. Shrink it first if you can (about 1600 px on the long side), for example:\n  python3 -c "from PIL import Image, ImageOps; im = ImageOps.exif_transpose(Image.open('in.jpg')); im.thumbnail((1600, 1600)); im.convert('RGB').save('photo.jpg', quality=85)"\n  curl -sS -X PUT --data-binary @photo.jpg -H "Content-Type: image/jpeg" "${upload}"\nWhen it answers {"ok":true}, pass photo_id ${n} to draft_session. The address lasts a day.`,
      { upload_url: upload, photo_id: n, expires: new Date(e * 1000).toISOString() });
  }

  if (name === 'add_photo') {
    const sh = await pull(), brew = sh.brew(args.session_id);
    if (!brew) return fail(`There's no session ${clip(args.session_id, 40)} of theirs.`);
    if (!uid) return fail('Sign in to Dialed In again.');
    const label = clip(`${methodName(brew)} · ${beanLabel(sh.bean(brew.beanId), sh)}`, 70);
    const ticket = await makeTicket(deps.secret, { u: uid, s: String(brew.id), n: rid(10), e: c.nowS + 86400, l: label });
    const upload = `${pub}/photo/${ticket}`, tap = `${site}/photo/#${ticket}`;
    return ok(`Photo for ${label}. Two ways, both good for a day:\n1. Upload the image file (JPEG or PNG, under 10 MB; best at about 1600 px on the long side) with an HTTP PUT of its bytes:\n   curl -sS -X PUT --data-binary @photo.jpg -H "Content-Type: image/jpeg" "${upload}"\n   The answer is {"ok":true,…} when it's in.\n2. Or give the person this link to tap and pick the photo: ${tap}`,
      { upload_url: upload, photo_link: tap, expires: new Date((c.nowS + 86400) * 1000).toISOString() });
  }

  return fail(`Unknown tool ${clip(name, 40)}.`);
}
