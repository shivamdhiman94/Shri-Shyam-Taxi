-- Passwords set before the number was verified, and the limit on OTP messages.
begin;
\ir fixtures.psql
select no_plan();

-- Passwords -----------------------------------------------------------------------------------

update auth.users set encrypted_password = 'set by a stranger' where id = tests.id('unverified');
update auth.users set phone_confirmed_at = now() where id = tests.id('unverified');
select is(
  (select encrypted_password from auth.users where id = tests.id('unverified')),
  null,
  'a password set before the number was verified stops working once it is verified'
);

update auth.users set encrypted_password = 'set by the owner' where id = tests.id('unverified');
update auth.users set last_sign_in_at = now(), phone_confirmed_at = now() + interval '1 minute'
where id = tests.id('unverified');
select is(
  (select encrypted_password from auth.users where id = tests.id('unverified')),
  'set by the owner',
  'a password set after that is kept'
);

-- Who may ask for an OTP message -----------------------------------------------------------------

select tests.login_signed_out_visitor();
select throws_ok(
  $$ select public.allow_otp_message('+911000000001') $$,
  '42501', null, 'a signed-out visitor cannot use up the messages of a number'
);
select tests.logout();
select tests.login('customer_a');
select throws_ok(
  $$ select public.allow_otp_message('+911000000001') $$,
  '42501', null, 'neither can a signed-in person'
);
select tests.logout();

-- The limit -------------------------------------------------------------------------------------

select tests.login_server();
select results_eq(
  $$ select public.allow_otp_message('+911000000001') from generate_series(1, 6) $$,
  $$ values (true), (true), (true), (true), (true), (false) $$,
  'a number gets 5 messages an hour'
);
select is(public.allow_otp_message('+911000000002'), true, 'other numbers are not affected');
select throws_ok(
  $$ select * from private.otp_messages $$,
  '42501', null, 'the server function cannot read the list of numbers'
);
select tests.logout();

update private.otp_messages set created_at = now() - interval '61 minutes';
select tests.login_server();
select results_eq(
  $$ select public.allow_otp_message('+911000000001') from generate_series(1, 5) $$,
  $$ values (true), (true), (true), (true), (true) $$,
  'an hour later it gets 5 more'
);
select tests.logout();

update private.otp_messages set created_at = now() - interval '2 hours';
select tests.login_server();
select is(public.allow_otp_message('+911000000001'), false, 'but never more than 10 a day');
select tests.logout();

update private.otp_messages set created_at = now() - interval '25 hours';
select tests.login_server();
select is(public.allow_otp_message('+911000000001'), true, 'the next day it works again');
select tests.logout();
select is(
  (select count(*) from private.otp_messages), 1::bigint,
  'numbers are not kept longer than a day'
);

select * from finish();
rollback;
