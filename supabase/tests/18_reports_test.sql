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
  if p_status <> 'pending' then
    perform tests.choose(p_name, 'driver_two', p_fare);
  end if;
  if p_status = 'cancelled' then
    perform tests.login_admin();
    perform public.cancel_booking(tests.id(p_name), 'x');
  elsif p_status <> 'pending' then
    perform tests.arrive(p_name);
    perform tests.login('driver_two');
    perform public.start_trip(tests.id(p_name));
    perform public.end_trip(tests.id(p_name));
    if p_status = 'completed' then
      perform tests.login_server();
      perform public.record_online_payment(tests.id(p_name), p_fare, 'pay_' || p_name);
    end if;
  end if;
  perform tests.logout();
  update public.bookings set created_at = tests.ist(p_posted) where id = tests.id(p_name);
  if p_ended is not null then
    update public.booking_status_history set created_at = tests.ist(p_ended)
    where booking_id = tests.id(p_name) and status = p_status::public.booking_status;
    update public.payments set paid_at = tests.ist(p_ended) where booking_id = tests.id(p_name);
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
select tests.trip('r5', '2025-03-31 23:59', null, 'pending', null);
select tests.trip('r6', '2025-02-28 23:59', '2025-03-01 00:00', 'completed', 500);
-- Customer B cannot book more until this one is paid, so it is the last.
select tests.trip('r7', '2025-02-10 12:00', '2025-02-11 12:00', 'payment_due', 700);

select tests.login_admin();
select results_eq(
  $$ select r -> 'posted', r -> 'completed', r -> 'cancelled', r -> 'statuses' -> 'pending'
     from tests.report('2025-03-01', '2025-03-31') r $$,
  $$ values ('5'::jsonb, '3'::jsonb, '1'::jsonb, '1'::jsonb) $$,
  'bookings count on the Indian day they were posted, trips on the day they ended'
);
select results_eq(
  $$ select (r ->> 'paid')::numeric, (r ->> 'fees')::numeric, (r ->> 'driver_amount')::numeric
     from tests.report('2025-03-01', '2025-03-31') r $$,
  -- r1, r2 and r6 were paid in this month.
  $$ values (3500::numeric, 120::numeric, 3380::numeric) $$, 'the fees and the money of the drivers add up'
);
select results_eq(
  $$ select (r ->> 'unpaid_trips')::integer, (r ->> 'unpaid')::numeric from tests.report('2025-03-01', '2025-03-31') r $$,
  $$ values (1, 700::numeric) $$, 'what is not paid yet, from any month'
);
select results_eq(
  $$ select r -> 'drivers' from tests.report('2025-03-01', '2025-03-31') r $$,
  $$ values ('[{"name": "Driver Two", "completed": 3, "cancelled": 1, "earned": 3380.00}]'::jsonb) $$, 'the numbers of the driver'
);
select is(
  (select sum((tests.report(day::date, day::date) ->> 'fees')::numeric)
   from generate_series('2025-03-01'::date, '2025-03-31', interval '1 day') as day),
  120::numeric, 'the days of a month add up to the month'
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
  $$ select status::text, driver, fare, paid, platform_fee, driver_amount
     from public.export_bookings('2025-03-01', '2025-03-01') $$,
  $$ values ('completed', 'Driver Two', 1000::numeric, 1000::numeric, 40::numeric, 960::numeric),
    ('completed', 'Driver Two', 2000, 2000, 40, 1960) $$,
  'an export has one line for each booking'
);
select is(
  (select count(*) from public.admin_activity where action = 'export' and record_key = '2025-03-01 to 2025-03-01'),
  1::bigint, 'and is written to the activity log'
);

select tests.login(person, aal) from (values ('driver_two', 'aal2')) as x (person, aal);
select throws_ok($$ select tests.report('2025-03-01', '2025-03-31') $$, '42501', null, 'a driver gets no report');
select throws_ok($$ select * from public.export_bookings('2025-03-01', '2025-03-31') $$, '42501', null, 'and no export');

select * from finish();
rollback;
