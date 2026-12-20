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
    ok(names === 'add_coffee,add_photo,get_my_coffees,get_recent_sessions,log_session,update_session', 'the six tools: ' + names);
    ok(list.body.result.tools.every(t => t.inputSchema && t.inputSchema.type === 'object' && t.annotations), 'every tool has a schema and hints');
    const get = await http(M(''), { method: 'GET', token: rosa });
    ok(get.status === 405, `GET: 405 (no event stream) (${get.status})`);
    const batch = await http(M(''), { token: rosa, body: [{ jsonrpc: '2.0', id: 'a', method: 'ping' }, { jsonrpc: '2.0', id: 'b', method: 'tools/list' }] });
    ok(Array.isArray(batch.body) && batch.body.length === 2 && batch.body[0].id === 'a', 'a batch gets a batch back');

    // ---- coffees
    let r = await tool(rosa, 'get_my_coffees', {});
    ok(r && !r.isError && /No coffees/.test(textOf(r)), 'an empty shelf');
    r = await tool(rosa, 'add_coffee', { roaster: 'Onyx Coffee Lab', name: 'Geometry', origin: 'Ethiopia, Colombia', process: 'Washed', roast: 'Light', roast_date: '2026-12-01' });
    const geo = r && r.structuredContent && r.structuredContent.coffee_id;
    ok(geo && !r.structuredContent.existing, 'add a coffee');
    r = await tool(rosa, 'add_coffee', { roaster: 'onyx coffee lab', name: 'GEOMETRY' });
    ok(r.structuredContent.existing && r.structuredContent.coffee_id === geo, 'the same coffee again: the one already there');
    const cbean = (await pull(rosa)).find(e => e.type === 'bean' && e.id === geo);
    ok(cbean && cbean.roaster === 'Onyx Coffee Lab' && cbean.origin === 'Ethiopia, Colombia' && cbean.roastDate === '2026-12-01' && cbean.owner === 'Rosa', 'the coffee is saved like the app saves one');
    r = await tool(theo, 'add_coffee', { roaster: 'Heart', name: 'Stereo' });
    const stereo = r.structuredContent.coffee_id;
    r = await tool(rosa, 'add_coffee', { kind: 'tea', roaster: 'Rishi', name: 'Jasmine Pearls', tea_type: 'green' });
    const tea = r.structuredContent.coffee_id;

    // ---- a session, field by field
    r = await tool(rosa, 'log_session', { coffee_id: geo, method: 'V60', grind: '22', dose_g: 15, yield_g: 250, time_s: 182, temp_c: 94, rating: 4.4,
      taste: { acidity: 7, body: 4 }, flavor_notes: ['blueberry', { name: 'Milk Chocolate', strength: 3 }, 'grape soda'], notes: 'Juicy, a bit thin at the end.' });
    const s1 = r && r.structuredContent && r.structuredContent.session_id;
    ok(s1 && /Logged: Pour Over/.test(textOf(r)) && /Who sees it: Everyone/.test(textOf(r)), 'log a session (V60 is Pour Over; nobody chose, so Everyone like a new member): ' + textOf(r).split('\n')[0]);
    let b = (await pull(rosa)).find(e => e.type === 'brew' && e.id === s1);
    ok(b && b.method === 'Pour Over' && b.beanId === geo && b.grind === '22' && b.dose === 15 && b.yield === 250 && b.time === 182 && b.temp === 94 && b.rating === 4.5, 'its recipe and rating (4.4 rounds to 4.5)');
    ok(b && b.acidity === 7 && b.body === 4 && b.sweetness === 5 && JSON.stringify(b.tasted) === '["acidity","body"]', 'only the sliders described count as tasted');
    ok(b && b.flavorNotes && b.flavorNotes.Blueberry === 2 && b.flavorNotes['Milk chocolate'] === 3 && b.flavorNotes['grape soda'] === 2, 'flavor notes: the wheel\'s words, and others as written');
    ok(b && b.notes === 'Juicy, a bit thin at the end.' && b.owner === 'Rosa' && b.audience === 'everyone' && b.noteAudience === 'friends' && !b.simple, 'notes, owner, who sees it');
    ok((await pull(theo)).some(e => e.type === 'brew' && e.id === s1), 'Theo (who follows her) sees her Everyone session');

    r = await tool(rosa, 'log_session', { coffee_id: geo, method: 'cold brew', kind: 'immersion', dose_g: 100, yield_g: 1000, time_s: 64800, who_sees: 'only_me' });
    const s2 = r.structuredContent.session_id;
    b = (await pull(rosa)).find(e => e.type === 'brew' && e.id === s2);
    ok(b && b.method === 'Cold Brew' && b.sub === 'Immersion' && b.time === 18 && b.timeUnit === 'h' && b.audience === 'only_me', 'cold brew: 18 hours, its kind, kept to herself');
    ok(!(await pull(theo)).some(e => e.type === 'brew' && e.id === s2), 'Theo doesn\'t see a session kept to Only me');
    r = await tool(rosa, 'log_session', { coffee_id: geo, method: 'café', kind: 'latte', rating: 4, notes: 'Oat latte' });
    const s3 = r.structuredContent.session_id;
    b = (await pull(rosa)).find(e => e.type === 'brew' && e.id === s3);
    ok(b && b.method === 'Café' && b.sub === 'Latte' && b.simple === true && b.audience === 'only_me', 'a café latte: simple, and who sees it follows her last session (Only me)');
    r = await tool(rosa, 'log_session', { coffee_id: tea, method: 'gongfu', dose_g: 5, yield_g: 100, temp_c: 90, rating: 4 });
    b = (await pull(rosa)).find(e => e.type === 'brew' && e.id === (r.structuredContent || {}).session_id);
    ok(b && b.method === 'Gongfu' && b.temp === 90, 'a tea session with a tea method');

    // ---- what it turns down
    r = await tool(rosa, 'log_session', { coffee_id: geo, method: 'siphon' });
    ok(r.isError && /doesn't have "siphon"/.test(textOf(r)), 'an unknown method is refused, with the list');
    r = await tool(rosa, 'log_session', { coffee_id: tea, method: 'Espresso' });
    ok(r.isError && /tea/.test(textOf(r)), 'a coffee method on a tea is refused');
    r = await tool(rosa, 'log_session', { coffee_id: stereo, method: 'Espresso' });
    ok(r.isError && /no coffee/.test(textOf(r)), 'someone else\'s coffee is refused');
    r = await tool(rosa, 'log_session', { coffee_id: geo, method: 'Espresso', rating: 9 });
    ok(r.isError && /out of 5/.test(textOf(r)), 'a rating over 5 is refused');
    r = await tool(rosa, 'log_session', { coffee_id: geo, method: 'Espresso', kind: 'double shot', dose_g: 18, yield_g: 36, time_s: 28 });
    b = (await pull(rosa)).find(e => e.type === 'brew' && e.id === (r.structuredContent || {}).session_id);
    ok(b && !b.sub && /isn't one of Espresso's kinds/.test(textOf(r)), 'an unknown kind is left out, and said so');

    // ---- fixing one
    r = await tool(rosa, 'update_session', { session_id: s1, rating: 5, notes: 'Even better the second sip.' });
    b = (await pull(rosa)).find(e => e.type === 'brew' && e.id === s1);
    ok(b && b.rating === 5 && b.notes === 'Even better the second sip.' && b.dose === 15 && b.flavorNotes.Blueberry === 2 && b.audience === 'everyone', 'update: only what changed');
    const theoS = await tool(theo, 'log_session', { coffee_id: stereo, method: 'Espresso', dose_g: 18, yield_g: 40, time_s: 30, rating: 3 });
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
    ok(/^\d+: \d{4}-\d\d-\d\d \d\d:\d\d UTC · Pour Over on Onyx Coffee Lab Geometry · grind 22, 15 g → 250 g \(1:16\.7\), 182 s, 94°C · 5★ · taste acidity 7, body 4 · flavors Blueberry, Milk chocolate, grape soda · "Even better the second sip\." · seen by Everyone$/.test(s1line), 'a session line has the time zone, the whole recipe with ratio, stars, taste, flavors, notes and who sees it: ' + s1line);
    r = await tool(rosa, 'get_my_coffees', {});
    const g = r.structuredContent.coffees.find(c => c.coffee_id === geo);
    ok(g && g.sessions === 4 && g.last_session && r.structuredContent.coffees.every(c => c.coffee_id !== stereo), 'her shelf: her coffees only, with counts and the last recipe');
    const gline = textOf(r).split('\n').find(l => l.startsWith(geo + ':')) || '';
    ok(/Onyx Coffee Lab Geometry · Ethiopia, Colombia · Washed · Light roast · roasted 2026-12-01 \(\d+ days ago\) · 4 sessions · last \d{4}-\d\d-\d\d Espresso: 18 g → 36 g \(1:2\.0\), 28 s, no rating · best \d{4}-\d\d-\d\d Pour Over: grind 22, 15 g → 250 g \(1:16\.7\), 182 s, 94°C, 5★$/.test(gline), 'a coffee line has the bag, the roast date and its age, and the last and best recipes with stars: ' + gline);
    ok(g.best_session && g.best_session.session_id === s1 && g.days_since_roast >= 0, '...and the same in its data');
    const tline = textOf(r).split('\n').find(l => l.startsWith(tea + ':')) || '';
    ok(/Rishi Jasmine Pearls · Green · 1 session · last .* Gongfu: 5 g → 100 g \(1:20\.0\), 90°C, 4★ \(their best on it\)$/.test(tline), 'a tea: its type, and a last session that is also the best: ' + tline);

    // a friend's coffee: Theo follows Rosa, so he can see and brew her bag, as in the app; it joins his shelf, marked as hers
    r = await tool(theo, 'log_session', { coffee_id: geo, method: 'Pour Over', dose_g: 15, yield_g: 240, rating: 4 });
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
    ok(p.status === 200 && /Pour Over · Onyx Coffee Lab Geometry/.test(p.body.label) && p.headers.get('access-control-allow-origin'), 'the photo page can read which session it is: ' + (p.body && p.body.label));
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
  } catch (e) { fail++; console.log('CRASH', e && e.stack || e); }
  finally { server.kill(); if (deno) deno.kill(); }
  if (errs.trim()) console.log('stand-in errors:', errs.slice(0, 400));
  if (DENO && (fail || /error/i.test(denoLog))) console.log('connector log:', denoLog.slice(0, 1500));
  console.log(fail ? `${fail} of ${pass + fail} connector checks FAILED` : `all ${pass} connector checks passed`);
  process.exit(fail ? 1 : 0);
})();
