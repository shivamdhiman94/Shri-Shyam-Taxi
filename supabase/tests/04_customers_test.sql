-- Customers work with their own bookings, and cannot reach or change anyone else's.
begin;
\ir fixtures.psql
select no_plan();

-- Reading -------------------------------------------------------------------------------------

select tests.login('customer_a');
select bag_eq(
  $$ select id from public.bookings $$,
  $$ values (tests.id('a_pending')), (tests.id('a_assigned')), (tests.id('a_done')) $$,
  'customer A reads exactly their own three bookings'
);
select is_empty(
  $$ select 1 from public.bookings where id in (tests.id('b_confirmed'), tests.id('b_assigned')) $$,
  'asking for customer B''s bookings by id returns nothing'
);
select is_empty(
  $$ select 1 from public.booking_status_history where booking_id = tests.id('b_assigned') $$,
  'customer B''s booking history is hidden'
);
select is_empty(
  $$ select 1 from public.payments where booking_id = tests.id('b_assigned') $$,
  'customer B''s payments are hidden'
);
select is_empty(
  $$ select 1 from public.trip_details(tests.id('b_assigned')) $$,
  'customer B''s trip contacts are hidden'
);
select is_empty(
  $$ select 1 from public.profiles where phone = '+911000000002' $$,
  'customer B cannot be looked up by phone number'
);
select is_empty(
  $$ select 1 from public.drivers $$,
  'driver records, including licence numbers, are hidden from customers'
);

-- Trip contacts of their own bookings ----------------------------------------------------------

select results_eq(
  $$ select driver_name, driver_phone, vehicle_registration, amount_due
     from public.trip_details(tests.id('a_assigned')) $$,
  $$ values ('Driver One', '+911000000021', 'TS01AA0001', 3000::numeric) $$,
  'on an assigned booking the customer sees the driver, the car and what is left to pay'
);
select results_eq(
  $$ select driver_name, driver_phone, vehicle_registration
     from public.trip_details(tests.id('a_done')) $$,
  $$ values ('Driver One', null::text, 'TS01AA0001') $$,
  'after the trip the driver''s phone number is hidden again'
);

-- Creating ------------------------------------------------------------------------------------

select results_eq(
  $$
    insert into public.bookings (trip_type, vehicle_type_id, pickup_address, drop_address, pickup_at, return_at, notes)
    values ('round_trip', 'innova_crysta', 'Agra', 'Jaipur', now() + interval '1 day', now() + interval '3 days', 'Two bags')
    returning customer_id, status::text, fare_amount
  $$,
  $$ values (tests.id('customer_a'), 'pending', null::numeric) $$,
  'a customer can book a taxi, which starts as pending with no fare'
);
select throws_ok(
  $$ insert into public.bookings (customer_id, trip_type, vehicle_type_id, pickup_address, drop_address, pickup_at)
     values (tests.id('customer_b'), 'one_way', 'sedan', 'From', 'To', now() + interval '1 day') $$,
  '42501', null, 'a customer cannot book in someone else''s name'
);
select throws_ok(
  $$ insert into public.bookings (trip_type, vehicle_type_id, pickup_address, drop_address, pickup_at, fare_amount)
     values ('one_way', 'sedan', 'From', 'To', now() + interval '1 day', 1) $$,
  '42501', null, 'a customer cannot set the fare'
);
select throws_ok(
  $$ insert into public.bookings (trip_type, vehicle_type_id, pickup_address, drop_address, pickup_at, status)
     values ('one_way', 'sedan', 'From', 'To', now() + interval '1 day', 'confirmed') $$,
  '42501', null, 'a customer cannot post an already confirmed booking'
);
select throws_ok(
  $$ insert into public.bookings (trip_type, vehicle_type_id, pickup_address, drop_address, pickup_at)
     values ('one_way', 'sedan', 'From', 'To', now() - interval '1 hour') $$,
  '42501', null, 'a customer cannot book for a time that has passed'
);
select tests.logout();
update public.vehicle_types set is_active = false where id = 'bus';
select tests.login('customer_a');
select throws_ok(
  $$ insert into public.bookings (trip_type, vehicle_type_id, pickup_address, drop_address, pickup_at)
     values ('one_way', 'bus', 'From', 'To', now() + interval '1 day') $$,
  '42501', null, 'a customer cannot book a vehicle type that is switched off'
);

-- Changing ------------------------------------------------------------------------------------

select is(
  tests.rows($$ update public.bookings set notes = 'Changed', drop_address = 'Changed' $$),
  0::bigint, 'a customer cannot edit any booking, not even their own'
);
select is(
  tests.rows($$ update public.bookings set fare_amount = 1 where id = tests.id('a_assigned') $$),
  0::bigint, 'a customer cannot change the fare'
);
select throws_ok(
  $$ update public.bookings set status = 'completed' where id = tests.id('a_assigned') $$,
  '42501', null, 'a customer cannot change the status directly'
);
select throws_ok(
  $$ update public.bookings set customer_id = tests.id('customer_a') where id = tests.id('b_confirmed') $$,
  '42501', null, 'a customer cannot take over someone else''s booking'
);
select throws_ok(
  $$ delete from public.bookings where id = tests.id('a_pending') $$,
  '42501', null, 'a customer cannot delete a booking'
);

