// Runs the code of the app for the login, the own details, the supplier application and bookings (mobile/src/auth,
// mobile/src/api and mobile/src/data) against the test project, for every role. It runs on this computer, with
// stand-ins for the parts that exist only on a phone, so it does not replace a test on a phone.
// "npm run test:roles" makes the test people and has to run first.
// Usage: npm run test:app, or "node app-login.mjs bookings" for the bookings only.
// "npm run test:scheduler" waits up to six minutes for the scheduler of the test project.
import { authenticatorCode, checklist } from '../local-test/login/checks.mjs';
import { phone, startApp } from './phone.mjs';
import { envFile, inTemporaryFolder, openProject, PHONES, readEnv } from './project.mjs';

const { check, crashed, finish } = checklist();
const { sql, call, people } = await openProject();
const env = await readEnv(envFile);
process.env.EXPO_PUBLIC_SUPABASE_URL = env.SUPABASE_URL;
process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY = env.SUPABASE_PUBLISHABLE_KEY;
// The number as people type it: without +91.
const typed = (person) => PHONES[person].slice(2);
// The test project accepts the fixed code of a number at any time, so this needs no new OTP.
const logIn = (app, person, remember = true) => app.logIn(typed(person), people[person].otp, remember);
const problem = async (work) => {
  try {
    await work();
    return null;
  } catch (error) {
    return error.message;
  }
};

const setStatus = (person, status) =>
  sql(`update public.profiles set status = '${status}' where phone = '${people[person].phone}'`);

// Answers requests to the tables and actions of the database in place of the server. The answer can still send them.
async function withoutDatabase(answer, work) {
  const real = globalThis.fetch;
  globalThis.fetch = (to, ...rest) => {
    const send = () => real(to, ...rest);
    return String(to?.url ?? to).includes('/rest/v1/') ? answer(send, rest[0]?.method) : send();
  };
  try {
    return await work();
  } finally {
    globalThis.fetch = real;
  }
}
const noInternet = () => Promise.reject(new TypeError('fetch failed'));
const losesAnswer = (send) => send().then(noInternet);
const refusesLogin = async () => new Response('{"message":"JWT expired"}', { status: 401 });

async function testLogin(folder) {
  let app = await startApp(folder);
  const saved = await sql(`select phone, full_name from public.profiles`);

  let seen;
  for (const role of ['CUSTOMER', 'SUPPLIER', 'DRIVER', 'ADMIN']) {
    const name = role.toLowerCase();
    const isRight = (account) =>
      account?.role === name &&
      account.phone === people[role].phone &&
      account.name === saved.find((row) => row.phone === people[role].phone).full_name;
    seen = await problem(() => logIn(app, role));
    check(`${name}: can log in`, seen === null, seen);
    seen = app.currentAccount();
    check(`${name}: the app knows role, name and number after the login`, isRight(seen), seen);

    app = await startApp(folder);
    check(`${name}: nobody is signed in before the server is asked again`, app.currentAccount() === null);
    seen = await app.restoreLogin();
    check(`${name}: is still signed in after a restart`, seen === 'signedIn', seen);
    seen = app.currentAccount();
    check(`${name}: the app knows role, name and number after a restart`, isRight(seen), seen);

    await setStatus(role, 'blocked');
    try {
      app = await startApp(folder);
      seen = await app.restoreLogin();
      check(`${name}: blocked meanwhile, is refused after a restart`, seen === 'blocked', seen);
      check(`${name}: and nothing stays on the phone`, app.currentAccount() === null && phone.isEmpty());
      seen = await problem(() => logIn(app, role));
      check(`${name}: blocked, cannot log in again`, seen?.startsWith('This account is blocked'), seen);
    } finally {
      await setStatus(role, 'active');
    }

    seen = await problem(() => logIn(app, role));
    check(`${name}: unblocked, can log in again`, seen === null && isRight(app.currentAccount()), seen);
    await app.logOut();
    check(`${name}: can log out, and nothing stays on the phone`, app.currentAccount() === null && phone.isEmpty());
    app = await startApp(folder);
    seen = await app.restoreLogin();
    check(`${name}: is still signed out after a restart`, seen === 'signedOut', seen);
  }

  await logIn(app, 'CUSTOMER');
  app = await startApp(folder);
  seen = await withoutDatabase(noInternet, () => app.restoreLogin());
  check('no internet: nobody gets in unchecked', seen === 'offline' && app.currentAccount() === null, seen);
  seen = await app.restoreLogin();
  check('no internet: "Try again" works later', seen === 'signedIn' && app.currentAccount() !== null, seen);
  app = await startApp(folder);
  seen = await withoutDatabase(refusesLogin, () => app.restoreLogin());
  check('login no longer valid: the app asks to log in', seen === 'signedOut' && phone.isEmpty(), seen);
  seen = await withoutDatabase(noInternet, () => problem(() => logIn(app, 'CUSTOMER')));
  check('no internet: a login that cannot be checked is refused', seen?.startsWith('Could not reach'), seen);
  check('no internet: and nothing of it stays', app.currentAccount() === null && phone.isEmpty());

  seen = await problem(() => logIn(app, 'BLOCKED_CUSTOMER'));
  check('blocked customer: is told so', seen?.startsWith('This account is blocked'), seen);
  seen = await app.restoreLogin();
  check('blocked customer: is not signed in', seen === 'signedOut', seen);

  seen = await problem(() => app.sendOtp(typed('CUSTOMER')));
  check('known number: can ask for an OTP', seen === null, seen);
  const wrong = (person) => String((Number(people[person].otp) + 1) % 1_000_000).padStart(6, '0');
  seen = await problem(() => app.logIn(typed('CUSTOMER'), wrong('CUSTOMER'), true));
  check('known number: a wrong OTP is refused', seen === 'This OTP is wrong or has expired.', seen);
  check('known number: and nobody is signed in', app.currentAccount() === null && phone.isEmpty());

  // An OTP works only once. The login goes on with the one that was accepted when the internet is back.
  seen = await withoutDatabase(noInternet, () => problem(() => logIn(app, 'CUSTOMER')));
  check('internet lost after the OTP: the app says so', seen?.startsWith('Could not reach'), seen);
  let asked = 0;
  const real = globalThis.fetch;
  globalThis.fetch = (to, ...rest) => {
    if (String(to?.url ?? to).includes('/auth/v1/verify')) asked += 1;
    return real(to, ...rest);
  };
  try {
    seen = await problem(() => logIn(app, 'CUSTOMER'));
  } finally {
    globalThis.fetch = real;
  }
  check('internet lost after the OTP: the next try needs no new one', seen === null && asked === 0, { seen, asked });
  await app.logOut();
  seen = await problem(() => app.logIn(typed('CUSTOMER'), wrong('CUSTOMER'), true));
  check('after a logout, an accepted OTP no longer counts', seen === 'This OTP is wrong or has expired.', seen);

  await logIn(app, 'CUSTOMER', false);
  check('without "Remember Me": nothing stays on the phone', app.currentAccount() !== null && phone.isEmpty());
  app = await startApp(folder);
  seen = await app.restoreLogin();
  check('without "Remember Me": is signed out after a restart', seen === 'signedOut', seen);

  seen = await problem(() => app.sendOtp(typed('NEW_PERSON')));
  check('new number: can ask for an OTP the same way', seen === null, seen);
  seen = await problem(() => app.logIn(typed('NEW_PERSON'), wrong('NEW_PERSON'), true));
  check('new number: a wrong OTP is refused', seen === 'This OTP is wrong or has expired.', seen);
  seen = await problem(() => logIn(app, 'NEW_PERSON'));
  check('new number: the right OTP makes the account and signs in', seen === null, seen);
  seen = app.currentAccount();
  const isNew = seen?.role === 'customer' && seen.name === null && seen.phone === people.NEW_PERSON.phone;
  check('new number: is a customer without a name yet', isNew, seen);
  await app.logOut();
  // The number is new again for the next time.
  await sql(`delete from auth.users where phone = '${PHONES.NEW_PERSON}'`);
}

