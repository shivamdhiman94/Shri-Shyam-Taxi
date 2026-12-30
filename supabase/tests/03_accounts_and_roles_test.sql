-- Signing up, getting a role, and trying to get one without permission.
begin;
\ir fixtures.psql
select no_plan();

-- Signing up ----------------------------------------------------------------------------------

select is_empty(
  $$ select 1 from public.profiles where id = tests.id('unverified') $$,
  'asking for an OTP does not create a profile'
);

update auth.users set phone_confirmed_at = now() where id = tests.id('unverified');
select results_eq(
  $$
    select p.phone, p.status::text, c.id
    from public.profiles p join public.customers c on c.id = p.id
    where p.id = tests.id('unverified')
  $$,
  $$ values ('+911000000099', 'active', tests.id('unverified')) $$,
  'verifying the OTP creates an active profile and a customer record'
);
select tests.login('unverified');
select is(public.my_role(), 'customer', 'everyone starts as a customer');
select tests.logout();

update auth.users set phone = '911000000098' where id = tests.id('unverified');
select is(
  (select phone from public.profiles where id = tests.id('unverified')),
  '+911000000098',
  'a number changed through Supabase Auth is copied to the profile'
);

-- Supabase Auth replaces the number with 15 scrambled characters like these.
update auth.users set phone = 'q0Zr_8xkT-1LmNb' where id = tests.id('unverified');
select is(
  (select phone from public.profiles where id = tests.id('unverified')),
  null,
  'deleting the account clears the number from the profile'
);

-- Trying to become an admin ---------------------------------------------------------------------

select tests.login('customer_a', 'aal2');
select throws_ok(
  $$ insert into private.admins (profile_id) values (tests.id('customer_a')) $$,
  '42501', null, 'a customer cannot add themselves to the admin list'
);
select throws_ok(
  $$ select * from private.admins $$,
  '42501', null, 'a customer cannot read the admin list'
);

do $$
begin
  perform set_config('request.jwt.claims', json_build_object(
    'sub', tests.id('customer_a'), 'role', 'authenticated', 'aal', 'aal2',
    'user_metadata', json_build_object('role', 'admin', 'is_admin', true),
    'app_metadata', json_build_object('role', 'admin')
  )::text, true);
end;
$$;
select is(public.my_role(), 'customer', 'claiming to be an admin in the account metadata changes nothing');
select is(tests.rows($$ select 1 from public.profiles $$), 1::bigint, 'and still shows only their own profile');
select tests.logout();

insert into auth.users (id, phone, phone_confirmed_at)
values (tests.id('support_number'), '918433062980', now());
select tests.login('support_number', 'aal2');
select is(public.my_role(), 'customer', 'the business support number gets no admin rights');
select is(tests.rows($$ select 1 from public.bookings $$), 0::bigint, 'and sees no bookings');

select tests.login('admin');
select is(public.my_role(), 'admin', 'the app can recognise an admin account');
select throws_ok(
  $$ insert into public.payments (booking_id, amount, method) values (tests.id('a_assigned'), 1, 'cash') $$,
  '42501', null, 'and to payments'
);

-- Editing a profile -----------------------------------------------------------------------------

select tests.login('customer_a');
select is(
  tests.rows($$ update public.profiles set full_name = 'New Name' where id = tests.id('customer_a') $$),
  1::bigint, 'a person can change their own name'
);
select is(
  tests.rows($$ update public.profiles set full_name = 'Changed' where id = tests.id('customer_b') $$),
  0::bigint, 'but not someone else''s'
);
select throws_ok(
  $$ update public.profiles set phone = '+911000000077' where id = tests.id('customer_a') $$,
  '42501', null, 'a verified number cannot be edited by hand'
);
select throws_ok(
  $$ update public.profiles set id = gen_random_uuid() where id = tests.id('customer_a') $$,
  '42501', null, 'a profile cannot be moved to another account'
);
select throws_ok(
  $$ update public.profiles set status = 'blocked' where id = tests.id('customer_a') $$,
  '42501', null, 'a person cannot change their own account status'
);
select throws_ok(
  $$ insert into public.profiles (id, phone) values (gen_random_uuid(), '+911000000077') $$,
  '42501', null, 'a profile cannot be created by hand'
);
select throws_ok(
  $$ delete from public.profiles where id = tests.id('customer_a') $$,
  '42501', null, 'a profile cannot be deleted by hand'
);
select tests.logout();
select is(
  (select full_name from public.profiles where id = tests.id('customer_b')),
  'Customer B', 'customer B''s name is unchanged'
);

-- Blocked and unverified people -------------------------------------------------------------------

-- Tries every action and every kind of new record. Returns whatever was not refused.
create function tests.not_refused() returns text
language plpgsql as $$
declare
  v_sql text;
  v_allowed text := '';
