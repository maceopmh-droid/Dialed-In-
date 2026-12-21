// mcp: the Dialed In connector for Claude (v21.17). The web side is ../_shared/mcp_http.mjs (shared with the local
// stand-in and the tests); this file only gives it the database and storage. Deployed by the supabase-connect workflow,
// with --no-verify-jwt: Claude's first call comes without a sign-in (the 401 tells it where to sign in), and every call
// with one is checked by the database itself (PostgREST verifies the token; the functions use auth.uid()).
// A photo sent through its one-time ticket has no sign-in: the ticket is signed here and names the person, and the save
// runs as that person (push_event, the same rules as the app).
import postgres from 'npm:postgres@3.4.4';
import { handleMcp } from '../_shared/mcp_http.mjs';
import vocab from '../_shared/vocab.mjs';
import card from '../_shared/card.mjs';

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

// drafts (draft_session → post_draft), kept here so a draft can't change between the preview and the post
const drafts = {
  save: async (uid: string, id: string, data: unknown) => {
    await sql`insert into internal.connector_drafts (id, owner_id, data) values (${id}, ${uid}, ${sql.json(data as never)}) on conflict (id) do nothing`;
    await sql`delete from internal.connector_drafts where created_at < now() - interval '7 days'`;
  },
  get: async (uid: string, id: string) => {
    // deno-lint-ignore no-explicit-any
    const r: any[] = await sql`select data, created_at, posted_session from internal.connector_drafts where id = ${id} and owner_id = ${uid}`;
    return r[0] ? { data: r[0].data, created_at: new Date(r[0].created_at).toISOString(), posted_session: r[0].posted_session } : null;
  },
  patch: async (uid: string, id: string, obj: unknown) => { await sql`update internal.connector_drafts set data = data || ${sql.json(obj as never)} where id = ${id} and owner_id = ${uid}`; },
  posted: async (uid: string, id: string, sid: string) => { await sql`update internal.connector_drafts set posted_session = ${sid}, posted_at = now() where id = ${id} and owner_id = ${uid}`; },
};

// short-lived links to photos, as the person (storage's own rules decide)
async function sign(token: string, names: string[], seconds: number) {
  const r = await fetch(`${BASE}/storage/v1/object/sign/photos`, { method: 'POST', headers: { apikey: ANON, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ expiresIn: seconds, paths: names }) });
  if (!r.ok) return names.map(() => null);
  const j = await r.json();
  // deno-lint-ignore no-explicit-any
  return names.map((n, k) => { const x: any = (Array.isArray(j) ? j : []).find((y: any) => y && y.path === n) || (Array.isArray(j) ? j[k] : null); return x && x.signedURL && !x.error ? `${BASE}/storage/v1${x.signedURL[0] === '/' ? '' : '/'}${x.signedURL}` : null; });
}

Deno.serve((req) => handleMcp(req, {
  publicUrl: `${BASE}/functions/v1/mcp`, authServer: `${BASE}/auth/v1`, site: SITE, vocab, rpc, asUser, putPhoto, drafts, sign, card,
  log: (o: unknown) => console.log(JSON.stringify(o)),   // (the function's own log: which calls, and how far the card got; nothing personal)
  secret: `dialed-in-photo-ticket:${SERVICE}`,
}));