// A second login of the admin, with the second step, to look at everything and to approve applications.
let adminToken;
let factor;
async function openAdmin() {
  [factor] = await sql(`
    select f.id, f.secret from auth.mfa_factors f join private.admins a on a.authenticator_id = f.id
    where a.profile_id = (select id from public.profiles where phone = '${people.ADMIN.phone}')
  `);
  const post = async (route, values, token) => (await call('POST', `/auth/v1/${route}`, values, token)).body;
  const { phone, otp } = people.ADMIN;
  const first = (await post('verify', { type: 'sms', phone, token: otp })).access_token;
  const challenge_id = (await post(`factors/${factor.id}/challenge`, {}, first)).id;
  const code = authenticatorCode(factor.secret);
  adminToken = (await post(`factors/${factor.id}/verify`, { challenge_id, code }, first)).access_token;
}

// Everything a person can change, for everyone. Compared before and after, to see that nothing else changed.
async function details() {
  const all = 'id,phone,full_name,status,customers(city),suppliers(business_name,city,status)';
  const { status, body } = await call('GET', `/rest/v1/profiles?select=${all}&order=phone`, null, adminToken);
  if (status !== 200) throw new Error(`The admin cannot read the details: ${JSON.stringify(body)}`);
  return body.map(({ customers, suppliers, ...profile }) => ({
    ...profile,
    city: customers.city,
    business_name: suppliers?.business_name ?? null,
    business_city: suppliers?.city ?? null,
    application: suppliers?.status ?? null,
  }));
}
const same = (one, two) => JSON.stringify(one) === JSON.stringify(two);
// The rows as they were, with other values for one person.
const except = (rows, person, values) =>
  rows.map((row) => (row.phone === people[person].phone ? { ...row, ...values } : row));

// What the database answers to a change that the app itself never sends.
const refused = ({ error, data }) => error?.code === '42501' || (!error && data.length === 0);

async function testDetails(folder) {
  let app = await startApp(folder);
  await openAdmin();
  const before = await details();
  check('the comparison sees every test person', before.length === 6, before);
  const idOf = (person) => before.find((row) => row.phone === people[person].phone).id;
  const table = (name) => app.server().from(name);
  let seen;
  try {
    for (const role of ['CUSTOMER', 'SUPPLIER', 'DRIVER', 'ADMIN']) {
      const name = role.toLowerCase();
      const id = idOf(role);
      const city = role === 'DRIVER' ? '' : 'जयपुर';
      const start = await details();
      await logIn(app, role);
      const account = app.currentAccount();
      seen = await app.savePersonalInformation(id, `राम ${name}`, city);
      check(`${name}: can save the own name and city`, seen === true, seen);
      await app.restoreLogin();
      seen = app.currentAccount();
      check(`${name}: the app shows them at once`, seen.name === `राम ${name}` && seen.city === (city || null), seen);
      app = await startApp(folder);
      await app.restoreLogin();
      seen = app.currentAccount();
      const kept = same(seen, { ...account, name: `राम ${name}`, city: city || null });
      check(`${name}: they are still there after a restart, and the rest is as before`, kept, seen);
      const saved = except(start, role, { full_name: `राम ${name}`, city: city || null });
      seen = await details();
      check(`${name}: nobody else was changed`, same(seen, saved), seen);

      // From here on, what someone could try with the own login but without the app.
      seen = await Promise.all([
        table('profiles').update({ full_name: 'Changed' }).neq('id', id).select('id'),
        table('customers').update({ city: 'Changed' }).neq('id', id).select('id'),
        table('suppliers').update({ business_name: 'Changed' }).neq('id', id).select('id'),
      ]);
      check(`${name}: cannot change the details of others`, seen.every(refused), seen);
      seen = await Promise.all([
        table('profiles').update({ phone: '+916400000098' }).eq('id', id).select('id'),
        table('profiles').update({ id: idOf('BLOCKED_CUSTOMER') }).eq('id', id).select('id'),
        table('profiles').update({ status: 'blocked' }).eq('id', id).select('id'),
        table('profiles').update({ role: 'admin' }).eq('id', id).select('id'),
      ]);
      const [phoneTry, idTry, statusTry, roleTry] = seen;
      const locked = [phoneTry, idTry, statusTry].every(refused) && roleTry.error !== null;
      check(`${name}: cannot change the own number, id, status or role`, locked, seen);
      seen = await Promise.all(
        ['profiles', 'customers', 'suppliers'].map((from) => table(from).select('id').neq('id', id)),
      );
      check(`${name}: cannot see the details of others`, seen.every(refused), seen);
      const application = { business_name: 'Test Taxi', city: 'Jaipur' };
      seen = await table('suppliers').insert({ id: idOf('OTHER_CUSTOMER'), ...application }).select('id');
      check(`${name}: cannot apply for someone else`, seen.error?.code === '42501', seen);
      if (role !== 'CUSTOMER') {
        seen = await table('suppliers').insert({ id, ...application }).select('id');
        check(`${name}: cannot apply as a supplier`, seen.error?.code === '42501', seen);
      }
      seen = await details();
      check(`${name}: none of that changed anything`, same(seen, saved), seen);
      if (role !== 'ADMIN') await app.logOut();
    }

    // The admin with the second step may edit everyone. The app still has to change only the admin.
    const start = await details();
    seen = await app
      .server()
      .auth.mfa.challengeAndVerify({ factorId: factor.id, code: authenticatorCode(factor.secret) });
    check('admin: completes the second step', seen.error === null, seen.error);
    seen = await table('profiles').select('id');
    check('admin: can now see everyone', seen.data?.length === start.length, seen);
    seen = await app.savePersonalInformation(idOf('ADMIN'), 'Test Admin', 'Delhi');
    check('admin: can save the own name and city then too', seen === true, seen);
    seen = await details();
    const onlyAdmin = except(start, 'ADMIN', { full_name: 'Test Admin', city: 'Delhi' });
    check('admin: and still nobody else was changed', same(seen, onlyAdmin), seen);
    await app.restoreLogin();
    seen = app.currentAccount();
    check('admin: the app shows the own details, not those of others', seen.id === idOf('ADMIN'), seen);
    await app.logOut();

    await testInput(folder, idOf('CUSTOMER'));
    await testApplication(folder, idOf('CUSTOMER'));
  } finally {
    // The test people get their old details back.
    const text = (value) => (value === null ? 'null' : `'${value.replaceAll("'", "''")}'`);
    await sql(
      before
        .map(
          ({ id, full_name, status, city, application }) => `
            update public.profiles set full_name = ${text(full_name)}, status = '${status}' where id = '${id}';
            update public.customers set city = ${text(city)} where id = '${id}';
            ${application ? '' : `delete from public.suppliers where id = '${id}';`}
          `,
        )
        .join(''),
    );
  }
  seen = await details();
  check('the test people have their old details again', same(seen, before), seen);
}

