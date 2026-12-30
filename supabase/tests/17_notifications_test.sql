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
    join unnest(array['customer_a', 'customer_b', 'driver_new', 'driver_one', 'driver_two', 'admin']) as people (name) on tests.id(people.name) = g.recipient_id;
end;
$$;
select tests.logout();
set constraints all immediate;
set constraints all deferred;
delete from public.notifications;

-- A booking from start to end ------------------------------------------------------------------------------

select tests.login('customer_a');
insert into public.bookings (trip_type, vehicle_type_id, pickup_address, drop_address, pickup_at, request_id)
values ('one_way', 'ertiga', 'From', 'To', now() + interval '10 hours', tests.id('new'));
select tests.logout();
create function tests.new_booking() returns uuid
language sql stable security definer as $$ select id from public.bookings where request_id = tests.id('new') $$;
grant execute on function tests.new_booking() to authenticated;

select bag_eq('select tests.news()', $$ values
  ('customer_a: Your booking is posted. Drivers will send you offers.'),
  ('driver_one: Someone needs a car like yours. Open the app to offer a price.'),
  ('driver_two: Someone needs a car like yours. Open the app to offer a price.')
$$, 'a new booking: the customer and every checked driver with such a car');

create function tests.offer_new(p_driver text, p_price numeric) returns void
language plpgsql as $$
begin
  perform tests.login(p_driver);
  perform public.make_offer(tests.new_booking(), p_price);
  perform tests.logout();
end;
$$;
select tests.offer_new('driver_one', 900);
select bag_eq('select tests.news()',
  $$ values ('customer_a: A driver sent you an offer. Open the app to see it.') $$, 'an offer: the customer');
select tests.offer_new('driver_one', 900);
select is_empty('select tests.news()', 'the same offer again notifies nobody');
select tests.offer_new('driver_one', 800);
select tests.offer_new('driver_two', 850);
select bag_eq('select tests.news()',
  $$ values ('customer_a: A driver sent you an offer. Open the app to see it.'),
    ('customer_a: A driver sent you an offer. Open the app to see it.') $$, 'another price, and another driver');

select tests.login('customer_a');
select public.choose_offer(o.id, o.price) from public.booking_offers(tests.new_booking()) o where o.driver_name = 'Driver One';
select tests.logout();
select bag_eq('select tests.news()', $$ values
  ('driver_one: The customer chose you. Open the app to see the trip.'),
  ('driver_two: This booking is no longer open for offers.')
$$, 'the choice: both drivers');

select tests.login('driver_one');
select public.advance_trip(tests.new_booking(), 'arriving');
select public.advance_trip(tests.new_booking(), 'arriving');
select tests.logout();
select bag_eq('select tests.news()', $$ values ('customer_a: Your driver is on the way to the pickup.') $$, 'arriving, once');
select tests.login('driver_one');
select public.advance_trip(tests.new_booking(), 'arrived');
select tests.logout();
select bag_eq('select tests.news()', $$ values ('customer_a: Your driver has arrived at the pickup.') $$, 'arrived');
select tests.login('driver_one');
select public.start_trip(tests.new_booking());
select tests.logout();
select bag_eq('select tests.news()', $$ values ('customer_a: Your trip has started.') $$, 'started');
select tests.login('driver_one');
select public.end_trip(tests.new_booking());
select tests.logout();
select bag_eq('select tests.news()', $$ values ('customer_a: Your trip has ended. Please pay in the app.') $$, 'ended');
select tests.login_server();
select public.record_online_payment(id, 800, 'pay_new') from public.bookings where request_id = tests.id('new');
select tests.logout();
select bag_eq('select tests.news()', $$ values
  ('customer_a: We received your payment. Thank you.'), ('driver_one: The customer has paid.') $$, 'paid: both');

-- Giving back and cancelling ------------------------------------------------------------------------------------

select tests.login('driver_two');
select public.give_back_trip(tests.id('b_assigned'), 'My car broke down');
select tests.logout();
select bag_eq('select tests.news()', $$ values
  ('customer_b: Your driver cannot come. Other drivers can send you offers again.'),
  ('driver_one: Someone needs a car like yours. Open the app to offer a price.')
$$, 'given back: the customer and the other drivers, without the reason');
select tests.login('customer_a');
select public.cancel_booking(tests.id('a_assigned'), 'My mother is ill');
select tests.logout();
select bag_eq('select tests.news()',
  $$ values ('customer_a: This booking is cancelled.'), ('driver_one: This booking is cancelled.') $$,
  'cancelled: both, without the reason');
select tests.login('customer_b');
select public.cancel_booking(tests.id('b_open'), 'x');
select tests.logout();
select bag_eq('select tests.news()',
  $$ values ('customer_b: This booking is cancelled.'), ('driver_two: This booking is no longer open for offers.') $$,
  'cancelled before a choice: also who offered');

-- Drivers and complaints --------------------------------------------------------------------------------------------------

select tests.login_admin();
select public.decide_driver(tests.id('driver_new'), 'pending', 'approved');
select tests.logout();
select bag_eq('select tests.news()', $$ values ('driver_new: You can work as a driver now.') $$, 'an approval');
select tests.login('driver_new');
select public.apply_as_driver('Driver New', 'Delhi', 'TEST 0000003', '2099-01-01', 'suv', 'TS01AA0009', 'X',
  tests.id('driver_new') || '/licence.jpg', tests.id('driver_new') || '/car.jpg');
select tests.logout();
select bag_eq('select tests.news()',
  $$ values ('admin: Someone wants to become a driver. Please check the papers.') $$, 'another car has to be checked');
select tests.login('customer_a');
select public.report_problem(tests.id('a_done'), 'behaviour', 'Secret words');
select tests.logout();
select bag_eq('select tests.news()',
  $$ values ('admin: Someone reported a problem with a booking.') $$, 'a complaint: only the admins, without the words');
select tests.login_admin();
select public.decide_complaint((select id from public.complaints), 'warned');
select tests.logout();
select bag_eq('select tests.news()', $$ values
  ('customer_a: We looked at your complaint. Open the booking to read more.'),
  ('driver_one: We got a complaint about you. Please be polite and keep to the agreement, or your account can be blocked.')
$$, 'a warning: both sides');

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