begin
  foreach v_sql in array array[
    $q$ select public.choose_offer((select id from public.booking_offers limit 1), 2500) $q$,
    $q$ select public.make_offer(tests.id('b_open'), 1000) $q$,
    $q$ select public.give_back_trip(tests.id('a_assigned'), 'x') $q$,
    $q$ select public.start_trip(tests.id('a_assigned')) $q$,
    $q$ select public.end_trip(tests.id('a_assigned')) $q$,
    $q$ select public.report_problem(tests.id('a_assigned'), 'late') $q$,
    $q$ select public.apply_as_driver('N', 'C', 'L', '2099-01-01', 'sedan', 'TS1', 'M', 'a', 'b') $q$,
    $q$ select public.cancel_booking(tests.id('a_pending')) $q$,
    $q$ select public.register_push_token('test-token-new-phone', 'android') $q$,
    $q$ insert into public.bookings (trip_type, vehicle_type_id, pickup_address, drop_address, pickup_at)
        values ('one_way', 'sedan', 'From', 'To', now() + interval '1 day') $q$,
    $q$ insert into public.suppliers (business_name, city) values ('Some Cabs', 'Agra') $q$,
    $q$ insert into public.drivers (full_name, phone) values ('Some Driver', '+911000000055') $q$,
    $q$ insert into public.vehicles (vehicle_type_id, registration_number) values ('sedan', 'TS01AA0009') $q$,
    $q$ insert into public.conversations (support_user_id) values (auth.uid()) $q$,
    $q$ insert into public.messages (conversation_id, body) values (tests.id('chat_a'), 'Hello') $q$,
    $q$ insert into public.payments (booking_id, amount, method) values (tests.id('a_assigned'), 1, 'cash') $q$
  ] loop
    begin
      execute v_sql;
      v_allowed := v_allowed || v_sql;
    exception
      when insufficient_privilege or sqlstate 'PT404' then null;
      -- Any other error means the permission check was passed.
      when others then v_allowed := v_allowed || v_sql;
    end;
  end loop;
  return v_allowed
    || coalesce((select string_agg(t::text, '') from public.trip_details(tests.id('a_assigned')) t), '');
end;
$$;
grant execute on function tests.not_refused() to authenticated;

savepoint before_customer_b;
select tests.login('customer_b');
select matches(tests.not_refused(), 'insert into public.bookings', 'this check does notice when something is allowed');
rollback to before_customer_b;

select tests.login('customer_blocked');
select is(public.my_role(), null, 'a blocked person has no role');
select is(tests.not_refused(), '', 'a blocked person is refused every action');
select is(
  tests.rows($$ update public.profiles set status = 'active' where id = tests.id('customer_blocked') $$),
  0::bigint, 'a blocked person cannot unblock themselves'
);

select tests.login('nobody');
select is(public.my_role(), null, 'a sign-in without a profile has no role');
select is(tests.not_refused(), '', 'a sign-in without a profile is refused every action');

do $$
begin
  perform set_config('request.jwt.claims', '{"role": "authenticated", "aal": "aal2"}', true);
end;
$$;
select is(tests.not_refused(), '', 'a sign-in that names no person is refused every action');
select tests.logout();

-- Becoming a driver, past the action for it (that one is tested in 20_marketplace_test.sql) ------------------------

select tests.login('driver_new');
select is(public.my_role(), 'customer', 'an applicant is still a customer');
select throws_ok(sql, '42501', null, 'not by hand: ' || sql) from (values
  ($$ insert into public.suppliers (business_name, city, status) values ('A Cabs', 'Agra', 'approved') $$),
  ($$ insert into public.suppliers (id, business_name, city) values (tests.id('customer_b'), 'A Cabs', 'Agra') $$),
  ($$ update public.suppliers set status = 'approved' where id = tests.id('driver_new') $$),
  ($$ update public.drivers set license_number = 'X' $$),
  ($$ insert into public.vehicles (vehicle_type_id, registration_number) values ('sedan', 'TS01AA0009') $$)
) as x (sql);

select tests.login('driver_one');
select is(public.my_role(), 'driver', 'an approved driver is a driver');
select throws_ok(
  $$ insert into public.bookings (trip_type, vehicle_type_id, pickup_address, drop_address, pickup_at)
     values ('one_way', 'sedan', 'From', 'To', now() + interval '1 day') $$,
  '42501', null, 'a driver cannot post bookings'
);
select tests.logout();

-- Driver one gives up their phone number, and the mobile company later gives it to customer B.
update auth.users set phone = '911000000088' where id = tests.id('driver_one');
update auth.users set phone = '911000000021' where id = tests.id('customer_b');
select tests.login('customer_b');
select is(public.my_role(), 'customer', 'the next owner of a number does not get the driver account');
select is(tests.rows('select 1 from public.drivers'), 0::bigint, 'and does not see it');

select * from finish();
rollback;