async function testInput(folder, id) {
  const app = await startApp(folder);
  await logIn(app, 'CUSTOMER');
  const account = app.currentAccount();
  const start = await details();
  const save = (name, city) => problem(() => app.savePersonalInformation(id, name, city));
  const apply = (name, city) => problem(() => app.saveApplication(account, name, city));
  const wrong = 'Something went wrong. Please try again.';
  let seen = [await save('', 'Jaipur'), await save('   ', 'Jaipur'), await save('a'.repeat(101), 'Jaipur')];
  check('name: empty, only spaces and too long are refused', seen.every((text) => text === wrong), seen);
  seen = [await save(account.name, '   '), await save(account.name, 'a'.repeat(101))];
  check('city: only spaces and too long are refused', seen.every((text) => text === wrong), seen);
  seen = [await apply('A', 'Jaipur'), await apply('   ', 'Jaipur'), await apply('a'.repeat(121), 'Jaipur')];
  check('business name: too short, spaces and too long are refused', seen.every((text) => text === wrong), seen);
  seen = [await apply('Test Taxi', ''), await apply('Test Taxi', 'a'.repeat(101))];
  check('business city: empty and too long are refused', seen.every((text) => text === wrong), seen);
  seen = await withoutDatabase(noInternet, async () => [
    await save('Someone', 'Jaipur'),
    await apply('Test Taxi', 'Jaipur'),
  ]);
  check('no internet: the app says so', seen.every((text) => text?.startsWith('Could not reach')), seen);
  seen = await details();
  check('none of that was saved', same(seen, start), seen);
  await app.logOut();
}

async function testApplication(folder, id) {
  const app = await startApp(folder);
  const table = () => app.server().from('suppliers');
  const start = await details();
  const now = async () => {
    await app.restoreLogin();
    return app.currentAccount();
  };
  const setApplication = async (status) => {
    const answer = await call('PATCH', `/rest/v1/suppliers?id=eq.${id}`, { status }, adminToken);
    if (answer.body?.length !== 1) throw new Error(`The admin cannot set ${status}: ${JSON.stringify(answer.body)}`);
  };
  const stored = (business_name, business_city, application) =>
    except(start, 'CUSTOMER', { business_name, business_city, application });

  await logIn(app, 'CUSTOMER');
  const account = app.currentAccount();
  check('application: there is none at first', account.application === null, account);
  let seen = await table().insert({ id, business_name: 'Test Taxi', city: 'Jaipur', status: 'approved' }).select('id');
  check('application: cannot be sent as approved', seen.error?.code === '42501', seen);

  // The account from before the first try, as the app has it when the answer gets lost or on a quick second tap.
  seen = await withoutDatabase(losesAnswer, () => problem(() => app.saveApplication(account, 'Taxi', 'Jaipur')));
  check('application: the app says when the answer got lost', seen?.startsWith('Could not reach'), seen);
  seen = await app.saveApplication(account, 'Test Taxi', 'Jaipur');
  check('application: sending it again corrects the first one', seen === true, seen);
  seen = await details();
  check('application: there is one, and it waits', same(seen, stored('Test Taxi', 'Jaipur', 'pending')), seen);
  await sql(`delete from public.suppliers where id = '${id}'`);
  seen = await Promise.all([1, 2].map(() => app.saveApplication(account, 'Test Taxi', 'Jaipur')));
  check('application: two quick taps are both accepted', seen.every((saved) => saved === true), seen);
  seen = await details();
  check('application: and make only one', same(seen, stored('Test Taxi', 'Jaipur', 'pending')), seen);
  seen = await table().insert({ id, business_name: 'Second', city: 'Jaipur' }).select('id');
  check('application: a second one is refused', seen.error?.code === '23505', seen);

  seen = await now();
  const waits = same(seen.application, { businessName: 'Test Taxi', city: 'Jaipur', status: 'pending' });
  check('application: the app shows that it waits', waits && seen.role === 'customer', seen);
  seen = await app.saveApplication(seen, 'राम टैक्सी', 'जयपुर');
  check('application: can be corrected while it waits', seen === true, seen);
  seen = await table().update({ status: 'approved' }).eq('id', id).select('id');
  check('application: nobody can approve the own one', refused(seen), seen);
  seen = await table().upsert({ id, business_name: 'Test', city: 'Test', status: 'approved' }).select('id');
  check('application: not by sending it again either', refused(seen), seen);
  seen = await details();
  check('application: only the correction was saved', same(seen, stored('राम टैक्सी', 'जयपुर', 'pending')), seen);

  // The app has no approval page yet, so the test decides with the login of the admin.
  for (const [status, role] of [['rejected', 'customer'], ['suspended', 'customer'], ['approved', 'supplier']]) {
    await setApplication(status);
    seen = await now();
    check(`application ${status}: the app knows`, seen.application.status === status && seen.role === role, seen);
    seen = await app.saveApplication(seen, 'Changed', 'Changed');
    check(`application ${status}: cannot be changed any more`, seen === false, seen);
    seen = await app.saveApplication(account, 'Changed', 'Changed');
    check(`application ${status}: cannot be sent again`, seen === false, seen);
    seen = await table().update({ status: 'pending' }).eq('id', id).select('id');
    check(`application ${status}: cannot be reopened`, refused(seen), seen);
    seen = await details();
    check(`application ${status}: nothing changed`, same(seen, stored('राम टैक्सी', 'जयपुर', status)), seen);
  }

  // Blocked while the app is open.
  for (const [what, prepare] of [
    ['an application that waits', () => setApplication('pending')],
    ['no application', () => sql(`delete from public.suppliers where id = '${id}'`)],
  ]) {
    await prepare();
    await setStatus('CUSTOMER', 'blocked');
    const blocked = await details();
    seen = [await app.savePersonalInformation(id, 'Changed', 'Changed')];
    seen.push(await app.saveApplication(account, 'Changed', 'Changed'));
    check(`blocked, with ${what}: can save nothing`, seen.every((saved) => saved === false), seen);
    seen = await table().insert({ id, business_name: 'Test Taxi', city: 'Jaipur' }).select('id');
    check(`blocked, with ${what}: cannot apply`, seen.error?.code === '42501', seen);
    seen = await details();
    check(`blocked, with ${what}: nothing changed`, same(seen, blocked), seen);
    await setStatus('CUSTOMER', 'active');
  }
  await setStatus('CUSTOMER', 'blocked');
  const restarted = await startApp(folder);
  seen = await restarted.restoreLogin();
  check('blocked: is refused after a restart', seen === 'blocked' && restarted.currentAccount() === null, seen);
}

// Bookings ------------------------------------------------------------------------------------------------------

const DAY = 86_400_000;

// The form as a customer fills it in, for a pickup in some days.
function filled(app, change = {}, days = 2) {
  const { date } = app.toIndianTime(new Date(Date.now() + days * DAY));
  const returnDate = app.toIndianTime(new Date(Date.now() + (days + 2) * DAY)).date;
  return {
    ...app.emptyForm,
    ...{ vehicle: 'ertiga', pickup: 'Saharanpur', drop: 'Delhi', date, time: '13:30' },
    ...(change.trip === 'Round Trip' ? { returnDate, returnTime: '18:05' } : {}),
    ...change,
  };
}

const listOf = async (app, id, filter = {}, page) =>
  (await app.loadBookings(id, { ...app.noFilter, ...filter }, page)).bookings;
