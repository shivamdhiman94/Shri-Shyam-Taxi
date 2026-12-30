-- Drivers reach only the bookings whose customer chose them, and only as long as they are the driver.
begin;
\ir fixtures.psql
select no_plan();

-- Reading -------------------------------------------------------------------------------------

select tests.login('driver_one');
select bag_eq(
  $$ select id from public.bookings $$,
  $$ values (tests.id('a_assigned')), (tests.id('a_done')) $$,
  'driver one reads exactly the two bookings they were chosen for'
);
select is_empty(
  $$ select 1 from public.profiles where id <> tests.id('driver_one') $$, 'profiles of customers are hidden'
);
select is_empty($$ select 1 from public.drivers where id <> tests.id('drv_one') $$, 'other drivers are hidden');
select is_empty($$ select 1 from public.vehicles where id <> tests.id('car_one') $$, 'and their cars');

-- The customer's phone number ------------------------------------------------------------------

select results_eq(
  $$ select customer_name, customer_phone, amount_due from public.trip_details(tests.id('a_assigned')) $$,
  $$ values ('Customer A', '+911000000001', 4000::numeric) $$,
  'the driver sees the name and number of the customer until the trip is paid'
);
select results_eq(
  $$ select customer_name, customer_phone from public.trip_details(tests.id('a_done')) $$,
  $$ values (null::text, null::text) $$,
  'after that no longer'
);
select tests.login('driver_two');
select is_empty(
  $$ select 1 from public.trip_details(tests.id('a_assigned')) $$, 'another driver never sees the number'
);
select is_empty(
  $$ select 1 from public.trip_details(tests.id('b_open')) $$, 'nor one who only sent an offer'
);

-- Trying to change bookings --------------------------------------------------------------------

select throws_ok(sql, code, null, what) from (values
  ($$ update public.bookings set fare_amount = 9000 where id = tests.id('b_assigned') $$, '42501', 'the price'),
  ($$ update public.bookings set status = 'completed' where id = tests.id('b_assigned') $$, '42501', 'the status'),
  ($$ insert into public.booking_assignments (booking_id, supplier_id) values (tests.id('b_open'), tests.id('driver_two')) $$,
    '42501', 'taking a booking nobody gave them'),
  ($$ update public.booking_offers set status = 'chosen' $$, '42501', 'choosing themselves'),
  ($$ select public.cancel_booking(tests.id('b_assigned'), 'x') $$, 'PT404', 'cancelling the booking of a customer'),
  ($$ insert into public.payments (booking_id, amount, method) values (tests.id('b_assigned'), 6000, 'cash') $$, '42501', 'a payment'),
  ($$ select public.start_trip(tests.id('a_assigned')) $$, 'PT404', 'starting the trip of another driver'),
  ($$ update public.drivers set license_expires_on = '2099-12-31' $$, '42501', 'the licence without a check'),
  ($$ update public.vehicles set registration_number = 'TS01AA0099' $$, '42501', 'the car without a check'),
  ($$ update public.suppliers set status = 'approved' $$, '42501', 'the own account'),
  ($$ delete from public.drivers $$, '42501', 'deleting the record')
) as x (sql, code, what);
select tests.logout();
select is(tests.booking_status('a_assigned'), 'assigned', 'the booking is still waiting to start');

-- Driving ----------------------------------------------------------------------------------------

savepoint driving;
select tests.arrive('a_assigned');
select tests.login('driver_one');
select lives_ok($$ select public.start_trip(tests.id('a_assigned')) $$, 'the chosen driver can start the trip');
select throws_ok($$ select public.start_trip(tests.id('a_assigned')) $$, 'PT404', null, 'a trip cannot be started twice');
select tests.login('driver_two');
select throws_ok($$ select public.end_trip(tests.id('a_assigned')) $$, 'PT404', null, 'another driver cannot end it');
select tests.login('driver_one');
select public.end_trip(tests.id('a_assigned'));
select results_eq(
  $$ select status::text, changed_by from public.booking_status_history
     where booking_id = tests.id('a_assigned') order by id desc limit 2 $$,
  $$ values ('payment_due', tests.id('driver_one')), ('on_trip', tests.id('driver_one')) $$,
  'the history shows who started and ended it'
);
rollback to driving;

-- Losing access ------------------------------------------------------------------------------------

savepoint reassigned;
select tests.login('driver_one');
select public.give_back_trip(tests.id('a_assigned'), 'Car broke down');
select tests.choose('a_assigned', 'driver_two', 3500);
select tests.login('driver_one');
select bag_eq(
  $$ select id from public.bookings $$, $$ values (tests.id('a_done')) $$,
  'when another driver is chosen, the first one no longer sees the booking'
);
select is_empty($$ select 1 from public.trip_details(tests.id('a_assigned')) $$, 'nor the number of the customer');
select tests.login('customer_a');
select results_eq(
  $$ select driver_name, driver_phone from public.trip_details(tests.id('a_assigned')) $$,
  $$ values ('Driver Two', '+911000000022') $$, 'and the customer sees only the new driver'
);
rollback to reassigned;

savepoint stopped;
select tests.login_admin();
select public.decide_driver(tests.id('driver_one'), 'approved', 'suspended', 'Papers are missing');
select tests.login('driver_one');
select is(tests.rows($$ select 1 from public.bookings $$), 0::bigint, 'a suspended driver sees no bookings');
rollback to stopped;
select tests.login_admin();
select tests.rows($$ update public.profiles set status = 'blocked' where id = tests.id('driver_one') $$);
select tests.login('driver_one');
select is(tests.rows($$ select 1 from public.bookings $$), 0::bigint, 'nor does a blocked one');

select * from finish();
rollback;
