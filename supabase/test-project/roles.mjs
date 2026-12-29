// Signs in as every role on the test project, through the same web API as the app, and checks what each one can
// see and do. It first deletes everything in the test project except the vehicle types. The people it makes stay,
// so the app can be tried with them.
// Not tested here: that an OTP expires and works only once. Supabase accepts the fixed code of a test number at any
// time. The local login tests cover both.
// Usage: npm run test:roles
import { randomUUID } from 'node:crypto';
import { authenticatorCode, checklist, claimsOf, forge } from '../local-test/login/checks.mjs';
import { openProject } from './project.mjs';

const { check, crashed, finish } = checklist();
const { sql, call, people, password } = await openProject();
const customer = people.CUSTOMER;
const otherCustomer = people.OTHER_CUSTOMER;
const blockedCustomer = people.BLOCKED_CUSTOMER;
const supplier = people.SUPPLIER;
const driver = people.DRIVER;
const admin = people.ADMIN;
const everyone = [customer, otherCustomer, blockedCustomer, supplier, driver, admin];

const sendOtp = ({ phone }) => call('POST', '/auth/v1/otp', { phone, create_user: true });
const checkOtp = ({ phone, otp }, token = otp) =>
  call('POST', '/auth/v1/verify', { type: 'sms', phone, token });
const setPassword = (person, text) => call('PUT', '/auth/v1/user', { password: text }, person.token);
const logIn = ({ phone }, text = password) =>
  call('POST', '/auth/v1/token?grant_type=password', { phone, password: text });
const action = (name, values, person) => call('POST', `/rest/v1/rpc/${name}`, values, person?.token);
const read = (table, person, filter = '') => call('GET', `/rest/v1/${table}?select=*${filter}`, null, person?.token);
const add = (table, row, person) => call('POST', `/rest/v1/${table}`, row, person.token);
const change = (table, id, values, person) => call('PATCH', `/rest/v1/${table}?id=eq.${id}`, values, person.token);
const roleOf = async (person) => (await action('my_role', {}, person)).body;

// What the web API answers.
const done = ({ status }) => status >= 200 && status < 300;
const forbidden = ({ status, body }) => [401, 403].includes(status) && body?.code === '42501';
const notFound = ({ status }) => status === 404;

const signUp = async (person) => {
  const sent = await sendOtp(person);
  const answer = await checkOtp(person);
  if (!done(sent) || !done(answer)) return false;
  person.token = answer.body.access_token;
  person.id = answer.body.user.id;
  return done(await setPassword(person, password));
};

const TABLES = [
  'admin_activity',
  'booking_assignments',
  'booking_status_history',
  'bookings',
  'conversation_reads',
  'conversations',
  'customers',
  'drivers',
  'messages',
  'notification_settings',
  'notifications',
  'payments',
  'profiles',
  'push_tokens',
  'suppliers',
  'trip_locations',
  'vehicle_types',
  'vehicles',
];
// Each action with the values it needs.
const ACTIONS = {
  accept_driver_invite: ['driver_id'],
  admin_bookings: [],
  admin_dashboard: [],
  admin_report: ['from_date', 'to_date'],
  advance_trip: ['booking_id', 'step'],
  allow_otp_message: ['phone'],
  assign_booking: ['booking_id', 'supplier_id'],
  cancel_booking: ['booking_id'],
  complete_trip: ['booking_id'],
  confirm_booking: ['booking_id', 'fare'],
  crew_for: ['booking_id'],
  export_bookings: ['from_date', 'to_date'],
  finish_push_job: ['id'],
  forget_push_token: ['token'],
  mark_chat_read: ['conversation_id'],
  my_chats: [],
  my_dashboard: [],
  my_driver_invites: [],
  my_earnings: ['from_date', 'to_date'],
  my_role: [],
  open_chat: ['kind'],
  push_tickets_to_check: [],
  register_push_token: ['token', 'platform'],
  set_fare: ['booking_id', 'fare', 'old_fare'],
  set_my_availability: ['available'],
  set_trip_crew: ['booking_id', 'driver_id', 'vehicle_id'],
  share_location: ['booking_id', 'latitude', 'longitude', 'accuracy', 'recorded_at'],
  start_trip: ['booking_id'],
  take_push_jobs: [],
  trip_details: ['booking_id'],
  trip_progress: ['booking_id'],
  unassign_booking: ['booking_id'],
};

