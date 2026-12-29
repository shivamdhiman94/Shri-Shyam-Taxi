-- Reports: the right day, nothing twice, fares apart from money received, and only for admins.
begin;
\ir fixtures.psql
select no_plan();

-- Fixed data in a month of its own. Times are Indian time.
create function tests.ist(p_text text) returns timestamptz
language sql immutable as $$ select p_text::timestamp at time zone 'Asia/Kolkata' $$;
create function tests.trip(p_name text, p_posted text, p_ended text, p_status text, p_fare numeric) returns void
language plpgsql as $$
begin
  perform tests.add_booking(p_name, 'customer_b', 30 + (select count(*) from public.bookings)::integer);
  perform tests.login_admin();
  perform public.confirm_booking(tests.id(p_name), p_fare);
  if p_status <> 'confirmed' then
    perform public.assign_booking(tests.id(p_name), tests.id('supplier_two'), tests.id('drv_two'), tests.id('car_two'));
  end if;
  if p_status = 'completed' then
    perform public.start_trip(tests.id(p_name));
    -- Writes another line of history with the same status.
    perform public.set_fare(tests.id(p_name), p_fare + 100, p_fare);
    perform public.complete_trip(tests.id(p_name));
  elsif p_status = 'cancelled' then
    perform public.cancel_booking(tests.id(p_name), 'x');
  end if;
  perform tests.logout();
  update public.bookings set created_at = tests.ist(p_posted) where id = tests.id(p_name);
  if p_ended is not null then
    update public.booking_status_history set created_at = tests.ist(p_ended)
    where booking_id = tests.id(p_name) and status = p_status::public.booking_status;
  end if;
end;
$$;
create function tests.report(p_from date, p_to date, p_period text default 'day') returns jsonb
language sql as $$ select public.admin_report(p_from, p_to, p_period) $$;
grant execute on all functions in schema tests to authenticated;

select tests.trip('r1', '2025-03-01 00:00', '2025-03-02 10:00', 'completed', 1000);
select tests.trip('r2', '2025-03-01 23:59', '2025-03-31 23:59', 'completed', 2000);
select tests.trip('r3', '2025-03-10 12:00', '2025-04-01 00:00', 'completed', 4000);
select tests.trip('r4', '2025-03-10 13:00', '2025-03-11 10:00', 'cancelled', 8000);
select tests.trip('r5', '2025-03-31 23:59', null, 'confirmed', 16000);
select tests.trip('r6', '2025-02-28 23:59', '2025-03-01 00:00', 'completed', 500);
insert into public.payments (booking_id, amount, method, paid_at, status) values
  (tests.id('r1'), 600, 'cash', tests.ist('2025-03-02 11:00'), 'received'),
  (tests.id('r1'), 500, 'upi', tests.ist('2025-03-31 23:59'), 'received'),
  (tests.id('r2'), 100, 'cash', tests.ist('2025-04-01 00:00'), 'received'),
  (tests.id('r2'), 50, 'cash', tests.ist('2025-03-05 11:00'), 'void'),
  (tests.id('r2'), 70, 'upi', tests.ist('2025-03-05 11:00'), 'refunded');

select tests.login_admin();
select results_eq(
  $$ select r -> 'posted', r -> 'completed', r -> 'cancelled', r -> 'statuses' -> 'confirmed'
     from tests.report('2025-03-01', '2025-03-31') r $$,
  $$ values ('5'::jsonb, '3'::jsonb, '1'::jsonb, '1'::jsonb) $$,
  'bookings count on the Indian day they were posted, trips on the day they ended'
);
select results_eq(
  $$ select (r ->> 'completed_fares')::numeric, (r ->> 'fares_recorded')::numeric
     from tests.report('2025-03-01', '2025-03-31') r $$,
  -- r1, r2 and r6 were completed. Posted and not cancelled: r1, r2, r3 and r5.
  $$ values (3800::numeric, 23300::numeric) $$,
  'fares count once, although a new fare writes another line of history'
);
select results_eq(
  $$ select (r ->> 'received')::numeric, (r ->> 'received_cash')::numeric, (r ->> 'received_upi')::numeric,
       (r ->> 'refunded')::numeric from tests.report('2025-03-01', '2025-03-31') r $$,
  $$ values (1100::numeric, 600::numeric, 500::numeric, 70::numeric) $$,
  'only recorded payments count as received, on the day of the payment'
);
select results_eq(
  $$ select (r ->> 'unpaid_trips')::integer, (r ->> 'unpaid')::numeric from tests.report('2025-03-01', '2025-03-31') r $$,
  $$ values (2, 2600::numeric) $$, 'what is not paid yet: 2000 of r2 and 600 of r6'
);
select results_eq(
  $$ select r -> 'suppliers' from tests.report('2025-03-01', '2025-03-31') r $$,
  $$ values ('[{"name": "Supplier Two Cabs", "completed": 3, "cancelled": 1, "fares": 3800.00, "received": 1200.00}]'::jsonb) $$,
  'the numbers of the supplier add up'
);
select results_eq(
  $$ select r -> 'drivers' from tests.report('2025-03-01', '2025-03-31') r $$,
  $$ values ('[{"name": "Driver Two", "supplier": "Supplier Two Cabs", "completed": 3, "cancelled": 1}]'::jsonb) $$,
  'and of the driver'
);
select is(
  (select sum((tests.report(day::date, day::date) ->> 'completed_fares')::numeric)
   from generate_series('2025-03-01'::date, '2025-03-31', interval '1 day') as day),
  3800::numeric, 'the days of a month add up to the month'
);
select is(
  (select sum((p ->> 'bookings')::integer) || ' in ' || count(*)
   from jsonb_array_elements(tests.report('2025-03-01', '2025-03-31', period) -> 'periods') p),
  '5 in ' || periods, format('by %s, every booking is in one of %s', period, periods)
) from (values ('day', 31), ('week', 6), ('month', 1)) as x (period, periods);
select is(
  tests.report('2025-03-01', '2025-03-01') -> 'periods', '[{"start": "2025-03-01", "bookings": 2}]'::jsonb,
  'both ends of a day belong to it'
);
select throws_ok($$ select tests.report('2025-03-02', '2025-03-01') $$, 'PT400', null, 'a range that ends before it starts');
select throws_ok($$ select tests.report('2020-01-01', '2025-03-01') $$, 'PT400', null, 'or is too long is refused');
select throws_ok($$ select tests.report(null, '2025-03-01') $$, 'PT400', null, 'or is not complete');

-- Export -------------------------------------------------------------------------------------------------------

select results_eq(
  $$ select status::text, supplier, driver, fare, received_cash, received_upi
     from public.export_bookings('2025-03-01', '2025-03-01') $$,
  $$ values ('completed', 'Supplier Two Cabs', 'Driver Two', 1100::numeric, 600::numeric, 500::numeric),
    ('completed', 'Supplier Two Cabs', 'Driver Two', 2100, 100, 0) $$,
  'an export has one line for each booking'
);
select is(
  (select count(*) from public.admin_activity where action = 'export' and record_key = '2025-03-01 to 2025-03-01'),
  1::bigint, 'and is written to the activity log'
);

select tests.login(person, aal) from (values ('supplier_two', 'aal2')) as x (person, aal);
select throws_ok($$ select tests.report('2025-03-01', '2025-03-31') $$, '42501', null, 'a supplier gets no report');
select throws_ok($$ select * from public.export_bookings('2025-03-01', '2025-03-31') $$, '42501', null, 'and no export');

select * from finish();
rollback;
