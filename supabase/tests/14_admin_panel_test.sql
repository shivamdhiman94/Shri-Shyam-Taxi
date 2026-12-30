-- Admin sessions, sensitive changes, the activity log and the lists of the admin panel.
begin;
\ir fixtures.psql
select no_plan();

-- An admin whose last code is older than 15 minutes, but younger than 12 hours.
create function tests.login_admin_later() returns void
language plpgsql as $$
begin
  perform tests.login_admin();
  perform set_config('request.jwt.claims', json_build_object(
    'sub', tests.id('admin'), 'role', 'authenticated', 'aal', 'aal2', 'amr', tests.codes(interval '16 minutes')
  )::text, true);
end;
$$;
create function tests.found(p_search text) returns bigint
language sql as $$ select count(*) from public.admin_bookings(search => p_search) $$;
grant execute on all functions in schema tests to authenticated;

-- Sensitive changes need a new code -------------------------------------------------------------

select tests.login_admin_later();
select is(private.is_admin(), true, 'the admin is still signed in');

select throws_ok(sql, 'PT403', null, what) from (values
  ($$ update public.profiles set status = 'blocked' where id = tests.id('customer_a') $$, 'blocking someone needs a new code'),
  ($$ select public.decide_driver(tests.id('driver_new'), 'pending', 'approved') $$, 'approving a driver does too'),
  ($$ select * from public.export_bookings(current_date, current_date) $$, 'and an export')
) as x (sql, what);
select lives_ok($$ select public.cancel_booking(tests.id('b_open'), 'x') $$, 'daily work does not');

select tests.logout();
insert into public.complaints (id, booking_id, reporter_id, against_id, reason) values
  (tests.id('c1'), tests.id('a_done'), tests.id('customer_a'), tests.id('driver_one'), 'late'),
  (tests.id('c2'), tests.id('b_assigned'), tests.id('customer_b'), tests.id('driver_two'), 'late');
select tests.login_admin_later();
select throws_ok(
  $$ select public.decide_complaint(tests.id('c1'), 'blocked') $$, 'PT403', null, 'nobody is blocked over a complaint without a new code'
);
select lives_ok($$ select public.decide_complaint(tests.id('c2'), 'none') $$, 'closing one is daily work');

select tests.login_admin();
select lives_ok(
  $$ select public.decide_driver(tests.id('driver_new'), 'pending', 'approved') $$, 'with a new code a driver can be approved'
);

-- Activity log -----------------------------------------------------------------------------------

select tests.login_admin();
select results_eq(
  $$ select previous ->> 'status', current ->> 'status' from public.admin_activity
     where record_type = 'suppliers' and record_key = tests.id('driver_new')::text $$,
  $$ values ('pending', 'approved') $$,
  'the log shows who was approved'
);
select is(
  (select actor_id from public.admin_activity where record_type = 'complaints' and record_key = tests.id('c2')::text and action = 'update'),
  tests.id('admin'), 'and who closed a complaint'
);
select throws_ok(sql, '42501', null, what) from (values
  ($$ delete from public.admin_activity $$, 'an admin cannot delete the log'),
  ($$ update public.admin_activity set action = 'x' $$, 'or change it'),
  ($$ insert into public.admin_activity (action, record_type, record_key) values ('x', 'x', 'x') $$, 'or add to it')
) as attempts (sql, what);
select tests.login_server();
select throws_ok($$ delete from public.admin_activity $$, '42501', null, 'server code cannot either');
select tests.logout();
select is(
  (select count(*) from public.admin_activity where record_type = 'admins'), 1::bigint,
  'a change of the admin list is in the log'
);
select tests.login('customer_a');
select tests.rows($$ update public.profiles set full_name = 'A' where id = tests.id('customer_a') $$);
select is_empty($$ select 1 from public.admin_activity $$, 'other people cannot read the log');
select tests.logout();
select is_empty(
  $$ select 1 from public.admin_activity where actor_id = tests.id('customer_a') $$, 'and what they do is not in it'
);

-- Lists and numbers ------------------------------------------------------------------------------

select tests.login_admin();
select is(tests.found(search), found, format('searching for "%s" finds %s bookings', search, found))
from (values
  ('customer b', 2::bigint), ('911000000002', 2), ('+91 1000 000002', 2), ('a_done PICKUP', 1), ('%', 0), ('_', 5),
  ('nobody', 0), ('', 5)
) as searches (search, found);
select is(
  (select array_agg(id) from public.admin_bookings(
    search => (select booking_number::text from public.bookings where id = tests.id('b_assigned'))
  )),
  array[tests.id('b_assigned')], 'a booking number finds that booking'
);
select results_eq(
  $$ select id from public.admin_bookings(statuses => array['assigned']::public.booking_status[]) order by id $$,
  $$ select id from public.bookings where status = 'assigned' order by id $$, 'the list can show one status'
);
select results_eq(
  $$ select customer_name, supplier_name, driver_name, vehicle_registration, received
     from public.admin_bookings() where id = tests.id('b_assigned') $$,
  $$ values ('Customer B', 'Driver Two', 'Driver Two', 'TS01AA0002', 0::numeric) $$,
  'each line has everything needed'
);
select is(
  (select count(*) from public.admin_bookings(size => 2)), 2::bigint, 'the list comes in parts'
);
select results_eq(
  $$ select d ->> 'total', d -> 'statuses' ->> 'assigned', d -> 'statuses' ->> 'cancelled', d ->> 'posted_today',
       d ->> 'customers', d ->> 'drivers', d ->> 'applications', d ->> 'complaints', d ->> 'paid', d ->> 'fees',
       jsonb_array_length(d -> 'months')
     from public.admin_dashboard() as d $$,
  -- Customers: A, B and the blocked one. The approved applicant is a driver now.
  $$ values ('5', '2', '1', '5', '3', '3', '0', '1', '3000.00', '40.00', 5) $$,
  'the dashboard counts right'
);

select * from finish();
rollback;
