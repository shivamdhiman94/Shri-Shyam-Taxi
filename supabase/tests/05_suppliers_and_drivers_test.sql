-- Suppliers and drivers reach only the bookings assigned to them, only while they are assigned.
begin;
\ir fixtures.psql
select no_plan();

-- Reading -------------------------------------------------------------------------------------

select tests.login('supplier_one');
select bag_eq(
  $$ select id from public.bookings $$,
  $$ values (tests.id('a_assigned')), (tests.id('a_done')) $$,
  'supplier one reads exactly the two bookings assigned to them'
);
select is_empty(
  $$ select 1 from public.bookings
     where id in (tests.id('a_pending'), tests.id('b_confirmed'), tests.id('b_assigned')) $$,
  'unassigned bookings and other suppliers'' bookings are hidden, even by id'
);
select is_empty(
  $$ select 1 from public.profiles where id <> tests.id('supplier_one') $$,
  'customer profiles are hidden from suppliers'
);
select is_empty(
  $$ select 1 from public.drivers where supplier_id = tests.id('supplier_two') $$,
  'another supplier''s drivers are hidden'
);
select is_empty(
  $$ select 1 from public.vehicles where supplier_id = tests.id('supplier_two') $$,
  'another supplier''s vehicles are hidden'
);

select tests.login('driver_one');
select bag_eq(
  $$ select id from public.bookings $$,
  $$ values (tests.id('a_assigned')), (tests.id('a_done')) $$,
  'driver one reads exactly the two bookings assigned to them'
);
select is_empty(
  $$ select 1 from public.drivers where id <> tests.id('drv_one') $$,
  'a driver does not see other drivers of the same supplier'
);

-- The customer's phone number ------------------------------------------------------------------

select results_eq(
  $$ select customer_name, customer_phone, amount_due from public.trip_details(tests.id('a_assigned')) $$,
  $$ values ('Customer A', '+911000000001', 3000::numeric) $$,
  'the driver sees the customer''s name, number and what to collect while the trip is assigned'
);
select results_eq(
  $$ select customer_name, customer_phone from public.trip_details(tests.id('a_done')) $$,
  $$ values (null::text, null::text) $$,
  'after the trip the driver no longer sees the customer''s name or number'
);
select tests.login('supplier_one');
select results_eq(
  $$ select customer_name, customer_phone from public.trip_details(tests.id('a_done')) $$,
  $$ values (null::text, null::text) $$,
  'and neither does the supplier'
);
select tests.login('supplier_two');
select is_empty(
  $$ select 1 from public.trip_details(tests.id('a_assigned')) $$,
  'another supplier never sees the customer''s number'
);
select tests.login('driver_two');
select is_empty(
  $$ select 1 from public.trip_details(tests.id('a_assigned')) $$,
  'another driver never sees the customer''s number'
);

-- Trying to change bookings --------------------------------------------------------------------

select tests.login('supplier_one');
select is(
  tests.rows($$ update public.bookings set fare_amount = 9999, notes = 'Changed' $$),
  0::bigint, 'a supplier cannot edit a booking or its fare, not even an assigned one'
);
select throws_ok(
  $$ update public.bookings set status = 'completed' where id = tests.id('a_assigned') $$,
  '42501', null, 'a supplier cannot change the status directly'
);
select throws_ok(
  $$ update public.booking_assignments set supplier_id = tests.id('supplier_one') $$,
  '42501', null, 'a supplier cannot assign bookings to themselves'
);
select throws_ok(
  $$ insert into public.booking_assignments (booking_id, supplier_id) values (tests.id('b_confirmed'), tests.id('supplier_one')) $$,
  '42501', null, 'a supplier cannot take a booking that is waiting'
);
select throws_ok(
  $$ select public.assign_booking(tests.id('b_confirmed'), tests.id('supplier_one')) $$,
  '42501', null, 'a supplier cannot use the assign action'
);
select throws_ok(
  $$ select public.confirm_booking(tests.id('a_pending'), 1) $$,
  '42501', null, 'a supplier cannot confirm bookings'
);
select throws_ok(
  $$ select public.cancel_booking(tests.id('a_assigned')) $$,
  'PT404', null, 'a supplier cannot cancel a customer''s booking'
);
select throws_ok(
  $$ insert into public.payments (booking_id, amount, method) values (tests.id('a_assigned'), 3000, 'cash') $$,
  '42501', null, 'a supplier cannot record payments'
);
select throws_ok(
  $$ insert into public.bookings (trip_type, vehicle_type_id, pickup_address, drop_address, pickup_at)
     values ('one_way', 'sedan', 'From', 'To', now() + interval '1 day') $$,
  '42501', null, 'a supplier cannot post bookings as if they were a customer'
);

select tests.login('supplier_two');
select throws_ok(
  $$ select public.set_trip_crew(tests.id('a_assigned'), tests.id('drv_two'), tests.id('car_two')) $$,
  'PT404', null, 'another supplier cannot put their own driver on the trip'
);
select throws_ok(
  $$ select public.start_trip(tests.id('a_assigned')) $$,
  'PT404', null, 'another supplier cannot start the trip'
);
select tests.login('driver_two');
select throws_ok(
  $$ select public.start_trip(tests.id('a_assigned')) $$,
  'PT404', null, 'another driver cannot start the trip'
);
select tests.logout();
select is(tests.booking_status('a_assigned'), 'assigned', 'the booking is still waiting to start');