// Cancels what the tests left open, because a customer can have only 5 open bookings.
async function closeAll(id) {
  const open = `bookings?select=id&customer_id=eq.${id}&status=in.(pending,confirmed,assigned)`;
  const { body } = await call('GET', `/rest/v1/${open}`, null, adminToken);
  const cancel = (row) =>
    call('POST', '/rest/v1/rpc/cancel_booking', { booking_id: row.id, reason: 'Test' }, adminToken);
  await Promise.all(body.map(cancel));
}

// What the form refuses. Nothing here asks the server.
async function testForm(folder) {
  const app = await startApp(folder);
  const now = new Date('2026-12-29T06:30:00Z'); // 12:00 in India
  const good = {
    ...app.emptyForm,
    ...{ vehicle: 'sedan', pickup: 'Agra', drop: 'Jaipur', date: '2026-12-30', time: '09:00' },
  };
  const back = { trip: 'Round Trip', returnDate: '2026-12-31', returnTime: '09:00' };
  const says = (change) => app.problemWith({ ...good, ...change }, now)?.title ?? 'fine';
  const long = (length) => 'a'.repeat(length);
  for (const [what, change, expected] of [
    ['a complete one-way trip', {}, 'fine'],
    ['no vehicle', { vehicle: '' }, 'Select Vehicle Type'],
    ['no pickup', { pickup: '   ' }, 'Enter pickup location'],
    ['a pickup of 1 letter', { pickup: ' A ' }, 'Enter pickup location'],
    ['a pickup of 2 letters', { pickup: 'Ag' }, 'fine'],
    ['a pickup of 300 letters', { pickup: long(300) }, 'fine'],
    ['a pickup of 301 letters', { pickup: long(301) }, 'Shorten pickup location'],
    ['no drop', { drop: '' }, 'Enter drop location'],
    ['a drop of 300 letters', { drop: long(300) }, 'fine'],
    ['a drop of 301 letters', { drop: long(301) }, 'Shorten drop location'],
    ['the same place twice', { pickup: 'New  Delhi', drop: ' new delhi ' }, 'Same location'],
    ['no date', { date: '' }, 'Select Date'],
    ['no time', { time: '' }, 'Select Time'],
    ['yesterday', { date: '2026-12-28' }, 'Pickup time has passed'],
    ['this minute', { date: '2026-12-29', time: '12:00' }, 'Pickup time has passed'],
    ['the next minute', { date: '2026-12-29', time: '12:01' }, 'fine'],
    ['midnight tonight', { date: '2026-12-30', time: '00:00' }, 'fine'],
    ['exactly one year ahead', { date: '2027-12-29', time: '12:00' }, 'fine'],
    ['one minute more', { date: '2027-12-29', time: '12:01' }, 'Pickup is too far ahead'],
    ['a complete round trip', back, 'fine'],
    ['a round trip without a return date', { ...back, returnDate: '' }, 'Select Return Date'],
    ['a round trip without a return time', { ...back, returnTime: '' }, 'Select Return Time'],
    ['a return before the pickup', { ...back, returnDate: '2026-12-29' }, 'Check return time'],
    ['a return at the same time', { ...back, returnDate: '2026-12-30' }, 'Check return time'],
    ['a return one minute later', { ...back, returnDate: '2026-12-30', returnTime: '09:01' }, 'fine'],
    ['one way with an old return date', { ...back, trip: 'One Way', returnDate: '2020-01-01' }, 'fine'],
    ['notes of 500 letters', { notes: long(500) }, 'fine'],
    ['notes of 501 letters', { notes: long(501) }, 'Shorten notes'],
  ]) {
    check(`form, ${what}: ${expected}`, says(change) === expected, says(change));
  }

  const home = process.env.TZ;
  for (const zone of ['Asia/Kolkata', 'America/New_York', 'Pacific/Auckland']) {
    process.env.TZ = zone;
    const seen = [
      app.fromIndianTime('2026-12-30', '00:00').toISOString(),
      app.toIndianTime(new Date('2026-12-29T18:30:00Z')),
      app.dayText('2026-12-29', now),
      app.dayText('2026-12-30', new Date('2026-12-29T18:29:00Z')),
      app.dayText('2026-12-30', new Date('2026-12-29T18:30:00Z')),
      app.dayText('2026-12-28', now),
      app.dayText('2027-01-05', now),
    ];
    const expected = [
      ...['2026-12-29T18:30:00.000Z', { date: '2026-12-30', time: '00:00' }],
      ...['Today', 'Tomorrow', 'Today', 'Yesterday', 'Jan 5, 2027'],
    ];
    check(`dates: Indian time on a phone set to ${zone}`, same(seen, expected), seen);
  }
  if (home === undefined) delete process.env.TZ;
  else process.env.TZ = home;
  let seen = ['00:00', '00:05', '11:59', '12:00', '13:30', '23:59'].map(app.timeText).join();
  check('times: are written right', seen === '12:00 AM,12:05 AM,11:59 AM,12:00 PM,01:30 PM,11:59 PM', seen);
  seen = [100, 4000, 48000, 125000, 9999999.99, 99.5].map(app.rupees).join(' ');
  check('fares: are written the Indian way', seen === '₹100 ₹4,000 ₹48,000 ₹1,25,000 ₹99,99,999.99 ₹99.50', seen);
}

