// pgsync: `psql -Atq -v ON_ERROR_STOP=1` (SQL on stdin) without starting psql for every call.
//
// The server tests and the stand-in (dev_server.js) send hundreds of small SQL calls. Starting psql for each one
// cost ~30 ms, most of a test run. This talks to Postgres directly (a fresh connection per call, so every call is a
// new session exactly as with psql) and answers synchronously, like execSync did:
//   - the SQL is split into statements the way psql splits it, and each statement runs on its own (autocommit),
//     stopping at the first error (ON_ERROR_STOP): what ran before the error stays done, as with psql
//   - stdout is psql's unaligned, tuples-only output: a row per line, fields joined by "|", NULL as empty
//   - an error throws with .stderr in psql's words ("ERROR:  ..." and its DETAIL, HINT, CONTEXT lines; with verbose,
//     "ERROR:  <code>: ..." and LOCATION, as \set VERBOSITY verbose prints) and .status 3. (psql also draws
//     "LINE 1: ..." with a caret under a syntax error; that part is left out.)
// Anything psql would treat specially (a backslash command, a :VARIABLE, COPY ... STDIN/STDOUT, BEGIN ATOMIC, a
// quote left open) and a server that wants a password go to the real psql instead, so nothing changes meaning.
// DIALED_PSQL=spawn uses the real psql for every call (to compare, or if something here ever looks wrong).
//
//   const { psql } = require('./lib/pgsync');
//   psql({ host, user, db }, 'select 1;')          // -> '1\n'  (callers .trim() as before)
//   psql({ host, user, db, verbose: true }, sql)   // errors as \set VERBOSITY verbose prints them
'use strict';
const { Worker, isMainThread, parentPort, workerData, MessageChannel, receiveMessageOnPort } = require('worker_threads');
const { execFileSync } = require('child_process');

// ---------------------------------------------------------------- splitting, as psql does
const ID_START = /[A-Za-z_\u0080-￿]/, ID_CONT = /[A-Za-z0-9_$\u0080-￿]/, VAR_CHAR = /[A-Za-z0-9_\u0080-￿]/;
const DOLLAR = /^\$(?:[A-Za-z_\u0080-￿][A-Za-z0-9_\u0080-￿]*)?\$/;