-- Managing drivers and vehicles ------------------------------------------------------------------

select tests.login('supplier_one');
select is(
  tests.rows($$ insert into public.drivers (full_name, phone) values ('New Driver', '+911000000055') $$),
  1::bigint, 'a supplier can add a driver'
);
select is(
  tests.rows($$ insert into public.vehicles (vehicle_type_id, registration_number) values ('suv', 'TS01AA0009') $$),
  1::bigint, 'a supplier can add a vehicle'
);
select is(
  tests.rows($$ update public.drivers set license_number = 'TEST 0000009' where id = tests.id('drv_spare') $$),
  1::bigint, 'a supplier can edit their own driver'
);
select throws_ok(
  $$ insert into public.drivers (supplier_id, full_name, phone) values (tests.id('supplier_two'), 'New Driver', '+911000000056') $$,
  '42501', null, 'a supplier cannot add drivers to another supplier'
);
select throws_ok(
  $$ insert into public.vehicles (supplier_id, vehicle_type_id, registration_number) values (tests.id('supplier_two'), 'suv', 'TS01AA0010') $$,
  '42501', null, 'a supplier cannot add vehicles to another supplier'
);
select is(
  tests.rows($$ update public.drivers set is_active = false where id = tests.id('drv_two') $$),
  0::bigint, 'a supplier cannot switch off another supplier''s driver'
);
select is(
  tests.rows($$ update public.vehicles set is_active = false where id = tests.id('car_two') $$),
  0::bigint, 'a supplier cannot switch off another supplier''s vehicle'
);
select throws_ok(
  $$ update public.drivers set supplier_id = tests.id('supplier_two') where id = tests.id('drv_one') $$,
  '42501', null, 'a driver record cannot be moved to another supplier'
);
select throws_ok(
  $$ update public.drivers set profile_id = tests.id('customer_a') where id = tests.id('drv_spare') $$,
  '42501', null, 'a supplier cannot link a driver to someone''s account without their consent'
);
select throws_ok(
  $$ delete from public.drivers where id = tests.id('drv_spare') $$,
  '42501', null, 'driver records cannot be deleted, only switched off'
);

select tests.login('driver_one');
select is(
  tests.rows($$ update public.drivers set full_name = 'Changed' $$),
  0::bigint, 'a driver cannot edit driver records'
);
select throws_ok(
  $$ insert into public.vehicles (vehicle_type_id, registration_number) values ('suv', 'TS01AA0011') $$,
  '42501', null, 'a driver cannot add vehicles'
);
select throws_ok(
  $$ select public.set_trip_crew(tests.id('a_assigned'), tests.id('drv_one'), tests.id('car_one')) $$,
  'PT404', null, 'a driver cannot choose the crew'
);

-- Choosing the crew ------------------------------------------------------------------------------

select tests.login('supplier_one');
select throws_ok(
  $$ select public.set_trip_crew(tests.id('a_assigned'), tests.id('drv_two'), tests.id('car_one')) $$,
  'P0001', null, 'a supplier cannot use another supplier''s driver'
);
select throws_ok(
  $$ select public.set_trip_crew(tests.id('a_assigned'), tests.id('drv_one'), tests.id('car_two')) $$,
  'P0001', null, 'a supplier cannot use another supplier''s vehicle'
);

select tests.logout();
insert into public.drivers (id, supplier_id, full_name, phone, is_active)
values (tests.id('drv_off'), tests.id('supplier_one'), 'Driver Off', '+911000000057', false);
insert into public.vehicles (id, supplier_id, vehicle_type_id, registration_number, is_active)
values (tests.id('car_off'), tests.id('supplier_one'), 'sedan', 'TS01AA0012', false);
select tests.login('supplier_one');
select throws_ok(
  $$ select public.set_trip_crew(tests.id('a_assigned'), tests.id('drv_off'), tests.id('car_one')) $$,
  'P0001', null, 'a driver who was switched off cannot be chosen'
);
select throws_ok(
  $$ select public.set_trip_crew(tests.id('a_assigned'), tests.id('drv_one'), tests.id('car_off')) $$,
  'P0001', null, 'a vehicle that was switched off cannot be chosen'
);

savepoint crew;
select lives_ok(
  $$ select public.set_trip_crew(tests.id('a_assigned'), tests.id('drv_spare'), tests.id('car_one')) $$,
  'a supplier can give the trip to another of their drivers'
);
select tests.login('driver_one');
select is_empty(
  $$ select 1 from public.bookings where id = tests.id('a_assigned') $$,
  'the replaced driver loses access to the booking at once'
);
rollback to crew;

-- Driving ----------------------------------------------------------------------------------------

