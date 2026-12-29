// The booking protection with many connections at the same moment, applying the files again, and the undo from
// docs/BOOKING-MIGRATION.md. Everything runs on a temporary database on this computer.
// Usage: npm run test:protection
import { randomUUID } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { startDatabase, supabaseDir } from './database.mjs';
import { checklist } from './login/checks.mjs';

const { check, crashed, finish } = checklist();
const dir = path.join(supabaseDir, 'migrations');
const files = (await readdir(dir)).filter((file) => file.endsWith('.sql')).sort();
const contents = await Promise.all(files.map((file) => readFile(path.join(dir, file), 'utf8')));
const first = files.indexOf('20261229100000_booking_protection.sql');
const [protection, hardening] = contents.slice(first);
const guide = await readFile(path.join(supabaseDir, '..', 'docs', 'BOOKING-MIGRATION.md'), 'utf8');
const undo = /That test reads the SQL below\. -->\s*```sql\r?\n([\s\S]*?)```/.exec(guide)[1];

// Every function with its rights, column, rule, trigger, index and right on a column.
const STRUCTURE = `
  select 'function', p.oid::regprocedure::text,
    replace(pg_get_functiondef(p.oid), chr(13), '') || coalesce(p.proacl::text, '')
  from pg_proc p where pronamespace in ('public'::regnamespace, 'private'::regnamespace)
  union all select 'table', oid::regclass::text, relrowsecurity || coalesce(relacl::text, '')
  from pg_class where relnamespace in ('public'::regnamespace, 'private'::regnamespace)
  union all select 'column', attrelid::regclass || '.' || attname, format_type(atttypid, null) || attnotnull ||
    coalesce(attacl::text, '') from pg_attribute join pg_class c on c.oid = attrelid
  where relnamespace in ('public'::regnamespace, 'private'::regnamespace) and attnum > 0 and not attisdropped
  union all select 'rule', conrelid::regclass || '.' || conname, pg_get_constraintdef(oid)
  from pg_constraint where connamespace in ('public'::regnamespace, 'private'::regnamespace)
  union all select 'trigger', tgrelid::regclass || '.' || tgname, pg_get_triggerdef(oid)
  from pg_trigger where not tgisinternal
  union all select 'index', indexname, indexdef from pg_indexes where schemaname in ('public', 'private')
  union all select 'policy', tablename || policyname, coalesce(qual, '') || coalesce(with_check, '') from pg_policies
  union all select 'job', jobname, schedule || command from cron.job
  order by 1, 2, 3`;

