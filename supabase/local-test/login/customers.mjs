// Sign-up, OTP, password, sessions and limits, with the real Supabase Auth server and our send-sms function.
// Usage: node customers.mjs
import { checklist } from './checks.mjs';
import { otpSeconds, settings, startLogin, waitSeconds } from './server.mjs';

// Made-up numbers. No operator is known for the numbers that start with 6400.
const PERSON = '916400000001';
const VICTIM = '916400000002';
const IMPATIENT = '916400000003';
const OTHER = '916400000004';
const UNLUCKY = '916400000005';
const UNKNOWN = '916400000077';

const { check, crashed, finish } = checklist();
const login = await startLogin();
const { call } = login;

const sendOtp = (phone, create_user = true) => call('POST', '/auth/v1/otp', { phone, create_user });
const checkOtp = (phone, token) => call('POST', '/auth/v1/verify', { type: 'sms', phone, token });
const logIn = (phone, password) => call('POST', '/auth/v1/token?grant_type=password', { phone, password });
const renew = ({ refresh_token }) =>
  call('POST', '/auth/v1/token?grant_type=refresh_token', { refresh_token });
const setPassword = (password, session) => call('PUT', '/auth/v1/user', { password }, session.access_token);
const lastOtp = async (phone) => (await login.received(phone))?.otp;
const anotherCode = (otp) => String((Number(otp) + 1) % 1_000_000).padStart(6, '0');

// Instead of waiting, makes the last OTP older.
const letTimePass = (phone, seconds) =>
  login.superuser.query(
    `update auth.users set confirmation_sent_at = confirmation_sent_at - make_interval(secs => $2) where phone = $1`,
    [phone, seconds],
  );

