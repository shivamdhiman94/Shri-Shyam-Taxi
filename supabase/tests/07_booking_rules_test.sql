-- Rules that hold for everyone. These run as the database owner and as server code, which skip
-- the access rules, to prove that the data itself cannot become inconsistent.
begin;
\ir fixtures.psql
select no_plan();

-- Every possible status change --------------------------------------------------------------------

create function tests.can_change(p_from public.booking_status, p_to public.booking_status) returns boolean
language plpgsql as $$
declare
  v_id uuid := gen_random_uuid();
begin
  alter table public.bookings disable trigger user;
  insert into public.bookings (
    id, customer_id, trip_type, vehicle_type_id, pickup_address, drop_address, pickup_at, status, fare_amount
  )
  values (v_id, tests.id('customer_a'), 'one_way', 'sedan', 'From', 'To', now() + interval '1 day', p_from, 100);
  alter table public.bookings enable trigger user;

  if p_to in ('assigned', 'on_trip', 'completed') then
    insert into public.booking_assignments (booking_id, supplier_id, driver_id, vehicle_id)
    values (v_id, tests.id('supplier_one'), tests.id('drv_one'), tests.id('car_one'));
  end if;

  update public.bookings set status = p_to where id = v_id;
  return true;
exception when raise_exception then
  return false;
end;
$$;

select bag_eq(
  $$
    select f::text, t::text
    from unnest(enum_range(null::public.booking_status)) f
    cross join unnest(enum_range(null::public.booking_status)) t
    where f <> t and tests.can_change(f, t)
  $$,
  $$
    values
      ('pending', 'confirmed'), ('pending', 'cancelled'), ('pending', 'expired'),
      ('confirmed', 'assigned'), ('confirmed', 'cancelled'),
      ('assigned', 'confirmed'), ('assigned', 'on_trip'), ('assigned', 'cancelled'),
      ('on_trip', 'completed'), ('on_trip', 'cancelled')
  $$,
  'of the 42 possible status changes, exactly these 10 are allowed'
);

select tests.login_server();
select throws_ok(
  $$ insert into public.bookings (customer_id, trip_type, vehicle_type_id, pickup_address, drop_address, pickup_at, status, fare_amount)
     values (tests.id('customer_a'), 'one_way', 'sedan', 'From', 'To', now() + interval '1 day', 'completed', 100) $$,
  'P0001', null, 'even server code must create bookings as pending'
);
select throws_ok(
  $$ update public.bookings set status = 'assigned' where id = tests.id('b_confirmed') $$,
  'P0001', null, 'a booking cannot be assigned without an assignment'
);
select throws_ok(
  $$ update public.bookings set status = 'confirmed' where id = tests.id('a_assigned') $$,
  'P0001', null, 'a booking cannot go back to confirmed while still assigned'
);

-- History ---------------------------------------------------------------------------------------------

select throws_ok(
  $$ update public.booking_status_history set note = 'Changed' $$,
  '42501', null, 'even server code cannot rewrite history'
);
select throws_ok(
  $$ delete from public.booking_status_history $$,
  '42501', null, 'even server code cannot erase history'
);
select tests.logout();
select results_eq(
  $$ select status::text, fare_amount, changed_by from public.booking_status_history
     where booking_id = tests.id('a_done') order by id $$,
  $$ values
      ('pending', null::numeric, null::uuid),
      ('confirmed', 3000, tests.id('admin')),
      ('assigned', 3000, tests.id('admin')),
      ('on_trip', 3000, tests.id('admin')),
      ('completed', 3000, tests.id('admin')) $$,
  'every step of a booking is recorded in order'
);

-- Round trips -------------------------------------------------------------------------------------------

-- The limit on open bookings has its own tests, in file 13. Customer A has too many here for another one.
alter table public.bookings disable trigger limit_open_bookings;

-- Runs a change as someone. Returns "saved", or the name of the rule that refused it.
create function tests.outcome(p_writer text, p_sql text) returns text
language plpgsql as $$
declare
  v_rule text;
begin
  case p_writer
    when 'a customer' then perform tests.login('customer_a');
    when 'an admin' then perform tests.login_admin();
    when 'server code' then perform tests.login_server();
    else null; -- the database owner, who skips every access rule
  end case;
  execute p_sql;
  perform tests.logout();
  return 'saved';
exception when check_violation then
  get stacked diagnostics v_rule = constraint_name;
  return v_rule;
end;
$$;

create function tests.add_trip(p_type text, p_return text) returns text
language sql as $$
  select format(
    'insert into public.bookings (customer_id, trip_type, vehicle_type_id, pickup_address, drop_address, pickup_at, return_at)
     values (tests.id(''customer_a''), %L, ''sedan'', ''Agra'', ''Jaipur'', now() + interval ''1 day'', %s)',
    p_type, p_return
  );