// -> { stmts: [text, ...] } or { fallback: why }
function split(sql) {
  if (/\bbegin\s+atomic\b/i.test(sql)) return { fallback: 'BEGIN ATOMIC' };
  if (/\bcopy\b[\s\S]*\b(?:stdin|stdout)\b/i.test(sql)) return { fallback: 'COPY with STDIN/STDOUT' };
  const n = sql.length, stmts = [];
  let i = 0, start = 0, depth = 0, real = false;   // real: the statement so far has more than spaces and comments
  const quoted = (from, q, backslash) => {   // from = index of the opening quote; returns the index after the closing one, or -1
    let k = from + 1;
    for (;;) {
      if (k >= n) return -1;
      const ch = sql[k];
      if (backslash && ch === '\\') { k += 2; continue; }
      if (ch === q) { if (sql[k + 1] === q) { k += 2; continue; } return k + 1; }
      k++;
    }
  };
  while (i < n) {
    const c = sql[i], d = sql[i + 1];
    if (c === '\n' || c === ' ' || c === '\t' || c === '\r' || c === '\f' || c === '\v') { i++; continue; }
    if (c === '-' && d === '-') { const e = sql.indexOf('\n', i); i = e < 0 ? n : e; continue; }
    if (c === '/' && d === '*') {
      let k = i + 2, lvl = 1;
      while (k < n && lvl) { if (sql[k] === '/' && sql[k + 1] === '*') { lvl++; k += 2; } else if (sql[k] === '*' && sql[k + 1] === '/') { lvl--; k += 2; } else k++; }
      if (lvl) return { fallback: 'an open comment' };
      i = k; continue;
    }
    if (c === '\\') return { fallback: 'a backslash command' };
    if (c === ';' && depth === 0) {
      if (real) stmts.push(sql.slice(start, i + 1));
      start = i + 1; real = false; i++; continue;
    }
    real = true;
    if (c === '(') { depth++; i++; continue; }
    if (c === ')') { if (depth > 0) depth--; i++; continue; }
    if (c === "'") { const e = quoted(i, "'", false); if (e < 0) return { fallback: 'an open quote' }; i = e; continue; }
    if (c === '"') { const e = quoted(i, '"', false); if (e < 0) return { fallback: 'an open quote' }; i = e; continue; }
    if (c === '$') {
      const m = DOLLAR.exec(sql.slice(i, i + 200));
      if (m) {
        const e = sql.indexOf(m[0], i + m[0].length);
        if (e < 0) return { fallback: 'an open $$ quote' };
        i = e + m[0].length; continue;
      }
      i++; while (i < n && /[0-9]/.test(sql[i])) i++;   // $1
      continue;
    }
    if (c === ':') {
      if (d === ':') { i += 2; continue; }   // a cast
      let k = i + 1;
      if (d === "'" || d === '"') {   // :'var' / :"var"
        const e = sql.indexOf(d, i + 2);
        if (e > 0 && /^[A-Za-z0-9_]+$/.test(sql.slice(i + 2, e)) && /^[A-Z][A-Z0-9_]*$/.test(sql.slice(i + 2, e))) return { fallback: 'a psql variable' };
        i++; continue;
      }
      while (k < n && VAR_CHAR.test(sql[k])) k++;
      if (k > i + 1 && /^[A-Z][A-Z0-9_]*$/.test(sql.slice(i + 1, k))) return { fallback: 'a psql variable' };   // psql's own variables are all upper case
      i++; continue;
    }
    if (ID_START.test(c)) {
      // E'..' (backslash escapes), U&'..', B'..', X'..', N'..' start a string only at the start of a word
      if ((c === 'e' || c === 'E') && d === "'") { const e = quoted(i + 1, "'", true); if (e < 0) return { fallback: 'an open quote' }; i = e; continue; }
      if ((c === 'u' || c === 'U') && d === '&' && (sql[i + 2] === "'" || sql[i + 2] === '"')) { const e = quoted(i + 2, sql[i + 2], false); if (e < 0) return { fallback: 'an open quote' }; i = e; continue; }
      let k = i + 1; while (k < n && ID_CONT.test(sql[k])) k++;
      i = k; continue;
    }
    if (c >= '0' && c <= '9') { let k = i + 1; while (k < n && /[0-9A-Za-z_.]/.test(sql[k])) k++; i = k; continue; }
    i++;
  }
  if (real) stmts.push(sql.slice(start));
  return { stmts };
}

// ---------------------------------------------------------------- the real psql (fallback, and DIALED_PSQL=spawn)
function spawnPsql(conn, sql, verbose) {
  const args = ['-h', conn.host, '-U', conn.user || 'postgres', '-d', conn.db, '-Atq', '-v', 'ON_ERROR_STOP=1'];
  if (verbose) args.push('-v', 'VERBOSITY=verbose');
  return execFileSync('psql', args, { input: (verbose ? '\\set VERBOSITY verbose\n' : '') + sql, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['pipe', 'pipe', 'pipe'] });
}

// ---------------------------------------------------------------- the main thread: a synchronous call into the worker
let W = null, noFast = process.env.DIALED_PSQL === 'spawn' ? 'DIALED_PSQL=spawn' : null;
const stats = { fast: 0, spawned: 0, why: {} };
function worker() {
  if (W) return W;
  const { port1, port2 } = new MessageChannel();
  const flag = new Int32Array(new SharedArrayBuffer(4));
  const w = new Worker(__filename, { workerData: { port: port2, flag }, transferList: [port2] });
  w.unref();
  W = { w, port: port1, flag };
  return W;
}
function call(req) {
  const w = worker();
  Atomics.store(w.flag, 0, 0);
  w.w.postMessage(req);
  if (Atomics.wait(w.flag, 0, 0, 30 * 60 * 1000) === 'timed-out') throw new Error('pgsync: no answer from the database helper in 30 minutes');
  const m = receiveMessageOnPort(w.port);
  if (!m) throw new Error('pgsync: the database helper answered nothing');
  return m.message;
}