try {
  // Sign-up ------------------------------------------------------------------------------------

  let answer = await sendOtp(PERSON);
  check('an OTP is sent at sign-up', answer.status === 200, answer);
  const first = await login.received(PERSON);
  check(`the OTP has ${settings.sms.otp_length} digits`, /^\d{6}$/.test(first.otp), first);
  check(
    `the message says the time that Supabase uses, ${otpSeconds / 60} minutes`,
    first.minutes === otpSeconds / 60,
    first,
  );
  answer = await sendOtp(PERSON);
  check('a second OTP at once is refused', answer.status === 429, answer);
  await letTimePass(PERSON, waitSeconds - 4);
  answer = await sendOtp(PERSON);
  check(`it is still refused shortly before ${waitSeconds} seconds`, answer.status === 429, answer);
  await letTimePass(PERSON, 5);
  answer = await sendOtp(PERSON);
  check(`it is accepted after ${waitSeconds} seconds`, answer.status === 200, answer);
  let otp = await lastOtp(PERSON);
  answer = await checkOtp(PERSON, first.otp);
  check('the older OTP no longer works', first.otp === otp || answer.status === 403, answer);
  answer = await checkOtp(PERSON, anotherCode(otp));
  check('a wrong OTP is refused', answer.status === 403 && answer.body.error_code === 'otp_expired', answer);
  await letTimePass(PERSON, otpSeconds + 1);
  answer = await checkOtp(PERSON, otp);
  check(`an OTP is refused after ${otpSeconds} seconds`, answer.status === 403, answer);
  await sendOtp(PERSON);
  otp = await lastOtp(PERSON);
  await letTimePass(PERSON, otpSeconds - 10);
  answer = await checkOtp(PERSON, otp);
  check(`an OTP is accepted at ${otpSeconds - 10} seconds`, answer.status === 200, answer);
  const signUp = answer.body;
  check('an access token lasts 1 hour', signUp.expires_in === 3600, signUp.expires_in);
  answer = await checkOtp(PERSON, otp);
  check('an OTP works only once', answer.status === 403, answer);

  answer = await setPassword('short1', signUp);
  check('a short password is refused', answer.body.error_code === 'weak_password', answer);
  answer = await setPassword('lettersonly', signUp);
  check('a password without a number is refused', answer.body.error_code === 'weak_password', answer);
  answer = await setPassword('Shyam1234', signUp);
  check('a good password is saved', answer.status === 200, answer);
  const { rows } = await login.superuser.query(
    `select encrypted_password from auth.users where phone = $1`,
    [PERSON],
  );
  check('it is stored as bcrypt', /^\$2[aby]\$1\d\$/.test(rows[0].encrypted_password), 'something else');

  // Login --------------------------------------------------------------------------------------

  answer = await logIn(PERSON, 'Shyam1234');
  check('login with number and password works', answer.status === 200, answer);
  const wrongPassword = await logIn(PERSON, 'Shyam12345');
  check('a wrong password is refused', wrongPassword.body.error_code === 'invalid_credentials', wrongPassword);
  answer = await logIn(UNKNOWN, 'Shyam1234');
  check(
    'an unknown number gets the same answer, so nobody can find out who has an account',
    JSON.stringify(answer) === JSON.stringify(wrongPassword),
    answer,
  );

  // Sessions -----------------------------------------------------------------------------------

  const session = (await logIn(PERSON, 'Shyam1234')).body;
  const renewed = await renew(session);
  check(
    'a refresh token gives a new pair',
    renewed.status === 200 && renewed.body.refresh_token !== session.refresh_token,
    renewed,
  );
  await renew(renewed.body);
  await login.superuser.query(`update auth.refresh_tokens set updated_at = updated_at - interval '1 minute'`);
  answer = await renew(session);
  check('an old refresh token is refused', answer.status === 400, answer);

  const phoneOne = (await logIn(PERSON, 'Shyam1234')).body;
  const phoneTwo = (await logIn(PERSON, 'Shyam1234')).body;
  answer = await call('POST', '/auth/v1/logout?scope=local', null, phoneOne.access_token);
  check('logout works', answer.status === 204, answer);
  answer = await renew(phoneOne);
  check('after a logout the login cannot be renewed', answer.status === 400, answer);
  const stillSignedIn = await renew(phoneTwo);
  check('another phone stays signed in', stillSignedIn.status === 200, stillSignedIn);

  // Forgotten password -------------------------------------------------------------------------

  login.comeFrom('10.0.0.2');
  answer = await sendOtp(UNKNOWN, false);
  check(
    'an unknown number gets no OTP',
    answer.body.error_code === 'otp_disabled' && !(await lastOtp(UNKNOWN)),
    answer,
  );
  answer = await sendOtp(PERSON, false);
  check('a known number gets an OTP', answer.status === 200, answer);
  const reset = (await checkOtp(PERSON, await lastOtp(PERSON))).body;
  answer = await setPassword('Naya5678x', reset);
  check('the new password is saved', answer.status === 200, answer);
  answer = await logIn(PERSON, 'Shyam1234');
  check('the old password stops working', answer.status === 400, answer);
  answer = await logIn(PERSON, 'Naya5678x');
  check('the new password works', answer.status === 200, answer);
  answer = await renew(stillSignedIn.body);
  check('every other phone is signed out', answer.status === 400, answer);
  await login.superuser.query(`update auth.sessions set created_at = created_at - interval '25 hours'`);
  answer = await setPassword('Another99x', reset);
  check(
    'a login that is a day old cannot change the password',
    answer.body.error_code === 'reauthentication_needed',
    answer,
  );

  // Someone signs up with a number that is not theirs ------------------------------------------

  answer = await call('POST', '/auth/v1/signup', { phone: VICTIM, password: 'Stranger1' });
  check('a stranger can start a sign-up with any number', answer.status === 200, answer);
  answer = await logIn(VICTIM, 'Stranger1');
  check('but cannot log in without the OTP', answer.status === 400, answer);
  await letTimePass(VICTIM, waitSeconds + 1);
  await sendOtp(VICTIM);
  answer = await checkOtp(VICTIM, await lastOtp(VICTIM));
  check('the owner of the number can sign up later', answer.status === 200, answer);
  answer = await logIn(VICTIM, 'Stranger1');
  check('and the password of the stranger does not work', answer.status === 400, answer);

  // Limits -------------------------------------------------------------------------------------

  const statuses = [];
  for (let count = 0; count < 6; count += 1) {
    statuses.push((await sendOtp(IMPATIENT)).status);
    await letTimePass(IMPATIENT, waitSeconds + 1);
  }
  check('a number gets 5 OTPs an hour, not 6', statuses.join() === '200,200,200,200,200,429', statuses);
  answer = await sendOtp(OTHER);
  check('other numbers are not affected', answer.status === 200, answer);
  answer = await sendOtp('14155550123');
  check('a number outside India gets no OTP', answer.status >= 400, answer);
  await login.failSms(true);
  answer = await sendOtp(UNLUCKY);
  check('a failure at MSG91 is reported', answer.status >= 500, answer);
  await login.failSms(false);
  answer = await sendOtp(UNLUCKY);
  check('and the person can try again at once', answer.status === 200, answer);

  login.comeFrom('10.0.0.3');
  let guesses = [];
  for (let count = 0; count < 32; count += 1) guesses.push((await checkOtp(PERSON, '000000')).status);
  check(`guessing OTPs is stopped after ${guesses.indexOf(429)} tries`, guesses.includes(429), guesses);
  login.comeFrom('10.0.0.4');
  guesses = await Promise.all(Array.from({ length: 45 }, () => logIn(PERSON, 'Wrong1234')));
  guesses = guesses.map(({ status }) => status);
  const tries = guesses.filter((status) => status === 400).length;
  check(`guessing passwords is stopped after ${tries} tries`, guesses.includes(429), guesses);

  answer = await call('POST', '/rest/v1/rpc/allow_otp_message', { phone: `+${PERSON}` });
  check('the public key of the app cannot use the OTP counter', answer.status === 401, answer);
  check('no OTP is in the log of the function', !/\b\d{6}\b/.test(login.logs.function), 'an OTP');
} catch (error) {
  crashed(error);
} finally {
  await login.stop();
  finish();
}