async function testBookings(folder) {
  let app = await startApp(folder);
  await openAdmin();
  const asAdmin = async (method, route, values) => (await call(method, `/rest/v1/${route}`, values, adminToken)).body;
  const all = () => asAdmin('GET', 'bookings?select=*&order=booking_number.desc', null);
  const start = await all();
  const last = start[0]?.booking_number ?? 0;
  const added = async () => (await all()).filter((row) => row.booking_number > last);
  const idOf = Object.fromEntries((await details()).map((row) => [row.phone, row.id]));
  const id = idOf[people.CUSTOMER.phone];
  const table = () => app.server().from('bookings');
  const admin = (name, values) => asAdmin('POST', `rpc/${name}`, values);
  const refusal = 'The booking was not accepted. Please check the details.';
  let seen;
  try {
    // Every vehicle with both trips.
    await logIn(app, 'CUSTOMER');
    seen = await asAdmin('GET', 'vehicle_types?select=id,name&is_active=eq.true&order=sort_order', null);
    check('vehicles: the app has the same eight as the database', same(seen, app.vehicles) && seen.length === 8, seen);
    for (const { id: vehicle, name } of app.vehicles) {
      await closeAll(id);
      for (const trip of ['One Way', 'Round Trip']) {
        const form = filled(app, { vehicle, trip });
        const number = await app.postBooking(id, form);
        const [row] = await added();
        const isRight =
          row.booking_number === number &&
          row.customer_id === id &&
          row.vehicle_type_id === vehicle &&
          row.trip_type === (trip === 'One Way' ? 'one_way' : 'round_trip') &&
          row.pickup_address === 'Saharanpur' &&
          row.drop_address === 'Delhi' &&
          same(app.toIndianTime(new Date(row.pickup_at)), { date: form.date, time: form.time }) &&
          (trip === 'One Way'
            ? row.return_at === null
            : same(app.toIndianTime(new Date(row.return_at)), { date: form.returnDate, time: form.returnTime })) &&
          row.status === 'pending' &&
          row.fare_amount === null &&
          row.notes === null;
        check(`customer: posts ${name}, ${trip}; it is pending and has no fare`, isRight, row);
      }
    }
    check('customer: that made exactly 16 bookings', (await added()).length === 16);
    await closeAll(id);
    await app.postBooking(id, filled(app, { pickup: ' आगरा ', drop: 'a'.repeat(300), notes: ' दो बैग ' }));
    [seen] = await added();
    const kept = seen.pickup_address === 'आगरा' && seen.drop_address.length === 300 && seen.notes === 'दो बैग';
    check('customer: Hindi text, a long address and notes are kept', kept, seen);

    for (let more = 0; more < 4; more += 1) await app.postBooking(id, filled(app, { notes: `Number ${more}` }));
    seen = await listOf(app, id);
    const newestFirst = (await added()).slice(0, 20).map((row) => row.booking_number);
    check('list: the latest 20, the newest first', same(seen.map((b) => b.number), newestFirst), seen);
    const [first] = seen;
    const shown = [first.status, first.trip, first.vehicle, first.from, first.to, first.fare, first.driver];
    const posted = ['pending', 'One Way', 'ertiga', 'Saharanpur', 'Delhi', null, null];
    check('list: shows what was posted', same(shown, posted), first);

    await testLimit(app, id, added);
    await testRetries(app, id, added);
    await testLists(app, id, asAdmin);
    await testCancel(app, id, start, admin);
    await closeAll(id);
    await app.postBooking(id, filled(app));
    await testAttacks(app, id, idOf[people.OTHER_CUSTOMER.phone], added, admin);

    // A vehicle that an admin has switched off, and roles that cannot book.
    await asAdmin('PATCH', 'vehicle_types?id=eq.bus', { is_active: false });
    seen = await problem(() => app.postBooking(id, filled(app, { vehicle: 'bus' })));
    await asAdmin('PATCH', 'vehicle_types?id=eq.bus', { is_active: true });
    check('customer: cannot book a vehicle that is switched off', seen === refusal, seen);
    await app.logOut();
    let count = (await added()).length;
    for (const role of ['SUPPLIER', 'DRIVER', 'ADMIN']) {
      const own = idOf[people[role].phone];
      await logIn(app, role);
      seen = await problem(() => app.postBooking(own, filled(app)));
      check(`${role.toLowerCase()}: cannot book, the database refuses`, seen === refusal, seen);
      seen = await listOf(app, own);
      check(`${role.toLowerCase()}: the list of own bookings is empty`, same(seen, []), seen);
      await app.logOut();
    }
    check('supplier, driver, admin: nothing was saved', (await added()).length === count);

    await closeAll(id);
    await testDriver(folder, id, idOf, admin);

    // Blocked while the app is open.
    app = await startApp(folder);
    await logIn(app, 'CUSTOMER');
    const own = await app.postBooking(id, filled(app));
    const { id: ownId } = (await added()).find((row) => row.booking_number === own);
    count = (await added()).length;
    await setStatus('CUSTOMER', 'blocked');
    seen = await problem(() => app.cancelBooking(ownId, 'Blocked'));
    const { status } = (await added()).find((row) => row.id === ownId);
    check('blocked: cannot cancel', seen !== null && status === 'pending', [seen, status]);
    seen = await app.loadBooking(ownId);
    check('blocked: cannot open the details', seen === null, seen);
    seen = await problem(() => app.postBooking(id, filled(app)));
    check('blocked: cannot book', seen === refusal, seen);
    seen = await listOf(app, id);
    check('blocked: sees no bookings', same(seen, []), seen);
    seen = await app.restoreLogin();
    check('blocked: the app logs the person out', seen === 'blocked' && app.currentAccount() === null, seen);
    check('blocked: nothing was saved', (await added()).length === count);
  } finally {
    // Removes only what this test made.
    await sql(`
      update public.profiles set status = 'active' where phone = '${people.CUSTOMER.phone}';
      update public.vehicle_types set is_active = true where id = 'bus';
      delete from public.booking_assignments where booking_id in
        (select id from public.bookings where booking_number > ${last});
      delete from public.booking_status_history where booking_id in
        (select id from public.bookings where booking_number > ${last});
      delete from public.bookings where booking_number > ${last};
      delete from public.drivers where phone = '+916400000022';
    `);
  }
  seen = await all();
  check('the bookings are as they were before', same(seen, start), seen);
}

// The connection drops at different moments.
async function testRetries(app, id, added) {
  const post = (form) => problem(() => app.postBooking(id, form));
  const count = async () => (await added()).length;
  let before = await count();
  let seen = await withoutDatabase(noInternet, () => post(filled(app, { notes: 'Offline' })));
  check('no internet: the app says so', seen?.startsWith('Could not reach'), seen);
  check('no internet: nothing was saved', (await count()) === before);

  const lost = (send, method) => (method === 'POST' ? losesAnswer(send) : send());
  const never = (send, method) => (method === 'POST' ? noInternet() : send());
  const broken = async (send, method) => {
    const answer = await send();
    return method === 'POST' ? new Response('{"message":"Bad gateway"}', { status: 502 }) : answer;
  };
  for (const [what, answer] of [
    ['the answer gets lost', lost],
    ['the server answers with an error after saving', broken],
    ['the booking never arrives', never],
  ]) {
    await closeAll(id);
    before = await count();
    const form = filled(app, { notes: what });
    seen = await withoutDatabase(answer, () => post(form));
    check(`${what}: the app says that it does not know`, seen?.startsWith('Could not reach'), seen);
    seen = await withoutDatabase(noInternet, () => post(form));
    check(`${what}: a try without internet changes nothing`, seen?.startsWith('Could not reach'), seen);
    seen = await app.postBooking(id, form);
    const rows = await added();
    const once = rows.length === before + 1 && rows[0].booking_number === seen;
    check(`${what}: the next try gives one booking and its number`, once, [seen, rows.length - before]);
  }

  await closeAll(id);
  before = await count();
  await withoutDatabase(lost, () => post(filled(app, { notes: 'First' })));
  seen = await post(filled(app, { notes: 'Second' }));
  const [{ booking_number }] = await added();
  check('changed after a lost answer: the app tells about the first', seen?.includes(String(booking_number)), seen);
  check('changed after a lost answer: nothing more was posted', (await count()) === before + 1);
  seen = await post(filled(app, { notes: 'Second' }));
  check('changed after a lost answer: a second one is possible then', seen === null && (await count()) === before + 2);

  seen = [await app.postBooking(id, filled(app)), await app.postBooking(id, filled(app))];
  check('two equal bookings on purpose are possible', seen[0] !== seen[1] && (await count()) === before + 4, seen);

  seen = await withoutDatabase(noInternet, () => problem(() => listOf(app, id)));
  check('no internet: the list says so, and is not just empty', seen?.startsWith('Could not reach'), seen);
}

