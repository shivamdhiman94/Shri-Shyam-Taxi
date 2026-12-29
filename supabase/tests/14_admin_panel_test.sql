-- Admin sessions, sensitive changes, fares, payments, the activity log and the lists of the admin panel.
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
  ($$ update public.profiles set status = 'blocked' where id = tests.id('customer_b') $$, 'blocking needs a new code'),
  ($$ update public.suppliers set status = 'approved' where id = tests.id('supplier_new') $$, 'approving does too'),
  ($$ update public.payments set status = 'void' where id = tests.id('pay_a') $$, 'and taking back a payment'),
  ($$ select * from public.export_bookings(current_date, current_date) $$, 'and an export')
) as sensitive (sql, what);
select lives_ok($$ select public.confirm_booking(tests.id('a_pending'), 2000) $$, 'daily work does not');

select tests.login_admin();
select is(
  tests.rows($$ update public.suppliers set status = 'approved' where id = tests.id('supplier_new') $$),
  1::bigint, 'with a new code an application can be approved'
);
select tests.logout();
insert into public.suppliers (id, business_name, city) values (tests.id('admin'), 'Own Cabs', 'Agra');
select tests.login_admin();
select throws_ok(
  $$ update public.suppliers set status = 'approved' where id = tests.id('admin') $$,
  '42501', null, 'an admin cannot approve their own application'
);
select throws_ok(
  $$ update public.suppliers set status = 'rejected' where id = tests.id('admin') $$,
  '42501', null, 'nor decide about it in any other way'
);

-- Confirming and the fare ------------------------------------------------------------------------

select throws_ok(
  $$ select public.confirm_booking(tests.id('a_pending'), 9999) $$,
  'PT404', null, 'a booking cannot be confirmed twice'
);
select is((select fare_amount from public.bookings where id = tests.id('a_pending')), 2000::numeric, 'the first fare stays');
select lives_ok($$ select public.set_fare(tests.id('a_pending'), 2200, 2000) $$, 'the fare can change');
select throws_ok(
  $$ select public.set_fare(tests.id('a_pending'), 2300, 2000) $$,
  'PT409', null, 'but not when someone else changed it meanwhile'
);
select throws_ok(
  $$ select public.set_fare(tests.id('a_pending'), null, 2200) $$, 'PT400', null, 'an empty fare is refused'
);
select throws_ok(
  $$ select public.set_fare(tests.id('a_pending'), -5, 2200) $$, '23514', null, 'and a negative one'
);
select throws_ok(
  $$ select public.set_fare(tests.id('a_done'), 5000, 3000) $$,
  'PT404', null, 'the fare of a completed trip stays'
);
select throws_ok(
  $$ update public.bookings set fare_amount = 5000 where id = tests.id('a_done') $$,
  'PT409', null, 'also when it is changed directly'
);
select is(
  (select count(*) from public.booking_status_history where booking_id = tests.id('a_pending') and fare_amount = 2200),
  1::bigint, 'the history shows the new fare'
);

-- Payments ---------------------------------------------------------------------------------------

select throws_ok(
  $$ insert into public.payments (booking_id, amount, method) values (tests.id('a_assigned'), 3001, 'cash') $$,
  'PT409', null, 'more than what is left (4000 - 1000) is refused'
);
select lives_ok(
  $$ insert into public.payments (booking_id, amount, method, request_id)
     values (tests.id('a_assigned'), 1500, 'cash', tests.id('form')) $$,
  'cash can be recorded'
);
select throws_ok(
  $$ insert into public.payments (booking_id, amount, method, request_id)
     values (tests.id('a_assigned'), 1500, 'cash', tests.id('form')) $$,
  '23505', null, 'the same form is recorded only once'
);
select lives_ok(
  $$ insert into public.payments (booking_id, amount, method) values (tests.id('a_assigned'), 1500, 'cash') $$,
  'exactly the rest can be recorded'
);
select tests.login('customer_a');
select throws_ok(
  $$ insert into public.payments (booking_id, amount, method) values (tests.id('a_assigned'), 1, 'cash') $$,
  '42501', null, 'a customer cannot record one, and does not learn why'
);

-- Activity log -----------------------------------------------------------------------------------

select tests.login_admin();
select results_eq(
  $$ select actor_id, action, previous ->> 'fare_amount', current ->> 'fare_amount', changed
     from public.admin_activity
     where record_key = tests.id('a_pending')::text and 'fare_amount' = any (changed) and not 'status' = any (changed) $$,
  $$ values (tests.id('admin'), 'update', '2000.00', '2200.00', array['fare_amount']) $$,
  'the log shows who changed a fare, from what to what'
);
select results_eq(
  $$ select previous ->> 'status', current ->> 'status' from public.admin_activity
     where record_type = 'suppliers' and record_key = tests.id('supplier_new')::text $$,
  $$ values ('pending', 'approved') $$,
  'and who approved a supplier'
);
update public.drivers set phone = '+911000000088', full_name = 'New Name' where id = tests.id('drv_spare');
select results_eq(
  $$ select previous, current, changed from public.admin_activity where record_key = tests.id('drv_spare')::text $$,
  $$ values (null::jsonb, null::jsonb, array['full_name', 'phone']) $$,
  'names and phone numbers are not copied into it, only which details changed'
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
  $$ values ('Customer B', 'Supplier Two Cabs', 'Driver Two', 'TS01AA0002', 500::numeric) $$,
  'each line has everything needed'
);
select is(
  (select count(*) from public.admin_bookings(size => 2)), 2::bigint, 'the list comes in parts'
);
select results_eq(
  $$ select d ->> 'total', d -> 'statuses' ->> 'assigned', d -> 'statuses' ->> 'expired', d ->> 'posted_today',
       d ->> 'customers', d ->> 'suppliers', d ->> 'drivers', d ->> 'received', jsonb_array_length(d -> 'months')
     from public.admin_dashboard() as d $$,
  -- Customers: A, B and the blocked one. The approved applicant is a supplier now.
  $$ values ('5', '2', '0', '5', '3', '3', '3', '4500.00', 5) $$,
  'the dashboard counts right'
);

select * from finish();
rollback;
