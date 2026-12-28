-- Admins manage all business data, through rights that are still limited.
-- (03_accounts_and_roles_test.sql covers an admin who has not passed the second sign-in step.)
begin;
\ir fixtures.psql
select no_plan();

-- Bookings --------------------------------------------------------------------------------------

select tests.login_admin();
select lives_ok($$ select public.confirm_booking(tests.id('a_pending'), 1500) $$, 'an admin can confirm a booking with a fare');
select results_eq(
  $$ select status::text, fare_amount, changed_by from public.booking_status_history
     where booking_id = tests.id('a_pending') order by id desc limit 1 $$,
  $$ values ('confirmed', 1500::numeric, tests.id('admin')) $$,
  'the history shows who confirmed it and the fare'
);
select throws_ok(
  $$ select public.confirm_booking(tests.id('a_pending'), 1) $$,
  'PT404', null, 'a booking cannot be confirmed twice'
);

select is(
  tests.rows($$ update public.bookings set fare_amount = 4500, drop_address = 'New drop' where id = tests.id('a_assigned') $$),
  1::bigint, 'an admin can correct trip details and the fare'
);
select results_eq(
  $$ select status::text, fare_amount, changed_by from public.booking_status_history
     where booking_id = tests.id('a_assigned') order by id desc limit 1 $$,
  $$ values ('assigned', 4500::numeric, tests.id('admin')) $$,
  'a fare change is kept in the history, with who made it'
);

select results_eq(
  $$
    insert into public.bookings (customer_id, trip_type, vehicle_type_id, pickup_address, drop_address, pickup_at)
    values (tests.id('customer_b'), 'one_way', 'sedan', 'From', 'To', now() + interval '1 hour')
    returning customer_id, status::text
  $$,
  $$ values (tests.id('customer_b'), 'pending') $$,
  'an admin can post a booking for a customer who phoned'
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

-- Assigning ---------------------------------------------------------------------------------------

select throws_ok(
  $$ select public.assign_booking(tests.id('b_confirmed'), tests.id('supplier_new')) $$,
  'P0001', null, 'a booking cannot go to a supplier who is not approved'
);
select throws_ok(
  $$ select public.assign_booking(tests.id('b_confirmed'), tests.id('supplier_one'), tests.id('drv_two')) $$,
  'P0001', null, 'a booking cannot go to a driver of a different supplier'
);
savepoint blocked_supplier;
select tests.rows($$ update public.profiles set status = 'blocked' where id = tests.id('supplier_one') $$);
select throws_ok(
  $$ select public.assign_booking(tests.id('b_confirmed'), tests.id('supplier_one')) $$,
  'P0001', null, 'a booking cannot go to a blocked supplier'
);
rollback to blocked_supplier;
select lives_ok(
  $$ select public.assign_booking(tests.id('b_confirmed'), tests.id('supplier_one')) $$,
  'a booking can go to a supplier who will choose the driver'
);
select is(tests.booking_status('b_confirmed'), 'assigned', 'and is then assigned');
select throws_ok(
  $$ select public.start_trip(tests.id('b_confirmed')) $$,
  'P0001', null, 'but it cannot start without a driver and a vehicle'
);
select throws_ok(
  $$ select public.assign_booking(tests.id('a_done'), tests.id('supplier_two')) $$,
  'PT404', null, 'a finished booking cannot be assigned again'
);

select public.unassign_booking(tests.id('b_confirmed'), 'No driver free');
select results_eq(
  $$ select status::text, note from public.booking_status_history
     where booking_id = tests.id('b_confirmed') order by id desc limit 1 $$,
  $$ values ('confirmed', 'No driver free') $$,
  'taking a booking back returns it to confirmed and records the reason'
);

select public.start_trip(tests.id('b_assigned'));
select throws_ok(
  $$ select public.unassign_booking(tests.id('b_assigned')) $$,
  'PT404', null, 'a booking cannot be taken back once the trip has started'
);
select lives_ok(
  $$ select public.cancel_booking(tests.id('b_assigned'), 'Accident') $$,
  'an admin can cancel a trip in progress'
);

-- Payments ----------------------------------------------------------------------------------------

select results_eq(
  $$
    insert into public.payments (booking_id, amount, method, upi_reference)
    values (tests.id('a_assigned'), 2000, 'upi', 'TESTUPI0002')
    returning status::text, recorded_by
  $$,
  $$ values ('received', tests.id('admin')) $$,
  'an admin can record a payment, which is signed with their account'
);
select is(
  (select amount_due from public.trip_details(tests.id('a_assigned'))),
  1500::numeric, 'the amount due goes down (4500 - 1000 - 2000)'
);
select throws_ok(
  $$ insert into public.payments (booking_id, amount, method, recorded_by)
     values (tests.id('a_assigned'), 1, 'cash', tests.id('customer_a')) $$,
  '42501', null, 'a payment cannot be signed with someone else''s account'
);
select throws_ok(
  $$ insert into public.payments (booking_id, amount, method, upi_reference)
     values (tests.id('a_done'), 2000, 'upi', 'TESTUPI0002') $$,
  '23505', null, 'the same UPI payment cannot be counted twice'
);
select throws_ok(
  $$ update public.payments set amount = 1 where id = tests.id('pay_a') $$,
  '42501', null, 'a recorded amount cannot be changed'
);
select is(
  tests.rows($$ update public.payments set status = 'void', note = 'Typing mistake' where id = tests.id('pay_a') $$),
  1::bigint, 'a mistaken payment can be marked void'
);
select is(
  tests.rows($$ update public.payments set status = 'received' where id = tests.id('pay_a') $$),
  0::bigint, 'a void payment cannot be brought back'
);
select is(
  (select amount_due from public.trip_details(tests.id('a_assigned'))),
  2500::numeric, 'a void payment no longer counts (4500 - 2000)'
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
  tests.rows($$ update public.suppliers set status = 'suspended' where id = tests.id('supplier_two') $$),
  1::bigint, 'an admin can suspend a supplier'
);
select is(
  tests.rows($$ update public.drivers set is_active = false where id = tests.id('drv_two') $$),
  1::bigint, 'an admin can switch off any driver'
);
select is(
  tests.rows($$ update public.vehicles set model = 'Corrected' where id = tests.id('car_two') $$),
  1::bigint, 'an admin can edit any vehicle'
);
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