// At most 5 open bookings, also when requests arrive at the same moment.
async function testLimit(app, id, added) {
  const count = async () => (await added()).length;
  const full = 'You already have 5 open bookings. You can book again when one of them is completed or cancelled.';
  const post = (change) => problem(() => app.postBooking(id, filled(app, change)));
  const [first] = await listOf(app, id);
  let before = await count();
  let seen = await post();
  check('limit: the sixth open booking is refused, and the app says why', seen === full, seen);
  check('limit: nothing was saved', (await count()) === before);
  await app.cancelBooking(first.id, 'Changed plans');
  seen = await post();
  check('limit: after cancelling one, the next is possible', seen === null && (await count()) === before + 1, seen);

  // Requests at the same moment, without the app.
  const send = (request_id, notes) =>
    app.server().from('bookings').insert({
      ...{ trip_type: 'one_way', vehicle_type_id: 'suv', pickup_address: 'Agra', drop_address: 'Delhi' },
      ...{ pickup_at: new Date(Date.now() + DAY).toISOString(), request_id, notes },
    });
  const codes = (answers) => answers.map(({ error }) => error?.code ?? 'saved').sort().join();
  const uuid = () => globalThis.crypto.randomUUID();
  await closeAll(id);
  before = await count();
  const once = uuid();
  seen = codes(await Promise.all(Array.from({ length: 6 }, () => send(once, 'Same'))));
  const five = Array(5).fill('23505').join();
  check('same moment: 6 equal requests give one booking', seen === `${five},saved`, seen);
  check('same moment: only one was saved', (await count()) === before + 1);
  for (let more = 0; more < 3; more += 1) await send(uuid(), 'Fill');
  seen = codes(await Promise.all(Array.from({ length: 6 }, () => send(uuid(), 'Different'))));
  const refusals = Array(5).fill('PT409').join();
  check('same moment: 6 different requests for the last place give one', seen === `${refusals},saved`, seen);
  check('same moment: there are 5 open ones, not more', (await count()) === before + 5);
  seen = codes([await send(once, 'Same')]);
  check('limit: a retry of a saved booking is known as such, not as a sixth', seen === '23505', seen);

  await closeAll(id);
  before = await count();
  const form = filled(app, { notes: 'Two taps' });
  seen = await Promise.all([app.postBooking(id, form), app.postBooking(id, form)]);
  check('two taps: both get the same number', seen[0] === seen[1] && (await count()) === before + 1, seen);

  // The answer for the last free place gets lost.
  for (let more = 0; more < 3; more += 1) await app.postBooking(id, filled(app));
  const last = filled(app, { notes: 'Last place' });
  const lost = (go, method) => (method === 'POST' ? losesAnswer(go) : go());
  await withoutDatabase(lost, () => problem(() => app.postBooking(id, last)));
  seen = await problem(() => app.postBooking(id, last));
  check('last place: a lost answer and a retry give one booking', seen === null && (await count()) === before + 5, seen);
  seen = await post();
  check('last place: the limit still counts after that', seen === full, seen);
  await closeAll(id);
}

// Pages, search and filters, compared with what the admin reads.
async function testLists(app, id, asAdmin) {
  const special = 'Gate 5, "Taj" (East) 100% new_road \\ A*B';
  await sql(`
    create temporary table made as
    with new as (
      insert into public.bookings
        (customer_id, trip_type, vehicle_type_id, pickup_address, drop_address, pickup_at, return_at)
      select '${id}', (case when n % 3 = 0 then 'round_trip' else 'one_way' end)::public.trip_type, 'suv',
        case n % 4 when 0 then 'Haridwar Station' when 1 then 'मथुरा' when 2 then 'Agra Fort' else 'Karnal' end,
        case when n = 7 then '${special}' else 'Place ' || n end,
        -- Pickups at midnight in India, ten days after each other in five groups.
        (date_trunc('day', now() at time zone 'Asia/Kolkata') + make_interval(days => 10 * (1 + n % 5)))
          at time zone 'Asia/Kolkata' - make_interval(mins => n % 2),
        case when n % 3 = 0 then now() + interval '90 days' end
      from generate_series(1, 120) n returning id, booking_number
    ) select id, row_number() over (order by booking_number) / 4 % 4 as kind from new;
    update public.bookings b set status = 'cancelled', status_note = 'Test' from made where made.id = b.id and kind = 0;
    update public.bookings b set status = 'expired', status_note = 'Test' from made where made.id = b.id and kind = 1;
    update public.bookings b set status = 'confirmed', fare_amount = 900
      from made where made.id = b.id and kind = 2;
  `);
  const all = await asAdmin('GET', `bookings?select=*&customer_id=eq.${id}&order=booking_number.desc`, null);
  const numbers = (rows) => rows.map((row) => row.number ?? row.booking_number);
  // Goes through every page, like "Load More".
  const pages = async (filter = {}, between = async () => {}) => {
    const sizes = [];
    const found = [];
    for (let more = true; more; ) {
      const before = found.at(-1)?.number;
      const page = await app.loadBookings(id, { ...app.noFilter, ...filter }, { before });
      found.push(...page.bookings);
      sizes.push(page.bookings.length);
      ({ more } = page);
      if (sizes.length === 1) await between();
    }
    return { found, sizes };
  };
  let { found, sizes } = await pages();
  check('pages: more than 100 bookings, all shown once, the newest first',
    all.length > 100 && same(numbers(found), numbers(all)), [all.length, found.length]);
  const fullPages = sizes.slice(0, -1).every((size) => size === 20) && sizes.at(-1) > 0;
  check('pages: 20 at a time and no empty last page', fullPages, sizes);
  let page = await app.loadBookings(id, app.noFilter, { limit: 100 });
  check('pages: a longer list can be loaded again at once', page.more && page.bookings.length === 100);
  page = await app.loadBookings(id, app.noFilter, { limit: all.length });
  check('pages: exactly the last one, there is no more', !page.more && page.bookings.length === all.length);

  // Every filter against the same choice from everything.
  const midnight = (days) => app.toIndianTime(new Date(Date.now() + days * DAY)).date;
  const [from, to] = [midnight(20), midnight(29)];
  const dayOf = (row) => app.toIndianTime(new Date(row.pickup_at)).date;
  const has = (row, text) =>
    [row.pickup_address, row.drop_address].some((place) => place.toLowerCase().includes(text.toLowerCase()));
  const some = all.find((row) => row.status === 'expired').booking_number;
  const cases = [
    ...app.allStatuses.map((status) => [status, { statuses: [status] }, (row) => row.status === status]),
    ...app.statusGroups.slice(1).map(({ label, statuses }) =>
      [`group ${label}`, { statuses }, (row) => statuses.includes(row.status)]),
    ['One Way', { trip: 'One Way' }, (row) => row.trip_type === 'one_way'],
    ['Round Trip', { trip: 'Round Trip' }, (row) => row.trip_type === 'round_trip'],
    ['from a day', { from }, (row) => dayOf(row) >= from],
    ['to a day', { to }, (row) => dayOf(row) <= to],
    ['one day only, from midnight to midnight', { from, to: from }, (row) => dayOf(row) === from],
    ['part of a pickup, small letters', { search: 'haridwar' }, (row) => has(row, 'haridwar')],
    ['Hindi', { search: ' मथुरा ' }, (row) => has(row, 'मथुरा')],
    ['the whole ID', { search: String(some) }, (row) => row.booking_number === some],
    ['the ID as it is written on the card', { search: `ID:${some}` }, (row) => row.booking_number === some],
    ['the start of an ID', { search: '10000' }, (row) => String(row.booking_number).startsWith('10000')],
    ['commas, quotes, brackets and signs', { search: special }, (row) => row.drop_address === special],
    ['a percent sign is no wildcard', { search: '100%' }, (row) => has(row, '100%')],
    ['an underscore is no wildcard', { search: 'new_road' }, (row) => has(row, 'new_road')],
    ['something that does not exist', { search: 'Atlantis' }, () => false],
    ['an attempt to widen the search', { search: 'x,customer_id.not.is.null)' }, () => false],
    ['search, statuses, trip and dates together',
      { search: 'agra', statuses: ['cancelled', 'expired', 'confirmed'], trip: 'One Way', from, to: midnight(45) },
      (row) => has(row, 'agra') && ['cancelled', 'expired', 'confirmed'].includes(row.status) &&
        row.trip_type === 'one_way' && dayOf(row) >= from && dayOf(row) <= midnight(45)],
  ];
  const never = ['assigned', 'on_trip', 'something that does not exist', 'an attempt to widen the search'];
  for (const [what, filter, fits] of cases) {
    const expected = numbers(all.filter(fits));
    ({ found } = await pages(filter));
    const isRight = same(numbers(found), expected) && expected.length > 0 !== never.includes(what);
    check(`filter: ${what} (${expected.length})`, isRight, [numbers(found), expected]);
  }

  // A booking arrives while the person reads the first page.
  await closeAll(id);
  let extra;
  ({ found } = await pages({}, async () => (extra = await app.postBooking(id, filled(app)))));
  const complete = same(numbers(found), numbers(all)) && !numbers(found).includes(extra);
  check('pages: a booking that arrives in between hides or repeats nothing', complete, extra);
  const [top] = await listOf(app, id);
  check('pages: and is the first after loading again', top.number === extra, top);
  await closeAll(id);
}