$$;

select is(tests.outcome(writer, tests.add_trip(trip_type, return_at)), expected, format('%s adds %s: %s', writer, what, expected))
from (values ('a customer'), ('an admin'), ('server code'), ('the database owner')) as writers (writer)
cross join (values
  ('a round trip without a return date', 'round_trip', 'null', 'bookings_return_only_for_round_trip'),
  ('a round trip that never returns', 'round_trip', $$'infinity'$$, 'bookings_dates_are_real'),
  ('a round trip that returns before it starts', 'round_trip', $$now() + interval '1 hour'$$, 'bookings_return_after_pickup'),
  ('a one-way trip with a return date', 'one_way', $$now() + interval '3 days'$$, 'bookings_return_only_for_round_trip'),
  ('a round trip with a return date', 'round_trip', $$now() + interval '3 days'$$, 'saved')
) as trips (what, trip_type, return_at, expected);

update public.bookings set trip_type = 'round_trip', return_at = pickup_at + interval '2 days'
where id = tests.id('b_confirmed');
select is(tests.outcome(writer, change), 'bookings_return_only_for_round_trip', format('%s cannot %s', writer, what))
from (values ('an admin'), ('server code'), ('the database owner')) as writers (writer)
cross join (values
  ('remove the return date of a round trip',
    $$update public.bookings set return_at = null where id = tests.id('b_confirmed')$$),
  ('turn a one-way trip into a round trip without a return date',
    $$update public.bookings set trip_type = 'round_trip' where id = tests.id('a_pending')$$)
) as changes (what, change);

-- Assignments --------------------------------------------------------------------------------------------

select throws_ok(
  $$ insert into public.booking_assignments (booking_id, supplier_id) values (tests.id('a_assigned'), tests.id('supplier_two')) $$,
  '23505', null, 'a booking cannot be with two suppliers at once'
);
select throws_ok(
  $$ update public.booking_assignments set driver_id = tests.id('drv_two') where booking_id = tests.id('a_assigned') $$,
  '23503', null, 'an assignment cannot use another supplier''s driver'
);
select throws_ok(
  $$ update public.booking_assignments set vehicle_id = tests.id('car_two') where booking_id = tests.id('a_assigned') $$,
  '23503', null, 'an assignment cannot use another supplier''s vehicle'
);

-- Fleet ---------------------------------------------------------------------------------------------------

select throws_ok(
  $$ insert into public.vehicles (supplier_id, vehicle_type_id, registration_number)
     values (tests.id('supplier_two'), 'sedan', 'TS01AA0001') $$,
  '23505', null, 'a vehicle cannot be active under two suppliers'
);
select throws_ok(
  $$ insert into public.drivers (supplier_id, profile_id, full_name, phone)
     values (tests.id('supplier_two'), tests.id('driver_one'), 'Driver One', '+911000000021') $$,
  '23505', null, 'a driver cannot be active under two suppliers'
);
select throws_ok(
  $$ insert into public.drivers (supplier_id, full_name, phone)
     values (tests.id('supplier_one'), 'Driver One Again', '+911000000021') $$,
  '23505', null, 'a supplier cannot have the same driver twice'
);

-- Deleting accounts ------------------------------------------------------------------------------------------

select throws_matching(
  $$ delete from auth.users where id = tests.id('customer_a') $$,
  'bookings_customer_id_fkey', 'deleting a login cannot wipe out booking records'
);
select throws_matching(
  $$ delete from auth.users where id = tests.id('supplier_one') $$,
  'supplier_id_fkey', 'nor a supplier''s records'
);
select is(
  tests.rows($$ delete from auth.users where id = tests.id('customer_blocked') $$),
  1::bigint, 'a login without any bookings can be deleted'
);
select is_empty(
  $$ select 1 from public.profiles where id = tests.id('customer_blocked') $$,
  'and its personal details go with it'
);

-- Timestamps ---------------------------------------------------------------------------------------------------

insert into public.vehicle_types (id, name, created_at, updated_at)
values ('timestamp_test', 'Timestamp test', '2001-01-01', '2001-01-01');
update public.vehicle_types set name = 'Changed' where id = 'timestamp_test';
select results_eq(
  $$ select created_at, updated_at from public.vehicle_types where id = 'timestamp_test' $$,
  $$ values ('2001-01-01'::timestamptz, now()) $$,
  'editing a record updates its "updated" time and keeps its creation time'
);
select is_empty(
  $$
    select c.relname from pg_class c
    join pg_attribute a on a.attrelid = c.oid and a.attname = 'updated_at'
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
      and not exists (select 1 from pg_trigger t where t.tgrelid = c.oid and t.tgname = 'set_updated_at')
  $$,
  'every table with an "updated" time keeps it up to date automatically'
);

select * from finish();
rollback;
