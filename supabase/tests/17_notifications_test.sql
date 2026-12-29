-- Which event notifies whom, once each, and the queue for sending them to phones.
begin;
\ir fixtures.psql
select no_plan();

-- What each person got since the last look, as "person: text". Assignments notify at the end of a transaction.
create function tests.news() returns setof text
language plpgsql as $$
begin
  set constraints all immediate;
  set constraints all deferred;
  return query
    with gone as (delete from public.notifications returning *)
    select people.name || ': ' || g.body
    from gone g
    join unnest(array['customer_a', 'customer_b', 'supplier_one', 'supplier_two', 'supplier_new', 'driver_one',
      'driver_two', 'admin']) as people (name) on tests.id(people.name) = g.recipient_id;
end;
$$;
select tests.logout();
set constraints all immediate;
set constraints all deferred;
delete from public.notifications;

-- A booking from start to end ------------------------------------------------------------------------------

select tests.login('customer_a');
insert into public.bookings (trip_type, vehicle_type_id, pickup_address, drop_address, pickup_at, request_id)
values ('one_way', 'sedan', 'From', 'To', now() + interval '10 hours', tests.id('new'));
select tests.logout();
create function tests.new_booking() returns uuid
language sql stable security definer as $$ select id from public.bookings where request_id = tests.id('new') $$;
grant execute on function tests.new_booking() to authenticated;

select bag_eq('select tests.news()', $$ values
  ('customer_a: We received your booking. We will confirm it soon.'),
  ('admin: Booking ' || (select booking_number from public.bookings where request_id = tests.id('new')) || ' waits for confirmation.')
$$, 'a new booking: the customer and the admins');

select tests.login_admin();
select public.confirm_booking(tests.new_booking(), 1000);
select tests.logout();
select bag_eq('select tests.news()',
  $$ values ('customer_a: Your booking is confirmed. Open the app to see the fare.') $$, 'confirmed: the customer');

select tests.login_admin();
select public.set_fare(tests.new_booking(), 1200, 1000);
select tests.logout();
select bag_eq('select tests.news()',
  $$ values ('customer_a: The fare has changed. Open the app to see it.') $$, 'another fare: the customer');

select tests.login_admin();
select public.assign_booking(tests.new_booking(), tests.id('supplier_one'));
select tests.logout();
select bag_eq('select tests.news()', $$ values
  ('customer_a: Your booking is assigned. The driver follows soon.'),
  ('supplier_one: A new booking is assigned to you.') $$, 'assigned: the customer and the supplier');

select tests.login('supplier_one');
select public.set_trip_crew(tests.new_booking(), tests.id('drv_one'), tests.id('car_one'));
select tests.logout();
select bag_eq('select tests.news()', $$ values
  ('customer_a: A driver is assigned to your booking.'),
  ('driver_one: A new trip is assigned to you. Open the app to accept it.'),
  ('supplier_one: The driver of this booking has changed.') $$, 'a driver: everyone on the booking');

select tests.login_admin();
update public.bookings set pickup_address = 'Other place' where id = tests.new_booking();
select tests.logout();
select bag_eq('select tests.news()', $$ values
  ('customer_a: The trip details have changed. Open the app to see them.'),
  ('driver_one: The trip details have changed.'),
  ('supplier_one: The trip details have changed.') $$, 'another place: everyone on the booking');

select tests.login('driver_one');
select public.advance_trip(tests.new_booking(), 'accepted');
select tests.logout();
select bag_eq('select tests.news()', $$ values
  ('customer_a: Your driver has accepted the trip.'), ('supplier_one: The driver has accepted the trip.') $$, 'accepted');
select tests.login('driver_one');
select public.advance_trip(tests.new_booking(), 'accepted');
select tests.logout();
select is_empty('select tests.news()', 'the same step again notifies nobody');
select tests.login('driver_one');
select public.advance_trip(tests.new_booking(), 'arriving');
select tests.logout();
select bag_eq('select tests.news()', $$ values ('customer_a: Your driver is on the way to the pickup.') $$, 'arriving');
select tests.login('driver_one');
select public.advance_trip(tests.new_booking(), 'arrived');
select tests.logout();
select bag_eq('select tests.news()', $$ values ('customer_a: Your driver has arrived at the pickup.') $$, 'arrived');
select tests.login('driver_one');
select public.start_trip(tests.new_booking());
select tests.logout();
select bag_eq('select tests.news()', $$ values ('customer_a: Your trip has started.') $$, 'started');
select tests.login('driver_one');
select public.complete_trip(tests.new_booking());
select tests.logout();
select bag_eq('select tests.news()', $$ values ('customer_a: Your trip is completed. Thank you.') $$, 'completed');

-- Reassigning and cancelling ------------------------------------------------------------------------------------

select tests.login_admin();
select public.assign_booking(tests.id('a_assigned'), tests.id('supplier_two'), tests.id('drv_two'), tests.id('car_two'));
select tests.logout();
select bag_eq('select tests.news()', $$ values
  ('supplier_one: This booking is no longer assigned to you.'),
  ('driver_one: This trip is no longer assigned to you.'),
  ('supplier_two: A new booking is assigned to you.'),
  ('driver_two: A new trip is assigned to you. Open the app to accept it.'),
  ('customer_a: A driver is assigned to your booking.') $$, 'moved: the old and the new side');
select tests.login('customer_a');
select public.cancel_booking(tests.id('a_assigned'), 'My mother is ill');
select tests.logout();
select bag_eq('select tests.news()', $$ values
  ('customer_a: This booking is cancelled.'), ('supplier_two: This booking is cancelled.'),
  ('driver_two: This booking is cancelled.'),
  ('admin: Booking ' || (select booking_number from public.bookings where id = tests.id('a_assigned')) || ' is cancelled.')
$$, 'cancelled: everyone, without the reason');