// Everything a person can read, as "table count" pairs.
const sees = async (person) => {
  const answers = await Promise.all(TABLES.map((table) => read(table, person)));
  return TABLES.map((table, index) => `${table} ${answers[index].body.length ?? 'refused'}`)
    .filter((line) => !line.endsWith(' 0'))
    .join(', ');
};

try {
  // Refuses to delete anything if it finds a number that is not made up.
  await sql(`
    do $$
    begin
      if exists (select 1 from auth.users where phone is null or phone not like '916400000%') then
        raise exception 'There is an account that is not a test person. Nothing was deleted.';
      end if;
      execute (
        select 'truncate ' || string_agg(format('%I.%I', schemaname, tablename), ', ') || ' restart identity'
        from pg_tables
        where schemaname in ('public', 'private') and tablename <> 'vehicle_types'
      );
      delete from auth.users;
    end;
    $$;
  `);

  // Not signed in ------------------------------------------------------------------------------

  let answers = await Promise.all(TABLES.map((table) => read(table)));
  check(`signed out: none of the ${TABLES.length} tables can be read`, answers.every(forbidden), answers);
  answers = await Promise.all(
    Object.entries(ACTIONS).map(([name, values]) =>
      action(name, Object.fromEntries(values.map((value) => [value, null]))),
    ),
  );
  check(`signed out: none of the ${answers.length} actions can be used`, answers.every(forbidden), answers);

  // Sign-up ------------------------------------------------------------------------------------

  let answer = await sendOtp(customer);
  check('sign-up: Supabase accepts a test number without an SMS', done(answer), answer);
  answer = await sendOtp(customer);
  check('sign-up: a second OTP at once is refused', answer.status === 429, answer);
  answer = await checkOtp(customer, String((Number(customer.otp) + 1) % 1_000_000).padStart(6, '0'));
  check('sign-up: a wrong OTP is refused', answer.body.error_code === 'otp_expired', answer);
  answer = await checkOtp(customer);
  check('sign-up: the right OTP signs the person in', done(answer), answer);
  // Sometimes a second has already passed.
  const { expires_in } = answer.body;
  check('sign-up: the access token lasts 1 hour', expires_in > 3595 && expires_in <= 3600, expires_in);
  customer.token = answer.body.access_token;
  customer.id = answer.body.user.id;
  answer = await setPassword(customer, 'short1');
  check('sign-up: a short password is refused', answer.body.error_code === 'weak_password', answer);
  answer = await setPassword(customer, 'lettersonly');
  check('sign-up: a password without a number is refused', answer.body.error_code === 'weak_password', answer);
  answer = await setPassword(customer, password);
  check('sign-up: a good password is saved', done(answer), answer);
  const others = everyone.filter((person) => person !== customer);
  const signedUp = await Promise.all(others.map(signUp));
  check(`sign-up: the ${others.length} other test people can sign up too`, signedUp.every(Boolean), signedUp);
  const roles = await Promise.all(everyone.map(roleOf));
  check('sign-up: everyone starts as a customer', roles.every((role) => role === 'customer'), roles);
  answer = await sendOtp({ phone: '+916400000099' });
  check('sign-up: the project cannot send an SMS to any other number', answer.status >= 400, answer);

  // Admin --------------------------------------------------------------------------------------

  const adminAction = (person) => action('confirm_booking', { booking_id: randomUUID(), fare: 100 }, person);
  const firstStep = { token: admin.token };
  const addApp = () =>
    call('POST', '/auth/v1/factors', { factor_type: 'totp', friendly_name: 'phone' }, firstStep.token);
  const enterCode = async (person, app, code = authenticatorCode(app.totp.secret)) => {
    const { body } = await call('POST', `/auth/v1/factors/${app.id}/challenge`, {}, person.token);
    return call('POST', `/auth/v1/factors/${app.id}/verify`, { challenge_id: body.id, code }, person.token);
  };

  // Fails until the account has the label address (Supabase bug 2872). Not a check, because it may get fixed.
  const early = await addApp();
  console.log(`     (Supabase bug 2872 is ${done(early) ? 'gone' : 'still there'})`);
  // The label address from supabase/README.md.
  await sql(`update auth.users set email = phone || '@admin.invalid' where phone = '${admin.phone.slice(1)}'`);
  const app = (done(early) ? early : await addApp()).body;
  answer = await enterCode(firstStep, app, '000000');
  check('admin: a wrong authenticator code is refused', answer.status >= 400, answer);
  answer = await enterCode(firstStep, app);
  check('admin: the right code completes the second step', done(answer), answer);
  admin.token = answer.body.access_token;
  check('admin: that alone makes nobody an admin', forbidden(await adminAction(admin)));
  // Together in one query: a notification, which only the server can write, and the command that adds an admin.
  const added = await sql(`
    insert into public.notifications (recipient_id, title, body) values ('${customer.id}', 'Test', 'Test');
    insert into private.admins (profile_id, authenticator_id)
    select p.id, f.id
    from public.profiles p
    join auth.mfa_factors f on f.user_id = p.id and f.factor_type = 'totp' and f.status = 'verified'
    where p.phone = '${admin.phone}'
    returning profile_id;
  `);
  check('admin: the owner adds the person', added.length === 1 && added[0].profile_id === admin.id, added);
  check('admin: the app is told the role', (await roleOf(admin)) === 'admin');
  check('admin: admin actions work after the second step', notFound(await adminAction(admin)));
  check('admin: they are refused after the first step only', forbidden(await adminAction(firstStep)));
  answer = await adminAction({ token: forge(firstStep.token, { aal: 'aal2' }) });
  check('admin: a token edited to say "second step" is rejected', answer.status === 401, answer);

  // Customer books -----------------------------------------------------------------------------

  const trip = {
    trip_type: 'one_way',
    vehicle_type_id: 'ertiga',
    pickup_address: 'Test pickup',
    drop_address: 'Test drop',
    pickup_at: new Date(Date.now() + 36_000_000).toISOString(),
  };
  answer = await add('bookings', trip, customer);
  check('customer: can make a booking', done(answer) && answer.body[0].status === 'pending', answer);
  const booking_id = answer.body[0].id;
  answer = await add('bookings', trip, otherCustomer);
  check('customer: another customer can too', done(answer), answer);
  answer = await add('bookings', { ...trip, customer_id: otherCustomer.id }, customer);
  check('customer: cannot book in the name of someone else', forbidden(answer), answer);
  answer = await add('bookings', { ...trip, pickup_at: '2026-01-01T00:00:00Z' }, customer);
  check('customer: cannot book in the past', forbidden(answer), answer);
  answer = await add('bookings', { ...trip, fare_amount: 1 }, customer);
  check('customer: cannot set the fare', forbidden(answer), answer);
  answer = await action('confirm_booking', { booking_id, fare: 1 }, customer);
  check('customer: cannot confirm a booking', forbidden(answer), answer);
  answer = await action('cancel_booking', { booking_id }, otherCustomer);
  check('customer: cannot cancel the booking of someone else', notFound(answer), answer);
  answer = await change('profiles', otherCustomer.id, { full_name: 'Changed' }, customer);
  check('customer: cannot change someone else', done(answer) && answer.body.length === 0, answer);
  answer = await change('profiles', customer.id, { full_name: 'Test Customer' }, customer);
  check('customer: can change the own name', answer.body[0]?.full_name === 'Test Customer', answer);

  // Supplier and driver ------------------------------------------------------------------------

  answer = await add('suppliers', { id: supplier.id, business_name: 'Test Cabs', city: 'Test City' }, supplier);
  check('supplier: can apply', done(answer) && answer.body[0].status === 'pending', answer);
  answer = await change('suppliers', supplier.id, { status: 'approved' }, supplier);
  check('supplier: cannot approve the own application', forbidden(answer), answer);
  const person = { full_name: 'Test Driver', phone: driver.phone, license_number: 'TEST 0000001' };
  answer = await add('drivers', person, supplier);
  check('supplier: cannot add a driver before the approval', forbidden(answer), answer);
  check('supplier: is still a customer until then', (await roleOf(supplier)) === 'customer');
  answer = await change('suppliers', supplier.id, { status: 'approved' }, admin);
  check('admin: can approve a supplier', answer.body[0]?.status === 'approved', answer);
  check('supplier: has the role now, without a new login', (await roleOf(supplier)) === 'supplier');

  answer = await add('drivers', person, supplier);
  check('supplier: can add a driver', done(answer), answer);
  const driver_id = answer.body[0].id;
  const car = { vehicle_type_id: 'ertiga', registration_number: 'TS01AA0001', model: 'Test Ertiga' };
  answer = await add('vehicles', car, supplier);
  check('supplier: can add a vehicle', done(answer), answer);
  const vehicle_id = answer.body[0].id;
  answer = await add('vehicles', { ...car, registration_number: 'TS01AA0002' }, customer);
  check('customer: cannot add a vehicle', forbidden(answer), answer);

  answer = await action('my_driver_invites', {}, customer);
  check('customer: gets no driver invite', answer.body.length === 0, answer);
  answer = await action('accept_driver_invite', { driver_id }, customer);
  check('customer: cannot take the invite of someone else', notFound(answer), answer);
  answer = await action('my_driver_invites', {}, driver);
  check('driver: sees the invite', answer.body[0]?.supplier_name === 'Test Cabs', answer);
  answer = await action('accept_driver_invite', { driver_id }, driver);
  check('driver: can accept it', done(answer), answer);
  check('driver: has the role now', (await roleOf(driver)) === 'driver');

  // The trip -----------------------------------------------------------------------------------

  answer = await action('confirm_booking', { booking_id, fare: 0 }, admin);
  check('admin: a fare of 0 is refused', answer.status === 400, answer);
  answer = await action('confirm_booking', { booking_id, fare: 4000 }, admin);
  check('admin: can confirm a booking with a fare', done(answer), answer);
  answer = await read('bookings', supplier);
  check('supplier: does not see it before it is assigned', answer.body.length === 0, answer);
  answer = await action('assign_booking', { booking_id, supplier_id: supplier.id, driver_id, vehicle_id }, supplier);
  check('supplier: cannot assign it to themselves', forbidden(answer), answer);
  answer = await action('assign_booking', { booking_id, supplier_id: supplier.id, driver_id, vehicle_id }, admin);
  check('admin: can assign it to a supplier, driver and vehicle', done(answer), answer);
  const nowSee = await Promise.all([supplier, driver].map((who) => read('bookings', who)));
  check('supplier, driver: see it now', nowSee.every(({ body }) => body[0]?.id === booking_id), nowSee);

  answer = await action('trip_details', { booking_id }, customer);
  check('customer: sees the phone number of the driver', answer.body[0]?.driver_phone === driver.phone, answer);
  answer = await action('trip_details', { booking_id }, driver);
  check('driver: sees the phone number of the customer', answer.body[0]?.customer_phone === customer.phone, answer);
  answer = await action('trip_details', { booking_id }, otherCustomer);
  check('customer: sees no details of the trip of someone else', answer.body.length === 0, answer);

  answer = await action('open_chat', { kind: 'customer_driver', booking_id }, customer);
  check('customer: can open the chat with the driver', done(answer) && answer.body, answer);
  const conversation_id = answer.body;
  answer = await action('open_chat', { kind: 'customer_driver', booking_id }, driver);
  check('driver: gets the same chat', answer.body === conversation_id, answer);
  answer = await action('open_chat', { kind: 'customer_driver', booking_id }, otherCustomer);
  check('customer: cannot open the chat of someone else', notFound(answer), answer);
  answer = await add('messages', { conversation_id, body: 'Test' }, customer);
  check('customer: can write in it', done(answer), answer);
  answer = await read('messages', driver);
  check('driver: can read it', answer.body.length === 1, answer);
  answer = await read('messages', supplier);
  check('supplier: cannot read what customer and driver write', answer.body.length === 0, answer);

  // The smallest possible picture.
  const picture = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64',
  );
  const upload = (place, person, type = 'image/png', bytes = picture) =>
    call('POST', `/storage/v1/object/${place}`, bytes, person?.token, type);
  const open = (place, person) => call('GET', `/storage/v1/object/authenticated/${place}`, null, person?.token);
  const image_path = `${conversation_id}/${customer.id}/${randomUUID()}.png`;
  const image = `chat-images/${image_path}`;
  const other = (name, type) => `chat-images/${conversation_id}/${name}/${randomUUID()}.${type}`;
  answer = await upload(image, customer);
  check('image: a customer can send one', done(answer), answer);
  answer = await add('messages', { conversation_id, body: '', image_path }, customer);
  check('image: and add it to a message', done(answer), answer);
  check('image: the driver can open it', done(await open(image, driver)));
  const strangers = await Promise.all([otherCustomer, supplier, undefined].map((who) => open(image, who)));
  check('image: nobody outside the chat can', !strangers.some(done), strangers);
  answer = await call('GET', `/storage/v1/object/public/${image}`);
  check('image: it has no public address', !done(answer), answer);
  answer = await upload(other(otherCustomer.id, 'png'), otherCustomer);
  check('image: a stranger cannot add one', !done(answer), answer);
  answer = await upload(other(customer.id, 'html'), customer, 'text/html', '<b>x</b>');
  check('image: another kind of file is refused', !done(answer), answer);
  answer = await upload(other(customer.id, 'png'), customer, 'image/png', Buffer.alloc(5_500_000));
  check('image: more than 5 MB is refused', !done(answer), answer);
  answer = await upload(`driver-photos/${supplier.id}/${driver_id}/photo.png`, supplier);
  check('photo: a supplier can add one of the own driver', done(answer), answer);
  answer = await upload(`driver-photos/${supplier.id}/${driver_id}/other.png`, customer);
  check('photo: a customer cannot', !done(answer), answer);
  await change('drivers', driver_id, { photo_path: `${supplier.id}/${driver_id}/photo.png` }, supplier);
  const photo = `driver-photos/${supplier.id}/${driver_id}/photo.png`;
  check('photo: the customer of the trip sees it', done(await open(photo, customer)));
  check('photo: another customer does not', !done(await open(photo, otherCustomer)));
  answer = await add('messages', { conversation_id, body: 'Test' }, otherCustomer);
  check('customer: cannot write in the chat of someone else', forbidden(answer), answer);
  answer = await action('open_chat', { kind: 'support' }, customer);
  const support = await add('messages', { conversation_id: answer.body, body: 'Help' }, customer);
  check('customer: can write to support', done(support), support);

  answer = await action('cancel_booking', { booking_id }, supplier);
  check('supplier: cannot cancel the booking', notFound(answer), answer);
  answer = await action('start_trip', { booking_id }, otherCustomer);
  check('customer: cannot start a trip', notFound(answer), answer);
  const position = (latitude) => ({
    booking_id, latitude, longitude: 78.01, accuracy: 12, recorded_at: new Date().toISOString(),
  });
  answer = await action('start_trip', { booking_id }, driver);
  check('driver: cannot start before arriving', answer.status === 409, answer);
  answer = await action('share_location', position(27.1), driver);
  check('driver: shares no position before setting out', answer.body === false, answer);
  const steps = [];
  for (const step of ['accepted', 'arriving', 'arrived']) {
    steps.push(await action('advance_trip', { booking_id, step }, step === 'accepted' ? supplier : driver));
  }
  check('driver, supplier: can move the trip along', steps.every(done), steps);
  answer = await action('share_location', position(27.2), driver);
  check('driver: can share the position now', answer.body === true, answer);
  answer = await action('share_location', position(1), supplier);
  check('supplier: cannot send one', answer.body === false, answer);
  const watchers = await Promise.all([customer, otherCustomer, supplier].map((who) => read('trip_locations', who)));
  check('position: only the customer of the trip sees it', watchers.map(({ body }) => body.length).join() === '1,0,0',
    watchers);
  answer = await action('start_trip', { booking_id }, driver);
  check('driver: can start the trip', done(answer), answer);
  answer = await action('cancel_booking', { booking_id }, customer);
  check('customer: cannot cancel a trip that has started', notFound(answer), answer);
  answer = await action('complete_trip', { booking_id }, driver);
  check('driver: can complete the trip', done(answer), answer);
  answer = await read('trip_locations', customer);
  check('position: it is gone after the trip', answer.body.length === 0, answer);
  answer = await read('booking_status_history', customer, '&order=id');
  const history = answer.body.map(({ status }) => status).join();
  check('customer: sees every step', history === 'pending,confirmed,assigned,on_trip,completed', history);
  answer = await action('trip_details', { booking_id }, customer);
  check('customer: no longer sees the phone number of the driver', answer.body[0]?.driver_phone === null, answer);
  answer = await add('messages', { conversation_id, body: 'Late' }, driver);
  check('driver: cannot write after the trip', forbidden(answer), answer);

  const payment = { booking_id, amount: 4000, method: 'cash' };
  answer = await add('payments', payment, customer);
  check('customer: cannot record a payment', forbidden(answer), answer);
  answer = await add('payments', payment, admin);
  check('admin: can record a payment', done(answer), answer);
  answer = await action('trip_details', { booking_id }, customer);
  check('customer: has nothing left to pay', answer.body[0]?.amount_due === 0, answer);

  // Numbers and reports ------------------------------------------------------------------------

  answer = await action('admin_dashboard', {}, admin);
  check('admin: the dashboard counts what is there',
    answer.body.total === 2 && answer.body.received === 4000 && answer.body.statuses.completed === 1, answer);
  const today = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
  const range = { from_date: today, to_date: today };
  answer = await action('admin_report', range, admin);
  check('admin: a report of today has the trip', answer.body.completed_fares === 4000, answer);
  answer = await action('export_bookings', range, admin);
  check('admin: can export with a new code', answer.body.length === 2, answer);
  const closed = await Promise.all(['admin_dashboard', 'admin_report', 'export_bookings', 'admin_bookings'].flatMap(
    (name) => [customer, supplier, driver, firstStep].map((who) =>
      action(name, name.startsWith('admin_d') || name === 'admin_bookings' ? {} : range, who)),
  ));
  check('nobody else gets them, nor the admin before the second step', closed.every(forbidden), closed);
  answer = await action('my_earnings', range, supplier);
  check('supplier: sees the own trip with what was received', answer.body[0]?.received === 4000, answer);
  answer = await read('admin_activity', admin);
  check('admin: the activity log is written', answer.body.length > 5, answer.body.length);

  // Notifications ------------------------------------------------------------------------------

  answer = await read('notifications', customer);
  check('customer: got a notification for each step', answer.body.length >= 8, answer.body.map(({ body }) => body));
  check('and none of them says a place, a name or a fare',
    !/Test pickup|Test drop|Test Driver|4,?000|₹/.test(JSON.stringify(answer.body)), answer.body);

  const phone = { token: 'test-token-of-the-customer', platform: 'android' };
  answer = await action('register_push_token', phone, customer);
  check('customer: can register the phone for notifications', done(answer), answer);
  answer = await add('notifications', { recipient_id: customer.id, title: 'x', body: 'x' }, admin);
  check('admin: cannot write notifications, only the server can', forbidden(answer), answer);

  // Blocked customer ---------------------------------------------------------------------------

  answer = await change('profiles', blockedCustomer.id, { status: 'blocked' }, supplier);
  check('supplier: cannot block a customer', done(answer) && answer.body.length === 0, answer);
  answer = await change('profiles', blockedCustomer.id, { status: 'blocked' }, admin);
  check('admin: can block a customer', answer.body[0]?.status === 'blocked', answer);
  check('blocked: has no role any more', (await roleOf(blockedCustomer)) === null);
  answer = await add('bookings', trip, blockedCustomer);
  check('blocked: cannot make a booking', forbidden(answer), answer);
  answer = await change('profiles', blockedCustomer.id, { status: 'active' }, blockedCustomer);
  check('blocked: cannot unblock themselves', done(answer) && answer.body.length === 0, answer);

  // Login with number and password, as on every other day --------------------------------------

  const wrong = await logIn(customer, 'Wrong1234');
  check('login: a wrong password is refused', wrong.body.error_code === 'invalid_credentials', wrong);
  answer = await logIn({ phone: '+916400000099' });
  check('login: an unknown number gets the same answer', answer.body.error_code === wrong.body.error_code, answer);
  const expected = [
    ...[['customer', customer, 'customer'], ['supplier', supplier, 'supplier'], ['driver', driver, 'driver']],
    ...[['blocked customer', blockedCustomer, null], ['admin', firstStep, 'admin']],
  ];
  firstStep.phone = admin.phone;
  for (const [name, who, role] of expected) {
    answer = await logIn(who);
    who.token = answer.body.access_token;
    const seen = done(answer) && (await roleOf(who));
    check(`login: ${name} gets ${role === null ? 'no role' : `the role "${role}"`}`, seen === role, seen);
  }
  check('login: an admin has no admin rights yet', forbidden(await adminAction(firstStep)));
  check('login: because it is only the first step', claimsOf(firstStep.token).aal === 'aal1');
  answer = await enterCode(firstStep, app);
  check('login: the code from the authenticator app completes it', done(answer), answer);
  admin.token = answer.body.access_token;
  check('login: and gives the admin rights', notFound(await adminAction(admin)));

  // Who sees what ------------------------------------------------------------------------------

  const views = [
    ['customer', customer, 'booking_status_history 5, bookings 1, conversations 2, customers 1, messages 3, ' +
      'notifications 9, payments 1, profiles 1, push_tokens 1, vehicle_types 8'],
    ['other customer', otherCustomer, 'booking_status_history 1, bookings 1, customers 1, notifications 1, ' +
      'profiles 1, vehicle_types 8'],
    ['blocked customer', blockedCustomer, 'profiles 1, vehicle_types 8'],
    ['supplier', supplier, 'booking_assignments 1, booking_status_history 5, bookings 1, customers 1, drivers 1, ' +
      'notifications 3, profiles 1, suppliers 1, vehicle_types 8, vehicles 1'],
    ['driver', driver, 'booking_assignments 1, booking_status_history 5, bookings 1, conversations 1, ' +
      'customers 1, drivers 1, messages 2, notifications 2, profiles 1, vehicle_types 8'],
    ['admin, first step', firstStep, 'customers 1, notifications 4, profiles 1, vehicle_types 8'],
    ['admin, second step', admin, 'admin_activity 8, booking_assignments 1, booking_status_history 6, bookings 2, ' +
      'conversations 1, customers 6, drivers 1, messages 1, notifications 4, payments 1, profiles 6, suppliers 1, ' +
      'vehicle_types 8, vehicles 1'],
  ];
  for (const [name, who, rows] of views) {
    const seen = await sees(who);
    check(`sees only what they should: ${name}`, seen === rows, seen);
  }

  // Logout -------------------------------------------------------------------------------------

  const session = (await logIn(customer)).body;
  answer = await call('POST', '/auth/v1/logout?scope=local', null, session.access_token);
  check('logout: works', done(answer), answer);
  const { refresh_token } = session;
  answer = await call('POST', '/auth/v1/token?grant_type=refresh_token', { refresh_token });
  check('logout: the login cannot be renewed afterwards', answer.status === 400, answer);
} catch (error) {
  crashed(error);
} finally {
  finish();
}
