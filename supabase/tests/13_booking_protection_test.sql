-- The same booking only once, at most 5 open bookings, a reason for cancelling, and expiry after the pickup time.
-- Requests at the same moment need more than one connection: supabase/local-test/booking-protection.mjs and
-- supabase/test-project/app-login.mjs test them.
begin;
\ir fixtures.psql
select no_plan();

-- Books as the signed-in person. Answers "saved", or the code of the refusal.
create function tests.book(p_request text default null, p_customer text default null, p_pickup text default '1 day')
returns text
language plpgsql as $$
begin
  insert into public.bookings (
    customer_id, request_id, trip_type, vehicle_type_id, pickup_address, drop_address, pickup_at
  )
  values (
    coalesce(tests.id(p_customer), auth.uid()), coalesce(tests.id(p_request), gen_random_uuid()),
    'one_way', 'sedan', 'Agra', 'Jaipur', now() + p_pickup::interval
  );
  return 'saved';
exception when others then
  return sqlstate;
end;
$$;
create function tests.number_of(p_customer text) returns bigint
language sql as $$ select count(*) from public.bookings where customer_id = tests.id(p_customer) $$;
grant execute on all functions in schema tests to authenticated;

-- The same booking only once ---------------------------------------------------------------------

select tests.login('customer_b');
select is(tests.book('form 1'), 'saved', 'a booking with a request id is saved');
select is(tests.book('form 1'), '23505', 'the same request again is refused');
select is(tests.book('form 2'), 'saved', 'an equal booking with another request id is a second one');
select tests.login('customer_a');
select is(tests.book('form 1'), 'saved', 'the request ids of two customers do not disturb each other');
select throws_ok(
  $$ update public.bookings set request_id = gen_random_uuid() $$,
  '42501', null, 'a customer cannot change a request id'
);
select tests.login_admin();
select throws_ok(
  $$ update public.bookings set request_id = gen_random_uuid() $$,
  '42501', null, 'not even an admin can change a request id'
);
select tests.logout();
select is(tests.number_of('customer_b'), 4::bigint, 'customer B has 2 old and 2 new bookings');

-- At most 5 open bookings --------------------------------------------------------------------------

select tests.login('customer_b');
select is(tests.book('form 3'), 'saved', 'the fifth open booking is saved');
select is(tests.book('form 4'), 'PT409', 'the sixth is refused');
select is(tests.book('form 3'), '23505', 'a retry of the fifth is recognised, and not refused as too many');
select is(tests.book(null, 'customer_a'), '42501', 'booking for someone else is refused by the access rules');
select tests.login('customer_a');
select is(
  tests.book(null, 'customer_b'), '42501',
  'and does not tell that the other customer has reached the limit'
);

select tests.login_admin();
select is(tests.book(null, 'customer_b'), 'saved', 'an admin is not limited');
select tests.login('customer_b');
select is(tests.book(), 'PT409', 'customer B is still over the limit then');

select tests.logout();

-- customer B: b_confirmed, b_assigned, form 1, form 2, form 3 and the one of the admin are open.
create function tests.frees_a_place(p_change text) returns text
language plpgsql as $$
declare
  v_answer text;
begin
  perform tests.logout();
  execute p_change;
  perform tests.login('customer_b');
  v_answer := tests.book();
  raise exception using errcode = 'UNDO0', message = v_answer;
exception when sqlstate 'UNDO0' then
  perform tests.logout();
  return sqlerrm;
end;
$$;
delete from public.booking_status_history h using public.bookings b
where b.id = h.booking_id and b.customer_id = tests.id('customer_b') and b.request_id = tests.id('form 1');
delete from public.bookings where customer_id = tests.id('customer_b') and request_id = tests.id('form 1');
select is(tests.frees_a_place('select 1'), 'PT409', 'with exactly 5 open bookings there is no place');
select is(
  tests.frees_a_place($$ update public.bookings set status = 'cancelled' where request_id = tests.id('form 2') $$),
  'saved', 'a cancelled booking does not count'
);
select is(
  tests.frees_a_place($$ update public.bookings set status = 'expired' where request_id = tests.id('form 2') $$),
  'saved', 'an expired booking does not count'
);
select is(
  tests.frees_a_place($$ update public.bookings set pickup_at = now() where request_id = tests.id('form 2') $$),
  'saved', 'a pending booking after its pickup time does not count, even before it is marked as expired'
);
select is(
  tests.frees_a_place($$
    update public.bookings set status = 'on_trip' where id = tests.id('b_assigned');
    update public.bookings set status = 'completed' where id = tests.id('b_assigned')
  $$),
  'saved', 'a completed booking does not count'
);
select is(
  tests.frees_a_place($$ update public.bookings set status = 'on_trip' where id = tests.id('b_assigned') $$),
  'PT409', 'a booking on trip counts'
);
select is(
  tests.frees_a_place($$ update public.bookings set pickup_at = now() where id = tests.id('b_confirmed') $$),
  'PT409', 'a confirmed booking counts also after its pickup time'
);

