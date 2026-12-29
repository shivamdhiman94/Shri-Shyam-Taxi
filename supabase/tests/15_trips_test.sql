-- Conflicts, steps, positions, crew lists and each person's own numbers.
begin;
\ir fixtures.psql
select no_plan();

create function tests.step(p_step text) returns text
language plpgsql as $$
begin
  perform public.advance_trip(tests.id('a_assigned'), p_step);
  return 'done';
exception when others then return sqlstate;
end;
$$;

create function tests.share(p_booking text, p_latitude numeric, p_at timestamptz default now()) returns boolean
language sql as $$ select public.share_location(tests.id(p_booking), p_latitude, 78, 10, p_at) $$;

create function tests.sees_driver(p_person text) returns numeric
language plpgsql as $$
declare
  v_latitude numeric;
begin
  perform tests.login(p_person, case when p_person = 'admin' then 'aal2' else 'aal1' end);
  select latitude into v_latitude from public.trip_locations;
  return v_latitude;
end;
$$;

create function tests.photo(p_supplier text, p_driver text) returns text
language sql as $$ select concat_ws('/', tests.id(p_supplier), tests.id(p_driver), 'photo.jpg') $$;

create function tests.photos(p_person text) returns bigint
language plpgsql as $$
begin
  perform tests.login(p_person);
  return (select count(*) from storage.objects where bucket_id = 'driver-photos');
end;
$$;
grant execute on all functions in schema tests to authenticated;

-- Conflicts ---------------------------------------------------------------------------------------

-- a_assigned: supplier one, driver one, car one, one way in 2 days.
select tests.add_booking('same_time', 'customer_b');
select tests.add_booking('later', 'customer_b');
update public.bookings set pickup_at = pickup_at + interval '6 hours' where id = tests.id('later');
select tests.add_booking('long', 'customer_b', 1);
update public.bookings set trip_type = 'round_trip', return_at = pickup_at + interval '3 days' where id = tests.id('long');
insert into public.vehicles (id, supplier_id, vehicle_type_id, registration_number)
values (tests.id('car_more'), tests.id('supplier_one'), 'sedan', 'TS01AA0021');

select tests.login_admin();
select public.confirm_booking(tests.id(name), 1000) from unnest(array['same_time', 'later', 'long']) as name;
select throws_ok(
  format('select public.assign_booking(tests.id(%L), tests.id(%L), tests.id(%L), tests.id(%L))',
    booking, 'supplier_one', driver, car),
  'PT409', null, what
) from (values
  ('same_time', 'drv_one', 'car_more', 'a driver cannot have two trips at the same time'),
  ('same_time', 'drv_spare', 'car_one', 'nor can a vehicle'),
  ('long', 'drv_one', 'car_more', 'a round trip counts until its return')
) as attempts (booking, driver, car, what);
select lives_ok(
  $$ select public.assign_booking(tests.id('later'), tests.id('supplier_one'), tests.id('drv_one'), tests.id('car_one')) $$,
  'the next trip can start 6 hours later'
);
select throws_ok(
  $$ update public.bookings set pickup_at = pickup_at - interval '1 hour' where id = tests.id('later') $$,
  'PT409', null, 'moving the pickup into another trip is refused'
);
select lives_ok(
  $$ select public.assign_booking(tests.id('same_time'), tests.id('supplier_one'), tests.id('drv_spare'), tests.id('car_more')) $$,
  'another driver with another vehicle is fine'
);
select tests.login('supplier_one');
select throws_ok(
  $$ select public.set_trip_crew(tests.id('same_time'), tests.id('drv_one'), tests.id('car_more')) $$,
  'PT409', null, 'a supplier cannot make a conflict either'
);

-- Who can be chosen -------------------------------------------------------------------------------

select results_eq(
  $$ select name, problem from public.crew_for(tests.id('same_time')) $$,
  $$ values ('Driver One', 'On another trip'), ('Driver Spare', null), ('TS01AA0001 • Test Ertiga', 'On another trip'),
    ('TS01AA0021', null) $$,
  'the supplier sees who is free'
);
select throws_ok(
  $$ select * from public.crew_for(tests.id('b_assigned')) $$, 'PT404', null, 'but not for someone else''s booking'
);
select tests.login_admin();
select public.unassign_booking(tests.id('same_time'));
select tests.logout();
savepoint ready;
update public.drivers set is_available = false where id = tests.id('drv_spare');
select tests.login_admin();
select throws_ok(
  $$ select public.assign_booking(tests.id('same_time'), tests.id('supplier_one'), tests.id('drv_spare'), tests.id('car_more')) $$,
  'PT409', null, 'a driver who is off duty gets no new trip'
);
rollback to ready;
update public.drivers set license_expires_on = current_date where id = tests.id('drv_spare');
select tests.login_admin();
select throws_ok(
  $$ select public.assign_booking(tests.id('same_time'), tests.id('supplier_one'), tests.id('drv_spare'), tests.id('car_more')) $$,
  'PT409', null, 'nor does one whose licence expires before the trip'
);
rollback to ready;
update public.profiles set status = 'blocked' where id = tests.id('driver_two');
select tests.login_admin();
select throws_ok(
  $$ select public.assign_booking(tests.id('same_time'), tests.id('supplier_two'), tests.id('drv_two'), tests.id('car_two')) $$,
  'PT409', null, 'nor a blocked one'
);
rollback to ready;
update public.suppliers set status = 'suspended' where id = tests.id('supplier_two');
select tests.login_admin();
select throws_ok(
  $$ select public.assign_booking(tests.id('same_time'), tests.id('supplier_two')) $$,
  'P0001', null, 'a suspended supplier gets no new booking'
);
rollback to ready;

