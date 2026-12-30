-- Every table, every kind of person who should be kept out, every way of getting in.
--
-- The target is always customer A, driver one and what belongs to them. Each outsider tries to read
-- those records, change every single column, delete them, empty the table and add forged ones. They
-- also try every action on customer A's bookings.
begin;
\ir fixtures.psql
select no_plan();

create temporary table outsiders (person text, aal text, about text);
insert into outsiders values
  ('visitor', null, 'a signed-out visitor'),
  ('nobody', 'aal2', 'a sign-in without a profile'),
  ('customer_blocked', 'aal1', 'a blocked customer'),
  ('customer_b', 'aal1', 'customer B'),
  ('driver_new', 'aal1', 'a driver who is not approved yet'),
  ('driver_two', 'aal1', 'another driver'),
  ('admin', 'aal1', 'an admin who skipped the second step');

-- The records to protect in each table.
create temporary table targets (table_name text primary key, records text);
insert into targets values
  ('public.profiles', $$id = tests.id('customer_a')$$),
  ('public.customers', $$id = tests.id('customer_a')$$),
  ('public.suppliers', $$id = tests.id('driver_one')$$),
  ('public.vehicle_types', 'true'),
  ('public.drivers', $$supplier_id = tests.id('driver_one')$$),
  ('public.vehicles', $$supplier_id = tests.id('driver_one')$$),
  ('public.bookings', $$customer_id = tests.id('customer_a')$$),
  ('public.booking_assignments', $$booking_id in (tests.id('a_assigned'), tests.id('a_done'))$$),
  ('public.booking_status_history', $$booking_id in (tests.id('a_pending'), tests.id('a_assigned'), tests.id('a_done'))$$),
  ('public.payments', $$booking_id = tests.id('a_done')$$),
  ('public.booking_offers', $$driver_id = tests.id('drv_one')$$),
  ('public.complaints', $$booking_id = tests.id('a_done')$$),
  ('public.notifications', $$recipient_id in (tests.id('customer_a'), tests.id('driver_one'))$$),
  ('public.push_tokens', $$profile_id = tests.id('customer_a')$$),
  ('public.admin_activity', 'true'),
  ('public.trip_locations', $$booking_id = tests.id('a_on_trip')$$),
  ('public.conversation_reads', $$conversation_id = tests.id('chat_a')$$),
  ('public.notification_settings', $$profile_id = tests.id('customer_a')$$),
  ('public.conversations', $$id in (tests.id('chat_a'), tests.id('support_a'))$$),
  ('public.messages', $$id in (tests.id('msg_a'), tests.id('msg_support_a'))$$);
insert into targets
select 'private.' || relname, 'true' from pg_class
where relnamespace = 'private'::regnamespace and relkind in ('r', 'p');

select bag_eq(
  $$
    select relnamespace::regnamespace || '.' || relname from pg_class
    where relnamespace in ('public'::regnamespace, 'private'::regnamespace) and relkind in ('r', 'p', 'v', 'm')
  $$,
  'select table_name from targets',
  'every table is covered here, including any added later'
);

create temporary table forgeries (table_name text, record text);
insert into forgeries
select table_name, 'default values' from targets where table_name like 'private.%'
union all values
  ('public.profiles', $$(id, phone) values (gen_random_uuid(), '+911000000077')$$),
  ('public.customers', $$(id) values (tests.id('customer_a'))$$),
  ('public.suppliers', $$(id, business_name, city) values (tests.id('customer_a'), 'Forged', 'Agra')$$),
  ('public.suppliers', $$(business_name, city, status) values ('Forged', 'Agra', 'approved')$$),
  ('public.vehicle_types', $$(id, name) values ('forged', 'Forged')$$),
  ('public.drivers', $$(supplier_id, full_name, phone) values (tests.id('driver_one'), 'Forged', '+911000000055')$$),
  ('public.vehicles', $$(supplier_id, vehicle_type_id, registration_number) values (tests.id('driver_one'), 'sedan', 'TS01AA0055')$$),
  ('public.bookings', $$(customer_id, trip_type, vehicle_type_id, pickup_address, drop_address, pickup_at)
    values (tests.id('customer_a'), 'one_way', 'sedan', 'From', 'To', now() + interval '1 day')$$),
  ('public.booking_assignments', $$(booking_id, supplier_id) values (tests.id('a_pending'), tests.id('driver_two'))$$),
  ('public.booking_status_history', $$(booking_id, status) values (tests.id('a_pending'), 'completed')$$),
  ('public.payments', $$(booking_id, amount, method) values (tests.id('a_assigned'), 3000, 'cash')$$),
  ('public.booking_offers', $$(booking_id, driver_id, vehicle_id, price)
    values (tests.id('a_pending'), tests.id('drv_two'), tests.id('car_two'), 1)$$),
  ('public.complaints', $$(booking_id, reporter_id, against_id, reason)
    values (tests.id('a_done'), tests.id('customer_a'), tests.id('driver_one'), 'late')$$),
  ('public.notifications', $$(recipient_id, title, body) values (tests.id('customer_a'), 'Forged', 'Forged')$$),
  ('public.push_tokens', $$(token, profile_id, platform) values ('test-token-forged', tests.id('customer_a'), 'android')$$),
  ('public.admin_activity', $$(action, record_type, record_key) values ('forged', 'forged', 'forged')$$),
  ('public.trip_locations', $$(booking_id, driver_id, latitude, longitude, recorded_at)
    values (tests.id('a_assigned'), tests.id('drv_one'), 1, 1, now())$$),
  ('public.conversation_reads', $$(conversation_id, profile_id) values (tests.id('support_a'), tests.id('customer_a'))$$),
  ('public.notification_settings', $$(profile_id, chat) values (tests.id('driver_one'), false)$$),
  ('public.conversations', $$(kind, booking_id, driver_id)
    values ('customer_driver', tests.id('a_done'), tests.id('drv_one'))$$),
  ('public.conversations', $$(kind, support_user_id) values ('support', tests.id('customer_a'))$$),
  ('public.messages', $$(conversation_id, body) values (tests.id('chat_a'), 'Forged')$$),
  ('public.messages', $$(conversation_id, body) values (tests.id('support_a'), 'Forged')$$),
  ('public.messages', $$(conversation_id, sender_id, body) values (tests.id('support_b'), tests.id('customer_a'), 'Forged')$$);