-- customer A: a_pending, a_assigned and form 1 are open.
select tests.login('customer_a');
select throws_ok(
  $$ insert into public.bookings (trip_type, vehicle_type_id, pickup_address, drop_address, pickup_at)
     select 'one_way', 'sedan', 'Agra', 'Jaipur', now() + interval '1 day' from generate_series(1, 3) $$,
  'PT409', null, 'several bookings in one request are counted one by one'
);
select tests.logout();
select is(tests.number_of('customer_a'), 4::bigint, 'and none of them is saved');
select tests.login_server();
select lives_ok(
  $$ insert into public.bookings (customer_id, trip_type, vehicle_type_id, pickup_address, drop_address, pickup_at)
     select tests.id('customer_a'), 'one_way', 'sedan', 'Agra', 'Jaipur', now() + interval '1 day'
     from generate_series(1, 6) $$,
  'server code is not limited'
);
select tests.login('customer_blocked');
select is(tests.book(), '42501', 'a blocked customer is refused by the access rules');

-- A reason for cancelling ----------------------------------------------------------------------------

select tests.login('customer_a');
select throws_ok(
  format('select public.cancel_booking(tests.id(%L), %L)', 'a_pending', reason),
  'PT400', null, format('a customer cannot cancel %s', what)
)
from (
  values ('without a reason', null), ('with an empty reason', ''), ('with only spaces', '   '),
    ('with only a tab', e'\t'), ('with only line breaks', e' \r\n '), ('with only a fixed space', e'\u00A0'),
    ('with only invisible characters', e'\u200B\u200D\uFEFF')
) r (what, reason);
select throws_ok(
  $$ select public.cancel_booking(tests.id('a_pending'), repeat('x', 501)) $$,
  '23514', null, 'the reason has 500 characters at most'
);
select throws_ok(
  $$ select public.cancel_booking(tests.id('b_confirmed')) $$,
  'PT404', null, 'without a reason, the booking of someone else still does not seem to exist'
);
select is(tests.booking_status('a_pending'), 'pending', 'the booking is unchanged after that');
select lives_ok($$ select public.cancel_booking(tests.id('a_pending'), 'Plans changed') $$, 'it works with a reason');
select tests.login('customer_b');
select lives_ok($$ select public.cancel_booking(tests.id('b_assigned'), e'\n योजना बदली ') $$, 'also in Hindi');
select tests.login('customer_a');
select throws_ok(
  $$ select public.cancel_booking(tests.id('a_pending'), 'Again') $$,
  'PT404', null, 'a cancelled booking cannot be cancelled again'
);
select tests.login_admin();
select lives_ok($$ select public.cancel_booking(tests.id('b_confirmed')) $$, 'an admin may still leave it out');
select is(tests.booking_status('b_confirmed'), 'cancelled', 'and the booking is cancelled');
select tests.logout();

-- Expiry ---------------------------------------------------------------------------------------------

-- A booking in every status, whose pickup time has passed, and two pending ones around this moment.
alter table public.bookings disable trigger user;
insert into public.bookings (
  id, customer_id, trip_type, vehicle_type_id, pickup_address, drop_address, pickup_at, status, fare_amount
)
select tests.id('old ' || s), tests.id('customer_a'), 'one_way', 'sedan', 'From', 'To', now() - interval '1 day', s, 100
from unnest(enum_range(null::public.booking_status)) s;
insert into public.bookings (
  id, customer_id, trip_type, vehicle_type_id, pickup_address, drop_address, pickup_at
)
values
  (tests.id('now'), tests.id('customer_a'), 'one_way', 'sedan', 'From', 'To', now()),
  (tests.id('in a minute'), tests.id('customer_a'), 'one_way', 'sedan', 'From', 'To', now() + interval '1 minute');
alter table public.bookings enable trigger user;
create temporary table before as select * from public.bookings;

