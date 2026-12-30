-- Admins manage all business data, through rights that are still limited.
-- (11_admin_second_step_test.sql covers an admin who has not passed the second sign-in step.)
begin;
\ir fixtures.psql
select no_plan();

-- Bookings --------------------------------------------------------------------------------------

select tests.login_admin();
select throws_ok(sql, '42501', null, 'an admin sets no prices, assigns nobody and books for nobody: ' || sql) from (values
  ($$ update public.bookings set fare_amount = 1 $$),
  ($$ insert into public.booking_assignments (booking_id, supplier_id) values (tests.id('b_open'), tests.id('driver_one')) $$),
  ($$ insert into public.payments (booking_id, amount, method) values (tests.id('a_assigned'), 4000, 'cash') $$),
  ($$ insert into public.bookings (customer_id, trip_type, vehicle_type_id, pickup_address, drop_address, pickup_at)
      values (tests.id('customer_b'), 'one_way', 'sedan', 'From', 'To', now() + interval '1 hour') $$)
) as x (sql);
select throws_ok(
  $$ select public.choose_offer((select id from public.booking_offers where booking_id = tests.id('b_open')), 2500) $$,
  'PT404', null, 'or chooses a driver for a customer'
);

select throws_ok(
  $$ update public.bookings set status = 'completed' where id = tests.id('a_assigned') $$,
  '42501', null, 'even an admin cannot set the status directly'
);
select throws_ok(
  $$ update public.bookings set customer_id = tests.id('customer_b') where id = tests.id('a_assigned') $$,
  '42501', null, 'even an admin cannot move a booking to another customer'
);
select throws_ok(
  $$ delete from public.bookings where id = tests.id('a_done') $$,
  '42501', null, 'even an admin cannot delete a booking'
);
select throws_ok(
  $$ update public.booking_status_history set note = 'Changed' $$,
  '42501', null, 'even an admin cannot rewrite history'
);
select throws_ok(
  $$ delete from public.booking_status_history $$,
  '42501', null, 'even an admin cannot erase history'
);
select tests.logout();
select tests.arrive('b_assigned');
select tests.login('driver_two');
select public.start_trip(tests.id('b_assigned'));
select tests.login_admin();
select lives_ok(
  $$ select public.cancel_booking(tests.id('b_assigned'), 'Accident') $$,
  'an admin can cancel a trip in progress'
);
select throws_ok(
  $$ update public.payments set amount = 1 $$,
  '42501', null, 'a recorded amount cannot be changed'
);
select throws_ok(
  $$ delete from public.payments $$,
  '42501', null, 'payments cannot be deleted'
);

-- People and fleet ----------------------------------------------------------------------------------

select is(
  tests.rows($$ update public.profiles set status = 'blocked' where id = tests.id('customer_a') $$),
  1::bigint, 'an admin can block a customer'
);
select is(tests.sees('customer_a'), 'profiles 1, vehicle_types 8', 'who loses access to everything at once');
select tests.login_admin();
select is(
  tests.rows($$ insert into public.vehicle_types (id, name, sort_order) values ('auto', 'Auto', 9) $$),
  1::bigint, 'an admin can add a vehicle type'
);
select is(
  tests.rows($$ update public.vehicle_types set is_active = false where id = 'bus' $$),
  1::bigint, 'an admin can switch off a vehicle type'
);

-- Limits of admin rights -----------------------------------------------------------------------------

select throws_ok(
  $$ insert into private.admins (profile_id) values (tests.id('customer_b')) $$,
  '42501', null, 'an admin cannot make someone else an admin from the app'
);
select throws_ok(
  $$ delete from private.admins $$,
  '42501', null, 'an admin cannot remove other admins from the app'
);
select throws_ok(
  $$ insert into public.notifications (recipient_id, title, body) values (tests.id('customer_b'), 'Hi', 'Body') $$,
  '42501', null, 'an admin cannot forge a system notification'
);
select is(
  tests.rows($$ update public.profiles set status = 'blocked' where id = tests.id('admin') $$),
  1::bigint, 'blocking an admin account is accepted'
);
select is(
  tests.rows($$ select 1 from public.bookings where id = tests.id('a_done') $$),
  1::bigint, 'but does not lock the admin out, so one admin cannot shut out the owner'
);

select * from finish();
rollback;
