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

create function tests.try_offer(p_driver text, p_booking text) returns text
language plpgsql as $$
begin
  perform tests.login(p_driver);
  perform public.make_offer(tests.id(p_booking), 1000);
  raise exception using errcode = 'UNDO0';
exception
  when sqlstate 'UNDO0' then return 'done';
  when others then return sqlstate;
end;
$$;
grant execute on function tests.try_offer(text, text) to authenticated;
select is(tests.try_offer('driver_one', booking), 'PT409', format('driver one is busy: %s', booking))
from unnest(array['same_time', 'long']) as booking;
select is(tests.try_offer('driver_one', 'later'), 'done', 'the next trip can start 6 hours later');
select is(tests.try_offer('driver_two', 'same_time'), 'done', 'another driver is free');
select tests.logout();
savepoint ready;
update public.drivers set is_available = false where id = tests.id('drv_two');
select is(tests.try_offer('driver_two', 'same_time'), 'PT409', 'a driver who is off duty gets no new trip');
rollback to ready;
update public.drivers set license_expires_on = current_date where id = tests.id('drv_two');
select is(tests.try_offer('driver_two', 'same_time'), 'PT409', 'nor does one whose licence expires before the trip');
rollback to ready;
update public.profiles set status = 'blocked' where id = tests.id('driver_two');
select is(tests.try_offer('driver_two', 'same_time'), 'PT404', 'nor a blocked one');
rollback to ready;
update public.suppliers set status = 'suspended' where id = tests.id('driver_two');
select is(tests.try_offer('driver_two', 'same_time'), 'PT404', 'nor a suspended one');
rollback to ready;
select tests.choose('later', 'driver_one', 1000);

-- Drivers ------------------------------------------------------------------------------------------

select tests.login('driver_one');
select lives_ok($$ select public.set_my_availability(false) $$, 'a driver can go off duty');
select is((select is_available from public.drivers), false, 'and is off duty then');
select public.set_my_availability(true);
select tests.login('customer_a');
select throws_ok($$ select public.set_my_availability(true) $$, 'PT404', null, 'a customer has no duty');

-- Steps ---------------------------------------------------------------------------------------------

select tests.login('driver_one');
select is(tests.step('arrived'), 'PT409', 'a driver cannot arrive before setting out');
select throws_ok($$ select public.start_trip(tests.id('a_assigned')) $$, 'PT409', null, 'or start');
select is(tests.step('completed'), 'PT400', 'other words are refused');
select is(tests.step('accepted'), 'done', 'choosing the driver already accepted the trip');
select is(tests.step('accepted'), 'done', 'saying so again is fine');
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
from unnest(array['customer_b', 'driver_new', 'driver_two']) as person;
select tests.login('driver_two');
select is(tests.share('a_assigned', 10), false, 'another driver cannot send one');
select tests.login('customer_a');
select is(tests.share('a_assigned', 10), false, 'nor can the customer');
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
select tests.login('driver_one');
select public.give_back_trip(tests.id('a_assigned'), 'Car broke down');
select is(tests.sees_driver('customer_a'), null, 'it is gone when the driver gives the trip back');
select tests.login('driver_one');
select is(tests.share('a_assigned', 29), false, 'who cannot send another');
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
select public.end_trip(tests.id('a_assigned'));
select is(tests.sees_driver('customer_a'), null, 'the position is gone after the trip');
select tests.login('driver_one');
select is(tests.share('a_assigned', 31), false, 'and nothing more is shared');

-- What the customer sees of the steps ------------------------------------------------------------------

select tests.login('customer_a');
select results_eq(
  $$ select supplier_name, accepted_at is not null, arrived_at is not null
     from public.trip_progress(tests.id('a_assigned')) $$,
  $$ values ('Driver One', true, true) $$, 'the customer sees who drives and the steps'
);
select tests.login('customer_b');
select is_empty($$ select 1 from public.trip_progress(tests.id('a_assigned')) $$, 'another customer sees nothing');

-- Numbers ------------------------------------------------------------------------------------------------

select is(tests.login('customer_a')::text, '', 'customer A');
select results_eq(
  $$ select d ->> 'active', d ->> 'completed', d ->> 'total' from public.my_dashboard() d $$,
  $$ values ('2', '1', '3') $$, 'has 2 open bookings, one of them not paid, and a completed one'
);
select tests.login('driver_one');
select results_eq(
  $$ select d ->> 'active', d ->> 'completed', d ->> 'month_earned', d ->> 'available' from public.my_dashboard() d $$,
  $$ values ('2', '1', '2960.00', 'true') $$, 'driver one sees the own numbers, without the fee'
);
select tests.login_admin();
select results_eq(
  $$ select d ->> 'applications', d ->> 'complaints' from public.my_dashboard() d $$,
  $$ values ('1', '0') $$, 'an admin sees what waits'
);
select tests.login('admin');
select is(public.my_dashboard(), '{}'::jsonb, 'an admin without the second step gets no numbers');

-- Photos ---------------------------------------------------------------------------------------------------

select tests.login('driver_two');
select throws_ok(
  $$ insert into storage.objects (bucket_id, name) values ('driver-photos', tests.photo('driver_one', 'drv_one')) $$,
  '42501', null, 'a driver cannot add a photo of another driver'
);
select throws_ok(
  $$ select public.set_my_photo(tests.photo('driver_two', 'drv_two')) $$, 'PT400', null, 'or use one that was not uploaded'
);
select lives_ok(
  $$ insert into storage.objects (bucket_id, name) values ('driver-photos', tests.photo('driver_two', 'drv_two')) $$, 'an own one is fine'
);
select lives_ok($$ select public.set_my_photo(tests.photo('driver_two', 'drv_two')) $$, 'and can be used');
select throws_ok(
  $$ select public.set_my_photo(tests.photo('driver_one', 'drv_one')) $$, null, null, 'but not the path of another driver'
);
select tests.logout();
select is(tests.photos(person), seen, format('%s sees %s photos', person, seen)) from (values
  -- Customer B can choose driver two, or has them. Customer A has nothing to do with them.
  ('customer_b', 1::bigint), ('customer_a', 0), ('driver_two', 1), ('driver_one', 0), ('driver_new', 0)
) as x (person, seen);

select * from finish();
rollback;