const db = await startDatabase();
try {
  const owner = await db.connect();
  const value = async (sql, values) => Object.values((await owner.query(sql, values)).rows[0])[0];
  const structure = async () => JSON.stringify((await owner.query({ text: STRUCTURE, rowMode: 'array' })).rows);
  const open = () => value(`select count(*)::int from public.bookings where status in ('pending', 'confirmed')`);

  for (const sql of contents.slice(0, first)) await owner.query(sql);
  const [id, other] = [randomUUID(), randomUUID()];
  await owner.query(
    `insert into auth.users (id, phone, phone_confirmed_at)
     values ($1, '916400000077', now()), ($2, '916400000078', now())`,
    [id, other],
  );
  const connectAs = async (person) => {
    const client = await db.connect();
    await client.query('set role authenticated');
    const claims = JSON.stringify({ sub: person, role: 'authenticated' });
    await client.query(`select set_config('request.jwt.claims', $1, false)`, [claims]);
    return client;
  };
  // Answers "saved" or the code of the refusal.
  const book = (client, request) =>
    client
      .query(
        `insert into public.bookings
          (${request ? 'request_id, ' : ''}trip_type, vehicle_type_id, pickup_address, drop_address, pickup_at)
         values (${request ? `'${request}', ` : ''}'one_way', 'suv', 'Agra', 'Delhi', now() + interval '1 day')`,
      )
      .then(() => 'saved', (error) => error.code);
  const cancel = (client, reason) =>
    client
      .query(
        `select public.cancel_booking((select id from public.bookings where status = 'pending' limit 1), $1)`,
        [reason],
      )
      .then(() => 'cancelled', (error) => error.code);
  const count = (answers, wanted) => answers.filter((answer) => answer === wanted).length;
  const empty = () =>
    owner.query(`update public.bookings set status = 'cancelled' where status in ('pending', 'confirmed')`);

  // Applying -------------------------------------------------------------------------------------------------
  const customer = await connectAs(id);
  check('before: a booking is there', (await book(customer)) === 'saved');
  const before = await structure();

  let seen = await owner.query(`${protection}\nselect 1 / 0`).catch((error) => error.code);
  const isUntouched = seen === '22012' && (await structure()) === before;
  check('apply: an error at the end leaves nothing half done', isUntouched, seen);
  await owner.query(protection);
  const applied = await structure();
  seen = await value('select count(request_id)::int from public.bookings');
  check('apply: the old booking stays and gets an id', seen === 1, seen);
  seen = await owner.query(protection).catch((error) => error.code);
  check('apply: the first file a second time stops and changes nothing',
    seen === '42701' && (await structure()) === applied, seen);
  await owner.query(hardening);
  const hardened = await structure();
  await owner.query(hardening);
  check('apply: the correction can run again without a change', (await structure()) === hardened);

  // The explicit revoke, even if somebody had given the right to everyone.
  await owner.query('grant execute on function private.expire_bookings() to public, anon, authenticated, service_role');
  await owner.query(hardening);
  check('rights: the correction takes a wrong right away again', (await structure()) === hardened);

  // Many connections --------------------------------------------------------------------------------------------
  const crowd = await Promise.all(Array.from({ length: 14 }, () => connectAs(id)));
  check('limit: the requests run as "read committed"',
    (await crowd[0].query('show transaction_isolation')).rows[0].transaction_isolation === 'read committed');
  const wrong = [];
  for (let round = 0; round < 50; round += 1) {
    await empty();
    for (let more = 0; more < 4; more += 1) await book(customer);
    const answers = await Promise.all(crowd.map((client) => book(client)));
    const now = await open();
    if (count(answers, 'saved') !== 1 || count(answers, 'PT409') !== 13 || now !== 5) wrong.push([answers, now]);
  }
  const always = 'limit: 50 times 4 open and 14 requests at the same moment, always exactly one more';
  check(always, wrong.length === 0, wrong[0]);

  // All of them wait inside an open transaction of the one that came first.
  for (const [end, saved, total] of [['commit', 0, 5], ['rollback', 1, 5]]) {
    await empty();
    for (let more = 0; more < 4; more += 1) await book(customer);
    await customer.query('begin');
    await book(customer);
    const waiting = crowd.map((client) => book(client));
    await new Promise((done) => setTimeout(done, 300));
    const blocked = await value(`select count(*)::int from pg_locks where locktype = 'advisory' and not granted`);
    await customer.query(end);
    const answers = await Promise.all(waiting);
    check(`limit: 14 wait for an unfinished one that ends with ${end}, then ${saved} more is saved`,
      blocked === 14 && count(answers, 'saved') === saved && (await open()) === total, [blocked, answers]);
  }

  const doubles = [];
  for (let round = 0; round < 50; round += 1) {
    await empty();
    const request = randomUUID();
    const answers = await Promise.all(crowd.map((client) => book(client, request)));
    if (count(answers, 'saved') !== 1 || count(answers, '23505') !== 13 || (await open()) !== 1) doubles.push(answers);
  }
  const one = 'duplicates: 50 times 14 equal requests at the same moment, always one booking';
  check(one, doubles.length === 0, doubles[0]);

  await Promise.all(crowd.map((client) => client.end()));

  await empty();
  const stranger = await connectAs(other);
  const shared = randomUUID();
  seen = await Promise.all([book(customer, shared), book(stranger, shared)]);
  check('duplicates: two customers can use the same id at the same moment', count(seen, 'saved') === 2, seen);

  // The expiry and the admin at the same moment.
  await empty();
  await book(customer);
  await owner.query(`update public.bookings set pickup_at = now() where status = 'pending'`);
  await owner.query('begin');
  await owner.query(`update public.bookings set status = 'confirmed', fare_amount = 100 where status = 'pending'`);
  const scheduler = await db.connect();
  const running = scheduler.query('select private.expire_bookings() as expired');
  await new Promise((done) => setTimeout(done, 300));
  await owner.query('commit');
  const confirmed = await value(`select count(*)::int from public.bookings where status = 'confirmed'`);
  seen = [(await running).rows[0].expired, confirmed];
  check('expiry: a booking confirmed in the same moment stays confirmed', seen.join() === '0,1', seen);

  await empty();
  await book(customer);
  seen = [];
  for (const reason of [null, '', ' ', '\t', '\r\n', '\u00a0', '\u200b']) seen.push(await cancel(customer, reason));
  check('cancel: no reason without a visible character', count(seen, 'PT400') === 7, seen);
  seen = await cancel(customer, 'योजना बदली');
  check('cancel: a reason in Hindi', seen === 'cancelled', seen);

  // The undo ------------------------------------------------------------------------------------------------------
  await owner.query(`delete from public.booking_status_history; delete from public.bookings`);
  await owner.query(
    `insert into public.bookings (customer_id, trip_type, vehicle_type_id, pickup_address, drop_address, pickup_at)
     values ($1, 'one_way', 'suv', 'Agra', 'Delhi', now() + interval '1 day')`,
    [id],
  );
  for (const [what, prepare] of [
    ['both files', []],
    ['both files, with the expiry stopped before',
      [protection, hardening, `select cron.unschedule(jobid) from cron.job where jobname = 'expire-bookings'`]],
    ['only the first file', [protection]],
  ]) {
    for (const sql of prepare) await owner.query(sql);
    await owner.query(undo);
    const same = (await structure()) === before;
    check(`undo of ${what}: structure, rights and jobs are as before`, same);
    check(`undo of ${what}: no booking is lost`, (await open()) === 1);
  }
  seen = [await cancel(stranger, null), await cancel(customer, null)];
  check('undo: cancelling works as before: no reason needed, only the own booking',
    seen.join() === 'PT404,cancelled', seen);
  for (const sql of [protection, hardening]) await owner.query(sql);
  check('undo: both files can be applied again after it', (await structure()) === hardened);
} catch (error) {
  crashed(error);
} finally {
  await db.stop();
}
finish();