-- A trip of customer A that is in progress, one that waits for the payment, and a complaint.
select tests.add_booking('a_on_trip', 'customer_a', 4);
select tests.choose('a_on_trip', 'driver_one', 1000);
select tests.arrive('a_on_trip');
select tests.login('driver_one');
select public.start_trip(tests.id('a_on_trip'));
select tests.logout();
update private.settings set test_payments = true;
insert into public.complaints (id, booking_id, reporter_id, against_id, reason)
values (tests.id('complaint'), tests.id('a_done'), tests.id('customer_a'), tests.id('driver_one'), 'late');
insert into public.trip_locations (booking_id, driver_id, latitude, longitude, recorded_at)
values (tests.id('a_on_trip'), tests.id('drv_one'), 27.18, 78.01, now());
insert into public.conversation_reads (conversation_id, profile_id)
values (tests.id('chat_a'), tests.id('customer_a'));
insert into public.notification_settings (profile_id) values (tests.id('customer_a'));

create temporary table attempts (target text, attempt text, sql text);
insert into attempts
select table_name, 'read', format('select * from %s where %s', table_name, records) from targets
union all
select table_name, 'change ' || attname, format('update %s set %2$I = %2$I where %s', table_name, attname, records)
from targets join pg_attribute on attrelid = table_name::regclass
where attnum > 0 and not attisdropped and attidentity = '' and attgenerated = ''
union all
select table_name, 'delete', format('delete from %s where %s', table_name, records) from targets
union all
select table_name, 'empty', format('truncate %s', table_name) from targets
union all
select table_name, 'add', format('insert into %s %s', table_name, record) from forgeries
union all
select 'actions', attempt, sql from (values
  ('choose a driver', $$select public.choose_offer((select id from public.booking_offers where booking_id = tests.id('a_assigned')), 4000)$$),
  ('see the offers', $$select * from public.booking_offers(tests.id('a_pending'))$$),
  ('give the trip back', $$select public.give_back_trip(tests.id('a_assigned'), 'x')$$),
  ('pay', $$select public.pay_test(tests.id('a_on_trip'))$$),
  ('report a payment', $$select public.record_online_payment(tests.id('a_on_trip'), 1000, 'pay_x')$$),
  ('complain', $$select public.report_problem(tests.id('a_assigned'), 'late')$$),
  ('see complaints', $$select * from public.admin_complaints()$$),
  ('decide a complaint', $$select public.decide_complaint(tests.id('complaint'), 'none')$$),
  ('see all drivers', $$select * from public.admin_drivers()$$),
  ('approve a driver', $$select public.decide_driver(tests.id('driver_new'), 'pending', 'approved')$$),
  ('start', $$select public.start_trip(tests.id('a_assigned'))$$),
  ('end the trip', $$select public.end_trip(tests.id('a_on_trip'))$$),
  ('cancel a pending booking', $$select public.cancel_booking(tests.id('a_pending'))$$),
  ('cancel an assigned booking', $$select public.cancel_booking(tests.id('a_assigned'))$$),
  ('read phone numbers', $$select * from public.trip_details(tests.id('a_assigned'))$$),
  ('move the trip along', $$select public.advance_trip(tests.id('a_assigned'), 'accepted')$$),
  ('see the steps', $$select * from public.trip_progress(tests.id('a_assigned'))$$),
  ('list all bookings', $$select * from public.admin_bookings()$$),
  ('see the admin numbers', $$select public.admin_dashboard()$$),
  ('see a report', $$select public.admin_report(current_date, current_date)$$),
  ('export bookings', $$select * from public.export_bookings(current_date, current_date)$$),
  ('open the chat with the driver', $$select public.open_chat('customer_driver', tests.id('a_assigned'))$$),
  ('open someone else''s support chat', $$select public.open_chat('support', person_id => tests.id('customer_a'))$$),
  ('mark a chat as read', $$select public.mark_chat_read(tests.id('chat_a'))$$),
  ('see a chat', $$select * from public.my_chats(conversation_id => tests.id('chat_a'))$$)
) as actions (attempt, sql);

