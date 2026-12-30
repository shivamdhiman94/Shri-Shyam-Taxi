// Steps 3 to 7 with many connections at the same moment, and the two undo files in supabase/undo.
// Everything runs on a temporary database on this computer.
// Usage: npm run test:steps
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { startDatabase, supabaseDir } from './database.mjs';
import { checklist } from './login/checks.mjs';

const { check, crashed, finish } = checklist();
const dir = path.join(supabaseDir, 'migrations');
const files = (await readdir(dir)).filter((file) => file.endsWith('.sql')).sort();
const contents = await Promise.all(files.map((file) => readFile(path.join(dir, file), 'utf8')));
const first = files.indexOf('20261229140000_admin_panel.sql');
const undo = await readFile(path.join(supabaseDir, 'undo', 'steps-3-7.sql'), 'utf8');
// Account deletion came after these steps and has an undo of its own, which must run first.
const deletion = files.indexOf('20261230100000_account_deletion.sql');
// The marketplace came later and removes what is tested here. marketplace.mjs tests it.
const marketplace = files.indexOf('20261230200000_marketplace_types.sql');
const undoDeletion = await readFile(path.join(supabaseDir, 'undo', 'account-deletion.sql'), 'utf8');
const guide = await readFile(path.join(supabaseDir, 'local-test', 'booking-protection.mjs'), 'utf8');
// The same description of the structure as the test of the earlier migrations.
const STRUCTURE = /const STRUCTURE = `([\s\S]*?)`;/.exec(guide)[1];

