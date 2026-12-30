// The second sign-in step of an admin, with the real Supabase Auth server and our access rules.
// Usage: node admins.mjs
import { randomUUID } from 'node:crypto';
import { authenticatorCode, checklist, claimsOf, forge } from './checks.mjs';
import { startLogin, waitSeconds } from './server.mjs';

// Made-up numbers. No operator is known for the numbers that start with 6400.
const ADMIN = '916400000091';
const CUSTOMER = '916400000001';

const { check, crashed, finish } = checklist();
const login = await startLogin();
const { call, owner } = login;

const signIn = async (phone) => {
  await login.superuser.query(
    `update auth.users set confirmation_sent_at = confirmation_sent_at - make_interval(secs => $2) where phone = $1`,
    [phone, waitSeconds + 1],
  );
  const sent = await call('POST', '/auth/v1/otp', { phone, create_user: true });
  if (sent.status !== 200) throw new Error(`No OTP: ${sent.body.error_code}`);
  const token = (await login.received(phone)).otp;
  const answer = await call('POST', '/auth/v1/verify', { type: 'sms', phone, token });
  if (answer.status !== 200) throw new Error(`OTP refused: ${answer.body.error_code}`);
  return answer.body.access_token;
};
const addApp = (token, friendly_name) =>
  call('POST', '/auth/v1/factors', { factor_type: 'totp', friendly_name }, token);
const removeApp = (token, app) => call('DELETE', `/auth/v1/factors/${app.id}`, null, token);
const enterCode = async (token, app, code = authenticatorCode(app.totp.secret)) => {
  const { body } = await call('POST', `/auth/v1/factors/${app.id}/challenge`, {}, token);
  return call('POST', `/auth/v1/factors/${app.id}/verify`, { challenge_id: body.id, code }, token);
};
const action = (name, values, token) => call('POST', `/rest/v1/rpc/${name}`, values, token);

// Tries a real admin action. An admin gets as far as "no such complaint", everyone else is refused before that.
const hasAdminRights = async (token) => {
  const { body } = await action('decide_complaint', { complaint_id: randomUUID(), outcome: 'none' }, token);
  if (!['PT409', '42501'].includes(body?.code)) throw new Error(`Unexpected answer: ${JSON.stringify(body)}`);
  return body.code === 'PT409';
};

// The two commands from supabase/README.md, with the rights of the SQL editor in the dashboard.
const addLabelAddress = async (phone) =>
  (await owner.query(
    `update auth.users set email = phone || '@admin.invalid' where phone = $1 and email is null`,
    [phone],
  )).rowCount;
const makeAdmin = async (phone) =>
  (await owner.query(
    `insert into private.admins (profile_id, authenticator_id)
     select p.id, f.id
     from public.profiles p
     join auth.mfa_factors f on f.user_id = p.id and f.factor_type = 'totp' and f.status = 'verified'
     where p.phone = '+' || $1
     returning profile_id`,
    [phone],
  )).rowCount;

