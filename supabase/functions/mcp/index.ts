// mcp: the Dialed In connector for Claude (v21.17). The web side is ../_shared/mcp_http.mjs (shared with the local
// stand-in and the tests); this file only gives it the database and storage. Deployed by the supabase-connect workflow,
// with --no-verify-jwt: Claude's first call comes without a sign-in (the 401 tells it where to sign in), and every call
// with one is checked by the database itself (PostgREST verifies the token; the functions use auth.uid()).
// A photo sent through its one-time ticket has no sign-in: the ticket is signed here and names the person, and the save
// runs as that person (push_event, the same rules as the app).
import postgres from 'npm:postgres@3.4.4';
import { handleMcp } from '../_shared/mcp_http.mjs';
import vocab from '../_shared/vocab.mjs';

const BASE = Deno.env.get('SUPABASE_URL')!;
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const SITE = Deno.env.get('DIALED_SITE') || 'https://maceopmh-droid.github.io/Dialed-In-';
const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, { prepare: false, max: 2 });

async function rpc(token: string, fn: string, args: unknown) {
  const r = await fetch(`${BASE}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: ANON, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(args || {}) });
  const text = await r.text();
  if (!r.ok) { let msg = text; try { const j = JSON.parse(text); msg = j.message || j.msg || text; } catch (_e) { /* as is */ } throw Object.assign(new Error(msg), { status: r.status }); }
  return text ? JSON.parse(text) : null;
}

// a database call as one person (the same claims PostgREST would set), in its own transaction
function asUser(uid: string) {
  // deno-lint-ignore no-explicit-any
  const run = (q: (tx: any) => Promise<unknown>) => sql.begin(async (tx) => {
    const claims = JSON.stringify({ sub: uid, role: 'authenticated' });
    await tx`select set_config('request.jwt.claims', ${claims}, true), set_config('request.jwt.claim.sub', ${uid}, true), set_config('role', 'authenticated', true)`;
    await tx.unsafe('set local role authenticated');
    return q(tx);
  });
  return {
    // deno-lint-ignore no-explicit-any
    pull: () => run(async (tx) => ((await tx`select pull_events() as r`) as any)[0].r),
    // deno-lint-ignore no-explicit-any
    profile: () => run(async (tx) => ((await tx`select my_profile() as r`) as any)[0].r),
    // deno-lint-ignore no-explicit-any
    push: (ev: unknown) => run(async (tx) => ((await tx`select push_event(${sql.json(ev as never)}) as r`) as any)[0].r),
  };
}

async function putPhoto(name: string, bytes: Uint8Array<ArrayBuffer>, mime: string) {
  const r = await fetch(`${BASE}/storage/v1/object/photos/${name.split('/').map(encodeURIComponent).join('/')}`, {
    method: 'POST', headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'Content-Type': mime, 'x-upsert': 'true' }, body: bytes });
  if (!r.ok) throw new Error(`storage ${r.status}`);
}

Deno.serve((req) => handleMcp(req, {
  publicUrl: `${BASE}/functions/v1/mcp`, authServer: `${BASE}/auth/v1`, site: SITE, vocab, rpc, asUser, putPhoto,
  secret: `dialed-in-photo-ticket:${SERVICE}`,
}));
