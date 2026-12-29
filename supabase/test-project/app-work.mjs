// Runs the code of the app for the work on bookings against the test project: the admin's second step, fares,
// assignments, trips, live location, chat with pictures and live updates, notifications, reports and files.
// Every person uses their own phone. "npm run test:roles" makes the test people and has to run first.
// Usage: npm run test:work
import { authenticatorCode, checklist } from '../local-test/login/checks.mjs';
import { startApp } from './phone.mjs';
import { envFile, inTemporaryFolder, openProject, PHONES, readEnv } from './project.mjs';

const { check, crashed, finish } = checklist();
const { sql, people } = await openProject();
const env = await readEnv(envFile);
process.env.EXPO_PUBLIC_SUPABASE_URL = env.SUPABASE_URL;
process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY = env.SUPABASE_PUBLISHABLE_KEY;

const problem = async (work) => {
  try {
    await work();
    return null;
  } catch (error) {
    return error.message;
  }
};
const refusal = async (name, text, work) => {
  const seen = await problem(work);
  check(name, seen !== null && seen.includes(text), seen);
};
const until = async (test, seconds = 12) => {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; ) {
    if (await test()) return true;
    await new Promise((done) => setTimeout(done, 250));
  }
  return false;
};

const ids = Object.fromEntries(
  (await sql('select id, phone from public.profiles')).map(({ id, phone }) => [
    Object.keys(people).find((name) => people[name].phone === phone),
    id,
  ]),
);
const [{ last }] = await sql('select coalesce(max(booking_number), 0)::int as last from public.bookings');
const [{ secret }] = await sql(`
  select f.secret from auth.mfa_factors f join private.admins a on a.authenticator_id = f.id
  where a.profile_id = '${ids.ADMIN}'
`);

const indianDate = (days) => new Date(Date.now() + days * 86_400_000 + 330 * 60_000).toISOString().slice(0, 10);
// Two hours from now, so that the driver may set out already.
const soon = new Date(Date.now() + 2 * 3_600_000 + 330 * 60_000).toISOString();
const form = {
  trip: 'One Way', vehicle: 'sedan', pickup: 'Work Dehradun', drop: 'Work Delhi', date: soon.slice(0, 10),
  time: soon.slice(11, 16), returnDate: '', returnTime: '', notes: '',
};
const picture = { uri: `data:image/png;base64,${Buffer.from('not really a picture').toString('base64')}` };

async function removeWork() {
  await sql(`
    create temporary table old as select id from public.bookings where booking_number > ${last};
    delete from public.conversations where booking_id in (select id from old) or kind in ('support', 'supplier_driver');
    delete from public.notifications;
    delete from public.payments where booking_id in (select id from old);
    delete from public.booking_assignments where booking_id in (select id from old);
    delete from public.booking_status_history where booking_id in (select id from old);
    delete from public.bookings where id in (select id from old);
    delete from public.notification_settings;
    delete from public.drivers where full_name like 'Work %';
    delete from public.vehicles where registration_number like 'WK%';
    delete from public.suppliers where business_name like 'Work %';
    update public.drivers set is_available = true, is_active = true, photo_path = null, usual_vehicle_id = null;
    update public.profiles set status = 'active' where id in ('${ids.CUSTOMER}', '${ids.OTHER_CUSTOMER}');
  `);
}

