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
  $$ select public.confirm_booking(tests.id('a_pending'), 1000) $$,
  '42501', null, 'but admin actions are refused before the second sign-in step'
);
select is(
  tests.rows($$ update public.bookings set fare_amount = 1 $$),
  0::bigint, 'and so are admin edits to bookings'
);
select is(
  tests.rows($$ update public.suppliers set status = 'approved' $$),
  0::bigint, 'and to suppliers'
);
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
    $q$ select public.confirm_booking(tests.id('a_pending'), 1000) $q$,
    $q$ select public.assign_booking(tests.id('b_confirmed'), tests.id('supplier_one')) $q$,
    $q$ select public.unassign_booking(tests.id('a_assigned')) $q$,
    $q$ select public.set_trip_crew(tests.id('a_assigned'), tests.id('drv_spare'), tests.id('car_one')) $q$,
    $q$ select public.start_trip(tests.id('a_assigned')) $q$,
    $q$ select public.complete_trip(tests.id('a_assigned')) $q$,
    $q$ select public.cancel_booking(tests.id('a_pending')) $q$,
    $q$ select public.accept_driver_invite(tests.id('drv_spare')) $q$,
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

-- Becoming a supplier -----------------------------------------------------------------------------

select tests.login('customer_a');
select throws_ok(
  $$ insert into public.suppliers (business_name, city, status) values ('A Cabs', 'Agra', 'approved') $$,
  '42501', null, 'nobody can apply as an already approved supplier'
);
select throws_ok(
  $$ insert into public.suppliers (id, business_name, city) values (tests.id('customer_b'), 'A Cabs', 'Agra') $$,
  '42501', null, 'nobody can apply on behalf of someone else'
);
select results_eq(
  $$ insert into public.suppliers (business_name, city) values ('A Cabs', 'Agra') returning id, status::text $$,
  $$ values (tests.id('customer_a'), 'pending') $$,
  'a customer can apply, and the application waits for an admin'
);
select throws_ok(
  $$ update public.suppliers set status = 'approved' where id = tests.id('customer_a') $$,
  '42501', null, 'an applicant cannot approve themselves'
);
select is(
  tests.rows($$ update public.suppliers set city = 'Mathura' where id = tests.id('customer_a') $$),
  1::bigint, 'an applicant can correct a pending application'
);
select is(public.my_role(), 'customer', 'an applicant is still a customer');
select throws_ok(
  $$ insert into public.drivers (full_name, phone) values ('Some Driver', '+911000000055') $$,
  '42501', null, 'an applicant cannot add drivers'
);
select throws_ok(
  $$ insert into public.vehicles (vehicle_type_id, registration_number) values ('sedan', 'TS01AA0009') $$,
  '42501', null, 'an applicant cannot add vehicles'
);

select tests.login_admin();
select is(
  tests.rows($$ update public.suppliers set status = 'approved' where id = tests.id('customer_a') $$),
  1::bigint, 'an admin can approve the application'
);
select tests.login('customer_a');
select is(public.my_role(), 'supplier', 'approval makes the person a supplier');
select is(
  tests.rows($$ update public.suppliers set business_name = 'Other Name' where id = tests.id('customer_a') $$),
  0::bigint, 'an approved supplier cannot change the details that were approved'
);

select tests.login_admin();
select tests.rows($$ update public.suppliers set status = 'rejected' where id = tests.id('supplier_new') $$);
select tests.login('supplier_new');
select is(
  tests.rows($$ update public.suppliers set status = 'pending' where id = tests.id('supplier_new') $$),
  0::bigint, 'a rejected applicant cannot reopen the application'
);
select tests.logout();

-- Becoming a driver -------------------------------------------------------------------------------

-- Supplier one enters the numbers of customer B and of supplier two as drivers.
insert into public.drivers (id, supplier_id, full_name, phone) values
  (tests.id('drv_invites_b'), tests.id('supplier_one'), 'Invited B', '+911000000002'),
  (tests.id('drv_invites_two'), tests.id('supplier_one'), 'Invited Two', '+911000000012');

select tests.login('customer_a');
select throws_ok(
  $$ select public.accept_driver_invite(tests.id('drv_invites_b')) $$,
  'PT404', null, 'an invite cannot be accepted from another phone number'
);

select tests.login('supplier_two');
select is_empty($$ select * from public.my_driver_invites() $$, 'a supplier is not offered driver invites');
select throws_ok(
  $$ select public.accept_driver_invite(tests.id('drv_invites_two')) $$,
  'PT404', null, 'a supplier cannot be turned into a driver'
);

select tests.login('customer_b');
select is(public.my_role(), 'customer', 'being invited changes nothing until the person accepts');
select results_eq(
  $$ select driver_id, supplier_name from public.my_driver_invites() $$,
  $$ values (tests.id('drv_invites_b'), 'Supplier One Cabs') $$,
  'the invited person sees who invited them'
);
select lives_ok($$ select public.accept_driver_invite(tests.id('drv_invites_b')) $$, 'and can accept');
select is(public.my_role(), 'driver', 'accepting makes the person a driver');
select throws_ok(
  $$ insert into public.bookings (trip_type, vehicle_type_id, pickup_address, drop_address, pickup_at)
     values ('one_way', 'sedan', 'From', 'To', now() + interval '1 day') $$,
  '42501', null, 'a driver cannot post bookings'
);

select tests.login('supplier_one');
select tests.rows($$ update public.drivers set is_active = false where id = tests.id('drv_invites_b') $$);
select tests.login('customer_b');
select is(public.my_role(), 'customer', 'removing the driver makes the person a customer again');
select tests.logout();

update public.drivers set profile_id = null where id = tests.id('drv_invites_b');
select tests.login('customer_b');
select is_empty($$ select * from public.my_driver_invites() $$, 'an invite that was switched off is no longer offered');
select tests.logout();

update public.drivers set is_active = true where id = tests.id('drv_invites_b');
update public.suppliers set status = 'suspended' where id = tests.id('supplier_one');
select tests.login('customer_b');
select is_empty($$ select * from public.my_driver_invites() $$, 'nor is an invite from a suspended supplier');
select tests.logout();
update public.suppliers set status = 'approved' where id = tests.id('supplier_one');

-- Driver one gives up their phone number, and the mobile company later gives it to customer B.
update auth.users set phone = '911000000088' where id = tests.id('driver_one');
update auth.users set phone = '911000000021' where id = tests.id('customer_b');
select tests.login('customer_b');
select is(public.my_role(), 'customer', 'customer B could still accept an invite');
select is_empty(
  $$ select * from public.my_driver_invites() $$,
  'someone who gets a driver''s old phone number is not offered that driver''s record'
);
select throws_ok(
  $$ select public.accept_driver_invite(tests.id('drv_one')) $$,
  'PT404', null, 'and cannot take it over'
);

select * from finish();
rollback;