-- Drivers ------------------------------------------------------------------------------------------

select tests.login('supplier_one');
select throws_ok(
  $$ insert into public.drivers (full_name, phone, license_number) values ('Twice', '+911000000071', 'TEST 0000001') $$,
  '23505', null, 'a supplier cannot add the same licence twice'
);
select is(
  tests.rows($$ update public.drivers set usual_vehicle_id = tests.id('car_one') where id = tests.id('drv_one') $$),
  1::bigint, 'a driver can have a usual vehicle'
);
select throws_ok(
  $$ update public.drivers set usual_vehicle_id = tests.id('car_two') where id = tests.id('drv_one') $$,
  '23503', null, 'but not one of another supplier'
);
select tests.login('driver_one');
select lives_ok($$ select public.set_my_availability(false) $$, 'a driver can go off duty');
select is((select is_available from public.drivers), false, 'and is off duty then');
select public.set_my_availability(true);
select tests.login('customer_a');
select throws_ok($$ select public.set_my_availability(true) $$, 'PT404', null, 'a customer has no duty');

-- Reassignment keeps the history -------------------------------------------------------------------

savepoint history;
select tests.login('supplier_one');
select public.set_trip_crew(tests.id('a_assigned'), tests.id('drv_one'), tests.id('car_one'));
select tests.logout();
select is(
  (select count(*) from public.booking_assignments where booking_id = tests.id('a_assigned')), 1::bigint,
  'choosing the same crew again changes nothing'
);
select tests.arrive('a_assigned');
select tests.login('supplier_one');
select public.set_trip_crew(tests.id('a_assigned'), tests.id('drv_one'), tests.id('car_more'));
select tests.logout();
select results_eq(
  $$ select vehicle_id, ended_at is null, arrived_at is not null from public.booking_assignments
     where booking_id = tests.id('a_assigned') order by ended_at nulls last $$,
  $$ values (tests.id('car_one'), false, true), (tests.id('car_more'), true, true) $$,
  'another vehicle keeps the steps of the driver, and the old one stays in the history'
);
select tests.login('supplier_one');
select public.set_trip_crew(tests.id('a_assigned'), tests.id('drv_spare'), tests.id('car_more'));
select results_eq(
  $$ select driver_id, accepted_at from public.booking_assignments where booking_id = tests.id('a_assigned') $$,
  $$ values (tests.id('drv_spare'), null::timestamptz) $$, 'another driver starts with the first step'
);
rollback to history;

-- Steps ---------------------------------------------------------------------------------------------

select tests.login('driver_one');
select is(tests.step('arriving'), 'PT409', 'a driver cannot set out before accepting');
select is(tests.step('arrived'), 'PT409', 'or arrive');
select throws_ok($$ select public.start_trip(tests.id('a_assigned')) $$, 'PT409', null, 'or start');
select is(tests.step('completed'), 'PT400', 'other words are refused');
select is(tests.step('accepted'), 'done', 'accepting works');
select is(tests.step('accepted'), 'done', 'also when it is sent again');
select is(tests.step('arriving'), 'PT409', 'setting out two days early is refused');
select tests.logout();
update public.bookings set pickup_at = now() + interval '1 hour' where id = tests.id('a_assigned');
select tests.login('driver_two');
select is(tests.step('arriving'), 'PT404', 'another driver cannot move the trip');
select tests.login('customer_a');
select is(tests.step('arriving'), 'PT404', 'nor can the customer');

-- Positions -------------------------------------------------------------------------------------------


select tests.login('driver_one');
select is(tests.share('a_assigned', 27), false, 'nothing is shared before the driver sets out');
select is(tests.step('arriving'), 'done', 'setting out works close to the pickup');
select is(tests.share('a_assigned', 27, now() - interval '2 minutes'), true, 'then the position is shared');
select is(tests.sees_driver('customer_a'), 27::numeric, 'the customer sees it');
select is(tests.sees_driver('admin'), 27::numeric, 'and an admin');
select is(tests.sees_driver(person), null, format('%s does not see it', person))
from unnest(array['customer_b', 'supplier_one', 'supplier_two', 'driver_two']) as person;
select tests.login('driver_two');
select is(tests.share('a_assigned', 10), false, 'another driver cannot send one');
select tests.login('supplier_one');
select is(tests.share('a_assigned', 10), false, 'nor can the supplier');
select tests.login('driver_one');
select is(tests.share('a_assigned', 28), true, 'a newer position replaces the old one');
select tests.share('a_assigned', 11, now() - interval '1 minute');
select tests.share('a_assigned', 12, now() + interval '1 hour');
select tests.share('a_assigned', 13, now() - interval '1 hour');
select is(tests.sees_driver('customer_a'), 28::numeric, 'late, old and future ones are ignored');
select throws_ok(
  $$ insert into public.trip_locations (booking_id, driver_id, latitude, longitude, recorded_at)
     values (tests.id('a_assigned'), tests.id('drv_one'), 1, 1, now()) $$,
  '42501', null, 'nobody writes a position directly'
);