try {
  // Becoming an admin --------------------------------------------------------------------------

  const firstStep = await signIn(ADMIN);
  check('signing in by OTP is only the first step', claimsOf(firstStep).aal === 'aal1', claimsOf(firstStep).aal);
  check('a person without an authenticator app cannot be added', (await makeAdmin(ADMIN)) === 0);
  check('and has no admin rights', !(await hasAdminRights(firstStep)));

  let answer = await addApp(firstStep, 'phone');
  check('without an address on the account, Supabase cannot add an app (bug 2872)', answer.status === 500, answer);
  check('the owner puts a label address on the account', (await addLabelAddress(ADMIN)) === 1);
  const email = `${ADMIN}@admin.invalid`;
  answer = await call('POST', '/auth/v1/token?grant_type=password', { email, password: 'Naya5678x' });
  check('nobody can log in with that address', answer.body.error_code === 'email_provider_disabled', answer);
  answer = await call('POST', '/auth/v1/otp', { email, create_user: false });
  check('nor get a link by email', answer.body.error_code === 'email_provider_disabled', answer);
  answer = await call('POST', '/auth/v1/recover', { email });
  check('nor reset the password by email', answer.body.error_code === 'email_provider_disabled', answer);

  const app = (await addApp(firstStep, 'phone')).body;
  check('before the first code, the person still cannot be added', (await makeAdmin(ADMIN)) === 0);
  answer = await enterCode(firstStep, app, '000000');
  check('a wrong code is refused', answer.status >= 400, answer);
  answer = await enterCode(firstStep, app);
  check('the right code completes the second step', claimsOf(answer.body.access_token).aal === 'aal2', answer);
  const admin = answer.body.access_token;
  check('that alone makes nobody an admin', !(await hasAdminRights(admin)));
  check('now the owner can add the person', (await makeAdmin(ADMIN)) === 1);
  check('and the person has admin rights', await hasAdminRights(admin));

  // Someone else has the admin's phone number, for example with a new SIM card -----------------

  check('the admin can sign in by OTP again', claimsOf(await signIn(ADMIN)).aal === 'aal1');
  const thief = await signIn(ADMIN);
  check('a thief gets only the first step too', claimsOf(thief).aal === 'aal1', claimsOf(thief).aal);
  check('and no admin rights', !(await hasAdminRights(thief)));
  answer = await action('my_role', {}, thief);
  check('although the app learns that this is an admin account', answer.body === 'admin', answer);
  answer = await addApp(thief, 'thief');
  check('the thief cannot add an app', answer.status >= 400, answer);
  answer = await removeApp(thief, app);
  check('nor remove the app of the admin', answer.status >= 400, answer);
  answer = await call('PUT', '/auth/v1/user', { password: 'Naya5678x' }, thief);
  check('nor set a password', answer.status >= 400, answer);
  answer = await call('PUT', '/auth/v1/user', { phone: '916400000099' }, thief);
  check('nor change the phone number', answer.status >= 400, answer);
  answer = await enterCode(thief, app, '123456');
  check('nor guess a code', answer.status >= 400, answer);
  const claimed = { role: 'admin', aal: 'aal2', is_admin: true };
  answer = await call('PUT', '/auth/v1/user', { data: claimed }, thief);
  check(
    'writing "admin" into the account changes nothing',
    answer.status === 200 && !(await hasAdminRights(thief)),
    answer,
  );
  answer = await action('decide_complaint', {}, forge(thief, { aal: 'aal2' }));
  check('a token edited to say "second step" is rejected', answer.status === 401, answer);

  // The admin removes the app, for example before changing phones ------------------------------

  answer = await removeApp(admin, app);
  check('the admin can remove the app', answer.status === 200, answer);
  const { aal, exp } = claimsOf(admin);
  check('the token from before is still valid', aal === 'aal2' && exp > Date.now() / 1000, { aal, exp });
  check('but its admin rights are gone at once', !(await hasAdminRights(admin)));
  const { rowCount } = await owner.query('select 1 from private.admins');
  check('and the person is off the admin list', rowCount === 0, rowCount);

  const again = await signIn(ADMIN);
  answer = await enterCode(again, (await addApp(again, 'new phone')).body);
  check('a new app works', claimsOf(answer.body.access_token).aal === 'aal2', answer);
  const newPhone = answer.body.access_token;
  check('but gives no admin rights by itself', !(await hasAdminRights(newPhone)));
  check('until the owner adds the person again', (await makeAdmin(ADMIN)) === 1 && (await hasAdminRights(newPhone)));

  // A customer with an authenticator app -------------------------------------------------------

  let customer = await signIn(CUSTOMER);
  await addLabelAddress(CUSTOMER);
  answer = await enterCode(customer, (await addApp(customer, 'phone')).body);
  customer = answer.body.access_token;
  const role = (await action('my_role', {}, customer)).body;
  check(
    'a customer who passed the second step is still a customer',
    claimsOf(customer).aal === 'aal2' && role === 'customer' && !(await hasAdminRights(customer)),
    role,
  );
  const bySms = { factor_type: 'phone', phone: CUSTOMER, friendly_name: 'SMS' };
  answer = await call('POST', '/auth/v1/factors', bySms, customer);
  check('a second step by SMS cannot be set up', answer.status >= 400, answer);
} catch (error) {
  crashed(error);
} finally {
  await login.stop();
  finish();
}