savepoint driving;
select tests.arrive('a_assigned');
select tests.login('driver_one');
select throws_ok(
  $$ select public.complete_trip(tests.id('a_assigned')) $$,
  'PT404', null, 'a trip cannot be completed before it starts'
);
select lives_ok($$ select public.start_trip(tests.id('a_assigned')) $$, 'the assigned driver can start the trip');
select throws_ok(
  $$ select public.start_trip(tests.id('a_assigned')) $$,
  'PT404', null, 'a trip cannot be started twice'
);
select tests.login('supplier_one');
select throws_ok(
  $$ select public.set_trip_crew(tests.id('a_assigned'), tests.id('drv_spare'), tests.id('car_one')) $$,
  'PT404', null, 'the driver cannot be swapped once the trip has started'
);
select tests.login('driver_two');
select throws_ok(
  $$ select public.complete_trip(tests.id('a_assigned')) $$,
  'PT404', null, 'another driver cannot complete the trip'
);
select tests.login('supplier_two');
select throws_ok(
  $$ select public.complete_trip(tests.id('a_assigned')) $$,
  'PT404', null, 'another supplier cannot complete the trip'
);
select tests.login('driver_one');
select lives_ok($$ select public.complete_trip(tests.id('a_assigned')) $$, 'the assigned driver can complete the trip');
select results_eq(
  $$ select status::text, changed_by from public.booking_status_history
     where booking_id = tests.id('a_assigned') order by id desc limit 2 $$,
  $$ values ('completed', tests.id('driver_one')), ('on_trip', tests.id('driver_one')) $$,
  'the history shows which driver started and completed it'
);
rollback to driving;

-- Losing access ------------------------------------------------------------------------------------

savepoint reassigned;
select tests.login_admin();
select public.assign_booking(tests.id('a_assigned'), tests.id('supplier_two'), tests.id('drv_two'), tests.id('car_two'));
select tests.login('supplier_one');
select bag_eq(
  $$ select id from public.bookings $$, $$ values (tests.id('a_done')) $$,
  'after a booking moves to another supplier, the first one no longer sees it'
);
select is_empty(
  $$ select 1 from public.trip_details(tests.id('a_assigned')) $$,
  'nor the customer''s number'
);
select throws_ok(
  $$ select public.start_trip(tests.id('a_assigned')) $$,
  'PT404', null, 'and cannot start the trip'
);
select throws_ok(
  $$ select public.set_trip_crew(tests.id('a_assigned'), tests.id('drv_one'), tests.id('car_one')) $$,
  'PT404', null, 'or put their own driver back on it'
);
select tests.login('driver_one');
select is_empty(
  $$ select 1 from public.bookings where id = tests.id('a_assigned') $$,
  'their driver no longer sees it either'
);
select tests.login('driver_two');
select isnt_empty(
  $$ select 1 from public.bookings where id = tests.id('a_assigned') $$,
  'the newly assigned driver does'
);
select tests.login('customer_a');
select results_eq(
  $$ select driver_name, driver_phone from public.trip_details(tests.id('a_assigned')) $$,
  $$ values ('Driver Two', '+911000000022') $$,
  'and the customer sees only the new driver'
);
rollback to reassigned;

savepoint unassigned;
select tests.login_admin();
select public.unassign_booking(tests.id('a_assigned'), 'Car broke down');
select tests.login('supplier_one');
select is_empty(
  $$ select 1 from public.bookings where id = tests.id('a_assigned') $$,
  'a supplier loses access when the booking is taken back'
);
rollback to unassigned;

savepoint suspended;
select tests.login_admin();
select tests.rows($$ update public.suppliers set status = 'suspended' where id = tests.id('supplier_one') $$);
select tests.login('supplier_one');
select is(tests.rows($$ select 1 from public.bookings $$), 0::bigint, 'a suspended supplier sees no bookings');
select is(tests.rows($$ select 1 from public.drivers $$), 0::bigint, 'and can no longer manage drivers');
select tests.login('driver_one');
select is(tests.rows($$ select 1 from public.bookings $$), 0::bigint, 'and their drivers see no bookings');
rollback to suspended;

savepoint blocked;
select tests.login_admin();
select tests.rows($$ update public.profiles set status = 'blocked' where id = tests.id('supplier_one') $$);
select tests.login('supplier_one');
select is(tests.rows($$ select 1 from public.bookings $$), 0::bigint, 'a blocked supplier sees no bookings');
select tests.login('driver_one');
select is(tests.rows($$ select 1 from public.bookings $$), 0::bigint, 'and neither do their drivers');
rollback to blocked;

savepoint driver_blocked;
select tests.login_admin();
select tests.rows($$ update public.profiles set status = 'blocked' where id = tests.id('driver_one') $$);
select tests.login('driver_one');
select is(tests.rows($$ select 1 from public.bookings $$), 0::bigint, 'a blocked driver sees no bookings');
rollback to driver_blocked;

savepoint driver_removed;
select tests.login('supplier_one');
select tests.rows($$ update public.drivers set is_active = false where id = tests.id('drv_one') $$);
select tests.login('driver_one');
select is(tests.rows($$ select 1 from public.bookings $$), 0::bigint, 'a driver the supplier removed sees no bookings');
rollback to driver_removed;

select * from finish();
rollback;