-- Runs one attempt and undoes it. Says whether it got through.
create function tests.gets_through(p_sql text) returns boolean
language plpgsql as $$
declare
  v_rows bigint;
begin
  execute p_sql;
  get diagnostics v_rows = row_count;
  raise exception using errcode = 'UNDO0', message = v_rows;
exception
  when insufficient_privilege or sqlstate 'PT404' then return false;
  -- No refusal, but nothing found either. Emptying a table never reports a number of rows.
  when sqlstate 'UNDO0' then return sqlerrm <> '0' or p_sql like 'truncate%';
  -- Any other error comes after the permission check, so the attempt got past it.
  when others then return true;
end;
$$;
grant execute on function tests.gets_through(text) to anon, authenticated;

-- Everything a person got through with.
create function tests.breaches(p_target text, p_person text, p_aal text) returns text
language plpgsql as $$
declare
  v_attempts pg_temp.attempts[] := array(
    select a from pg_temp.attempts a where target = p_target order by attempt collate "C"
  );
  v_attempt pg_temp.attempts;
  v_through text[] := '{}';
begin
  if p_person = 'visitor' then
    perform tests.login_signed_out_visitor();
  else
    perform tests.login(p_person, p_aal);
  end if;
  foreach v_attempt in array v_attempts loop
    if tests.gets_through(v_attempt.sql) then
      v_through := v_through || v_attempt.attempt;
    end if;
  end loop;
  perform tests.logout();
  return array_to_string(v_through, ', ');
end;
$$;

-- The outsiders ---------------------------------------------------------------------------------------

select is(
  tests.breaches(target, person, aal),
  -- The list of vehicle types is meant to be read by everyone who is signed in.
  case when target = 'public.vehicle_types' and person <> 'visitor' then 'read' else '' end,
  format('%s: closed to %s', target, about)
)
from (select distinct target from attempts) t
cross join outsiders
order by target, person;

-- The same attempts by the right people. If these were refused too, the checks above would prove nothing. ----

create function tests.readable_by(p_person text) returns setof text
language sql as $$
  select table_name from pg_temp.targets
  where 'read' = any (string_to_array(tests.breaches(table_name, p_person, 'aal1'), ', '));
$$;

select bag_eq(
  $$ select tests.readable_by('customer_a') $$,
  $$
    values ('public.profiles'), ('public.customers'), ('public.vehicle_types'), ('public.bookings'),
      ('public.booking_status_history'), ('public.payments'), ('public.complaints'), ('public.notifications'),
      ('public.push_tokens'), ('public.conversations'), ('public.messages'),
      ('public.trip_locations'), ('public.conversation_reads'), ('public.notification_settings')
  $$,
  'customer A can read their own records in these tables'
);
select bag_eq(
  $$ select tests.readable_by('driver_one') $$,
  $$
    values ('public.suppliers'), ('public.drivers'), ('public.vehicles'), ('public.vehicle_types'),
      ('public.bookings'), ('public.booking_assignments'), ('public.booking_status_history'),
      ('public.booking_offers'), ('public.notifications'), ('public.conversations'), ('public.messages'),
      ('public.conversation_reads')
  $$,
  'and driver one in these'
);
select is(tests.breaches('public.bookings', 'admin', 'aal2'), 'read', 'an admin only reads bookings');
select is(
  tests.breaches('actions', 'admin', 'aal2'),
  'approve a driver, cancel a pending booking, cancel an assigned booking, decide a complaint, '
    'export bookings, list all bookings, move the trip along, open someone else''s support chat, '
    'read phone numbers, see a report, see all drivers, see complaints, see the admin numbers, see the steps, start',
  'an admin who passed the second step can do all of these actions'
);
select is(
  tests.breaches('actions', 'driver_one', 'aal1'),
  'complain, end the trip, give the trip back, mark a chat as read, move the trip along, open the chat with the driver, '
    'read phone numbers, see a chat, see the steps, start',
  'the driver of the trips can do these'
);

select * from finish();
rollback;
