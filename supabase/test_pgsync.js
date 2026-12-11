#!/usr/bin/env node
// Checks lib/pgsync.js against the real psql: the same SQL goes to psql (on one database) and to pgsync (on a twin
// database), call by call, and the output, the error text and the exit status must match.
//
//   node supabase/test_pgsync.js --host <socket dir or host> [--user postgres]
const { execFileSync } = require('child_process');
const { psql: fast, split, stats } = require('./lib/pgsync');

const arg = k => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : null; };
const HOST = arg('host'), USER = arg('user') || 'postgres';
if (!HOST) { console.error('usage: node supabase/test_pgsync.js --host <socket dir or host> [--user postgres]'); process.exit(2); }
const A = 'dialed_pgsync_a', B = 'dialed_pgsync_b';
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };

const real = (db, sql, verbose) => {
  const args = ['-h', HOST, '-U', USER, '-d', db, '-Atq', '-v', 'ON_ERROR_STOP=1'];
  try { return { status: 0, out: execFileSync('psql', args, { input: (verbose ? '\\set VERBOSITY verbose\n' : '') + sql, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }), err: '' }; }
  catch (e) { return { status: e.status, out: e.stdout || '', err: e.stderr || '' }; }
};
const quick = (db, sql, verbose) => {
  try { return { status: 0, out: fast({ host: HOST, user: USER, db }, sql, { verbose }), err: '' }; }
  catch (e) { return { status: e.status, out: e.stdout || '', err: e.stderr || '' }; }
};
// psql adds "LINE 1: ..." and a caret under syntax errors; pgsync doesn't (nothing reads them). Everything else must match.
const tidy = s => s.split('\n').filter(l => !/^LINE \d+: /.test(l) && !/^\s*\^\s*$/.test(l)).join('\n');
function same(label, sql, { verbose = false, ignoreErrText = false, dbs = [A, B] } = {}) {
  const a = real(dbs[0], sql, verbose), b = quick(dbs[1], sql, verbose);
  const errSame = ignoreErrText ? (!!a.err === !!b.err) : tidy(a.err).replace(/<stdin>:\d+:/g, '<stdin>:N:') === tidy(b.err).replace(/<stdin>:\d+:/g, '<stdin>:N:');
  const good = a.status === b.status && a.out === b.out && errSame;
  ok(good, label + (good ? '' : `\n     psql:   ${JSON.stringify(a)}\n     pgsync: ${JSON.stringify(b)}`));
}

for (const db of [A, B]) { real('postgres', `drop database if exists ${db};`); real('postgres', `create database ${db};`); }
real('postgres', 'drop role if exists pgsync_r; create role pgsync_r nologin;');

same('one value', 'select 1;');
same('no semicolon at the end', 'select 42');
same('several rows and columns, NULL as empty, booleans as t/f', `select * from (values (1, 'a', true), (2, null, false), (3, 'c|d', null)) v(n, s, b) order by n;`);
same('several statements: each result in order', 'select 1; select 2, 3; select 4;');
same('statements with no rows print nothing', `create table t (id int primary key, note text); insert into t values (1, 'x'); select count(*) from t;`);
same('a select with zero rows', 'select * from t where id < 0;');
same('a void function prints an empty line', `create function nothing() returns void language sql as $$ select $$; select nothing(); select 'after';`);
same('json, text with newlines and unicode', `select jsonb_build_object('a', 1, 'b', array[1,2]), E'two\\nlines', 'café ☕', 'it''s';`);
same('semicolons inside quotes, $$ and comments', `select ';', $x$ ; $x$, "?column?" from (select 1) s("?column?"); -- a; comment\n/* ; /* nested ; */ */ select 'still';`);
same('a dollar-quoted function body with semicolons', `create function two() returns int language plpgsql as $$ begin perform 1; return 2; end $$; select two();`);
same('an error stops the rest; what ran before stays', `insert into t values (2, 'kept'); insert into t values (2, 'dup'); insert into t values (3, 'never');`);
same('...and is still there afterwards', 'select id, note from t order by id;');
same('raise with DETAIL and HINT', `do $$ begin raise exception 'custom problem' using detail = 'the detail', hint = 'the hint'; end $$;`);
same('an error inside a function shows CONTEXT', `create function boom() returns int language plpgsql as $$ begin return 1 / 0; end $$; select boom();`);
same('verbose errors carry the code and LOCATION', `select boom();`, { verbose: true });
same('verbose: a raised exception with its code', `do $$ begin raise exception using errcode = '42501', message = 'not allowed here'; end $$;`, { verbose: true });
same('notices go to stderr and do not fail', `do $$ begin raise notice 'just saying'; end $$; select 'ok';`);
same('notices before an error are kept', `do $$ begin raise notice 'first'; raise exception 'then this'; end $$;`);
same('a syntax error', 'selec 1;');
same('a missing table', 'select * from no_such_table;');
same('set role lasts only for the call', `grant select on t to pgsync_r; set role pgsync_r; select current_user;`);
same('...a new call is the superuser again', 'select current_user;');
same('a setting lasts only for the call', `set dialed.thing = 'on'; select current_setting('dialed.thing', true);`);
same('...and is gone in the next call (NULL, not empty)', `select current_setting('dialed.thing', true) is null;`);
same('explicit transactions across statements', 'begin; insert into t values (10); rollback; select count(*) from t where id = 10;');
same('a failure inside a transaction', 'begin; insert into t values (11); select 1/0; commit;');
same('...left nothing behind', 'select count(*) from t where id = 11;');
same('casts and array slices are not psql variables', `select '{1,2,3}'::int[] as a, ('{1,2,3}'::int[])[2:3];`);
same('only a comment', '-- nothing to do');
same('empty input', '');
same('a long result', 'select g, md5(g::text) from generate_series(1, 5000) g;');
same('a big value', `select repeat('x', 300000);`);
same('E strings with escaped quotes', `select E'a\\'b;c', 'd';`);
same('a quoted identifier with a semicolon', 'create table "we;ird" (x int); insert into "we;ird" values (1); select * from "we;ird";');
same('a role that does not exist', 'set role nobody_at_all;');
same('a missing database', 'select 1;', { ignoreErrText: true, dbs: ['dialed_pgsync_nope', 'dialed_pgsync_nope'] });
ok(split('select :ON_ERROR_STOP').fallback && split('\\set x 1\nselect 1').fallback && split('copy t from stdin;').fallback && split(`select 'open`).fallback,
  'psql variables, backslash commands, COPY with stdin and open quotes go to the real psql');
same('...a backslash command (handed to psql)', '\\echo hi\nselect 1;');
same('...a psql variable (handed to psql)', 'select :ON_ERROR_STOP;');

for (const db of [A, B]) real('postgres', `drop database if exists ${db};`);
real('postgres', 'drop role if exists pgsync_r;');
console.log(`\n${fails ? fails + ' FAILED' : 'all passed'} (pgsync answered ${stats.fast} calls itself, handed ${stats.spawned} to psql)`);
process.exit(fails ? 1 : 0);