select is(
  tests.rows($$ update public.customers set city = 'Agra' where id = tests.id('customer_a') $$),
  1::bigint, 'a customer can edit their own customer record'
);
select is(
  tests.rows($$ update public.customers set city = 'Agra' where id = tests.id('customer_b') $$),
  0::bigint, 'but not someone else''s'
);

-- Payments, history, assignments and fleet ------------------------------------------------------

select throws_ok(
  $$ insert into public.payments (booking_id, amount, method) values (tests.id('a_assigned'), 4000, 'cash') $$,
  '42501', null, 'a customer cannot record a payment'
);
select is(
  tests.rows($$ update public.payments set status = 'refunded' $$),
  0::bigint, 'a customer cannot mark a payment as refunded'
);
select throws_ok(
  $$ update public.payments set amount = 9999 $$,
  '42501', null, 'a customer cannot change a payment amount'
);
select throws_ok(
  $$ insert into public.booking_status_history (booking_id, status) values (tests.id('a_pending'), 'completed') $$,
  '42501', null, 'a customer cannot write booking history'
);
select throws_ok(
  $$ delete from public.booking_status_history $$,
  '42501', null, 'a customer cannot erase booking history'
);
select throws_ok(
  $$ insert into public.booking_assignments (booking_id, supplier_id) values (tests.id('a_pending'), tests.id('supplier_one')) $$,
  '42501', null, 'a customer cannot assign a booking'
);
select throws_ok(
  $$ insert into public.drivers (full_name, phone) values ('Some Driver', '+911000000055') $$,
  '42501', null, 'a customer cannot add drivers'
);
select throws_ok(
  $$ insert into public.vehicle_types (id, name) values ('auto', 'Auto') $$,
  '42501', null, 'a customer cannot add vehicle types'
);
select is(
  tests.rows($$ update public.vehicle_types set is_active = false $$),
  0::bigint, 'a customer cannot switch off vehicle types'
);

-- Actions -------------------------------------------------------------------------------------

select throws_ok(
  $$ select public.confirm_booking(tests.id('a_pending'), 1) $$,
  '42501', null, 'a customer cannot confirm a booking'
);
select throws_ok(
  $$ select public.assign_booking(tests.id('b_confirmed'), tests.id('supplier_one')) $$,
  '42501', null, 'a customer cannot assign a booking through the action either'
);
select throws_ok(
  $$ select public.start_trip(tests.id('a_assigned')) $$,
  'PT404', null, 'a customer cannot start their own trip'
);
select throws_ok(
  $$ select public.cancel_booking(tests.id('b_confirmed'), 'Not mine') $$,
  'PT404', null, 'a customer cannot cancel someone else''s booking'
);
select throws_ok(
  $$ select public.cancel_booking(tests.id('no_such_booking')) $$,
  'PT404', null, 'a booking that does not exist gives the same answer'
);
select throws_ok(
  $$ select public.cancel_booking(tests.id('a_done')) $$,
  'PT404', null, 'a finished booking cannot be cancelled'
);
select lives_ok(
  $$ select public.cancel_booking(tests.id('a_pending'), 'Plans changed') $$,
  'a customer can cancel their own booking'
);
select results_eq(
  $$ select status::text, note, changed_by from public.booking_status_history
     where booking_id = tests.id('a_pending') order by id desc limit 1 $$,
  $$ values ('cancelled', 'Plans changed', tests.id('customer_a')) $$,
  'the history shows who cancelled and why'
);
select lives_ok(
  $$ select public.cancel_booking(tests.id('a_assigned'), 'Plans changed') $$,
  'a customer can still cancel after a driver is assigned'
);

select tests.arrive('b_assigned');
select tests.login('driver_two');
select public.start_trip(tests.id('b_assigned'));
select tests.login('customer_b');
select throws_ok(
  $$ select public.cancel_booking(tests.id('b_assigned')) $$,
  'PT404', null, 'a customer cannot cancel once the trip has started'
);

savepoint blocked;
select tests.login_admin();
select tests.rows($$ update public.profiles set status = 'blocked' where id = tests.id('customer_b') $$);
select tests.login('customer_b');
select throws_ok(
  $$ select public.cancel_booking(tests.id('b_confirmed')) $$,
  'PT404', null, 'a blocked customer cannot cancel even their own booking'
);
rollback to blocked;

-- What really happened to customer B's data ------------------------------------------------------

select tests.logout();
select results_eq(
  $$ select status::text, fare_amount, customer_id, notes from public.bookings where id = tests.id('b_confirmed') $$,
  $$ values ('confirmed', 2500::numeric, tests.id('customer_b'), null::text) $$,
  'customer B''s booking is exactly as it was'
);
select results_eq(
  $$ select amount, status::text from public.payments order by amount $$,
  $$ values (500::numeric, 'received'), (1000::numeric, 'received') $$,
  'the payments are exactly as they were'
);

select * from finish();
rollback;