-- Suppliers ------------------------------------------------------------------------------------------------------------

select tests.login('customer_b');
insert into public.suppliers (business_name, city) values ('B Cabs', 'Agra');
select tests.logout();
select bag_eq('select tests.news()', $$ values ('admin: Someone wants to become a supplier.') $$, 'an application');
select tests.login_admin();
update public.suppliers set status = 'approved' where id = tests.id('customer_b');
select tests.logout();
select bag_eq('select tests.news()',
  $$ values ('customer_b: Your supplier application is approved.') $$, 'and the decision');

-- Chat -------------------------------------------------------------------------------------------------------------------

select tests.login('customer_a');
insert into public.messages (conversation_id, body) values (tests.id('support_a'), 'One'), (tests.id('support_a'), 'Two');
select tests.logout();
select is(
  (select count(*) from public.notifications where recipient_id = tests.id('admin')), 1::bigint,
  'several messages in one chat notify once'
);
select is((select count(*) from public.notifications where body ~ 'One|Two'), 0::bigint, 'without the text');
select tests.login_admin();
select public.mark_chat_read(tests.id('support_a'));
select tests.logout();
select is(
  (select count(*) from public.notifications where recipient_id = tests.id('admin') and read_at is null), 0::bigint,
  'reading the chat clears the notification'
);
delete from public.notifications;
select tests.login_admin();
insert into public.messages (conversation_id, body) values (tests.id('support_a'), 'Answer');
select tests.logout();
select bag_eq('select tests.news()',
  $$ values ('customer_a: You have a new chat message.') $$, 'an answer goes to the person only');

-- Alerts ---------------------------------------------------------------------------------------------------------------------

update public.bookings set pickup_at = now() + interval '90 minutes' where id = tests.id('b_confirmed');
select tests.logout();
delete from public.notifications;
select private.alert_admins();
select private.alert_admins();
select bag_eq('select tests.news()', $$ values
  ('admin: Booking ' || (select booking_number from public.bookings where id = tests.id('b_confirmed')) || ' starts soon and has no driver.')
$$, 'a booking without a driver close to the pickup alerts the admins once');

-- The queue ------------------------------------------------------------------------------------------------------------------------

delete from private.push_jobs;
create function tests.note(p_person text, p_kind text, p_key text) returns void
language sql security definer as $$
  select private.notify(tests.id(p_person), p_kind, 'T', 'B', p_key);
$$;
select tests.note('customer_a', 'booking', 'k1');
select tests.note('customer_a', 'booking', 'k1');
select is((select count(*) from private.push_jobs), 1::bigint, 'the same event is queued once');
insert into public.push_tokens (token, profile_id, platform) values ('test-token-second', tests.id('customer_a'), 'ios');
select tests.note('customer_a', 'booking', 'k2');
select is((select count(*) from private.push_jobs), 3::bigint, 'with two phones, for each of them');

select tests.login('customer_a');
insert into public.notification_settings (chat, bookings) values (false, true);
select throws_ok(
  $$ insert into public.notification_settings (profile_id) values (tests.id('customer_b')) $$,
  '42501', null, 'nobody changes the settings of others'
);
select throws_ok($$ select * from public.take_push_jobs() $$, '42501', null, 'the app cannot take the queue');
select throws_ok($$ select public.forget_push_token('test-token-customer-b') $$, '42501', null, 'or remove a phone');
select tests.logout();
select tests.note('customer_a', 'chat', 'k3');
select is((select count(*) from private.push_jobs), 3::bigint, 'switched off, chat is not sent to the phone');
select is(
  (select count(*) from public.notifications where event_key = 'k3'), 1::bigint, 'but stays in the list of the app'
);

select tests.login_server();
create temporary table taken as select * from public.take_push_jobs(2);
select is((select count(*) from taken), 2::bigint, 'the server takes as many as it wants');
select is((select count(*) from public.take_push_jobs()), 1::bigint, 'the next one gets only the rest');
select is((select count(*) from public.take_push_jobs()), 0::bigint, 'nothing is taken twice');
select public.finish_push_job((select min(id) from taken), ticket => 'ticket-1');
select public.finish_push_job((select max(id) from taken), retry => true);
select is((select count(*) from public.take_push_jobs()), 1::bigint, 'a failed one is tried again');
select public.finish_push_job((select max(id) from taken), retry => true);
select is((select count(*) from public.take_push_jobs()), 1::bigint, 'and once more');
select public.finish_push_job((select max(id) from taken), retry => true);
select is((select count(*) from public.take_push_jobs()), 0::bigint, 'but not forever');
select is((select count(*) from public.push_tickets_to_check()), 0::bigint, 'arrival is not asked at once');
select tests.logout();
update private.push_jobs set changed_at = now() - interval '20 minutes';
select tests.login_server();
select is((select ticket from public.push_tickets_to_check()), 'ticket-1', 'but after some minutes');
select is((select count(*) from public.push_tickets_to_check()), 0::bigint, 'once');

-- Someone else signs in on the phone before the message goes out.
select tests.logout();
select tests.note('customer_a', 'booking', 'k4');
select tests.login('customer_b');
select public.register_push_token('test-token-customer-a', 'android');
select tests.login_server();
select is(
  (select array_agg(token) from public.take_push_jobs()), array['test-token-second'],
  'the next person on the same phone does not get the messages of the one before'
);
select public.forget_push_token('test-token-second');
select tests.logout();
select is(
  (select count(*) from private.push_jobs where token = 'test-token-second'), 0::bigint,
  'removing an invalid phone removes its jobs'
);

select * from finish();
rollback;