savepoint moving;
select tests.login('driver_one');
select public.set_my_availability(false);
select is(tests.share('a_assigned', 29), false, 'off duty, nothing is shared');
select is(tests.sees_driver('customer_a'), null, 'and the last position is gone');
rollback to moving;
select tests.login_admin();
select public.assign_booking(tests.id('a_assigned'), tests.id('supplier_two'), tests.id('drv_two'), tests.id('car_two'));
select is(tests.sees_driver('customer_a'), null, 'it is gone after a reassignment');
select tests.login('driver_one');
select is(tests.share('a_assigned', 29), false, 'and the old driver cannot send another');
rollback to moving;
select tests.login('customer_a');
select public.cancel_booking(tests.id('a_assigned'), 'Plans changed');
select is(tests.sees_driver('customer_a'), null, 'it is gone after a cancellation');
rollback to moving;

select tests.login('driver_one');
select is(tests.step('arrived'), 'done', 'arriving works');
select lives_ok($$ select public.start_trip(tests.id('a_assigned')) $$, 'then the trip can start');
select is(tests.share('a_assigned', 30), true, 'the position is shared during the trip');
select tests.logout();
select tests.arrive('later');
select tests.login('driver_one');
select throws_ok(
  $$ select public.start_trip(tests.id('later')) $$, 'PT409', null, 'a driver cannot start a second trip'
);
select public.complete_trip(tests.id('a_assigned'));
select is(tests.sees_driver('customer_a'), null, 'the position is gone after the trip');
select tests.login('driver_one');
select is(tests.share('a_assigned', 31), false, 'and nothing more is shared');

-- What the customer sees of the steps ------------------------------------------------------------------

select tests.login('customer_a');
select results_eq(
  $$ select supplier_name, accepted_at is not null, arrived_at is not null
     from public.trip_progress(tests.id('a_assigned')) $$,
  $$ values ('Supplier One Cabs', true, true) $$, 'the customer sees who drives and the steps'
);
select tests.login('customer_b');
select is_empty($$ select 1 from public.trip_progress(tests.id('a_assigned')) $$, 'another customer sees nothing');

-- Numbers ------------------------------------------------------------------------------------------------

select is(tests.login('customer_a')::text, '', 'customer A');
select results_eq(
  $$ select d ->> 'active', d ->> 'completed', d ->> 'total' from public.my_dashboard() d $$,
  $$ values ('1', '2', '3') $$, 'has 1 open and 2 completed bookings'
);
select tests.login('supplier_one');
select results_eq(
  $$ select d ->> 'active', d ->> 'completed', d ->> 'month_fares', d ->> 'vehicles', d ->> 'drivers'
     from public.my_dashboard() d $$,
  $$ values ('1', '2', '7000.00', '2', '2') $$, 'supplier one sees their own numbers'
);
select results_eq(
  $$ select fare, received from public.my_earnings(current_date - 1, current_date + 1) order by fare $$,
  $$ values (3000::numeric, 0::numeric), (4000, 1000) $$, 'and what was recorded as received for each trip'
);
select tests.login('driver_one');
select is((select d ->> 'month_fares' from public.my_dashboard() d), null, 'a driver sees no income of the supplier');
select is_empty($$ select 1 from public.my_earnings(current_date - 1, current_date + 1) $$, 'in no list either');
select tests.login('admin');
select is(public.my_dashboard(), '{}'::jsonb, 'an admin without the second step gets no numbers');

-- Photos ---------------------------------------------------------------------------------------------------

select tests.logout();
select tests.login('supplier_two');
select throws_ok(
  $$ insert into storage.objects (bucket_id, name) values ('driver-photos', tests.photo('supplier_one', 'drv_one')) $$,
  '42501', null, 'a supplier cannot add a photo to another supplier''s driver'
);
select throws_ok(
  $$ insert into storage.objects (bucket_id, name) values ('driver-photos', tests.photo('supplier_two', 'drv_one')) $$,
  '42501', null, 'also not in their own folder'
);
select lives_ok(
  $$ insert into storage.objects (bucket_id, name) values ('driver-photos', tests.photo('supplier_two', 'drv_two')) $$,
  'they can for their own driver'
);
select tests.rows($$ update public.drivers set photo_path = tests.photo('supplier_two', 'drv_two') $$);
select is(tests.photos(person), seen, format('%s sees %s photos', person, seen))
from (values
  ('customer_b', 1::bigint), ('driver_two', 1), ('customer_a', 0), ('supplier_one', 0), ('driver_one', 0)
) as people (person, seen);

select * from finish();
rollback;