function psql(conn, sql, opts = {}) {
  const verbose = !!(opts.verbose || conn.verbose);
  const slow = why => { stats.spawned++; stats.why[why] = (stats.why[why] || 0) + 1; return spawnPsql(conn, sql, verbose); };
  if (noFast) return slow(noFast);
  const sp = split(String(sql));
  if (sp.fallback) return slow(sp.fallback);
  const r = call({ host: conn.host, user: conn.user || 'postgres', db: conn.db, stmts: sp.stmts, verbose });
  if (r.fallback) { noFast = r.fallback; return slow(r.fallback); }   // e.g. the server wants a password: psql from here on
  stats.fast++;
  if (r.status) {
    const e = new Error(`Command failed: psql -d ${conn.db}\n${r.stderr}`);
    e.status = r.status; e.stderr = r.stderr; e.stdout = r.stdout; e.output = [null, r.stdout, r.stderr];
    throw e;
  }
  return r.stdout;
}

// ---------------------------------------------------------------- the worker: Postgres's wire protocol, simple queries
function workerMain() {
  const net = require('net'), path = require('path');
  const { port, flag } = workerData;
  const answer = res => { port.postMessage(res); Atomics.store(flag, 0, 1); Atomics.notify(flag, 0); };

  function connect(host) {
    const pgPort = Number(process.env.PGPORT || 5432);
    return host.startsWith('/') ? net.connect(path.join(host, `.s.PGSQL.${pgPort}`)) : net.connect({ host, port: pgPort });
  }
  // a reader that hands out whole backend messages: { type, body }
  function reader(sock) {
    let buf = Buffer.alloc(0), waiting = null, failed = null;
    const msgs = [];
    const pump = () => {
      while (buf.length >= 5) {
        const len = buf.readInt32BE(1);
        if (buf.length < 1 + len) break;
        msgs.push({ type: String.fromCharCode(buf[0]), body: buf.subarray(5, 1 + len) });
        buf = buf.subarray(1 + len);
      }
      if (waiting && (msgs.length || failed)) { const w = waiting; waiting = null; w(); }
    };
    sock.on('data', d => { buf = buf.length ? Buffer.concat([buf, d]) : d; pump(); });
    sock.on('error', e => { failed = e; pump(); });
    sock.on('close', () => { failed = failed || new Error('the server closed the connection'); pump(); });
    return () => new Promise((resolve, reject) => {
      const go = () => msgs.length ? resolve(msgs.shift()) : failed ? reject(failed) : (waiting = go);
      go();
    });
  }
  const msg = (type, body) => { const b = Buffer.alloc(5 + body.length); b.write(type, 0, 'latin1'); b.writeInt32BE(4 + body.length, 1); body.copy(b, 5); return b; };
  const cstr = s => Buffer.from(s + '\0', 'utf8');
  function fields(body) {   // ErrorResponse / NoticeResponse
    const f = {}; let k = 0;
    while (k < body.length && body[k] !== 0) { const code = String.fromCharCode(body[k]); const e = body.indexOf(0, k + 1); f[code] = body.toString('utf8', k + 1, e); k = e + 1; }
    return f;
  }
  // psql's words for an error or notice (default verbosity, or \set VERBOSITY verbose)
  function words(f, verbose) {
    let s = `${f.S || f.V}:  ${verbose && f.C ? f.C + ': ' : ''}${f.M || ''}\n`;
    if (f.D) s += `DETAIL:  ${f.D}\n`;
    if (f.H) s += `HINT:  ${f.H}\n`;
    if (f.W && (f.V || f.S) !== 'NOTICE' && (f.V || f.S) !== 'WARNING' && (f.V || f.S) !== 'INFO' && (f.V || f.S) !== 'LOG' && (f.V || f.S) !== 'DEBUG') s += `CONTEXT:  ${f.W}\n`;   // (SHOW_CONTEXT=errors)
    if (verbose && (f.R || f.F)) s += `LOCATION:  ${f.R || ''}${f.F ? ', ' + f.F + ':' + (f.L || '') : ''}\n`;
    return s;
  }

  async function handle(req) {
    const sock = connect(req.host); sock.setNoDelay(true);
    const next = reader(sock);
    let stdout = '', stderr = '', sent = false;
    try {
      await new Promise((resolve, reject) => { sock.once('connect', resolve); sock.once('error', reject); });
      const params = ['user', req.user, 'database', req.db, 'application_name', process.env.PGAPPNAME || 'psql', 'client_encoding', 'UTF8'];
      if (process.env.PGOPTIONS) params.push('options', process.env.PGOPTIONS);
      if (process.env.PGDATESTYLE) params.push('datestyle', process.env.PGDATESTYLE);
      if (process.env.PGTZ) params.push('timezone', process.env.PGTZ);
      const body = Buffer.concat([Buffer.from([0, 3, 0, 0]), ...params.map(cstr), Buffer.from([0])]);
      const head = Buffer.alloc(4); head.writeInt32BE(4 + body.length);
      sock.write(Buffer.concat([head, body]));
      for (;;) {   // sign-in
        const m = await next();
        if (m.type === 'R') { if (m.body.readInt32BE(0) !== 0) return { fallback: 'the server asks for a password' }; continue; }
        if (m.type === 'E') { const f = fields(m.body); return { status: 2, stdout: '', stderr: `psql: error: connection to server failed: ${f.S || 'FATAL'}:  ${f.M}\n` }; }
        if (m.type === 'Z') break;
      }
      for (const st of req.stmts) {
        sent = true;
        sock.write(msg('Q', cstr(st)));
        let rows = null, err = null;
        for (;;) {
          const m = await next();
          if (m.type === 'T') rows = [];
          else if (m.type === 'D') {
            const nf = m.body.readInt16BE(0); let k = 2; const vals = [];
            for (let j = 0; j < nf; j++) { const len = m.body.readInt32BE(k); k += 4; if (len < 0) vals.push(''); else { vals.push(m.body.toString('utf8', k, k + len)); k += len; } }
            rows.push(vals.join('|'));
          } else if (m.type === 'C') { if (rows) for (const r of rows) stdout += r + '\n'; rows = null; }
          else if (m.type === 'E') { err = fields(m.body); rows = null; }
          else if (m.type === 'N') stderr += words(fields(m.body), req.verbose);
          else if (m.type === 'G') sock.write(msg('f', cstr('COPY from stdin is not supported here')));   // (split() sends COPY to psql; never expected)
          else if (m.type === 'Z') break;
        }
        if (err) { stderr += words(err, req.verbose); return { status: 3, stdout, stderr }; }
      }
      return { status: 0, stdout, stderr };
    } catch (e) {
      // before anything was sent, psql can simply do the call instead; after, it must not run twice: report it as psql would
      if (!sent) throw e;
      return { status: 2, stdout, stderr: stderr + `server closed the connection unexpectedly (${e && e.message})\nconnection to server was lost\n` };
    } finally {
      try { sock.end(msg('X', Buffer.alloc(0))); } catch (e) { /* closed already */ }
    }
  }

  parentPort.on('message', req => {
    handle(req).then(answer, e => answer({ fallback: 'could not talk to the server directly (' + (e && e.message) + ')' }));
  });
}

if (!isMainThread && workerData && workerData.flag) workerMain();

module.exports = { psql, split, stats };