async function work(folder) {
  const names = ['ADMIN', 'CUSTOMER', 'OTHER_CUSTOMER', 'SUPPLIER', 'DRIVER'];
  const phones = {};
  for (const name of names) {
    phones[name] = await startApp(folder, { another: true });
    await phones[name].logIn(PHONES[name].slice(2), people[name].otp, true);
  }
  const { ADMIN: admin, CUSTOMER: customer, OTHER_CUSTOMER: other, SUPPLIER: supplier, DRIVER: driver } = phones;

  // The second step of the admin
  check('codes: the admin needs one', await admin.needsCode());
  await refusal('codes: without it, no numbers', 'You cannot do this', () => admin.loadAdminDashboard());
  check('codes: and nobody to see', (await admin.loadPeople('')).people.length === 1);
  await refusal('codes: a wrong one is refused', 'wrong or too old', () => admin.enterCode('000000'));
  await refusal('codes: a customer has no app', 'No authenticator app', () => customer.enterCode('123456'));
  await admin.enterCode(authenticatorCode(secret));
  check('codes: the right one opens the panel', !(await admin.needsCode()));
  const before = await admin.loadAdminDashboard();
  check('dashboard: has every number', before.total >= 0 && before.months.length === 5 && before.suppliers >= 1, before);
  for (const [name, app] of [['customer', customer], ['supplier', supplier], ['driver', driver]]) {
    await refusal(`dashboard: not for a ${name}`, 'You cannot do this', () => app.loadAdminDashboard());
    await refusal(`report: not for a ${name}`, 'You cannot do this', () =>
      app.loadReport(indianDate(0), indianDate(0), 'day'));
    await refusal(`export: not for a ${name}`, 'You cannot do this', () => app.loadExport(indianDate(0), indianDate(0)));
    check(`activity log: empty for a ${name}`, (await app.loadActivity()).activity.length === 0);
  }

  // Confirm, fare
  const number = await customer.postBooking(ids.CUSTOMER, form);
  let list = (await admin.loadAdminBookings({ ...admin.noFilter, search: String(number) })).bookings;
  const { id } = list[0];
  check('admin: finds the booking by its number', list.length === 1 && list[0].status === 'pending', list);
  list = (await admin.loadAdminBookings({ ...admin.noFilter, search: PHONES.CUSTOMER.slice(2) })).bookings;
  check('admin: and by the number of the customer', list.some((one) => one.id === id));
  list = (await admin.loadAdminBookings({ ...admin.noFilter, statuses: ['completed'], search: String(number) })).bookings;
  check('admin: the filter for the status works', list.length === 0);
  await refusal('fare: a customer cannot confirm', 'You cannot do this', () => customer.confirmBooking(id, 1));
  await admin.confirmBooking(id, 2500);
  await refusal('confirm: a second time is refused', 'No pending booking', () => admin.confirmBooking(id, 99));
  await admin.setFare(id, 2600, 2500);
  await refusal('fare: refused when it changed meanwhile', 'changed by someone else', () => admin.setFare(id, 1, 2500));
  check('fare: the customer sees it', (await customer.loadBooking(id)).fare === 2600);
  check('fare: others do not see the booking', (await supplier.loadBooking(id)) === null &&
    (await driver.loadBooking(id)) === null && (await other.loadBooking(id)) === null);

  // Fleet
  const [mine] = await supplier.loadDrivers(ids.SUPPLIER);
  const [car] = await supplier.loadCars(ids.SUPPLIER);
  const carId = await supplier.saveCar(ids.SUPPLIER, null, { vehicle: 'sedan', registration: 'wk 07 ab 1234', model: '' });
  check('fleet: a new vehicle is saved tidily',
    (await supplier.loadCars(ids.SUPPLIER)).some((one) => one.id === carId && one.registration === 'WK07AB1234'));
  await refusal('fleet: not twice', 'already in use', () =>
    supplier.saveCar(ids.SUPPLIER, null, { vehicle: 'suv', registration: 'WK07AB1234', model: '' }));
  const person = { name: 'Work Driver', phone: '9164000099', licence: 'uk0720190001', licenceUntil: indianDate(400), usualVehicleId: carId };
  const driverId = await supplier.saveDriver(ids.SUPPLIER, null, person);
  const saved = (await supplier.loadDrivers(ids.SUPPLIER)).find((one) => one.id === driverId);
  check('fleet: a new driver is saved', saved.licence === 'UK0720190001' && saved.usualVehicleId === carId, saved);
  await refusal('fleet: the same driver not twice', 'already have an active driver', () =>
    supplier.saveDriver(ids.SUPPLIER, null, person));
  await refusal('fleet: not for another supplier', 'You cannot do this', () =>
    supplier.saveDriver(ids.CUSTOMER, null, { ...person, phone: '9164000098', licence: 'UK0720190002' }));
  check('fleet: a customer sees none', (await customer.loadDrivers()).length === 0 && (await customer.loadCars()).length === 0);
  const photo = { uri: picture.uri, type: 'image/png' };
  const photoPath = await supplier.uploadPicture('driver-photos', `${ids.SUPPLIER}/${mine.id}`, photo);
  await supplier.changeDriver(mine.id, { photo_path: photoPath });
  check('photo: the supplier sees it', (await supplier.pictureAddress('driver-photos', photoPath)) !== null);
  check('photo: a stranger does not', (await customer.pictureAddress('driver-photos', photoPath)) === null);
  check('photo: a customer cannot send one',
    (await problem(() => customer.uploadPicture('driver-photos', `${ids.SUPPLIER}/${mine.id}`, photo))) !== null);

  // Assignment
  await admin.assignBooking(id, ids.SUPPLIER, null, null);
  check('assign: the supplier sees the booking and the fare', (await supplier.loadBooking(id)).fare === 2600);
  check('assign: it is not their own', (await supplier.loadBooking(id)).own === false);
  const got = await supplier.loadBookings(ids.SUPPLIER, supplier.noFilter, { received: true });
  check('assign: it is in "Booking Received"', got.bookings.some((one) => one.id === id), got);
  check('assign: the driver does not see it yet', (await driver.loadBooking(id)) === null);
  let crew = await supplier.loadCrew(id);
  check('crew: the driver and both vehicles are free',
    crew.length >= 4 && crew.every((one) => one.problem === null), crew);
  await driver.setAvailable(false);
  crew = await supplier.loadCrew(id);
  check('crew: off duty is shown', crew.find((one) => one.id === mine.id).problem === 'Off duty', crew);
  await refusal('crew: and refused', 'off duty', () => supplier.setCrew(id, mine.id, car.id));
  await driver.setAvailable(true);
  await refusal('crew: not by the customer', '', () => customer.setCrew(id, mine.id, car.id));
  await supplier.setCrew(id, mine.id, car.id);
  check('crew: the driver sees the booking now', (await driver.loadBooking(id))?.fare === 2600);
  check('crew: the customer sees the driver', (await customer.loadBooking(id)).driver?.car === car.registration);
  let contacts = await driver.loadContacts(id);
  check('contacts: the driver gets number and amount',
    contacts.customerPhone === people.CUSTOMER.phone && contacts.due === 2600, contacts);
  check('contacts: a stranger gets nothing', (await other.loadContacts(id)) === null);

  // The same driver cannot have two trips at once.
  const second = await other.postBooking(ids.OTHER_CUSTOMER, form);
  const secondId = (await admin.loadAdminBookings({ ...admin.noFilter, search: String(second) })).bookings[0].id;
  await admin.confirmBooking(secondId, 900);
  await refusal('conflict: the busy driver is refused', 'already has a trip', () =>
    admin.assignBooking(secondId, ids.SUPPLIER, mine.id, carId));
  await refusal('conflict: the busy vehicle too', 'already has a trip', () =>
    admin.assignBooking(secondId, ids.SUPPLIER, driverId, car.id));
  crew = await admin.loadCrew(secondId, ids.SUPPLIER);
  check('conflict: the list says so', crew.find((one) => one.id === mine.id).problem === 'On another trip', crew);

  await admin.assignBooking(secondId, ids.SUPPLIER, driverId, carId);
  await admin.assignBooking(secondId, ids.SUPPLIER, null, null);
  const way = await admin.loadAssignments(secondId);
  check('assign: a change keeps who had it before',
    way.length === 2 && way[1].driver === 'Work Driver' && way[1].endedAt && way[0].endedAt === null, way);

  // Steps, with the live location
  const place = { latitude: 30.3165, longitude: 78.0322, accuracy: 9, at: new Date() };
  check('location: not before the driver sets out', (await driver.sendPosition(id, place)) === false);
  await refusal('steps: not out of order', 'Accept the trip first', () => driver.takeStep(id, 'arriving'));
  await refusal('steps: no start before arriving', 'Arrive at the pickup first', () => driver.takeStep(id, 'start'));
  await refusal('steps: not by the customer', '', () => customer.takeStep(id, 'accepted'));
  let changes = 0;
  const end = customer.onChange('trip_locations', `booking_id=eq.${id}`, () => (changes += 1));
  let strange = 0;
  const endOther = other.onChange('trip_locations', undefined, () => (strange += 1));
  let told = 0;
  const endNotices = customer.onChange('notifications', undefined, () => (told += 1));
  await driver.takeStep(id, 'accepted');
  await driver.takeStep(id, 'arriving');
  check('location: the running trip is found', (await driver.loadRunningTrip()) === id);
  // The connection for live updates needs a moment, so the position is sent until the first one arrives.
  const live = await until(async () => {
    await driver.sendPosition(id, { ...place, at: new Date() });
    return changes > 0;
  }, 20);
  check('location: the customer is told at once', live, changes);
  const seen = await customer.loadPosition(id);
  check('location: the customer sees it', seen?.latitude === place.latitude && Date.now() - seen.at < 60_000, seen);
  check('location: the admin too', (await admin.loadPosition(id)) !== null);
  check('location: another customer does not', (await other.loadPosition(id)) === null && strange === 0, strange);
  check('location: another driver of the trip cannot send', (await supplier.sendPosition(id, place)) === false);
  await driver.takeStep(id, 'arrived');
  await driver.takeStep(id, 'start');
  check('live: the steps made notifications at once', await until(() => told > 0), told);
  const progress = await customer.loadProgress(id);
  check('steps: the customer sees each with its time',
    progress.acceptedAt && progress.arrivingAt && progress.arrivedAt && progress.driverPhoto === photoPath, progress);
  check('photo: the customer of the trip sees the driver',
    (await customer.pictureAddress('driver-photos', photoPath)) !== null);
  end();
  endOther();
  endNotices();

  // Chat
  const booking = await customer.loadBooking(id);
  const chatId = await customer.openBookingChat(booking, 'customer');
  check('chat: both sides get the same one', (await driver.openBookingChat(booking, 'driver')) === chatId);
  check('chat: without messages it is not in the list', !(await customer.loadChats()).chats.some((one) => one.id === chatId));
  let arrived = 0;
  const endChat = driver.onChange('messages', `conversation_id=eq.${chatId}`, () => (arrived += 1));
  const draft = customer.newDraft(' Hello ', null);
  await customer.sendMessage(chatId, ids.CUSTOMER, draft);
  await customer.sendMessage(chatId, ids.CUSTOMER, draft);
  let page = await driver.loadMessages(chatId);
  check('chat: sent twice, it arrives once', page.messages.length === 1 && page.messages[0].text === 'Hello', page);
  let [chat] = (await driver.loadChats()).chats;
  check('chat: the list shows it as unread', chat.id === chatId && chat.unread === 1 && chat.received, chat);
  check('chat: "Posted" for the customer', (await customer.loadChats()).chats[0].received === false);
  await driver.markRead(chatId);
  [chat] = (await driver.loadChats()).chats;
  check('chat: read afterwards', chat.unread === 0);
  check('chat: the customer sees that it was read',
    (await customer.loadChat(chatId)).readAt >= page.messages[0].at);
  const withPicture = customer.newDraft('', photo);
  await customer.sendMessage(chatId, ids.CUSTOMER, withPicture);
  page = await driver.loadMessages(chatId);
  const { image } = page.messages.at(-1);
  check('chat: a picture arrives', image?.startsWith(`${chatId}/${ids.CUSTOMER}/`), page.messages.at(-1));
  const address = await driver.pictureAddress('chat-images', image);
  check('chat: the other side can open it', (await fetch(address)).status === 200);
  check('chat: strangers cannot', (await other.pictureAddress('chat-images', image)) === null &&
    (await supplier.pictureAddress('chat-images', image)) === null);
  check('chat: strangers cannot read or open it', (await other.loadChat(chatId)) === null &&
    (await other.loadMessages(chatId)).messages.length === 0 && (await supplier.loadChat(chatId)) === null);
  await refusal('chat: strangers cannot write', 'closed', () =>
    other.sendMessage(chatId, ids.OTHER_CUSTOMER, other.newDraft('Hi', null)));
  await refusal('chat: a stranger cannot open one', 'No such chat', () => other.openChat('customer_driver', id));
  check('chat: live updates arrive', await until(async () => {
    if (arrived === 0) await customer.sendMessage(chatId, ids.CUSTOMER, customer.newDraft('Are you there?', null));
    await new Promise((done) => setTimeout(done, 1500));
    return arrived > 0;
  }, 15), arrived);
  endChat();
  const support = await customer.openChat('support');
  await customer.sendMessage(support, ids.CUSTOMER, customer.newDraft('Help', null));
  check('chat: support is the same for the admin',
    (await admin.openChat('support', undefined, ids.CUSTOMER)) === support);
  check('chat: the admin sees who wrote', (await admin.loadMessages(support)).messages[0].sender === 'Test Customer');
  const team = await supplier.openChat('supplier_driver', undefined, mine.id);
  check('chat: supplier and driver have one', (await driver.openChat('supplier_driver')) === team);
  check('chat: supplier and customer have one',
    (await supplier.openBookingChat(booking, 'supplier')) === (await customer.openChat('customer_supplier', id)));

  // Payments
  await driver.takeStep(id, 'complete');
  check('location: is gone after the trip', (await customer.loadPosition(id)) === null &&
    (await driver.sendPosition(id, place)) === false && (await driver.loadRunningTrip()) === null);
  await refusal('chat: is closed after the trip', 'closed', () =>
    customer.sendMessage(chatId, ids.CUSTOMER, customer.newDraft('Late', null)));
  const paying = { amount: '1000', method: 'cash', reference: '' };
  const request = admin.newId();
  await admin.recordPayment(id, request, paying);
  await admin.recordPayment(id, request, paying);
  await admin.recordPayment(id, admin.newId(), { amount: '600', method: 'upi', reference: 'WORKUPI0001' });
  await refusal('payment: not more than the fare', 'more than what is left', () =>
    admin.recordPayment(id, admin.newId(), { amount: '1001', method: 'cash', reference: '' }));
  await refusal('payment: not by a supplier', 'You cannot do this', () =>
    supplier.recordPayment(id, supplier.newId(), paying));
  let payments = (await customer.loadPayments()).payments.filter((one) => one.booking === number);
  check('payment: the customer sees both, the first only once', payments.length === 2, payments);
  check('payment: the supplier sees none', (await supplier.loadPayments()).payments.length === 0);
  const today = indianDate(0);
  const earnings = await supplier.loadEarnings(today, today);
  const own = earnings.find((one) => one.number === number);
  check('earnings: fare and received apart', own?.fare === 2600 && own.received === 1600, earnings);
  check('earnings: none for the driver', (await problem(() => driver.loadEarnings(today, today))) !== null ||
    (await driver.loadEarnings(today, today)).length === 0);

  // Reports and files
  const report = await admin.loadReport(today, today, 'day');
  const [real] = await sql(`
    select count(*)::int as posted from public.bookings
    where (created_at at time zone 'Asia/Kolkata')::date = '${today}'
  `);
  check('report: counts what is in the database', report.posted === real.posted &&
    Object.values(report.statuses).reduce((a, b) => a + b, 0) === real.posted, [report.posted, real]);
  check('report: received is not the fare', report.received_cash >= 1000 && report.received_upi >= 600 &&
    report.unpaid >= 1000 && report.received === report.received_cash + report.received_upi, report);
  const rows = await admin.loadExport(today, today);
  const csv = admin.csvOf(rows);
  check('export: has the booking', csv.includes(`\n${number},`) && !csv.includes(people.CUSTOMER.phone) &&
    !csv.includes('Test Customer'), csv.slice(0, 300));
  check('export: a formula stays a text',
    admin.csvOf([{ ...rows[0], pickup_address: '=1+1', drop_address: 'a "b", c' }]).includes(`"'=1+1","a ""b"", c"`));
  const html = admin.reportPage({ ...report, suppliers: [{ name: '<b>x', completed: 1, cancelled: 0, fares: 1, received: 0 }] }, today, today);
  check('export: names cannot change the page', html.includes('&#60;b&#62;x') && !html.includes('<b>x'));

  // People
  await refusal('people: one cannot decide about oneself', '', () => supplier.decideSupplier(ids.SUPPLIER, 'approved', 'approved'));
  await other.saveApplication(other.currentAccount(), 'Work Cabs', 'Dehradun');
  check('suppliers: the application waits', (await admin.loadSuppliers('pending')).some((one) => one.id === ids.OTHER_CUSTOMER));
  await admin.decideSupplier(ids.OTHER_CUSTOMER, 'pending', 'rejected');
  await refusal('suppliers: two admins cannot decide against each other', 'already', () =>
    admin.decideSupplier(ids.OTHER_CUSTOMER, 'pending', 'approved'));
  await admin.setPersonStatus(ids.OTHER_CUSTOMER, 'blocked');
  check('people: a blocked person is out at once', (await other.restoreLogin()) === 'blocked');
  await admin.setPersonStatus(ids.OTHER_CUSTOMER, 'active');
  await other.logIn(PHONES.OTHER_CUSTOMER.slice(2), people.OTHER_CUSTOMER.otp, true);
  const found = (await admin.loadPeople('test cust')).people;
  check('people: found by a part of the name', found.length === 1 && found[0].id === ids.CUSTOMER, found);
  check('people: signs in the search are only text', (await admin.loadPeople('%,(")\\')).people.length === 0);
  payments = (await admin.loadPayments({ method: 'upi' })).payments;
  await admin.takeBackPayment(payments.find((one) => one.reference === 'WORKUPI0001').id, 'refunded');
  check('payment: refunded no longer counts', (await admin.loadAdminBooking(id)).received === 1000);

  // An old code is not enough for sensitive changes. The time stands in the login token, so this asks the app only
  // how it explains the answer of the server.
  const { activity } = await admin.loadActivity();
  const kinds = new Set(activity.map((one) => `${one.type} ${one.action}`));
  check('activity log: has the changes of the admin', ['payments update', 'suppliers update', 'profiles update',
    'report export'].every((one) => kinds.has(one)), [...kinds]);
  check('activity log: holds no names, numbers or secrets', !/Test Customer|\+9164|WORKUPI|Dehradun/.test(JSON.stringify(
    activity.map(({ previous, current }) => [previous, current]))));

  // Notifications
  const { notices } = await customer.loadNotices();
  const titles = notices.filter((one) => one.bookingId === id).map((one) => `${one.title} ${one.text}`);
  check('notifications: the customer got every step', titles.length >= 7, titles);
  check('notifications: without places, names or fare', !/Work D|2600|2,600|Test/.test(titles.join()), titles);
  const news = await customer.countUnread();
  await customer.markNoticeRead(notices[0].id);
  check('notifications: one is read', (await customer.countUnread()) === news - 1);
  check('notifications: a stranger cannot open it', (await other.loadNotice(notices[0].id)) === null);
  await customer.markNoticeRead();
  check('notifications: all are read', (await customer.countUnread()) === 0);
  await customer.saveNoticeSettings(ids.CUSTOMER, { bookings: true, chat: false });
  await customer.saveNoticeSettings(ids.CUSTOMER, { bookings: false, chat: false });
  const settings = await customer.loadNoticeSettings();
  check('notifications: settings are kept', !settings.chat && !settings.bookings, settings);

  // This phone gets nothing for someone who logged out.
  const token = 'ExponentPushToken[work-test-000000000000]';
  await customer.registerPhone(token, 'android');
  const tokens = () => sql(`select profile_id from public.push_tokens where token = '${token}'`);
  check('push: the phone is registered', (await tokens())[0]?.profile_id === ids.CUSTOMER);
  await customer.logOut();
  check('push: a logout removes it', await until(async () => (await tokens()).length === 0));
  for (const app of [admin, supplier, driver, other]) await app.logOut();
}

try {
  await inTemporaryFolder(work);
} catch (error) {
  crashed(error);
}
await removeWork();
const [{ left }] = await sql(`select count(*)::int as left from public.bookings where booking_number > ${last}`);
check('the test bookings are removed', left === 0, left);
finish();
// The live connections would keep this running.
process.exit();
