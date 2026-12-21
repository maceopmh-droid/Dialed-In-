// v21.17: the Claude connector (supabase/functions/_shared/mcp_http.mjs) end to end on the local stand-in, with
// made-up people: the sign-in challenge Claude follows, the MCP handshake, every tool, the session saved exactly like the
// app's Log saves one, who sees what, and photos through their one-time ticket.
//   node supabase/test_mcp.js --host <socket dir or host> [--user postgres] [--port 17398] [--deno]
// --deno runs the connector itself as Supabase will (supabase/functions/mcp under Deno, postgres.js straight to the
// database, photos into storage with the server key), with the stand-in as the rest of Supabase (sign-ins, the database
// functions, storage). The checks workflow does that; without it the stand-in's own copy of the web side answers.
const { spawn } = require('child_process');
const path = require('path'), fs = require('fs');
const arg = (k, d = null) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const HOST = arg('host'), USER = arg('user', 'postgres'), PORT = Number(arg('port', 17398)), DB = 'dialed_mcp_test';   // (a port below Linux's range for outgoing connections, so one can't be holding it)
if (!HOST) { console.error('usage: node supabase/test_mcp.js --host <socket dir or host> [--user postgres]'); process.exit(2); }
const DENO = process.argv.includes('--deno'), SERVICE = 'svc-' + require('crypto').randomBytes(12).toString('hex');
const API = `http://localhost:${PORT}`, MCP = `${API}/functions/v1/mcp`;
const M = sub => (DENO ? 'http://127.0.0.1:8000' : MCP) + sub;   // where the connector answers
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL ' + m); } };

async function http(pathname, { method = 'POST', body, token, headers = {}, raw } = {}) {
  const r = await fetch(/^https?:/.test(pathname) ? pathname : API + pathname, { method, headers: { apikey: 'dev', ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(raw ? {} : { 'Content-Type': 'application/json' }), ...headers },
    body: raw !== undefined ? raw : body === undefined ? undefined : JSON.stringify(body) });
  const text = await r.text(); let j = null; try { j = text ? JSON.parse(text) : null; } catch (e) { j = text; }
  return { status: r.status, body: j, headers: r.headers };
}
async function person(email, name, color) {
  await http('/auth/v1/otp', { body: { email } });
  const { body: { code } } = await http('/__dev/code?email=' + encodeURIComponent(email), { method: 'GET' });
  const { body: tok } = await http('/auth/v1/verify', { body: { email, token: code, type: 'email' } });
  await http('/rest/v1/rpc/create_profile', { token: tok.access_token, body: { name, color } });
  return tok.access_token;
}
let rid = 1;
async function mcp(token, method, params, { notify } = {}) {
  const msg = { jsonrpc: '2.0', method, ...(params ? { params } : {}), ...(notify ? {} : { id: rid++ }) };
  return http(M(''), { token, body: msg, headers: { Accept: 'application/json, text/event-stream', 'MCP-Protocol-Version': '2025-06-18' } });
}
const tool = async (token, name, args) => { const r = await mcp(token, 'tools/call', { name, arguments: args }); return r.body && r.body.result; };
const pull = async token => (await http('/rest/v1/rpc/pull_events', { token, body: {} })).body;
const textOf = res => (res && res.content && res.content[0] && res.content[0].text) || '';
let seedN = 0;
async function seedCoffee(token, owner, b) {   // a coffee added in the app (the connector adds coffees only inside a draft)
  const id = String(Date.now() * 10 + (seedN++ % 10));
  const ev = { type: 'bean', kind: b.kind || 'coffee', id, user: owner, owner, actor: owner, date: new Date().toISOString(), roaster: b.roaster, name: b.name, origin: b.origin || '',
    process: b.process || '', roast: b.roast || '', roastDate: b.roastDate || '', variety: '', likes: [], comments: [], wantToTry: [], ...(b.teaType ? { teaType: b.teaType, ingredients: [] } : {}) };
  const r = await http('/rest/v1/rpc/push_event', { token, body: { ev } });
  if (r.status >= 300) throw new Error('seeding a coffee failed: ' + r.status + ' ' + JSON.stringify(r.body));
  return id;
}
async function log(token, args) {   // a draft, then the yes
  const d = await tool(token, 'draft_session', args);
  if (!d || d.isError) return d;
  const r = await tool(token, 'post_draft', { draft_id: d.structuredContent.draft_id });
  if (r) r.draftText = textOf(d);
  return r;
}
const dbCount = async q => Number((((await http('/__dev/sql', { method: 'POST', raw: q, headers: { 'Content-Type': 'text/plain' } })).body) || {}).out);