const db = await startDatabase();
try {
  const owner = await db.connect();
  const value = async (sql, values) => Object.values((await owner.query(sql, values)).rows[0])[0];
  const structure = async () => (await owner.query({ text: STRUCTURE, rowMode: 'array' })).rows.map(String);

  for (const sql of contents.slice(0, first)) await owner.query(sql);
  const before = await structure();

  // Made-up people and data from before the new migrations.
  const id = (name) => `md5('${name}')::uuid`;
  await owner.query(`
    insert into auth.users (id, phone, phone_confirmed_at) values
      (${id('customer')}, '916400000071', now()), (${id('supplier')}, '916400000072', now()),
      (${id('driver')}, '916400000073', now()), (${id('admin')}, '916400000074', now());
    insert into auth.mfa_factors values (${id('app')}, ${id('admin')}, null, 'totp', 'verified', now(), now());
    insert into private.admins (profile_id, authenticator_id) values (${id('admin')}, ${id('app')});
    insert into public.suppliers (id, business_name, city, status) values (${id('supplier')}, 'Cabs', 'Agra', 'approved');
    insert into public.drivers (id, supplier_id, profile_id, full_name, phone)
      select md5('d' || n)::uuid, ${id('supplier')}, case n when 1 then ${id('driver')} end, 'D' || n, '+9164000001' || n
      from generate_series(10, 11) n;
    update public.drivers set profile_id = ${id('driver')} where id = md5('d10')::uuid;
    insert into public.vehicles (id, supplier_id, vehicle_type_id, registration_number)
      select md5('v' || n)::uuid, ${id('supplier')}, 'suv', 'TS01AA00' || n from generate_series(10, 11) n;
    insert into public.bookings (id, customer_id, trip_type, vehicle_type_id, pickup_address, drop_address, pickup_at)
      select md5('b' || n)::uuid, ${id('customer')}, 'one_way', 'suv', 'Agra', 'Delhi', now() + interval '1 day'
      from generate_series(1, 6) n;
    insert into public.conversations (id, booking_id) values (${id('group')}, md5('b1')::uuid);
    insert into public.conversations (id, support_user_id) values (${id('support')}, ${id('customer')});
    insert into public.messages (conversation_id, sender_id, body) values
      (${id('group')}, ${id('customer')}, 'Old group message'), (${id('support')}, ${id('customer')}, 'Old question');`);
  const data = () => value(`select json_build_object(
    'bookings', (select json_agg(json_build_array(id, status, fare_amount) order by id) from public.bookings),
    'messages', (select json_agg(body order by body) from public.messages),
    'people', (select count(*) from public.profiles))::text`);
  const oldData = await data();

  for (const sql of contents.slice(first, deletion)) await owner.query(sql);
  const beforeDeletion = await structure();
  for (const sql of contents.slice(deletion, marketplace)) await owner.query(sql);
  check('apply: old bookings, messages and people stay', (await data()) === oldData);
  const kinds = await value(`select string_agg(kind::text, ',' order by kind) from public.conversations`);
  check('apply: old chats keep their kind', kinds === 'support,booking', kinds);

  const connectAs = async (person, aal = 'aal1') => {
    const client = await db.connect();
    await client.query('set role authenticated');
    const claims = {
      sub: await value(`select ${id(person)}::text`),
      role: 'authenticated',
      aal,
      amr: aal === 'aal2' ? [{ method: 'totp', timestamp: Math.floor(Date.now() / 1000) }] : [],
    };
    await client.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify(claims)]);
    return client;
  };
  const run = (client, sql) => client.query(sql).then(() => 'done', (error) => error.code);
  const count = (answers, wanted) => answers.filter((answer) => answer === wanted).length;
  const admins = await Promise.all(Array.from({ length: 6 }, () => connectAs('admin', 'aal2')));

  // Many admins ----------------------------------------------------------------------------------------------
  let answers = await Promise.all(admins.map((client, i) =>
    run(client, `select public.confirm_booking(md5('b1')::uuid, ${1000 + i})`)));
  check('confirm: 6 admins at once, only one counts',
    count(answers, 'done') === 1 && count(answers, 'PT404') === 5, answers);
  const fare = await value(`select fare_amount from public.bookings where id = md5('b1')::uuid`);
  answers = await Promise.all(admins.map((client, i) =>
    run(client, `select public.set_fare(md5('b1')::uuid, ${2000 + i}, ${fare})`)));
  check('fare: 6 admins change the same fare at once, only one counts',
    count(answers, 'done') === 1 && count(answers, 'PT409') === 5, answers);

  for (let n = 2; n <= 6; n += 1) await admins[0].query(`select public.confirm_booking(md5('b${n}')::uuid, 1000)`);
  const wrong = [];
  for (let round = 0; round < 30; round += 1) {
    answers = await Promise.all(admins.map((client, i) => run(client,
      `select public.assign_booking(md5('b${i + 1}')::uuid, ${id('supplier')}, md5('d1${i % 2}')::uuid, md5('v10')::uuid)`)));
    const busy = await value(`select count(*)::int from public.booking_assignments where ended_at is null`);
    if (count(answers, 'done') !== 1 || count(answers, 'PT409') !== 5 || busy !== 1) wrong.push([answers, busy]);
    for (let n = 1; n <= 6; n += 1) await run(admins[0], `select public.unassign_booking(md5('b${n}')::uuid)`);
  }
  check('assign: 30 times 6 bookings want one vehicle and two drivers at once, only one gets them',
    wrong.length === 0, wrong[0]);

  await admins[0].query(
    `select public.assign_booking(md5('b1')::uuid, ${id('supplier')}, md5('d10')::uuid, md5('v10')::uuid)`);
  const pay = `insert into public.payments (booking_id, amount, method) values (md5('b1')::uuid, 1500, 'cash')`;
  answers = await Promise.all(admins.map((client) => run(client, pay)));
  check('payment: 6 at once, only one fits into the fare',
    count(answers, 'done') === 1 && count(answers, 'PT409') === 5, answers);

  // Both sides of a chat -----------------------------------------------------------------------------------------
  const customer = await connectAs('customer');
  const driver = await connectAs('driver');
  const open = `select public.open_chat('customer_driver', md5('b1')::uuid) as id`;
  const opened = await Promise.all([customer, driver, customer, driver].map((client) => client.query(open)));
  const chats = new Set(opened.map(({ rows }) => rows[0].id));
  check('chat: both sides open it at once and get the same one', chats.size === 1 && !chats.has(null), [...chats]);
  const send = `insert into public.messages (conversation_id, body, client_id)
    values ('${[...chats][0]}', 'Hello', ${id('message')})`;
  const phones = await Promise.all(Array.from({ length: 4 }, () => connectAs('customer')));
  answers = await Promise.all(phones.map((client) => run(client, send)));
  check('chat: a message sent 4 times at once is saved once',
    count(answers, 'done') === 1 && count(answers, '23505') === 3, answers);

  // Assignments notify when the action is saved, which only a real commit shows.
  const notes = await value(`select string_agg(body, '|') from public.notifications
    where recipient_id = ${id('driver')} and kind = 'booking' and booking_id = md5('b1')::uuid and body like 'A new trip%'`);
  check('notification: the driver learns about the trip', notes?.startsWith('A new trip is assigned to you'), notes);

  // The queue with two senders -------------------------------------------------------------------------------------
  await customer.query(`select public.register_push_token('ExponentPushToken[local-test]', 'android')`);
  await owner.query(`select private.notify(${id('customer')}, 'booking', 'T', 'B', 'k' || n) from generate_series(1, 90) n`);
  const servers = await Promise.all(Array.from({ length: 4 }, async () => {
    const client = await db.connect();
    await client.query('set role service_role');
    return client;
  }));
  const taken = (await Promise.all(servers.map((client) => client.query('select id from public.take_push_jobs(30)'))))
    .flatMap(({ rows }) => rows.map((row) => row.id));
  check('queue: 4 senders at once never take the same message',
    taken.length === 90 && new Set(taken).size === 90, [taken.length, new Set(taken).size]);

  // The undo ------------------------------------------------------------------------------------------------------------
  const people = await value('select count(*)::int from public.profiles');
  const bookings = await value(`select json_agg(json_build_array(id, status, fare_amount) order by id)::text from public.bookings`);
  await owner.query(undoDeletion);
  const undone = await structure();
  const left = [...beforeDeletion.filter((line) => !undone.includes(line)), ...undone.filter((line) => !beforeDeletion.includes(line))];
  check('undo of account deletion: structure and rights are as before', left.length === 0, left.slice(0, 5));
  await owner.query(undo);
  const after = await structure();
  const differences = [...before.filter((line) => !after.includes(line)), ...after.filter((line) => !before.includes(line))];
  check('undo: structure, rights and jobs are as before', differences.length === 0, differences.slice(0, 5));
  const rules = await value(`select count(*)::int from pg_policies where schemaname = 'storage'`);
  check('undo: no rule for files is left', rules === 0, rules);
  check('undo: every booking and person stays',
    people === (await value('select count(*)::int from public.profiles')) &&
    bookings === (await value(`select json_agg(json_build_array(id, status, fare_amount) order by id)::text from public.bookings`)));
  const kept = await value(`select string_agg(body, ',' order by body) from public.messages`);
  check('undo: messages from before stay', kept === 'Old group message,Old question', kept);
  for (const sql of contents.slice(first, marketplace)) await owner.query(sql);
  check('undo: the migrations can be applied again after it', true);
} catch (error) {
  crashed(error);
} finally {
  await db.stop();
}
finish();
