// The marketplace with many people at the same moment, and what applying it does to old bookings and suppliers.
// Everything runs on a temporary database on this computer.
// Usage: npm run test:market
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { startDatabase, supabaseDir } from './database.mjs';
import { checklist } from './login/checks.mjs';

const { check, crashed, finish } = checklist();
const dir = path.join(supabaseDir, 'migrations');
const files = (await readdir(dir)).filter((file) => file.endsWith('.sql')).sort();
const contents = await Promise.all(files.map((file) => readFile(path.join(dir, file), 'utf8')));
const first = files.indexOf('20261230200000_marketplace_types.sql');

const db = await startDatabase();
try {
  const owner = await db.connect();
  const value = async (sql) => Object.values((await owner.query(sql)).rows[0])[0];
  const id = (name) => `md5('${name}')::uuid`;
  for (const sql of contents.slice(0, first)) await owner.query(sql);

  // Made-up people and data from before the marketplace.
  const people = ['customer', 'other', 'supplier', 'admin', 'd1', 'd2', 'd3', 'd4'];
  await owner.query(`
    insert into auth.users (id, phone, phone_confirmed_at) values
      ${people.map((name, i) => `(${id(name)}, '9164000001${i + 10}', now())`).join(', ')};
    insert into auth.mfa_factors values (${id('app')}, ${id('admin')}, null, 'totp', 'verified', now(), now());
    insert into private.admins (profile_id, authenticator_id) values (${id('admin')}, ${id('app')});
    insert into public.suppliers (id, business_name, city, status) values (${id('supplier')}, 'Cabs', 'Agra', 'approved');
    insert into public.bookings (id, customer_id, trip_type, vehicle_type_id, pickup_address, drop_address, pickup_at)
      select md5('old' || n)::uuid, ${id('customer')}, 'one_way', 'suv', 'Agra', 'Delhi', now() + interval '1 day'
      from generate_series(1, 2) n;
    update public.bookings set status = 'confirmed', fare_amount = 100 where id = ${id('old1')};`);
  for (const sql of contents.slice(first)) await owner.query(sql);
  let seen = await value(`select string_agg(status::text, ',' order by status::text) from public.bookings`);
  check('apply: a booking with a fare is cancelled, one without waits for offers', seen === 'cancelled,pending', seen);
  seen = await value(`select status::text from public.suppliers where id = ${id('supplier')}`);
  check('apply: a former supplier is no driver', seen === 'rejected', seen);
  check('apply: test payments are off', (await value('select test_payments from private.settings')) === false);

  const connectAs = async (person, aal = 'aal1') => {
    const client = await db.connect();
    await client.query('set role authenticated');
    const amr = aal === 'aal2' ? [{ method: 'totp', timestamp: Math.floor(Date.now() / 1000) }] : [];
    const claims = { sub: await value(`select ${id(person)}::text`), role: 'authenticated', aal, amr };
    await client.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify(claims)]);
    return client;
  };
  const run = (client, sql) => client.query(sql).then(() => 'done', (error) => error.code);
  const count = (answers, wanted) => answers.filter((answer) => answer === wanted).length;
  // The temporary database allows only a few connections.
  const many = async (count, person, aal) => {
    const clients = [];
    for (let n = 0; n < count; n += 1) clients.push(await connectAs(person(n + 1), aal));
    return clients;
  };
  const drivers = await many(4, (n) => `d${n}`);
  const customers = await many(4, () => 'customer');
  const other = await connectAs('other');
  const admins = await many(3, () => 'admin', 'aal2');

  // Drivers ----------------------------------------------------------------------------------------------------
  await owner.query(`insert into storage.objects (bucket_id, name, owner_id)
    select 'driver-papers', md5('d' || n)::uuid || '/' || paper, (md5('d' || n)::uuid)::text
    from generate_series(1, 4) n, unnest(array['licence.png', 'rc.png']) paper`);
  const apply = (n, licence = `L000${n}`) => `select public.apply_as_driver('Driver ${n}', 'Agra', '${licence}',
    current_date + 400, 'suv', 'TS01AA000${n}', '', ${id(`d${n}`)} || '/licence.png', ${id(`d${n}`)} || '/rc.png')`;
  let answers = await Promise.all(drivers.map((client, i) => run(client, apply(i + 1, 'SAME01'))));
  check('apply as a driver: 4 people with the same licence at once, only one gets through', count(answers, 'done') === 1,
    answers);
  for (const [i, client] of drivers.entries()) await client.query(apply(i + 1));
  const approve = (n) => `select public.decide_driver(${id(`d${n}`)}, 'pending', 'approved', null)`;
  answers = await Promise.all(admins.map((client) => run(client, approve(1))));
  check('approve: 3 admins at once, only one decides', count(answers, 'done') === 1 && count(answers, 'PT409') === 2,
    answers);
  for (let n = 2; n <= 4; n += 1) await admins[0].query(approve(n));

  // Choosing ---------------------------------------------------------------------------------------------------
  const book = (name, person) => owner.query(`insert into public.bookings
    (id, customer_id, trip_type, vehicle_type_id, pickup_address, drop_address, pickup_at)
    values (${id(name)}, ${id(person)}, 'one_way', 'suv', 'Agra', 'Delhi', now() + interval '3 hours')`);
  const offer = (client, booking, price) =>
    client.query(`select public.make_offer(${id(booking)}, ${price})`);
  const offerId = (booking, driver) => value(`select o.id::text from public.booking_offers o
    join public.drivers d on d.id = o.driver_id where o.booking_id = ${id(booking)} and d.profile_id = ${id(driver)}`);
  const choose = (offerOf, price) => `select public.choose_offer('${offerOf}', ${price})`;
  const running = (booking) => value(`select count(*)::int from public.booking_assignments
    where booking_id = ${id(booking)} and ended_at is null`);

  const wrong = [];
  for (let round = 0; round < 20; round += 1) {
    const name = `many${round}`;
    await book(name, 'customer');
    await Promise.all(drivers.map((client, i) => offer(client, name, 1000 + i)));
    const ids = [];
    for (let n = 1; n <= 4; n += 1) ids.push(await offerId(name, `d${n}`));
    answers = await Promise.all(customers.map((client, i) => run(client, choose(ids[i], 1000 + i))));
    if (count(answers, 'done') !== 1 || (await running(name)) !== 1) wrong.push(answers);
    await customers[0].query(`select public.cancel_booking(${id(name)}, 'Test')`);
  }
  check('choose: 20 times 4 phones choose 4 drivers at once, only one driver gets the trip', wrong.length === 0, wrong[0]);

  const twice = [];
  for (let round = 0; round < 20; round += 1) {
    const [mine, theirs] = [`mine${round}`, `theirs${round}`];
    await book(mine, 'customer');
    await book(theirs, 'other');
    await offer(drivers[0], mine, 1000);
    await offer(drivers[0], theirs, 1000);
    const ids = [await offerId(mine, 'd1'), await offerId(theirs, 'd1')];
    answers = await Promise.all([run(customers[0], choose(ids[0], 1000)), run(other, choose(ids[1], 1000))]);
    if (count(answers, 'done') !== 1 || (await running(mine)) + (await running(theirs)) !== 1) twice.push(answers);
    await customers[0].query(`select public.cancel_booking(${id(mine)}, 'Test')`);
    await other.query(`select public.cancel_booking(${id(theirs)}, 'Test')`);
  }
  check('choose: 20 times 2 customers choose the same driver at once, only one gets them', twice.length === 0, twice[0]);

  const prices = [];
  for (let round = 0; round < 20; round += 1) {
    const name = `price${round}`;
    await book(name, 'customer');
    await offer(drivers[1], name, 1000);
    const one = await offerId(name, 'd2');
    answers = await Promise.all([
      run(drivers[1], `select public.make_offer(${id(name)}, 5000)`),
      run(customers[0], choose(one, 1000)),
    ]);
    const { status, fare_amount } = (await owner.query(
      `select status::text, fare_amount::int from public.bookings where id = ${id(name)}`)).rows[0];
    if (!(status === 'assigned' ? fare_amount === 1000 : status === 'pending' && answers[1] !== 'done')) {
      prices.push([answers, status, fare_amount]);
    }
    await customers[0].query(`select public.cancel_booking(${id(name)}, 'Test')`);
  }
  check('price: 20 times changed while the customer chooses, never another price than the one they saw',
    prices.length === 0, prices[0]);

  // Paying -------------------------------------------------------------------------------------------------------
  await book('paid', 'customer');
  await offer(drivers[2], 'paid', 1500);
  await customers[0].query(choose(await offerId('paid', 'd3'), 1500));
  for (const step of ['arriving', 'arrived']) {
    await drivers[2].query(`select public.advance_trip(${id('paid')}, '${step}')`);
  }
  await drivers[2].query(`select public.start_trip(${id('paid')})`);
  await drivers[2].query(`select public.end_trip(${id('paid')})`);
  seen = await run(customers[0], `select public.pay_test(${id('paid')})`);
  check('pay: no test payment where it is not allowed', seen === 'PT409', seen);
  await Promise.all(admins.map((client) => client.end()));
  const servers = await Promise.all(Array.from({ length: 4 }, async () => {
    const client = await db.connect();
    await client.query('set role service_role');
    return client;
  }));
  answers = await Promise.all(servers.map((client) =>
    run(client, `select public.record_online_payment(${id('paid')}, 1500, 'pay_1')`)));
  const paid = (await owner.query(`select amount::int, platform_fee::int, driver_amount::int from public.payments
    where booking_id = ${id('paid')}`)).rows;
  check('pay: the same message 4 times at once is one payment, 40 for the platform and the rest for the driver',
    count(answers, 'done') === 4 && JSON.stringify(paid) === '[{"amount":1500,"platform_fee":40,"driver_amount":1460}]',
    [answers, paid]);
  seen = await value(`select status::text from public.bookings where id = ${id('paid')}`);
  check('pay: the trip is completed', seen === 'completed', seen);
} catch (error) {
  crashed(error);
} finally {
  await db.stop();
}
finish();