(async () => {
  const server = spawn(process.execPath, [path.join(__dirname, 'dev_server.js'), '--host', HOST, '--user', USER, '--db', DB, '--port', String(PORT), '--fresh', '--quiet', '--allow-sql', '--site', 'https://example.github.io/Dialed-In-', '--service-key', SERVICE], { stdio: ['ignore', 'pipe', 'pipe'] });
  let errs = ''; server.stderr.on('data', d => { errs += d; });
  for (let i = 0; i < 60; i++) { try { await fetch(API + '/__dev/stats'); break; } catch (e) { await new Promise(r => setTimeout(r, 500)); } }
  let deno = null, denoLog = '';
  if (DENO) {
    deno = spawn('deno', ['run', '--quiet', '--allow-net', '--allow-env', '--allow-read', path.join(__dirname, 'functions', 'mcp', 'index.ts')], { stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, SUPABASE_URL: API, SUPABASE_ANON_KEY: 'dev', SUPABASE_SERVICE_ROLE_KEY: SERVICE, DIALED_SITE: 'https://example.github.io/Dialed-In-',
        SUPABASE_DB_URL: `postgresql://${USER}@${HOST}:${arg('pgport', '5432')}/${DB}` } });
    deno.stdout.on('data', d => { denoLog += d; }); deno.stderr.on('data', d => { denoLog += d; });
    let up = false;
    for (let i = 0; i < 120 && !up; i++) { try { await fetch('http://127.0.0.1:8000/'); up = true; } catch (e) { await new Promise(r => setTimeout(r, 500)); } }
    ok(up, 'the connector starts under Deno');
  }
  try {
    const rosa = await person('rosa@example.test', 'Rosa', '#c0563f'), theo = await person('theo@example.test', 'Theo', '#3f6fd6');
    // Theo follows Rosa (her profile is public, so her Everyone sessions show to him; friends-only ones don't)
    await http('/rest/v1/rpc/follow', { token: theo, body: { name: 'Rosa' } });

    // ---- the sign-in Claude follows
    const noAuth = await mcp(null, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
    const www = noAuth.headers.get('www-authenticate') || '';
    ok(noAuth.status === 401 && /resource_metadata="http:\/\/localhost:\d+\/functions\/v1\/mcp\/\.well-known\/oauth-protected-resource"/.test(www), `no sign-in: 401 pointing to the sign-in (${noAuth.status} ${www})`);
    const prm = await http(M('/.well-known/oauth-protected-resource'), { method: 'GET' });
    ok(prm.status === 200 && prm.body.resource === MCP && prm.body.authorization_servers[0] === `${API}/auth/v1`, 'where to sign in: the resource and its sign-in server');
    const bad = await mcp('not.a.token', 'tools/list');
    ok(bad.status === 401 && /invalid_token/.test(bad.headers.get('www-authenticate') || ''), `a refused sign-in: 401 invalid_token (${bad.status})`);

    // ---- the handshake
    const init = await mcp(rosa, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
    ok(init.status === 200 && init.body.result.protocolVersion === '2025-06-18' && /coffee/.test(init.body.result.instructions) && init.body.result.capabilities.tools, 'initialize: version, tools, instructions');
    const init2 = await mcp(rosa, 'initialize', { protocolVersion: '1999-01-01', capabilities: {} });
    ok(init2.body.result.protocolVersion === '2025-06-18', 'an unknown version gets the one this server speaks');
    const note = await mcp(rosa, 'notifications/initialized', null, { notify: true });
    ok(note.status === 202, `a notification: 202 (${note.status})`);
    const list = await mcp(rosa, 'tools/list');
    const names = list.body.result.tools.map(t => t.name).sort().join(',');
    ok(names === 'add_photo,draft_session,get_my_coffees,get_recent_sessions,post_draft,start_photo,update_session', 'the seven tools (no one-step log, no coffee add): ' + names);
    const tl = list.body.result.tools, tdef = n => tl.find(t => t.name === n);
    ok(tdef('draft_session').annotations.readOnlyHint === true && tdef('post_draft').annotations.idempotentHint === true, 'draft_session is marked as saving nothing; post_draft as safe to repeat');
    ok(['draft_session', 'post_draft', 'update_session'].every(n => tdef(n)._meta && tdef(n)._meta.ui && tdef(n)._meta.ui.resourceUri === 'ui://dialed-in/session-card' && tdef(n)._meta['ui/resourceUri'] === 'ui://dialed-in/session-card'), 'drafting, posting and fixing show the card');
    const ins = init.body.result.instructions;
    ok(/Nothing goes to their feed without their yes/.test(ins) && /Always also write the draft out in your reply/.test(ins) && /ask for one/.test(ins) && /Call post_draft only after they tap Post or say yes; never in the same turn/.test(ins) && /stay in their notes/.test(ins) && /ask before using it/.test(ins), 'the instructions: draft first, ask for a missing rating, post only on a yes, vague words stay in notes, ask about an odd photo');
    ok(init.body.result.capabilities.resources, 'it says it has resources (the card)');
    const rl = await mcp(rosa, 'resources/list');
    const res = rl.body.result.resources[0];
    ok(res && res.uri === 'ui://dialed-in/session-card' && res.mimeType === 'text/html;profile=mcp-app', 'the card is listed as an MCP App');
    const rr = await mcp(rosa, 'resources/read', { uri: 'ui://dialed-in/session-card' });
    const rc = rr.body.result && rr.body.result.contents[0];
    ok(rc && rc.mimeType === 'text/html;profile=mcp-app' && /^<!DOCTYPE html>/.test(rc.text) && /Dialed In/.test(rc.text) && rc.text.length > 100000 && rc._meta.ui.csp.resourceDomains[0] === API && rc._meta.ui.prefersBorder === false, 'reading it gives the page, with the SDK inside and photos allowed from storage only (' + (rc ? Math.round(rc.text.length / 1024) + ' KB' : 'none') + ')');
    ok(!/<script[^>]+src=/i.test(rc.text) && !/https?:\/\/(unpkg|cdn)/i.test(rc.text), 'the card loads nothing from outside');
    ok(!rc.text.includes('%%BEACON%%') && rc.text.includes(MCP + '/beacon'), 'the card gets its beacon address');
    const bc = await fetch(M('/beacon?s=drawn&v=abc123&w=390&h=0&dh=612&p=mobile&e=' + encodeURIComponent('<script>x</script> rosa@example.test')));
    ok(bc.status === 200 && bc.headers.get('content-type') === 'image/gif', 'the beacon answers with a tiny picture');
    if (!DENO) {
      const lg = (await http('/__dev/mcp_log', { method: 'GET' })).body;
      const last = lg.filter(x => x.card).pop();
      ok(last && last.card.s === 'drawn' && last.card.h === '0' && last.card.dh === '612' && !/[<>@]/.test(last.card.e), 'the beacon logs the step and sizes, with odd characters taken out: ' + JSON.stringify(last && last.card));
      ok(lg.some(x => x.rpc === 'initialize' && x.client === 'test/1' && x.apps === 'no') && lg.some(x => x.rpc === 'resources/read' && x.uri === 'ui://dialed-in/session-card') && !JSON.stringify(lg).includes(rosa.split('.')[1]), 'calls are logged by name, with whether the client says it shows cards, and never a sign-in');
    }
    const bad2 = await mcp(rosa, 'resources/read', { uri: 'ui://dialed-in/other' });
    ok(bad2.body.error && bad2.body.error.code === -32002, 'any other resource: not found');
    ok(list.body.result.tools.every(t => t.inputSchema && t.inputSchema.type === 'object' && t.annotations), 'every tool has a schema and hints');
    const get = await http(M(''), { method: 'GET', token: rosa });
    ok(get.status === 405, `GET: 405 (no event stream) (${get.status})`);
    const batch = await http(M(''), { token: rosa, body: [{ jsonrpc: '2.0', id: 'a', method: 'ping' }, { jsonrpc: '2.0', id: 'b', method: 'tools/list' }] });
    ok(Array.isArray(batch.body) && batch.body.length === 2 && batch.body[0].id === 'a', 'a batch gets a batch back');

    // ---- coffees
    let r = await tool(rosa, 'get_my_coffees', {});
    ok(r && !r.isError && /No coffees/.test(textOf(r)), 'an empty shelf');
    const geo = await seedCoffee(rosa, 'Rosa', { roaster: 'Onyx Coffee Lab', name: 'Geometry', origin: 'Ethiopia, Colombia', process: 'Washed', roast: 'Light', roastDate: '2026-12-01' });
    const stereo = await seedCoffee(theo, 'Theo', { roaster: 'Heart', name: 'Stereo' });
    const tea = await seedCoffee(rosa, 'Rosa', { kind: 'tea', roaster: 'Rishi', name: 'Jasmine Pearls', teaType: 'Green' });
    r = await tool(rosa, 'add_coffee', { roaster: 'Onyx Coffee Lab', name: 'Geometry' });
    ok(r.isError && /draft_session with new_coffee/.test(textOf(r)), 'the old add_coffee points to adding the coffee inside a draft');

    // ---- a session, field by field
    r = await log(rosa, { coffee_id: geo, method: 'V60', grind: '22', dose_g: 15, yield_g: 250, time_s: 182, temp_c: 94, rating: 4.4,
      taste: { acidity: 7, body: 4 }, flavor_notes: ['blueberry', { name: 'Milk Chocolate', strength: 3 }, 'grape soda'], notes: 'Juicy, a bit thin at the end.' });
    const s1 = r && r.structuredContent && r.structuredContent.session_id;
    ok(s1 && /^Posted to Dialed In \(session_id \d+\)\.\nPour Over, V60 on Onyx Coffee Lab Geometry/.test(textOf(r)) && /seen by Everyone \(notes: Friends, photo: Friends\)/.test(textOf(r)), 'log a session (V60 is Pour Over with the V60 brewer; nobody chose, so Everyone like a new member): ' + textOf(r).split('\n').slice(0, 2).join(' / '));
    let b = (await pull(rosa)).find(e => e.type === 'brew' && e.id === s1);
    ok(b && b.brewer === 'V60', 'the dripper goes where the Log keeps it (brewer)');
    ok(b && b.method === 'Pour Over' && b.beanId === geo && b.grind === '22' && b.dose === 15 && b.yield === 250 && b.time === 182 && b.temp === 94 && b.rating === 4.5, 'its recipe and rating (4.4 rounds to 4.5)');
    ok(b && b.acidity === 7 && b.body === 4 && b.sweetness === 5 && JSON.stringify(b.tasted) === '["acidity","body"]', 'only the sliders described count as tasted');
    ok(b && b.flavorNotes && b.flavorNotes.Blueberry === 2 && b.flavorNotes['Milk chocolate'] === 3 && b.flavorNotes['grape soda'] === 2, 'flavor notes: the wheel\'s words, and others as written');
    ok(b && b.notes === 'Juicy, a bit thin at the end.' && b.owner === 'Rosa' && b.audience === 'everyone' && b.noteAudience === 'friends' && !b.simple, 'notes, owner, who sees it');
    ok((await pull(theo)).some(e => e.type === 'brew' && e.id === s1), 'Theo (who follows her) sees her Everyone session');

    r = await log(rosa, { coffee_id: geo, method: 'cold brew', kind: 'immersion', dose_g: 100, yield_g: 1000, time_s: 64800, who_sees: 'only_me' });
    const s2 = r.structuredContent.session_id;
    b = (await pull(rosa)).find(e => e.type === 'brew' && e.id === s2);
    ok(b && b.method === 'Cold Brew' && b.sub === 'Immersion' && b.time === 18 && b.timeUnit === 'h' && b.audience === 'only_me', 'cold brew: 18 hours, its kind, kept to herself');
    ok(!(await pull(theo)).some(e => e.type === 'brew' && e.id === s2), 'Theo doesn\'t see a session kept to Only me');
    r = await log(rosa, { coffee_id: geo, method: 'café', kind: 'latte', rating: 4, notes: 'Oat latte' });
    const s3 = r.structuredContent.session_id;
    b = (await pull(rosa)).find(e => e.type === 'brew' && e.id === s3);
    ok(b && b.method === 'Café' && b.sub === 'Latte' && b.simple === true && b.audience === 'only_me', 'a café latte: simple, and who sees it follows her last session (Only me)');
    r = await log(rosa, { coffee_id: tea, method: 'gongfu', dose_g: 5, yield_g: 100, temp_c: 90, rating: 4 });
    b = (await pull(rosa)).find(e => e.type === 'brew' && e.id === (r.structuredContent || {}).session_id);
    ok(b && b.method === 'Gongfu' && b.temp === 90, 'a tea session with a tea method');

    // ---- what it turns down
    r = await tool(rosa, 'draft_session', { coffee_id: geo, method: 'siphon' });
    ok(r.isError && /doesn't have "siphon"/.test(textOf(r)), 'an unknown method is refused, with the list');
    r = await tool(rosa, 'draft_session', { coffee_id: tea, method: 'Espresso' });
    ok(r.isError && /tea/.test(textOf(r)), 'a coffee method on a tea is refused');
    r = await tool(rosa, 'draft_session', { coffee_id: stereo, method: 'Espresso' });
    ok(r.isError && /no coffee/.test(textOf(r)), 'someone else\'s coffee is refused');
    r = await tool(rosa, 'draft_session', { coffee_id: geo, method: 'Espresso', rating: 9 });
    ok(r.isError && /out of 5/.test(textOf(r)), 'a rating over 5 is refused');
    r = await log(rosa, { coffee_id: geo, method: 'Espresso', kind: 'double shot', dose_g: 18, yield_g: 36, time_s: 28 });
    b = (await pull(rosa)).find(e => e.type === 'brew' && e.id === (r.structuredContent || {}).session_id);
    ok(b && !b.sub && /isn't one of Espresso's kinds/.test(r.draftText), 'an unknown kind is left out, and said so');

    // ---- fixing one
    r = await tool(rosa, 'update_session', { session_id: s1, rating: 5, notes: 'Even better the second sip.' });
    b = (await pull(rosa)).find(e => e.type === 'brew' && e.id === s1);
    ok(b && b.rating === 5 && b.notes === 'Even better the second sip.' && b.dose === 15 && b.flavorNotes.Blueberry === 2 && b.audience === 'everyone', 'update: only what changed');
    const theoS = await log(theo, { coffee_id: stereo, method: 'Espresso', dose_g: 18, yield_g: 40, time_s: 30, rating: 3 });
    r = await tool(rosa, 'update_session', { session_id: theoS.structuredContent.session_id, rating: 1 });
    ok(r.isError, 'someone else\'s session can\'t be changed');
    b = (await pull(theo)).find(e => e.type === 'brew' && e.id === theoS.structuredContent.session_id);
    ok(b && b.rating === 3, '...and it\'s as he left it');

    // ---- reading
    r = await tool(rosa, 'get_recent_sessions', { limit: 3 });
    ok(r.structuredContent.sessions.length === 3 && r.structuredContent.sessions.every(s => s.coffee), 'recent sessions, newest first');
    r = await tool(rosa, 'get_recent_sessions', { method: 'pour over' });
    ok(r.structuredContent.sessions.length === 1 && r.structuredContent.sessions[0].session_id === s1 && r.structuredContent.sessions[0].taste.acidity === 7, 'filtered by method, with its taste');
    // what Claude reads is the text, so the text carries everything (Maceo's first try, Dec 20: sessions came back as just
    // date, method, coffee and stars)
    const s1line = textOf(await tool(rosa, 'get_recent_sessions', { method: 'pour over' }));
    ok(/^\d+: \d{4}-\d\d-\d\d \d\d:\d\d UTC · Pour Over, V60 on Onyx Coffee Lab Geometry · grind 22, 15 g → 250 g \(1:16\.7\), 182 s, 94°C · 5★ · taste acidity 7, body 4 · flavors Blueberry, Milk chocolate, grape soda · "Even better the second sip\." · seen by Everyone \(notes: Friends, photo: Friends\)$/.test(s1line), 'a session line has the time zone, the whole recipe with ratio, stars, taste, flavors, notes and who sees it: ' + s1line);
    r = await tool(rosa, 'get_my_coffees', {});
    const g = r.structuredContent.coffees.find(c => c.coffee_id === geo);
    ok(g && g.sessions === 4 && g.last_session && r.structuredContent.coffees.every(c => c.coffee_id !== stereo), 'her shelf: her coffees only, with counts and the last recipe');
    const gline = textOf(r).split('\n').find(l => l.startsWith(geo + ':')) || '';
    ok(/Onyx Coffee Lab Geometry · Ethiopia, Colombia · Washed · Light roast · roasted 2026-12-01 \(\d+ days ago\) · 4 sessions · last \d{4}-\d\d-\d\d Espresso: 18 g → 36 g \(1:2\.0\), 28 s, no rating · best \d{4}-\d\d-\d\d Pour Over: grind 22, 15 g → 250 g \(1:16\.7\), 182 s, 94°C, 5★$/.test(gline), 'a coffee line has the bag, the roast date and its age, and the last and best recipes with stars: ' + gline);
    ok(g.best_session && g.best_session.session_id === s1 && g.days_since_roast >= 0, '...and the same in its data');
    const tline = textOf(r).split('\n').find(l => l.startsWith(tea + ':')) || '';
    ok(/Rishi Jasmine Pearls · Green · 1 session · last .* Gongfu: 5 g → 100 g \(1:20\.0\), 90°C, 4★ \(their best on it\)$/.test(tline), 'a tea: its type, and a last session that is also the best: ' + tline);

    // a friend's coffee: Theo follows Rosa, so he can see and brew her bag, as in the app; it joins his shelf, marked as hers
    r = await log(theo, { coffee_id: geo, method: 'Pour Over', dose_g: 15, yield_g: 240, rating: 4 });
    ok(r && !r.isError && /on Onyx Coffee Lab Geometry \(Rosa's\)/.test(textOf(r)), 'logging on a friend\'s coffee he can see: ' + textOf(r).split('\n')[0]);
    r = await tool(theo, 'get_my_coffees', {});
    const tg = r.structuredContent.coffees.find(c => c.coffee_id === geo);
    ok(tg && tg.owner === 'Rosa' && tg.sessions === 1 && /Geometry \(Rosa's\)/.test(textOf(r)), 'it\'s on his shelf now, marked as Rosa\'s, counting only his sessions');
    ok(/on Onyx Coffee Lab Geometry \(Rosa's\)/.test(textOf(await tool(theo, 'get_recent_sessions', { limit: 1 }))), '...and his session says whose coffee it is');
    ok((await tool(rosa, 'get_my_coffees', {})).structuredContent.coffees.find(c => c.coffee_id === geo).sessions === 4, 'her count stays hers');

    // ---- photos
    r = await tool(rosa, 'add_photo', { session_id: s1 });
    const up = r.structuredContent && r.structuredContent.upload_url, tap = r.structuredContent && r.structuredContent.photo_link;
    ok(up && up.startsWith(MCP + '/photo/') && tap && tap.startsWith('https://example.github.io/Dialed-In-/photo/#'), 'a photo: an upload address and a link to tap');
    const ticket = up.split('/photo/')[1], P = t => M('/photo/' + t);
    let p = await http(P(ticket), { method: 'GET', headers: { Origin: 'https://example.github.io' } });
    ok(p.status === 200 && /Pour Over, V60 · Onyx Coffee Lab Geometry/.test(p.body.label) && p.headers.get('access-control-allow-origin'), 'the photo page can read which session it is: ' + (p.body && p.body.label));
    const jpg = Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=', 'base64');
    p = await http(P(ticket), { method: 'PUT', raw: Buffer.from('not an image'), headers: { 'Content-Type': 'text/plain' } });
    ok(p.status === 415, `not a picture: refused (${p.status})`);
    p = await http(P(ticket.slice(0, -2) + 'xx'), { method: 'PUT', raw: jpg, headers: { 'Content-Type': 'image/jpeg' } });
    ok(p.status === 403, `a changed ticket: refused (${p.status})`);
    p = await http(P(ticket), { method: 'PUT', raw: jpg, headers: { 'Content-Type': 'image/jpeg' } });
    ok(p.status === 200 && p.body.ok, `the photo goes in (${p.status} ${JSON.stringify(p.body)})`);
    b = (await pull(rosa)).find(e => e.type === 'brew' && e.id === s1);
    const ppath = b && b.photo && (b.photo.path || b.photo);
    ok(b && b.photo && /^sb:[0-9a-f-]{36}\//.test(String(ppath)) && b.rating === 5 && b.notes === 'Even better the second sip.' && b.audience === 'everyone', 'it\'s on her session, and nothing else changed');
    ok(b && b.photoAudience === 'friends', 'the photo is seen by Friends, like her other sessions\' photos (' + (b && b.photoAudience) + ')');
    const tb = (await pull(theo)).find(e => e.type === 'brew' && e.id === s1);
    ok(tb && !tb.photo, 'Theo (not a friend) doesn\'t get the Friends-only photo');
    r = await tool(rosa, 'update_session', { session_id: s1, rating: 4.5 });
    b = (await pull(rosa)).find(e => e.type === 'brew' && e.id === s1);
    ok(b && b.rating === 4.5 && b.photo && String(b.photo.path || b.photo) === String(ppath), 'fixing it later keeps the photo');
    const tamper = JSON.parse(Buffer.from(ticket.split('.')[0], 'base64url').toString()); tamper.s = theoS.structuredContent.session_id;
    p = await http(P(Buffer.from(JSON.stringify(tamper)).toString('base64url') + '.' + ticket.split('.')[1]), { method: 'PUT', raw: jpg });
    ok(p.status === 403, 'a ticket pointed at someone else\'s session: refused');
    r = await tool(rosa, 'add_photo', { session_id: theoS.structuredContent.session_id });
    ok(r.isError, 'no photo ticket for someone else\'s session');

    // ---- nothing posts without a yes (Maceo, Dec 20: "a pop-up of what the post will look like and then a post button")
    const dc = await seedCoffee(rosa, 'Rosa', { roaster: 'Made-up Roasters', name: 'Draft Test', roast: 'Light' });
    const before = { s: await dbCount("select count(*) from sessions;"), c: await dbCount("select count(*) from coffees;"), ev: (await pull(rosa)).length };
    let d = await tool(rosa, 'draft_session', { coffee_id: dc, method: 'Pour Over', brewer: 'chemex', dose_g: 20, yield_g: 300, time_s: 210, taste: { acidity: 6, sweetness: 7 }, flavor_notes: ['Cherry', 'some fruits'], notes: 'Sweet and clean', timezone: 'America/Chicago' });
    const did = d && d.structuredContent && d.structuredContent.draft_id, dcard = d && d.structuredContent && d.structuredContent.card;
    ok(/^d[a-z0-9]{10}$/.test(did || '') && dcard && dcard.state === 'draft' && dcard.rating === 0 && dcard.photo.state === 'none', 'a draft: an id and a card in the draft state');
    ok(/^Draft, not posted yet \(draft_id d[a-z0-9]{10}\)\.\nPour Over, Chemex on Made-up Roasters Draft Test\n20 g → 300 g \(1:15\.0\), 210 s · No rating yet\ntaste acidity 6, sweetness 7\nflavors Cherry, some fruits\nnotes "Sweet and clean"\nwhen: when it's posted\nseen by .* · photo: none\nWrite this draft out for them in your reply, short \(a card may not show on their device\)\. There's no rating yet: ask for one\. Post it with post_draft only after they say yes/.test(textOf(d)), 'the preview in words: coffee, recipe, no rating yet, taste, flavors, notes, when, who sees, photo, and what to do next:\n' + textOf(d));
    const after = { s: await dbCount("select count(*) from sessions;"), c: await dbCount("select count(*) from coffees;"), ev: (await pull(rosa)).length };
    ok(before.s === after.s && before.c === after.c && before.ev === after.ev, `a draft saves nothing: sessions ${before.s} → ${after.s}, coffees ${before.c} → ${after.c}, her feed ${before.ev} → ${after.ev}`);
    r = await tool(rosa, 'post_draft', { draft_id: 'dzzzzzzzzzz' });
    ok(r.isError && /no draft/.test(textOf(r)), 'a made-up draft id: refused');
    r = await tool(theo, 'post_draft', { draft_id: did });
    ok(r.isError && /no draft/.test(textOf(r)), 'someone else\'s draft: refused');
    d = await tool(rosa, 'draft_session', { draft_id: did, rating: 4.5 });
    const did2 = d.structuredContent && d.structuredContent.draft_id;
    ok(did2 && did2 !== did && d.structuredContent.card.rating === 4.5 && d.structuredContent.card.dose_g === 20 && d.structuredContent.card.brewer === 'Chemex' && /Cherry/.test(textOf(d)), 'changing a draft: a new draft with the rating, the rest kept');
    r = await tool(rosa, 'post_draft', { draft_id: did });
    ok(r.isError && new RegExp(`newer one is ${did2}`).test(textOf(r)), 'the old preview can\'t be posted once it was changed');
    r = await tool(rosa, 'post_draft', { draft_id: did2 });
    const ps = r.structuredContent && r.structuredContent.session_id;
    ok(ps && r.structuredContent.card.state === 'posted' && /^Posted to Dialed In/.test(textOf(r)) && /Link: https:\/\/example\.github\.io\/Dialed-In-\/\?s=/.test(textOf(r)), 'post: posted, with a link');
    b = (await pull(rosa)).find(e => e.type === 'brew' && e.id === ps);
    ok(b && b.beanId === dc && b.method === 'Pour Over' && b.brewer === 'Chemex' && b.dose === 20 && b.yield === 300 && b.time === 210 && b.rating === 4.5 && b.acidity === 6 && b.sweetness === 7 && b.notes === 'Sweet and clean' && b.flavors === 'Cherry,some fruits', 'what posted is exactly the draft');
    r = await tool(rosa, 'post_draft', { draft_id: did2 });
    ok(!r.isError && r.structuredContent.session_id === ps && /^Already posted/.test(textOf(r)), 'posting it again: the same session, nothing new');
    ok(await dbCount("select count(*) from sessions;") === before.s + 1, 'one draft, posted twice: one session');
    await http('/__dev/sql', { method: 'POST', raw: "update internal.connector_drafts set created_at = now() - interval '25 hours' where posted_session is null;", headers: { 'Content-Type': 'text/plain' } });
    d = await tool(rosa, 'draft_session', { coffee_id: dc, method: 'Espresso', rating: 3 });
    await http('/__dev/sql', { method: 'POST', raw: `update internal.connector_drafts set created_at = now() - interval '25 hours' where id = '${d.structuredContent.draft_id}';`, headers: { 'Content-Type': 'text/plain' } });
    r = await tool(rosa, 'post_draft', { draft_id: d.structuredContent.draft_id });
    ok(r.isError && /more than a day old/.test(textOf(r)), 'a draft older than a day: refused');
    r = await tool(rosa, 'log_session', { coffee_id: dc, method: 'Espresso', rating: 4 });
    ok(!r.isError && /^log_session only drafts now: nothing was posted\./.test(textOf(r)) && await dbCount("select count(*) from sessions;") === before.s + 1, 'the old log_session only drafts');

    // a new coffee goes in with the post, not before
    d = await tool(rosa, 'draft_session', { new_coffee: { roaster: 'Made-up Roasters', name: 'Brand New', origin: 'Kenya, Nyeri', process: 'Washed', roast: 'Light', roast_date: '2026-12-10' }, method: 'Pour Over', rating: 4 });
    ok(d.structuredContent.card.coffee.is_new && /on a new coffee: Made-up Roasters Brand New \(it joins their shelf when this posts\)/.test(textOf(d)), 'a new coffee in a draft: shown as new');
    ok(await dbCount("select count(*) from coffees;") === before.c, '...and not added yet');
    r = await tool(rosa, 'post_draft', { draft_id: d.structuredContent.draft_id });
    const nb = (await pull(rosa)).find(e => e.type === 'bean' && e.name === 'Brand New');
    ok(nb && nb.roaster === 'Made-up Roasters' && nb.origin === 'Kenya, Nyeri' && nb.process === 'Washed' && nb.roastDate === '2026-12-10' && nb.owner === 'Rosa' && (await pull(rosa)).some(e => e.type === 'brew' && e.id === r.structuredContent.session_id && e.beanId === nb.id), 'posting adds the coffee like the app does, with the session on it');
    await tool(rosa, 'post_draft', { draft_id: d.structuredContent.draft_id });
    ok(await dbCount("select count(*) from coffees where name = 'Brand New';") === 1, 'posting again doesn\'t add it twice');
    d = await tool(rosa, 'draft_session', { new_coffee: { roaster: 'made-up roasters', name: 'BRAND NEW' }, method: 'Pour Over' });
    ok(!d.structuredContent.card.coffee.is_new && /on Made-up Roasters Brand New$/m.test(textOf(d)), 'a "new" coffee that\'s already on the shelf: that one');

    // a photo in the preview: uploaded first, attached when it posts
    r = await tool(rosa, 'draft_session', { coffee_id: dc, method: 'Espresso', photo_id: 'nothere1234' });
    ok(r.isError && /hasn't arrived/.test(textOf(r)), 'a photo that wasn\'t uploaded: says so');
    r = await tool(rosa, 'start_photo', {});
    const pid = r.structuredContent && r.structuredContent.photo_id, pup = r.structuredContent && r.structuredContent.upload_url;
    ok(/^[a-z0-9]{10}$/.test(pid || '') && pup && /exif_transpose/.test(textOf(r)) && /curl -sS -X PUT --data-binary/.test(textOf(r)), 'start_photo: an upload address, a photo_id, how to shrink and send it');
    const pupT = pup.split('/photo/')[1];
    p = await http(P(pupT), { method: 'GET' });
    ok(p.status === 200 && p.body.label === 'your next post', 'the upload address is for their next post');
    p = await http(P(pupT), { method: 'PUT', raw: jpg, headers: { 'Content-Type': 'image/jpeg' } });
    ok(p.status === 200 && p.body.ok && p.body.photo_id === pid, 'the photo goes in, waiting for its draft');
    r = await tool(theo, 'draft_session', { coffee_id: geo, method: 'Pour Over', photo_id: pid });
    ok(r.isError && /hasn't arrived/.test(textOf(r)), 'someone else\'s photo_id: not his');
    d = await tool(rosa, 'draft_session', { coffee_id: dc, method: 'Espresso', dose_g: 18, yield_g: 36, time_s: 28, rating: 4, photo_id: pid });
    const pc = d.structuredContent && d.structuredContent.card;
    ok(pc && pc.photo.state === 'attached' && /^http:\/\/localhost:\d+\/storage\/v1\/object\/sign\/photos\//.test(pc.photo.url || '') && /photo: attached/.test(textOf(d)), 'the preview shows the photo (a short-lived link)');
    const img = await fetch(pc.photo.url);
    ok(img.status === 200 && Buffer.from(await img.arrayBuffer()).equals(jpg), 'that link gives the very photo');
    r = await tool(rosa, 'post_draft', { draft_id: d.structuredContent.draft_id });
    b = (await pull(rosa)).find(e => e.type === 'brew' && e.id === r.structuredContent.session_id);
    const uidR = JSON.parse(Buffer.from(rosa.split('.')[1], 'base64url').toString()).sub;
    ok(b && b.photo && String(b.photo.path || b.photo) === `sb:${uidR}/c${pid}.jpg` && r.structuredContent.card.photo.url, 'posted with the photo on it, and the posted card shows it');

    // times in their own clock
    r = await tool(rosa, 'get_recent_sessions', { limit: 1, timezone: 'America/Chicago' });
    ok(/^\d+: \d{4}-\d\d-\d\d \d\d:\d\d CST · /.test(textOf(r)), 'with their time zone: times read in it (CST)');
    r = await tool(rosa, 'get_recent_sessions', { limit: 1, timezone: 'Not/AZone' });
    ok(/^\d+: \d{4}-\d\d-\d\d \d\d:\d\d UTC · /.test(textOf(r)), 'an unknown zone: UTC, labelled');
    d = await tool(rosa, 'draft_session', { coffee_id: dc, method: 'Espresso', brewed_at: '2026-12-20T09:30:00-06:00', timezone: 'America/Chicago' });
    ok(/when: 2026-12-20 09:30 CST/.test(textOf(d)), 'a time they gave, read back in their zone');
  } catch (e) { fail++; console.log('CRASH', e && e.stack || e); }
  finally { server.kill(); if (deno) deno.kill(); }
  if (errs.trim()) console.log('stand-in errors:', errs.slice(0, 400));
  if (DENO && (fail || /error/i.test(denoLog))) console.log('connector log:', denoLog.slice(0, 1500));
  console.log(fail ? `${fail} of ${pass + fail} connector checks FAILED` : `all ${pass} connector checks passed`);
  process.exit(fail ? 1 : 0);
})();