select is(private.expire_bookings(), 2, 'the two pending bookings whose pickup time has passed expire');
select is(tests.booking_status('old pending'), 'expired', 'the one from yesterday');
select is(tests.booking_status('now'), 'expired', 'the one whose pickup time is right now');
select is(tests.booking_status('in a minute'), 'pending', 'the one in a minute stays pending');
select is_empty(
  $$
    select id from (select * from public.bookings except select * from before) changed
    where id not in (tests.id('old pending'), tests.id('now'))
  $$,
  'confirmed, assigned, running, completed, cancelled and expired bookings are not touched'
);
select results_eq(
  $$ select status::text, note, changed_by from public.booking_status_history where booking_id = tests.id('now') $$,
  $$ values ('expired', 'Not confirmed before the pickup time', null::uuid) $$,
  'the history shows that the system did it'
);
select is(private.expire_bookings(), 0, 'running it again changes nothing');
select is(
  (select count(*) from public.booking_status_history where booking_id = tests.id('now')), 1::bigint,
  'and adds nothing to the history'
);
select tests.login_admin();
select throws_ok(
  $$ select public.confirm_booking(tests.id('now'), 100) $$,
  'PT404', null, 'an expired booking cannot be confirmed any more'
);
select tests.logout();

-- The same moment in every time zone: 31 December, midnight in India.
do $$
begin
  set local timezone = 'Asia/Kolkata';
  perform set_config('tests.india', extract(epoch from '2026-12-31 00:00'::timestamptz)::text, true);
  set local timezone = 'UTC';
  perform set_config('tests.utc', extract(epoch from '2026-12-30T18:30:00Z'::timestamptz)::text, true);
end;
$$;
select is(
  current_setting('tests.india')::numeric, current_setting('tests.utc')::numeric,
  'a pickup at midnight in India is one exact moment'
);
update public.bookings set pickup_at = now() where id = tests.id('in a minute');
set local timezone = 'America/New_York';
select is(private.expire_bookings(), 1, 'the time zone of the database makes no difference');
set local timezone = 'UTC';

select results_eq(
  $$ select expired from private.booking_expiry_runs order by id $$, $$ values (2), (0), (1) $$,
  'every run is noted with the number of bookings'
);
update private.booking_expiry_runs set ran_at = now() - interval '31 days';
select private.expire_bookings();
select is((select count(*) from private.booking_expiry_runs), 1::bigint, 'notes older than 30 days are removed');

-- Who can start it -------------------------------------------------------------------------------------

select is_empty(
  $$
    select r from unnest(array['anon', 'authenticated', 'service_role']) r
    where has_function_privilege(r, 'private.expire_bookings()', 'execute')
      or has_schema_privilege(r, 'cron', 'usage')
      or has_table_privilege(r, 'private.booking_expiry_runs', 'select, insert, update, delete')
  $$,
  'neither visitors, signed-in people nor server code can start the expiry, reach the scheduler or read the notes'
);
select is(
  (select array_agg(proacl::text) from pg_proc
   where oid in ('private.expire_bookings()'::regprocedure, 'private.limit_open_bookings()'::regprocedure)),
  array['{postgres=X/postgres}', '{postgres=X/postgres}'],
  'only the owner has a right on the two new functions, and PUBLIC has none'
);
select is(
  (select array[proacl::text, prosecdef::text, proconfig::text] from pg_proc
   where oid = 'private.cancel_booking(uuid,text)'::regprocedure),
  array['{postgres=X/postgres,authenticated=X/postgres}', 'true', '{"search_path=\"\""}'],
  'the rights of cancel_booking are the same as before'
);
select is_empty(
  $$ select jobname from cron.job
     where username <> 'postgres'
       or not has_function_privilege(username, 'private.expire_bookings()', 'execute') $$,
  'the scheduler runs as the owner, who can start the expiry'
);
-- The limit counts right only when each request sees what the ones before it have saved.
select is_empty(
  $$ select setconfig from pg_db_role_setting where setconfig::text ~ 'transaction_isolation' $$,
  'no role or database has another isolation level'
);
select is(current_setting('default_transaction_isolation'), 'read committed', 'requests are read committed');
select tests.login_admin();
select throws_ok($$ select private.expire_bookings() $$, '42501', null, 'not even an admin can start it');
select tests.logout();
select results_eq(
  $$ select jobname, schedule, command, active from cron.job order by jobname $$,
  $$ values
    ('alert-admins', '*/10 * * * *', 'select private.alert_admins()', true),
    ('clean-scheduler-log', '30 21 * * *',
      'delete from cron.job_run_details where end_time < now() - interval ''7 days''', true),
    ('expire-bookings', '*/5 * * * *', 'select private.expire_bookings()', true) $$,
  'the scheduler has exactly these jobs'
);

select * from finish();
rollback;