// The details with their history, and cancelling.
async function testCancel(app, id, start, admin) {
  const late = 'This booking can no longer be cancelled.';
  const cancel = (booking, reason = 'Changed plans') => problem(() => app.cancelBooking(booking, reason));
  const make = async (change) => {
    const number = await app.postBooking(id, filled(app, change));
    return (await listOf(app, id)).find((row) => row.number === number).id;
  };
  const steps = (booking) => booking.history.map(({ status }) => status).join();
  const booking = await make({ notes: 'Two bags', trip: 'Round Trip' });
  let seen = await app.loadBooking(booking);
  const isComplete =
    seen.notes === 'Two bags' &&
    seen.returnAt instanceof Date &&
    seen.trip === 'Round Trip' &&
    steps(seen) === 'pending';
  check('details: notes, return and the first line of the history', isComplete, seen);

  for (const reason of ['', '   ']) {
    seen = await cancel(booking, reason);
    check(`cancel: "${reason}" is no reason`, seen === 'Please enter a reason.', seen);
  }
  seen = await app.server().rpc('cancel_booking', { booking_id: booking });
  check('cancel: without the app, the database asks for the reason too', seen.error !== null, seen);
  seen = await app.loadBooking(booking);
  check('cancel: nothing changed so far', seen.status === 'pending' && steps(seen) === 'pending', seen);
  seen = await cancel(booking, ' मेरा प्लान बदल गया ');
  check('cancel: works with a reason', seen === null, seen);
  seen = await app.loadBooking(booking);
  const isKept = steps(seen) === 'pending,cancelled' && seen.history[1].note === 'मेरा प्लान बदल गया';
  check('cancel: the details show the status and the reason', seen.status === 'cancelled' && isKept, seen);
  seen = await cancel(booking);
  check('cancel: a second time is refused', seen === late, seen);

  const confirmed = await make();
  await admin('confirm_booking', { booking_id: confirmed, fare: 2500 });
  seen = await app.loadBooking(confirmed);
  const fares = same(seen.history.map(({ fare }) => fare), [null, 2500]);
  check('details: the history shows the fare of the confirmation', seen.fare === 2500 && fares, seen);
  seen = await cancel(confirmed);
  check('cancel: a confirmed booking can be cancelled', seen === null, seen);

  const unsure = await make();
  const lost = (send, method) => (method === 'POST' ? losesAnswer(send) : send());
  seen = await withoutDatabase(lost, () => cancel(unsure));
  const after = await app.loadBooking(unsure);
  const known = seen?.startsWith('Could not reach') && after.status === 'cancelled';
  check('cancel: after a lost answer, the details show that it worked', known, [seen, after]);

  const foreign = start.find((row) => row.customer_id !== id);
  seen = [await app.loadBooking(foreign.id), await cancel(foreign.id)];
  check('cancel: the booking of another customer is neither shown nor cancelled', same(seen, [null, late]), seen);
  const [now] = await sql(`select status from public.bookings where id = '${foreign.id}'`);
  check('cancel: and it did not change', now.status === foreign.status, now);
}

// What someone could try with the own login but without the app.
async function testAttacks(app, id, other, added, admin) {
  const table = () => app.server().from('bookings');
  const before = await added();
  const soon = new Date(Date.now() + DAY).toISOString();
  const later = new Date(Date.now() + 2 * DAY).toISOString();
  const trip = {
    ...{ trip_type: 'one_way', vehicle_type_id: 'suv', pickup_address: 'Agra', drop_address: 'Delhi', pickup_at: soon },
  };
  for (const [what, change, code] of [
    ['for someone else', { customer_id: other }, '42501'],
    ['with a fare', { fare_amount: 1 }, '42501'],
    ['as confirmed', { status: 'confirmed' }, '42501'],
    ['with an invented booking ID', { booking_number: 5 }, '428C9'],
    ['in the past', { pickup_at: '2026-01-01T00:00:00Z' }, '42501'],
    ['with an unknown vehicle', { vehicle_type_id: 'rocket' }, '42501'],
    ['as a round trip without a return', { trip_type: 'round_trip' }, '23514'],
    ['as a round trip that returns too early', { trip_type: 'round_trip', return_at: soon }, '23514'],
    ['one way with a return', { return_at: later }, '23514'],
    ['without a real pickup place', { pickup_address: '   ' }, '23514'],
    ['with a drop of 301 letters', { drop_address: 'a'.repeat(301) }, '23514'],
    ['with notes of 501 letters', { notes: 'a'.repeat(501) }, '23514'],
  ]) {
    const { error } = await table().insert({ ...trip, ...change }).select('id');
    check(`attack: a booking ${what} is refused`, error?.code === code, error);
  }
  const [{ id: booking_id }] = before;
  const update = (values) => table().update(values).eq('id', booking_id).select('id');
  const request_id = '00000000-0000-4000-8000-000000000000';
  const changes = [{ request_id }, { fare_amount: 1 }, { status: 'confirmed' }, { notes: 'New' }];
  let seen = await Promise.all(changes.map(update));
  check('attack: the own fare, status and details cannot be changed', seen.every(refused), seen);
  seen = await table().delete().eq('id', booking_id).select('id');
  check('attack: the own booking cannot be deleted', refused(seen), seen);
  seen = await Promise.all([
    app.server().rpc('confirm_booking', { booking_id, fare: 1 }),
    app.server().rpc('assign_booking', { booking_id, supplier_id: other }),
  ]);
  check('attack: a customer cannot confirm or assign', seen.every(({ error }) => error?.code === '42501'), seen);

  seen = await Promise.all([
    app.server().rpc('expire_bookings'),
    app.server().schema('private').rpc('expire_bookings'),
    app.server().schema('private').from('booking_expiry_runs').select('id'),
    app.server().schema('cron').from('job').select('jobid'),
  ]);
  check('attack: nobody can start or read the scheduler', seen.every(({ error }) => error !== null), seen);

  await app.logOut();
  await logIn(app, 'OTHER_CUSTOMER');
  seen = await listOf(app, id);
  check('attack: another customer sees none of them', same(seen, []), seen);
  seen = await table().select('id').eq('id', booking_id);
  check('attack: also not by its id', refused(seen), seen);
  seen = [await app.loadBooking(booking_id), await problem(() => app.cancelBooking(booking_id, 'Not mine'))];
  check('attack: nor opens or cancels it', seen[0] === null && seen[1] !== null, seen);
  seen = await app.server().from('booking_status_history').select('id').eq('booking_id', booking_id);
  check('attack: nor reads its history', refused(seen), seen);
  seen = await app.server().rpc('trip_details', { booking_id });
  check('attack: and gets no trip details', refused(seen), seen);
  await app.logOut();
  await logIn(app, 'CUSTOMER');
  seen = await added();
  check('attack: none of that changed anything', same(seen, before), seen);
}

// A booking on its way through the admin, as the customer sees it.
async function testDriver(folder, id, idOf, admin) {
  const app = await startApp(folder);
  await logIn(app, 'CUSTOMER');
  const number = await app.postBooking(id, filled(app));
  const mine = async () => (await listOf(app, id)).find((booking) => booking.number === number);
  const booking_id = (await mine()).id;
  const supplier_id = idOf[people.SUPPLIER.phone];
  const [crew] = await sql(`
    insert into public.drivers (supplier_id, full_name, phone)
    values ('${supplier_id}', 'Second Driver', '+916400000022');
    select d.id as driver_id, d.full_name, v.id as vehicle_id, v.registration_number, v.model,
      (select id from public.drivers where phone = '+916400000022') as second
    from public.drivers d join public.vehicles v using (supplier_id) where d.phone = '${people.DRIVER.phone}' limit 1
  `);
  const { driver_id, vehicle_id } = crew;

  await admin('confirm_booking', { booking_id, fare: 4000 });
  let seen = await mine();
  const confirmed = seen.status === 'confirmed' && seen.fare === 4000 && seen.driver === null;
  check('driver: confirmed, the customer sees the fare and no driver', confirmed, seen);
  await admin('assign_booking', { booking_id, supplier_id });
  seen = await mine();
  const none = seen.status === 'assigned' && seen.driver === null;
  check('driver: assigned to a supplier only, there is no driver yet', none, seen);
  await admin('assign_booking', { booking_id, supplier_id, driver_id, vehicle_id });
  seen = await mine();
  const expected = { name: crew.full_name, car: crew.registration_number, model: crew.model };
  check('driver: the customer sees name and car', same(seen.driver, expected), seen);

  const real = globalThis.fetch;
  let received = '';
  globalThis.fetch = async (...all) => {
    const answer = await real(...all);
    received += await answer.clone().text();
    return answer;
  };
  await mine();
  globalThis.fetch = real;
  const noPhone = received.includes(crew.full_name) && !received.includes('+91');
  check('driver: no phone number is sent to the customer', noPhone);
  seen = await withoutDatabase(
    (send, method) => (method === 'POST' ? noInternet() : send()),
    mine,
  );
  check('driver: "unknown" when the details cannot be loaded', seen.driver === 'unknown', seen);
  await admin('set_trip_crew', { booking_id, driver_id: crew.second, vehicle_id });
  seen = await mine();
  check('driver: a new driver is shown after a change', seen.driver?.name === 'Second Driver', seen);
  await admin('set_trip_crew', { booking_id, driver_id, vehicle_id });
  await app.logOut();

  // The supplier and the driver may read this booking now, but it is not one they made.
  for (const role of ['SUPPLIER', 'DRIVER']) {
    await logIn(app, role);
    seen = await app.server().from('bookings').select('id').eq('id', booking_id);
    const list = await listOf(app, idOf[people[role].phone]);
    const separate = seen.data?.length === 1 && list.length === 0;
    await problem(() => app.cancelBooking(booking_id, 'Not mine'));
    const [{ status }] = await sql(`select status from public.bookings where id = '${booking_id}'`);
    check(`driver: the ${role.toLowerCase()} cannot cancel it`, status === 'assigned', status);
    check(`driver: the ${role.toLowerCase()} may read it, but it is not in the own list`, separate, [seen, list]);
    await app.logOut();
  }
  await logIn(app, 'ADMIN');
  const code = authenticatorCode(factor.secret);
  const second = await app.server().auth.mfa.challengeAndVerify({ factorId: factor.id, code });
  seen = await app.server().from('bookings').select('id');
  const own = await listOf(app, idOf[people.ADMIN.phone]);
  const onlyOwn = !second.error && seen.data?.length > 1 && own.length === 0;
  check('admin, second step: may read all, but the list shows only own ones', onlyOwn, [second.error, own]);
  await app.logOut();

  await logIn(app, 'CUSTOMER');
  await admin('start_trip', { booking_id });
  seen = await mine();
  check('driver: is shown during the trip', seen.status === 'on_trip' && seen.driver?.name === crew.full_name, seen);
  seen = await problem(() => app.cancelBooking(booking_id, 'Too late'));
  const { status } = await mine();
  check('driver: a trip that has started cannot be cancelled by the customer', seen !== null && status === 'on_trip');
  await admin('complete_trip', { booking_id });
  seen = await mine();
  check('driver: is not shown after the trip', seen.status === 'completed' && seen.driver === null, seen);
  seen = (await app.loadBooking(booking_id)).history.map((step) => step.status).join();
  check('details: the history has every step', seen.startsWith('pending,confirmed,assigned') &&
    seen.endsWith('on_trip,completed'), seen);
  await app.logOut();
}

// Waits for the real scheduler, which runs every five minutes.
async function testScheduler(folder) {
  const app = await startApp(folder);
  await logIn(app, 'OTHER_CUSTOMER');
  const [{ id }] = await sql(`select id from public.profiles where phone = '${people.OTHER_CUSTOMER.phone}'`);
  const make = (pickup) => `
    insert into public.bookings (customer_id, trip_type, vehicle_type_id, pickup_address, drop_address, pickup_at)
    values ('${id}', 'one_way', 'suv', 'Scheduler', 'Test', now() + interval '${pickup}') returning id`;
  const [{ id: past }] = await sql(make('-1 minute'));
  const [{ id: future }] = await sql(make('1 hour'));
  const [{ id: confirmed }] = await sql(make('-1 minute'));
  const ids = [past, future, confirmed].map((one) => `'${one}'`).join();
  try {
    await sql(`update public.bookings set status = 'confirmed', fare_amount = 900 where id = '${confirmed}'`);
    let seen;
    for (const end = Date.now() + 6 * 60_000; Date.now() < end; ) {
      seen = await app.loadBooking(past);
      if (seen.status !== 'pending') break;
      await new Promise((done) => setTimeout(done, 10_000));
    }
    const note = seen.history.at(-1).note;
    const isExpired = seen.status === 'expired' && note === 'Not confirmed before the pickup time';
    check('scheduler: a pending booking expired by itself, and the app shows why', isExpired, seen);
    seen = [(await app.loadBooking(future)).status, (await app.loadBooking(confirmed)).status];
    check('scheduler: a later one and a confirmed one did not change', same(seen, ['pending', 'confirmed']), seen);
    [seen] = await sql(`
      select d.status, (
        select max(expired) from private.booking_expiry_runs where ran_at > now() - interval '7 minutes'
      ) as expired from cron.job_run_details d join cron.job j using (jobid)
      where j.jobname = 'expire-bookings' and d.end_time is not null order by d.end_time desc limit 1
    `);
    check('scheduler: the run was logged as successful', seen.status === 'succeeded' && seen.expired >= 1, seen);
  } finally {
    await sql(`
      delete from public.booking_status_history where booking_id in (${ids});
      delete from public.bookings where id in (${ids});
    `);
  }
}

try {
  await inTemporaryFolder(async (folder) => {
    if (process.argv[2] === 'scheduler') return testScheduler(folder);
    await testForm(folder);
    if (process.argv[2] !== 'bookings') {
      await testLogin(folder);
      await testDetails(folder);
    }
    await testBookings(folder);
  });
} catch (error) {
  crashed(error);
}
finish();
